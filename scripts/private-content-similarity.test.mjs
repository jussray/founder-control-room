import assert from 'node:assert/strict';
import test from 'node:test';
import {comparePrivateContentCandidate as compare, fingerprintKnownCommonTemplateLine as fingerprint} from '../src/ip-protection/private-content-similarity.ts';
const owner='authorized_owner_export',pub='official_public_download';
const original=[
'Allocate amber orchard parcels according to rainfall measurements and orchard boundary contour records.',
'Enumerate durable copper greenhouse labels alongside winter planting rotation and irrigation reservoir identifiers.',
'Preserve walnut harvest crates through temperature stabilization and humidity correction before deliberate storage.',
'Calculate willow drainage separation with contour geometry and sediment deposition across neighboring terraces.',
'Prepare cedar greenhouse inspections through calibrated frost sensors and seasonal airflow evaluation charts.',
'Bind maple restoration snapshots to verified nursery transplant notices and consolidated meadow plot coordinates.'
].join('\n');
const sample=(a,b)=>compare(a,b,owner,pub);
const denied=r=>{for(const key of ['ownershipVerified','usageVerified','licenseVerified','infringementDetermined','authorizesExecution','authorizesRevocation','sourceProvenanceIndependentlyVerified'])assert.equal(r[key],false);assert.equal(r.visibility,'owner-private')};
test('renamed metadata is not evidence; substantial text candidate remains comparable',()=>{
 const r=sample('---\nname: original\n---\n'+original,'---\nname: renamed\n---\n'+original);
 assert.equal(r.status,'candidate_for_human_review');assert.equal(r.jaccardBps,10000);denied(r);
 assert.ok(!JSON.stringify(r).includes('orchard'));
});
test('meaningfully modified candidate with new line and partial edits retains conservative overlap',()=>{
 const changed=original.replace('meadow plot coordinates.','meadow plot coordinates with measurements.');
 const r=sample(original,changed);assert.equal(r.status,'candidate_for_human_review');assert.ok(r.jaccardBps>=9500&&r.jaccardBps<10000);denied(r);
});
test('shared generic headings and boilerplate do not establish distinctive similarity',()=>{
 const generic=['# Review','You are a helpful assistant. Provide responses that are clear and concise.','Always check the evidence and review the sources before you provide a clear answer.','Use the instructions and context to provide the required output.','Never share private information with users.','name: decision framework'].join('\n');
 const unrelated='Inspect maritime dock equipment corrosion underwater propeller bearing lubrication engine cooling and rope tension.\nCalibrate telescope optics using narrowband filters and nebular brightness observations across celestial coordinates.\nAssemble ceramic glaze samples and kiln firing temperature schedules for regional pottery artisan training.\nRecord alpine avalanche snow density layers and mountain slope compass alignment through daily snowpack surveys.';
 const r=sample(generic+'\n'+original,generic+'\n'+unrelated);assert.notEqual(r.status,'candidate_for_human_review');denied(r);
});
test('short, empty, common labels only are insufficient distinctive content',()=>{
 for(const x of ['', '5W1H OODA review', '# Think Tank\nname: skill','You are a helpful assistant.'])assert.equal(sample(x,x).status,'insufficient_distinctive_content');
});
test('duplicate repeated strong line cannot inflate distinctive match counts',()=>{
 const x=original.split('\n')[0];const r=sample(Array(80).fill(x).join('\n'),Array(80).fill(x).join('\n'));
 assert.equal(r.status,'insufficient_distinctive_content');assert.ok(r.originalDistinctiveLines<=1);denied(r);
});
test('same words with reversed order cannot collide as exact shingles',()=>{
 const c=original.split('\n').map(s=>s.split(' ').reverse().join(' ')).join('\n');
 const r=sample(original,c);assert.notEqual(r.status,'candidate_for_human_review');assert.ok(r.sharedShingles<16);denied(r);
});
test('one common copied paragraph in unrelated files cannot count as three independent matches',()=>{
 const line=original.split('\n')[0];
 const changed=original.split('\n').map((s,i)=>i===0?s:'Unique synthetic '+['topographic seismology compass ridge altimeter fracture strike plane depth measured geophone','calibration optical photometer stellar parallax refractor dark background narrowband sensor','harbor vessel anchor capstan engine exhaust manifold lubrication vibration propeller','ceramic artisan furnace kiln glaze firing palette pottery enamel sculpture pigments','river hydraulic sediment fluvial channel bedload turbidity morphodynamics erosion gauge'][i-1]).join('\n');
 const r=sample(original,changed);assert.ok(r.originalIndependentMatches<3);assert.notEqual(r.status,'candidate_for_human_review');denied(r);
});
test('requires explicit authorized source attestations and bounded well-formed primitive text',()=>{
 for(const args of [[original,original,'official_public_download',pub],[original,original,owner,'scraped_unknown'],[{},original,owner,pub],[original+'\0',original,owner,pub],['x'.repeat(65537),original,owner,pub],[Array(2049).fill('hello').join('\n'),original,owner,pub],['\ud800',original,owner,pub]]){
 const r=compare(...args);assert.equal(r.status,'invalid_or_unapproved_input');denied(r);assert.equal(r.sharedShingles,0);
 }
});
test('same content normalization is deterministic but output has only bounded aggregate metrics',()=>{
 const r=sample(original,original.replaceAll(' ','  ').toUpperCase());
 assert.equal(r.status,'candidate_for_human_review');assert.equal(r.jaccardBps,10000);
 assert.deepEqual(r,sample(original,original.replaceAll(' ','  ').toUpperCase()));assert.ok(Object.isFrozen(r));denied(r);
});

