-- REVIEW CANDIDATE ONLY: additive, rollback-only after the existing ip_protection_postgres.sql schema.
-- No provider, authorized caller, grant activation, control event or existing migration is created.
-- For isolated replay ONLY: replay existing review candidate into a disposable schema first.
begin;
-- Explicit mediated-only FK. Do not bind event to mutable current state/version:
-- a separately reviewed signed observation writer must transactionally bind the decision
-- to its exact historical grant version, authorization and provider witness.
alter table public.ip_access_grants add constraint ip_access_grant_observation_authority_unique
  unique (tenant_id,project_id,id,authority);
create table public.ip_access_events (
  id uuid primary key,
  tenant_id text not null,
  project_id uuid not null,
  grant_id uuid not null,
  authority text not null default 'fcr-mediated' check(authority='fcr-mediated'),
  grant_version bigint not null check(grant_version>=1),
  source_release_sha text not null check(source_release_sha ~ '^[a-f0-9]{40}$'),
  decision text not null check(decision in ('access_verified','access_denied','outcome_unverified')),
  receipt_digest text not null check(receipt_digest ~ '^[a-f0-9]{64}$'),
  provider_witness_digest text check(provider_witness_digest is null or provider_witness_digest ~ '^[a-f0-9]{64}$'),
  observed_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  check(observed_at<=recorded_at),
  check((decision='access_verified' and provider_witness_digest is not null) or
        (decision<>'access_verified' and provider_witness_digest is null)),
  foreign key(tenant_id,project_id,grant_id,authority)
    references public.ip_access_grants(tenant_id,project_id,id,authority) on delete restrict,
  unique(tenant_id,project_id,receipt_digest)
);
create index ip_access_observation_scope_time on public.ip_access_events(tenant_id,project_id,observed_at,id);
alter table public.ip_access_events enable row level security;
revoke all on public.ip_access_events from public,anon,authenticated,service_role;
-- Scoped server read adapter only, not an owner authorization proof by itself.
grant select (id,tenant_id,project_id,grant_id,authority,grant_version,source_release_sha,decision,
              receipt_digest,provider_witness_digest,observed_at,recorded_at)
  on public.ip_access_events to service_role;
-- No writer, policy, public RPC, automatic seed, role grant, provider hook or active grant.
rollback;
