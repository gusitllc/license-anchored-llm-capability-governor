# Figures

Supplementary diagrams for *License-Anchored LLM Capability Governor with Ordinal Down-Only Route Clamp and Tri-Plane Enforcement*. Each renders on any Mermaid-aware Markdown viewer.

## Figure 1 — The single lever re-resolves everything

Changing one entitlement field (the license) deterministically re-resolves the model at every plane. No model id lives in code, so nothing else can originate a value.

```mermaid
flowchart LR
  LIC[license lever changes] --> RES[resolution kernel]
  CFG[(policy_config: ladder + maps)] --> RES
  RES --> G[gateway route]
  RES --> W[agent workstation secret]
  RES --> B[background worker preferred_model]
  G & W & B --> AUD{drift auditor}
  AUD -->|clean| DONE[reconciled]
  AUD -->|drift| FLAG[report / CI fail]
```

**Caption.** The kernel is a pure function of `entitlement × policy_config`. Because all three planes subscribe to it, a license change fans out identically; the auditor proves they stayed in agreement. Contrast a gateway-only allowlist, where the workstation and worker surfaces are ungoverned.

## Figure 2 — Strict resolution precedence

```mermaid
flowchart TD
  A[entitlement row] --> O{override?}
  O -- yes --> OUT1[model = override]
  O -- no --> E{role-exception regex?}
  E -- yes --> T1[tier = exception]
  E -- no --> L{license in map?}
  L -- yes --> T2[tier = license tier]
  L -- no --> R{legacy role map?}
  R -- yes --> T3[tier = role tier]
  R -- no --> T4[tier = default]
  OUT1 --> CAP[seat-cap clamp - ALWAYS]
  T1 --> CAP
  T2 --> CAP
  T3 --> CAP
  T4 --> CAP
```

**Caption.** Five ordered branches, one non-bypassable exit. The exception can *raise* a tier above the license, but the seat-cap clamp still runs on every path — so an exception is never a seat bypass.

## Figure 3 — Asymmetric ordinal substitution (the core operation)

```mermaid
flowchart TD
  REQ[requested model] --> CMP{rank vs ceiling}
  CMP -- "more capable than ceiling" --> DOWN[REWRITE DOWN to ceiling]
  CMP -- "equal or less capable" --> PASS[PASS unchanged]
  CMP -- "unknown id, route plane" --> PASSU[PASS - fail-open, seat plane is authority]
  CMP -- "unknown id, seat-cap plane" --> FC[FAIL-CLOSED to ceiling]
```

**Caption.** The operation that distinguishes this mechanism from allowlists. It never upgrades (cost-safe), it rewrites rather than rejects (work completes), and its unknown-id behaviour differs by plane: fail-open at the availability-critical route, fail-closed at the authoritative seat gate.

## Figure 4 — Tri-plane enforcement timing

```mermaid
sequenceDiagram
  participant Adm as License change
  participant K as Kernel
  participant B as Plane B injector
  participant C as Plane C sync
  participant St as Workstation (restart)
  participant Gw as Plane A guard (live)
  Adm->>K: set license tier
  K->>C: write preferred_model (idempotent)
  K->>B: patch workstation secret (model + envelope)
  B-->>St: next restart reads new model
  Note over Gw: live calls clamp DOWN immediately (cached ceiling, short TTL)
  Adm->>K: run drift audit
  K-->>Adm: stored vs policy report
```

**Caption.** The route guard enforces synchronously on the next live call; the worker sync takes effect on the next worker read; the workstation converges on its next restart. The auditor is the eventual-consistency check that all three converged to the policy.

## Figure 5 — Fail posture split

```mermaid
flowchart LR
  subgraph Availability-critical
    RG[route guard] --> FO[FAIL-OPEN: error - pass request]
  end
  subgraph Capability-authority
    SC[seat-cap clamp] --> FCC[FAIL-CLOSED: unknown - downgrade]
  end
```

**Caption.** A designed asymmetry: the plane that must never take down live serving fails *open*; the plane that is the authoritative capability gate fails *closed*. Same mechanism, opposite defaults, chosen by what each plane is responsible for.
