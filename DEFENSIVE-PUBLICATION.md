# License-Anchored LLM Capability Governor with Ordinal Down-Only Route Clamp and Tri-Plane Enforcement

### A technical defensive publication establishing dated public prior art over a mechanism that binds each principal's usable LLM to a single entitlement lever and enforces it, asymmetrically and fail-closed, across an inference gateway, agent command-line runtimes, and background cognitive workers.

| Field | Value |
|---|---|
| Document type | Technical Defensive Publication (public prior art) |
| Title | License-Anchored LLM Capability Governor with Ordinal Down-Only Route Clamp and Tri-Plane Enforcement |
| Author | Gustavo Assuncao, PhD |
| Publisher | Gus IT LLC (Florida, USA) |
| Publication date | 2026-07-03 |
| Version | 1.0 |
| Classification | Public |
| License | AGPL-3.0-or-later + commercial |
| Deposit channel | Public Git repository; archived to a defensive-publication registry (e.g. TDCommons / IP.com) on the publication date |
| Field | Model governance / LLM routing / capability entitlement enforcement |

## Abstract

This publication discloses, in enabling detail, a **License-Anchored LLM Capability Governor**: a system that governs *which* large-language-model any principal (a human user or an autonomous persona/agent) may cause to run, by resolving exactly one entitlement lever — a **license tier** — into a concrete model, and then enforcing that resolution wherever a model can be selected. Resolution walks a fixed **precedence** (per-principal override → role-exception regex → license-to-tier map → legacy role map → global default) and passes through an **ordinal capability ladder** so that models become *comparable*, not merely *listed*. The resolved model is then **clamped to the physical seat's capability ceiling**, with a distinctive property: an override id whose capability is *unknown* (absent from the ladder) is treated as unprovable and **fails closed** to the seat ceiling rather than being trusted. Enforcement is **asymmetric ordinal substitution** applied in three planes — an inference **route guard** that rewrites an over-capable per-call request *down* to the ceiling (never up), a **workstation injector** that pushes the resolved model plus a per-tier operational envelope into agent command-line runtimes, and a **worker sync** that writes the resolved model to background cognitive workers — with a **drift auditor** reconciling stored state against policy. This document, its diagrams, and its clean-room reference implementation are published to establish prior art and bar patenting of the mechanism.

---

## 1. Executive Summary

### 1.1 Thesis

Contemporary "model access control" in LLM gateways is an **allowlist**: a caller is either permitted to use a named model or rejected. That binary treats models as an unordered set of names. It cannot express the operation that a cost-and-capability-conscious platform actually wants — *"you may ask for anything, and I will quietly give you the best model your entitlement allows, downgrading a too-expensive request instead of failing it, and refusing to be tricked into an upgrade by an id I do not recognize."*

The mechanism disclosed here supplies exactly that operation. Its defining move is to impose an **ordinal capability ranking** over models, anchor a single **entitlement lever** (the license tier) to a rank via a strict resolution precedence, and then perform **asymmetric ordinal substitution** at every point a model can be chosen:

- **rewrite-down** — a request more capable than the entitlement ceiling is *rewritten* to the ceiling model (not rejected),
- **pass-through at-or-below** — a request at or below the ceiling is honoured verbatim (cheap tasks stay cheap), and
- **fail-closed on unknown** — an id whose capability cannot be located in the ladder is, in the authoritative plane, driven down to the seat ceiling rather than trusted.

Crucially, the *same* resolution is propagated to three otherwise-independent execution surfaces — a serving gateway, agent CLIs running on isolated workstations, and background workers — and a drift auditor closes the loop by reconciling what is *stored* against what the policy *demands*.

### 1.2 Contributions (what is disclosed)

