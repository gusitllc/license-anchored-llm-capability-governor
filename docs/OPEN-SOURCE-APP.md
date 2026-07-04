# From reference to an open-source app

The clean-room reference in `src/` is deliberately provider-free and I/O-free so it demonstrates the *mechanism* without leaking any deployment. This note sketches how the same kernel becomes a small, deployable open-source governor, and how it wires into a Kubernetes/AKS platform.

## Shape of the app

A minimal service, **`capability-governor`**, exposing:

- `GET /resolve/:principalId` → the resolved `{ model, tier, source, capped, reason, license, fallback, workflow }`. This is the single kernel every plane calls.
- `POST /route-guard` → body `{ principalId, requested, failClosed }` → `{ model, clamped, reason }`. The gateway's inference path calls this (or, better, imports the kernel in-process to avoid a network hop and to fail-open trivially).
- `POST /inject` → resolve a set of agent principals and patch their workstation secrets (Plane B).
- `POST /sync` → write `preferred_model` for worker-backed principals (Plane C).
- `GET /audit` → the drift report (Plane C reconciliation); non-200 when dirty, for CI.

The **kernel** (`core.js`) is imported directly by the platform's request path so the route clamp adds no network dependency and can fail-open on a thrown error. The **planes** (`planes.js`) run as jobs/endpoints because they touch external state (secrets, DB). All model ids and maps come from a `policy_config` table or a ConfigMap — never from code.

## Data wiring

Two live tables and one config source:

- `entitlement(principal_id, license, role, seat_type, model_override, preferred_model)` — the lever plus the Plane C target.
- `workstation_secret(principal_id, secret_name)` — the Plane B target registry.
- `policy_config` (table or ConfigMap) — `TIER_ORDER`, `tierModelMap`, `licenseTierMap`, `roleExceptions`, `seatCapMap`, `tierWorkflowMap`.

Changing a principal's `license` is the whole operator workflow: update the row, run `/sync` and `/inject`, and the next live call clamps immediately.

## AKS / Kubernetes deployment sketch

```mermaid
flowchart TB
  subgraph ns[namespace: platform]
    GW[inference gateway pod<br/>imports core.js kernel]
    CG[capability-governor Deployment<br/>/resolve /inject /sync /audit]
    subgraph agents[agent workstations - StatefulSet]
      S1[station A - reads secret env]
      S2[station B - reads secret env]
    end
    WK[cognitive worker pods<br/>read preferred_model]
    DB[(policy DB / ConfigMap)]
  end
  CRON[CronJob: inject + sync + audit] --> CG
  CG --> DB
  GW --> DB
  CG -- kubectl patch secret --> S1
  CG -- kubectl patch secret --> S2
  CG -- UPDATE preferred_model --> WK
```

- **Plane A** lives *inside* the gateway pod (in-process kernel import) so it is on the hot path, cached with a short TTL, and fail-open.
- **Plane B** runs as a `CronJob` (and on-demand after a license change) that resolves agent principals and `kubectl patch`es each workstation `Secret`; stations use a `Recreate`/restart strategy so they pick up the new model on next boot.
- **Plane C** runs in the same CronJob, writing `preferred_model` idempotently.
- **Audit** runs on a schedule and in CI; a dirty report pages or fails the pipeline.

## Feature-gating for safe rollout

Ship it dark: two flags (`RESOLVER_ENABLED`, `ROUTE_GUARD_ENABLED`), both default off. Enable the resolver first and run `/audit` in report-only mode to see what *would* change; then enable the route guard. Because the guard is fail-open, the worst case of a bad config is "no clamp," never an outage. Licensing: AGPL-3.0-or-later keeps derivatives open; a commercial license (gus@gusit.de) is available for closed deployments.
