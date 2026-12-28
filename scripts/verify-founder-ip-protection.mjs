import { writeExclusivePrivateJson } from './private-cli-receipt.mjs';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const registryUrl = new URL('../config/founder-ip-protection-registry.json', import.meta.url);
const REQUIRED_CONTROL_IDS = ['IP-001', 'IP-002', 'IP-003', 'IP-004', 'IP-005', 'IP-006'];
const REQUIRED_SYSTEMS = ['fcr', 'chief', 'promptos', 'solcontinuity'];
const VALID_CONTROL_STATES = new Set(['active', 'partial', 'unknown', 'blocked']);
const VALID_DATA_CLASSES = new Set(['public', 'internal', 'confidential', 'restricted']);
const UNKNOWN = new Set(['unknown', 'not_reviewed', 'unverified', '']);

export function validateFounderIpRegistry(registry) {
  const errors = [];
  const add = (message) => errors.push(message);
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return ['registry must be an object'];
  }
  if (registry.schema_version !== 'juss/founder-ip-protection-registry@1') add('unsupported schema_version');
  if (registry.authority !== 'FCR governance registry; does not grant access or execution authority') add('registry authority statement is missing or changed');
  if (!registry.permission_defaults || registry.permission_defaults.default_decision !== 'deny') add('permission default must remain deny');
  if (registry.permission_defaults?.permission_is_not_ownership !== true) add('permission_is_not_ownership must remain true');
  if (registry.permission_defaults?.unknown_provider_posture !== 'deny_confidential_and_restricted_data_flows') add('unknown provider posture must fail closed');

  const systems = Array.isArray(registry.systems) ? registry.systems : [];
  const systemIds = systems.map((system) => system?.id);
  for (const id of REQUIRED_SYSTEMS) if (!systemIds.includes(id)) add(`missing required system: ${id}`);
  if (new Set(systemIds).size !== systemIds.length) add('duplicate system id');
  const sol = systems.find((system) => system?.id === 'solcontinuity');
  if (sol && (sol.license_posture !== 'apache-2.0' || sol.ownership_status !== 'contributor_chain_of_title_unknown')) {
    add('SolContinuity Apache-2.0 and unresolved contributor provenance must be preserved until independently reviewed');
  }

  const controls = Array.isArray(registry.controls) ? registry.controls : [];
  const controlIds = controls.map((control) => control?.id);
  for (const id of REQUIRED_CONTROL_IDS) if (!controlIds.includes(id)) add(`missing required control: ${id}`);
  if (new Set(controlIds).size !== controlIds.length) add('duplicate control id');
  for (const control of controls) {
    if (!VALID_CONTROL_STATES.has(control?.status)) add(`invalid status for ${control?.id ?? 'unknown control'}`);
    if (control?.status === 'active' && (!Array.isArray(control.evidence) || control.evidence.length === 0)) {
      add(`active control ${control.id} requires evidence references`);
    }
  }

  const inventory = registry.integration_inventory;
  if (!inventory || !Array.isArray(inventory.known_integration_records)) {
    add('integration_inventory.known_integration_records must be an array');
  } else {
    if (inventory.known_integration_records.length === 0 && inventory.status !== 'incomplete') {
      add('empty integration inventory must be marked incomplete');
    }
    const seen = new Set();
    for (const item of inventory.known_integration_records) {
      if (!item || typeof item !== 'object') { add('integration record must be an object'); continue; }
      if (!item.id || seen.has(item.id)) add('integration record id is missing or duplicated');
      seen.add(item.id);
      if (!item.provider || !item.product_or_plan) add(`integration ${item.id ?? 'unknown'} requires provider and product_or_plan`);
      if (!Array.isArray(item.data_classes) || item.data_classes.length === 0 || item.data_classes.some((v) => !VALID_DATA_CLASSES.has(v))) {
        add(`integration ${item.id ?? 'unknown'} requires valid data_classes`);
      }
      for (const field of ['terms_url', 'terms_reviewed_at', 'training_status', 'retention_status', 'access_scope', 'revocation_path', 'evidence']) {
        if (item[field] === undefined || item[field] === null || item[field] === '') add(`integration ${item.id ?? 'unknown'} missing ${field}`);
      }
      const sensitive = item.data_classes?.some((v) => v === 'confidential' || v === 'restricted');
      const providerUnknown = UNKNOWN.has(String(item.training_status).toLowerCase()) || UNKNOWN.has(String(item.retention_status).toLowerCase()) || UNKNOWN.has(String(item.terms_reviewed_at).toLowerCase());
      if (sensitive && providerUnknown && item.approval_status === 'approved') {
        add(`integration ${item.id} cannot be approved for confidential/restricted data with unknown provider posture`);
      }
      if (item.status === 'active' && providerUnknown) {
        add(`integration ${item.id} cannot be active while terms/training/retention posture is unknown`);
      }
      if (item.cross_product_access === true && !item.contract_ref) {
        add(`integration ${item.id} cross-product access requires contract_ref`);
      }
      if (item.grants_ownership === true) {
        add(`integration ${item.id} cannot grant IP ownership through technical access metadata`);
      }
    }
  }
  return errors;
}

