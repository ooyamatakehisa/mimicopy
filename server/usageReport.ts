import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { actions, isAction } from "./usageEvents.js";

function label(value: unknown) {
  return isAction(value) ? actions[value] : "不明";
}

// This module is a CLI entry point only. Production HTTP handlers never import it.
export function readUsageReport(db: DatabaseSync, days: number) {
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error("期間は1〜30日で指定してください。");
  const since = `-${days - 1} days`;
  db.exec("BEGIN");
  try {
    const counts = db.prepare(`
      SELECT action, source, sum(count) AS count, sum(ms) AS ms FROM usage_daily
      WHERE day >= date('now', ?) GROUP BY action, source ORDER BY count DESC, action, source
    `).all(since);
    const flows = db.prepare(`
      SELECT previous, action, sum(count) AS count FROM usage_steps
      WHERE day >= date('now', ?) AND previous <> ''
      GROUP BY previous, action ORDER BY count DESC, previous, action
    `).all(since);
    const layouts = db.prepare(`
      SELECT action, sum(CASE WHEN layout = 'compact' THEN count ELSE 0 END) AS compact,
        sum(CASE WHEN layout = 'wide' THEN count ELSE 0 END) AS wide
      FROM usage_steps WHERE day >= date('now', ?) GROUP BY action ORDER BY sum(count) DESC, action
    `).all(since);
    const daily = db.prepare(`
      SELECT day, sum(CASE WHEN source <> 'system' THEN count ELSE 0 END) AS interactions,
        sum(CASE WHEN action = 'ready' THEN count ELSE 0 END) AS ready,
        sum(CASE WHEN action = 'failed' THEN count ELSE 0 END) AS failed,
        round(sum(CASE WHEN action = 'ready' THEN ms ELSE 0 END) * 1.0 /
          nullif(sum(CASE WHEN action = 'ready' THEN count ELSE 0 END), 0)) AS averageLoadMs
      FROM usage_daily WHERE day >= date('now', ?) GROUP BY day ORDER BY day DESC
    `).all(since);
    return { days, generatedAt: new Date().toISOString(), counts, flows, layouts, daily };
  } finally {
    db.exec("ROLLBACK");
  }
}

type Report = ReturnType<typeof readUsageReport>;

function sections(report: Report) {
  const rankings = (source: string) => report.counts.filter((row) => row.source === source)
    .map((row) => ({ 操作: label(row.action), 回数: row.count }));
  return [
    { title: "ボタン", rows: rankings("button") },
    { title: "ショートカット", rows: rankings("shortcut") },
    { title: "波形・検索・ドラッグ", rows: rankings("gesture") },
    { title: "連続する操作", rows: report.flows.map((row) => ({
      直前: label(row.previous), 次の操作: label(row.action), 回数: row.count
    })) },
    { title: "画面幅別", rows: report.layouts.map((row) => ({
      操作: label(row.action), "1024px 未満": row.compact, "1024px 以上": row.wide
    })) },
    { title: "日別集計", rows: report.daily.map((row) => ({
      "日付 (UTC)": row.day, 操作: row.interactions, 読込完了: row.ready, 失敗: row.failed,
      "平均待ち時間 (ms)": row.averageLoadMs ?? "—"
    })) }
  ];
}

function escape(value: unknown) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function renderUsageHtml(report: Report) {
  const tables = sections(report).map(({ title, rows }) => {
    const headings = Object.keys(rows[0] ?? {}).map((key) => `<th>${escape(key)}</th>`).join("");
    const body = rows.map((row) => `<tr>${Object.values(row)
      .map((value) => `<td>${escape(value)}</td>`).join("")}</tr>`).join("");
    return `<section><h2>${title}</h2>${rows.length
      ? `<table><thead><tr>${headings}</tr></thead><tbody>${body}</tbody></table>`
      : "<p>記録はありません</p>"}</section>`;
  });
  return `<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mimicopy | 操作分析</title>
<style>
body{margin:3vw auto;padding:0 4vw;max-width:1200px;font:14px/1.6 system-ui;background:#0b100f;color:#ecf5f3}
main{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,450px),1fr))}
section{background:#121a18;border:1px solid #293a36;padding:18px;border-radius:14px;max-height:440px;overflow:auto}
h1,h2{margin:0;font-weight:600}h2{font-size:17px;color:#52dfcb}p,th{color:#abbdb8}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
td,th{padding:10px 4px;text-align:right;border-bottom:1px solid #293a36}th{position:sticky;top:-18px;background:#121a18}
td:first-child,th:first-child{text-align:left}tr:hover{background:#1b2925}
</style><h1>Mimicopy　操作分析</h1><p>過去${report.days}日間 · ${escape(report.generatedAt.slice(0,16).replace("T"," "))} UTC 作成</p>
<p>数値は操作回数です。連続する操作は同じタブで30分以内に続いた2件を集計しています。</p>
<main>${tables.join("")}</main></html>`;
}

function main() {
  const { values } = parseArgs({ options: {
    days: { type: "string", default: "7" }, format: { type: "string", default: "text" }
  } });
  if (!["text", "json", "html"].includes(values.format)) throw new Error("形式は text / json / html から選んでください。");
  const db = new DatabaseSync(path.join(process.env.MIMICOPY_STORAGE_DIR ?? "storage", "library.sqlite"), { readOnly: true });
  try {
    const report = readUsageReport(db, Number(values.days));
    if (values.format === "json") console.log(JSON.stringify(report));
    else if (values.format === "html") console.log(renderUsageHtml(report));
    else {
      console.log(`Mimicopy  過去${report.days}日間（UTC）  各上位30件`);
      for (const { title, rows } of sections(report)) {
        console.log(title);
        if (rows.length) console.table(rows.slice(0, 30));
        else console.log("記録はありません");
      }
    }
  } finally {
    db.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); }
  catch (error) {
    console.error(error instanceof Error ? error.message : "集計を読み込めませんでした。");
    process.exitCode = 1;
  }
}
