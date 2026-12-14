-- Phase 1 isolated schema candidate. NOT a production migration.
-- Private tables; service-only RPC boundary. Cryptography is verified by the trusted
-- FCR signer before append; this database transaction independently fences keys and heads.
begin;
create schema fcr_awareness_private_v1;
revoke all on schema fcr_awareness_private_v1 from public, anon, authenticated, service_role;
grant usage on schema fcr_awareness_private_v1 to service_role;

create table fcr_awareness_private_v1.agent_keys (
  key_id text primary key check (key_id ~ '^[a-z0-9][a-z0-9_.:-]{0,127}$'),
  agent text not null,
  project text not null references public.projects(slug),
  repository text not null,
  environment text not null,
  public_key_pem text not null,
  key_fingerprint text not null check (key_fingerprint ~ '^[a-f0-9]{64}$'),
  event_types text[] not null check (cardinality(event_types) > 0),
  valid_from timestamptz not null,
  valid_until timestamptz,
  revoked_at timestamptz,
  check (valid_until is null or valid_until > valid_from)
);
create table fcr_awareness_private_v1.heads (
  project text not null references public.projects(slug),
  repository text not null,
  environment text not null,
  seq bigint not null default 0 check (seq >= 0),
  hash text not null default repeat('0',64) check (hash ~ '^[a-f0-9]{64}$'),
  primary key (project,repository,environment),
  check ((seq = 0) = (hash = repeat('0',64)))
);
create table fcr_awareness_private_v1.events (
  project text not null,
  repository text not null,
  environment text not null,
  seq bigint not null check (seq > 0),
  delivery_id text not null,
  key_id text not null references fcr_awareness_private_v1.agent_keys(key_id),
  previous_hash text not null check (previous_hash ~ '^[a-f0-9]{64}$'),
  hash text not null check (hash ~ '^[a-f0-9]{64}$' and hash <> repeat('0',64)),
  receipt jsonb not null,
  primary key (project,repository,environment,seq),
  unique (project,repository,environment,delivery_id),
  foreign key (project,repository,environment) references fcr_awareness_private_v1.heads(project,repository,environment)
);
alter table fcr_awareness_private_v1.agent_keys enable row level security;
alter table fcr_awareness_private_v1.heads enable row level security;
alter table fcr_awareness_private_v1.events enable row level security;
revoke all on all tables in schema fcr_awareness_private_v1 from public, anon, authenticated, service_role;

create function fcr_awareness_private_v1.reject_change() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  raise exception 'awareness history is append-only';
end $$;
create trigger awareness_events_immutable before update or delete or truncate
on fcr_awareness_private_v1.events for each statement
execute function fcr_awareness_private_v1.reject_change();
create trigger awareness_keys_no_truncate before truncate
on fcr_awareness_private_v1.agent_keys for each statement
execute function fcr_awareness_private_v1.reject_change();

create function fcr_awareness_private_v1.guard_key_change() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' and old.revoked_at is null and new.revoked_at is not null
     and (to_jsonb(old)-'revoked_at')=(to_jsonb(new)-'revoked_at') then
    return new;
  end if;
  raise exception 'key history is immutable except one-way revocation';
end $$;
create trigger awareness_key_history before update or delete
on fcr_awareness_private_v1.agent_keys for each row
execute function fcr_awareness_private_v1.guard_key_change();

