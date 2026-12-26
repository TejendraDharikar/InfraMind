import { execFileSync } from "child_process";
import path from "path";
import express from "express";
import supertest from "supertest";
import agentFiles from "../agent-files";

const app = express().use(agentFiles);
const installer = path.resolve(__dirname, "../../../../agent/install.sh");

it("serves the agent script", async () => {
  const res = await supertest(app).get("/agent.mjs").expect(200);
  expect(res.headers["content-type"]).toMatch(/javascript/);
  expect(res.text).toContain("INFRAMIND_AGENT_KEY");
});

it("serves the installer", async () => {
  const res = await supertest(app).get("/install.sh").expect(200);
  expect(res.headers["content-type"]).toMatch(/text\/plain/);
  expect(res.text.startsWith("#!/bin/sh")).toBe(true);
});

it("ships an installer that is valid shell", () => {
  expect(() => execFileSync("sh", ["-n", installer])).not.toThrow();
});
