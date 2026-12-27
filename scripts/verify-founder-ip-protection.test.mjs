import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateFounderIpRegistry, reconcileRightsMetadata } from './verify-founder-ip-protection.mjs';

const registry = JSON.parse(readFileSync(new URL('../config/founder-ip-protection-registry.json', import.meta.url), 'utf8'));

test('portfolio registry contains all six controls and all four standalone peers', () => {
  assert.deepEqual(validateFounderIpRegistry(registry), []);
});

test('empty integration inventory is explicitly incomplete, not proof of no integrations', () => {
  const candidate = structuredClone(registry);
  candidate.integration_inventory.status = 'complete';
  assert.ok(validateFounderIpRegistry(candidate).some((error) => error.includes('empty integration inventory')));
});

test('SolContinuity Apache-2.0 and contributor ownership uncertainty cannot be overwritten', () => {
  const candidate = structuredClone(registry);
  candidate.systems.find((system) => system.id === 'solcontinuity').license_posture = 'proprietary';
  assert.ok(validateFounderIpRegistry(candidate).some((error) => error.includes('SolContinuity Apache-2.0')));
});

test('confidential integration cannot be approved with unknown provider training or retention posture', () => {
  const candidate = structuredClone(registry);
  candidate.integration_inventory.known_integration_records.push({
    id: 'test-provider', provider: 'Example', product_or_plan: 'Test',
    data_classes: ['confidential'], terms_url: 'https://example.invalid/terms',
    terms_reviewed_at: 'unknown', training_status: 'unknown', retention_status: 'unknown',
    access_scope: 'test only', revocation_path: 'test revoke', evidence: [],
    approval_status: 'approved', status: 'active'
  });
  const errors = validateFounderIpRegistry(candidate);
  assert.ok(errors.some((error) => error.includes('cannot be approved')));
  assert.ok(errors.some((error) => error.includes('cannot be active')));
});

test('cross-product access requires a contract and technical access never grants ownership', () => {
  const candidate = structuredClone(registry);
  candidate.integration_inventory.known_integration_records.push({
    id: 'test-peer', provider: 'Example', product_or_plan: 'Test',
    data_classes: ['internal'], terms_url: 'https://example.invalid/terms',
    terms_reviewed_at: '2026-11-26', training_status: 'not_used',
    retention_status: 'documented', access_scope: 'read', revocation_path: 'revoke',
    evidence: ['test fixture'], status: 'active', cross_product_access: true,
    grants_ownership: true
  });
  const errors = validateFounderIpRegistry(candidate);
  assert.ok(errors.some((error) => error.includes('cross-product access requires contract_ref')));
  assert.ok(errors.some((error) => error.includes('cannot grant IP ownership')));
});

