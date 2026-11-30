import {runStagingSmoke} from '../staging-smoke.mjs';
try{const result=await runStagingSmoke(process.env);console.log(JSON.stringify(result,null,2));if(!result.ready)process.exitCode=1;}catch{console.error('Staging smoke configuration invalid');process.exitCode=1;}
