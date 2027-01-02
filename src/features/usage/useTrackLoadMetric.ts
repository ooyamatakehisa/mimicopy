import { useEffect, useRef } from "react";
import { recordUsage } from "./usage";

export function useTrackLoadMetric(state: "pending" | "ready" | "failed") {
  // The route is keyed by track. Count each attempt once, including cache hits.
  const start = useRef<number | null>(performance.now());
  useEffect(() => {
    if (state === "pending") {
      start.current ??= performance.now();
    } else if (start.current !== null) {
      recordUsage(state, "system", performance.now() - start.current);
      start.current = null;
    }
  }, [state]);
}
