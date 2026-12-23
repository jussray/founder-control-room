import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const memory = vi.hoisted(() => ({
  threads: [] as Record<string, any>[],
  messages: [] as Record<string, any>[],
  failed: false,
  serial: 0,
}));

vi.mock('../../../auth/memberSession.js', () => ({
  readMemberSession: async (req: express.Request) => {
    const cookie = req.get('Cookie');
    return cookie === 'member=A' || cookie === 'member=B'
      ? {userId: cookie, email: 'member@example.invalid'} : null;
  },
}));

// These integration cases exercise real router/middleware contracts and a fake
// storage transport. The fixture is not a release or database-migration proof.
vi.mock('../../middleware/requireFounder.js', () => ({
  requireInteractiveFounder: (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.get('Cookie') === 'founder=valid' ? next() : res.sendStatus(401),
}));

vi.mock('../../../lib/supabaseClient.js', () => ({
  supabase: {
    from: (table: string) => {
      if (!['fcr_support_threads', 'fcr_support_messages'].includes(table)) {
        throw Error('Support must not touch any external delivery or event store.');
      }
      const isThread = table === 'fcr_support_threads';
      const rows = isThread ? memory.threads : memory.messages;
      const filters: ((row: Record<string, any>) => boolean)[] = [];
      let fields: string[] | undefined;
      let write: Record<string, any> | undefined;
      let mode = '';
      const materialize = () => {
        if (memory.failed) return {data: null, error: {message: 'fixture body must not leak'}};
        let selected = rows.filter(r => filters.every(filter => filter(r)));
        if (write) {
          if (mode === 'upsert') {
            if (!rows.some(row => row.owner_user_id === write!.owner_user_id)) rows.push({
              ...write, id: `51a3a05c-de6f-4434-a762-${(++memory.serial).toString().padStart(12, '0')}`, last_message_at: null,
            });
            selected = [];
          } else {
            const serial = ++memory.serial;
            const id = `51a3a05c-de6f-4434-a762-${serial.toString().padStart(12, '0')}`;
            const created_at = new Date(Date.UTC(2026, 11, 20, 13, 0, serial)).toISOString();
            const row = {...write, id, created_at};
            rows.unshift(row);
            const thread = memory.threads.find(row => row.id === write!.thread_id);
            if (thread) thread.last_message_at = created_at;
            selected = [row];
          }
        }
        return { data: fields ? selected.map(row => Object.fromEntries(fields!.map(name => [name,row[name]]))) : selected,
          error: null };
      };
      const single = () => {const result = materialize();return {...result,data:result.data?.[0] ?? null};};
      const q = {
        select: (projection: string) => { fields = projection.split(','); return q; },
        eq: (key: string, value: unknown) => { filters.push(row => row[key] === value); return q; },
        not: (key: string, _: string, value: unknown) => { filters.push(row => row[key] !== value); return q; },
        upsert: (values: Record<string, any>) => { mode = 'upsert'; write = values; return q; },
        insert: (values: Record<string, any>) => { mode = 'insert'; write = values; return q; },
        order: () => q,
        limit: () => q,
        maybeSingle: single,
        single,
        then: (resolve: (result: ReturnType<typeof materialize>) => unknown) => resolve(materialize()),
      };
      return q;
    },
  },
}));

import { founderSupportRouter, memberSupportRouter } from '../privateSupport.js';

const member = '/auth/member/support';
const founder = '/api/founder/support';
const origin = 'http://localhost:8787';
function api() {
  const app = express();
  app.use(member, memberSupportRouter);
  app.use(founder, founderSupportRouter);
  return request(app);
}
function post(path: string, cookie: string, body: Record<string, unknown>) {
  return api().post(path).set('Cookie', cookie).set('Origin', origin).send(body);
}

describe('private in-app FCR support', () => {
  beforeEach(() => {
    memory.threads.length = 0;
    memory.messages.length = 0;
    memory.serial = 0;
    memory.failed = false;
  });

  it('keeps a member conversation across requests and delivers an interactive founder reply only to that member', async () => {
    const first = await post(member, 'member=A', {body:'My account needs help.'});
    expect(first.status).toBe(201);
    expect(first.headers['cache-control']).toBe('private, no-store');
    expect(first.body.data.message).toMatchObject({author:'member',body:'My account needs help.'});
    const inbox = await api().get(founder).set('Cookie','founder=valid');
    expect(inbox.status).toBe(200);
    expect(inbox.body.data.threads).toHaveLength(1);
    const [thread] = inbox.body.data.threads;
    expect(Object.keys(thread).sort()).toEqual(['id','lastMessageAt']);
    expect((await api().get(founder+'/'+thread.id).set('Cookie','founder=valid')).body.data.messages).toHaveLength(1);
    expect((await post(founder+'/'+thread.id, 'founder=valid', {body:'I can help.'})).status).toBe(201);
    const a = await api().get(member).set('Cookie','member=A');
    expect(a.body.data.messages.map((m: {author: string}) => m.author)).toEqual(['member','support']);
    const b = await api().get(member).set('Cookie','member=B').query({thread:thread.id});
    expect(b.body.data.messages).toEqual([]);
    expect((await api().get(founder+'/'+thread.id).set('Cookie','member=B')).status).toBe(401);
    expect((await post(member, 'member=B', {body:'not allowed',threadId:thread.id})).status).toBe(400);
  });

  it('fails closed without the right session or same-origin requests and does not create threads', async () => {
    expect((await api().get(member)).status).toBe(401);
    expect((await api().get(member).set('Cookie','member=A').set('Sec-Fetch-Site','same-site')).status).toBe(403);
    expect((await api().get(founder).set('Cookie','member=A')).status).toBe(401);
    expect((await api().get(founder).set('Authorization','Bearer fixture').set('Cookie','founder=valid')).status).toBe(400);
    expect((await api().post(member).set('Cookie','member=A').set('Origin','https://other.invalid').send({body:'not allowed'})).status).toBe(403);
    expect((await api().post(member).set('Cookie','member=A').set('Origin',origin).set('Sec-Fetch-Site','cross-site').send({body:'not allowed'})).status).toBe(403);
    expect((await post(member, 'member=A', {body:'malformed',author:'support'})).status).toBe(400);
    expect(memory.messages).toEqual([]);
    expect(memory.threads).toEqual([]);
  });

  it('sanitizes malformed and oversized JSON without storing it', async () => {
    const invalid = await api().post(member).set('Cookie','member=A').set('Origin',origin)
      .set('Content-Type','application/json').send('{"body":"should never echo"');
    expect(invalid.status).toBe(400);
    expect(invalid.text).not.toMatch(/should never echo/);
    const oversized = await post(member,'member=A',{body:'X'.repeat(18_000)});
    expect(oversized.status).toBe(413);
    expect(memory.messages).toEqual([]);
  });

  it('does not report delivery or echo support text if the store fails', async () => {
    memory.failed = true;
    const response = await post(member,'member=A',{body:'Sensitive test content'});
    expect(response.status).toBe(503);
    expect(response.text).not.toMatch(/Sensitive test content|fixture body/);
    expect(memory.messages).toEqual([]);
  });
});
