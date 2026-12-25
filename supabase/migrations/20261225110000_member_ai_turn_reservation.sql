-- Source-only; apply to verified FCR project through protected migration lane.
-- No transcript text, email, prompt, response body, payment data, or provider key.
create table if not exists public.fcr_member_ai_turns (
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null,
  quota_day date not null,
  reserved_at timestamptz not null default now(),
  outcome text not null default 'reserved' check (outcome in ('reserved','completed','failed_or_unknown')),
  provider_response_id text check (char_length(provider_response_id) between 1 and 200),
  settled_at timestamptz,
  primary key (owner_user_id, request_id),
  check ((outcome='reserved' and settled_at is null and provider_response_id is null) or
         (outcome='completed' and settled_at is not null and provider_response_id is not null) or
         (outcome='failed_or_unknown' and settled_at is not null and provider_response_id is null))
);
create index if not exists fcr_member_ai_turns_day_idx on public.fcr_member_ai_turns(quota_day);
create index if not exists fcr_member_ai_turns_member_day_idx on public.fcr_member_ai_turns(owner_user_id,quota_day);
alter table public.fcr_member_ai_turns enable row level security;
revoke all on table public.fcr_member_ai_turns from public, anon, authenticated, service_role;
grant select on table public.fcr_member_ai_turns to service_role;
grant insert(owner_user_id,request_id,quota_day) on table public.fcr_member_ai_turns to service_role;
grant update(outcome,provider_response_id,settled_at) on table public.fcr_member_ai_turns to service_role;

create or replace function public.reserve_fcr_member_ai_turn(
  p_owner_user_id uuid, p_request_id uuid, p_member_limit integer, p_global_limit integer
) returns text language plpgsql security invoker set search_path=pg_catalog,public as $$
declare d date;
begin
  if p_owner_user_id is null or p_request_id is null or p_member_limit is null or p_global_limit is null
     or p_member_limit not between 1 and 100 or p_global_limit not between 1 and 10000
     or p_member_limit > p_global_limit then raise exception 'Invalid member AI allowance parameters'; end if;
  -- A single transaction lock serializes all member budgets and the global cap
  -- across concurrent Workers and midnight boundaries. Failed/unknown turns count.
  perform pg_advisory_xact_lock(hashtext('fcr_member_ai_turn_reservation_v1'));
  d := (clock_timestamp() at time zone 'UTC')::date;
  if exists(select 1 from public.fcr_member_ai_turns where owner_user_id=p_owner_user_id and request_id=p_request_id)
    then return 'duplicate'; end if;
  if (select count(*) from public.fcr_member_ai_turns where quota_day=d) >= p_global_limit
    or (select count(*) from public.fcr_member_ai_turns where owner_user_id=p_owner_user_id and quota_day=d) >= p_member_limit
    then return 'quota'; end if;
  insert into public.fcr_member_ai_turns(owner_user_id,request_id,quota_day) values(p_owner_user_id,p_request_id,d);
  return 'reserved';
end $$;
revoke all on function public.reserve_fcr_member_ai_turn(uuid,uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.reserve_fcr_member_ai_turn(uuid,uuid,integer,integer) to service_role;
