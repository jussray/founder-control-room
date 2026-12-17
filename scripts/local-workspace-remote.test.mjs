import test from 'node:test';
import assert from 'node:assert/strict';
import { exactGitHubRemote } from './local-workspace-remote.mjs';

const repo='jussray/founder-control-room';
test('accepts only canonical HTTPS and SSH repository identities',()=>{
  for(const url of ['https://github.com/jussray/founder-control-room.git','https://github.com/JussRay/Founder-Control-Room','git@github.com:jussray/founder-control-room.git','ssh://git@github.com/jussray/founder-control-room.git']) {
    assert.equal(exactGitHubRemote(url,repo),true,url);
  }
});
test('rejects unrelated host, owner, suffix, path and embedded credentials',()=>{
  for(const url of ['https://example.invalid/jussray/founder-control-room','https://github.com/other/jussray/founder-control-room','https://github.com/jussray/founder-control-room-copy','https://github.com/jussray/founder-control-room.git?x=1','https://user@github.com/jussray/founder-control-room','git@github.com.evil.invalid:jussray/founder-control-room','https://github.com/jussray/founder-control-room#x','https://github.com:443/jussray/founder-control-room','https://github.com/jussray/../jussray/founder-control-room','']) {
    assert.equal(exactGitHubRemote(url,repo),false,url);
  }
});
test('rejects mixed or multiple effective destinations',()=>{
  assert.equal(exactGitHubRemote('https://github.com/'+repo+'\nhttps://example.invalid/'+repo,repo),false);
  assert.equal(exactGitHubRemote(null,repo),false);
});
