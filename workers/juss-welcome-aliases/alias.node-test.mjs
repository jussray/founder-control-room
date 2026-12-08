import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import { readFileSync } from 'node:fs';
const cases = [
 ['www.welcome.foundercontrolroom.org','welcome.foundercontrolroom.org'],
 ['www.welcome.sekretbip.net','welcome.sekretbip.net'],
 ['www.parent.sekretbip.net','parents.sekretbip.net'],
];
for (const [alias,target] of cases) test(`redirect ${alias} with path and query`, async () => {
 const r=await worker.fetch(new Request(`https://${alias}/a%20b?x=1&x=2`));
 assert.equal(r.status,307); assert.equal(r.headers.get('location'),`https://${target}/a%20b?x=1&x=2`); assert.equal(r.headers.get('cache-control'),'no-store');
});
test('HEAD retains redirect',async()=>assert.equal((await worker.fetch(new Request(`https://${cases[0][0]}/`,{method:'HEAD'}))).status,307));
test('unknown hosts fail closed',async()=>assert.equal((await worker.fetch(new Request('https://attacker.invalid/'))).status,404));
test('non-read methods fail closed',async()=>{const r=await worker.fetch(new Request(`https://${cases[0][0]}/`,{method:'POST'}));assert.equal(r.status,405);assert.equal(r.headers.get('allow'),'GET, HEAD');});
test('explicit preview configuration targets only alias worker',()=>{const c=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));assert.equal(c.name,'juss-welcome-aliases');assert.equal(c.main,'worker.mjs');assert.equal(c.routes,undefined);assert.equal(c.previews!==undefined,true);});
