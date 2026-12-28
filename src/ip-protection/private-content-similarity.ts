// Owner-local candidate ranking only. Separate from exact-byte dual-digest matching.
// No network, filesystem, raw content output, source identity, ownership or enforcement.
import {createHash} from 'node:crypto';
const MAX_CODE_UNITS=65536,MAX_LINES=2048,MAX_TOKENS=12000,SHINGLE=5,MAX_COMMON_TEMPLATES=512;
const GENERIC=new Set(('the a an and or to of in is it for from with this that as be on at by you your user users task tasks do use using when how what where why who system assistant agent instruction instructions prompt response output input provide make ensure must should can will always never step steps process result results check review test tests verify evidence information data content skill skills workflow workflows context model code file files example examples best practices clear concise required requirements relevant appropriate based following complete status report notes note please help tool tools sources source').split(' '));
const genericLine=/^(?:you are (?:an? )?(?:helpful|expert|experienced|professional)|(?:follow|read) (?:the )?(?:instructions|guidelines)|(?:do not|never) (?:share|expose) (?:private|sensitive|confidential)|(?:name|description|version|author|license|tags|title)\s*:|#{1,6}\s|[-*_]{3,}\s*$)/i;
// Exclude legal/rights/compliance/disclaimer and attribution material rather
// than treating it as evidence of distinctive expression. False negatives
// are preferable to ranking a common template as an original-content match.
const boilerplateLine=/\b(?:copyright|licens(?:e|es|ed|ing|ors?)|licenc(?:e|es|ed|ing)|all rights reserved|permission is hereby granted|commercial use|written consent|warrant(?:y|ies|ed)|merchantability|fitness for|limitation of liability|liable|liability|damages arising|indemnif(?:y|ication)|(?:legal|medical|financial) advice|informational purposes only|as is|as available|terms of (?:use|service)|privacy policy|applicable law|governing law|jurisdiction|local regulations|compliance|attribution|redistribution|trademark|respective owners|confidential(?:ity)?|proprietary|endorsement|disclaimer)\b/i;
const COMMON_DOMAIN='fcr/private-similarity-common-line/v1\0';
const normalizedTokens=(line:string)=>line.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const templateDigest=(tokens:readonly string[])=>createHash('sha256').update(COMMON_DOMAIN).update(tokens.join(' ')).digest('hex');
/** Explicitly caller-supplied common text only, locally derived. Does not
 * fetch or prove a corpus. Never send these digests to external services.
 */
export function fingerprintKnownCommonTemplateLine(line:unknown){
 if(typeof line!=='string'||line.length>4096||/[\r\n\u2028\u2029]/u.test(line)||/[\p{Cc}\p{Cf}]/u.test(line))return null;
 const tokens=normalizedTokens(line);if(tokens.length<5||tokens.some(t=>t.length>128))return null;
 return templateDigest(tokens);
}
function checkedCommonTemplates(input:unknown):Set<string>|null{
 if(input===undefined)return new Set();
 if(!Array.isArray(input)||input.length>MAX_COMMON_TEMPLATES)return null;
 const found=new Set<string>();
 for(let i=0;i<input.length;i++){
  const p=Object.getOwnPropertyDescriptor(input,i),v=p&&Object.hasOwn(p,'value')?p.value:null;
  if(typeof v!=='string'||v.length!==64||/[^a-f0-9]/.test(v))return null;
  found.add(v);
 }
 return found;
}
type Status='candidate_for_human_review'|'insufficient_distinctive_overlap'|'insufficient_distinctive_content'|'invalid_or_unapproved_input';
type SourceKind='authorized_owner_export'|'official_public_download';
type Prepared={words:Set<string>;shingles:Set<string>;lines:Set<string>[]};
const blank=()=>({originalDistinctiveLines:0,candidateDistinctiveLines:0,originalShingles:0,candidateShingles:0,sharedShingles:0,sharedDistinctiveWords:0,originalIndependentMatches:0,candidateIndependentMatches:0,originalContainmentBps:0,candidateContainmentBps:0,jaccardBps:0});
function result(status:Status,counts=blank()){
 return Object.freeze({status,reason:status==='candidate_for_human_review'?'candidate_for_human_review':status,
  ...counts,sourceProvenanceIndependentlyVerified:false,ownershipVerified:false,usageVerified:false,licenseVerified:false,
  infringementDetermined:false,authorizesExecution:false,authorizesRevocation:false,visibility:'owner-private' as const});
}
function prepared(raw:string,commonTemplates:Set<string>):Prepared|null{
 if(raw.length>MAX_CODE_UNITS||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uD800-\uDFFF]/u.test(raw))return null;
 const text=raw.normalize('NFKC').toLowerCase();
 if(text.length>MAX_CODE_UNITS)return null;
 const lines=text.split(/\r\n|[\n\r\u2028\u2029]/);
 if(lines.length>MAX_LINES)return null;
 const words=new Set<string>(),shingles=new Set<string>(),distinctiveLines:Set<string>[]=[];
 const seenLines=new Set<string>();let totalTokens=0,frontmatter=false;
 for(let index=0;index<lines.length;index++){
  const line=lines[index].trim();
  if(index===0&&line==='---'){frontmatter=true;continue;}
  if(frontmatter){if(line==='---')frontmatter=false;continue;}
  if(!line||genericLine.test(line)||boilerplateLine.test(line))continue;
  const tokens=normalizedTokens(line);
  totalTokens+=tokens.length;if(totalTokens>MAX_TOKENS)return null;
  if(tokens.length<8||tokens.some(t=>t.length>128)||commonTemplates.has(templateDigest(tokens)))continue;
  const distinctive=tokens.filter(t=>t.length>=4&&!GENERIC.has(t)&&!/^\d+$/.test(t));
  if(new Set(distinctive).size<5)continue;
  const key=tokens.join(' ');if(seenLines.has(key))continue;seenLines.add(key);
  const current=new Set<string>();
  for(let i=0;i<=tokens.length-SHINGLE;i++){
   const part=tokens.slice(i,i+SHINGLE);
   const signal=part.filter(t=>t.length>=4&&!GENERIC.has(t)&&!/^\d+$/.test(t));
   if(new Set(signal).size<3)continue;
   current.add(part.join(' '));
  }
  if(current.size<3)continue;
  for(const w of distinctive)words.add(w);
  for(const s of current)shingles.add(s);
  distinctiveLines.push(current);
 }
 return{words,shingles,lines:distinctiveLines};
}
function shared(a:Set<string>,b:Set<string>){return new Set([...a].filter(x=>b.has(x)));}
function independentMatches(lines:Set<string>[],overlap:Set<string>){
 // Greedy unique evidence accounting: each qualifying line must contribute
 // at least three not-yet-counted shared shingles; duplicates cannot inflate.
 const used=new Set<string>();let count=0;
 for(const line of lines){
  const fresh=[...line].filter(x=>overlap.has(x)&&!used.has(x));
  if(fresh.length<3)continue;
  count++;for(const x of fresh)used.add(x);
 }
 return count;
}
function ratio(n:number,d:number){return d?Math.floor(n*10000/d):0;}
/** Source kinds are caller attestations, not proof. Pass only text already
 * authorized for this local analysis (owner export or official public download).
 * Names and metadata are deliberately not similarity evidence. Scores are
 * heuristic overlap, not statistical confidence or rights determinations.
 */
