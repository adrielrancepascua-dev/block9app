"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Share2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useInstallState } from "@/components/InstallPrompt";
import { promptInstall, shareInstallLink } from "@/utils/install";

/** Settings section: install on this device, and pass the install link to classmates. */
export default function InstallCard() {
  const install = useInstallState();
  const [busy, setBusy] = useState(false);

  const share = async () => {
    const result = await shareInstallLink();
    if (result === "copied") toast.success("Install link copied. Paste it in the group chat.");
    if (result === "failed") toast.error("Couldn't share the link.");
  };

  const installHere = async () => {
    setBusy(true);
    try {
      if (await promptInstall()) toast.success("Installed. Find Block 9 on your home screen.");
    } finally {
      setBusy(false);
    }
  };

  const status = install.standalone
    ? "You're using the installed app."
    : install.installed
      ? "Installed on this device."
      : "Add Block 9 to your home screen so it opens like an app.";

  return (
    <section className="rounded-[1.4rem] border border-[var(--line)] bg-[var(--surface)] p-5">
      <h2 className="text-lg font-semibold text-[var(--ink)]">The app</h2>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted)]">
        {install.standalone || install.installed ? <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : null}
        {status}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {!install.standalone && !install.installed ? (
          install.canPrompt ? (
            <button
              type="button"
              onClick={installHere}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Smartphone className="h-4 w-4" />
              Install
            </button>
          ) : (
            <Link
              href="/get"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
            >
              <Smartphone className="h-4 w-4" />
              How to install
            </Link>
          )
        ) : null}
        <button
          type="button"
          onClick={share}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--quiet)] px-4 text-sm font-semibold text-[var(--ink)] transition hover:brightness-95"
        >
          <Share2 className="h-4 w-4" />
          Share with classmates
        </button>
      </div>
    </section>
  );
}
