-- schema.sql — Illustrative data model for the License-Anchored Capability
-- Governor. Clean-room, provider-agnostic. NO credentials, NO real model ids.
-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Copyright (c) 2026 Gus IT LLC. Dual-licensed (AGPL-3.0-or-later OR commercial).

-- The SINGLE lever per principal. Change `license`, and the resolved model
-- follows everywhere. `model_override` is optional and is subject to the
-- fail-closed seat-cap clamp. `preferred_model` is the Plane C (worker) target.
CREATE TABLE entitlement (
  principal_id     TEXT PRIMARY KEY,
  license          TEXT NOT NULL,          -- the lever: premium|max|standard|pro|...
  role             TEXT NOT NULL DEFAULT '',
  seat_type        TEXT NOT NULL DEFAULT 'api',  -- maps to a capability ceiling
  model_override   TEXT,                   -- optional; clamped, fail-closed if unknown
  preferred_model  TEXT,                   -- Plane C write-back target
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- All model ids, the ordinal ladder, and the maps live in CONFIG, never in code.
-- Stored as key -> JSON value. Keys (illustrative):
--   TIER_ORDER         ["frontier_design","frontier","standard","fast"]
--   TIER_MODEL_MAP     {"frontier":"model-tier-1", ...}
--   LICENSE_TIER_MAP   {"premium":"frontier","standard":"standard", ...}
--   ROLE_EXCEPTIONS    {"architect":"frontier"}
--   SEAT_CAP_MAP       {"max":"frontier","pro":"standard"}
--   TIER_WORKFLOW_MAP  {"frontier":{"fallback":"model-tier-2",...}}  -- budgets WITHHELD
CREATE TABLE policy_config (
  config_key   TEXT PRIMARY KEY,
  config_value JSONB NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Plane B registry: which secret backs which agent workstation.
CREATE TABLE workstation_secret (
  principal_id TEXT PRIMARY KEY REFERENCES entitlement(principal_id),
  secret_name  TEXT NOT NULL,
  namespace    TEXT NOT NULL DEFAULT 'platform'
);

-- Append-only drift audit log: stored model vs the resolved policy model.
CREATE TABLE drift_log (
  id           BIGSERIAL PRIMARY KEY,
  principal_id TEXT NOT NULL,
  stored       TEXT,
  expected     TEXT,
  source       TEXT,           -- override|role-exception|license|role|default
  observed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX drift_log_principal_idx ON drift_log (principal_id, observed_at DESC);

-- INVARIANT (enforced in application code, documented here):
--   resolved_model(principal) = f( entitlement row , policy_config )
-- Nothing else may originate a model id. A drift_log row is written whenever
-- a stored model disagrees with f(...).
