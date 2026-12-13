"use client";

import { useState } from "react";
import { Check, ChevronDown, Clock3, MapPin, Pencil, X } from "lucide-react";
import type { Schedule } from "@/utils/schedule-cache";
import type { Attendee, AttendanceStatus } from "@/utils/use-attendance";
import { classEnd, durationLabel, formatSpan, formatTime, relativeDay } from "@/utils/time";

const STATUS: Record<AttendanceStatus, { label: string; icon: typeof Check; on: string; word: string }> = {
  going: { label: "Going", icon: Check, on: "bg-emerald-600 text-white shadow-[0_4px_12px_rgba(5,150,105,0.35)]", word: "going" },
  absent: { label: "Can't go", icon: X, on: "bg-rose-600 text-white shadow-[0_4px_12px_rgba(225,29,72,0.3)]", word: "can't go" },
};

export function AvatarStack({ people, max = 5, size = 28 }: { people: Attendee[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center" aria-hidden="true">
      {shown.map((person, index) => (
        <span
          key={person.userId}
          className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--quiet)] text-[10px] font-semibold text-[var(--muted)] ring-2 ring-[var(--surface)]"
          style={{ width: size, height: size, marginLeft: index ? -size * 0.3 : 0 }}
        >
          {person.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={person.avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            person.name.charAt(0).toUpperCase()
          )}
        </span>
      ))}
      {extra > 0 ? (
        <span
          className="flex shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[10px] font-bold text-[var(--accent-text)] ring-2 ring-[var(--surface)]"
          style={{ width: size, height: size, marginLeft: -size * 0.3 }}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

function whoIsGoing(going: Attendee[], answered: number, myId: string | undefined) {
  const others = going.filter((p) => p.userId !== myId);
  const meToo = going.length !== others.length;
  if (!going.length) {
    return answered ? `${answered} answered, no one going yet` : "No one has answered yet. Be the first.";
  }
  const first = (meToo ? ["You"] : []).concat(others.slice(0, meToo ? 1 : 2).map((p) => p.name.split(" ")[0]));
  const rest = going.length - first.length;
  if (rest > 0) return `${first.join(", ")} and ${rest} other${rest === 1 ? "" : "s"} are going`;
  if (first.length === 1) return first[0] === "You" ? "You're going" : `${first[0]} is going`;
  return `${first.join(" and ")} are going`;
}

export default function NextUpCard({
  item,
  now,
  attendees,
  myId,
  onSetStatus,
  canManage,
  onEdit,
  classesThatDay = 1,
}: {
  item: Schedule;
  now: Date;
  attendees: Attendee[];
  myId: string | undefined;
  onSetStatus: (status: AttendanceStatus) => void;
  canManage: boolean;
  onEdit: () => void;
  /** How many classes are on this day; the RSVP covers all of them. */
  classesThatDay?: number;
}) {
  const [showList, setShowList] = useState(false);
  const start = new Date(item.start_time).getTime();
  const end = classEnd(item);
  const t = now.getTime();
  const live = t >= start && t < end;
  const sameDay = new Date(item.start_time).toDateString() === now.toDateString();
  const progress = live ? Math.min(1, (t - start) / (end - start)) : 0;

  const eyebrow = live ? "Happening now" : sameDay ? "Next up" : relativeDay(new Date(item.start_time), now);
  const timing = live
    ? `Ends in ${durationLabel(end - t)}`
    : sameDay
      ? `Starts in ${durationLabel(start - t)}`
      : `Starts ${formatTime(item.start_time)}`;

  const dayName = relativeDay(new Date(item.start_time), now);
  const dayWord =
    dayName === "Today" || dayName === "Tomorrow"
      ? dayName.toLowerCase()
      : `on ${new Date(item.start_time).toLocaleDateString(undefined, { weekday: "long" })}`;
  const mine = attendees.find((p) => p.userId === myId)?.status ?? null;
  const going = attendees.filter((p) => p.status === "going");
  const groups = (["going", "absent"] as AttendanceStatus[]).map((status) => ({
    status,
    people: attendees.filter((p) => p.status === status),
  }));

  return (
    <article
      data-tour="next-up"
      aria-label={`${eyebrow}: ${item.subject}`}
      className="animate-rise overflow-hidden rounded-[1.75rem] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-raised)]"
    >
      <div className="relative p-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <p
            className={`flex items-center gap-2 text-xs font-bold tracking-wide uppercase ${
              live ? "text-[var(--success)]" : "text-[var(--accent-text)]"
            }`}
          >
            {live ? (
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            ) : null}
            {eyebrow}
          </p>
          <span className="rounded-full bg-[var(--quiet)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] tabular-nums">{timing}</span>
        </div>

        <div className="mt-3 flex items-start justify-between gap-3">
          <h2 className="text-[1.75rem] font-semibold leading-[1.1] tracking-tight text-balance">{item.subject}</h2>
          {canManage ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${item.subject}`}
              className="-mt-1 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          <span className="flex items-center gap-1.5 font-semibold">
            <MapPin className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            {item.room || "Room not set"}
          </span>
          <span className="flex items-center gap-1.5 text-[var(--muted)] tabular-nums">
            <Clock3 className="h-4 w-4" aria-hidden="true" />
            {formatSpan(item.start_time, item.end_time)}
          </span>
        </div>

        {live ? (
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--quiet)]" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Class progress">
            <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-1000" style={{ width: `${progress * 100}%` }} />
          </div>
        ) : null}
      </div>

      <div data-tour="rsvp" className="border-t border-[var(--line)] bg-[var(--card)] px-5 pt-4 pb-5">
        <p id={`rsvp-${item.id}`} className="mb-2.5 text-xs font-semibold text-[var(--muted)]">
          {mine ? `Your answer for ${dayWord}` : `Going to class ${dayWord}?`}
          {classesThatDay > 1 ? <span className="font-normal"> · all {classesThatDay} classes</span> : null}
        </p>
        <div role="radiogroup" aria-labelledby={`rsvp-${item.id}`} className="grid grid-cols-2 gap-2">
          {(Object.keys(STATUS) as AttendanceStatus[]).map((status) => {
            const meta = STATUS[status];
            const Icon = meta.icon;
            const on = mine === status;
            return (
              <button
                key={status}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onSetStatus(status)}
                className={`flex min-h-11 items-center justify-center gap-1.5 rounded-2xl text-sm font-semibold transition active:scale-[0.96] ${
                  on ? meta.on : "border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--quiet)]"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                {meta.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowList((v) => !v)}
          aria-expanded={showList}
          disabled={!attendees.length}
          className="mt-4 flex w-full items-center gap-3 text-left disabled:cursor-default"
        >
          {going.length ? <AvatarStack people={going} /> : null}
          <span className="min-w-0 flex-1 text-sm text-[var(--muted)]">{whoIsGoing(going, attendees.length, myId)}</span>
          {attendees.length ? (
            <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${showList ? "rotate-180" : ""}`} aria-hidden="true" />
          ) : null}
        </button>

        {showList ? (
          <div className="animate-rise mt-3 space-y-3 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
            {groups
              .filter((g) => g.people.length)
              .map((group) => (
                <div key={group.status}>
                  <p className="text-xs font-semibold text-[var(--muted)]">
                    {STATUS[group.status].label} · {group.people.length}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed">
                    {group.people.map((p) => (p.userId === myId ? "You" : p.name)).join(", ")}
                  </p>
                </div>
              ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