1. **Single-lever governance.** A change to one row — the principal's license tier — deterministically re-resolves the model everywhere. No model id is hardcoded in any route, station, or worker.
2. **Strict resolution precedence over an ordinal ladder.** Override > role-exception regex > license map > legacy role map > default, each producing a *tier*, each tier an *index* in an ordered capability list.
3. **Fail-closed seat-cap clamp.** A resolved model is always re-checked against the seat's ceiling; an *unknown* override id (not in the ladder) fails closed to the ceiling.
4. **Asymmetric down-only route clamp.** Live per-call requests are rewritten down to the license ceiling and never up; equal-or-cheaper requests pass; fail-closed judge routes are skipped.
5. **Tri-plane propagation.** Route guard (gateway), workstation secret injection (agent CLIs), and worker preferred-model sync (brain workers) all consume one resolver.
6. **Audited drift closure.** A read-only auditor flags any principal whose stored model disagrees with the policy model.
7. **A clean-room, dependency-free, offline-runnable reference** implementing 1–6.

### 1.3 Why publish defensively

The mechanism is simple to describe once seen but was non-obvious to assemble: it unifies entitlement economics, ordinal capability reasoning, fail-closed security posture, and multi-surface propagation into one governor. Publishing it as dated, enabling prior art places it in the public domain of ideas and **bars third parties from obtaining patents** that would read on it, while the reference implementation is offered under AGPL-3.0-or-later (with a commercial option) so it can be adopted freely.

---

## 2. Problem and the inadequacy of prior art

### 2.1 The operational problem

A multi-tenant AI platform hosts many principals of differing economic entitlement: premium users, standard users, and a fleet of autonomous engineering personas each running a coding CLI on its own workstation. Three forces collide:

- **Cost.** Frontier models cost multiples of mid-tier models per token. Letting every principal call the top model is financially untenable.
- **Capability need.** Some principals (a senior architect persona, a premium subscriber) legitimately need the top model; forcing everyone to a cheap model destroys product value.
- **Heterogeneous execution surfaces.** The *same* principal may invoke a model three ways: through the platform's serving gateway (a synchronous chat/route call), through an agent CLI on a workstation (which reads its model from environment/secret), and through a background cognitive worker (which reads a `preferred_model` column). A control that only guards the gateway leaks on the other two.

A correct governor must therefore (a) map entitlement to capability, (b) prefer *downgrade* to *refusal* so work still completes, (c) refuse to be *upgraded* by an unexpected id, and (d) enforce identically on all three surfaces, provably (auditably) so.

### 2.2 Why existing approaches fall short

**API-key allowlists / model access groups (e.g. LiteLLM virtual keys, gateway ACLs).** These are the closest prior art. A virtual key is bound to a set of permitted model names; a request for a model outside the set is *rejected*. This is **binary set membership**, not **ordinal substitution**. It cannot rewrite an over-capable request *down* to the best allowed model — it can only fail it, forcing the caller to retry with a different id. It has no notion that model A is "more capable than" model B, so it cannot express "give them the best they're allowed." And access groups are typically enforced only at the gateway; the same key used by an offline agent CLI or a background worker is unconstrained.

**Provider-side tier limits / rate plans.** Cloud providers gate *quota* (tokens per minute, spend caps) per key or org. That is orthogonal: it throttles *how much*, not *which model*, and it does not propagate a chosen model to a customer's own agent runtimes.

**Fallback / retry chains.** A fallback chain substitutes a model when the primary *fails* (error, timeout, overload). That is **failure-driven** substitution, downward or lateral, triggered by an exception — not **entitlement-driven** substitution triggered by *who is asking*. A healthy call to an over-entitlement model is never touched by a fallback chain.

**Seat counting / license compliance tooling.** Per-seat license managers count *how many* seats consume a resource and block the (N+1)th. They govern *quantity of principals*, not *the capability each principal may reach*, and they do not rewrite a request.

**RBAC on model routes.** Role-based route permission answers "may this role call this endpoint?" — again binary, again single-surface, and role-scoped rather than anchored to a mutable per-principal entitlement lever whose change re-resolves everything.

