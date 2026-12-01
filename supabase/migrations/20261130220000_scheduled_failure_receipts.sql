CREATE TABLE public.scheduled_failure_receipts (
 repository text NOT NULL CHECK (repository = 'jussray/founder-control-room'),
 run_id bigint NOT NULL CHECK (run_id > 0),
 run_attempt integer NOT NULL CHECK (run_attempt > 0),
 head_sha text NOT NULL CHECK (head_sha ~ '^[a-f0-9]{40}$'),
 disposition text NOT NULL CHECK (disposition IN ('review-required','historical')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (repository, run_id, run_attempt, head_sha)
);
ALTER TABLE public.scheduled_failure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scheduled_failure_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.scheduled_failure_receipts TO service_role;
