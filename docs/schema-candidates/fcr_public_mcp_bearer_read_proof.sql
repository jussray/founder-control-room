\set ON_ERROR_STOP on
-- Run only against a disposable PostgreSQL fixture, never a hosted database.
begin;
do $$ begin
  if current_database() <> 'fcr_mcp_candidate_test'
    or to_regclass('public.fcr_public_memberships') is not null
    or to_regnamespace('auth') is not null then
    raise exception 'not an empty disposable FCR MCP proof database';
  end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (auth.jwt()->>'sub')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.jwt(), auth.uid() to authenticated;
\ir ../../supabase/migrations/20261107164425_fcr_public_tenant_boundaries.sql

-- Reproduce the actual pre-fix permission failure.
set local role authenticated;
do $$ begin
  begin
    perform tenant_id from public.fcr_public_memberships;
    raise exception 'expected pre-fix permission failure';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

\ir fcr_public_mcp_bearer_read.sql

insert into auth.users values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');
insert into public.fcr_public_tenants (id,name) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','synthetic A'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','synthetic B');
insert into public.fcr_public_memberships (tenant_id,user_id,status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','active'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','revoked'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','active');
insert into public.fcr_public_projects (id,tenant_id,name) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','project A'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','project B');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","is_anonymous":false,"aud":"authenticated","resource":"https://api.foundercontrolroom.org/mcp/public","scope":"openid","client_id":"synthetic-client"}',true);
do $$ begin
  if exists(select id from public.fcr_public_projects) then
    raise exception 'empty client allowlist granted access';
  end if;
end $$;
reset role;
insert into fcr_mcp_private.approved_clients values ('synthetic-client',true),('disabled-client',false);
set local role authenticated;

do $$
declare
  valid_claims jsonb := '{"sub":"11111111-1111-4111-8111-111111111111","is_anonymous":false,"aud":"authenticated","resource":"https://api.foundercontrolroom.org/mcp/public","scope":"openid","client_id":"synthetic-client"}';
  invalid_claims jsonb;
begin
  foreach invalid_claims in array array[
    '{}'::jsonb,
    valid_claims - 'is_anonymous',
    valid_claims - 'client_id',
    valid_claims || '{"client_id":"disabled-client"}'::jsonb,
    valid_claims || '{"client_id":"unapproved-client"}'::jsonb,
    valid_claims || '{"is_anonymous":true}'::jsonb,
    valid_claims || '{"resource":"https://wrong.invalid"}'::jsonb,
    valid_claims || '{"scope":"notopenid"}'::jsonb,
    valid_claims || '{"aud":"wrong-audience"}'::jsonb
  ] loop
    perform set_config('request.jwt.claims',invalid_claims::text,true);
    if exists(select id from public.fcr_public_projects)
      or exists(select tenant_id from public.fcr_public_memberships) then
      raise exception 'invalid bearer gained tenant access';
    end if;
  end loop;

  perform set_config('request.jwt.claims',valid_claims::text,true);
  if (select count(id) from public.fcr_public_projects) <> 1
    or not exists(select id from public.fcr_public_projects
      where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')
    or (select count(tenant_id) from public.fcr_public_memberships) <> 1 then
    raise exception 'active tenant or revocation isolation incorrect';
  end if;

  perform set_config('request.jwt.claims',(valid_claims || '{"sub":"22222222-2222-4222-8222-222222222222","aud":["authenticated","https://api.foundercontrolroom.org/mcp/public"]}'::jsonb)::text,true);
  if (select count(id) from public.fcr_public_projects) <> 1
    or not exists(select id from public.fcr_public_projects
      where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1') then
    raise exception 'second tenant or audience array isolation incorrect';
  end if;

  begin
    update public.fcr_public_projects set name='forbidden';
    raise exception 'authenticated write permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform name from public.fcr_public_tenants;
    raise exception 'tenant directory exposed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform created_at from public.fcr_public_projects;
    raise exception 'non-projected column exposed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into fcr_mcp_private.approved_clients values ('self-approval',true);
    raise exception 'client self-approval permitted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform id from public.fcr_public_projects;
    raise exception 'anonymous read permitted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
\echo 'FCR candidate: pre-fix denial reproduced, isolated role and tenant cases passed'
