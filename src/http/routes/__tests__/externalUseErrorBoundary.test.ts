import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, routes, requireFounder } = vi.hoisted(() => ({
  from: vi.fn(),
  routes: new Map<string, { middleware: unknown; handler: (req: unknown, res: unknown) => Promise<unknown> }>(),
  requireFounder: vi.fn(),
}));

vi.mock("express", () => ({
  Router: () => ({
    get(path: string, middleware: unknown, handler: (req: unknown, res: unknown) => Promise<unknown>) {
      routes.set(path, { middleware, handler });
    },
  }),
}));
vi.mock("../../../lib/supabaseClient.js", () => ({ supabase: { from } }));
vi.mock("../../middleware/requireFounder.js", () => ({ requireFounder }));

import "../externalUse.js";

const marker = "synthetic-private-provider-detail";
const response = () => {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

function databaseQuery(result: { data?: unknown; error?: { message: string } }) {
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
    expect(route.middleware).toBe(requireFounder);
    const res = response();
    from.mockReturnValue(databaseQuery({ error: { message: marker } }));
    await route.handler({ query: {} }, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls).toEqual([[{ error: code }]]);
    expect(JSON.stringify(res.json.mock.calls)).not.toContain(marker);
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
