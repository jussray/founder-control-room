import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const blueprint=readFileSync(new URL('../render.yaml',import.meta.url),'utf8');
test('staging blueprint selects the isolated branch and runtime build context',()=>{
  assert.match(blueprint,/^    branch: feat\/render-staging-proof-20261130$/m);
  assert.match(blueprint,/^    rootDir: runtime\/render$/m);
  assert.match(blueprint,/^    dockerfilePath: \.\/Dockerfile$/m);
  assert.match(blueprint,/^    dockerContext: \.$/m);
  assert.ok(existsSync(new URL('../Dockerfile',import.meta.url)));
});
test('staging blueprint disables automatic deployments and paid execution lanes',()=>{
  assert.match(blueprint,/^    plan: free$/m);
  assert.match(blueprint,/^    autoDeployTrigger: 'off'$/m);
  for(const key of ['RENDER_AI_ENABLED','RENDER_MEDIA_ENABLED']) assert.match(blueprint,new RegExp(`^      - key: ${key}\\n        value: 'false'$`,'m'));
  assert.match(blueprint,/^      - key: RUNTIME_SECRET\n        sync: false$/m);
});
