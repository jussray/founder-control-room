import {classify} from './scheduled-failure-classification.mjs';
export async function processFailure(run,currentHead,store){
 const receipt=classify(run,currentHead);
 if(!['review-required','historical'].includes(receipt.disposition)) return receipt;
 if(!Number.isSafeInteger(run.id)||run.id<1||!Number.isSafeInteger(run.run_attempt)||run.run_attempt<1) throw Error('INVALID_EVENT_IDENTITY');
 const stored=await store.insertOnce({repository:run.head_repository.full_name,runId:run.id,runAttempt:run.run_attempt,headSha:run.head_sha,disposition:receipt.disposition});
 if(typeof stored!=='boolean') throw Error('INVALID_STORAGE_RESULT');
 return {...receipt,storage:stored?'recorded':'duplicate',mutationAuthorized:false};
}