None of these performs **asymmetric ordinal substitution anchored to a single entitlement lever and propagated fail-closed across gateway + agent CLIs + workers with audited drift**. That composite is the disclosed novelty (Section 6).

---

## 3. The mechanism in detail

### 3.1 The ordinal capability ladder

The substrate is an ordered list of capability tiers, most-capable first:

```
TIER_ORDER = [ frontier_design, frontier, standard, fast ]     // index 0 = most capable
```

A `tierModelMap` binds each tier to a concrete model id (config-driven; **never** hardcoded in routing source). The pivotal function is a *rank*: given a model id, return its index in `TIER_ORDER`, or a sentinel `-1` meaning **"unknown capability — not in the ladder."** Ordinality is what turns "permit/reject" into "rewrite-down": with a total order over models, the governor can answer *"is A strictly more capable than B?"* (`rank(A) < rank(B)`), not merely *"is A in the set?"*.

```mermaid
flowchart LR
  M[model id] --> R{in tierModelMap?}
  R -- yes --> T[tier name] --> I[index in TIER_ORDER]
  R -- no --> U[rank = -1 UNKNOWN]
  I --> C[comparable capability]
  U --> F[unprovable capability]
```

### 3.2 The single lever and the resolution precedence

Every principal carries an **entitlement row**: `{ license, role, seatType, modelOverride? }`. The **license** is *the* lever — the canonical, mutable driver of capability. Resolution walks a strict precedence and yields a *tier* (except the override path, which yields a model directly):

1. **Per-principal override** — if a `modelOverride` is set, it wins outright (subject to the seat clamp, §3.3). Source tag `override`.
2. **Role-exception regex** — a small map of role patterns that *beat* the license (e.g. an `architect` role resolves to `frontier` regardless of a lower license). Source `role-exception`.
3. **License-to-tier map** — the policy: `premium|max → frontier`, `standard|pro → standard`. Source `license`.
4. **Legacy role map** — back-compat first-match-wins regex over seniority/role terms. Source `role`.
5. **Global default** — a configured floor. Source `default`.

```mermaid
flowchart TD
  A[entitlement row] --> O{override set?}
  O -- yes --> OM[model = override; tier = null; source=override]
  O -- no --> X{role matches exception regex?}
  X -- yes --> XT[tier = exception tier; source=role-exception]
  X -- no --> L{license in license->tier map?}
  L -- yes --> LT[tier = license tier; source=license]
  L -- no --> RR{role matches legacy map?}
  RR -- yes --> RT[tier = role tier; source=role]
  RR -- no --> DT[tier = default; source=default]
  OM --> CAP[seat-cap clamp]
  XT --> CAP
  LT --> CAP
  RT --> CAP
  DT --> CAP
  CAP --> OUT[resolved model + tier + source + capped + envelope]
```

An important, deliberate consequence: **the seat-cap clamp is applied after every branch, including the override and exception branches.** A role exception can raise a principal's *tier* above its license, but the *physical seat* still bounds the outcome — e.g. an architect exception resolving to `frontier` on a `pro` seat is clamped back to the seat ceiling. The seat cap is *always* applied; it is the last, non-bypassable gate.

### 3.3 The seat-cap clamp — and fail-closed on unknown

The seat (`seatType`) maps to a **capability ceiling** (`seatCapMap`, e.g. `max → frontier`, `pro → standard`). The clamp has two arms:

- **Tier-based arm** (resolution produced a known tier): if the resolved tier is *more capable* than the ceiling (`tierIndex(resolved) < tierIndex(cap)`), substitute the ceiling's model. Otherwise pass.
- **Override arm** (resolution produced a raw model, tier unknown): reverse-lookup the override model's rank.
  - If the rank is **-1 (unknown)** — the id is not in the ladder, so its capability *cannot be proven within the ceiling* — **fail closed**: substitute the ceiling model. This blocks an arbitrary or cross-provider override (e.g. a foreign `some-vendor-giant-x`) from silently exceeding the seat.
  - If the rank is *more capable than* the ceiling, clamp to the ceiling.
  - Otherwise pass the override through.

