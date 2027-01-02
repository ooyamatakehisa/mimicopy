// Only fixed identifiers cross the network. Display names are for developer reports.
export const actions = {
  home: "ライブラリへ", upload: "MP3 を追加", convert: "YouTube を変換",
  folder: "フォルダを表示", createFolder: "フォルダ作成", renameFolder: "フォルダ名を編集",
  deleteFolder: "フォルダ削除", saveFolder: "フォルダ名を保存",
  search: "曲を検索", clear: "検索を解除", refresh: "一覧を更新",
  open: "曲を開く", select: "曲を選択", selectAll: "全選択",
  rename: "一覧で曲名を編集", delete: "曲の削除ボタン", move: "移動先を選ぶ",
  moveMany: "選択した曲を移動", moveSave: "移動を確定", drop: "ドラッグで移動",
  order: "並べ替え", orderUp: "曲順を上へ", orderDown: "曲順を下へ", orderSave: "曲順を保存",
  back: "一覧に戻る", retry: "読み込みを再試行", editTitle: "詳細で曲名を編集",
  play: "再生", pause: "停止", start: "曲の先頭へ", autoNext: "自動再生を切替",
  back5: "5秒戻る", forward5: "5秒進む", back10: "10秒戻る", forward10: "10秒進む",
  slower: "速度を下げる", faster: "速度を上げる", quarter: "速度 0.25x", half: "速度 0.5x",
  threeQuarters: "速度 0.75x", normal: "速度 1x", zoomIn: "波形を拡大", zoomOut: "波形を縮小",
  pitchDown: "半音下げる", pitchUp: "半音上げる", pitchReset: "転調をリセット",
  click: "クリック音を切替", analyze: "拍を再解析", panLeft: "波形を左へ", panRight: "波形を右へ",
  waveSeek: "波形から移動", follow: "再生位置を追従", add: "現在位置にマーカー追加", addTime: "入力時刻にマーカー追加",
  copyTime: "現在位置を入力", jump: "マーカーへ移動", return: "選択マーカーへ戻る",
  remove: "マーカーを削除", mixer: "ミキサーを開閉", mute: "ミュート切替", solo: "ソロ切替",
  download: "音源ダウンロード", ready: "読み込み完了", failed: "読み込み失敗"
} as const;

export type Action = keyof typeof actions;
export type Source = "button" | "shortcut" | "gesture" | "system";
export type UsageEvent = {
  action: Action;
  source: Source;
  previous: Action | null;
  layout: "compact" | "wide";
  ms: number;
};

export function isAction(value: unknown): value is Action {
  return typeof value === "string" && Object.hasOwn(actions, value);
}

export function isUsageEvent(value: unknown): value is UsageEvent {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 5 ||
      !("action" in value && "source" in value && "ms" in value && "previous" in value && "layout" in value)) return false;
  const { action, source, ms } = value;
  if (!isAction(action) || (value.previous !== null && !isAction(value.previous)) ||
      (value.layout !== "compact" && value.layout !== "wide")) return false;
  if (action === "ready" || action === "failed") {
    return source === "system" && typeof ms === "number" && Number.isInteger(ms) && ms >= 0 && ms <= 600_000;
  }
  return (source === "button" || source === "gesture" || source === "shortcut") && ms === 0;
}
