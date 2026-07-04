# Prior Art

This note situates the disclosed mechanism against the nearest real, citable prior art and states, honestly, the narrow band that is novel.

## Nearest references

1. **LiteLLM — Virtual Keys, Teams, and Model Access Groups.** BerriAI/litellm documents binding a virtual API key (or team) to a permitted set of models ("model access groups"); a request for a model outside the set is rejected. This is the *closest* prior art and the correct baseline: it is **binary set membership** enforced at a proxy. It does not rank models ordinally, cannot rewrite an over-permission request *down* to a best-allowed model (it rejects), and enforces only at the proxy — not inside a customer's agent CLIs or background workers.

2. **OpenAI / Anthropic project-and-key model permissions.** Provider dashboards let an org restrict which models a project or API key may call. Again binary allow/deny per model, single-surface (the provider endpoint), and with no notion of "give them the best they're entitled to."

3. **Cloud API gateways (Kong, Apigee, AWS API Gateway) with RBAC/plan tiers.** These gate *routes* and *quota* by consumer plan. They throttle volume and permit/deny endpoints; they do not perform capability-ordinal model substitution keyed to a per-principal entitlement, nor propagate a chosen model to other execution surfaces.

4. **LLM router / fallback frameworks (LiteLLM Router, LangChain fallbacks, OpenRouter routing).** These substitute models on **failure** (error, timeout, rate-limit) or by heuristic cost/latency routing. Substitution is **failure- or heuristic-triggered**, not **entitlement-triggered**; a healthy call by an over-entitled principal is never clamped by a fallback chain.

5. **Software license / seat-management systems (FlexNet, per-seat SaaS license servers).** These count consuming seats and block the (N+1)th. They govern **principal quantity**, not **per-principal capability**, and perform no request rewriting.

6. **RBAC / ABAC policy engines (OPA/Rego, Cedar).** General authorization engines can express "role R may call model M." That is binary and, as typically deployed, single-surface; expressing *ordinal down-substitution with fail-closed-unknown across three planes plus drift reconciliation* is not a primitive these provide — it is an application one would have to build, which is exactly this disclosure.

## Delta table

| Capability | LiteLLM access groups | Provider key perms | Fallback routers | Seat mgmt | RBAC engines | **This** |
|---|---|---|---|---|---|---|
| Ordinal model comparison | ✗ (set) | ✗ | partial (cost heuristic) | ✗ | ✗ | ✓ total order |
| Rewrite over-request *down* | ✗ (reject) | ✗ | only on failure | ✗ | ✗ | ✓ |
| Pass at/below unchanged | ✓ (if listed) | ✓ | n/a | n/a | ✓ | ✓ |
| Fail-closed on unknown id | config | config | ✗ | n/a | ✓ | ✓ (seat plane) |
| Anchored to one entitlement lever | key | key | ✗ | seat count | role | ✓ license |
| Enforced on gateway **and** agent CLIs **and** workers | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Drift reconciliation of stored vs policy | ✗ | ✗ | ✗ | seat report | ✗ | ✓ |

## The honest novelty nub

Each *ingredient* exists somewhere: allowlists gate models; routers substitute on failure; RBAC engines evaluate policy; license servers key on entitlement. What is **not** present in the prior art — and is the disclosed contribution — is their specific composition:

> **Asymmetric ordinal capability substitution (rewrite-down / pass-at-or-below / fail-closed-unknown) anchored to a single mutable entitlement lever and propagated by one resolution kernel across an inference gateway, agent command-line runtimes, and background cognitive workers, with a drift auditor reconciling stored model state against the resolved policy.**

Removing any clause lands on existing art: drop *ordinal down-substitution* and it is an allowlist; drop *entitlement anchoring* and it is a fallback chain; drop *tri-plane propagation* and it is a single-surface route guard; drop *fail-closed-unknown* and it is a trusting rewrite. The novelty is the conjunction — moderate in size, but real, and it is this conjunction the publication places into the public domain.