```mermaid
flowchart TD
  IN[model + resolvedTier + capTier] --> K{resolvedTier known?}
  K -- yes --> TB{tierIndex resolved < cap?}
  TB -- yes --> CL1[substitute cap model; capped=true]
  TB -- no --> P1[pass]
  K -- no --> RK{rank of override id}
  RK -- "-1 UNKNOWN" --> FC[FAIL-CLOSED to cap model; capped=true]
  RK -- "< cap idx" --> CL2[substitute cap model; capped=true]
  RK -- ">= cap idx" --> P2[pass override]
```

The fail-closed arm is the security-critical asymmetry: **the default answer to "I don't recognize this capability" is deny (downgrade), not allow.**

### 3.4 Asymmetric down-only route clamp (Plane A)

At serving time, a per-call **requested** model is compared to the principal's **license ceiling** (the model produced by §3.2–3.3). The clamp is deliberately **asymmetric**:

- `requested` strictly more capable than `ceiling` → **rewrite down** to `ceiling`.
- `requested` equal to or less capable than `ceiling` → **pass unchanged** (a cheap-task request is always respected — the governor never *upgrades* a caller, so it never inflates cost).
- `requested` **unknown** (rank -1) at this plane → **pass unchanged**. The route plane is deliberately *fail-open* (see §3.7) and leaves unknown ids to the fail-closed seat-cap authority; breaking live routing on a guard error is worse than one unrecognized id slipping to the seat gate.
- **fail-closed routes are skipped entirely** — certain routes (e.g. an LLM-as-judge that must pin an exact model for reproducibility/safety) opt out; the guard must never rewrite their pinned model.

```mermaid
sequenceDiagram
  participant Caller
  participant Guard as Route Guard (Plane A)
  participant Resolver
  participant Provider as Inference call
  Caller->>Guard: call(principalId, requested, failClosed?)
  alt failClosed route
    Guard-->>Provider: requested (pinned, no clamp)
  else persona-attributed
    Guard->>Resolver: ceiling = resolve(principalId).model  (cached, short TTL)
    Resolver-->>Guard: ceiling
    alt requested more capable than ceiling
      Guard-->>Provider: ceiling  (rewrite DOWN)
    else at/below or unknown
      Guard-->>Provider: requested  (pass)
    end
  end
```

### 3.5 Workstation injection (Plane B)

Autonomous agents run a coding CLI on isolated workstations that read their model and operational budget from a **secret/environment** at process start — the gateway guard cannot reach inside them. Plane B therefore *pushes* the resolution outward: for each agent principal, resolve its entitlement, then write into the workstation's secret a bundle of keys — the **resolved model**, a **per-tier fallback model**, and a **per-tier operational envelope** (a maximum thinking-token budget and a maximum output-token budget). The station **self-complies on its next restart**. Because the model *follows the license*, rebuilt or newly-provisioned stations converge automatically; there is no per-station model configuration to drift.

The per-tier envelope numbers are empirically tuned and are **[WITHHELD — trade secret]** in this disclosure; the *mechanism* (a per-tier envelope injected alongside the model) is what is disclosed.

### 3.6 Worker sync (Plane C) and drift audit

Background cognitive workers read a persisted `preferred_model`. Plane C resolves each worker-backed principal and **writes the resolved model into that column, idempotently** — writing only when the stored value differs, so re-runs cause no churn. This guarantees a background summarizer, a planner loop, and the front-door route all speak through the *same* entitlement.

The **drift auditor** closes the loop: read-only, it walks every principal, computes the policy model, reads the *stored* model (override or preferred), and flags any disagreement. It is CI-friendly (non-zero exit on drift) and is the reconciliation guarantee that the three planes have not diverged from policy over time.

