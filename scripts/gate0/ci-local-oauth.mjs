// Disposable GitHub-hosted CI fixture. Never accepts a cloud DB or real founder credentials.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'http://127.0.0.1:54321';
const callback = 'http://127.0.0.1:3000/gate0/callback';
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
let stage = 'isolation';
function requireOk(result, label) {
  if (result.error || !result.data) throw new Error(label + ' failed');
  return result.data;
}
function mask(value) {
  assert.ok(typeof value === 'string' && value.length > 0 && !/[\r\n]/.test(value));
  console.log('::add-mask::' + value);
}
async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY, 'jussray/founder-control-room');
  assert.equal(process.env.FCR_GATE0_CONFIRM_ISOLATED, 'true');
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.FCR_GATE0_MODE, 'C1');
  assert.equal(process.env.SUPABASE_URL, ORIGIN);
  assert.equal(process.env.SUPABASE_ALLOW_LOCAL, 'true');
  assert.match(process.env.FCR_GATE0_EXPECTED_MAIN_SHA ?? '', /^[0-9a-f]{40}$/);
  const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }));
  assert.equal(new URL(status.API_URL).origin, ORIGIN);
  const anon = status.ANON_KEY;
  const service = status.SERVICE_ROLE_KEY;
  mask(anon); mask(service);
  const admin = createClient(ORIGIN, service, options);
  const user = createClient(ORIGIN, anon, options);
  stage = 'synthetic founder provisioning';
  const email = 'gate0-' + randomUUID() + '@example.invalid';
  const password = randomBytes(32).toString('base64url');
  // The synthetic password stays in this process; never emit it to runner output.
  const { user: created } = requireOk(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'create test user');
  assert.ok(created?.id);
  const bound = await admin.from('founder_users').insert({ email, user_id: created.id });
  assert.ok(!bound.error, 'bind synthetic founder');
  const project = await admin.from('projects').select('id,repo_identifier').eq('slug','founder-control-room').single();
  assert.ok(!project.error && project.data?.repo_identifier?.toLowerCase() === 'jussray/founder-control-room', 'canonical project migration missing');
  stage = 'OAuth client registration';
  const client = requireOk(await admin.auth.admin.oauth.createClient({
    client_name: 'Gate 0 ephemeral CI',
    redirect_uris: [callback],
    grant_types: ['authorization_code'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  }), 'register test OAuth client');
  assert.ok(typeof client.client_id === 'string' && client.client_id.length > 0);
  if (client.client_secret) mask(client.client_secret);
  stage = 'test user sign-in';
  requireOk(await user.auth.signInWithPassword({ email, password }), 'sign in synthetic founder');
  stage = 'OAuth PKCE authorize';
  const verifier = randomBytes(48).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  mask(verifier); mask(state);
  const authorize = new URL('/auth/v1/oauth/authorize', ORIGIN);
  authorize.search = new URLSearchParams({client_id:client.client_id,redirect_uri:callback,response_type:'code',scope:'email',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
  const response = await fetch(authorize,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  assert.ok([302,303,307,308].includes(response.status), 'authorize redirect required');
  const consent = new URL(response.headers.get('location'), ORIGIN);
  assert.equal(consent.origin, 'http://127.0.0.1:3000');
  assert.equal(consent.pathname, '/oauth/consent');
  const authorizationId = consent.searchParams.get('authorization_id');
  assert.ok(authorizationId, 'missing authorization ID');
  mask(authorizationId);
  stage = 'OAuth consent for synthetic user';
  const details = requireOk(await user.auth.oauth.getAuthorizationDetails(authorizationId),'get consent details');
  assert.ok('authorization_id' in details, 'fresh client must require consent');
  const approved = requireOk(await user.auth.oauth.approveAuthorization(authorizationId, {skipBrowserRedirect:true}), 'approve test consent');
  const redirect = new URL(approved.redirect_url);
  assert.equal(redirect.origin + redirect.pathname, callback);
  assert.equal(redirect.searchParams.get('state'), state);
  const code = redirect.searchParams.get('code');
  assert.ok(code, 'missing authorization code'); mask(code);
  stage = 'OAuth token exchange';
  const tokenResponse = await fetch(ORIGIN+'/auth/v1/oauth/token',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,redirect_uri:callback,code,code_verifier:verifier})
  });
  assert.ok(tokenResponse.ok,'token exchange failed');
  const tokens = await tokenResponse.json();
  mask(tokens.access_token);
  if(tokens.refresh_token) mask(tokens.refresh_token);
  const claims = JSON.parse(Buffer.from(tokens.access_token.split('.')[1],'base64url'));
  assert.equal(claims.iss,ORIGIN+'/auth/v1');
  assert.equal(claims.sub,created.id);
  assert.equal(claims.client_id,client.client_id);
  const verifiedUser = requireOk(await user.auth.getUser(tokens.access_token),'verify issued token');
  assert.equal(verifiedUser.user?.id,created.id);
  stage = 'real MCP persistence witness';
  const receiptRoot = mkdtempSync(join(tmpdir(),'fcr-gate0-ci-'));
  // Explicit allowlist, not inherited account secrets. No provider credentials.
  const env = {
    PATH:process.env.PATH, HOME:process.env.HOME, TMPDIR:receiptRoot, CI:'true',
    NODE_ENV:'test', FCR_GATE0_MODE:'C1',FCR_GATE0_CONFIRM_ISOLATED:'true',
    FCR_GATE0_EXPECTED_MAIN_SHA:process.env.FCR_GATE0_EXPECTED_MAIN_SHA,
    SUPABASE_ALLOW_LOCAL:'true', SUPABASE_URL:ORIGIN,
    SUPABASE_SERVICE_ROLE_KEY:service,SUPABASE_PUBLISHABLE_KEY:anon,SUPABASE_ANON_KEY:anon,
    FCR_GATE0_OAUTH_TOKEN:tokens.access_token,FCR_GATE0_PROJECT_SLUG:'founder-control-room',
    FCR_GATE0_DESTINATION:'codex', FCR_REMOTE_MCP_OAUTH_ISSUER:ORIGIN+'/auth/v1',
    FCR_REMOTE_MCP_OAUTH_CLIENT_IDS:client.client_id,
    FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP:JSON.stringify({[client.client_id]:'chatgpt'}),
  };
  const child=spawnSync(process.execPath,['--import','tsx','e2e/gate0-checkpoint-persistence.mjs'],{env,stdio:'inherit',timeout:180000});
  // Publish only hashes and step names from the synthetic witness, never raw tokens or rows.
  for (const dir of readdirSync(receiptRoot,{withFileTypes:true}).filter(x=>x.isDirectory())) {
    for (const file of readdirSync(join(receiptRoot,dir.name)).sort()) {
      if (!/^[a-z0-9-]+\.json$/.test(file)) continue;
      const bytes=readFileSync(join(receiptRoot,dir.name,file));
      console.log('GATE0_RECEIPT '+JSON.stringify({name:file,sha256:createHash('sha256').update(bytes).digest('hex')}));
    }
  }
  assert.equal(child.status,0,'persistence witness failed');
  console.log('Gate 0 CI witness completed: real local Auth + DB, synthetic founder only; no production claim.');
}
main().catch(()=>{console.error('Gate 0 CI BLOCKED at '+stage+'; no persistence PASS inferred');process.exitCode=1;});
