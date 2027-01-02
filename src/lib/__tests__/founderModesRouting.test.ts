import { describe, expect, it } from 'vitest';
import { FCR_OPERATING_SYSTEM_REGISTRY, FCR_STANDING_COMMAND_REGISTRY, routeFcrStandingCommands } from '../fcrStandingCommandRegistry.js';

describe('founder mode routing', () => {
  it('registers the three modes as FCR-governed child capabilities with revocable authority', () => {
    const expected = [
      ['superthink-os', 'founder-control-room'],
      ['superspeed-os', 'founder-control-room'],
      ['makeover-os', 'design-os'],
    ];
    for (const [id, parentId] of expected) {
      expect(FCR_OPERATING_SYSTEM_REGISTRY.find((item) => item.id === id)).toMatchObject({
        class: 'operating-system', parentId, identityLocked: true,
        founderKillSwitch: 'fcr-authority-revocation',
      });
    }
  });

  it('routes explicit modes without granting execution', () => {
    const cases = [
      ['/superthink compare the architecture', 'superthink', 'superthink-os'],
      ['/superspeed fix and verify the failing test', 'superspeed', 'superspeed-os'],
      ['/makeover polish the mobile screens', 'makeover', 'makeover-os'],
    ] as const;
    for (const [goal, command, os] of cases) {
      const result = routeFcrStandingCommands(goal, 'write');
      expect(result.explicitCommandIds).toContain(command);
      expect(result.operatingSystemIds).toContain(os);
      expect(FCR_STANDING_COMMAND_REGISTRY.find((item) => item.id === command)).toMatchObject({
        owningOs: os, kind: 'mode', mayExecute: false,
      });
    }
  });

  it('keeps mode invocations non-authorizing', () => {
    expect(FCR_STANDING_COMMAND_REGISTRY.filter((item) => ['superthink', 'superspeed', 'makeover'].includes(item.id))
      .every((item) => item.mayExecute === false)).toBe(true);
  });
});
