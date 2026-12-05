import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const registrations = [
  {
    label: 'Truth Compass',
    path: 'supabase/migrations/20261123222318_register_truth_compass_external_read_identity_20261123.sql',
    slug: 'truth-compass',
    status: 'paused',
    risk: 'low',
  },
  {
    label: 'Truth Weaver',
    path: 'supabase/migrations/20261202120000_register_truth_weaver_active_project_20261202.sql',
    slug: 'truth-weaver',
    status: 'active',
    risk: 'high',
  },
] as const;

describe('post-tenancy project registration migrations', () => {
  for (const registration of registrations) {
    it(`${registration.label} binds to the existing platform workspace`, () => {
      const migration = readFileSync(resolve(process.cwd(), registration.path), 'utf8');
      expect(migration).toContain('insert into public.projects');
      expect(migration).toMatch(/workspace_id\s*,/);
      expect(migration).toContain("'juss-founder-workspace'");
      expect(migration).toMatch(/select\s+id\s+from\s+public\.workspaces/i);
      expect(migration).toContain(`'${registration.slug}'`);
      expect(migration).toContain(`'${registration.status}'`);
      expect(migration).toContain(`'${registration.risk}'`);
      expect(migration).toContain('on conflict (slug) do nothing');
    });
  }
});
