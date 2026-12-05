import {generateKeyPairSync,sign,type JsonWebKey} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {verifyGitHubActionsOidcToken} from '../githubActionsOidc.js';
const now=new Date('2026-12-05T02:30:00.000Z');const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const kid='test-key';
function token(overrides:Record<string,unknown>={}){
 const header=Buffer.from(JSON.stringify({alg:'RS256',kid})).toString('base64url');
 const payload=Buffer.from(JSON.stringify({iss:'https://token.actions.githubusercontent.com',aud:'https://api.foundercontrolroom.org/ingest/scheduled-failure-receipts',exp:Math.floor(now.getTime()/1000)+300,iat:Math.floor(now.getTime()/1000)-5,nbf:Math.floor(now.getTime()/1000)-5,jti:'test-jti',repository:'jussray/founder-control-room',ref:'refs/heads/main',sha:'a'.repeat(40),event_name:'workflow_run',workflow_ref:'jussray/founder-control-room/.github/workflows/scheduled-failure-classification.yml@refs/heads/main',...overrides})).toString('base64url');
 return `${header}.${payload}.${sign('RSA-SHA256',Buffer.from(`${header}.${payload}`),privateKey).toString('base64url')}`;
}
const jwk=()=>publicKey.export({format:'jwk'}) as JsonWebKey;
const expectation={audience:'https://api.foundercontrolroom.org/ingest/scheduled-failure-receipts',repository:'jussray/founder-control-room',ref:'refs/heads/main',sha:'a'.repeat(40),eventName:'workflow_run',workflowRef:'jussray/founder-control-room/.github/workflows/scheduled-failure-classification.yml@refs/heads/main'};
describe('GitHub Actions OIDC verifier',()=>{
 it('accepts an exact repository/ref/workflow/SHA subject',async()=>{const claims=await verifyGitHubActionsOidcToken(token(),expectation,{now,fetchJwk:async()=>jwk()});expect(claims.repository).toBe('jussray/founder-control-room');});
 it('rejects substituted workflow and audience',async()=>{await expect(verifyGitHubActionsOidcToken(token({workflow_ref:'jussray/founder-control-room/.github/workflows/other.yml@refs/heads/main'}),expectation,{now,fetchJwk:async()=>jwk()})).rejects.toThrow('github_oidc_workflow_invalid');await expect(verifyGitHubActionsOidcToken(token({aud:'https://attacker.invalid'}),expectation,{now,fetchJwk:async()=>jwk()})).rejects.toThrow('github_oidc_audience_invalid');});
 it('rejects expired token',async()=>{await expect(verifyGitHubActionsOidcToken(token({exp:Math.floor(now.getTime()/1000)-120}),expectation,{now,fetchJwk:async()=>jwk()})).rejects.toThrow('github_oidc_expired');});
});
