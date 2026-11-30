import {readFile} from 'node:fs/promises';
import {createGuardConfig} from '../deployment.mjs';
if(process.argv.length!==3){console.error('Usage: node scripts/guard-config.mjs <approved-input.json>');process.exit(2);}
try {const input=JSON.parse(await readFile(process.argv[2],'utf8'));process.stdout.write(JSON.stringify(createGuardConfig(input),null,2)+'\n');}catch{console.error('Configuration rejected; supply exact approved inputs and distinct database IDs.');process.exitCode=1;}
