(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 let ready=false,busy=false,started=false,history=[],subject=null,expectedSubject=null,accountChanged=false;
 const endpoint='/auth/member/assistant';
 const SUBJECT=/^[a-f0-9]{64}$/;
 const status=message=>{$('assistant-status').textContent=message;};
 function suspend(){ready=false;$('assistant-thread').hidden=true;$('assistant-form').hidden=true;$('assistant-send').disabled=true;}
 function lock(message,retry=true){suspend();$('assistant-retry').hidden=!retry;status(message);}
 function clearConversation(){history=[];subject=null;$('assistant-thread').replaceChildren();$('assistant-message').value='';$('assistant-consent').checked=false;}
 function changed(){
   clearConversation();accountChanged=true;$('assistant-retry').textContent='Reload workspace';
   lock('The signed-in account changed. Reload your workspace before continuing.');
 }
 function unlock(){
   if(accountChanged||document.hidden||!document.hasFocus()){suspend();return;}
   ready=true;$('assistant-thread').hidden=false;$('assistant-form').hidden=false;
   $('assistant-send').disabled=false;$('assistant-retry').hidden=true;
   status('Paid access confirmed. Send a message to request an AI response.');
 }
 function denial(response,code){
   if(response.status===401||response.status===403){clearConversation();location.replace('/welcome');return 'Sign in again.';}
   if(response.status===402){clearConversation();return 'An active Founder Control Room subscription is required for AI chat.';}
   if(code==='MEMBER_CONTEXT_CHANGED'){changed();return null;}
   if(code==='BILLING_UNAVAILABLE'||code==='AUTHORIZATION_UNAVAILABLE'||code==='SESSION_UNAVAILABLE')clearConversation();
   if(response.status===429)return 'The current AI allowance is exhausted. No automatic retry.';
   if(response.status===409)return 'This turn was already reserved and will not be resent.';
   return 'AI response or access could not be confirmed. No automatic retry.';
 }
 async function readStatus(){
   const response=await fetch(endpoint+'/status',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
   const body=await response.json().catch(()=>null);
   if(!response.ok)return {response,code:body?.error?.code};
   if(body?.success!==true||body.data?.state!=='ready-for-request'||typeof body.data.subject!=='string'||!SUBJECT.test(body.data.subject))return {};
   return {subject:body.data.subject};
 }
 async function check(){
   if(busy||accountChanged||document.hidden)return;
   busy=true;lock('Verifying paid AI access…',false);
   try{
     const result=await readStatus();
     if(!result.subject){
       // The browser cannot establish current identity; do not reveal old context.
       clearConversation();
       const message=result.response?denial(result.response,result.code):'AI access could not be confirmed.';
       if(message)lock(message);return;
     }
     if(expectedSubject!==result.subject||subject&&subject!==result.subject){changed();return;}
     subject=result.subject;unlock();
   }catch{clearConversation();lock('AI access could not be confirmed.');}
   finally{busy=false;}
 }
 function append(role,text){
   const row=document.createElement('article');row.dataset.role=role;
   const label=document.createElement('strong');label.textContent=role==='user'?'You':'FCR assistant';
   const body=document.createElement('div');body.textContent=text;row.append(label,body);
   $('assistant-thread').append(row);$('assistant-thread').scrollTop=$('assistant-thread').scrollHeight;
 }
 $('assistant-retry').addEventListener('click',()=>{if(accountChanged){location.reload();return;}void check();});
 $('assistant-form').addEventListener('submit',async event=>{
   event.preventDefault();if(!ready||busy||accountChanged||!subject||subject!==expectedSubject||!$('assistant-consent').checked)return;
   const message=$('assistant-message').value.trim();if(!message||message.length>3000)return;
   if(typeof crypto.randomUUID!=='function'){lock('A secure browser is required to send a turn.');return;}
   const requestId=crypto.randomUUID(),submittedSubject=subject;let context=history.slice(-6);
   while(context.reduce((sum,item)=>sum+item.text.length,message.length)>12000)context=context.slice(2);
   busy=true;$('assistant-send').disabled=true;$('assistant-consent').checked=false;
   status('AI request in progress…');
   try{
     const response=await fetch(endpoint+'/turn',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(40000),headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({requestId,subject:submittedSubject,message,context,consent:true})});
     const body=await response.json().catch(()=>null);
     if(!response.ok){const text=denial(response,body?.error?.code);if(text)lock(text);return;}
     if(body?.success!==true||body.data?.requestId!==requestId||body.data?.subject!==submittedSubject||typeof body.data?.answer!=='string'||!body.data.answer.trim()||body.data.answer.length>3000){
       lock('AI response could not be confirmed. No automatic retry.');return;
     }
     // Re-read the authenticated subject after inference, before displaying any
     // answer in this tab. The account may have changed in another tab.
     const current=await readStatus();
     if(current.subject!==submittedSubject||subject!==submittedSubject){
       if(current.subject&&current.subject!==submittedSubject){changed();return;}
       clearConversation();lock('The current account could not be confirmed. The AI reply was not displayed. No automatic retry.');return;
     }
     history=history.concat({role:'user',text:message},{role:'assistant',text:body.data.answer}).slice(-6);
     append('user',message);append('assistant',body.data.answer);
     $('assistant-message').value='';unlock();
     if(ready)status('AI response received.');
   }catch{lock('AI response could not be confirmed. No automatic retry.');}
   finally{busy=false;$('assistant-send').disabled=!ready;}
 });
 function start(){if(started||$('workspace').hidden)return;started=true;
   expectedSubject=$('workspace').dataset.assistantSubject;
   if(typeof expectedSubject!=='string'||!SUBJECT.test(expectedSubject)){accountChanged=true;$('assistant-retry').textContent='Reload workspace';lock('Workspace identity could not be confirmed. Reload before using the AI assistant.');return;}
   void check();}
 // Mask old conversation and draft when the tab loses focus. Re-read the
 // server subject on return; no subject or chat text is persisted in storage.
 document.addEventListener('visibilitychange',()=>{if(!started)return;if(document.hidden)suspend();else void check();});
 window.addEventListener('blur',()=>{if(started)suspend();});
 window.addEventListener('focus',()=>{if(started)void check();});
 window.addEventListener('pageshow',()=>{if(started)void check();});
 window.addEventListener('fcr-member-ready',start);start();
})();
