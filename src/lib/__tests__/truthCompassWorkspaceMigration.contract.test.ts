import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

function gitBlobSha(content: string): string {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1')
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest('hex');
}

const workspaceFoundation = read(
  'supabase/migrations/20260911050000_workspace_tenant_foundation.sql',
);
const truthCompass = read(
  'supabase/migrations/20261123222318_register_truth_compass_external_read_identity_20261123.sql',
);
const truthWeaver = read(
  'supabase/migrations/20261202120000_register_truth_weaver_active_project_20261202.sql',
);
const bridgeRemoval = read(
  'supabase/migrations/20261205020000_remove_legacy_project_workspace_bridge.sql',
);

describe('post-tenancy legacy project registration compatibility', () => {
  it('preserves the two historical registration migrations byte-for-byte', () => {
    expect(gitBlobSha(truthCompass)).toBe('684e9d86a43fbc3e60c6f910861efa1dc0dbc6d3');
    expect(gitBlobSha(truthWeaver)).toBe('0ae83c095c2e1c453d33b78ef2c4801d2a89749a');
  });

  it('bridges only the two known legacy project registrations to the platform workspace', () => {
    expect(workspaceFoundation).toContain('assign_known_legacy_project_workspace');
    expect(workspaceFoundation).toContain('projects_known_legacy_workspace_bridge');
    expect(workspaceFoundation).toMatch(/new\.workspace_id\s+is\s+null/i);
    expect(workspaceFoundation).toMatch(
      /new\.slug\s+in\s*\(\s*'truth-compass'\s*,\s*'truth-weaver'\s*\)/i,
    );
    expect(workspaceFoundation).toContain("'juss-founder-workspace'");
    expect(workspaceFoundation).toContain('as $legacy_workspace
    expect(workspaceFoundation).not.toMatch(
      /alter\s+column\s+workspace_id\s+set\s+default/i,
    );
  });

  it('removes the compatibility bridge after historical registrations replay', () => {
    expect(bridgeRemoval).toMatch(
      /drop\s+trigger\s+if\s+exists\s+projects_known_legacy_workspace_bridge\s+on\s+public\.projects/i,
    );
    expect(bridgeRemoval).toMatch(
      /drop\s+function\s+if\s+exists\s+public\.assign_known_legacy_project_workspace\(\)/i,
    );
  });
}););
    expect(workspaceFoundation).toContain('$legacy_workspace$;');
    expect(workspaceFoundation).not.toMatch(
      /alter\s+column\s+workspace_id\s+set\s+default/i,
    );
  });

  it('removes the compatibility bridge after historical registrations replay', () => {
    expect(bridgeRemoval).toMatch(
      /drop\s+trigger\s+if\s+exists\s+projects_known_legacy_workspace_bridge\s+on\s+public\.projects/i,
    );
    expect(bridgeRemoval).toMatch(
      /drop\s+function\s+if\s+exists\s+public\.assign_known_legacy_project_workspace\(\)/i,
    );
  });
});