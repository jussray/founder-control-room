import {createGuardWorker} from './runtime-guard.mjs';
export default {async fetch(request,env){try{return await createGuardWorker({secret:env.RENDER_GUARD_SECRET,db:env.RENDER_RUNTIME_LEDGER,limit:env.RENDER_RUNTIME_DAILY_CALL_LIMIT})(request);}catch{return new Response(null,{status:503});}}};
