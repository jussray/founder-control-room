import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../public/_worker.js';

const origin = 'https://foundercontrolroom.org';
const service = {'x-founder-control-room-service':'founder-control-room'};

test('login and signup use the fixed apex account entry and ignore arbitrary return URLs', async () => {
  for (const [path, target] of [['/login','/welcome'],['/signup/','/welcome#member-title']]) {
    const response = await worker.fetch(new Request(origin+path+'?returnTo=https://outside.example'), {
      ASSETS:{fetch(){throw Error('entry must redirect');}},
    });
    assert.equal(response.status,302);
    assert.equal(response.headers.get('location'),origin+target);
  }
});

test('the member shell checks the native session before touching Pages assets', async () => {
  for (const path of ['/member','/member/','/member/index.html','/member/%69ndex.html']) {
    for (const [session, expected] of [
      [new Response(null,{status:401,headers:service}),302],
      [Response.json({success:true,data:{founder:{userId:'fixture'}}},{headers:service}),503],
      [Response.json({success:true,data:{member:{userId:'fixture'}}}),503],
      [Response.json({success:true,data:{member:{userId:'fixture'}}},{headers:service}),200],
    ]) {
      let reads=0;
      const response=await worker.fetch(new Request(origin+path,{headers:{cookie:'member_fixture=1'}}),{
        ASSETS:{fetch(req){reads++;assert.equal(new URL(req.url).pathname,'/member/');return new Response('workspace');}},
        FCR_API:{fetch(req){
          assert.equal(req.url,'https://api.foundercontrolroom.org/auth/member/me');
          assert.equal(req.headers.get('cookie'),'member_fixture=1');
          return session;
        }},
      });
      assert.equal(response.status,expected,path);
      assert.match(response.headers.get('cache-control'),/no-store/);
      assert.equal(reads,expected===200?1:0);
    }
  }
});
