import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shouldApplyGeneralRateLimit } from '../middleware/security.js';

const securityPath = path.resolve(process.cwd(), 'src/http/middleware/security.ts');

describe('HTTP rate-limit baseline contract', () => {
  it('applies the general limiter from the earliest shared request middleware', () => {
    const source = fs.readFileSync(securityPath, 'utf8');
    expect(source).toContain('rateLimitGeneral(req, res, next);');
    expect(source).toContain('const generalRateLimitCore = createRateLimiter(');
    expect(source).toMatch(
      /export const rateLimitGeneral: RequestHandler = \(req, res, next\): void => \{[\s\S]*?generalRateLimitCore\(req,\s*res,\s*next\);[\s\S]*?\n\};/,
    );
  });

  it('sets a 120 requests/minute broad baseline while preserving stricter local limiters', () => {
    const source = fs.readFileSync(securityPath, 'utf8');
    expect(source).toMatch(/generalRateLimitCore = createRateLimiter\(\s*60 \* 1_000,\s*120,/s);
    expect(source).toContain('export const rateLimitMagicLink = createRateLimiter(');
    expect(source).toContain('export const rateLimitFounderPermissions = rateLimit({');
  });

  it('counts each Express request at most once even when routes reuse the limiter', () => {
    const source = fs.readFileSync(securityPath, 'utf8');
    expect(source).toContain('const generalRateLimitedRequests = new WeakSet<Request>();');
    expect(source).toContain('if (generalRateLimitedRequests.has(req))');
    expect(source).toContain('generalRateLimitedRequests.add(req);');
  });

  it('keeps Control Room static reads outside the API bucket without exempting mutations or APIs', () => {
    for (const requestPath of [
      '/control-room',
      '/control-room/',
      '/control-room/styles.css',
      '/control-room/five-screen-shell.js',
    ]) {
      expect(shouldApplyGeneralRateLimit({ method: 'GET', path: requestPath })).toBe(false);
      expect(shouldApplyGeneralRateLimit({ method: 'HEAD', path: requestPath })).toBe(false);
    }

    expect(shouldApplyGeneralRateLimit({ method: 'POST', path: '/control-room/' })).toBe(true);
    expect(shouldApplyGeneralRateLimit({ method: 'GET', path: '/projects' })).toBe(true);
    expect(shouldApplyGeneralRateLimit({ method: 'GET', path: '/health' })).toBe(true);
    expect(shouldApplyGeneralRateLimit({ method: 'GET', path: '/control-room/not-a-static-route' })).toBe(true);
  });

});