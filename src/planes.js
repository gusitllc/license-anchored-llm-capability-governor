// planes.js — Tri-plane enforcement for the License-Anchored Capability Governor.
//
// One resolution kernel (core.js) fans out to THREE enforcement planes so the
// entitlement is honoured wherever a model can be selected:
//   Plane A — route guard:        clamps DOWN every live inference call.
//   Plane B — workstation inject:  pushes resolved model + envelope to agent CLIs.
//   Plane C — worker sync:         writes the resolved model to brain workers.
//   + drift auditor:               reconciles stored state against the policy.
//
// Every external effect is an INJECTED stub (readEntitlement, patchSecret,
// readPreferred, writePreferred, now, log). NO kubectl, NO DB, NO providers.
//
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (c) 2026 Gus IT LLC. Dual-licensed (AGPL-3.0-or-later OR commercial).

import { resolvePolicyModelPure, clampToCeilingPure } from './core.js';

// ── Shared resolver: entitlement row → policy result ───────────────────────
export function makeResolver({ readEntitlement, maps = {} }) {
  return async function resolve(principalId) {
    const row = await readEntitlement(principalId);
    if (!row) return null;
    return resolvePolicyModelPure({
      modelOverride: row.modelOverride ?? null,
      role: row.role ?? '',
      license: row.license ?? null,
      seatType: row.seatType ?? 'api',
      ...maps,
    });
  };
}

// ── Plane A: route guard (asymmetric down-only, fail-open) ──────────────────
/**
 * Wraps a live inference call. For a persona-attributed request it clamps the
 * requested model DOWN to the principal's license ceiling. Skips fail-closed
 * routes (judges pin a model). Short-TTL cache avoids resolving per call.
 * Fail-OPEN: any resolver error leaves the request untouched.
 */
export function makeRouteGuard({ resolve, tierModelMap, order, ttlMs = 1, now = () => Date.now(), log = () => {} }) {
  // ttlMs is an ops-tuned constant; illustrative here. [WITHHELD — trade secret]
  const cache = new Map(); // principalId -> { at, ceiling }

  async function ceilingFor(principalId) {
    const hit = cache.get(principalId);
    if (hit && (now() - hit.at) < ttlMs) return hit.ceiling;
    let ceiling = null;
    try { ceiling = (await resolve(principalId))?.model ?? null; } catch { ceiling = null; }
    cache.set(principalId, { at: now(), ceiling });
    return ceiling;
  }

  return {
    clearCache: () => cache.clear(),
    /** @returns {Promise<{model,clamped,reason}>} the model to actually call. */
    async effectiveModel({ principalId, requested, failClosed = false }) {
      if (failClosed) return { model: requested, clamped: false, reason: 'fail-closed route — pinned' };
      if (!principalId) return { model: requested, clamped: false, reason: null };
      let ceiling = null;
      try { ceiling = await ceilingFor(principalId); } catch { return { model: requested, clamped: false, reason: null }; }
      if (!ceiling) return { model: requested, clamped: false, reason: null };
      const out = clampToCeilingPure({ requested, ceiling, tierModelMap, order });
      if (out.clamped) log(`[route-guard] ${principalId}: ${requested} -> ${out.model} (${out.reason})`);
      return out;
    },
  };
}

// ── Plane B: workstation injection ─────────────────────────────────────────
/**
 * Resolve each agent workstation's entitlement and push the model + per-tier
 * operational envelope into its secret store, so the station self-complies on
 * next restart. `patchSecret(name, kv)` is injected (a kubectl-patch stand-in).
 */
export function makeWorkstationInjector({ resolve, patchSecret, secretName = (id) => `workstation-${id}-env`, log = () => {} }) {
  return async function inject(principalIds) {
    const out = { patched: 0, failed: 0, changes: [] };
    for (const id of principalIds) {
      try {
        const r = await resolve(id);
        if (!r) { out.failed++; continue; }
        const wf = r.workflow ?? {};
        const kv = {
          PERSONA_MODEL: r.model,
          AGENT_MODEL: r.model,
          FALLBACK_MODEL: r.fallback ?? '',
          MAX_THINKING_TOKENS: String(wf.maxThinkingTokens ?? 0),
          MAX_OUTPUT_TOKENS: String(wf.maxOutputTokens ?? 0),
          MODEL_META: `tier=${r.tier ?? 'n/a'},source=${r.source},license=${r.license ?? 'n/a'},capped=${r.capped}`,
        };
        await patchSecret(secretName(id), kv);
        out.patched++;
        out.changes.push({ id, model: r.model, source: r.source, capped: r.capped });
        log(`[inject] ${id}: ${r.model} [${r.source}/${r.license ?? 'no-license'}]${r.capped ? ' (capped)' : ''}`);
      } catch (e) { out.failed++; log(`[inject] ERROR ${id}: ${e.message}`); }
    }
    return out;
  };
}

// ── Plane C: worker sync (idempotent DB write-back) ─────────────────────────
/**
 * Write the resolved model into each brain/cognitive worker's preferred-model
 * field so background workers use the same model as the routes and CLIs.
 * Idempotent: only writes when the stored value differs.
 */
export function makeWorkerSync({ resolve, readPreferred, writePreferred, now = () => new Date().toISOString(), log = () => {} }) {
  async function syncOne(id) {
    const r = await resolve(id);
    if (!r) return null;
    const previous = await readPreferred(id);
    if (previous === r.model) return { id, updated: false, model: r.model, previous };
    await writePreferred(id, r.model, now());
    log(`[worker-sync] ${id}: ${previous} -> ${r.model} (${r.source}${r.capped ? ',capped' : ''})`);
    return { id, updated: true, model: r.model, previous };
  }
  return {
    syncOne,
    async syncAll(ids) {
      const out = { updated: 0, skipped: 0, failed: 0, changes: [] };
      for (const id of ids) {
        try {
          const r = await syncOne(id);
          if (!r) { out.skipped++; continue; }
          if (r.updated) { out.updated++; out.changes.push(r); } else out.skipped++;
        } catch (e) { out.failed++; log(`[worker-sync] ERROR ${id}: ${e.message}`); }
      }
      return out;
    },
  };
}

// ── Drift auditor: close the loop ──────────────────────────────────────────
/**
 * Read-only reconciliation. For every principal, compare the STORED model
 * (override ?? preferred) against the POLICY model the resolver would produce.
 * Any disagreement is drift. Returns a report; exit-1-worthy in CI when dirty.
 */
export function makeDriftAuditor({ resolve, listPrincipals, readStored }) {
  return async function audit() {
    const ids = await listPrincipals();
    const findings = [];
    for (const id of ids) {
      const r = await resolve(id);
      if (!r) continue;
      const stored = await readStored(id);
      if (stored && stored !== r.model) {
        findings.push({ id, stored, expected: r.model, source: r.source, license: r.license });
      }
    }
    return { clean: findings.length === 0, total: ids.length, drift: findings };
  };
}