export function comparePrivateContentCandidate(original:unknown,candidate:unknown,
 originalSource:unknown,candidateSource:unknown,knownCommonTemplateFingerprints?:unknown){
 if(typeof original!=='string'||typeof candidate!=='string'||
 originalSource!=='authorized_owner_export'||
 !(['authorized_owner_export','official_public_download'] as SourceKind[]).includes(candidateSource as SourceKind))
 return result('invalid_or_unapproved_input');
 const common=checkedCommonTemplates(knownCommonTemplateFingerprints);
 if(!common)return result('invalid_or_unapproved_input');
 const a=prepared(original,common),b=prepared(candidate,common);
 if(!a||!b)return result('invalid_or_unapproved_input');
 const both=shared(a.shingles,b.shingles),wordOverlap=shared(a.words,b.words);
 const counts={originalDistinctiveLines:a.lines.length,candidateDistinctiveLines:b.lines.length,
 originalShingles:a.shingles.size,candidateShingles:b.shingles.size,sharedShingles:both.size,
 sharedDistinctiveWords:wordOverlap.size,originalIndependentMatches:independentMatches(a.lines,both),
 candidateIndependentMatches:independentMatches(b.lines,both),
 originalContainmentBps:ratio(both.size,a.shingles.size),candidateContainmentBps:ratio(both.size,b.shingles.size),
 jaccardBps:ratio(both.size,a.shingles.size+b.shingles.size-both.size)};
 if(a.lines.length<4||b.lines.length<4||a.words.size<24||b.words.size<24||a.shingles.size<20||b.shingles.size<20)
 return result('insufficient_distinctive_content',counts);
 const candidateForReview=both.size>=16&&wordOverlap.size>=20&&counts.originalIndependentMatches>=3&&
 counts.candidateIndependentMatches>=3&&counts.originalContainmentBps>=9500&&
 counts.candidateContainmentBps>=9500&&counts.jaccardBps>=9500;
 return result(candidateForReview?'candidate_for_human_review':'insufficient_distinctive_overlap',counts);
}
