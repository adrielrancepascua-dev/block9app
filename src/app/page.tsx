"use client";

import { signedOutPath } from "@/utils/auth-entry";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Megaphone, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import AdminPanel from "@/components/AdminPanel";
import AppLoading from "@/components/AppLoading";
import ChromeTint from "@/components/ChromeTint";
import DayClassSheet, { type SheetPhase } from "@/components/DayClassSheet";
import Announcements, { AnnouncementComposer } from "@/components/today/Announcements";
import MonthCalendar from "@/components/today/MonthCalendar";
import NextUpCard from "@/components/today/NextUpCard";
import Timeline from "@/components/today/Timeline";
import WeekStrip from "@/components/today/WeekStrip";
import Tour from "@/components/Tour";
import { markTourDone, needsTour, todayTourSteps } from "@/utils/tour";
import { CLASS_PHOTO } from "@/utils/brand";
import { readCachedSchedules, writeCachedSchedules, type Schedule } from "@/utils/schedule-cache";
import { db, Query } from "@/utils/appwrite";
import { classEnd, fromDateKey, greeting, relativeDay, toDateKey } from "@/utils/time";
import { useAnnouncements } from "@/utils/use-announcements";
import { dayRsvpKey, useAttendance, type AttendanceStatus } from "@/utils/use-attendance";
import { useVisibleInterval } from "@/utils/use-visible-interval";

const REFRESH_MS = 60_000;
const TICK_MS = 30_000;

function Section({ title, action, tour, children }: { title: string; action?: React.ReactNode; tour?: string; children: React.ReactNode }) {
  return (
    <section data-tour={tour} className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-wide text-[var(--muted)] uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your schedule">
      <div className="rounded-[1.75rem] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-raised)]">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton mt-4 h-8 w-3/4" />
        <div className="skeleton mt-3 h-4 w-1/2" />
        <div className="mt-6 grid grid-cols-3 gap-2">
          <div className="skeleton h-11" />
          <div className="skeleton h-11" />
          <div className="skeleton h-11" />
        </div>
      </div>
      <div className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="skeleton h-3 w-16" />
        <div className="skeleton mt-4 h-12 w-full" />
        <div className="skeleton mt-2 h-12 w-full" />
      </div>
    </div>
  );
}

