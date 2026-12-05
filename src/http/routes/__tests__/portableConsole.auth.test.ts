import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { portableConsoleRouter } from "../portableConsole.js";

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
  });
});
