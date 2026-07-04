# Reference implementation — clean-room, illustrative

**Clean-room notice.** This directory is an **independent, illustrative** implementation written to demonstrate the mechanism disclosed in [`../DEFENSIVE-PUBLICATION.md`](../DEFENSIVE-PUBLICATION.md). It contains **no proprietary source, no credentials, no provider SDKs, and no production-tuned constants**. Every model id and tier label (`model-tier-0..3`, `frontier`, `standard`, …) is an illustrative placeholder; a real deployment injects its own via configuration. Numeric operational budgets and the route-guard cache TTL are stubbed to neutral placeholders and marked **[WITHHELD — trade secret]** in the source.

The code is **dependency-free and offline-runnable** (Node ≥ 18, ESM). Nothing here reaches a network, a database, a Kubernetes cluster, or any LLM provider. Every external effect — reading an entitlement row, patching a workstation secret, reading/writing a worker's preferred model — is an **injected stub**, so the same pure kernel is exercised by the demo and would be exercised in production.

## Run it

```bash
node example.js
```

Deterministic output: resolution across six principals, the seat-cap fail-closed on an unknown override, the down-only route clamp with a cheap-task pass-through and a pinned judge route, workstation injection, idempotent worker sync, and a drift report.

## Files

| File | Responsibility | I/O? |
|---|---|---|
| `core.js` | Pure primitives — ordinal ranking (`modelRank`), strict-precedence resolution (`resolvePolicyModelPure`), seat-cap **fail-closed** clamp (`clampToSeatCapPure`), asymmetric **down-only** ceiling clamp (`clampToCeilingPure`). | none |
| `planes.js` | The three enforcement planes (`makeRouteGuard`, `makeWorkstationInjector`, `makeWorkerSync`) + `makeDriftAuditor`, all over injected stubs. | via injected stubs only |
| `example.js` | Offline end-to-end demonstration; wires in-memory stubs and prints the worked-example transcript. | stdout only |
| `schema.sql` | Illustrative data model: `entitlement`, `policy_config`, `workstation_secret`, `drift_log`. | n/a (DDL) |

## Design invariants

- **One kernel, three planes.** `core.js` is the sole origin of a model id; the planes only consume it.
- **No hardcoded ids.** All maps are parameters/config; source carries only placeholders.
- **Fail-open where availability dominates** (route guard), **fail-closed where capability authority dominates** (seat-cap clamp).

SPDX-License-Identifier: AGPL-3.0-or-later · © 2026 Gus IT LLC · commercial licensing: gus@gusit.de
