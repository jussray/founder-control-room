begin;

-- Append-only, privacy-minimized evidence receipts for the existing Partner Pilot gate.
-- Store opaque digests and provider references only; never customer names, emails,
-- raw prompts, personal data, credentials, or fabricated/manual founder assertions.
create table public.partner_customer_evidence_receipts (
  id uuid primary key default gen_random_uuid(),
  opportunity_digest text not null check (opportunity_digest ~ '^[0-9a-f]{64}$'),
  external_customer_digest text not null check (external_customer_digest ~ '^[0-9a-f]{64}$'),
  task_digest text not null check (task_digest ~ '^[0-9a-f]{64}$'),
  deployment_sha text not null check (deployment_sha ~ '^[0-9a-f]{40}$'),
  bundle_digest text not null check (bundle_digest ~ '^[0-9a-f]{64}$'),
  receipt_type text not null check (receipt_type in (
    'customer_authorization',
    'delivery_owner_assignment',
    'production_operation',
    'quality_plan',
    'quality_result',
    'outcome_target',
    'customer_outcome',
    'agreement',
    'tenant_isolation',
    'billing',
    'support',
    'recovery'
  )),
  provider text not null check (length(trim(provider)) between 1 and 80),
  source_record_ref text not null check (length(trim(source_record_ref)) between 1 and 500),
  source_observed_at timestamptz not null,
  observed_at timestamptz not null,
  valid_from timestamptz,
  valid_through timestamptz,
  environment text check (environment is null or environment in ('production', 'staging', 'test')),
  evidence_digest text not null check (evidence_digest ~ '^[0-9a-f]{64}$'),
  signature_digest text check (signature_digest is null or signature_digest ~ '^[0-9a-f]{64}$'),
  verification_state text not null default 'unverified'
    check (verification_state in ('unverified', 'verified', 'rejected')),
  verification_method text,
  verified_at timestamptz,
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  ingested_at timestamptz not null default now(),
  unique (provider, source_record_ref),
  check (valid_through is null or valid_from is null or valid_through >= valid_from),
  check ((verification_state = 'verified') = (verified_at is not null)),
  check (verification_state <> 'verified' or
    (signature_digest is not null and verification_method is not null))
);

create index partner_customer_evidence_scope_idx
  on public.partner_customer_evidence_receipts
  (opportunity_digest, external_customer_digest, task_digest, deployment_sha, bundle_digest, observed_at);

create index partner_customer_evidence_verified_idx
  on public.partner_customer_evidence_receipts
  (verification_state, receipt_type, observed_at desc);

alter table public.partner_customer_evidence_receipts enable row level security;
revoke all on table public.partner_customer_evidence_receipts from public, anon, authenticated;
grant select, insert on table public.partner_customer_evidence_receipts to service_role;
revoke update, delete, truncate on table public.partner_customer_evidence_receipts from service_role;

comment on table public.partner_customer_evidence_receipts is
  'Append-only, privacy-minimized provider receipts consumed by the existing Partner Pilot verifier. Verified rows require an upstream signature-verification receipt; this table does not itself assert customer deployment readiness.';

commit;
