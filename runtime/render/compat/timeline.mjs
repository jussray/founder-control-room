import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const hash=x=>createHash('sha256').update(x).digest('hex');
const keys=(v,required,optional=[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const canonical=v=>Array.isArray(v)?`[${v.map(canonical).join(',')}]`:v!==null&&typeof v==='object'?`{${Object.keys(v).sort((a,b)=>a.localeCompare(b)).map(k=>`${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`:JSON.stringify(v);
export function admitTimeline(input,validate){
 if(!keys(input,['timelineJson','inputSha256'])||typeof input.timelineJson!=='string'||Buffer.byteLength(input.timelineJson)>65536||!/^[a-f0-9]{64}$/.test(input.inputSha256)||hash(input.timelineJson)!==input.inputSha256)throw Error('Invalid timeline identity');
 const t=JSON.parse(input.timelineJson);
 if(canonical(t)!==input.timelineJson||!keys(t,['width','height','fps','segments'],['frameColor','edgeFadeSec','audio'])||!Number.isInteger(t.width)||!Number.isInteger(t.height)||t.width<2||t.height<2||t.width>640||t.height>640||t.width%2||t.height%2||!Number.isInteger(t.fps)||t.fps<1||t.fps>30||!Array.isArray(t.segments)||t.segments.length<1||t.segments.length>8)throw Error('Unsupported staging timeline');
 if(t.audio!==undefined&&!keys(t.audio,['kind','bpm','gain']))throw Error('Unsupported audio fields');
 let seconds=0;
 for(const s of t.segments){if(!keys(s,['durationSec','background','lines'])||!Number.isFinite(s.durationSec)||s.durationSec<=0||!Array.isArray(s.lines)||s.lines.length>12||s.lines.some(l=>!keys(l,['text','sizeFrac','yFrac','color'],['bold'])))throw Error('Unsupported segment');seconds+=s.durationSec;}
 if(seconds>10||typeof validate!=='function'||validate(t)!==null)throw Error('Timeline rejected by canonical renderer or staging limit');
 return {timeline:t,seconds};
}
export async function renderTimelineCandidate(input,{validate,render}={}){
 const {timeline,seconds}=admitTimeline(input,validate);
 if(typeof render!=='function')throw Error('Canonical renderer unavailable');
 const dir=await mkdtemp(join(tmpdir(),'fcr-render-candidate-'));
 const output=join(dir,'output.mp4');
 try{
  const result=await render(timeline,output);
  if(result?.kind!=='RENDERED'||result.publishAuthority!==false||result.truthAuthority!==false||result.outputPath!==output||result.probe?.width!==timeline.width||result.probe?.height!==timeline.height||!Number.isFinite(result.probe?.durationSec)||Math.abs(result.probe.durationSec-seconds)>Math.max(0.25,2/timeline.fps))throw Error('Canonical render proof failed');
  const size=(await stat(output)).size;
  if(size<16||size>4*1024*1024||size!==result.bytes)throw Error('Artifact size mismatch');
  const bytes=await readFile(output);
  if(bytes.length!==size||bytes.subarray(4,8).toString()!=='ftyp'||hash(bytes)!==result.sha256)throw Error('Artifact integrity mismatch');
  return {scope:'isolated-timeline-candidate',inputSha256:input.inputSha256,artifactSha256:result.sha256,bytes:size,probe:result.probe,publishAuthority:false,truthAuthority:false};
 }finally{await rm(dir,{recursive:true,force:true});}
}