const rightsRecord=(changes={})=>({repo:'jussray/example-product',exactMain:'a'.repeat(40),treeComplete:true,reviewState:'supplied_owner_reviewed',rightsClass:'proprietary_notice',rootLicenseBlob:'b'.repeat(40),packageMetadata:[{path:'package.json',sha:'c'.repeat(40),verified:true,license:'UNLICENSED',private:true}],...changes});
const audit=(...records)=>reconcileRightsMetadata({schema:'juss/rights-metadata-review@1',records});
const assertNoAuthority=(r)=>{assert.equal(r.auditOnly,true);assert.equal(r.inventoryState,'supplied_subset_not_portfolio_coverage');assert.equal(r.ownershipStatus,'unverified');assert.equal(r.registrationStatus,'unverified');assert.equal(r.preserveExistingLicenses,true);for(const key of ['authorizesRelicensing','authorizesCopyrightClaim','authorizesPublication','authorizesProviderAccess'])assert.equal(r[key],false);};
test('rights guard reports proprietary/package MIT contradiction without changing rights',()=>{const input=rightsRecord();input.packageMetadata[0].license='MIT';const before=structuredClone(input);const result=audit(input);assert.deepEqual(input,before);assertNoAuthority(result);assertNoAuthority(result.records[0]);assert.ok(result.records[0].reasons.includes('proprietary_root_open_package_conflict'));});
test('rights guard distinguishes missing root notice from no copyright, and unfilled template',()=>{const r=audit(rightsRecord({rightsClass:'no_root_license_observed',rootLicenseBlob:null,packageMetadata:[{path:'package.json',sha:'c'.repeat(40),verified:true,license:'MIT',private:null}]})).records[0];assert.ok(r.reasons.includes('root_notice_unknown_not_no_copyright'));assert.ok(r.reasons.includes('open_package_metadata_without_root_notice'));assertNoAuthority(r);assert.ok(audit(rightsRecord({rightsClass:'commercial_draft_unfilled'})).records[0].reasons.includes('unfilled_commercial_template'));});
test('rights guard preserves already-observed MIT and Apache grants',()=>{for(const root of ['MIT','Apache-2.0 notice']){const r=audit(rightsRecord({rightsClass:root})).records[0];assert.ok(r.reasons.includes('preserve_observed_open_source_grant'));assert.ok(r.reasons.includes('open_root_package_metadata_conflict'));assertNoAuthority(r);}});
test('nested open-source component is a distinct scope review, not root contradiction',()=>{const r=audit(rightsRecord({packageMetadata:[{path:'nested/package.json',sha:'c'.repeat(40),verified:true,license:'MIT',private:true}]})).records[0];assert.ok(r.reasons.includes('nested_open_component_scope_review'));assert.ok(!r.reasons.includes('proprietary_root_open_package_conflict'));assert.ok(r.reasons.includes('third_party_attribution_unresolved'));assert.ok(r.reasons.includes('human_authorship_unresolved'));});
test('owner-supplied review still cannot assert title, copyrightability or publication',()=>{const r=audit(rightsRecord({thirdPartyScopeReview:'supplied_reviewed',humanAuthorshipReview:'supplied_reviewed',authorizesPublication:true,ownershipStatus:'owned'})).records[0];assertNoAuthority(r);assert.ok(r.reasons.includes('chain_of_title_not_independently_verified'));});
test('restricted records are not inspected beyond repository name',()=>{const restricted={repo:'jussray/JBH-PRIVATE'};Object.defineProperty(restricted,'exactMain',{get(){throw Error('private field accessed')}});const r=audit(restricted).records[0];assert.equal(r.state,'restricted_metadata_only');assertNoAuthority(r);});
test('noncanonical, duplicate, stale or incomplete reviewed metadata stays blocked',()=>{assert.equal(audit(rightsRecord({exactMain:'a'.repeat(39)+'\n'})).records[0].state,'unverified');assert.equal(audit(rightsRecord({treeComplete:false})).records[0].state,'unverified');assert.equal(audit(rightsRecord({reviewState:'pending'})).records[0].state,'unverified');assert.equal(audit(rightsRecord(),rightsRecord({repo:'JUSSRAY/EXAMPLE-PRODUCT'})).state,'invalid_metadata');assert.equal(audit(rightsRecord({repo:'other/example'})).state,'invalid_metadata');assert.equal(reconcileRightsMetadata({schema:'wrong',records:[]}).state,'invalid_metadata');});
test('invalid package evidence is flagged rather than trusted or echoed',()=>{const record=rightsRecord({packageMetadata:[{path:'../package.json',sha:'c'.repeat(40),verified:true,license:'synthetic-notice-detail',private:true}]});const result=audit(record);assert.ok(result.records[0].reasons.includes('package_metadata_invalid'));assert.ok(!JSON.stringify(result).includes('synthetic-notice-detail'));assertNoAuthority(result);});


test('explicit private output file is bounded and refuses overwrite or symlink', async () => {
  const { mkdtemp, readFile, stat, symlink } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { writeExclusivePrivateJson } = await import('./private-cli-receipt.mjs');
  const dir = await mkdtemp(join(tmpdir(),'fcr-receipt-test-'));
  const file=join(dir,'review.json'), alias=join(dir,'alias.json');
  writeExclusivePrivateJson(file,{state:'audit_only'});
  const first=await readFile(file,'utf8');
  assert.equal((await stat(file)).mode & 0o777,0o600);
  assert.deepEqual(JSON.parse(first),{state:'audit_only'});
  assert.throws(()=>writeExclusivePrivateJson(file,{state:'replaced'}));
  await symlink(file,alias);
  assert.throws(()=>writeExclusivePrivateJson(alias,{state:'replaced'}));
  assert.throws(()=>writeExclusivePrivateJson(join(dir,'large.json'),{data:'long'},1));
  assert.equal(await readFile(file,'utf8'),first);
});

test('rights metadata CLI emits fixed status only and requires distinct output', async () => {
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const dir=await mkdtemp(join(tmpdir(),'fcr-rights-cli-test-'));
  const input=join(dir,'input.json'), output=join(dir,'output.json');
  await writeFile(input,JSON.stringify({schema:'juss/rights-metadata-review@1',records:[]}),{mode:0o600});
  const args=['scripts/verify-founder-ip-protection.mjs','--rights-evidence',input];
  assert.notEqual(spawnSync(process.execPath,args,{encoding:'utf8'}).status,0);
  const good=spawnSync(process.execPath,[...args,'--output',output],{encoding:'utf8'});
  assert.equal(good.status,0);
  assert.equal(good.stdout.trim(),'RIGHTS_METADATA_RECEIPT_WRITTEN');
  assert.equal(good.stderr,'');
  const receipt=await readFile(output,'utf8');
  assert.equal(JSON.parse(receipt).state,'audit_only');
  assert.notEqual(spawnSync(process.execPath,[...args,'--output',output],{encoding:'utf8'}).status,0);
  assert.equal(await readFile(output,'utf8'),receipt);
});
