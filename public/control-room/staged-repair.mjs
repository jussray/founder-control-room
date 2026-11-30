// Browser-local, exact-text repair staging. The existing server independently
// re-reads the mission branch and validates every hash before a permitted write.
export function exactRepair(input) {
  const { repository, branch, sourceSha, path, content, find, replacement } = input;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
      !/^[a-f0-9]{40}$/i.test(sourceSha) || /^0{40}$/.test(sourceSha)) throw new Error('Exact repository and commit required.');
  if (typeof branch !== 'string' || !/^[A-Za-z0-9_.\/-]{1,160}$/.test(branch) ||
      ['main','master'].includes(branch) || branch.startsWith('refs/heads/main') ||
      branch.includes('..') || branch.includes('//') || branch.startsWith('/') || branch.endsWith('/')) throw new Error('Isolated mission branch required.');
  if (typeof path !== 'string' || !/^[A-Za-z0-9_.\/-]+$/.test(path)) throw new Error('Unsafe source path.');
  const parts = path.split('/');
  if (parts.length < 2 || !['src','docs','test','tests','labs'].includes(parts[0]) ||
      parts.some(p => !p || p === '.' || p === '..' || /^(?:\.git|\.env(?:\..*)?|node_modules|secrets?|credentials?|\.npmrc)$/i.test(p)) ||
      /\.(?:pem|p12|pfx|key|enc|db|sqlite)$/i.test(path)) throw new Error('Unsafe source path.');
  if ([content,find,replacement].some(s => typeof s !== 'string' || s.length > 16384) ||
      !find.trim() || !replacement.trim() || find === replacement || content.indexOf(find) < 0 ||
      content.indexOf(find) !== content.lastIndexOf(find)) throw new Error('Repair must change exactly one existing nonempty source fragment.');
  const edited = content.replace(find, () => replacement);
  if (edited.length > 16384) throw new Error('Edited source exceeds budget.');
  return {repository,branch,sourceSha:sourceSha.toLowerCase(),path,content,edited};
}

export async function stageExactRepair(input) {
  const candidate = exactRepair(input);
  if (!globalThis.crypto?.subtle) throw new Error('Secure hashing is unavailable.');
  const encoder = new TextEncoder();
  const before = encoder.encode(candidate.content);
  const after = encoder.encode(candidate.edited);
  if (before.byteLength > 16384 || after.byteLength > 16384) throw new Error('UTF-8 source exceeds budget.');
  const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('');
  const [beforeSha256,afterSha256] = await Promise.all([hash(before),hash(after)]);
  if (beforeSha256 === afterSha256) throw new Error('No change.');
  return {
    changes:[{path:candidate.path,content:candidate.edited}],
    stagedWorkspaceReceipt:{
      version:'founder-os-virtual-workspace-edit-v1',status:'staged',mode:'in-memory-only',
      sourceClassification:'repository-source',repository:candidate.repository,branch:candidate.branch,
      sourceSha:candidate.sourceSha,changes:[{path:candidate.path,beforeSha256,afterSha256}],
      providerCalls:false,filesystemWrites:false,sourceBranchWrites:false,externalExecutionAllowed:false,
    },
  };
}

// Independently read back immutable committed bytes using the registered provider.
export async function verifyRepairCommit(request, selection, candidate, response) {
  const receipt=response?.result && typeof response.result==='object'?response.result:response;
  if ((response?.ok!==true && response?.idempotent!==true) || !/^[a-f0-9]{40}$/i.test(receipt?.commitSha??'') || /^0{40}$/.test(receipt.commitSha) || receipt.branch!==selection.branch || receipt.commitSha.toLowerCase()===selection.sourceSha.toLowerCase()) throw new Error('Missing or mismatched mission commit receipt.');
  const commitSha=receipt.commitSha.toLowerCase();
  const change=candidate.changes[0];
  const data=await request('/projects/'+encodeURIComponent(selection.slug)+'/file?path='+encodeURIComponent(change.path)+'&ref='+commitSha);
  if(data?.ref!==commitSha || data.path!==change.path || data.content!==change.content) throw new Error('Committed source readback mismatch.');
  return {commitSha,branch:receipt.branch,path:change.path,sourceReadback:'verified_exact_commit',missionPin:response.warning||receipt.warning?'warning':'not_independently_verified',tests:'not_verified',deployment:'not_verified'};
}
