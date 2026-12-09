import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetUser } = vi.hoisted(() => ({ mockGetUser: vi.fn() }));

vi.mock("../../../lib/supabaseAuthClient.js", () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));
vi.mock("../../../lib/supabaseClient.js", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

import { portableConsoleRouter } from "../portableConsole.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("portable console router authorization", () => {
  it("fails closed when mounted without a host-level founder middleware", async () => {
    const app = express();
    app.use(express.json());
    app.use("/v1", portableConsoleRouter);

    const response = await request(app)
      .post("/v1/decisions")
      .send({ decisionId: "unauthorized-attempt" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Founder session required" });
    expect(mockGetUser).not.toHaveBeenCalled();
  });
});
