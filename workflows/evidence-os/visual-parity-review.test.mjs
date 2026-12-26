import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewVisualParity } from './visual-parity-review.mjs';
const sha='a'.repeat(40);
const base={repository:'owner/example', hostname:'example.org', expectedSha:sha,
  source:{sha}, route:{hostname:'example.org',sha},
  reference:{id:'approved-reference',approvalId:'approval-1'},
  comparison:{hostname:'example.org',sha,referenceId:'approved-reference',captureId:'capture-1',reviewId:'review-1',result:'match'}};
test('complete linked inputs are ready for human review, never certified',()=>{
  const result=reviewVisualParity(base); assert.equal(result.status,'REVIEW_REQUIRED'); assert.equal(result.releaseVerified,false);
});
test('route mismatch is a repair recommendation',()=>{
  assert.equal(reviewVisualParity({...base,route:{...base.route,sha:'b'.repeat(40)}}).status,'REPAIR_REQUIRED');
});
test('no capture or approval is missing evidence',()=>{
  assert.equal(reviewVisualParity({...base,comparison:undefined}).status,'EVIDENCE_REQUIRED');
  assert.equal(reviewVisualParity({...base,reference:{id:'approved-reference'}}).status,'EVIDENCE_REQUIRED');
});
test('wrong reference cannot prove visual parity',()=>{
  assert.equal(reviewVisualParity({...base,comparison:{...base.comparison,referenceId:'other'}}).status,'EVIDENCE_REQUIRED');
});
test('reviewed mismatch is a repair recommendation',()=>{
  assert.equal(reviewVisualParity({...base,comparison:{...base.comparison,result:'mismatch'}}).status,'REPAIR_REQUIRED');
});
test('HTTP 200 alone and null are insufficient',()=>{
  for(const x of [null,{...base,route:{hostname:'example.org',httpStatus:200}},{...base,expectedSha:'abc'}]) assert.equal(reviewVisualParity(x).status,'EVIDENCE_REQUIRED');
});
test('stale capture or wrong hostname cannot be accepted',()=>{
  for(const x of [{...base.comparison,sha:'b'.repeat(40)},{...base.comparison,hostname:'other.org'}]) assert.equal(reviewVisualParity({...base,comparison:x}).status,'EVIDENCE_REQUIRED');
});
