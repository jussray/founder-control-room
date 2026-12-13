-- Candidate schema: review and register as an additive migration before applying.
CREATE TABLE IF NOT EXISTS public.founder_editorial_draft_decisions (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  founder_user_id uuid NOT NULL,
  action text NOT NULL CHECK (action = 'editorial-draft-create'),
  provider text NOT NULL CHECK (provider IN ('mailchimp','resend','beehiiv')),
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  state text NOT NULL CHECK (state IN ('approved','consumed','revoked')),
  expires_at bigint NOT NULL CHECK (expires_at >= 0),
  consumed_at bigint CHECK (consumed_at >= 0),
  CHECK ((state = 'consumed') = (consumed_at IS NOT NULL))
);
ALTER TABLE public.founder_editorial_draft_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.founder_editorial_draft_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.founder_editorial_draft_decisions TO service_role;
