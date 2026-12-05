CREATE TABLE public.scheduled_failure_receipts (
  repository text NOT NULL CHECK (repository = 'jussray/founder-control-room'),
  classifier_sha text NOT NULL CHECK (classifier_sha ~ '^[a-f0-9]{40}$'),
  run_id bigint NOT NULL CHECK (run_id > 0),
  run_attempt integer NOT NULL CHECK (run_attempt > 0),
  head_sha text NOT NULL CHECK (head_sha ~ '^[a-f0-9]{40}$'),
  workflow_id bigint NOT NULL CHECK (workflow_id > 0),
  workflow_name text NOT NULL CHECK (length(workflow_name) BETWEEN 1 AND 200),
  run_conclusion text NOT NULL CHECK (run_conclusion IN ('failure', 'cancelled', 'timed_out', 'action_required', 'stale', 'startup_failure', 'skipped', 'neutral')),
  disposition text NOT NULL CHECK (disposition IN ('security-or-authority-review', 'payment-review', 'executed-failure-review', 'interrupted-review', 'conditional-job-review', 'zero-step-failure-review', 'workflow-no-jobs', 'historical-head', 'superseded-attempt')),
  recommended_owner text CHECK (recommended_owner IS NULL OR length(recommended_owner) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (repository, run_id, run_attempt, head_sha)
);
ALTER TABLE public.scheduled_failure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scheduled_failure_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.scheduled_failure_receipts TO service_role;
