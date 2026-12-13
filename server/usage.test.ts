// @vitest-environment node
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { readUsageReport, renderUsageHtml } from "./usageReport.js";
import { createUsageRouter, createUsageStore } from "./usage.js";

it("only accepts bounded, anonymous batches and groups daily totals by input", async () => {
  const db = new DatabaseSync(":memory:");
  const store = createUsageStore(db);
  const server = express().use(express.json()).use("/usage", createUsageRouter(store)).listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Server unavailable");
  const url = `http://127.0.0.1:${address.port}/usage`;
  const post = (body: unknown) => fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const play = { layout: "wide", previous: "ready", action: "play", source: "button", ms: 0 };
  const ready = { layout: "compact", previous: null, action: "ready", source: "system", ms: 1200 };
  try {
    for (const payload of [[], {}, Array(51).fill(play), [play, { ...play, title: "private" }],
      [{ ...play, previous: "private" }], [{ ...play, layout: "private" }],
      [{ ...play, action: "__proto__" }], [{ ...play, ms: 3 }], [{ ...play, source: "unknown" }],
      [{ ...ready, ms: -1 }], [{ ...ready, ms: 600001 }], [{ ...ready, source: "button" }]]) {
      expect((await post(payload)).status).toBe(400);
    }
    expect((await post([play, play, ready, { ...play, source: "shortcut" }])).status).toBe(204);
    expect((await post([ready])).status).toBe(204);
    for (const suffix of ["", "?days=7", "/report"]) {
      expect((await fetch(url + suffix)).status).toBe(404);
    }
    const report = readUsageReport(db, 7);
    expect(report.counts).toEqual([
      { action: "play", source: "button", ms: 0, count: 2 },
      { action: "ready", source: "system", ms: 2400, count: 2 },
      { action: "play", source: "shortcut", ms: 0, count: 1 }
    ]);
    expect(report.flows).toEqual([{ previous: "ready", action: "play", count: 3 }]);
    expect(report.layouts).toContainEqual({ action: "play", compact: 0, wide: 3 });
    expect(report.daily[0]).toMatchObject({ interactions: 3, ready: 2, failed: 0, averageLoadMs: 1200 });
    expect(renderUsageHtml(report)).toContain("読み込み完了");
    expect(() => readUsageReport(db, 31)).toThrow();
    for (const table of ["usage_daily", "usage_steps"]) db.exec(`UPDATE ${table} SET day = date('now', '-7 days')`);
    expect(readUsageReport(db, 7).counts).toEqual([]);
    expect(readUsageReport(db, 7).flows).toEqual([]);
    expect(readUsageReport(db, 30).counts).toHaveLength(3);
    for (const table of ["usage_daily", "usage_steps"]) db.exec(`UPDATE ${table} SET day = date('now', '-30 days')`);
    expect((await post([play])).status).toBe(204);
    expect(db.prepare("SELECT count(*) AS n FROM usage_daily").get()?.n).toBe(1);
    expect(db.prepare("SELECT count(*) AS n FROM usage_steps").get()?.n).toBe(1);
  } finally {
    server.close();
    db.close();
  }
});
