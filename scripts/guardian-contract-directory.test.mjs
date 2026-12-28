import test from 'node:test';
import assert from 'node:assert/strict';
import {guardianContractDirectory} from '../src/security/guardianContracts.ts';
import {guardianDirectoryMarkup} from '../public/control-room/guardian-contract-cards.mjs';
test('six exact source contracts only; no authority or live proof',()=>{const d=guardianContractDirectory();assert.equal(d.entries.length,6);assert.equal(d.executionAuthorized,false);assert.equal(d.sourceEvidenceOnly,true);for(const x of d.entries){assert.equal(x.runtimeEvidence,'unknown');assert.equal(x.executionAuthorized,false);assert.equal(x.providerWritesAllowed,false);assert.match(x.sourceCommit,/^[a-f0-9]{40}$/);assert.ok(x.sourceFiles.every(f=>/^[a-f0-9]{40}$/.test(f.blobSha)));assert.equal('route' in x,false)}});
test('renders six safe pinned source links and no live actions; rejects changed authority or unknown source',()=>{const d=guardianContractDirectory();const html=guardianDirectoryMarkup(d);assert.equal((html.match(/<article /g)||[]).length,6);assert.match(html,/runtime unknown/i);assert.doesNotMatch(html,/<button|<form|<input|javascript:/i);assert.equal(guardianDirectoryMarkup({...d,executionAuthorized:true}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,runtimeEvidence:'verified'}:x)}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,sourceFiles:[{path:'../bad',blobSha:'a'.repeat(40)}]}:x)}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.slice(1)}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,repository:'attacker/repo'}:x)}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,sourceCommit:[x.sourceCommit]}:x)}),'');assert.match(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,name:'<img src=x>'}:x)}),/&lt;img src=x&gt;/);});

test('exact guardian roster does not accept array IDs or duplicate/missing entries',()=>{const d=guardianContractDirectory();const duplicate=[...d.entries.slice(0,-1),{...d.entries[0],id:['zeus']}];assert.equal(guardianDirectoryMarkup({...d,entries:duplicate}),'');assert.equal(guardianDirectoryMarkup({...d,entries:[...d.entries.slice(0,-1),d.entries[0]]}),'');assert.equal(guardianDirectoryMarkup({...d,entries:d.entries.map((x,i)=>i===0?{...x,id:['zeus']}:x)}),'');assert.equal((guardianDirectoryMarkup(d).match(/<article /g)||[]).length,6);});


test('fresh source pins reflect six independently read native main identities without runtime promotion',()=>{
 const d=guardianContractDirectory(), byId=new Map(d.entries.map(x=>[x.id,x]));
 const expected={
   zeus:'0e2d6f438cc727eda1627f8c540028cf23d56006',
   poseidon:'e14f346bb000a0ed671eba1a67ceb0d197ee8c1c',
   hades:'203a0755e7f9bad20971bc1622c96299f1ee2663',
   persephone:'11bdbea88b1cac0eeb80097bfdc8fca281c9a6fc',
   hermes:'3316270ea2c1c4d0e6737490543f99c0ae113f30',
   athena:'791b21e27da9c6f7ba7d42f1e96fcc69e7d78b09',
 };
 for(const [id,commit] of Object.entries(expected))assert.equal(byId.get(id).sourceCommit,commit);
 assert.equal(byId.get('athena').sourceFiles.find(f=>f.path==='src/private-service.mjs').blobSha,'1e48c481ac6246d2f34d654269b5908ca33c1075');
 assert.equal(byId.get('poseidon').sourceFiles.find(f=>f.path==='src/labyrinth.mjs').blobSha,'08f47208608b7e32254042cf84b56d454380c028');
 assert.equal(d.sourceEvidenceOnly,true);assert.equal(d.executionAuthorized,false);
 for(const x of d.entries){assert.equal(x.runtimeEvidence,'unknown');assert.equal(x.providerWritesAllowed,false);}
});
test('compact founder status shows nonauthorizing source freshness and one fixed existing control link, never a fake live toggle',()=>{
 const d=guardianContractDirectory(), html=guardianDirectoryMarkup(d);
 assert.equal(d.sourceObservedAt,'2026-12-27T06:20:10.000Z');
 const status=/<div aria-label="Guardian evidence status">([^]*?)<\/div>/.exec(html)?.[1];
 assert.ok(status);
 assert.match(status,/Six guardian source contracts/);
 assert.match(status,/datetime="2026-12-27T06:20:10.000Z"/);
 assert.match(status,/Runtime:<\/strong> Unknown · No execution authority/);
 assert.match(status,/href="\/control-room\/switchboard.html"/);
 assert.doesNotMatch(status,/<button|<form|<input|https?:\/\/|blobSha|sourceCommit|provider/i);
 for(const bad of [null,undefined,'unchecked','2026-02-31T06:20:10.000Z','<img src=x>'])assert.equal(guardianDirectoryMarkup({...d,sourceObservedAt:bad}),'');
});
