// example.js — offline, dependency-free demo of the tri-plane governor.
//
//   node example.js
//
// Wires in-memory stubs for every external effect (entitlement store, secret
// store, worker DB) and exercises: strict-precedence resolution, seat-cap
// fail-closed, the down-only route clamp, workstation injection, worker sync,
// and the drift auditor. Deterministic; no network, no credentials.
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { DEFAULT_TIER_MODEL_MAP, DEFAULT_TIER_ORDER } from './core.js';
import { makeResolver, makeRouteGuard, makeWorkstationInjector, makeWorkerSync, makeDriftAuditor } from './planes.js';

const line = (s = '') => console.log(s);
const rule = () => line('-'.repeat(72));

// ── In-memory entitlement store (the ONE lever per principal) ──────────────
const ENTITLEMENTS = {
  'user-premium':   { license: 'premium',  role: 'user',      seatType: 'max' },
  'user-standard':  { license: 'standard', role: 'user',      seatType: 'pro' },
  'eng-architect':  { license: 'standard', role: 'architect', seatType: 'pro' }, // exception beats license
  'eng-builder':    { license: 'standard', role: 'engineer',  seatType: 'pro' },
  'bad-override':   { license: 'standard', role: 'user', seatType: 'pro', modelOverride: 'some-foreign-model-x' },
  'cheap-override': { license: 'premium',  role: 'user', seatType: 'max', modelOverride: 'model-tier-3' },
};
const readEntitlement = async (id) => ENTITLEMENTS[id] ?? null;
const resolve = makeResolver({ readEntitlement });

// ── 1. Strict-precedence resolution + seat-cap fail-closed ─────────────────
line('\n1) RESOLUTION - one license lever, strict precedence, ordinal seat cap');
rule();
for (const id of Object.keys(ENTITLEMENTS)) {
  const r = await resolve(id);
  line(`${id.padEnd(15)} -> ${String(r.model).padEnd(14)} source=${r.source.padEnd(14)} `
     + `license=${String(r.license).padEnd(9)} capped=${r.capped}`
     + (r.capped ? `  [${r.reason}]` : ''));
}

// ── 2. Down-only route clamp (asymmetric substitution) ─────────────────────
line('\n2) ROUTE GUARD - asymmetric down-only clamp on live calls');
rule();
const guard = makeRouteGuard({ resolve, tierModelMap: DEFAULT_TIER_MODEL_MAP, order: DEFAULT_TIER_ORDER, ttlMs: 0 });
const calls = [
  { principalId: 'user-standard', requested: 'model-tier-0', note: 'standard asks for top model' },
  { principalId: 'user-standard', requested: 'model-tier-3', note: 'standard asks for a cheaper model' },
  { principalId: 'user-premium',  requested: 'model-tier-0', note: 'premium asks for top model' },
  { principalId: 'user-standard', requested: 'unknown-foreign', note: 'unknown id at route plane' },
  { principalId: 'eng-architect', requested: 'model-tier-2', note: 'architect (exception) asks cheap' },
  { principalId: 'user-premium',  requested: 'model-tier-1', note: 'JUDGE route (fail-closed pin)', failClosed: true },
];
for (const c of calls) {
  const out = await guard.effectiveModel(c);
  const arrow = out.clamped ? 'CLAMP-DN' : (c.failClosed ? 'PIN     ' : 'pass    ');
  line(`${c.note.padEnd(34)} req=${String(c.requested).padEnd(15)} ${arrow} -> ${out.model}`);
}

// ── 3. Plane B: workstation injection ──────────────────────────────────────
line('\n3) WORKSTATION INJECTION - resolved model + envelope pushed to agent CLIs');
rule();
const SECRETS = {};
const patchSecret = async (name, kv) => { SECRETS[name] = { ...(SECRETS[name] || {}), ...kv }; };
const inject = makeWorkstationInjector({ resolve, patchSecret, log: line });
await inject(['eng-architect', 'eng-builder', 'user-premium']);
line('  secret[workstation-eng-architect-env].PERSONA_MODEL = ' + SECRETS['workstation-eng-architect-env'].PERSONA_MODEL);
line('  secret[workstation-eng-builder-env].MODEL_META      = ' + SECRETS['workstation-eng-builder-env'].MODEL_META);

// ── 4. Plane C: worker sync (idempotent) ───────────────────────────────────
line('\n4) WORKER SYNC - write resolved model to brain workers (idempotent)');
rule();
const WORKER_DB = { 'eng-builder': 'model-tier-0', 'user-premium': 'model-tier-1', 'eng-architect': 'model-tier-2' };
const sync = makeWorkerSync({
  resolve,
  readPreferred: async (id) => WORKER_DB[id] ?? null,
  writePreferred: async (id, m) => { WORKER_DB[id] = m; },
  log: line,
});
const first = await sync.syncAll(Object.keys(WORKER_DB));
line(`  pass 1: updated=${first.updated} skipped=${first.skipped}`);
const second = await sync.syncAll(Object.keys(WORKER_DB));
line(`  pass 2: updated=${second.updated} skipped=${second.skipped}  (idempotent - no churn)`);

// ── 5. Drift auditor ───────────────────────────────────────────────────────
line('\n5) DRIFT AUDITOR - reconcile stored state vs policy');
rule();
WORKER_DB['eng-builder'] = 'model-tier-0'; // inject drift: builder illegally on top model
const audit = makeDriftAuditor({
  resolve,
  listPrincipals: async () => Object.keys(WORKER_DB),
  readStored: async (id) => WORKER_DB[id] ?? null,
});
const report = await audit();
line(`  clean=${report.clean} total=${report.total} drift=${report.drift.length}`);
for (const d of report.drift) line(`  DRIFT ${d.id}: stored=${d.stored} expected=${d.expected} (${d.source}/${d.license})`);

line('\nDone.\n');
