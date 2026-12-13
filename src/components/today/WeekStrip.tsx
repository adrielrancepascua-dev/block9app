"use client";

import type { Schedule } from "@/utils/schedule-cache";
import { toDateKey } from "@/utils/time";

/** The next seven days at a glance. Tap a day to see its classes. */
export default function WeekStrip({
  start,
  schedulesByDay,
  selectedKey,
  onOpenDay,
}: {
  start: Date;
  schedulesByDay: Record<string, Schedule[]>;
  selectedKey: string | null;
  onOpenDay: (key: string) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { date: d, key: toDateKey(d), today: i === 0 };
  });

  return (
    <div className="-mx-1 grid grid-cols-7 gap-1">
      {days.map((day) => {
        const count = schedulesByDay[day.key]?.length ?? 0;
        const selected = selectedKey === day.key;
        return (
          <button
            key={day.key}
            type="button"
            onClick={() => onOpenDay(day.key)}
            aria-label={`${day.date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}, ${
              count ? `${count} class${count === 1 ? "" : "es"}` : "no classes"
            }`}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2.5 transition active:scale-95 ${
              day.today ? "bg-[var(--accent)] text-white shadow-[0_6px_16px_rgba(29,79,145,0.3)]" : selected ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--quiet)]"
            }`}
          >
            <span className={`text-[10px] font-semibold uppercase ${day.today ? "text-white/80" : "text-[var(--muted)]"}`}>
              {day.today ? "Today" : day.date.toLocaleDateString(undefined, { weekday: "short" })}
            </span>
            <span className="text-lg leading-none font-semibold tabular-nums">{day.date.getDate()}</span>
            <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
              {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                <span key={i} className={`h-1.5 w-1.5 rounded-full ${day.today ? "bg-white" : "bg-[var(--accent-text)]"}`} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
