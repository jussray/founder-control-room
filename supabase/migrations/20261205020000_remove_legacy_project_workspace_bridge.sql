-- Remove the narrowly-scoped compatibility bridge after all historical
-- project-registration migrations have replayed. Future project creation must
-- provide workspace_id explicitly through the tenant-aware contract.

drop trigger if exists projects_known_legacy_workspace_bridge on public.projects;
drop function if exists public.assign_known_legacy_project_workspace();
