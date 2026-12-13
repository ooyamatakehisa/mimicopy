import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesColumn, X } from "lucide-react";
import { useRef, useState } from "react";
import { actions, isAction, type UsageRow } from "../../../server/usageEvents";
import { Button, IconButton } from "../../components/ui/Button";
import { flushUsage, setUsageEnabled, usageEnabled } from "./usage";

const tabs = { button: "ボタン", shortcut: "ショートカット", gesture: "その他" } as const;

async function fetchUsage(days: number): Promise<UsageRow[]> {
  const response = await fetch(`/api/usage?days=${days}`);
  if (!response.ok) throw new Error("集計を取得できませんでした。");
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("集計データが不正です。");
  return data.filter((row) => row && isAction(row.action) && Number.isSafeInteger(row.count) &&
    row.count > 0 && Number.isSafeInteger(row.ms));
}

export function UsageDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [source, setSource] = useState<keyof typeof tabs>("button");
  const [enabled, setEnabled] = useState(usageEnabled);
  const [storageError, setStorageError] = useState(false);
  const query = useQuery({
    queryKey: ["usage", days], queryFn: () => fetchUsage(days), enabled: open
  });
  const rows = query.data?.filter((row) => row.source === source) ?? [];
  const ready = query.data?.find((row) => row.action === "ready");
  const failed = query.data?.find((row) => row.action === "failed");
  return (
    <>
      <Button size="sm" className="gap-1 border-none bg-transparent px-2 text-xs text-muted shadow-none"
        onClick={() => {
          flushUsage();
          setOpen(true);
          dialog.current?.showModal();
        }}>
        <ChartNoAxesColumn size={16} />利用状況
      </Button>
      <dialog ref={dialog} aria-labelledby="usage-title" onClose={() => setOpen(false)}
        className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-2xl border border-line-strong bg-surface p-4 text-ink shadow-soft backdrop:bg-black/70 sm:p-6">
        <div className="flex items-center gap-2">
          <h2 id="usage-title" className="flex-1 text-lg font-semibold">利用状況</h2>
          <select aria-label="集計期間" className="library-select" value={days}
            onChange={(event) => setDays(Number(event.target.value))}>
            <option value={7}>過去7日</option>
            <option value={30}>過去30日</option>
          </select>
          <IconButton title="閉じる" onClick={() => dialog.current?.close()}><X size={17} /></IconButton>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">このライブラリ全体の集計です。曲名や検索語、個人を識別する情報は記録しません。</p>
        <label className="my-4 flex items-center gap-2 text-sm">
          <input type="checkbox" className="library-checkbox" checked={enabled}
            onChange={(event) => {
              try {
                setUsageEnabled(event.target.checked);
                setEnabled(event.target.checked);
                setStorageError(false);
              } catch { setStorageError(true); }
            }} />このブラウザの操作を集計する
        </label>
        {storageError && <p role="alert" className="text-sm text-danger">設定を保存できませんでした。</p>}
        {query.isError ? (
          <Button onClick={() => void query.refetch()}>集計を再読み込み</Button>
        ) : query.isPending ? <p role="status">集計中…</p> : (
          <>
            <dl className="grid grid-cols-3 gap-2 border-y border-line py-4 text-center text-xs text-muted">
              {[
                ["読み込み完了", ready?.count ?? 0],
                ["平均待ち時間", ready ? `${(ready.ms / ready.count / 1000).toFixed(2)} 秒` : "—"],
                ["読み込み失敗", failed?.count ?? 0]
              ].map(([label, value]) => <div key={label}><dt>{label}</dt>
                <dd className="mt-1 text-base font-semibold tabular-nums text-ink">{value}</dd></div>)}
            </dl>
            <div className="my-4 flex flex-wrap gap-1" aria-label="操作の種類">
              {Object.entries(tabs).map(([key, label]) => (
                <Button key={key} size="sm" className="px-2 text-xs sm:px-3 sm:text-sm"
                  aria-pressed={source === key} variant={source === key ? "accent" : "secondary"}
                  onClick={() => setSource(key as keyof typeof tabs)}>{label}</Button>
              ))}
            </div>
            {rows.length === 0 && <p className="py-5 text-center text-sm text-muted">この期間の記録はまだありません。</p>}
            <ol className="space-y-3 text-sm">
              {rows.map(({ action, count }) => (
                <li key={action}>
                  <div className="flex justify-between gap-2">
                    <span>{actions[action]}</span><span className="tabular-nums">{count.toLocaleString()} 回</span>
                  </div>
                  <div className="mt-1 h-1 rounded bg-line">
                    <div className="h-full rounded bg-teal" style={{ width: `${count / rows[0].count * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </dialog>
    </>
  );
}
