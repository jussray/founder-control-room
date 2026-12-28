import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const source=readFileSync(new URL('../../public/control-room/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../../public/control-room/styles.css',import.meta.url),'utf8');
const digest=path=>createHash('sha256').update(readFileSync(new URL(path,import.meta.url))).digest('hex');
function fixture(){
  const context=vm.createContext({document:{getElementById:()=>({})},console,performance:{now:()=>100},
    setInterval:()=>1,clearInterval:()=>{}});
  assert.match(source,/\bboot\(\);\s*$/);
  vm.runInContext(source.replace(/\bboot\(\);\s*$/,''),context);
  return {context,run:code=>vm.runInContext(code,context)};
}
test('original Vesper blue butterfly uses sealed native sprite bytes and McAllea is not mounted',()=>{
  assert.equal(digest('../../public/control-room/assets/vesper-sprite.webp'),'8a90fa7aa9e1f0f84b21ddc613967b93ae5afcfb0834161ca7466265aac15a97');
  assert.match(css,/url\(\.\/assets\/vesper-sprite\.webp\)/);
  assert.doesNotMatch(css,/mcallea-flight/);
  assert.match(css,/steps\(8,end\)/);
});
test('real founder chat exposes Atlas guide Vesper only and no idle animation',()=>{
  const {run}=fixture();const markup=run('founderChatMarkup()');
  assert.match(markup,/data-companion-state="idle"/);
  assert.match(markup,/Vesper · Atlas guide/);
  assert.match(markup,/fcr-vesper-sprite/);assert.doesNotMatch(markup,/McAllea|fcr-mcallea-flight/);
  assert.match(markup,/data-companion-busy="false"/);
  assert.doesNotMatch(markup,/Aurelia|data-companion-motion-toggle/);
});
test('actual send transitions into preparation and Council wait, then a received reply',async()=>{
  const {run,context}=fixture();
  const frames=[], calls=[];let resolveMission,resolveCouncil;
  context.capture=markup=>frames.push(markup);
  context.host=(url)=>{calls.push(url);return new Promise(resolve=>{
    if(url.endsWith('/missions'))resolveMission=resolve;else resolveCouncil=resolve;
  });};
  run(`state.projects=[{slug:'fixture',name:'Fixture',status:'active'}];state.founderChat.projectSlug='fixture';
    render=()=>capture(founderChatMarkup());api=host;updateCouncilWait=()=>{}`);
  const pending=run("sendFounderChatTurn('Synthetic local turn')");
  assert.match(frames[0],/data-companion-state="preparing"/);
  assert.match(frames[0],/data-companion-busy="true"/);
  assert.match(frames[0],/data-companion-paused="false"/);
  resolveMission({mission:{id:'test-mission'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(frames.at(-1),/data-companion-state="waiting"/);
  assert.equal(calls.length,2);
  resolveCouncil({conversation:{outcome:'Review proposed; no action granted.'}});
  await pending;
  const result=run('founderChatMarkup()');
  assert.match(result,/data-companion-state="reply"/);
  assert.match(result,/Council reply received/);
  assert.match(result,/council-chat-dot/);
  assert.match(result,/data-companion-busy="false"/);
  assert.doesNotMatch(result,/data-companion-motion-toggle/);
  assert.doesNotMatch(result,/deployment complete|100%/i);
});
test('actual failed request clears motion and preserves visible error boundary',async()=>{
  const {run,context}=fixture();context.host=async()=>{throw Error('Synthetic unavailable');};
  run(`state.projects=[{slug:'fixture',name:'Fixture',status:'active'}];state.founderChat.projectSlug='fixture';
    render=()=>{};api=host;`);
  await assert.rejects(run("sendFounderChatTurn('Synthetic failure')"),/Synthetic unavailable/);
  const result=run('founderChatMarkup()');
  assert.match(result,/data-companion-state="attention"/);
  assert.match(result,/Synthetic unavailable/);
  assert.match(result,/data-companion-busy="false"/);
  assert.doesNotMatch(result,/data-companion-motion-toggle/);
});
test('manual pause toggles Vesper and survives render; OS reduced motion is respected',()=>{
  const {run,context}=fixture();
  run('state.founderChat.sending=true;state.founderChat.waitUntil=123;');
  let click,pressed,motionPaused;
  const button={addEventListener:(name,fn)=>{assert.equal(name,'click');click=fn},setAttribute:(k,v)=>{assert.equal(k,'aria-pressed');pressed=v;}};
  const guide={setAttribute:(k,v)=>{assert.equal(k,'data-companion-paused');motionPaused=v;}};
  context.mount={querySelector:selector=>selector.includes('toggle')?button:guide};
  run('bindFounderCompanionMotion(mount)');
  click();assert.equal(motionPaused,'true');assert.equal(pressed,'true');
  assert.match(run('founderChatMarkup()'),/data-companion-paused="true"/);
  click();assert.equal(motionPaused,'false');assert.equal(pressed,'false');
  assert.match(css,/prefers-reduced-motion:no-preference/);
  assert.match(css,/prefers-reduced-motion:reduce.*data-companion-motion-toggle/);
  assert.match(css,/data-companion-busy="true"\]\[data-companion-paused="false"\]/);
  assert.match(run('founderChatMarkup()'),/Vesper · Atlas guide/);
});
