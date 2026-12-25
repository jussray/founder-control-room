-- Additive receipt only: existing delivery rows and evidence are preserved.
alter table public.external_code_use_digest_runs
  add column if not exists scan_coverage jsonb;
comment on column public.external_code_use_digest_runs.scan_coverage is
  'Bounded configured public discovery counters and runtime source stamp; null means historical/unverified. Not portfolio, license, or customer evidence.';
