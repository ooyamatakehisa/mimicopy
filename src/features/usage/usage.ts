import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { isAction, type Action, type Source, type UsageEvent } from "../../../server/usageEvents";

const preference = "mimicopy.usage";
const queue: UsageEvent[] = [];

export function usageEnabled() {
  try { return localStorage.getItem(preference) !== "off"; }
  catch { return false; }
}

export function setUsageEnabled(enabled: boolean) {
  localStorage.setItem(preference, enabled ? "on" : "off");
  if (!enabled) queue.length = 0;
}

export function recordUsage(action: Action, source: Source, ms = 0) {
  if (!usageEnabled() || queue.length >= 50) return;
  queue.push({ action, source, ms: Math.min(600_000, Math.max(0, Math.round(ms))) });
  if (queue.length >= 25) flushUsage();
}

export function flushUsage() {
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
  const client = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: sendBatch, retry: false, networkMode: "always",
    onSuccess: () => client.invalidateQueries({ queryKey: ["usage"] })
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