```mermaid
flowchart LR
  subgraph Kernel[One resolution kernel]
    RES[resolvePolicyModel]
  end
  RES --> A[Plane A: route guard - clamp live calls DOWN]
  RES --> B[Plane B: inject secret - model + envelope to agent CLIs]
  RES --> C[Plane C: worker sync - write preferred_model]
  A --> AUD[Drift auditor: stored vs policy]
  B --> AUD
  C --> AUD
  AUD -->|drift found| ALERT[report / CI fail]
  AUD -->|clean| OK[reconciled]
```

### 3.7 Feature-gating and failure posture

Both the resolver and the route guard are **double feature-gated** (each behind its own boolean flag, default off) so the mechanism is inert until deliberately enabled and can be dark-launched. The **route guard is fail-open**: any error in resolution returns "no clamp," so a transient DB or config failure never breaks live serving — the correctness cost (one call possibly un-clamped) is strictly less than the availability cost (routing outage). The **seat-cap clamp is fail-closed** on unknown ids, because it is the authoritative capability gate and the correct default there is deny/downgrade. This split — *fail-open where availability dominates, fail-closed where capability authority dominates* — is a designed property, not an accident.

---

## 4. Data model

The governor needs only a compact schema; `schema.sql` in the reference gives an illustrative shape.

- **`entitlement`** — one row per principal: `principal_id`, `license` (the lever), `role`, `seat_type`, nullable `model_override`, `preferred_model` (Plane C target). This is the *single source of the lever*.
- **`policy_config`** — a key/value store for the four maps (`TIER_ORDER`/`tierModelMap`, `licenseTierMap`, `roleExceptions`, `seatCapMap`, `tierWorkflowMap`). All model ids and tier bindings live here, **not in code** — so a model migration is a config change, not a code change.
- **`workstation_secret`** — a registry of which secret name backs which agent principal (Plane B target).
- **`drift_log`** — append-only audit rows: `principal_id`, `stored`, `expected`, `source`, `observed_at`.

The invariant tying them together: **the resolved model everywhere is a pure function of `entitlement` × `policy_config`.** Nothing else may originate a model id.

---

## 5. Worked example

Consider six principals resolved by the reference implementation (illustrative model ids `model-tier-0..3`, most→least capable):

| Principal | license | role | seat | override | Resolved | Source | Capped? |
|---|---|---|---|---|---|---|---|
| `user-premium` | premium | user | max | — | `model-tier-1` | license | no |
| `user-standard` | standard | user | pro | — | `model-tier-2` | license | no |
| `eng-architect` | standard | architect | pro | — | `model-tier-2` | role-exception | **yes** (seat pro clamps frontier→standard) |
| `eng-builder` | standard | engineer | pro | — | `model-tier-2` | license | no |
| `bad-override` | standard | user | pro | `some-foreign-model-x` | `model-tier-2` | override | **yes — FAIL-CLOSED** (unknown id → seat) |
| `cheap-override` | premium | user | max | `model-tier-3` | `model-tier-3` | override | no (cheaper override honoured) |

Two rows are instructive. `eng-architect` shows the **exception raising the tier but the seat still bounding it** — the exception is not a bypass of the physical seat. `bad-override` shows the **fail-closed arm**: an unrecognized override is not trusted to the top model; it is driven to the seat ceiling.

Now route-time (Plane A) for the *same* principals:

| Caller | requested | Outcome |
|---|---|---|
| `user-standard` | `model-tier-0` (top) | **CLAMP DOWN → `model-tier-2`** |
| `user-standard` | `model-tier-3` (cheap) | pass → `model-tier-3` |
| `user-premium` | `model-tier-0` | **CLAMP DOWN → `model-tier-1`** |
| `user-standard` | `unknown-foreign` | pass (route plane fail-open; seat-cap plane is the authority) |
| judge route | `model-tier-1` | **PIN** (fail-closed route skipped) |

