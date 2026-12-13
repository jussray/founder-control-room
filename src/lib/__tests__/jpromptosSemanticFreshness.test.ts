import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { reviewJPromptOSSemanticFreshness } from '../jpromptosSemanticFreshness.js';
const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
const thesis='Explore reusable AI instructions through a free preview';
const history=[{thesis:'Try repeatable AI workflows at no cost',publicPostUrl:'https://example.org/post/1'}];
const evidence={model:'synthetic-embedding-test',candidate:{thesisSha256:hash(thesis),vector:[1,0]},prior:[{thesisSha256:hash(history[0].thesis),publicPostUrl:history[0].publicPostUrl,vector:[0.99,0.01]}]};
describe('JPromptOS advisory semantic freshness',()=>{
  it('holds a high cosine similarity even when wording differs',()=>{
    const x=reviewJPromptOSSemanticFreshness(thesis,history,evidence);
    expect(x.status).toBe('ADVISORY_MATCH');
    expect(x.evidenceClass).toBe('CALLER_SUPPLIED_UNVERIFIED');
    expect(x.authorizing).toBe(false);
  });
  it('never treats missing evidence or a low score as verified novelty',()=>{
    expect(reviewJPromptOSSemanticFreshness(thesis,history).status).toBe('UNVERIFIED');
    const x=reviewJPromptOSSemanticFreshness(thesis,history,{...evidence,prior:[{...evidence.prior[0],vector:[0,1]}]});
    expect(x.status).toBe('ADVISORY_NO_MATCH');
    expect(x.authorizing).toBe(false);
  });
  it('rejects stale bindings, zero vectors and mismatched history',()=>{
    expect(()=>reviewJPromptOSSemanticFreshness(thesis,history,{...evidence,candidate:{...evidence.candidate,thesisSha256:'a'.repeat(64)}})).toThrow(/binding/);
    expect(()=>reviewJPromptOSSemanticFreshness(thesis,history,{...evidence,candidate:{...evidence.candidate,vector:[0,0]}})).toThrow(/vector/);
    expect(()=>reviewJPromptOSSemanticFreshness(thesis,history,{...evidence,prior:[]})).toThrow(/history/);
  });
});

describe('rejects incomplete semantic arrays from in-process callers', () => {
  it('rejects missing prior entries even when array length matches', () => {
    expect(() => reviewJPromptOSSemanticFreshness(thesis, history, { ...evidence, prior: new Array(1) })).toThrow(/coverage/);
  });
  it('rejects sparse candidate vectors', () => {
    const sparse = new Array<number>(2);
    sparse[0] = 1;
    expect(() => reviewJPromptOSSemanticFreshness(thesis, history, { ...evidence, candidate: { ...evidence.candidate, vector: sparse } })).toThrow(/vector/);
  });
  it('rejects sparse historical vectors', () => {
    const sparse = new Array<number>(2);
    sparse[0] = 1;
    expect(() => reviewJPromptOSSemanticFreshness(thesis, history, { ...evidence, prior: [{ ...evidence.prior[0], vector: sparse }] })).toThrow(/vector/);
  });
  it('rejects sparse historical records', () => {
    expect(() => reviewJPromptOSSemanticFreshness(thesis, new Array(1), evidence)).toThrow(/history/);
  });
});
