const validSha=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value)&&!/^0+$/.test(value);

// A 5xx write response is not evidence that the mutation failed or succeeded.
// Re-observe only; never repeat the update-branch request from this function.
export async function observeAmbiguousUpdate({before,providerStatus,observe,assertGeneration,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
  if(!validSha(before)||![502,503,504].includes(providerStatus))throw Error('AMBIGUOUS_UPDATE_CONTEXT_INVALID');
  const unverified=()=>Error('GITHUB_API_'+providerStatus+': ambiguous branch update not verified');
  for(let attempt=0;attempt<15;attempt++){
    await wait(2000);
    await assertGeneration();
    let observed;
    try{observed=await observe();}catch(error){
      if(/^ROLLOVER_GENERATION_(MOVED|UNVERIFIED)$/.test(error?.message??''))throw error;
      throw unverified();
    }
    await assertGeneration();
    if(validSha(observed?.headSha)&&observed.headSha!==before&&['ahead','identical'].includes(observed.status))return observed;
  }
  throw unverified();
}
