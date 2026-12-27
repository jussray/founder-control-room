import express from 'express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({auth:vi.fn(),from:vi.fn(),owner:vi.fn(),send:vi.fn(),config:vi.fn()}));
vi.mock('../../middleware/requireFounder.js',()=>({requireFounder:mocks.auth,requireInteractiveFounder:mocks.auth}));
vi.mock('../../../lib/supabaseClient.js',()=>({supabase:{from:mocks.from}}));
vi.mock('../../../services/founderNotificationDelivery.js',()=>({founderPushConfig:mocks.config,notificationOwnerId:mocks.owner}));
vi.mock('../../../services/webPushTransport.js',()=>({normalizePushSubscription:vi.fn(),sealSubscription:vi.fn(),subscriptionFingerprint:vi.fn(),unsealSubscription:vi.fn(),sendWebPush:mocks.send}));
import { founderNotificationsRouter } from '../founderNotifications.js';
const app=express();app.use('/founder-notifications',founderNotificationsRouter);
const call=()=>request(app).get('/founder-notifications/glance');
const workspace='00000000-0000-0000-0000-000000000001';
const projects={workspace_id:workspace};
const membership={workspace_id:workspace,account_role:'platform_owner'};
const eventRow=(kind:string)=>({kind,contract:'fcr/founder-notification@v1',projects});
it('denies guests/non-owner and unavailable owner before reading; returns only bounded observed categories with no-store',async()=>{
  mocks.auth.mockImplementation((_req,res)=>res.status(401).json({error:'authentication_required'}));
  const guest=await call();expect(guest.status).toBe(401);expect(guest.headers['cache-control']).toBe('no-store');
  mocks.auth.mockImplementation((req,_res,next)=>{req.founder={userId:'not-owner'};next()});mocks.owner.mockReturnValue('owner');
  expect((await call()).status).toBe(403);expect(mocks.from).not.toHaveBeenCalled();
  mocks.auth.mockImplementation((req,_res,next)=>{req.founder={userId:'owner',email:'owner@example.test'};next()});mocks.owner.mockReturnValue(undefined);
  expect((await call()).status).toBe(503);expect(mocks.from).not.toHaveBeenCalled();
  mocks.owner.mockReturnValue('owner');
  const query=(data:unknown[],error:unknown=null)=>({select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data,error})});
  const member=(data:unknown,error:unknown=null)=>({select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data,error})});
  const mission=query([{status:'in_review',projects,title:'PRIVATE-MISSION'},{status:'deployed',projects},{status:'approved',projects}]);
  const event=query([eventRow('workflow_failed'),eventRow('workflow_passed'),eventRow('workflow_recovered')]);
  const validMember=member(membership);
  const routeQueries=(m=mission,e=event,owner=validMember)=>{mocks.from.mockImplementation(table=>table==='founder_users'?owner:table==='missions'?m:e)};
  routeQueries();
  const result=await call();expect(result.status).toBe(200);expect(result.headers['cache-control']).toBe('no-store');
  expect(validMember.eq).toHaveBeenCalledWith('user_id','owner');expect(validMember.eq).toHaveBeenCalledWith('email','owner@example.test');
  expect(mission.select).toHaveBeenCalledWith('status,projects!inner(workspace_id)');expect(mission.eq).toHaveBeenCalledWith('projects.workspace_id',workspace);expect(mission.limit).toHaveBeenCalledWith(200);
  expect(event.select).toHaveBeenCalledWith('contract:metadata->>contract,kind:metadata->intent->>kind,projects!inner(workspace_id)');expect(event.eq).toHaveBeenCalledWith('event_type','founder_notification_intent');expect(event.eq).toHaveBeenCalledWith('projects.workspace_id',workspace);expect(event.limit).toHaveBeenCalledWith(50);
  expect(result.body).toMatchObject({schema:'fcr/founder-glance@1',missions:{observed:3,inReview:1,deployed:1,limit:200},ci:{observed:3,passed:1,failed:1,recovered:1,limit:50},business:'unavailable',releaseAuthority:false});
  expect(JSON.stringify(result.body)).not.toMatch(/PRIVATE-|workspace_id|00000000/);
  for(const badMember of [null,{...membership,workspace_id:'other'},{...membership,account_role:'workspace_owner'}]){
    mocks.from.mockClear();routeQueries(mission,event,member(badMember));const denied=await call();expect(denied.status).toBe(403);expect(mocks.from).toHaveBeenCalledTimes(1);expect(mocks.from).toHaveBeenCalledWith('founder_users');
  }
  for(const [m,e] of [
    [query([{status:'deployed',projects:{workspace_id:'other'}}]),event],
    [query([{status:'deployed'}]),event],
    [mission,query([{...eventRow('workflow_passed'),projects:{workspace_id:'other'}}])],
    [mission,query([{...eventRow('workflow_passed'),contract:'other-contract'}])],
    [mission,query([eventRow('invented_kind')])],
    [mission,query([{kind:'workflow_passed',projects}])],
    [query([],Error('PRIVATE-ERROR')),event],
  ]){
    routeQueries(m,e);const unavailable=await call();expect(unavailable.status).toBe(503);expect(unavailable.body).toEqual({error:'founder_glance_unavailable'});
  }
  expect(mocks.send).not.toHaveBeenCalled();
});

