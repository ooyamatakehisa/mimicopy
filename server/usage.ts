import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { isUsageEvent, type UsageEvent } from "./usageEvents.js";

export function createUsageStore(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage_daily (
      day TEXT NOT NULL, action TEXT NOT NULL, source TEXT NOT NULL,
      count INTEGER NOT NULL, ms INTEGER NOT NULL,
      PRIMARY KEY(day, action, source)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS usage_steps (
      day TEXT NOT NULL, layout TEXT NOT NULL, previous TEXT NOT NULL,
      action TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(day, layout, previous, action)
    ) WITHOUT ROWID
  `);
  const increment = db.prepare(`
    INSERT INTO usage_daily VALUES (date('now'), ?, ?, 1, ?)
    ON CONFLICT(day, action, source) DO UPDATE SET
      count = count + 1, ms = ms + excluded.ms
  `);
  const step = db.prepare(`
    INSERT INTO usage_steps VALUES (date('now'), ?, ?, ?, 1)
    ON CONFLICT(day, layout, previous, action) DO UPDATE SET count = count + 1
  `);
  const prune = () => db.exec(`
    DELETE FROM usage_daily WHERE day < date('now', '-29 days');
    DELETE FROM usage_steps WHERE day < date('now', '-29 days');
  `);
  prune();
  return {
    record(events: UsageEvent[]) {
      db.exec("BEGIN IMMEDIATE");
      try {
        prune();
        for (const { action, source, ms, layout, previous } of events) {
          increment.run(action, source, ms);
          step.run(layout, previous ?? "", action);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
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
  // Prevent the production SPA fallback from serving any read route here.
  router.use((_req, res) => res.sendStatus(404));
  return router;
}