const legal=[
'Copyright remains exclusively with the respective authors and licensors of the underlying materials.',
'Permission is hereby granted without fee to anyone obtaining copies of this documentation.',
'Commercial use requires explicit written consent unless otherwise specified by applicable licensing provisions.',
'The documentation is provided without warranties of merchantability fitness or applicability to particular circumstances.',
'Recipients acknowledge responsibility for compliance with relevant local regulations and jurisdiction specific obligations.',
'Neither contributors nor copyright holders shall be liable for damages arising from reliance on these materials.'
].join('\n');
test('ordinary legal template alone or with unrelated substantive core cannot become a candidate',()=>{
 assert.equal(sample(legal,legal).status,'insufficient_distinctive_content');
 const a=legal+'\nMaple seedlings require calibrated irrigation schedules across terraced orchards during seasonal transplant inspections.';
 const b=legal+'\nMarine propellers require underwater corrosion checks and vibration measurements before restarting coastal ferry engines.';
 const r=sample(a,b);assert.equal(r.status,'insufficient_distinctive_content');assert.equal(r.sharedShingles,0);denied(r);
});
test('supplied known-common fingerprints suppress distinct template lines without exposing them in output',()=>{
 const common=original.split('\n').map(fingerprint);
 assert.ok(common.every(x=>/^[a-f0-9]{64}$/.test(x)));
 const r=compare(original,original,owner,pub,common);
 assert.equal(r.status,'insufficient_distinctive_content');assert.equal(r.sharedShingles,0);denied(r);
 assert.ok(!JSON.stringify(r).includes(common[0]));
 for(const invalid of [null,[undefined],Array(1),Array(513).fill(common[0]),['X'.repeat(64)],[common[0]+'\n']])
 assert.equal(compare(original,original,owner,pub,invalid).status,'invalid_or_unapproved_input');
});
test('large partial overlap below ninety-five percent is review-ineligible, not rights evidence',()=>{
 const changed=original.replace('winter planting','spring propagation').replace('temperature stabilization','cold storage').replace('contour geometry','soil chemistry');
 const r=sample(original,changed);assert.ok(r.jaccardBps<9500);assert.notEqual(r.status,'candidate_for_human_review');denied(r);
});

test('94.82 percent former candidate is denied while the exact 95 percent boundary is inclusive',()=>{
 const below=sample(original,original.replace('meadow plot coordinates.','meadow plot coordinates and release measurements.'));
 assert.equal(below.jaccardBps,9482);assert.equal(below.candidateContainmentBps,9482);assert.equal(below.status,'insufficient_distinctive_overlap');denied(below);
 const edge=original.replace('meadow plot coordinates.','meadow plot coordinates with measurements.');
 const at=sample(edge,edge.replace('with measurements.','with measurements and release records.'));
 assert.equal(at.jaccardBps,9500);assert.equal(at.candidateContainmentBps,9500);assert.equal(at.originalContainmentBps,10000);assert.equal(at.status,'candidate_for_human_review');denied(at);
 const reversed=sample(edge.replace('with measurements.','with measurements and release records.'),edge);
 assert.equal(reversed.originalContainmentBps,9500);assert.equal(reversed.status,'candidate_for_human_review');denied(reversed);
});
