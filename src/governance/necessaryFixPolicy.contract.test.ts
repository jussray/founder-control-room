import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const policyPath = path.join(root, '.control-room', 'necessary-fix-policy.json');
const agentsPath = path.join(root, 'AGENTS_FOUNDER_INTELLIGENCE.md');

describe('necessary fix execution policy', () => {
  it('binds reversible repair execution to exact authority without carrying approval forward', () => {
    expect(fs.existsSync(policyPath)).toBe(true);
    const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));

    expect(policy).toMatchObject({
      schemaVersion: '1.0',
      policyId: 'necessary-fix-execution-default',
      projectId: 'founder-control-room',
      dispositions: {
        notNecessary: 'not-necessary',
        authorizedReversibleInScope: 'execute-now',
        proofGatedReversible: 'proof-gated',
        founderBoundaryCrossed: 'founder-required',
      },
      mergeCanon: {
        mergeApprovalRequired: true,
        approvalScope: 'exact-repository-pr-base-head',
        approvalCarryForward: false,
        reviewOrGreenChecksDoNotAuthorizeMerge: true,
        baseOrHeadMovementExpiresApproval: true,
      },
      truthBoundary: {
        requiresCurrentAuthority: true,
        requiresExactHeadForRepositoryMutation: true,
        verifiedEvidenceAloneDoesNotMutate: true,
        providerAcceptanceDoesNotProveOutcome: true,
        continuityMarkersAuthorize: false,
      },
      mutationDiscipline: {
        parallelReasoningAllowed: true,
        serializedMutationRequired: true,
        oneExecutingPathPerBoundedChange: true,
      },
    });

    for (const boundary of [
      'merge',
      'deploy',
      'production-migration',
      'dns-or-provider-mutation',
      'secret-change',
      'external-publication-or-communication',
      'spend',
      'destructive-change',
      'irreversible-change',
      'authority-expansion',
    ]) {
      expect(policy.founderRequiredWhen).toContain(boundary);
    }

    expect(policy.loop).toEqual([
      'confess-reality',
      'classify-evidence',
      'identify-bottleneck',
      'identify-necessary-fix',
      'check-existing-authority',
      'execute-now-or-proof-gate-or-founder-gate',
      'verify-outcome',
      'update-continuity',
      'next-gate',
    ]);
  });

  it('is loaded by the founder intelligence entry point instead of existing as orphan policy', () => {
    const agents = fs.readFileSync(agentsPath, 'utf8');
    expect(agents).toContain('.control-room/necessary-fix-policy.json');
    expect(agents).toContain('necessary-fix-execution-default');
    expect(agents).toContain('execute-now');
    expect(agents).toContain('proof-gated');
    expect(agents).toContain('founder-required');
  });
});
