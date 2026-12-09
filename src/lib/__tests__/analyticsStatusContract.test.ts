import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
const require = createRequire(import.meta.url);
const {evaluateAnalyticsStatus,parseAnalyticsStatus}=require('../../../tools/founder-content-contracts/analytics-status-contract.cjs');
const valid=()=>({contract:'analytics-control-room-status/v1',status:'BLOCKED',issues:['INCOMPLETE_WINDOW'],receipt_sha256:'a'.repeat(64),promotion_authorized:false,runtime_verified:false,ci_verified:false});
describe('analytics status ingress (synthetic observation only)',()=>{
  it('accepts a bounded serialized status without authority',()=>{
    const r=parseAnalyticsStatus(JSON.stringify(valid()));
    expect(r.state).toBe('BLOCKED');
    expect(r.promotion_authorized).toBe(false);
    expect(r.runtime_verified).toBe(false);
    expect(r.ci_verified).toBe(false);
    expect(Object.isFrozen(r.issues)).toBe(true);
  });
  it('rejects private fields, duplicate or unknown issues, authority, and contradictory states',()=>{
    for(const patch of [{private_metrics:42},{promotion_authorized:true},{runtime_verified:true},{ci_verified:true},{issues:[]},{issues:['UNKNOWN']},{issues:['INCOMPLETE_WINDOW','INCOMPLETE_WINDOW']},{receipt_sha256:'bad'},{status:'VERIFIED'}]){
      expect(()=>parseAnalyticsStatus(JSON.stringify({...valid(),...patch}))).toThrow(/ANALYTICS_STATUS_REJECTED/);
    }
  });
  it('rejects oversized and malformed envelopes',()=>{
    for(const input of ['{',' '.repeat(4097),null,[]])expect(()=>parseAnalyticsStatus(input)).toThrow(/ANALYTICS_STATUS_REJECTED/);
  });
  it('rejects sparse direct-input arrays',()=>{
    expect(()=>evaluateAnalyticsStatus({...valid(),issues:Array(1)})).toThrow(/ANALYTICS_STATUS_REJECTED/);
  });
  it('does not treat review-required as approval and freezes the output',()=>{
    const v={...valid(),status:'REVIEW_REQUIRED',issues:[] as string[]};
    const r=evaluateAnalyticsStatus(v);
    v.issues.push('MISSING_DAYS');
    expect(r.issues).toEqual([]);
    expect(r.state).toBe('REVIEW_REQUIRED');
    expect(r.promotion_authorized).toBe(false);
    expect(Object.isFrozen(r)).toBe(true);
  });
});
