import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { isAction, type Action, type Source, type UsageEvent } from "../../../server/usageEvents";

const preference = "mimicopy.usage";
const queue: UsageEvent[] = [];

function usageEnabled() {
  if (navigator.doNotTrack === "1" || ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)) return false;
  try { return localStorage.getItem(preference) !== "off"; }
  catch { return false; }
}

// Keep only the previous action in this tab's memory. No visitor/session IDs.
let last: { action: Action; at: number } | undefined;

export function recordUsage(action: Action, source: Source, ms = 0) {
  if (!usageEnabled() || queue.length >= 50) return;
  const at = Date.now();
  const previous = last && at - last.at < 30 * 60_000 ? last.action : null;
  const layout = window.innerWidth < 1024 ? "compact" : "wide";
  queue.push({ action, source, previous, layout, ms: Math.min(600_000, Math.max(0, Math.round(ms))) });
  last = { action, at };
  if (queue.length >= 25) flushUsage();
}

function flushUsage() {
  window.dispatchEvent(new Event("mimicopy:flush"));
}

async function sendBatch(events: UsageEvent[]) {
  if (!usageEnabled()) return;
  const response = await fetch("/api/usage", {
    method: "POST", keepalive: true, referrerPolicy: "no-referrer", credentials: "omit",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(events)
  });
  if (!response.ok) throw new Error("集計を保存できませんでした。");
}

// Keep mutations outside the playback tree. Measurements are best effort:
// a failed batch must never delay playback or get counted twice on retry.
export function UsageCollector() {
  const { mutate } = useMutation({
    mutationFn: sendBatch, retry: false, networkMode: "always"
  });
  useEffect(() => {
    function flush() {
      if (queue.length) mutate(queue.splice(0));
    }
    function capture(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      const target = event.target.closest<HTMLElement>("[data-event]");
      if (!target || target.matches(":disabled, [aria-disabled=true]")) return;
      const action = target.dataset.event;
      if (isAction(action)) recordUsage(action, "button");
    }
    function onVisibility() {
      if (document.hidden) flush();
    }
    const interval = window.setInterval(flush, 3000);
    document.addEventListener("click", capture, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("mimicopy:flush", flush);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("click", capture, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("mimicopy:flush", flush);
    };
  }, [mutate]);
  return null;
}