// Explicit local metadata audit. Supplied review state is not authenticated founder approval,
// title proof, a legal determination, or permission to alter existing license grants.
const RIGHTS_SCHEMA='juss/rights-metadata-review@1';
const ROOT_CLASSES=new Set(['proprietary_notice','proprietary_demo','MIT','Apache-2.0 notice','commercial_draft_unfilled','no_root_license_observed','other_review_required','unverified']);
const OPEN_LICENSES=new Set(['MIT','APACHE-2.0','BSD-2-CLAUSE','BSD-3-CLAUSE','ISC','MPL-2.0','GPL-2.0-ONLY','GPL-3.0-ONLY','GPL-2.0-OR-LATER','GPL-3.0-OR-LATER','AGPL-3.0-ONLY','AGPL-3.0-OR-LATER','LGPL-2.1-ONLY','LGPL-3.0-ONLY']);
const canonical=(s)=>typeof s==='string'&&s===s.trim();
const sha=(s)=>typeof s==='string'&&s.length===40&&!/[^a-f0-9]/.test(s);
const repository=(s)=>canonical(s)&&/^jussray\/[A-Za-z0-9][A-Za-z0-9_.-]{0,169}$/i.test(s);
const packagePath=(s)=>canonical(s)&&s.length<=256&&s.split('/').every(segment=>segment!=='.'&&segment!=='..'&&/^[A-Za-z0-9_.-]+$/.test(segment))&&s.split('/').at(-1)==='package.json';
const rightsBoundary=()=>({auditOnly:true,inventoryState:'supplied_subset_not_portfolio_coverage',ownershipStatus:'unverified',registrationStatus:'unverified',preserveExistingLicenses:true,authorizesRelicensing:false,authorizesCopyrightClaim:false,authorizesPublication:false,authorizesProviderAccess:false});
function evaluateRightsRecord(record){
  const reasons=new Set();
  // Never inspect restricted repository data fields. Root metadata-only rows are not evidence.
  if(!record||!repository(record.repo))return {...rightsBoundary(),state:'invalid_metadata',reasons:['invalid_repository']};
  if(record.repo.toLowerCase()==='jussray/jbh-private')return {...rightsBoundary(),repo:record.repo,state:'restricted_metadata_only',reasons:['restricted_scope']};
  const scope={repo:record.repo,exactMain:sha(record.exactMain)?record.exactMain:null};
  if(!scope.exactMain||record.treeComplete!==true||record.reviewState!=='supplied_owner_reviewed')return {...rightsBoundary(),...scope,state:'unverified',reasons:['exact_reviewed_snapshot_required']};
  const root=record.rightsClass;
  if(!ROOT_CLASSES.has(root)||((root==='no_root_license_observed')?record.rootLicenseBlob!==null:(root!=='unverified'&&!sha(record.rootLicenseBlob))))return {...rightsBoundary(),...scope,state:'invalid_metadata',reasons:['root_license_evidence_invalid']};
  if(root==='no_root_license_observed'||root==='unverified')reasons.add('root_notice_unknown_not_no_copyright');
  if(root==='commercial_draft_unfilled')reasons.add('unfilled_commercial_template');
  if(root==='other_review_required')reasons.add('root_license_review_required');
  const proprietary=root==='proprietary_notice'||root==='proprietary_demo';
  const openRoot=root==='MIT'?'MIT':root==='Apache-2.0 notice'?'APACHE-2.0':null;
  if(openRoot)reasons.add('preserve_observed_open_source_grant');
  if(!Array.isArray(record.packageMetadata)||record.packageMetadata.length>1000)return {...rightsBoundary(),...scope,state:'invalid_metadata',reasons:['package_metadata_invalid']};
  const seen=new Set();
  for(const item of record.packageMetadata){
    if(!item||!packagePath(item.path)||!sha(item.sha)||seen.has(item.path)||typeof item.verified!=='boolean'||!(item.license===null||(canonical(item.license)&&item.license.length<=160))||!(item.private===null||typeof item.private==='boolean')){
      reasons.add('package_metadata_invalid');continue;
    }
    seen.add(item.path);
    if(!item.verified){reasons.add('package_metadata_unverified');continue;}
    if(item.license===null||item.license===''){reasons.add('package_license_unspecified');continue;}
    const license=item.license.toUpperCase();
    const isOpen=OPEN_LICENSES.has(license);
    if(item.path!=='package.json'){if(isOpen&&proprietary)reasons.add('nested_open_component_scope_review');continue;}
    if(proprietary&&isOpen)reasons.add('proprietary_root_open_package_conflict');
    if(openRoot&&(license==='UNLICENSED'||(isOpen&&openRoot!==license)))reasons.add('open_root_package_metadata_conflict');
    if(root==='no_root_license_observed'&&isOpen)reasons.add('open_package_metadata_without_root_notice');
    if(root==='no_root_license_observed'&&license==='SEE LICENSE IN LICENSE')reasons.add('referenced_root_license_missing');
    if(!isOpen&&!['UNLICENSED','SEE LICENSE IN LICENSE'].includes(license))reasons.add('package_license_requires_review');
  }
  if(record.thirdPartyScopeReview!=='supplied_reviewed')reasons.add('third_party_attribution_unresolved');
  if(record.humanAuthorshipReview!=='supplied_reviewed')reasons.add('human_authorship_unresolved');
  // Even a supplied reviewed record never establishes chain of title or AI-output copyrightability.
  reasons.add('chain_of_title_not_independently_verified');
  return {...rightsBoundary(),...scope,state:'review_required',reasons:[...reasons]};
}
/** Explicit, bounded offline review of owner-supplied rights metadata. No provider or repo calls. */
export function reconcileRightsMetadata(input){
  if(!input||input.schema!==RIGHTS_SCHEMA||!Array.isArray(input.records)||input.records.length>1000)return {...rightsBoundary(),state:'invalid_metadata',records:[],reason:'invalid_review_envelope'};
  const seen=new Set();const records=[];
  for(const r of input.records){
    let result=evaluateRightsRecord(r);
    if(result.repo){
      const k=result.repo.toLowerCase();
      if(seen.has(k)){result={...rightsBoundary(),repo:result.repo,state:'invalid_metadata',reasons:['duplicate_repository']};}
      seen.add(k);
    }
    records.push(result);
  }
  return {...rightsBoundary(),state:records.some(r=>r.state==='invalid_metadata')?'invalid_metadata':'audit_only',records};
}

