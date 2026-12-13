// @vitest-environment node
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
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
  const play = { action: "play", source: "button", ms: 0 };
  const ready = { action: "ready", source: "system", ms: 1200 };
  try {
    for (const payload of [[], {}, Array(51).fill(play), [play, { ...play, title: "private" }],
      [{ ...play, action: "__proto__" }], [{ ...play, ms: 3 }], [{ ...play, source: "unknown" }],
      [{ ...ready, ms: -1 }], [{ ...ready, ms: 600001 }], [{ ...ready, source: "button" }]]) {
      expect((await post(payload)).status).toBe(400);
    }
    expect((await post([play, play, ready, { ...play, source: "shortcut" }])).status).toBe(204);
    expect((await post([ready])).status).toBe(204);
    expect((await fetch(url + "?days=90")).status).toBe(400);
    expect(await (await fetch(url)).json()).toEqual([
      { ...play, count: 2 }, { ...ready, count: 2, ms: 2400 },
      { ...play, source: "shortcut", count: 1 }
    ]);
    db.exec("UPDATE usage_daily SET day = date('now', '-7 days')");
    expect(store.report(7)).toEqual([]);
    expect(store.report(30)).toHaveLength(3);
    db.exec("UPDATE usage_daily SET day = date('now', '-30 days')");
    expect((await post([play])).status).toBe(204);
    expect(db.prepare("SELECT count(*) AS n FROM usage_daily").get()?.n).toBe(1);
  } finally {
    server.close();
    db.close();
  }
});
