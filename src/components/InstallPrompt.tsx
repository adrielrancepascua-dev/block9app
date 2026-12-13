"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Loader2, Share, X } from "lucide-react";
import { useAuth } from "@/context/SupabaseAuthContext";
import {
  dismissInstallPrompt,
  getInstallState,
  getServerInstallState,
  promptInstall,
  recentlyDismissed,
  subscribeInstall,
} from "@/utils/install";

export function useInstallState() {
  return useSyncExternalStore(subscribeInstall, getInstallState, getServerInstallState);
}

let workerBooted = false;

async function registerWorker() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || workerBooted) return;
  workerBooted = true;
  try {
    const hadController = Boolean(navigator.serviceWorker.controller);
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const applyWaiting = () => {
      registration.waiting?.postMessage({ type: "SKIP_WAITING" });
    };
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;
      const last = Number(sessionStorage.getItem("block9-sw-reload") || 0);
      if (Date.now() - last < 10000) return;
      sessionStorage.setItem("block9-sw-reload", String(Date.now()));
      window.location.reload();
    });
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") applyWaiting();
      });
    });
    applyWaiting();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      registration.update().then(applyWaiting).catch(() => {});
    });
  } catch {
    workerBooted = false;
  }
}

/**
 * A one-time nudge to install, shown on the home screen only.
 *
 * - Never on sign-in pages, never once installed, never in the installed app.
 * - Android and desktop: only when Chrome actually offers a one-tap install.
 *   No "open the browser menu" fallback, since that also shows when the app
 *   is already installed and Chrome just stays quiet about it.
 * - iPhone: Safari can't be asked, so it shows the Share steps.
 * - Closing it hides it on this device for 30 days. Settings and /get
 *   still offer the install any time.
 */
export default function InstallPrompt() {
  const pathname = usePathname();
  const { user, profile } = useAuth();
  const panelRef = useRef<HTMLElement>(null);
  const install = useInstallState();
  const [hidden, setHidden] = useState(true);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    registerWorker();
    const leaveFullscreen = () => {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
    leaveFullscreen();
    document.addEventListener("fullscreenchange", leaveFullscreen);
    return () => document.removeEventListener("fullscreenchange", leaveFullscreen);
  }, []);

  // Read the 30-day dismissal after mount, and give the page a moment to settle first.
  useEffect(() => {
    if (recentlyDismissed()) return;
    const id = window.setTimeout(() => setHidden(false), 2500);
    return () => window.clearTimeout(id);
  }, []);

  const signedIn = Boolean(user && profile?.name_confirmed === true);
  const mode =
    !install.ready || install.installed || install.inApp
      ? null
      : install.canPrompt
        ? ("native" as const)
        : install.platform === "ios"
          ? ("ios" as const)
          : null;
  const visible = !hidden && signedIn && pathname === "/" && mode !== null;

  useLayoutEffect(() => {
    const node = panelRef.current;
    const root = document.documentElement.style;
    if (!visible || !node) {
      root.removeProperty("--install-prompt-bottom");
      root.removeProperty("--install-prompt-inset");
      return;
    }

    const write = () => {
      const rect = node.getBoundingClientRect();
      const nav = [...document.querySelectorAll("nav")].find((el) => el.getClientRects().length > 0);
      const navPosition = nav ? getComputedStyle(nav).position : "fixed";
      const origin = nav && navPosition !== "fixed" ? nav.getBoundingClientRect().bottom : 0;
      root.setProperty("--install-prompt-bottom", `${Math.ceil(rect.bottom + 10)}px`);
      root.setProperty("--install-prompt-inset", `${Math.max(0, Math.ceil(rect.bottom - origin + 10))}px`);
    };

    write();
    const observer = new ResizeObserver(write);
    observer.observe(node);
    window.addEventListener("resize", write);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", write);
      root.removeProperty("--install-prompt-bottom");
      root.removeProperty("--install-prompt-inset");
    };
  }, [visible]);

  if (!visible) return null;

  const dismiss = () => {
    dismissInstallPrompt();
    setHidden(true);
  };

  const runInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const accepted = await promptInstall();
      if (!accepted) dismiss();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <aside
      ref={panelRef}
      role="region"
      aria-label="Install Block 9"
      className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] mx-auto max-w-md md:top-[calc(4.35rem+env(safe-area-inset-top))] md:right-6 md:left-auto"
    >
      <div className="flex items-center gap-3 rounded-[1.4rem] border border-[var(--line)] bg-[var(--surface)] p-3 text-[var(--ink)] shadow-[0_16px_40px_rgba(7,17,31,0.25)]">
        <Image src="/icon-192.png" alt="" width={44} height={44} priority className="h-11 w-11 shrink-0 rounded-[0.8rem]" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Get the Block 9 app</p>
          <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
            {mode === "native" ? (
              "Opens from your home screen, full screen."
            ) : (
              <>
                Tap <Share aria-hidden="true" className="inline h-3.5 w-3.5 align-[-2px]" /> then{" "}
                <span className="font-semibold text-[var(--ink)]">Add to Home Screen</span>.{" "}
                <Link href="/get" className="font-semibold text-[var(--accent-text)] underline-offset-2 hover:underline">
                  Show me
                </Link>
              </>
            )}
          </p>
        </div>
        {mode === "native" ? (
          <button
            type="button"
            onClick={runInstall}
            disabled={installing}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.97] disabled:opacity-70"
          >
            {installing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Install
          </button>
        ) : null}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
