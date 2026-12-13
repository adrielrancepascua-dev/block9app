"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Schedule } from "@/utils/schedule-cache";
import { toDateKey } from "@/utils/time";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const buildMonthGrid = (year: number, month: number) => {
  const start = new Date(year, month, 1);
  start.setDate(1 - start.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    return { key: toDateKey(day), date: day, inMonth: day.getMonth() === month };
  });
};

export default function MonthCalendar({
  schedulesByDay,
  todayKey,
  selectedKey,
  onOpenDay,
}: {
  schedulesByDay: Record<string, Schedule[]>;
  todayKey: string;
  selectedKey: string | null;
  onOpenDay: (key: string) => void;
}) {
  const [view, setView] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth(), dir: 0 };
  });

  const grid = useMemo(() => buildMonthGrid(view.year, view.month), [view.year, view.month]);
  const monthName = new Date(view.year, view.month, 1).toLocaleDateString(undefined, { month: "long" });
  const [ty, tm] = todayKey.split("-").map(Number);
  const isCurrentMonth = view.year === ty && view.month === tm - 1;

  const shift = useCallback((delta: number) => {
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth(), dir: delta };
    });
  }, []);

  const goToday = () =>
    setView((v) => ({ year: ty, month: tm - 1, dir: v.year * 12 + v.month > ty * 12 + tm - 1 ? -1 : 1 }));

  // Swipe sideways to change month. A swipe swallows the tap that follows it.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const onTouchStart = (e: React.TouchEvent) => {
    swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    swiped.current = false;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true;
      window.setTimeout(() => (swiped.current = false), 350);
      shift(dx < 0 ? 1 : -1);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center gap-1">
        <h3 className="flex min-w-0 flex-1 items-baseline gap-1.5 text-base font-semibold tracking-tight" aria-live="polite">
          <span className="truncate">{monthName}</span>
          <span className="font-normal text-[var(--muted)]">{view.year}</span>
        </h3>
        {!isCurrentMonth ? (
          <button
            type="button"
            onClick={goToday}
            className="min-h-8 rounded-full bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-text)]"
          >
            Today
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="Previous month"
          className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-[var(--quiet)] active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => shift(1)}
          aria-label="Next month"
          className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-[var(--quiet)] active:scale-95"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-7" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <div key={d} className="pb-1 text-center text-[10px] font-semibold tracking-wide text-[var(--muted)] uppercase">
            {d.charAt(0)}
          </div>
        ))}
      </div>

      <div
        key={`${view.year}-${view.month}`}
        className="animate-month grid touch-pan-y grid-cols-7 gap-y-0.5"
        style={{ "--slide-from": `${view.dir * 18}px` } as React.CSSProperties}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {grid.map((cell) => {
          const items = schedulesByDay[cell.key];
          const count = items?.length ?? 0;
          const isToday = cell.key === todayKey;
          const selected = selectedKey === cell.key;
          return (
            <button
              type="button"
              key={cell.key}
              onClick={() => {
                if (swiped.current) return;
                onOpenDay(cell.key);
              }}
              aria-label={`${cell.date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}${
                count ? `, ${count} class${count === 1 ? "" : "es"}` : ""
              }`}
              aria-current={isToday ? "date" : undefined}
              className={`group flex flex-col items-center gap-0.5 py-1 ${cell.inMonth ? "" : "opacity-30"}`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition ${
                  isToday
                    ? "bg-[var(--accent)] text-white"
                    : count
                      ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "group-hover:bg-[var(--quiet)]"
                } ${selected ? "ring-2 ring-[var(--accent-text)] ring-offset-2 ring-offset-[var(--surface)]" : ""}`}
              >
                {cell.date.getDate()}
              </span>
              <span className="flex h-1 gap-0.5" aria-hidden="true">
                {items?.slice(0, 3).map((s) => (
                  <span key={s.id} className="h-1 w-1 rounded-full bg-[var(--accent-text)]" />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