export function runFounderIpRegistryCheck() {
  const registry = JSON.parse(readFileSync(registryUrl, 'utf8'));
  const errors = validateFounderIpRegistry(registry);
  if (errors.length) {
    process.stderr.write(`FOUNDER_IP_REGISTRY_INVALID\n${errors.map((error) => `- ${error}`).join('\n')}\n`);
    process.exitCode = 1;
    return false;
  }
  process.stdout.write('FOUNDER_IP_REGISTRY_VALID: six controls present; unknown provider posture fails closed; no ownership is granted by access.\n');
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if(process.argv.length===2)runFounderIpRegistryCheck();
  else if(process.argv.length===6&&process.argv[2]==='--rights-evidence'&&process.argv[4]==='--output'){
    try {
      // Deliberate local invocation only; do not discover files, print source text, or change the registry.
      const inputPath=process.argv[3];
      if(!statSync(inputPath).isFile()||statSync(inputPath).size>1_048_576)throw Error('invalid_metadata_file');
      const result=reconcileRightsMetadata(JSON.parse(readFileSync(inputPath,'utf8')));
      writeExclusivePrivateJson(process.argv[5],result);
      console.log('RIGHTS_METADATA_RECEIPT_WRITTEN');
      if(result.state==='invalid_metadata')process.exitCode=1;
    } catch {console.error('RIGHTS_METADATA_UNAVAILABLE');process.exitCode=1;}
  }else{console.error('INVALID_FOUNDER_IP_CHECK_ARGUMENTS');process.exitCode=1;}
}