create function fcr_awareness_private_v1.read_key(p_project text,p_repository text,p_environment text,p_key_id text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'agent',k.agent,'keyId',k.key_id,'project',k.project,'repository',k.repository,'environment',k.environment,
    'state',case when k.revoked_at is null then 'active' else 'revoked' end,
    'publicKey',k.public_key_pem,'keyFingerprint',k.key_fingerprint,'eventTypes',k.event_types,
    'validFrom',to_char(k.valid_from at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'validUntil',to_char(k.valid_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  from fcr_awareness_private_v1.agent_keys k
  where k.project=p_project and k.repository=p_repository and k.environment=p_environment and k.key_id=p_key_id
$$;
create function fcr_awareness_private_v1.read_head(p_project text,p_repository text,p_environment text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_build_object('sequence',h.seq::text,'hash',h.hash)
    from fcr_awareness_private_v1.heads h where h.project=p_project and h.repository=p_repository and h.environment=p_environment),
    jsonb_build_object('sequence','0','hash',repeat('0',64)))
$$;

create function fcr_awareness_private_v1.append_event(p_entry jsonb,p_key_fingerprint text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  i jsonb;
  k fcr_awareness_private_v1.agent_keys%rowtype;
  h fcr_awareness_private_v1.heads%rowtype;
  prior jsonb;
  candidate_seq bigint;
  observed timestamptz;
  issued timestamptz;
  received timestamptz;
  t timestamptz;
begin
  if jsonb_typeof(p_entry) is distinct from 'object' then raise exception 'invalid receipt'; end if;
  i:=p_entry->'intent';
  if jsonb_typeof(i) is distinct from 'object' then raise exception 'invalid intent'; end if;
  if not (p_entry ?& array['contract','sequence','previousHash','receivedAt','ledgerKeyId','intent','agentSignature','hash','ledgerSignature'])
    or (select count(*) from jsonb_object_keys(p_entry))<>9
    or exists(select 1 from jsonb_each(p_entry) j where j.key<>'intent' and jsonb_typeof(j.value)<>'string')
    or not (i ?& array['contract','agent','keyId','project','repository','environment','deliveryId','eventType','payloadHash','sourceObservedAt','issuedAt'])
    or (select count(*) from jsonb_object_keys(i))<>11
    or exists(select 1 from jsonb_each(i) j where jsonb_typeof(j.value)<>'string')
  then raise exception 'invalid receipt fields'; end if;
  if p_entry->>'contract'<>'fcr/awareness-event@1' or i->>'contract'<>'fcr/awareness-intent@1'
    or p_entry->>'sequence' !~ '^[1-9][0-9]{0,18}$'
    or p_entry->>'previousHash' !~ '^[a-f0-9]{64}$'
    or p_entry->>'hash' !~ '^[a-f0-9]{64}$' or p_entry->>'hash'=repeat('0',64)
    or p_entry->>'agentSignature' !~ '^[A-Za-z0-9_-]{86}$'
    or p_entry->>'ledgerSignature' !~ '^[A-Za-z0-9_-]{86}$'
    or p_entry->>'ledgerKeyId' !~ '^[a-z0-9][a-z0-9_.:-]{0,127}$'
    or i->>'payloadHash' !~ '^[a-f0-9]{64}$'
    or i->>'deliveryId' !~ '^[a-z0-9][a-z0-9_.:-]{0,127}$'
  then raise exception 'invalid signed envelope'; end if;
  candidate_seq:=(p_entry->>'sequence')::bigint;
  observed:=(i->>'sourceObservedAt')::timestamptz;
  issued:=(i->>'issuedAt')::timestamptz;
  received:=(p_entry->>'receivedAt')::timestamptz;
  select * into k from fcr_awareness_private_v1.agent_keys where key_id=i->>'keyId' for share;
  if not found or k.agent<>i->>'agent' or k.project<>i->>'project'
    or k.repository<>i->>'repository' or k.environment<>i->>'environment'
    or k.key_fingerprint is distinct from p_key_fingerprint or not (i->>'eventType'=any(k.event_types))
  then raise exception 'key scope not authorized'; end if;
  insert into fcr_awareness_private_v1.heads(project,repository,environment)
    values(k.project,k.repository,k.environment) on conflict do nothing;
  select * into strict h from fcr_awareness_private_v1.heads
    where project=k.project and repository=k.repository and environment=k.environment for update;
  t:=clock_timestamp();
  if k.revoked_at is not null or k.valid_from>t or (k.valid_until is not null and k.valid_until<=t)
    or issued<k.valid_from or observed>issued or issued>received
    or received>t+interval '5 seconds' or received<t-interval '30 seconds' or issued<t-interval '5 minutes'
  then raise exception 'key or intent outside acceptance window'; end if;
  select receipt into prior from fcr_awareness_private_v1.events
    where project=k.project and repository=k.repository and environment=k.environment and delivery_id=i->>'deliveryId';
  if found then
    if prior->'intent' is distinct from i or prior->>'agentSignature' is distinct from p_entry->>'agentSignature'
    then raise exception 'conflicting delivery identity'; end if;
    return jsonb_build_object('status','duplicate','entry',prior);
  end if;
  if h.seq=9223372036854775807 or candidate_seq<>h.seq+1 or p_entry->>'previousHash'<>h.hash
  then return jsonb_build_object('status','stale'); end if;
  insert into fcr_awareness_private_v1.events(project,repository,environment,seq,delivery_id,key_id,previous_hash,hash,receipt)
    values(k.project,k.repository,k.environment,candidate_seq,i->>'deliveryId',k.key_id,h.hash,p_entry->>'hash',p_entry);
  update fcr_awareness_private_v1.heads set seq=candidate_seq,hash=p_entry->>'hash'
    where project=k.project and repository=k.repository and environment=k.environment;
  return jsonb_build_object('status','stored','entry',p_entry);
end $$;

create function fcr_awareness_private_v1.read_delta(p_project text,p_repository text,p_environment text,p_since text,p_through text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare first_seq bigint; last_seq bigint; current_seq bigint;
begin
  if p_since is null or p_through is null or p_since !~ '^(0|[1-9][0-9]{0,18})$' or p_through !~ '^(0|[1-9][0-9]{0,18})$'
  then raise exception 'invalid cursor'; end if;
  first_seq:=p_since::bigint; last_seq:=p_through::bigint;
  select coalesce((select seq from fcr_awareness_private_v1.heads where project=p_project and repository=p_repository and environment=p_environment),0) into current_seq;
  if last_seq<first_seq or last_seq-first_seq>1000 or last_seq>current_seq then raise exception 'invalid window'; end if;
  return coalesce((select jsonb_agg(receipt order by seq) from fcr_awareness_private_v1.events
    where project=p_project and repository=p_repository and environment=p_environment and seq>first_seq and seq<=last_seq),'[]'::jsonb);
end $$;
revoke all on all functions in schema fcr_awareness_private_v1 from public,anon,authenticated,service_role;
grant execute on function fcr_awareness_private_v1.read_key(text,text,text,text),
  fcr_awareness_private_v1.read_head(text,text,text),fcr_awareness_private_v1.append_event(jsonb,text),
  fcr_awareness_private_v1.read_delta(text,text,text,text,text) to service_role;

-- Public Data API names are invoker wrappers; the underlying private tables have no service-role grants.
create function public.fcr_awareness_key_v1(p_project text,p_repository text,p_environment text,p_key_id text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select fcr_awareness_private_v1.read_key($1,$2,$3,$4)
$$;
create function public.fcr_awareness_head_v1(p_project text,p_repository text,p_environment text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select fcr_awareness_private_v1.read_head($1,$2,$3)
$$;
create function public.fcr_awareness_append_v1(p_entry jsonb,p_key_fingerprint text)
returns jsonb language sql security invoker set search_path='' as $$
  select fcr_awareness_private_v1.append_event($1,$2)
$$;
create function public.fcr_awareness_delta_v1(p_project text,p_repository text,p_environment text,p_since text,p_through text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select fcr_awareness_private_v1.read_delta($1,$2,$3,$4,$5)
$$;
revoke all on function public.fcr_awareness_key_v1(text,text,text,text),
  public.fcr_awareness_head_v1(text,text,text),public.fcr_awareness_append_v1(jsonb,text),
  public.fcr_awareness_delta_v1(text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.fcr_awareness_key_v1(text,text,text,text),
  public.fcr_awareness_head_v1(text,text,text),public.fcr_awareness_append_v1(jsonb,text),
  public.fcr_awareness_delta_v1(text,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
