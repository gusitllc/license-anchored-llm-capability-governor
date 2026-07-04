// core.js — License-Anchored LLM Capability Governor: pure resolution + clamps.
//
// Clean-room, dependency-free reference implementation of the mechanism
// described in DEFENSIVE-PUBLICATION.md. NO provider SDKs, NO network, NO
// credentials, NO proprietary code. Every model id / tier label below is an
// illustrative placeholder — a real deployment injects its own via config.
//
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (c) 2026 Gus IT LLC. Dual-licensed (AGPL-3.0-or-later OR commercial).

// Ordinal capability ladder: index 0 = MOST capable, ascending = LESS capable.
export const DEFAULT_TIER_ORDER = ['frontier_design', 'frontier', 'standard', 'fast'];

export const DEFAULT_TIER_MODEL_MAP = {
  frontier_design: 'model-tier-0',
  frontier:        'model-tier-1',
  standard:        'model-tier-2',
  fast:            'model-tier-3',
};

export const DEFAULT_LICENSE_TIER_MAP = {
  premium: 'frontier', max: 'frontier',
  standard: 'standard', pro: 'standard',
};

export const DEFAULT_ROLE_EXCEPTIONS = { architect: 'frontier' };

export const DEFAULT_ROLE_TIER_MAP = {
  'director|principal|staff|senior|lead': 'frontier',
  'engineer|qa|migration':                'standard',
  'runbook|ops':                          'fast',
};

export const DEFAULT_SEAT_CAP_MAP = { max: 'frontier', pro: 'standard', api: 'frontier' };

// Numeric budgets are empirically tuned in production and withheld here.
// [WITHHELD — trade secret]
export const DEFAULT_TIER_WORKFLOW_MAP = {
  frontier_design: { fallback: 'model-tier-1', maxThinkingTokens: 1, maxOutputTokens: 1 },
  frontier:        { fallback: 'model-tier-2', maxThinkingTokens: 1, maxOutputTokens: 1 },
  standard:        { fallback: 'model-tier-3', maxThinkingTokens: 0, maxOutputTokens: 1 },
  fast:            { fallback: null,           maxThinkingTokens: 0, maxOutputTokens: 1 },
};

// ── Ordinal helpers ────────────────────────────────────────────────────────

export function tierIndex(tier, order = DEFAULT_TIER_ORDER) {
  const i = order.indexOf(tier);
  return i === -1 ? order.length : i; // unknown tier => least-capable sentinel
}

export function modelTierName(model, tierModelMap) {
  for (const [tier, m] of Object.entries(tierModelMap)) if (m === model) return tier;
  return null;
}

/** Ordinal rank of a model. -1 == "unknown capability" (not in the ladder). */
export function modelRank(model, tierModelMap, order = DEFAULT_TIER_ORDER) {
  const name = modelTierName(model, tierModelMap);
  return name ? tierIndex(name, order) : -1;
}

function matchRoleToTier(role, map) {
  if (!role || !map) return null;
  for (const [pattern, mapped] of Object.entries(map)) {
    if (new RegExp(pattern, 'i').test(role)) return mapped;
  }
  return null;
}

// ── Primitive 1: strict-precedence resolution ──────────────────────────────
/**
 * Resolve ONE entitlement row into a concrete model via strict precedence:
 *   override > role-exception (regex) > license map > legacy role map > default.
 * Then clamp to the seat cap (primitive 2). Pure — no I/O, no clock.
 * @returns {{model,tier,source,capped,reason,license,fallback,workflow}}
 */
