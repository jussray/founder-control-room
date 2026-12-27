// Founder-only read of the mounted advisory gate; no evidence intake or submission.
const gates = Object.freeze({
  agreement:'Agreement', tenantIsolation:'Tenant isolation', billing:'Billing',
  support:'Support', recovery:'Recovery', current_customer_evidence:'Trusted customer evidence provider',
  operating_15_day_window:'15-day operating window', external_customer_authorization:'External customer authorization',
  accountable_delivery_owner:'Accountable delivery owner', production_operation_each_day:'Production proof for every day',
  task_quality_evaluation:'Task-specific AI quality evaluation', customer_accepted_outcome:'Customer-accepted measured outcome',
});
const canonicalTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const safe = data => data?.state === 'hold' && data?.evidenceState === 'unverified' &&
  data?.adapterState === 'not_mounted' && data?.customerEvidenceCount === null &&
  canonicalTime(data.evaluatedAt) && data?.draftOnly === true && data?.canAuthorize === false && data?.canSubmit === false &&
  Array.isArray(data.missing) && data.missing.length === Object.keys(gates).length &&
  Object.keys(gates).every(key => data.missing.includes(key));

export function mountPartnerReadiness(root, fetcher = globalThis.fetch) {
  const doc = root.ownerDocument;
  const panel = doc.createElement('section'); panel.className='truth-panel';
  panel.dataset.partnerReadiness = ''; panel.setAttribute('aria-label','Partner customer delivery readiness');
  const heading = doc.createElement('h3'); heading.textContent='Partner customer delivery readiness';
  const note = doc.createElement('p'); note.textContent='Draft assessment only. Discovery, code use, forks and internal pilots are not verified external customer deployments.';
  const refresh = doc.createElement('button'); refresh.type='button'; refresh.className='truth-small-button'; refresh.textContent='Check readiness';
  const status = doc.createElement('p'); status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
  status.textContent='Not checked in this view.';
  const list = doc.createElement('ul');
  panel.append(heading,note,refresh,status,list); root.append(panel);
  refresh.addEventListener('click',async()=>{
    refresh.disabled=true; list.replaceChildren(); status.textContent='Checking founder-authorized readiness…';
    try {
      const res = await fetcher('/dashboard/truth/partner-readiness',{
        method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},
      });
      if (!panel.isConnected) return;
      if (!res.ok || res.redirected || !res.headers.get('content-type')?.includes('application/json')) throw Error('read_not_verified');
      const data = await res.json();
      if (!panel.isConnected) return;
      if (!safe(data)) throw Error('invalid_readiness');
      status.textContent='Hold · Customer evidence provider is not connected. Verified customer count unknown. No submission authorized. Gate evaluated: '+data.evaluatedAt;
      for (const key of Object.keys(gates)) {
        const item=doc.createElement('li'); item.textContent=gates[key]+' — unverified'; list.append(item);
      }
    } catch {
      if(panel.isConnected) { list.replaceChildren(); status.textContent='Readiness unavailable. No customer evidence verified.'; }
    } finally { if(panel.isConnected) refresh.disabled=false; }
  });
}
