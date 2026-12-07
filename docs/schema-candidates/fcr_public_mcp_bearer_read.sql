-- Source-only candidate. Do not apply to hosted DB before isolated proof,
-- canonical migration generation, explicit client approval and release review.
-- No founder-table access, customer writes, new service credential or client seed.
create schema fcr_mcp_private;
revoke all on schema fcr_mcp_private from public, anon, authenticated;
grant usage on schema fcr_mcp_private to authenticated, service_role;

create table fcr_mcp_private.approved_clients (
  client_id text primary key check (length(client_id) between 1 and 256),
  enabled boolean not null default false
);
alter table fcr_mcp_private.approved_clients enable row level security;
revoke all on fcr_mcp_private.approved_clients from public, anon, authenticated;
grant select (client_id, enabled) on fcr_mcp_private.approved_clients to authenticated;
grant select, insert, update on fcr_mcp_private.approved_clients to service_role;
create policy fcr_mcp_client_self_read on fcr_mcp_private.approved_clients
  for select to authenticated
  using (enabled and client_id = (select auth.jwt()->>'client_id'));
create policy fcr_mcp_client_operator on fcr_mcp_private.approved_clients
  for all to service_role using (true) with check (true);

-- SECURITY INVOKER: database authorization stays under the signed bearer role.
-- The database client allowlist must match a separately approved OAuth client.
create function fcr_mcp_private.approved_session() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select coalesce(
    (select auth.uid()) is not null
    and j->'is_anonymous' = 'false'::jsonb
    and (
      j->>'aud' in ('authenticated', 'https://api.foundercontrolroom.org/mcp/public')
      or (jsonb_typeof(j->'aud') = 'array' and (
        j->'aud' ? 'authenticated'
        or j->'aud' ? 'https://api.foundercontrolroom.org/mcp/public'
      ))
    )
    and (
      j->>'resource' = 'https://api.foundercontrolroom.org/mcp/public'
      or j->>'aud' = 'https://api.foundercontrolroom.org/mcp/public'
      or (jsonb_typeof(j->'aud') = 'array'
        and j->'aud' ? 'https://api.foundercontrolroom.org/mcp/public')
    )
    and 'openid' = any(pg_catalog.regexp_split_to_array(coalesce(j->>'scope',''), '[[:space:]]+'))
    and exists (
      select 1 from fcr_mcp_private.approved_clients c
      where c.client_id = j->>'client_id' and c.enabled
    ), false)
  from (select auth.jwt() as j) claims
$$;
revoke all on function fcr_mcp_private.approved_session() from public, anon;
grant execute on function fcr_mcp_private.approved_session() to authenticated;

-- Grant only the columns actually projected by publicMcp.ts.
grant select (tenant_id, user_id, status) on public.fcr_public_memberships to authenticated;
grant select (id, tenant_id, name, status, observed_at) on public.fcr_public_projects to authenticated;
create policy fcr_public_memberships_bearer_read on public.fcr_public_memberships
  for select to authenticated
  using ((select fcr_mcp_private.approved_session())
    and user_id = (select auth.uid()) and status = 'active');
create policy fcr_public_projects_bearer_read on public.fcr_public_projects
  for select to authenticated
  using ((select fcr_mcp_private.approved_session())
    and exists (
      select 1 from public.fcr_public_memberships m
      where m.tenant_id = fcr_public_projects.tenant_id
        and m.user_id = (select auth.uid()) and m.status = 'active'
    ));
-- Intentionally no authenticated access to fcr_public_tenants, no write grants,
-- no approval seed, no public MCP enable flag, and no production mutation.
