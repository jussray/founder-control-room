const endpoints = [["operations","/dashboard/operations","fcr/operations@1"],["progress","/dashboard/portfolio-progress","fcr/portfolio-progress@2"],["history","/dashboard/juss-daily/history","fcr/juss-daily-history@1"]];
export async function readDailySources(fetchImpl,makeSignal=()=>AbortSignal.timeout(15000)){
 const entries=await Promise.all(endpoints.map(async ([id,path,schema])=>{
  try{
   const response=await fetchImpl(path,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",signal:makeSignal()});
   if(response.status===401||response.status===403)return [id,{state:"denied",data:null}];
   if(!response.ok)return [id,{state:"unavailable",data:null}];
   const payload=await response.json();
   if(!payload||payload.schema!==schema||payload.state==="unavailable")return [id,{state:"unavailable",data:null}];
   return [id,{state:"observed",data:payload}];
  }catch{return [id,{state:"unavailable",data:null}]}
 }));
 if(entries.some(([,v])=>v.state==="denied"))return {authorized:false,sources:Object.fromEntries(entries.map(([id])=>[id,{state:"denied",data:null}]))};
 return {authorized:true,sources:Object.fromEntries(entries)};
}

function add(parent,tag,value){const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;}
function render(root,state){
 root.replaceChildren();
 if(!state.authorized){add(root,"p","Founder access expired or denied. Evidence cleared. Sign in again.");return;}
 for(const [id,source] of Object.entries(state.sources)){
  const section=document.createElement("section");section.className="panel";root.append(section);
  add(section,"h2",({operations:"Live provider operations",progress:"Current recorded portfolio progress",history:"Durable historical repository receipts"})[id]);
  add(section,"p",source.state==="observed"?"Source returned data; inspect individual scope and status below.":"Source unavailable — no current evidence claimed.");
  if(!source.data)continue;
  if(id==="operations"){
   const sections=source.data.sections;
   if(!sections||typeof sections!=="object"){add(section,"p","Invalid provider response.");continue;}
   for(const [provider,value] of Object.entries(sections)){
    if(!value||typeof value!=="object")continue;
    const card=document.createElement("details");section.append(card);
    add(card,"summary",provider+" · "+String(value.status||"unknown")+" · "+String(value.observedAt||"no observation time"));
    if(value.data!==null&&value.data!==undefined)add(card,"pre",JSON.stringify(value.data,null,2));
   }
   add(section,"p","Coverage gaps: "+JSON.stringify(source.data.coverageGaps||[]));
  }else add(section,"pre",JSON.stringify(source.data,null,2));
 }
}
if(typeof document!=="undefined"){
 const root=document.getElementById("daily-evidence"),status=document.getElementById("daily-status"),refresh=document.getElementById("daily-refresh");
 let busy=false,denied=false;
 async function run(){
  if(busy||denied||document.hidden)return;
  busy=true;refresh.disabled=true;status.textContent="Refreshing authorized sources…";
  try{
   const result=await readDailySources(fetch);
   render(root,result);denied=!result.authorized;
   status.textContent=denied?"Access denied":"Read completed "+new Date().toLocaleString()+"; individual observations retain their own timestamps.";
  }catch{root.replaceChildren();status.textContent="Evidence unavailable."}
  finally{busy=false;refresh.disabled=denied;}
 }
 refresh.addEventListener("click",run);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)void run()});
 void run();setInterval(()=>{void run()},60000);
}