it('scopes the existing feed and device receipts to the same owner workspace and rejects foreign or invalid projections',async()=>{
  mocks.auth.mockImplementation((req,_res,next)=>{req.founder={userId:'owner',email:'owner@example.test'};next()});mocks.owner.mockReturnValue('owner');mocks.config.mockReturnValue({publicKey:'public-test-key'});
  const feedCall=()=>request(app).get('/founder-notifications/feed');
  const chain=(data:unknown,error:unknown=null)=>({select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data,error}),maybeSingle:vi.fn().mockResolvedValue({data,error}),then:(resolve:(x:unknown)=>unknown)=>Promise.resolve({data,error}).then(resolve)});
  const membershipRow=chain(membership);
  const repo='jussray/example',at='2026-12-27T00:00:00.000Z';
  const row={id:'event-1',created_at:at,contract:'fcr/founder-notification@v1',kind:'workflow_passed',key:'github:jussray/example:workflow:12:1',repository:repo,commit_sha:'a'.repeat(40),event_at:at,evidence_url:'https://github.com/jussray/example/actions/runs/12/attempts/1',workflow_name:'CI',projects,privateField:'PRIVATE-RAW'};
  const device={id:'device-1',user_id:'owner'};
  const delivery={subscription_id:'device-1',event_id:'event-1',state:'provider_accepted',provider_accepted_at:at,attempt_count:1};
  const eventQuery=chain([row]),devices=chain([device]),deliveries=chain([delivery]);
  const arrange=(e=eventQuery,d=devices,l=deliveries,m=membershipRow)=>mocks.from.mockImplementation(table=>table==='founder_users'?m:table==='project_events'?e:table==='founder_notification_subscriptions'?d:l);
  arrange();const ok=await feedCall();expect(ok.status).toBe(200);expect(ok.headers['cache-control']).toBe('no-store');
  expect(eventQuery.eq).toHaveBeenCalledWith('projects.workspace_id',workspace);expect(eventQuery.select.mock.calls[0][0]).toContain('contract:metadata->>contract');expect(eventQuery.select.mock.calls[0][0]).not.toContain('id,metadata,');
  expect(ok.body.events[0].intent).toMatchObject({kind:'workflow_passed',repository:repo,commitSha:'a'.repeat(40),evidenceUrl:row.evidence_url});
  expect(ok.body.deliveries).toEqual([{event_id:'event-1',state:'provider_accepted',provider_accepted_at:at,attempt_count:1}]);expect(JSON.stringify(ok.body)).not.toMatch(/PRIVATE-RAW|workspace_id|subscription_id|device-1/);
  for(const e of [chain([{...row,projects:{workspace_id:'foreign'}}]),chain([{...row,contract:'unknown'}]),chain([{...row,evidence_url:'https://github.com/other/repo/actions'}]),chain([{...row,kind:'workflow_recovered'}])]){arrange(e);const denied=await feedCall();expect(denied.status).toBe(503);expect(denied.body).toEqual({error:'notification_feed_unavailable'});}
  arrange(eventQuery,chain([{...device,user_id:'another'}]));expect((await feedCall()).status).toBe(503);
  arrange(eventQuery,devices,chain([{...delivery,subscription_id:'another'}]));expect((await feedCall()).status).toBe(503);
  arrange(eventQuery,devices,chain([{...delivery,event_id:'another'}]));expect((await feedCall()).status).toBe(503);
  for(const malformed of [{...delivery,provider_accepted_at:null},{...delivery,attempt_count:0},{...delivery,provider_accepted_at:'bad'},{...delivery,state:'failed'}]){arrange(eventQuery,devices,chain([malformed]));const bad=await feedCall();expect(bad.status).toBe(503);expect(bad.body).toEqual({error:'notification_feed_unavailable'});}
  arrange(eventQuery,devices,chain([{...delivery,state:'pending',provider_accepted_at:null,attempt_count:0}]));const pending=await feedCall();expect(pending.status).toBe(200);expect(pending.body.deliveries[0]).toMatchObject({state:'pending',provider_accepted_at:null,attempt_count:0});
  arrange(eventQuery,devices,deliveries,chain({...membership,workspace_id:'other'}));mocks.from.mockClear();const denied=await feedCall();expect(denied.status).toBe(403);expect(mocks.from).toHaveBeenCalledTimes(1);expect(mocks.send).not.toHaveBeenCalled();
});
