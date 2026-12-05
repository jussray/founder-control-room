import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261123222318_register_truth_compass_external_read_identity_20261123.sql'),
  'utf8',
);

describe('Truth Compass external evidence identity migration', () => {
  it('binds the external project to the existing platform workspace', () => {
    expect(migration).toContain('insert into public.projects');
    expect(migration).toMatch(/workspace_id\s*,/);
    expect(migration).toContain("'juss-founder-workspace'");
    expect(migration).toMatch(/select\s+id\s+from\s+public\.workspaces/i);
  });

  it('keeps the registration paused and non-authorizing', () => {
    expect(migration).toContain("'truth-compass'");
    expect(migration).toContain("'paused'");
    expect(migration).toContain("'low'");
    expect(migration).toContain('on conflict (slug) do nothing');
  });
});
