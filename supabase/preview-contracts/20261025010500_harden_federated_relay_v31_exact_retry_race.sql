\set ON_ERROR_STOP on

-- CI-only replay contract for the disposable Neon preview.
--
-- The preview branch is reused across synchronize events. When a migration
-- receipt already exists, the workflow re-runs that migration's preview
-- contract instead of the migration. The original v3.1 contract re-executes
-- the unchanged 20260913203000 migration, which replaces
-- federated_relay_accept_v31 with the pre-hardening definition. Without this
-- companion, the exact-retry hardening migration is then skipped by receipt
-- and the concurrent exact-retry proof regresses to
-- relay_source_sequence_not_next (psql exit 3) for the losing racer.
--
-- Migrations replay in filename order, so this contract re-applies the
-- hardening migration after the original on every preview run, first or
-- reused, keeping the post-lock duplicate recheck in force.

\ir ../migrations/20261025010500_harden_federated_relay_v31_exact_retry_race.sql

DO $$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'federated_relay_accept_v31';

  IF v_definition IS NULL
     OR position('where message_id = p_message_id' in v_definition) = 0
     OR position('where message_id = p_message_id' in v_definition)
        > position('raise exception ''relay_source_sequence_not_next''' in v_definition) THEN
    RAISE EXCEPTION 'relay_v31_preview_exact_retry_hardening_missing';
  END IF;
END
$$;