export default function Today() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const isAdmin = profile?.role === "admin";

  // Start from the last schedule we saw so the screen is useful before the network answers.
  // Safe to read during the first render: auth is still loading then, so the loader shows on server and client alike.
  const [schedules, setSchedules] = useState<Schedule[]>(() => readCachedSchedules() ?? []);
  const [hasData, setHasData] = useState(() => readCachedSchedules() !== null);
  const [fetchError, setFetchError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [sheetPhase, setSheetPhase] = useState<SheetPhase>("closed");
  const [composer, setComposer] = useState<{ open: boolean; schedule: Schedule | null }>({ open: false, schedule: null });
  const [showMonth, setShowMonth] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [touring, setTouring] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!loading && !user) router.replace(signedOutPath());
  }, [user, loading, router]);

  const fetchSchedules = useCallback(async () => {
    const { data, error } = await db.listAll<Omit<Schedule, "id">>("schedules", [Query.orderAsc("start_time")]);
    if (error) {
      console.error("Error fetching schedules:", error.message);
      setFetchError(true);
      return;
    }
    const next: Schedule[] = data.map(({ id, subject, room, start_time, end_time }) => ({ id, subject, room, start_time, end_time }));
    setSchedules(next);
    writeCachedSchedules(next);
    setHasData(true);
    setFetchError(false);
  }, []);

  useEffect(() => {
    if (!user) return;
    const id = window.setTimeout(() => void fetchSchedules(), 0);
    return () => window.clearTimeout(id);
  }, [user, fetchSchedules]);

  useVisibleInterval(() => void fetchSchedules(), REFRESH_MS, Boolean(user));
  // The countdown ticks on its own clock so it stays honest between fetches.
  useVisibleInterval(() => setNow(new Date()), TICK_MS);

  const schedulesByDay = useMemo(() => {
    const grouped: Record<string, Schedule[]> = {};
    for (const s of schedules) {
      const d = new Date(s.start_time);
      if (Number.isNaN(d.getTime())) continue;
      (grouped[toDateKey(d)] ??= []).push(s);
    }
    for (const list of Object.values(grouped)) {
      list.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    }
    return grouped;
  }, [schedules]);

  const todayKey = toDateKey(now);
  const todays = useMemo(() => schedulesByDay[todayKey] ?? [], [schedulesByDay, todayKey]);

  // The class to show big: the one happening now, else the next one, today or later.
  const nextUp = useMemo(() => {
    const t = now.getTime();
    return schedules.find((s) => classEnd(s) > t) ?? null;
  }, [schedules, now]);

  // When the next class is on a later day, show that whole day too, so "2 classes tomorrow" isn't hidden in the week strip.
  const nextDayKey = nextUp ? toDateKey(new Date(nextUp.start_time)) : null;
  const nextDay = useMemo(
    () => (nextDayKey && nextDayKey !== todayKey ? schedulesByDay[nextDayKey] ?? [] : []),
    [nextDayKey, todayKey, schedulesByDay]
  );

  // One answer covers the whole day of the next class.
  const rsvpKey = nextDayKey ? dayRsvpKey(nextDayKey) : null;
  const attendanceIds = useMemo(() => (rsvpKey ? [rsvpKey] : []), [rsvpKey]);
  const { byClass, setMine } = useAttendance(attendanceIds, user?.id);
  const announcements = useAnnouncements(user?.id);

  // First-run walkthrough: once the schedule is on screen, for people who finished sign-up. "/?tour=1" replays it.
  const userId = user?.id;
  const ready = Boolean(userId && hasData && profile?.name_confirmed === true);
  useEffect(() => {
    if (!ready || !userId) return;
    let cancelled = false;
    const replay = new URLSearchParams(window.location.search).get("tour") === "1";
    const timer = window.setTimeout(async () => {
      if (replay) window.history.replaceState(null, "", "/");
      if (replay || (await needsTour(userId))) {
        if (!cancelled) setTouring(true);
      }
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, userId]);

  const onSetStatus = async (status: AttendanceStatus) => {
    if (!rsvpKey) return;
    const ok = await setMine(rsvpKey, status, { name: profile?.name?.trim() || "You", avatarUrl: profile?.avatar_url ?? null });
    if (!ok) toast.error("Couldn't save that. Try again.");
  };

  const openDay = (key: string) => {
    setSelectedKey(key);
    setSheetPhase("peek");
  };

  const openComposer = (schedule: Schedule | null) => setComposer({ open: true, schedule });
  const closeComposer = () => setComposer({ open: false, schedule: null });

  const removeSchedule = async (id: string) => {
    const { error } = await db.remove("schedules", id);
    if (error) {
      toast.error("Couldn't delete that class.");
      return false;
    }
    setSchedules((current) => {
      const next = current.filter((s) => s.id !== id);
      writeCachedSchedules(next);
      return next;
    });
    toast.success("Class deleted.");
    return true;
  };

  if (loading || !user) return <AppLoading />;

  const firstName = profile?.name?.trim().split(" ")[0];
  const heroPhoto = profile?.custom_bg_url || CLASS_PHOTO;
  const doneToday = todays.length > 0 && todays.every((s) => classEnd(s) <= now.getTime());
  const showSkeleton = !hasData;

  const plural = (n: number) => `${n} class${n === 1 ? "" : "es"}`;
  const nextDayDate = nextDay[0] ? new Date(nextDay[0].start_time) : null;
  const nextDayLabel = !nextDayDate
    ? ""
    : relativeDay(nextDayDate, now) === "Tomorrow"
      ? "tomorrow"
      : `on ${nextDayDate.toLocaleDateString(undefined, { weekday: "long" })}`;
  const laterNote = nextDay.length ? ` · ${nextDay.length} ${nextDayLabel}` : "";
  const summary = !hasData
    ? " "
    : todays.length === 0
      ? `No classes today${laterNote}`
      : doneToday
        ? `You're done for today${laterNote}`
        : `${plural(todays.length)} today`;

  return (
    <div className="relative min-h-[100dvh] bg-[var(--background)] text-[var(--ink)]">
      <ChromeTint source="#0d1726" />

      {/* Hero: the class photo, fading into the page */}
      <div className="absolute inset-x-0 top-0 h-[17rem] overflow-hidden md:h-[15rem]" aria-hidden="true">
        <div className="absolute inset-0 bg-cover bg-[center_35%]" style={{ backgroundImage: `url('${heroPhoto}')` }} />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(9,17,30,0.72)_0%,rgba(9,17,30,0.35)_45%,var(--background)_100%)]" />
      </div>

      <main className="relative mx-auto w-full max-w-6xl px-4 pt-[max(calc(env(safe-area-inset-top)+1.25rem),var(--install-prompt-bottom,0px))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pt-[max(2rem,var(--install-prompt-inset,0px))] md:pb-12">
        <header data-tour="greeting" className="flex items-start justify-between gap-3 text-white [text-shadow:0_1px_12px_rgba(7,17,31,0.5)]">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white/80">
              {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
            </p>
            <h1 className="mt-1 truncate text-[1.85rem] font-semibold leading-tight tracking-tight sm:text-4xl">
              {greeting(now)}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="mt-1 text-sm text-white/85">{summary}</p>
          </div>
          {isAdmin ? (
            <div data-tour="admin-actions" className="flex shrink-0 gap-2">
            {announcements.available ? (
              <button
                type="button"
                onClick={() => setAnnouncing(true)}
                aria-label="Post an announcement"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95"
              >
                <Megaphone className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openComposer(null)}
              aria-label="Add a class"
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 sm:pr-4"
            >
              <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
              <span className="hidden sm:inline">Add class</span>
            </button>
            </div>
          ) : null}
        </header>

        {fetchError && hasData ? (
          <p role="status" className="mt-4 inline-block rounded-full bg-amber-500/90 px-3 py-1 text-xs font-semibold text-white">
            Offline. Showing your last saved schedule.
          </p>
        ) : null}

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-4">
            <Announcements
              items={announcements.visible}
              canManage={isAdmin}
              onDismiss={announcements.dismiss}
              onRemove={(id) => {
                void announcements.remove(id).then((ok) => {
                  if (!ok) toast.error("Couldn't delete that announcement.");
                });
              }}
            />
            {showSkeleton ? (
              <TodaySkeleton />
            ) : !hasData ? null : (
              <>
                {nextUp ? (
                  <NextUpCard
                    key={nextUp.id}
                    item={nextUp}
                    now={now}
                    attendees={(rsvpKey && byClass[rsvpKey]) || []}
                    classesThatDay={(nextDayKey && schedulesByDay[nextDayKey]?.length) || 1}
                    myId={user.id}
                    onSetStatus={onSetStatus}
                    canManage={isAdmin}
                    onEdit={() => openComposer(nextUp)}
                  />
                ) : (
                  <article data-tour="next-up" className="animate-rise rounded-[1.75rem] border border-[var(--line)] bg-[var(--surface)] p-6 text-center shadow-[var(--shadow-raised)]">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
                      <Sparkles className="h-6 w-6" />
                    </span>
                    <h2 className="mt-3 text-lg font-semibold">Nothing coming up</h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {isAdmin ? "Add the next class and everyone sees it here." : "When the class rep adds a class, it shows up here."}
                    </p>
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => openComposer(null)}
                        className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
                      >
                        <Plus className="h-4 w-4" /> Add a class
                      </button>
                    ) : null}
                  </article>
                )}

                {todays.length > 0 && !(todays.length === 1 && todays[0].id === nextUp?.id) ? (
                  <Section title="Today" tour="day-list">
                    <Timeline
                      items={todays}
                      now={now}
                      highlightId={nextUp?.id ?? null}
                      canManage={isAdmin}
                      onEdit={openComposer}
                    />
                  </Section>
                ) : null}

                {nextDay.length > 1 ? (
                  <Section title={relativeDay(new Date(nextDay[0].start_time), now)} tour="day-list">
                    <Timeline
                      items={nextDay}
                      now={now}
                      highlightId={nextUp?.id ?? null}
                      canManage={isAdmin}
                      onEdit={openComposer}
                    />
                  </Section>
                ) : null}
              </>
            )}

            <Section
              title="This week"
              tour="week"
              action={
                <button
                  type="button"
                  onClick={() => setShowMonth((v) => !v)}
                  aria-expanded={showMonth}
                  className="flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent-soft)] lg:hidden"
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  Month
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showMonth ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
              }
            >
              <WeekStrip start={now} schedulesByDay={schedulesByDay} selectedKey={sheetPhase !== "closed" ? selectedKey : null} onOpenDay={openDay} />
              {showMonth ? (
                <div className="animate-rise mt-4 border-t border-[var(--line)] pt-4 lg:hidden">
                  <MonthCalendar
                    schedulesByDay={schedulesByDay}
                    todayKey={todayKey}
                    selectedKey={sheetPhase !== "closed" ? selectedKey : null}
                    onOpenDay={openDay}
                  />
                </div>
              ) : null}
            </Section>
          </div>

          <aside className="hidden lg:block">
            <Section title="Calendar">
              <MonthCalendar
                schedulesByDay={schedulesByDay}
                todayKey={todayKey}
                selectedKey={sheetPhase !== "closed" ? selectedKey : null}
                onOpenDay={openDay}
              />
            </Section>
          </aside>
        </div>
      </main>

      {mounted && selectedKey
        ? createPortal(
            <DayClassSheet
              phase={sheetPhase}
              dateLabel={`${relativeDay(fromDateKey(selectedKey), now) === "Today" ? "Today, " : ""}${fromDateKey(selectedKey).toLocaleDateString(undefined, {
                weekday: relativeDay(fromDateKey(selectedKey), now) === "Today" ? undefined : "long",
                month: "long",
                day: "numeric",
              })}`}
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

      {mounted && touring ? (
        <Tour
          steps={todayTourSteps({ firstName: profile?.name?.trim().split(" ")[0], isAdmin })}
          onClose={() => {
            setTouring(false);
            void markTourDone(user.id);
          }}
        />
      ) : null}

      {mounted && announcing ? (
        <AnnouncementComposer
          onClose={() => setAnnouncing(false)}
          onPost={async (body, expiresAt) => {
            const ok = await announcements.post(body, expiresAt);
            if (ok) toast.success("Posted. Everyone sees it on Today.");
            return ok;
          }}
        />
      ) : null}

      {mounted && composer.open
        ? createPortal(
            <div className="fixed inset-0 z-[80] flex items-end justify-center overflow-hidden bg-[#07111f]/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center sm:p-6">
              <button type="button" className="absolute inset-0" aria-label="Close the class form" onClick={closeComposer} />
              <div
                role="dialog"
                aria-modal="true"
                className="relative z-10 flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-[1.6rem] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-raised)]"
              >
                <div className="min-h-0 overflow-y-auto overscroll-contain">
                  <AdminPanel
                    key={composer.schedule?.id ?? "new"}
                    schedule={composer.schedule}
                    onClose={closeComposer}
                    onDelete={
                      composer.schedule
                        ? async () => {
                            const ok = await removeSchedule(composer.schedule!.id);
                            if (ok) closeComposer();
                            return ok;
                          }
                        : undefined
                    }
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
    </div>
  );
}