Plane B then writes `PERSONA_MODEL=model-tier-2` plus the standard-tier envelope into `eng-builder`'s workstation secret; Plane C writes `model-tier-2` into its `preferred_model` (and *skips* on a second pass — idempotent); and the drift auditor, given a tampered `eng-builder` sitting on `model-tier-0`, reports exactly one drift: `stored=model-tier-0 expected=model-tier-2`. The reference `example.js` reproduces this transcript deterministically and offline.

---

## 6. Prior-art delta

| Dimension | Allowlist / access groups | Fallback chains | Seat counting | RBAC route perms | **This mechanism** |
|---|---|---|---|---|---|
| Model comparison | set membership (binary) | error-triggered swap | n/a | binary | **ordinal rank (total order)** |
| Over-request handling | reject | untouched (only on error) | n/a | reject | **rewrite DOWN to ceiling** |
| At/below request | permit if listed | n/a | n/a | permit if allowed | **pass unchanged (no upgrade)** |
| Unknown id | reject or permit (config) | n/a | n/a | reject | **fail-closed to seat ceiling** |
| Trigger | key/role | provider failure | seat count | role | **entitlement lever (license)** |
| Surfaces enforced | gateway only | gateway only | license server | gateway only | **gateway + agent CLIs + workers** |
| Reconciliation | — | — | seat report | — | **drift auditor (stored vs policy)** |

**The novelty nub.** The disclosed mechanism performs **asymmetric ordinal capability substitution — rewrite-down, pass-through at-or-below, fail-closed-unknown — anchored to a single mutable entitlement lever and propagated identically across an inference gateway, agent command-line runtimes, and background workers, with an auditor that reconciles stored model state against the resolved policy.** No prior approach combines ordinal down-substitution (versus binary permit/reject), entitlement anchoring (versus failure- or role-triggering), and tri-surface propagation with drift closure. It is distinct from **fallback suppression** (which is failure-driven, not entitlement-driven) and from **seat counting** (which governs principal quantity, not per-principal capability).

---

## 7. Claims

The following are written in patent-style to delimit the disclosed subject matter and place it in the public domain. They are **not** a grant of rights; they define what this publication discloses as prior art.

### Independent claim

**1.** A method for governing large-language-model invocation, comprising: maintaining, for each of a plurality of principals, an entitlement record including a license identifier; maintaining an ordinal capability ranking that assigns each of a plurality of models a position in a total order from most to least capable; resolving, for a principal, a model by applying a fixed precedence in which a per-principal model override, if present, takes priority, else a role-exception rule, else a mapping from the license identifier to a capability tier, else a role mapping, else a default; clamping the resolved model to a capability ceiling associated with the principal's seat, wherein a resolved model whose capability position is absent from the ordinal ranking is substituted with the ceiling model (fail-closed); and enforcing the resolved model at a request-serving plane by substituting a requested model that is more capable than a license-derived ceiling with the ceiling model while passing a requested model at or below the ceiling unchanged, and further propagating the resolved model to at least one out-of-band execution surface distinct from the request-serving plane.

### Dependent / prose claims

**2.** The method of claim 1 wherein the request-serving plane substitution is *asymmetric*: it rewrites strictly downward and never substitutes a more-capable model for a less-capable request.

**3.** The method of claim 1 wherein a subset of serving routes are designated fail-closed and are excluded from the request-serving substitution, their model remaining pinned.

**4.** The method of claim 1 wherein the request-serving plane is fail-open, such that any error in resolution results in the requested model being passed unchanged.

**5.** The method of claim 1 wherein the seat-cap clamp is fail-closed, such that an unrecognized model identifier is downgraded to the seat ceiling rather than permitted.

**6.** The method of claim 1 wherein the license identifier is a mutable lever such that changing it re-resolves the principal's model across all enforcement planes without modifying any model identifier stored in program code.

