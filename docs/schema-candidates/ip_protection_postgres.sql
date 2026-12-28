-- REVIEW CANDIDATE ONLY. Not an applied production migration.
-- FCR uses Postgres/Supabase, not D1. Never run against production without exact
-- founder approval and an isolated migration/RLS/rollback witness. No data deletes.
begin;
create table public.ip_assets (
  id uuid primary key default gen_random_uuid(), tenant_id text not null,
  project_id uuid not null references public.projects(id) on delete restrict,
  asset_key text not null, asset_type text not null check(asset_type in ('repository','domain','application','design','content','prompt','skill','workflow')),
  visibility text not null check(visibility in ('public','private','restricted')),
  source_ref text not null, first_recorded_at timestamptz not null default now(),
  last_verified_at timestamptz, unique(tenant_id,project_id,id), unique(tenant_id,project_id,asset_key)
);
create table public.ip_fingerprints (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'), commit_sha text check(commit_sha is null or commit_sha ~ '^[a-f0-9]{40}$'),
  recorded_at timestamptz not null default now(),
  foreign key(tenant_id,project_id,asset_id) references public.ip_assets(tenant_id,project_id,id) on delete restrict,
  unique(tenant_id,project_id,asset_id,sha256)
);
create table public.ip_discoveries (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  public_source_ref text not null, relationship text not null check(relationship in ('possible_match','fork','dependency','copy_candidate','remix_candidate','impersonation_candidate','reference')),
  assessment text not null default 'unreviewed' check(assessment in ('unreviewed','reviewed','dismissed')),
  five_w_one_h jsonb not null, first_seen_at timestamptz not null,
  foreign key(tenant_id,project_id,asset_id) references public.ip_assets(tenant_id,project_id,id) on delete restrict,
  unique(tenant_id,project_id,asset_id,id)
);
create table public.ip_evidence (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  discovery_id uuid not null, artifact_sha256 text not null check(artifact_sha256 ~ '^[a-f0-9]{64}$'),
  evidence_digest text not null check(evidence_digest ~ '^[a-f0-9]{64}$'), immutable_source_ref text,
  vault_object_ref text, recorded_at timestamptz not null default now(),
  foreign key(tenant_id,project_id,asset_id,discovery_id) references public.ip_discoveries(tenant_id,project_id,asset_id,id) on delete restrict,
  unique(tenant_id,project_id,asset_id,id), unique(tenant_id,project_id,asset_id,evidence_digest)
);
create table public.ip_chain_of_custody (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  evidence_id uuid not null, sequence bigint not null check(sequence>=1), prior_digest text,
  digest text not null check(digest ~ '^[a-f0-9]{64}$'), recorded_at timestamptz not null default now(),
  check((sequence=1 and prior_digest is null) or (sequence>1 and prior_digest is not null and prior_digest ~ '^[a-f0-9]{64}$')),
  foreign key(tenant_id,project_id,asset_id,evidence_id) references public.ip_evidence(tenant_id,project_id,asset_id,id) on delete restrict,
  unique(tenant_id,project_id,asset_id,sequence), unique(tenant_id,project_id,asset_id,digest),
  unique(tenant_id,project_id,asset_id,sequence,digest),
  prior_sequence bigint generated always as (case when sequence>1 then sequence-1 else null end) stored,
  foreign key(tenant_id,project_id,asset_id,prior_sequence,prior_digest) references public.ip_chain_of_custody(tenant_id,project_id,asset_id,sequence,digest) on delete restrict
);
create table public.ip_scan_receipts (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null references public.projects(id) on delete restrict,
  provider text not null, status text not null check(status in ('completed','partial','excluded','failed','unknown')),
  reason_code text, observed_at timestamptz not null, source_ref text not null
);
create table public.ip_license_reviews (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  artifact_digest text not null check(artifact_digest ~ '^[a-f0-9]{64}$'),
  review_state text not null check(review_state in ('verified','unknown','withdrawn')),
  evidence_ref text not null, expires_at timestamptz not null, reviewed_at timestamptz not null,
  foreign key(tenant_id,project_id,asset_id) references public.ip_assets(tenant_id,project_id,id) on delete restrict,
  unique(tenant_id,project_id,asset_id,id)
);
create table public.ip_cases (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null, discovery_id uuid not null,
  status text not null default 'founder_review_required' check(status in ('founder_review_required','reviewed','closed')),
  created_at timestamptz not null default now(),
  foreign key(tenant_id,project_id,asset_id,discovery_id) references public.ip_discoveries(tenant_id,project_id,asset_id,id) on delete restrict
);
-- Two access/control additions to the original eight-table proposal.
create table public.ip_access_grants (
  id uuid primary key default gen_random_uuid(), tenant_id text not null, project_id uuid not null, asset_id uuid not null,
  recipient_subject text not null, license_id uuid not null, artifact_digest text not null check(artifact_digest ~ '^[a-f0-9]{64}$'),
  authority text not null check(authority in ('fcr-mediated','independent-copy')),
  state text not null default 'suspended' check(state in ('active','suspended','revoked')),
  version bigint not null default 1 check(version>=1), expires_at timestamptz not null, pending_event_id uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(authority='fcr-mediated' or pending_event_id is null),
  foreign key(tenant_id,project_id,asset_id,license_id) references public.ip_license_reviews(tenant_id,project_id,asset_id,id) on delete restrict,
  unique(tenant_id,project_id,id)
);
create table public.ip_control_events (
  event_id uuid not null, phase text not null check(phase in ('authorization','outcome')),
  tenant_id text not null, project_id uuid references public.projects(id) on delete restrict, grant_id uuid,
  scope text not null check(scope in ('grant','project','portfolio')),
  action text not null check(action in ('revoke','restore','suspend','pause','resume')),
  approval_id text not null, receipt_id text not null unique,
  receipt_digest text not null check(receipt_digest ~ '^[a-f0-9]{64}$'),
  signing_kid text not null, signature_algorithm text not null check(signature_algorithm='ES256'), signature text not null,
  prior_version bigint not null check(prior_version>=1),
  new_version bigint not null check(new_version=prior_version+1), global_revision bigint not null check(global_revision>=1),
  project_revision bigint, payload_digest text not null check(payload_digest ~ '^[a-f0-9]{64}$'),
  provider_outcome text not null check(provider_outcome in ('pending','verified','unverified')), provider_ref text,
  occurred_at timestamptz not null default now(), primary key(event_id,phase),
  authorization_event_id uuid generated always as (case when phase='outcome' then event_id else null end) stored,
  authorization_phase text generated always as (case when phase='outcome' then 'authorization' else null end) stored,
  target_binding text generated always as (scope || ':' || coalesce(project_id::text,'') || ':' || coalesce(grant_id::text,'') || ':' || action || ':' || prior_version::text || ':' || new_version::text || ':' || global_revision::text || ':' || coalesce(project_revision::text,'')) stored,
  unique(event_id,phase,tenant_id,payload_digest,approval_id,target_binding),
  unique(event_id,phase,tenant_id,project_id,grant_id),
  foreign key(authorization_event_id,authorization_phase,tenant_id,payload_digest,approval_id,target_binding) references public.ip_control_events(event_id,phase,tenant_id,payload_digest,approval_id,target_binding) on delete restrict,
  check((scope='grant' and grant_id is not null and project_id is not null and project_revision is not null and project_revision>=1 and action in ('revoke','restore','suspend')) or
        (scope='project' and grant_id is null and project_id is not null and project_revision is not null and project_revision>=1 and action in ('pause','resume')) or
        (scope='portfolio' and grant_id is null and project_id is null and project_revision is null and action in ('pause','resume'))),
  check((phase='authorization' and provider_outcome='pending' and provider_ref is null) or
        (phase='outcome' and (provider_outcome='unverified' or (provider_outcome='verified' and provider_ref is not null)))),
  foreign key(tenant_id,project_id,grant_id) references public.ip_access_grants(tenant_id,project_id,id) on delete restrict
);
create unique index ip_control_single_approval on public.ip_control_events(approval_id) where phase='authorization';
create index ip_control_grant_events on public.ip_control_events(tenant_id,project_id,grant_id,occurred_at);
-- Barrier revisions derive from append-only events, never from a caller flag.
create unique index ip_portfolio_barrier_revision on public.ip_control_events(tenant_id,new_version) where scope='portfolio' and phase='authorization';
create unique index ip_project_barrier_revision on public.ip_control_events(tenant_id,project_id,new_version) where scope='project' and phase='authorization';
-- A pending grant must refer to its own authorization, not another project's event.
alter table public.ip_access_grants add column pending_event_phase text generated always as (case when pending_event_id is null then null else 'authorization' end) stored;
alter table public.ip_access_grants add constraint ip_grant_pending_authorization_fk foreign key(pending_event_id,pending_event_phase,tenant_id,project_id,id) references public.ip_control_events(event_id,phase,tenant_id,project_id,grant_id) on delete restrict;
-- All new tables stay private. No anon/authenticated access. No service-role delete.
-- Append-only tables permit insertion only; no client-supplied execution receipts.
-- Production writes require separately reviewed trusted transactional RPC and RLS witnesses.
do $$ declare t text; begin
  foreach t in array array['ip_assets','ip_fingerprints','ip_discoveries','ip_evidence','ip_chain_of_custody','ip_scan_receipts','ip_license_reviews','ip_cases','ip_access_grants','ip_control_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role',t);
    execute format('grant select on public.%I to service_role',t);
  end loop;
end $$;
-- Deliberately no write grant or RPC here: a provider-backed, signed approval
-- reservation and outcome transaction must be independently reviewed and applied
-- before granting write access. A schema candidate is not authorization.
rollback;
