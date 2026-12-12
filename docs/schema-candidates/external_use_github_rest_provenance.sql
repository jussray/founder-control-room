-- REVIEW CANDIDATE ONLY. Not an applied migration.
-- Generate a forward migration using the repository-pinned Supabase CLI,
-- then verify the existing constraint and role grants in an isolated preview.
-- Preserve all prior evidence and RLS policies.
begin;
alter table public.external_code_use_discoveries
  drop constraint external_code_use_discoveries_source_check,
  add constraint external_code_use_discoveries_source_check
    check (source in ('github_mcp', 'github_rest', 'exa_mcp', 'manual'));
commit;
