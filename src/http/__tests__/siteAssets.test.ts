import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

function read(path: string) {
  return readFileSync(resolve(repoRoot, path), 'utf8');
}

describe('Founder Control Room Cloudflare topology', () => {
  it('builds the browser frontend as a Cloudflare Pages artifact', () => {
    const packageJson = JSON.parse(read('package.json')) as {
      scripts?: Record<string, string>;
    };
    const buildScript = read('scripts/build-pages.mjs');

    expect(packageJson.scripts?.['build:pages']).toBe('node scripts/build-pages.mjs');
    expect(packageJson.scripts?.['pages:dev']).toContain('wrangler pages dev dist-pages');
    expect(buildScript).toContain("resolve(repositoryRoot, 'public')");
    expect(buildScript).toContain("resolve(repositoryRoot, 'dist-pages')");
    expect(buildScript).toContain("'_worker.js'");
    expect(buildScript).toContain("'control-room/friend-intake.html'");
    expect(buildScript).toContain("'control-room/friend-intake.js'");
    expect(buildScript).toContain("'control-room/friend-intake.css'");
    expect(buildScript).toContain("'control-room/friend.html'");
    expect(buildScript).toContain("'control-room/friend.js'");
    expect(buildScript).toContain("'control-room/friend.css'");
    expect(buildScript).toContain("'portable-founder-console/index.html'");
  });

  it('provides the approved-mockup-v3 User/Founder public front door into the founder-authenticated app', () => {
    const landing = read('public/index.html');
    const app = read('public/control-room/index.html');
    const bootstrap = read('public/control-room/opaque-session-bootstrap.js');

    expect(landing).toContain('<link rel="canonical" href="https://www.foundercontrolroom.org/" />');
    expect(landing).toContain('data-fcr-visual="approved-mockup-v3"');
    expect(landing).toContain('<div class="wrap" id="top">');
    expect((landing.match(/<main>/g) ?? [])).toHaveLength(1);
    expect(landing).not.toContain('id="community-f"');
    expect(landing).not.toContain('Messages &amp; Integrations');
    expect(landing).not.toContain('aria-label="Founder metrics"');
    expect(read('public/control-room/five-screen-shell.js')).toContain('data-private-messages');
    expect(read('public/control-room/five-screen-shell.js')).toContain('/dashboard/signalloop-review-inbox');
    expect(landing).not.toContain('/fcr-public-tabs.js');
    // Founder view is separate: public DOM carries no founder panel,
    // copy, sign-in toggle, or route. Public accounts get the user view.
    expect(landing).toContain('data-public-app');
    expect(landing).toContain('data-view-panel="user"');
    expect(landing).not.toContain('data-view-panel="founder"');
    expect(landing).not.toContain('Founder View');
    expect(landing).not.toContain('auth-founder');
    expect(landing).not.toContain('/control-room');
    expect(landing).not.toContain('role="tablist" aria-label="Choose a view"');
    expect(landing).toContain('href="/member/#messages"');
    const member = read('public/member/index.html');
    for (const section of ['discover', 'learn', 'messages', 'community']) {
      expect(member).toContain(`id="${section}"`);
    }
    expect(read('public/control-room/app.js')).toContain('data-founder-app-nav');
    // One public app shell: shared Discover/Learn/Messages/Community.
    // The private founder nav is server-supplied on the authenticated
    // response only; its label/route never ship in public assets.
    const shell = read('public/assets/app-shell.js');
    for (const page of [landing, member, app]) {
      expect(page).toContain('data-app-shell');
      expect(page).toContain('/assets/app-shell.js');
      expect(page).toContain('/assets/app-shell.css');
    }
    for (const key of ['discover', 'learn', 'messages', 'community', 'profile', 'private']) {
      expect(shell).toContain(`'${key}'`);
    }
    expect(shell).toContain("probe('/auth/member/me')");
    expect(shell).toContain("probe('/auth/me')");
    expect(shell).toContain('private+member');
    expect(shell).toContain('shellNav');
    expect(shell).not.toContain('/control-room');
    expect(shell).not.toContain("'founder'");
    expect(member).not.toContain('/control-room');
    // CSP remains strict: no inline script tags, including JSON-LD.
    expect(landing).not.toMatch(/<script\b(?![^>]*\bsrc=)/i);
    expect(landing).toContain('<link rel="alternate" type="application/ld+json" href="https://www.foundercontrolroom.org/site-identity.json" />');
    const graph = JSON.parse(read('public/site-identity.json')) as {
      '@context': string;
      '@graph': Array<{ '@type': string }>;
    };
    expect(graph['@context']).toBe('https://schema.org');
    expect(graph['@graph'].map(item => item['@type'])).toEqual(['Organization', 'WebSite']);

    expect(read('public/_headers')).toContain("script-src 'self'");
    expect(landing).not.toContain('data-fcr-visual="founder-os-v2"');
    expect(landing).toContain('Back Founders');
    expect(landing).toContain('Same truth. Higher outcomes');
    expect(landing).toContain('href="/welcome"');
    expect(landing).not.toContain('href="/control-room/"');
    expect(landing).not.toContain('Only verified founders can open private project controls');
    expect(landing).not.toContain('private Control Room');
    expect(landing).not.toContain('<strong>Chief AI Prompt Machine</strong>');
    expect(landing).not.toContain('<strong>StoryEngine</strong>');
    expect(landing).not.toContain('Sign in to view');
    expect(landing).not.toContain('Live reads only');
    expect(app).toContain('src="/control-room/opaque-session-bootstrap.js"');
    expect(app).not.toContain('src="/control-room/app.js"');
    expect(bootstrap).toContain("await import('/control-room/app.js')");
    expect(bootstrap).toContain("fetch('/auth/me'");
    expect(bootstrap).toContain("credentials: 'same-origin'");
    expect(bootstrap).toContain("sessionStorage.removeItem(LEGACY_SESSION_KEY)");
    expect(bootstrap).not.toMatch(/sessionStorage\.setItem\([^\n]*(?:access_token|refresh_token)/i);
    expect(bootstrap).not.toMatch(/JSON\.stringify\([^\n]*(?:access_token|refresh_token)/i);
    expect(existsSync(resolve(repoRoot, 'public/portable-founder-console/index.html'))).toBe(true);
  });

  it('turns the founder stack into a six-lane execution loop with Claude Cowork', () => {
    const app = read('public/control-room/index.html');
    const stackRouter = read('public/control-room/stack-router.js');

    expect(app).toContain('Every output fuels the next prompt');
    expect(app).toContain('data-lane="chat"');
    expect(app).toContain('data-lane="workflows"');
    expect(app).toContain('data-lane="code"');
    expect(app).toContain('data-lane="projects"');
    expect(app).toContain('data-lane="skills"');
    expect(app).toContain('Workflows output becomes the Code prompt');
    expect(app).toContain('Terminal build/test');
    expect(app).toContain('href="/control-room/?tab=terminal"');
    expect(app).toContain('Create / Add to Project');
    expect(app).toContain('Consistent output becomes the next Chat prompt');
    expect(app).toContain('src="/control-room/stack-router.js"');
    expect(app).toContain('href="/control-room/friend-intake.html"');
    expect(app).toContain('Friend Intake · mirror + one move');
    expect(stackRouter).toContain("refreshFriendIntakeAvailability");
    expect(stackRouter).toContain('syncFriendEntryVisibility(authenticated)');

    expect(stackRouter).toContain("const PENDING_TAB_KEY = 'fcr_pending_tab'");
    expect(stackRouter).toContain("'terminal'");
    expect(stackRouter).toContain('.tabs button[data-tab=');
    expect(stackRouter).toContain('new MutationObserver');
    expect(stackRouter).toContain('installCoworkLane');
    expect(stackRouter).toContain('data-lane="cowork"');
    expect(stackRouter).toContain('Claude Cowork');
    expect(stackRouter).toContain('Shared GitHub source');
    expect(stackRouter).toContain('Claude GitHub connector required');
    expect(stackRouter).toContain('Founder AI Council');
    expect(stackRouter).toContain('FCR receipt adapter not wired');
    expect(stackRouter).toContain('Cowork changes return through GitHub commit / PR evidence; FCR receipt binding remains separate');
    expect(stackRouter).not.toContain('GitHub + Council receipts');
  });

  it('routes Workflows through the current proof-bound founder content lifecycle', () => {
    const app = read('public/control-room/index.html');
    const contentManager = read('public/control-room/content-manager.html');
    const playwrightProof = read('e2e/content-manager-proof.mjs');

    expect(app).toContain('href="/control-room/content-manager.html"');
    expect(app).toContain('Content manager');
    expect(contentManager).toContain('Workflow content lifecycle');
    expect(contentManager).toContain('Proof → draft → review → approval → schedule → publish → metrics');
    expect(contentManager).toContain('First-party LinkedIn, X, and Facebook Page text capabilities implemented');
    expect(contentManager).toContain('data-first-party-facebook-capability="implemented"');
    expect(contentManager).toContain('Facebook is text-only');
    expect(contentManager).toContain('Temporal truth UNKNOWN until execution');
    expect(contentManager).toContain('Capability is not publication proof.');
    expect(contentManager).toContain('chief-ai/founder-content-proposal');
    expect(contentManager).toContain('exact Current You authorization');
    expect(contentManager).toContain('publish_founder_content');
    expect(contentManager).toContain('provider readback + outcome receipt');
    expect(contentManager).toContain('Publication requires terminal provider readback bound to the authorized execution.');
    expect(contentManager).not.toContain('create_linkedin_post');
    expect(contentManager).not.toContain('publish_now(confirmPublication: true)');
    expect(contentManager).not.toContain('remains review-window only');

    const approval = contentManager.indexOf('data-content-stage="approval"');
    const publish = contentManager.indexOf('data-content-stage="publish"');
    expect(approval).toBeGreaterThan(-1);
    expect(publish).toBeGreaterThan(approval);

    expect(playwrightProof).toContain("viewport: { width: 390, height: 844 }");
    expect(playwrightProof).toContain("'content-manager-mobile.png'");
    expect(playwrightProof).toContain('page must not overflow the mobile viewport');
    expect(playwrightProof).toContain('capability must not be presented as an already-authorized publish control');
    expect(playwrightProof).toContain('approved post may expose publish gate without being authorized to execute it');
  });

  it('keeps browser API calls same-origin and binds them directly to the API Worker', () => {
    const proxy = read('public/_worker.js');

    expect(proxy).toContain("const API_ORIGIN = 'https://api.foundercontrolroom.org'");
    expect(proxy).toContain("const EXPECTED_API_SERVICE = 'founder-control-room'");
    expect(proxy).toContain('STATIC_FILE_PATTERN');
    expect(proxy).toContain("'/control-room'");
    expect(proxy).toContain("'/portable-founder-console'");
    expect(proxy).toContain('if (shouldServeFromPages(request))');
    expect(proxy).toContain('return env.ASSETS.fetch(request)');
    expect(proxy).toContain("headers.set('x-forwarded-host', sourceUrl.host)");
    expect(proxy).toContain("redirect: 'manual'");
    expect(proxy).toContain("typeof env.FCR_API.fetch === 'function'");
    expect(proxy).not.toContain("API_SERVICE_BINDING_UNAVAILABLE");
    expect(proxy).toContain('await env.FCR_API.fetch(apiRequest)');
    expect(proxy).toContain('await fetch(apiRequest)');
    expect(proxy).toContain('const failureCode = upstreamFailureCode(response)');
    expect(proxy).toContain('API_SERVICE_IDENTITY_MISMATCH');
    expect(proxy).toContain('return failureCode ? degradedResponse(request, failureCode) : pageRole ? privateDocumentResponse(response) : response');
  });

  it('deploys one API Worker and keeps Pages out of Worker configuration', () => {
    const worker = read('wrangler.worker.toml');

    expect(worker).toContain('name = "founder-control-room"');
    expect(worker).toContain('pattern = "api.foundercontrolroom.org"');
    expect(worker).toContain('FOUNDER_API_URL = "https://foundercontrolroom.org"');
    expect(worker).toContain('[triggers]');
    expect(worker).not.toContain('[assets]');
    expect(existsSync(resolve(repoRoot, 'wrangler.toml'))).toBe(false);
    expect(existsSync(resolve(repoRoot, 'wrangler.api.toml'))).toBe(false);
  });

  it('applies browser security headers to Pages assets', () => {
    const headers = read('public/_headers');
    expect(headers).toContain("Content-Security-Policy: default-src 'self'");
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('/control-room/*');
    expect(headers).toContain('Cache-Control: no-store');
  });
});
