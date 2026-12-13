"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `callback` every `ms` while the page is visible, and once more when it
 * becomes visible again or the device comes back online. Hidden tabs don't poll.
 */
export function useVisibleInterval(callback: () => void, ms: number, enabled = true) {
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    if (!enabled) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const tick = () => callbackRef.current();
    const start = () => {
      if (id === null) id = setInterval(tick, ms);
    };
    const stop = () => {
      if (id !== null) clearInterval(id);
      id = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        tick();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", tick);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", tick);
    };
  }, [ms, enabled]);
}
