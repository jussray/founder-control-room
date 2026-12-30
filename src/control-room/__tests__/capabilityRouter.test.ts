import { describe, expect, it } from 'vitest';
import { CAPABILITY_LANES, routeCapability } from '../capabilityRouter.js';

describe('capabilityRouter', () => {
  it('covers every meant-to-be lane exactly once', () => {
    const ids = CAPABILITY_LANES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('teach');
  });
  it('routes image to live door owner', () => {
    const r = routeCapability({ capability: 'make_image', summary: 'poster' });
    expect(r.action).toBe('open_door');
    expect(r.owner).toBe('make-image');
  });
  it('outreach is founder tap, never auto-send', () => {
    expect(routeCapability({ capability: 'outreach', summary: 'dm' }).action).toBe('founder_tap');
  });
  it('missing teach lane is named not built', () => {
    const r = routeCapability({ capability: 'teach', summary: 'lesson' });
    expect(r.action).toBe('not_built');
    expect(r.honest).toContain('not built');
  });
  it('rejects empty summary', () => {
    expect(() => routeCapability({ capability: 'plan', summary: ' ' })).toThrow();
  });
});
