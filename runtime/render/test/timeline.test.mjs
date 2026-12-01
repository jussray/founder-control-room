import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {admitTimeline,renderTimelineCandidate} from '../compat/timeline.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort((a,b)=>a.localeCompare(b)).map(k=>[k,sort(v[k])])):v;
const timeline={width:320,height:180,fps:24,segments:[{durationSec:2,background:'#101018',lines:[{text:'proof',sizeFrac:0.1,yFrac:0.5,color:'#FFFFFF'}]}]};
function input(t=timeline){const timelineJson=JSON.stringify(sort(t));return {timelineJson,inputSha256:sha(timelineJson)};}
const validate=()=>null;
test('admits exact canonical identity and rejects wrong digest, local paths and excess work',()=>{
 assert.equal(admitTimeline(input(),validate).seconds,2);
 for(const x of [{...input(),inputSha256:'0'.repeat(64)},input({...timeline,fontFile:'/tmp/font'}),input({...timeline,segments:[{...timeline.segments[0],imagePath:'/tmp/a'}]}),input({...timeline,width:1920}),input({...timeline,segments:[{...timeline.segments[0],durationSec:11}]})])assert.throws(()=>admitTimeline(x,validate));
 assert.throws(()=>admitTimeline(input(),()=> 'invalid'));
});
test('isolated candidate verifies artifact identity and never grants publication authority',async()=>{
 const bytes=Buffer.from('0000ftyp0123456789');
 const render=async(t,output)=>{await writeFile(output,bytes);return {kind:'RENDERED',outputPath:output,bytes:bytes.length,sha256:sha(bytes),publishAuthority:false,truthAuthority:false,probe:{width:t.width,height:t.height,durationSec:2}};};
 const receipt=await renderTimelineCandidate(input(),{validate,render});assert.equal(receipt.artifactSha256,sha(bytes));assert.equal(receipt.publishAuthority,false);assert.equal(receipt.truthAuthority,false);
 await assert.rejects(renderTimelineCandidate(input(),{validate,render:async(t,p)=>({...await render(t,p),sha256:'0'.repeat(64)})}),/integrity/);
 await assert.rejects(renderTimelineCandidate(input(),{validate,render:async(t,p)=>({...await render(t,p),publishAuthority:true})}),/proof failed/);
});
