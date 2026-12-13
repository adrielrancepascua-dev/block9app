"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Clock3, Loader2, Plus } from "lucide-react";
import { useAuth } from "@/context/SupabaseAuthContext";
import ProfileLayout from "@/components/ProfileLayout";
import AdminPanel from "@/components/AdminPanel";
import DayClassSheet, { type SheetPhase } from "@/components/DayClassSheet";
import { supabase } from "@/utils/supabase";
import { formatTime } from "@/utils/time";
import { toast } from "sonner";
import AppLoading from "@/components/AppLoading";

interface Schedule {
  id: string;
  subject: string;
  room: string;
  start_time: string;
  end_time: string | null;
}

interface DayCell {
  key: string;
  date: Date;
  inCurrentMonth: boolean;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const REFRESH_MS = 60_000;

const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const buildMonthGrid = (year: number, month: number): DayCell[] => {
  const gridStart = new Date(year, month, 1);
  gridStart.setDate(1 - gridStart.getDay());

  return Array.from({ length: 42 }, (_, i) => {
    const day = new Date(gridStart);
    day.setDate(gridStart.getDate() + i);
    return { key: toDateKey(day), date: day, inCurrentMonth: day.getMonth() === month };
  });
};

const dayLabel = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

/** What's happening today, for the summary chip under the greeting. */
function todayStatus(classes: Schedule[], now: Date) {
  const t = now.getTime();
  for (const item of classes) {
    const start = new Date(item.start_time).getTime();
    const end = item.end_time ? new Date(item.end_time).getTime() : start + 60 * 60_000;
    if (t >= start && t < end) return { tone: "now" as const, item, text: item.end_time ? `until ${formatTime(item.end_time)}` : `since ${formatTime(item.start_time)}` };
    if (t < start) return { tone: "next" as const, item, text: formatTime(item.start_time) };
  }
  return { tone: classes.length ? ("done" as const) : ("free" as const), item: null, text: "" };
}

export default function Home() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const isAdmin = profile?.role === "admin";

  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [sheetPhase, setSheetPhase] = useState<SheetPhase>("closed");
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
  const [overlayReady, setOverlayReady] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [view, setView] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth(), dir: 0 };
  });

  useEffect(() => setOverlayReady(true), []);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  const fetchSchedules = useCallback(async () => {
    setIsFetching(true);
    try {
      const { data, error } = await supabase
        .from("schedules")
        .select("id, subject, room, start_time, end_time")
        .order("start_time", { ascending: true });
      if (error) throw error;
      setSchedules(data || []);
      setFetchError(null);
    } catch (err: unknown) {
      console.error("Error fetching schedules:", err instanceof Error ? err.message : err);
      setFetchError("Couldn't refresh the schedule. Retrying automatically.");
    } finally {
      setIsFetching(false);
      setHasLoaded(true);
    }
  }, []);

  // Load once, then keep fresh while the app is visible. Hidden tabs don't poll.
  useEffect(() => {
    if (!user) return;
    void fetchSchedules();

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const refresh = () => {
      setNow(new Date());
      void fetchSchedules();
    };
    const start = () => {
      if (intervalId === null) intervalId = setInterval(refresh, REFRESH_MS);
    };
    const stop = () => {
      if (intervalId !== null) clearInterval(intervalId);
      intervalId = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refresh();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", refresh);
    };
  }, [user, fetchSchedules]);

  const monthGrid = useMemo(() => buildMonthGrid(view.year, view.month), [view.year, view.month]);

  const schedulesByDay = useMemo(() => {
    const grouped: Record<string, Schedule[]> = {};
    for (const schedule of schedules) {
      const d = new Date(schedule.start_time);
      if (Number.isNaN(d.getTime())) continue;
      (grouped[toDateKey(d)] ??= []).push(schedule);
    }
    for (const list of Object.values(grouped)) {
      list.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    }
    return grouped;
  }, [schedules]);

  const todayKey = toDateKey(now);
  const todayClasses = schedulesByDay[todayKey];
  const status = useMemo(() => todayStatus(todayClasses ?? [], now), [todayClasses, now]);

  const monthClassCount = useMemo(
    () =>
      monthGrid.reduce((sum, cell) => (cell.inCurrentMonth ? sum + (schedulesByDay[cell.key]?.length ?? 0) : sum), 0),
    [monthGrid, schedulesByDay]
  );

  const monthName = new Date(view.year, view.month, 1).toLocaleDateString(undefined, { month: "long" });
  const isCurrentMonth = view.year === now.getFullYear() && view.month === now.getMonth();

  const shiftMonth = useCallback((delta: number) => {
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth(), dir: delta };
    });
  }, []);

  const goToToday = () => {
    const d = new Date();
    setView((v) => ({ year: d.getFullYear(), month: d.getMonth(), dir: v.year * 12 + v.month > d.getFullYear() * 12 + d.getMonth() ? -1 : 1 }));
  };

  // Horizontal swipe on the grid changes month. A swipe swallows the click that follows it.
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);
  const onTouchStart = (event: React.TouchEvent) => {
    const t = event.touches[0];
    swipeRef.current = { x: t.clientX, y: t.clientY };
    swipedRef.current = false;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swipedRef.current = true;
      window.setTimeout(() => (swipedRef.current = false), 350);
      shiftMonth(dx < 0 ? 1 : -1);
    }
  };

  const selectedDate = useMemo(() => {
    if (!selectedKey) return null;
    const [y, m, d] = selectedKey.split("-").map(Number);
    return new Date(y, m - 1, d);
  }, [selectedKey]);

  const openDay = (key: string) => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    setSelectedKey(key);
    setSheetPhase("peek");
  };

  const openComposer = (schedule: Schedule | null) => {
    setEditingSchedule(schedule);
    setComposerOpen(true);
  };

  const closeComposer = () => {
    setComposerOpen(false);
    setEditingSchedule(null);
  };

  const removeSchedule = async (scheduleId: string) => {
    const { error } = await supabase.from("schedules").delete().eq("id", scheduleId);
    if (error) {
      toast.error("Couldn't delete that class.");
      return;
    }
    setSchedules((current) => current.filter((item) => item.id !== scheduleId));
    toast.success("Class deleted.");
  };

  if (loading || !user) return <AppLoading />;

  const firstName = profile?.name?.trim();

  return (
    <ProfileLayout fill containerClassName="max-w-6xl">
      <div className="flex min-h-0 w-full flex-1 flex-col">
        <header className="mb-3 flex items-end justify-between gap-3 px-4 pt-3 md:mb-4 md:px-0 md:pt-0">
          <div className="min-w-0 text-white [text-shadow:0_1px_12px_rgba(7,17,31,0.6)]">
            <p className="text-xs font-semibold tracking-wide text-white/80 uppercase">{dayLabel(now)}</p>
            <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight sm:text-3xl" aria-busy={firstName ? undefined : true}>
              {firstName ? (
                <>Hi, {firstName}</>
              ) : (
                <span className="inline-block h-8 w-44 rounded-lg bg-white/20 align-middle motion-safe:animate-pulse" aria-hidden="true" />
              )}
            </h1>
          </div>

          {isAdmin ? (
            <button
              type="button"
              onClick={() => openComposer(null)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] pr-4 pl-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(7,17,31,0.3)] transition hover:bg-[var(--accent-hover)] active:scale-[0.97]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
              Add class
            </button>
          ) : null}
        </header>

        {hasLoaded ? (
          <button
            type="button"
            onClick={() => openDay(todayKey)}
            className="mx-4 mb-3 flex min-h-11 items-center gap-2.5 self-start rounded-full border border-white/25 bg-[rgba(9,20,38,0.45)] py-2 pr-4 pl-3 text-left text-sm text-white shadow-[0_8px_24px_rgba(7,17,31,0.18)] backdrop-blur-md transition hover:bg-[rgba(9,20,38,0.55)] active:scale-[0.98] md:mx-0"
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                status.tone === "now" ? "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.25)]" : status.tone === "next" ? "bg-sky-300" : "bg-white/50"
              }`}
              aria-hidden="true"
            />
            {status.item ? (
              <span className="min-w-0 truncate">
                <span className="text-white/70">{status.tone === "now" ? "Now" : "Up next"} · </span>
                <span className="font-semibold">{status.item.subject}</span>
                <span className="text-white/70">
                  {" "}
                  · {status.text}
                  {status.item.room ? ` · ${status.item.room}` : ""}
                </span>
              </span>
            ) : (
              <span className="font-medium">{status.tone === "done" ? "Done for today" : "No classes today"}</span>
            )}
          </button>
        ) : null}

        {fetchError ? (
          <p role="status" className="mx-4 mb-3 rounded-xl border border-amber-300/60 bg-amber-50/95 px-3 py-2 text-sm text-amber-900 md:mx-0">
            {fetchError}
          </p>
        ) : null}

        <section
          aria-label="Class calendar"
          className="flex min-h-0 flex-1 flex-col rounded-t-[1.75rem] border border-b-0 border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] px-3 pt-4 pb-2 shadow-[0_-16px_40px_rgba(7,17,31,0.2)] backdrop-blur-xl sm:px-5 md:rounded-[1.6rem] md:border-b md:pb-4"
        >
          <div className="mb-2 flex items-center gap-2 px-1">
            <h2 className="flex min-w-0 flex-1 items-baseline gap-2 text-xl font-semibold tracking-tight text-[var(--ink)]" aria-live="polite">
              <span className="truncate">{monthName}</span>
              <span className="font-normal text-[var(--muted)]">{view.year}</span>
              {isFetching && !hasLoaded ? (
                <Loader2 className="h-4 w-4 animate-spin self-center text-[var(--muted)]" aria-label="Loading classes" />
              ) : null}
            </h2>
            {!isCurrentMonth ? (
              <button
                type="button"
                onClick={goToToday}
                className="min-h-9 rounded-full bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-text)] transition hover:brightness-95"
              >
                Today
              </button>
            ) : null}
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink)] transition hover:bg-[var(--quiet)] active:scale-95"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink)] transition hover:bg-[var(--quiet)] active:scale-95"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7" aria-hidden="true">
            {WEEKDAYS.map((weekday) => (
              <div key={weekday} className="pb-1.5 text-center text-[11px] font-semibold tracking-wide text-[var(--muted)] uppercase md:pb-2 md:text-xs">
                {weekday}
              </div>
            ))}
          </div>

          <div
            key={`${view.year}-${view.month}`}
            className="animate-month grid min-h-0 flex-1 touch-pan-y grid-cols-7 grid-rows-6"
            style={{ "--slide-from": `${view.dir * 18}px` } as React.CSSProperties}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            {monthGrid.map((cell) => {
              const daySchedules = schedulesByDay[cell.key];
              const count = daySchedules?.length ?? 0;
              const isToday = cell.key === todayKey;
              const selected = selectedKey === cell.key && sheetPhase !== "closed";
              const day = cell.date.getDate();

              return (
                <button
                  type="button"
                  key={cell.key}
                  onClick={() => openDay(cell.key)}
                  aria-label={`${dayLabel(cell.date)}${count ? `, ${count} class${count === 1 ? "" : "es"}` : ""}`}
                  aria-current={isToday ? "date" : undefined}
                  className={`group flex h-full min-h-0 flex-col items-center justify-center gap-1 rounded-xl ${
                    cell.inCurrentMonth ? "" : "opacity-35"
                  }`}
                >
                  <span
                    className={`flex aspect-square h-[clamp(2.1rem,5.4vh,3.1rem)] items-center justify-center rounded-full text-[clamp(0.85rem,1.9vh,1.15rem)] font-semibold tabular-nums transition ${
                      isToday
                        ? "bg-[var(--accent)] text-white shadow-[0_4px_12px_rgba(29,79,145,0.35)]"
                        : count
                          ? "bg-[var(--accent-soft)] text-[var(--accent-text)] group-hover:brightness-95"
                          : "text-[var(--ink)] group-hover:bg-[var(--quiet)]"
                    } ${selected ? "ring-2 ring-[var(--accent-text)] ring-offset-2 ring-offset-[var(--surface)]" : ""}`}
                  >
                    {day}
                  </span>
                  <span className="flex h-1 items-center gap-0.5" aria-hidden="true">
                    {daySchedules?.slice(0, 3).map((schedule) => (
                      <span key={schedule.id} className="h-1 w-1 rounded-full bg-[var(--accent-text)]" />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="flex min-h-6 items-center justify-center gap-1.5 pt-1 text-xs text-[var(--muted)]">
            {hasLoaded ? (
              monthClassCount ? (
                <>
                  <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                  {monthClassCount} class{monthClassCount === 1 ? "" : "es"} in {monthName}
                </>
              ) : (
                `No classes in ${monthName}`
              )
            ) : null}
          </p>
        </section>
      </div>

      {overlayReady && selectedKey && selectedDate
        ? createPortal(
            <DayClassSheet
              phase={sheetPhase}
              dateLabel={selectedKey === todayKey ? `Today, ${selectedDate.toLocaleDateString(undefined, { month: "long", day: "numeric" })}` : dayLabel(selectedDate)}
              classes={schedulesByDay[selectedKey] ?? []}
              now={now}
              onClose={() => setSheetPhase("closed")}
              onExpand={() => setSheetPhase("expanded")}
              onCollapse={() => setSheetPhase("peek")}
              canManage={isAdmin}
              onEdit={(item) => {
                setSheetPhase("closed");
                openComposer(item);
              }}
              onDelete={(item) => void removeSchedule(item.id)}
            />,
            document.body
          )
        : null}

      {overlayReady && composerOpen
        ? createPortal(
            <div className="fixed inset-0 z-[80] flex items-end justify-center overflow-hidden bg-[#07111f]/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center sm:p-6">
              <button type="button" className="absolute inset-0" aria-label="Close the class form" onClick={closeComposer} />
              <div
                role="dialog"
                aria-modal="true"
                className="relative z-10 flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-[1.6rem] border border-[var(--line)] bg-[var(--surface)] shadow-[0_24px_60px_rgba(7,17,31,0.35)]"
              >
                <div className="min-h-0 overflow-y-auto overscroll-contain">
                  <AdminPanel
                    key={editingSchedule?.id ?? "new"}
                    schedule={editingSchedule}
                    onClose={closeComposer}
                    onCreated={() => {
                      closeComposer();
                      void fetchSchedules();
                    }}
                  />
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </ProfileLayout>
  );
}
