import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, routes, requireFounder, rateLimitFounderPermissions } = vi.hoisted(() => ({
  from: vi.fn(),
  routes: new Map<string, { middleware: unknown[]; handler: (req: unknown, res: unknown) => Promise<unknown> }>(),
  requireFounder: vi.fn(),
  rateLimitFounderPermissions: vi.fn(),
}));

vi.mock("express", () => ({
  Router: () => ({
    get(path: string, limiter: unknown, founder: unknown, handler: (req: unknown, res: unknown) => Promise<unknown>) {
      routes.set(path, { middleware: [limiter, founder], handler });
    },
  }),
}));
vi.mock("../../../lib/supabaseClient.js", () => ({ supabase: { from } }));
vi.mock("../../middleware/requireFounder.js", () => ({ requireFounder }));
vi.mock("../../middleware/security.js", () => ({ rateLimitFounderPermissions }));

import "../externalUse.js";

const marker = "synthetic-private-provider-detail";
const response = () => {
  const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

function databaseQuery(result: { data?: unknown; count?:number; error?: { message: string } }) {
  const promise = Promise.resolve(result);
  const query = Object.assign(promise, {
    select: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockReturnValue(promise),
  });
  for (const method of [query.select, query.order, query.limit, query.eq]) method.mockReturnValue(query);
  return query;
}

describe("founder External Code Ledger response boundary", () => {
  beforeEach(() => from.mockReset());

  it.each([
    ["/discoveries", "external_use_list_failed"],
    ["/summary", "external_use_summary_failed"],
    ["/digests", "external_use_digest_list_failed"],
  ])("retains the founder gate and does not echo provider diagnostics on %s", async (path, code) => {
    const route = routes.get(path)!;
    expect(route.middleware).toEqual([rateLimitFounderPermissions, requireFounder]);
    const res = response();
    from.mockReturnValue(databaseQuery({ error: { message: marker } }));
    await route.handler({ query: {} }, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls).toEqual([[{ error: code }]]);
    expect(JSON.stringify(res.json.mock.calls)).not.toContain(marker);
  });

  it("reports a legacy suppressed digest as unverified, not a completed zero scan", async () => {
    const route=routes.get("/summary")!;
    const res=response();
    from.mockReturnValueOnce(databaseQuery({data:[],count:0}))
      .mockReturnValueOnce(databaseQuery({data:{status:"suppressed",completed_at:new Date().toISOString(),scan_coverage:null}}));
    await route.handler({query:{}},res);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control","no-store");
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({total:0,discoveryCoverage:expect.objectContaining({
      state:"unverified",deliveryState:"suppressed",portfolioComplete:false,licensesVerified:false,scope:null
    })}));
  });
  it("does not echo a project lookup error or a rejected provider query", async () => {
    const route = routes.get("/discoveries")!;
    for (const lookupFails of [true, false]) {
      const res = response();
      const query = databaseQuery(lookupFails ? { error: { message: marker } } : {});
      if (!lookupFails) query.maybeSingle.mockRejectedValue(new Error(marker));
      from.mockReturnValue(query);
      await route.handler({ query: { project: "fixture" } }, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json.mock.calls).toEqual([[{ error: "external_use_list_failed" }]]);
    }
  });

  it("keeps validation and successful evidence distinct from errors", async () => {
    const route = routes.get("/discoveries")!;
    const invalid = response();
    await route.handler({ query: { classification: "unknown-value" } }, invalid);
    expect(invalid.status).toHaveBeenCalledWith(400);
    expect(from).not.toHaveBeenCalled();

    const success = response();
    const row = { id: "fixture-discovery", classification: "confirmed" };
    from.mockReturnValue(databaseQuery({ data: [row] }));
    await route.handler({ query: {} }, success);
    expect(success.json.mock.calls).toEqual([[{ discoveries: [row] }]]);
    expect(success.status).not.toHaveBeenCalled();
  });
});


describe("IP grant control-room summary", () => {
  beforeEach(() => from.mockReset());
  it("rejects absent founder and omitted project before reading data", async () => {
    const route=routes.get("/ip-control/summary")!;
    expect(route.middleware).toEqual([rateLimitFounderPermissions, requireFounder]);
    const denied=response();await route.handler({query:{project:"p1"}},denied);
    expect(denied.status).toHaveBeenCalledWith(403);
    const missing=response();await route.handler({query:{},founder:{userId:"founder-1"}},missing);
    expect(missing.status).toHaveBeenCalledWith(400);expect(from).not.toHaveBeenCalled();
  });
  it("uses verified founder and exact registered project, never caller tenant; omits sensitive records",async()=>{
    const route=routes.get("/ip-control/summary")!;
    const project=databaseQuery({data:{id:"p1-id"}});
    const grants=databaseQuery({data:[{authority:"fcr-mediated",state:"active",pending_event_id:"event-1"},{authority:"independent-copy",state:"active",pending_event_id:null}],count:3});
    const eventInsert=vi.fn().mockResolvedValue({error:null});
    from.mockReturnValueOnce(project).mockReturnValueOnce(grants).mockReturnValueOnce({insert:eventInsert});
    const res=response();await route.handler({query:{project:"p1",tenant_id:"other"},founder:{userId:"founder-1"}},res);
    expect(grants.eq).toHaveBeenCalledWith("tenant_id","founder-1");expect(grants.eq).toHaveBeenCalledWith("project_id","p1-id");
    expect(eventInsert).toHaveBeenCalledWith(expect.objectContaining({project_id:"p1-id",event_type:"project_ip_control_summary_read",severity:"info",metadata:expect.objectContaining({route:"GET /external-use/ip-control/summary",founder_user_id:"founder-1"})}));
    expect(res.json).toHaveBeenCalledWith({project:"p1",total:3,breakdownSampleSize:2,breakdownComplete:false,breakdown:{controlled:1,independentCopies:1,active:0,suspended:0,revoked:0,pending:1},executionEnabled:false,providerOutcome:"unverified"});
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control","no-store");
  });
  it("does not turn missing tables into a zero-grant success",async()=>{
    const route=routes.get("/ip-control/summary")!;
    from.mockReturnValueOnce(databaseQuery({data:{id:"p1-id"}})).mockReturnValueOnce(databaseQuery({error:{message:marker}}));
    const res=response();await route.handler({query:{project:"p1"},founder:{userId:"founder-1"}},res);
    expect(res.status).toHaveBeenCalledWith(503);expect(res.json).toHaveBeenCalledWith({error:"ip_control_storage_unverified"});
  });
});
