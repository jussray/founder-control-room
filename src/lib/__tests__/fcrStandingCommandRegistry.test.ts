import { describe, expect, it } from 'vitest';

import {
  FCR_ALWAYS_ON_STANDING_COMMAND_IDS,
  FCR_OPERATING_SYSTEM_REGISTRY,
  FCR_STANDING_COMMAND_REGISTRY,
  routeFcrStandingCommands,
} from '../fcrStandingCommandRegistry.js';

describe('FCR standing command and OS registry', () => {
  it('keeps OS identity explicit and separate from runtime status', () => {
    expect(FCR_OPERATING_SYSTEM_REGISTRY.map((entry) => entry.id)).toEqual([
      'founder-control-room',
      'council-os',
      'preflight-os',
      'video-production-os',
      'media-router-os',
      'promptos',
      'design-os',
      'superthink-os',
      'superspeed-os',
      'makeover-os',
    ]);
    expect(FCR_OPERATING_SYSTEM_REGISTRY.every((entry) => entry.class === 'operating-system')).toBe(true);
    expect(FCR_OPERATING_SYSTEM_REGISTRY.every((entry) => entry.identityLocked)).toBe(true);
    expect(FCR_OPERATING_SYSTEM_REGISTRY.every((entry) => !('status' in entry))).toBe(true);
  });

  it('registers standing commands as non-authorizing behavior instead of manual activation gates', () => {
    const ids = new Set(FCR_STANDING_COMMAND_REGISTRY.map((entry) => entry.id));
    for (const id of [
      'ultrathink', 'superthink', 'superspeed', 'truthmode', 'confess', 'redteam', 'lindymode', 'ooda', 'l99',
      'goalfix', 'godmode', 'urlfix', 'attack', 'makevideo', 'leevize', 'garyvee', 'billgates', 'elonmusk',
      'devil', 'steelman', 'human', 'ghost', 'futureyou', 'steal', 'hormozi',
      'firstprinciples', 'socrates', 'antiadvice', 'unlearn', 'visualize', 'artifact',
      'compact', 'btw', 'effort', 'caveman', 'v10', 'insights', 'sales', 'expert',
      'teacher', 'brief', 'strategy', 'critic', 'brainstorm', 'promptengineer',
      'skill-creator', 'ship', 'grow', 'handoff', 'plan', 'resume', 'cont',
      'approved', 'next', 'review', 'merge', 'fix', 'prove',
    ]) expect(ids.has(id), id).toBe(true);
    expect(FCR_STANDING_COMMAND_REGISTRY.every((entry) => entry.mayExecute === false)).toBe(true);
    expect(FCR_ALWAYS_ON_STANDING_COMMAND_IDS).toContain('ultrathink');
    expect(FCR_ALWAYS_ON_STANDING_COMMAND_IDS).toContain('truthmode');
    expect(FCR_ALWAYS_ON_STANDING_COMMAND_IDS).toContain('confess');
  });

  it('routes Makeover to its own non-authorizing operating system', () => {
    const decision = routeFcrStandingCommands('/makeover this existing product', 'write');
    expect(decision.explicitCommandIds).toContain('makeover');
    expect(decision.operatingSystemIds).toContain('makeover-os');
    expect(FCR_STANDING_COMMAND_REGISTRY.find((entry) => entry.id === 'makeover')).toMatchObject({ mayExecute: false });
  });

  it('routes Superthink and Superspeed to distinct non-authorizing operating systems', () => {
    const decision = routeFcrStandingCommands('/superthink/superspeed', 'write');
    expect(decision.explicitCommandIds).toEqual(expect.arrayContaining(['superthink', 'superspeed']));
    expect(decision.operatingSystemIds).toEqual(expect.arrayContaining(['superthink-os', 'superspeed-os']));
    for (const id of ['superthink', 'superspeed']) {
      expect(FCR_STANDING_COMMAND_REGISTRY.find((entry) => entry.id === id)).toMatchObject({ mayExecute: false });
    }
  });

  it('auto-routes repair and attack behavior without requiring slash commands', () => {
    const decision = routeFcrStandingCommands(
      'Audit and repair this repository. Attack 48000 and prove the exact state.',
      'write',
    );

    expect(decision.standingCommandIds).toEqual(expect.arrayContaining([
      'ultrathink',
      'truthmode',
      'confess',
      'redteam',
      'lindymode',
      'l99',
      'ooda',
      'goalfix',
      'prove',
      'attack',
      'devil',
    ]));
    expect(decision.attackIntensity).toBe(48000);
    expect(decision.operatingSystemIds).toEqual(expect.arrayContaining([
      'founder-control-room',
      'council-os',
      'preflight-os',
    ]));
  });


  it('routes explicit Attack/godmode through the bounded companion without granting execution', () => {
    const decision = routeFcrStandingCommands(
      'Attack/godmode 6000 repair this repository and prove the result.',
      'write',
    );

    expect(decision.explicitCommandIds).toContain('godmode');
    expect(decision.standingCommandIds).toEqual(expect.arrayContaining([
      'godmode',
      'attack',
      'devil',
      'goalfix',
      'prove',
    ]));
    expect(decision.attackIntensity).toBe(6000);
    const descriptor = FCR_STANDING_COMMAND_REGISTRY.find((entry) => entry.id === 'godmode');
    expect(descriptor).toMatchObject({ owningOs: 'founder-control-room', kind: 'workflow', mayExecute: false });
  });

  it('auto-routes live-site repair intent through URLFIX without granting execution', () => {
    const decision = routeFcrStandingCommands(
      'Test this website URL in the browser, find issues, and repair verified defects.',
      'write',
    );

    expect(decision.standingCommandIds).toContain('urlfix');
    const descriptor = FCR_STANDING_COMMAND_REGISTRY.find((entry) => entry.id === 'urlfix');
    expect(descriptor).toMatchObject({ owningOs: 'founder-control-room', kind: 'workflow', mayExecute: false });
  });

  it('does not auto-route URLFIX for a repository audit that merely mentions a site', () => {
    const decision = routeFcrStandingCommands('audit the site deployment configuration', 'inspect');

    expect(decision.standingCommandIds).not.toContain('urlfix');
  });

  it('does not promote a repository browser-test fix to URLFIX without a live site', () => {
    const decision = routeFcrStandingCommands('fix the failing browser test in this repository', 'write');

    expect(decision.standingCommandIds).not.toContain('urlfix');
  });

  it('does not route URLFIX for a read-only summary whose URL path contains intent words', () => {
    const decision = routeFcrStandingCommands('Summarize https://example.com/test', 'inspect');

    expect(decision.standingCommandIds).not.toContain('urlfix');
  });

  it('auto-routes website repair intent without a URL or browser keyword', () => {
    const decision = routeFcrStandingCommands('Test this website and fix the broken checkout', 'write');

    expect(decision.standingCommandIds).toContain('urlfix');
  });

  it('auto-routes video intent through Video Production OS plus Media Router OS', () => {
    const decision = routeFcrStandingCommands(
      'Continue the cinematic YouTube video and preserve shot continuity.',
      'write',
    );

    expect(decision.standingCommandIds).toEqual(expect.arrayContaining(['makevideo', 'leevize']));
    expect(decision.operatingSystemIds).toEqual(expect.arrayContaining([
      'video-production-os',
      'media-router-os',
    ]));
  });

  it('preserves composed commands while keeping manual invocation optional', () => {
    const decision = routeFcrStandingCommands(
      'ULTRATHINK/steal this strategy then /truthmode/confess.',
      'plan',
    );

    expect(decision.explicitCommandIds).toEqual(expect.arrayContaining([
      'ultrathink',
      'steal',
      'truthmode',
      'confess',
    ]));
    expect(decision.standingCommandIds).toContain('plan');
  });
});

  it('registers a composable non-authorizing economy command', () => {
    const result = routeFcrStandingCommands('/brokefounder/ultrathink/devil/godmode', 'write');
    expect(result.explicitCommandIds).toEqual(expect.arrayContaining(['brokefounder','ultrathink','devil','godmode']));
    expect(FCR_STANDING_COMMAND_REGISTRY.find(entry => entry.id === 'brokefounder')).toMatchObject({kind:'control', mayExecute:false});
  });
