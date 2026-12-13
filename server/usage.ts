import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { isUsageEvent, type UsageEvent } from "./usageEvents.js";

export function createUsageStore(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage_daily (
      day TEXT NOT NULL, action TEXT NOT NULL, source TEXT NOT NULL,
      count INTEGER NOT NULL, ms INTEGER NOT NULL,
      PRIMARY KEY(day, action, source)
    ) WITHOUT ROWID
  `);
  const increment = db.prepare(`
    INSERT INTO usage_daily VALUES (date('now'), ?, ?, 1, ?)
    ON CONFLICT(day, action, source) DO UPDATE SET
      count = count + 1, ms = ms + excluded.ms
  `);
  const prune = db.prepare("DELETE FROM usage_daily WHERE day < date('now', '-29 days')");
  prune.run();
  return {
    record(events: UsageEvent[]) {
      db.exec("BEGIN IMMEDIATE");
      try {
        prune.run();
        for (const { action, source, ms } of events) increment.run(action, source, ms);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    report(days: number) {
      return db.prepare(`
        SELECT action, source, sum(count) AS count, sum(ms) AS ms FROM usage_daily
        WHERE day >= date('now', ?) GROUP BY action, source ORDER BY count DESC, action
      `).all(`-${days - 1} days`);
    }
  };
}

export function createUsageRouter(store: ReturnType<typeof createUsageStore>) {
  const router = Router();
  router.post("/", (req, res) => {
    const events: unknown = req.body;
    if (req.get("Sec-Fetch-Site") === "cross-site" || !Array.isArray(events) ||
        !events.length || events.length > 50 || !events.every(isUsageEvent)) {
      return res.status(400).json({ error: "操作データが不正です。" });
    }
    try {
      store.record(events);
      return res.sendStatus(204);
    } catch {
      return res.status(503).json({ error: "集計を保存できませんでした。" });
    }
  });
  router.get("/", (req, res) => {
    const days = req.query.days ?? "7";
    if (days !== "7" && days !== "30") {
      return res.status(400).json({ error: "集計期間が不正です。" });
    }
    try {
      return res.set("Cache-Control", "no-store").json(store.report(Number(days)));
    } catch {
      return res.status(503).json({ error: "集計を取得できませんでした。" });
    }
  });
  return router;
}
