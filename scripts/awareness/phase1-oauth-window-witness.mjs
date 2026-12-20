// Real local OAuth + MCP transport witness; synthetic clients are not AI providers.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { request as nativeRequest } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { compareWindows } from './gate1-compare.mjs';
const ORIGIN='http://127.0.0.1:54321', CALLBACK='http://127.0.0.1:3000/awareness/callback';
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const sha=value=>createHash('sha256').update(value).digest('hex');
const mask=value=>{assert.ok(typeof value==='string'&&value.length>0&&!/[\r\n]/.test(value));console.log('::add-mask::'+value);};
const ok=(r,label)=>{assert.ok(!r.error&&r.data,label);return r.data;};
function nativePost(url,body,token){
  return new Promise((resolve,reject)=>{
    const raw=JSON.stringify(body);
    const req=nativeRequest(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw),Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25'}},res=>{
      const chunks=[];let size=0;
      res.on('data',c=>{size+=c.length;if(size>2000000){req.destroy(Error('oversized response'));return;}chunks.push(c);});
      res.on('error',reject);
      res.on('end',()=>{try{resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}catch{reject(Error('invalid response'));}});
    });
    req.setTimeout(15000,()=>req.destroy(Error('request timeout')));req.on('error',reject);req.end(raw);
  });
}
export async function proveOAuthWindow({service,anon,scope,ledgerKeyId,ledgerPublicKey,expectedHash}){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY,'jussray/founder-control-room');
  assert.ok(['refs/heads/main','refs/heads/feat/awareness-phase1-signed-ledger-20261205'].includes(process.env.GITHUB_REF),'witness ref must be main or the Phase 1 candidate branch');
  assert.equal(process.env.FCR_AWARENESS_ISOLATED,'true');
  assert.deepEqual(scope,{project:'founder-control-room',repository:'jussray/founder-control-room',environment:'awareness-test'});
  const admin=createClient(ORIGIN,service,opts), user=createClient(ORIGIN,anon,opts);
  const email='awareness-'+randomUUID()+'@example.invalid',password=randomBytes(32).toString('base64url');mask(password);
  const {user:founder}=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}),'synthetic founder');
  assert.ok(founder?.id);
  assert.ok(!(await admin.from('founder_users').insert({email,user_id:founder.id})).error,'founder binding');
  ok(await user.auth.signInWithPassword({email,password}),'synthetic login');
  async function issue(label){
    const client=ok(await admin.auth.admin.oauth.createClient({client_name:label,redirect_uris:[CALLBACK],grant_types:['authorization_code'],response_types:['code'],token_endpoint_auth_method:'none'}),'register OAuth client');
    assert.ok(typeof client.client_id==='string'&&client.client_id.length>0);
    if(client.client_secret)mask(client.client_secret);
    const verifier=randomBytes(48).toString('base64url'),state=randomBytes(24).toString('base64url');mask(verifier);mask(state);
    const url=new URL('/auth/v1/oauth/authorize',ORIGIN);
    url.search=new URLSearchParams({client_id:client.client_id,redirect_uri:CALLBACK,response_type:'code',scope:'email',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
    const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000)});
    assert.ok([302,303,307,308].includes(response.status),'authorization redirect');
    const consent=new URL(response.headers.get('location'),ORIGIN);
    assert.equal(consent.origin,'http://127.0.0.1:3000');assert.equal(consent.pathname,'/oauth/consent');
    const id=consent.searchParams.get('authorization_id');assert.ok(id);mask(id);
    const details=ok(await user.auth.oauth.getAuthorizationDetails(id),'consent details');assert.ok('authorization_id' in details);
    const approved=ok(await user.auth.oauth.approveAuthorization(id,{skipBrowserRedirect:true}),'synthetic consent');
    const redirect=new URL(approved.redirect_url);assert.equal(redirect.origin+redirect.pathname,CALLBACK);assert.equal(redirect.searchParams.get('state'),state);
    const code=redirect.searchParams.get('code');assert.ok(code);mask(code);
    const exchange=await fetch(ORIGIN+'/auth/v1/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,redirect_uri:CALLBACK,code,code_verifier:verifier})});
    assert.ok(exchange.ok,'token exchange');const tokens=await exchange.json();mask(tokens.access_token);if(tokens.refresh_token)mask(tokens.refresh_token);
    const claims=JSON.parse(Buffer.from(tokens.access_token.split('.')[1],'base64url'));
    assert.equal(claims.iss,ORIGIN+'/auth/v1');assert.equal(claims.sub,founder.id);assert.equal(claims.client_id,client.client_id);
    assert.equal(ok(await user.auth.getUser(tokens.access_token),'issued token readback').user?.id,founder.id);
    return {id:client.client_id,token:tokens.access_token};
  }
  const a=await issue('Local fetch witness'),b=await issue('Local native HTTP witness'),denied=await issue('Local ungranted witness');
  assert.equal(new Set([a.id,b.id,denied.id]).size,3);
  const env={NODE_ENV:'test',SUPABASE_URL:ORIGIN,SUPABASE_ALLOW_LOCAL:'true',SUPABASE_SERVICE_ROLE_KEY:service,SUPABASE_PUBLISHABLE_KEY:anon,SUPABASE_ANON_KEY:anon,
    FCR_REMOTE_MCP_RESOURCE:'https://api.foundercontrolroom.org/mcp',FCR_REMOTE_MCP_READ_PROJECTS:scope.project,FCR_REMOTE_MCP_OAUTH_ISSUER:ORIGIN+'/auth/v1',FCR_REMOTE_MCP_OAUTH_AUDIENCE:'authenticated',FCR_REMOTE_MCP_OAUTH_REQUIRED_SCOPE:'email',
    FCR_REMOTE_MCP_OAUTH_CLIENT_IDS:[a.id,b.id,denied.id].join(','),FCR_AWARENESS_READ_ENABLED:'true',FCR_AWARENESS_READ_ENVIRONMENT:scope.environment,FCR_AWARENESS_LEDGER_KEY_ID:ledgerKeyId,
    FCR_AWARENESS_LEDGER_PUBLIC_KEY:ledgerPublicKey.export({type:'spki',format:'pem'}).toString(),FCR_AWARENESS_READ_CLIENT_IDS:[a.id,b.id].join(',')};
  Object.assign(process.env,env);
  const {default:express}=await import('express');
  const {createRemoteReadMcpHandler}=await import('../../dist/http/routes/remoteReadMcp.js');
  const {verifyPairedSupabaseOauthToken}=await import('../../dist/mcp/pairedSupabaseOAuth.js');
  const {requestHash}=await import('../../dist/mcp/safety.js');
  const app=express();app.use(express.json({limit:'64kb'}));app.post('/mcp',createRemoteReadMcpHandler({authMode:'oauth',env,authenticateOauth:verifyPairedSupabaseOauthToken}));
  const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
  const url='http://127.0.0.1:'+server.address().port+'/mcp',request={since:'0',through:'3',limit:100},call={name:'fcr_events',arguments:{projectId:scope.project,...request}};
  const body=(method,params,id)=>({jsonrpc:'2.0',id,method,params});
  try{
    const modern={...call,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}};
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':'fcr_events'},body:JSON.stringify(body('tools/call',modern,'a'))});
    assert.equal(response.status,200,'modern OAuth call');const left=await response.json();
    const right=await nativePost(url,body('tools/call',call,'b'),b.token);assert.equal(right.status,200,'legacy OAuth call');
    const comparison=compareWindows({a:left,b:right.body,scope,request,ledgerKeyId,ledgerPublicKey});
    assert.equal(comparison.windowSha256,expectedHash);
    const blocked=await nativePost(url,body('tools/call',call,'denied'),denied.token);assert.equal(blocked.status,400);
    const catalog=await nativePost(url,body('tools/list',{},'list'),denied.token);assert.equal(catalog.status,200);assert.ok(!catalog.body.result.tools.some(t=>t.name==='fcr_events'));
    const ids=comparison.receiptIds;
    const rows=ok(await admin.from('mcp_tool_calls').select('id,tool_name,status,request_hash,request_summary,response_summary').in('id',ids),'server receipt readback');
    assert.equal(rows.length,2);
    for(const [index,client] of [a,b].entries()){
      const row=rows.find(x=>x.id===ids[index]),out=(index===0?left:right.body).result.structuredContent;
      assert.ok(row&&row.status==='passed'&&row.tool_name==='fcr_events');
      assert.equal(row.request_summary.authMode,'oauth');assert.equal(row.request_summary.clientHash,requestHash(client.id));
      assert.equal(row.request_summary.actorHash,requestHash(founder.id));assert.equal(row.request_hash,out.receipt.requestHash);
      assert.equal(row.response_summary.resultHash,out.receipt.resultHash);
    }
    console.log('AWARENESS_OAUTH_WINDOW_WITNESS '+JSON.stringify({status:'PASS',head:process.env.GITHUB_SHA,scope:'synthetic local clients only',oauthClients:2,transports:['fetch-modern','native-http-legacy'],separateServerReceipts:true,ungrantedClientRejected:true,windowSha256:comparison.windowSha256,count:comparison.count,receiptDigest:sha(JSON.stringify(ids)),providerEquality:'NOT_VERIFIED',gate1Passed:false,productionVerified:false}));
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
