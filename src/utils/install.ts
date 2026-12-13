"use client";

/**
 * One place for "can this device install Block 9, and how".
 *
 * Chrome fires `beforeinstallprompt` once, early, so it is captured here at
 * module load and kept in a tiny store any component can read.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type Platform = "ios" | "android" | "desktop";

export interface InstallState {
  ready: boolean;
  platform: Platform;
  /** Opened from the home screen icon. */
  standalone: boolean;
  /** Installed on this device, as far as we can tell. */
  installed: boolean;
  /** Facebook, Messenger, Instagram, TikTok… These can't install anything. */
  inApp: boolean;
  /** The browser offered a one-tap install. */
  canPrompt: boolean;
}

const INSTALLED_KEY = "block9-installed";
const DISMISS_KEY = "block9-install-dismissed-at";
const DISMISS_FOR_MS = 30 * 24 * 60 * 60 * 1000;

const SERVER_STATE: InstallState = {
  ready: false,
  platform: "desktop",
  standalone: false,
  installed: false,
  inApp: false,
  canPrompt: false,
};

let deferred: BeforeInstallPromptEvent | null = null;
let state: InstallState = SERVER_STATE;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function update(patch: Partial<InstallState>) {
  state = { ...state, ...patch };
  emit();
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function detectStandalone() {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches
  );
}

function detectInApp() {
  return /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter/i.test(
    navigator.userAgent
  );
}

function rememberInstalled() {
  try {
    localStorage.setItem(INSTALLED_KEY, "1");
  } catch {}
}

function init() {
  if (typeof window === "undefined" || state.ready) return;
  const standalone = detectStandalone();
  if (standalone) rememberInstalled();

  let remembered = false;
  try {
    remembered = localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {}

  state = {
    ready: true,
    platform: detectPlatform(),
    standalone,
    // Chrome only offers the prompt when the app isn't installed, so a prompt wins over the old flag.
    installed: standalone || remembered,
    inApp: detectInApp(),
    canPrompt: Boolean(deferred),
  };

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    try {
      localStorage.removeItem(INSTALLED_KEY);
    } catch {}
    update({ canPrompt: true, installed: false });
  });

  window.addEventListener("appinstalled", () => {
    deferred = null;
    rememberInstalled();
    update({ canPrompt: false, installed: true });
  });

  // Android Chrome can tell us the app is already installed (manifest lists itself in related_applications).
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav
    .getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length) {
        rememberInstalled();
        update({ installed: true });
      }
    })
    .catch(() => {});
}

if (typeof window !== "undefined") init();

export function subscribeInstall(listener: () => void) {
  init();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInstallState() {
  return state;
}

export function getServerInstallState() {
  return SERVER_STATE;
}

/** Shows the browser's install dialog. Resolves true if the person accepted. */
export async function promptInstall() {
  if (!deferred) return false;
  const event = deferred;
  await event.prompt();
  const choice = await event.userChoice;
  deferred = null;
  if (choice.outcome === "accepted") {
    rememberInstalled();
    update({ canPrompt: false, installed: true });
    return true;
  }
  update({ canPrompt: false });
  return false;
}

export function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < DISMISS_FOR_MS;
  } catch {
    return false;
  }
}

export function dismissInstallPrompt() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {}
  emit();
}

export const INSTALL_PATH = "/get";

export function installPageUrl() {
  return `${window.location.origin}${INSTALL_PATH}`;
}

/** Opens the install page in Chrome from an Android in-app browser. */
export function chromeIntentUrl() {
  return `intent://${window.location.host}${INSTALL_PATH}#Intent;scheme=https;package=com.android.chrome;end`;
}

/** Share sheet on phones, clipboard elsewhere. Returns what happened. */
export async function shareInstallLink(): Promise<"shared" | "copied" | "failed"> {
  const url = installPageUrl();
  const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
  if (nav.share && state.platform !== "desktop") {
    try {
      await nav.share({ title: "Block 9", text: "Get the Block 9 app for our class schedule:", url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "failed";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}