export function resolvePolicyModelPure(p) {
  const {
    modelOverride, role, license, seatType,
    tierModelMap = DEFAULT_TIER_MODEL_MAP,
    licenseTierMap = DEFAULT_LICENSE_TIER_MAP,
    roleExceptions = DEFAULT_ROLE_EXCEPTIONS,
    roleTierMap = DEFAULT_ROLE_TIER_MAP,
    seatCapMap = DEFAULT_SEAT_CAP_MAP,
    tierWorkflowMap = DEFAULT_TIER_WORKFLOW_MAP,
    order = DEFAULT_TIER_ORDER,
    globalDefault = tierModelMap.standard,
  } = p;

  let model, tier, source;

  if (modelOverride) {
    model = modelOverride; tier = null; source = 'override';
  } else {
    const exceptionTier = matchRoleToTier(role, roleExceptions);
    const licenseTier = license ? (licenseTierMap[String(license).toLowerCase()] ?? null) : null;
    if (exceptionTier)    { tier = exceptionTier; source = 'role-exception'; }
    else if (licenseTier) { tier = licenseTier;   source = 'license'; }
    else                  { tier = matchRoleToTier(role, roleTierMap); source = tier ? 'role' : 'default'; }
    model = tier ? (tierModelMap[tier] ?? globalDefault) : globalDefault;
  }

  const capTier = seatCapMap[seatType ?? 'api'];
  const clamped = clampToSeatCapPure({ model, resolvedTier: tier, capTier, tierModelMap, order });

  const effectiveTier = clamped.capped ? capTier : (tier ?? modelTierName(model, tierModelMap));
  const wf = tierWorkflowMap[effectiveTier] ?? null;

  return {
    model: clamped.model, tier, source,
    capped: clamped.capped, reason: clamped.reason,
    license: license ?? null,
    fallback: wf?.fallback ?? null,
    workflow: wf ? { maxThinkingTokens: wf.maxThinkingTokens ?? 0, maxOutputTokens: wf.maxOutputTokens ?? 0 } : null,
  };
}

// ── Primitive 2: seat-cap clamp (FAIL-CLOSED on unknown) ────────────────────
/**
 * Clamp a resolved model down to the seat's capability ceiling. An OVERRIDE
 * model whose capability is UNKNOWN (absent from the ladder) cannot be proven
 * within the cap, so it FAILS CLOSED to the seat-cap model instead of being
 * trusted — blocking arbitrary / cross-provider ids from exceeding the seat.
 */
export function clampToSeatCapPure({ model, resolvedTier, capTier, tierModelMap, order = DEFAULT_TIER_ORDER }) {
  if (!capTier || !tierModelMap[capTier]) return { model, capped: false, reason: null };
  const capIdx = tierIndex(capTier, order);

  if (resolvedTier !== null && resolvedTier !== undefined) {
    if (tierIndex(resolvedTier, order) < capIdx) {
      const capModel = tierModelMap[capTier];
      return { model: capModel, capped: true, reason: `seat cap limits to ${capTier} (${capModel})` };
    }
    return { model, capped: false, reason: null };
  }

  const rank = modelRank(model, tierModelMap, order);
  if (rank === -1) {
    const capModel = tierModelMap[capTier];
    return { model: capModel, capped: true, reason: `unknown override model — FAIL-CLOSED to seat (${capTier}: ${capModel})` };
  }
  if (rank < capIdx) {
    const capModel = tierModelMap[capTier];
    return { model: capModel, capped: true, reason: `seat cap limits to ${capTier} (${capModel})` };
  }
  return { model, capped: false, reason: null };
}

// ── Primitive 3: asymmetric down-only route clamp ──────────────────────────
/**
 * Compare a per-call REQUESTED model against the principal's license CEILING.
 *   - requested strictly MORE capable than ceiling → rewrite DOWN to ceiling.
 *   - requested at/below ceiling                    → pass through unchanged.
 *   - requested UNKNOWN (not in ladder)             → pass through (seat-cap
 *       plane is the fail-closed authority; the route guard is fail-open).
 * Never upgrades — a cheap-task request is always honoured.
 */
export function clampToCeilingPure({ requested, ceiling, tierModelMap, order = DEFAULT_TIER_ORDER }) {
  if (!ceiling || !requested || requested === ceiling) {
    return { model: requested ?? ceiling ?? null, clamped: false, reason: null };
  }
  const rReq = modelRank(requested, tierModelMap, order);
  if (rReq === -1) return { model: requested, clamped: false, reason: null };
  const rCeil = modelRank(ceiling, tierModelMap, order);
  if (rReq < rCeil) return { model: ceiling, clamped: true, reason: `license ceiling ${ceiling} (requested ${requested})` };
  return { model: requested, clamped: false, reason: null };
}

export default {
  resolvePolicyModelPure, clampToSeatCapPure, clampToCeilingPure,
  modelRank, tierIndex, modelTierName,
  DEFAULT_TIER_ORDER, DEFAULT_TIER_MODEL_MAP, DEFAULT_LICENSE_TIER_MAP,
  DEFAULT_ROLE_EXCEPTIONS, DEFAULT_ROLE_TIER_MAP, DEFAULT_SEAT_CAP_MAP,
  DEFAULT_TIER_WORKFLOW_MAP,
};
