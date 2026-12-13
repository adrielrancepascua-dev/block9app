"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Copy, EllipsisVertical, Loader2, PlusSquare, Share, Share2, Smartphone } from "lucide-react";
import AuthBackdrop from "@/components/AuthBackdrop";
import QrCode from "@/components/QrCode";
import { useInstallState } from "@/components/InstallPrompt";
import { chromeIntentUrl, installPageUrl, promptInstall, shareInstallLink } from "@/utils/install";

function Steps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className="space-y-2.5 text-left">
      {steps.map((step, index) => (
        <li key={index} className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-sm leading-snug text-white">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[#142033]">
            {index + 1}
          </span>
          <span className="min-w-0">{step}</span>
        </li>
      ))}
    </ol>
  );
}

const primary =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#142033] shadow-[0_10px_24px_rgba(7,17,31,0.25)] transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-70";
const secondary =
  "flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/30 px-5 text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]";

export default function GetAppPage() {
  const install = useInstallState();
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const runInstall = async () => {
    setInstalling(true);
    try {
      if (await promptInstall()) setJustInstalled(true);
    } finally {
      setInstalling(false);
    }
  };

  const share = async () => {
    const result = await shareInstallLink();
    setShareNote(result === "copied" ? "Link copied. Paste it in the group chat." : result === "failed" ? "Couldn't share. Copy the address bar instead." : null);
    if (result === "copied") window.setTimeout(() => setShareNote(null), 3000);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(installPageUrl());
      setShareNote("Link copied. Open Safari and paste it.");
    } catch {
      setShareNote("Couldn't copy. Use ··· then Open in Safari.");
    }
  };

  let body: React.ReactNode;

  if (!install.ready) {
    body = (
      <div className="flex justify-center py-6">
        <Loader2 className="h-6 w-6 animate-spin text-white/70" aria-label="Checking your device" />
      </div>
    );
  } else if (install.standalone) {
    body = (
      <>
        <p className="text-sm text-white/80">You&apos;re already in the app.</p>
        <Link href="/" className={primary}>
          Open Block 9 <ArrowRight className="h-4 w-4" />
        </Link>
      </>
    );
  } else if (justInstalled || (install.installed && !install.canPrompt && install.platform !== "ios")) {
    body = (
      <>
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300">
          <Check className="h-6 w-6" strokeWidth={3} />
        </span>
        <p className="text-sm leading-relaxed text-white/85">
          Block 9 is on this device. Open it from your home screen or app list.
        </p>
        <Link href="/" className={secondary}>
          Continue in the browser
        </Link>
      </>
    );
  } else if (install.inApp && install.platform === "android") {
    body = (
      <>
        <p className="text-sm leading-relaxed text-white/85">This app&apos;s browser can&apos;t install Block 9. Open it in Chrome first.</p>
        <a href={chromeIntentUrl()} className={primary}>
          Open in Chrome
        </a>
        <p className="text-xs text-white/60">
          Nothing happened? Tap <EllipsisVertical className="inline h-3.5 w-3.5 align-[-2px]" /> at the top, then Open in browser.
        </p>
      </>
    );
  } else if (install.inApp) {
    body = (
      <>
        <p className="text-sm leading-relaxed text-white/85">This app&apos;s browser can&apos;t install Block 9. Open the page in Safari:</p>
        <Steps
          steps={[
            <>
              Tap <span className="font-semibold">···</span> or the compass icon at the bottom or top
            </>,
            <>
              Choose <span className="font-semibold">Open in Safari</span>
            </>,
          ]}
        />
        <button type="button" onClick={copyLink} className={secondary}>
          <Copy className="h-4 w-4" /> Copy link instead
        </button>
      </>
    );
  } else if (install.canPrompt) {
    body = (
      <>
        <button type="button" onClick={runInstall} disabled={installing} className={primary}>
          {installing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
          {install.platform === "desktop" ? "Install on this computer" : "Install Block 9"}
        </button>
        <p className="text-xs text-white/60">Free, no app store. It takes a second.</p>
      </>
    );
  } else if (install.platform === "ios") {
    body = (
      <Steps
        steps={[
          <>
            Tap <Share className="inline h-4 w-4 align-[-3px]" aria-label="Share" /> <span className="font-semibold">Share</span> in
            the toolbar
          </>,
          <>
            Scroll down, tap <PlusSquare className="inline h-4 w-4 align-[-3px]" aria-hidden="true" />{" "}
            <span className="font-semibold">Add to Home Screen</span>
          </>,
          <>
            Tap <span className="font-semibold">Add</span>. Block 9 is on your home screen.
          </>,
        ]}
      />
    );
  } else if (install.platform === "android") {
    body = (
      <Steps
        steps={[
          <>
            Tap <EllipsisVertical className="inline h-4 w-4 align-[-3px]" aria-label="menu" /> at the top right of Chrome
          </>,
          <>
            Tap <span className="font-semibold">Install app</span> or <span className="font-semibold">Add to Home screen</span>
          </>,
          <>
            Tap <span className="font-semibold">Install</span>
          </>,
        ]}
      />
    );
  } else {
    body = null;
  }

  const showQr = install.ready && install.platform === "desktop" && !install.standalone;

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-x-hidden px-5 py-[max(2.5rem,env(safe-area-inset-top))]">
      <AuthBackdrop />
      <main className="auth-card relative z-10 w-full max-w-[24rem] rounded-[1.75rem] px-6 pt-8 pb-6 text-center text-white sm:px-8">
        <Image
          src="/icon-192.png"
          alt=""
          width={76}
          height={76}
          priority
          className="mx-auto h-[4.75rem] w-[4.75rem] rounded-[1.35rem] shadow-[0_12px_30px_rgba(0,0,0,0.35)]"
        />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Get Block 9</h1>
        <p className="mx-auto mt-1.5 max-w-[17rem] text-sm leading-relaxed text-white/75">
          Our class schedule, freedom wall and chat, right on your home screen.
        </p>

        {showQr ? (
          <div className="mt-6 flex flex-col items-center gap-3">
            <div className="rounded-3xl bg-white p-4 shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
              <QrCode value={installPageUrl()} size={176} />
            </div>
            <p className="text-sm text-white/80">Scan with your phone camera to install it there.</p>
          </div>
        ) : null}

        {body ? <div className={`space-y-3 ${showQr ? "mt-5" : "mt-6"}`}>{body}</div> : null}

        <div className="mt-6 border-t border-white/15 pt-4">
          <button
            type="button"
            onClick={share}
            className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
          >
            <Share2 className="h-4 w-4" />
            Send this to a classmate
          </button>
          <p className="min-h-5 text-xs text-white/70" aria-live="polite">
            {shareNote}
          </p>
          {!install.standalone ? (
            <Link href="/" className="mt-1 inline-block text-xs font-medium text-white/60 underline decoration-white/30 underline-offset-4 hover:text-white">
              Skip, use it in the browser
            </Link>
          ) : null}
        </div>
      </main>
    </div>
  );
}
