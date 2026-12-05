-- Register Truth Weaver Counsel as an active portfolio project.
-- Founder activation 2026-12-02: the slug and repository match the
-- PORTFOLIO_PROJECTS registry entry in src/config/portfolio.ts.
-- This row gives the Control Room database the same active identity the
-- code registry carries; it does not publish, deploy, or grant provider
-- credentials.
insert into public.projects (
  workspace_id,
  slug,
  name,
  repo_provider,
  repo_identifier,
  stack,
  status,
  risk_level
)
values (
  (select id from public.workspaces where slug = 'juss-founder-workspace'),
  'truth-weaver',
  'Truth Weaver Counsel',
  'github',
  'jussray/truth-weaver',
  'tanstack start + supabase',
  'active',
  'high'
)
on conflict (slug) do nothing;
