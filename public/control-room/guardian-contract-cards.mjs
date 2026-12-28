// Read-only display for the existing founder-authenticated security posture response.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const repos=Object.freeze({zeus:'jussray/Zeus-',poseidon:'jussray/Poseidon',hades:'jussray/Hades',persephone:'jussray/Persephone',hermes:'jussray/Hermes-',athena:'jussray/Athena'});
const sha=/^[0-9a-f]{40}$/;
const allowedPath=/^src\/[A-Za-z0-9_-]+\.(mjs|py)$/;
const isoTimestamp=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString()===value;
export function guardianDirectoryMarkup(directory){
 if(directory?.contract!=='juss/guardian-source-directory@v1'||directory.sourceEvidenceOnly!==true||directory.executionAuthorized!==false||!isoTimestamp(directory.sourceObservedAt)||!Array.isArray(directory.entries))return '';
 const ids=new Set();const rows=[];
 for(const entry of directory.entries){
  if(!entry||typeof entry.id!=='string'||!Object.hasOwn(repos,entry.id)||ids.has(entry.id)||entry.repository!==repos[entry.id]||typeof entry.sourceCommit!=='string'||!sha.test(entry.sourceCommit)||entry.evidenceState!=='source_contract_only'||entry.runtimeEvidence!=='unknown'||entry.executionAuthorized!==false||entry.providerWritesAllowed!==false||!Array.isArray(entry.sourceFiles)||!entry.sourceFiles.length||entry.sourceFiles.some(file=>!file||typeof file.path!=='string'||!allowedPath.test(file.path)||typeof file.blobSha!=='string'||!sha.test(file.blobSha)))return '';
  ids.add(entry.id);
  const links=entry.sourceFiles.map(file=>'<li><a href="https://github.com/'+entry.repository+'/blob/'+entry.sourceCommit+'/'+file.path+'" rel="noopener noreferrer">'+esc(file.path)+'</a></li>').join('');
  rows.push('<article class="project-card"><p class="eyebrow">SOURCE CONTRACT · RUNTIME UNKNOWN</p><h3>'+esc(entry.name)+'</h3><p>'+esc(entry.capability)+'</p><p><strong>Native interface:</strong> '+esc(entry.exports)+'</p><p>'+esc(entry.requirements)+'</p><p><strong>Exact source:</strong> '+esc(entry.sourceCommit.slice(0,12))+'</p><ul>'+links+'</ul></article>');
 }
 if(ids.size!==Object.keys(repos).length)return '';
 // Status describes source observation only. The existing authenticated Switchboard remains the single control surface.
 const status='<div aria-label="Guardian evidence status"><p><strong>Scope:</strong> Six guardian source contracts</p><p><strong>Source observed:</strong> <time datetime="'+esc(directory.sourceObservedAt)+'">'+esc(directory.sourceObservedAt)+'</time></p><p><strong>Runtime:</strong> Unknown · No execution authority</p><a href="/control-room/switchboard.html">Open Founder Switchboard</a></div>';
 return '<section class="section" aria-label="Guardian source contracts"><div class="section-head"><div><p class="eyebrow">GUARDIANS · READ ONLY</p><h2>Security OS contract directory</h2></div><p>Independent modules retain their own authority. Source snapshots are not live account, provider, CI or release proof. No execution controls are exposed here.</p></div>'+status+'<div class="project-grid">'+rows.join('')+'</div></section>';
}
