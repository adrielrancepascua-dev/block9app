"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Megaphone, X } from "lucide-react";
import type { Announcement } from "@/utils/use-announcements";

const timeAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/** Pinned notes from the class rep, above everything else on Today. */
export default function Announcements({
  items,
  canManage,
  onDismiss,
  onRemove,
}: {
  items: Announcement[];
  canManage: boolean;
  onDismiss: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div data-tour="announcements" className="space-y-2.5">
      {items.map((item) => (
        <article
          key={item.id}
          className="animate-rise relative overflow-hidden rounded-[1.5rem] border border-amber-300/50 bg-amber-50 p-4 pl-5 text-amber-950 shadow-[var(--shadow-card)] dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-50"
        >
          <span className="absolute inset-y-0 left-0 w-1.5 bg-amber-400" aria-hidden="true" />
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-400/25 text-amber-700 dark:text-amber-300">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-amber-800/80 dark:text-amber-200/80">
                {item.authorName} · {timeAgo(item.createdAt)}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-[0.95rem] leading-snug font-medium">{item.body}</p>
            </div>
            {canManage ? (
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label="Delete this announcement for everyone"
                title="Delete for everyone"
                className="-mt-1 -mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-amber-800/70 transition hover:bg-amber-400/20 dark:text-amber-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                className="-mt-0.5 shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-400/20 dark:text-amber-200"
              >
                Got it
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

const DURATIONS = [
  { id: "day", label: "Until tomorrow", ms: 24 * 60 * 60 * 1000 },
  { id: "week", label: "1 week", ms: 7 * 24 * 60 * 60 * 1000 },
  { id: "none", label: "Until I remove it", ms: 0 },
] as const;

export function AnnouncementComposer({
  onClose,
  onPost,
}: {
  onClose: () => void;
  onPost: (body: string, expiresAt: string | null) => Promise<boolean>;
}) {
  const [body, setBody] = useState("");
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]["id"]>("day");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    const ms = DURATIONS.find((d) => d.id === duration)?.ms ?? 0;
    const ok = await onPost(body, ms ? new Date(Date.now() + ms).toISOString() : null);
    setSending(false);
    if (ok) onClose();
    else setError("Couldn't post that. Try again.");
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#07111f]/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center">
      <button type="button" className="absolute inset-0" aria-label="Close" onClick={onClose} />
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="announce-title"
        className="relative z-10 w-full max-w-md rounded-[1.75rem] border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--ink)] shadow-[var(--shadow-raised)]"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="announce-title" className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <Megaphone className="h-5 w-5 text-amber-500" aria-hidden="true" />
            Announce to the class
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--quiet)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <label htmlFor="announce-body" className="sr-only">
          Announcement
        </label>
        <textarea
          id="announce-body"
          autoFocus
          rows={4}
          maxLength={500}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="No class tomorrow. Bring your lab gowns on Friday…"
          className="w-full resize-none rounded-2xl border border-[var(--line)] bg-[var(--quiet)] px-4 py-3 text-base outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--accent)]/20"
        />
        <p className="mt-3 text-xs font-bold tracking-wide text-[var(--muted)] uppercase">Show it</p>
        <div role="radiogroup" aria-label="How long to show it" className="mt-2 flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={duration === d.id}
              onClick={() => setDuration(d.id)}
              className={`min-h-9 rounded-full px-3.5 text-sm font-semibold transition ${
                duration === d.id ? "bg-[var(--accent)] text-white" : "border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Post to everyone
        </button>
      </form>
    </div>,
    document.body
  );
}