**7.** The method of claim 1 wherein a role-exception rule is expressed as a case-insensitive pattern matched against a principal role and, when matched, yields a capability tier that overrides the license-derived tier but remains subject to the seat-cap clamp.

**8.** The method of claim 1 wherein the out-of-band execution surface is an agent command-line runtime provisioned by writing the resolved model into a secret or environment read by the runtime at start.

**9.** The method of claim 8 wherein the writing further includes a per-tier operational envelope comprising at least a maximum reasoning-token budget and a maximum output-token budget associated with the resolved capability tier.

**10.** The method of claim 1 wherein a further out-of-band execution surface is a background worker whose persisted preferred-model field is written with the resolved model idempotently, a write occurring only when the stored value differs.

**11.** The method of claim 1 further comprising a drift audit that, for each principal, compares a stored model against the resolved policy model and reports any disagreement.

**12.** The method of claim 11 wherein the drift audit is read-only and returns a non-success status when any disagreement is found, for use as a continuous-integration gate.

**13.** The method of claim 1 wherein the ordinal capability ranking, the license-to-tier mapping, the role-exception rules, and the seat-cap ceilings are all supplied by external configuration rather than program code.

**14.** The method of claim 1 wherein the resolution result at the request-serving plane is cached per principal for a bounded time-to-live to avoid re-resolution on every call.

**15.** The method of claim 1 wherein the enforcement is inert until each of a resolver feature flag and a route-guard feature flag is independently enabled.

**16.** The method of claim 1 wherein an override model whose capability position is present in the ordinal ranking and at or below the seat ceiling is passed unchanged, permitting a deliberately cheaper model selection.

**17.** A system comprising one or more processors and memory storing instructions that, when executed, carry out the method of any of claims 1–16, the system exposing a single resolution kernel consumed by the request-serving plane, the agent-runtime provisioner, and the background-worker synchronizer.

---

## Appendix A — Glossary

- **Principal** — a governed identity: a human user or an autonomous persona/agent.
- **Lever** — the single mutable field (license tier) that drives capability.
- **Ordinal ladder** — the total order over capability tiers; index 0 is most capable.
- **Rank -1** — a model id absent from the ladder; "unknown capability."
- **Seat cap** — the capability ceiling of a physical seat/entitlement; always applied.
- **Rewrite-down / pass-through / fail-closed** — the three arms of ordinal substitution.
- **Plane** — an execution surface where a model can be selected (gateway route, agent CLI, background worker).
- **Drift** — a stored model that disagrees with the resolved policy model.

## Appendix B — Reference implementation map

| File | Role |
|---|---|
| `src/core.js` | Pure primitives: ordinal ranking, strict-precedence resolution, seat-cap fail-closed clamp, down-only ceiling clamp. No I/O. |
| `src/planes.js` | The three enforcement planes + drift auditor, over injected stubs (entitlement read, secret patch, worker read/write). No kubectl/DB/providers. |
| `src/example.js` | Offline, deterministic end-to-end demonstration; prints the §5 transcript. |
| `src/schema.sql` | Illustrative data model (entitlement, policy config, workstation registry, drift log). |

## Appendix C — Withheld constants

The following are empirically tuned in production and are deliberately **[WITHHELD — trade secret]**; the *mechanism* is fully disclosed without them: the per-tier maximum reasoning-token and output-token budgets in the operational envelope, the route-guard cache time-to-live, and the precise membership and ordering of the production capability ladder. None is necessary to practice the disclosed method; any operator supplies their own via configuration.

## Appendix D — Provenance and licensing

Published 2026-07-03 by Gus IT LLC (Florida, USA), authored by Gustavo Assuncao, PhD. The text and diagrams of this disclosure are released for public prior-art purposes. The accompanying reference implementation is dual-licensed **AGPL-3.0-or-later OR commercial**; commercial licensing inquiries: gus@gusit.de. Nothing herein grants patent rights; the intent is defensive — to bar patenting of the disclosed mechanism by placing it in the public domain of ideas as of the publication date.
