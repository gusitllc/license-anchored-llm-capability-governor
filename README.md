# License-Anchored LLM Capability Governor — Defensive Publication

**Public prior art.** This repository publishes, in enabling detail and with a clean-room reference implementation, a mechanism for governing *which* large-language-model each principal may invoke — and enforcing it, asymmetrically and fail-closed, across an inference gateway, agent command-line runtimes, and background workers.

> **Purpose:** to establish dated, public, enabling prior art over the disclosed mechanism so that no third party can patent it. Publication date **2026-07-03**.

---

## What this is

Most "model access control" is an **allowlist**: a caller may use model X or is rejected. That treats models as an unordered set of names and enforces only at one gateway.

This publication discloses something different — a **License-Anchored LLM Capability Governor** that:

- imposes an **ordinal capability ladder** over models (most→least capable);
- anchors one **entitlement lever** (a license tier) to a rank via a **strict resolution precedence** — override → role-exception regex → license map → legacy role map → default;
- **clamps** the result to the physical seat's ceiling, where an **unknown override id fails closed** to the ceiling instead of being trusted;
- performs **asymmetric ordinal substitution** on live calls — **rewrite-down** an over-capable request, **pass-through** an at-or-below request, **never upgrade** — and **skips fail-closed judge routes**;
- **propagates the same resolution** into agent workstation secrets (model + per-tier thinking/output budgets) and background workers' `preferred_model`; and
- **audits drift**, flagging any principal whose stored model disagrees with policy.

The one-sentence essence: **change one license field, and the best-model-you're-allowed follows you everywhere — downgraded when you overreach, refused an upgrade you can't prove, and reconciled by an auditor.**

## Why publish defensively

The mechanism is easy to describe once seen but was non-obvious to assemble: it fuses entitlement economics, ordinal capability reasoning, a fail-closed security posture, and multi-surface propagation into one governor. By disclosing it publicly with a working reference, we place it in the public domain of ideas and **bar others from patenting it**, while offering the code for free adoption.

## Repository layout

| Path | What |
|---|---|
| [`DEFENSIVE-PUBLICATION.md`](./DEFENSIVE-PUBLICATION.md) | The full ~5,000-word disclosure: mechanism, data model, worked example, prior-art delta, claims, appendices. |
| [`docs/FIGURES.md`](./docs/FIGURES.md) | Supplementary Mermaid diagrams with captions. |
| [`docs/PRIOR-ART.md`](./docs/PRIOR-ART.md) | Real references, a delta table, and the honest novelty nub. |
| [`docs/OPEN-SOURCE-APP.md`](./docs/OPEN-SOURCE-APP.md) | How the reference becomes a deployable app + an AKS/Kubernetes sketch. |
| [`src/`](./src/) | Clean-room, dependency-free, offline-runnable Node.js (ESM) reference. |

## Run the reference

No dependencies, no network, no credentials. Node ≥ 18.

```bash
cd src
node example.js
```

It prints a deterministic transcript: strict-precedence resolution, the seat-cap **fail-closed** on an unknown override, the **down-only** route clamp (including a cheap-task pass-through and a pinned judge route), workstation injection, idempotent worker sync, and a drift report.

## Scope and honesty

Prior-art proximity is **moderate**: LiteLLM's model access groups are the closest baseline (binary permit/reject at a proxy). The disclosed novelty is the *conjunction* — ordinal down-substitution + entitlement anchoring + tri-plane propagation + fail-closed-unknown + drift reconciliation — not any single ingredient. See [`docs/PRIOR-ART.md`](./docs/PRIOR-ART.md).

Empirically tuned constants (per-tier token budgets, the route-guard cache TTL, and the production ladder's exact membership) are **withheld as trade secrets** and are unnecessary to practice the disclosed method.

## License

Dual-licensed: **AGPL-3.0-or-later OR commercial**.

- The reference implementation in `src/` is offered under **AGPL-3.0-or-later** — derivatives that serve users over a network must publish their source under the same terms.
- A **commercial license** for closed/proprietary use is available from **Gus IT LLC**. Contact: **gus@gusit.de**.

The prose and diagrams of the disclosure are published for defensive prior-art purposes. Nothing here grants patent rights; the intent is to prevent the disclosed mechanism from being patented.

---

**Author:** Gustavo Assuncao, PhD · **Publisher:** Gus IT LLC (Florida, USA) · **Date:** 2026-07-03 · **Version:** 1.0
