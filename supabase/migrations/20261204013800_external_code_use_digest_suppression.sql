-- Preserve hourly scan evidence without misrepresenting a suppressed email as sent.
-- Apply before deploying the scheduler that writes the new terminal status.
alter table public.external_code_use_digest_runs
  drop constraint external_code_use_digest_runs_status_check,
  add constraint external_code_use_digest_runs_status_check
    check (status in ('running', 'sent', 'failed', 'suppressed'));
