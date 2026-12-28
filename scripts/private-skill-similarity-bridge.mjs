import { writeExclusivePrivateJson } from './private-cli-receipt.mjs';
// Fixed owner-local stdin-only bridge to the shared strict heuristic. No provider, file discovery or raw output.
const MAX_INPUT=64*1024*1024,MAX_ORIGINALS=128,MAX_UNITS=65536;
const SCHEMA='fcr.private-skill-similarity-bridge.v1';
const statuses=new Set(['candidate_for_human_review','insufficient_distinctive_overlap','insufficient_distinctive_content','invalid_or_unapproved_input']);
async function main(){
  if(process.argv.length!==4||process.argv[2]!=='--output'||!process.argv[3])throw Error('output_required');
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>MAX_INPUT)throw Error('input_bound');chunks.push(chunk)}
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!input||Object.keys(input).sort().join(',')!=='candidate,originals,schema'||input.schema!==SCHEMA
    ||typeof input.candidate!=='string'||input.candidate.length>MAX_UNITS
    ||!Array.isArray(input.originals)||input.originals.length>MAX_ORIGINALS
    ||input.originals.some(x=>typeof x!=='string'||x.length>MAX_UNITS))throw Error('invalid_input');
  // The shared source is explicit code in this repository, not arbitrary downloaded code.
  const {comparePrivateContentCandidate}=await import('../src/ip-protection/private-content-similarity.ts');
  const results=input.originals.map(original=>{
    const r=comparePrivateContentCandidate(original,input.candidate,'authorized_owner_export','authorized_owner_export');
    const keys=['originalContainmentBps','candidateContainmentBps','jaccardBps'];
    if(!statuses.has(r.status)||keys.some(k=>!Number.isInteger(r[k])||r[k]<0||r[k]>10000))throw Error('invalid_result');
    return {status:r.status,originalContainmentBps:r.originalContainmentBps,candidateContainmentBps:r.candidateContainmentBps,jaccardBps:r.jaccardBps};
  });
  writeExclusivePrivateJson(process.argv[3],{schema:SCHEMA,results},65536);
}
main().catch(()=>{process.exitCode=1}); // No raw content, exception, URL, or path in output.
