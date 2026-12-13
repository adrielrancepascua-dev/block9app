"use client";

import { Pencil } from "lucide-react";
import type { Schedule } from "@/utils/schedule-cache";
import { classEnd, formatTime } from "@/utils/time";

/** Today's classes as a vertical timeline: done ones fade, the live one glows. */
export default function Timeline({
  items,
  now,
  highlightId,
  canManage,
  onEdit,
}: {
  items: Schedule[];
  now: Date;
  highlightId: string | null;
  canManage: boolean;
  onEdit: (item: Schedule) => void;
}) {
  const t = now.getTime();
  return (
    <ol className="relative">
      {items.map((item, index) => {
        const start = new Date(item.start_time).getTime();
        const end = classEnd(item);
        const past = t >= end;
        const live = t >= start && t < end;
        const last = index === items.length - 1;
        return (
          <li key={item.id} className={`relative flex gap-3 ${past ? "opacity-50" : ""}`}>
            <div className="w-[4.25rem] shrink-0 pt-3 text-right tabular-nums">
              <p className="text-xs font-semibold text-[var(--ink)]">{formatTime(item.start_time)}</p>
              {item.end_time ? <p className="text-[11px] text-[var(--muted)]">{formatTime(item.end_time)}</p> : null}
            </div>
            <div className="relative flex w-3 shrink-0 flex-col items-center" aria-hidden="true">
              <span
                className={`mt-4 h-3 w-3 rounded-full ring-4 ring-[var(--surface)] ${
                  live ? "bg-emerald-500" : past ? "bg-[var(--line)]" : item.id === highlightId ? "bg-[var(--accent)]" : "bg-[var(--accent-soft)] ring-[var(--surface)]"
                } ${!live && !past && item.id !== highlightId ? "border-2 border-[var(--accent-text)]" : ""}`}
              />
              {!last ? <span className="w-px flex-1 bg-[var(--line)]" /> : null}
            </div>
            <div className={`min-w-0 flex-1 ${last ? "" : "pb-3"}`}>
              <div
                className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 ${
                  live ? "bg-emerald-500/10 ring-1 ring-emerald-500/30" : item.id === highlightId ? "bg-[var(--accent-soft)]" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.subject}</p>
                  <p className="truncate text-sm text-[var(--muted)]">{item.room || "Room not set"}</p>
                </div>
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    aria-label={`Edit ${item.subject}`}
                    className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
