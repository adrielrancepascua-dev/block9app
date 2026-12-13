"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { db, ownerOnly, pairId, Query, subscribe } from "@/utils/appwrite";
import { loadProfiles } from "@/utils/profiles";

export type AttendanceStatus = "going" | "absent";

export interface Attendee {
  userId: string;
  status: AttendanceStatus;
  name: string;
  avatarUrl: string | null;
}

// "late" was an old choice; count anyone who picked it as going.
type AttendanceRow = { schedule_id: string; user_id: string; status: AttendanceStatus | "late" };

/** RSVPs are for a whole school day, stored under this key in the attendance table's schedule_id column. */
export const dayRsvpKey = (dateKey: string) => `day-${dateKey}`;

/** Who's going on each day key in `scheduleIds`, plus a one-tap way to set your own status. */
export function useAttendance(scheduleIds: string[], userId: string | undefined) {
  const [byClass, setByClass] = useState<Record<string, Attendee[]>>({});
  const key = useMemo(() => [...new Set(scheduleIds)].sort().join(","), [scheduleIds]);

  const refresh = useCallback(async () => {
    const ids = key ? key.split(",") : [];
    if (!ids.length || !userId) return;
    const { data, error } = await db.list<AttendanceRow>("attendance", [
      Query.equal("schedule_id", ids),
      Query.limit(500),
    ]);
    if (error) return;
    const people = await loadProfiles(data.map((row) => row.user_id));
    const next: Record<string, Attendee[]> = {};
    for (const row of data) {
      const profile = people.get(row.user_id);
      (next[row.schedule_id] ??= []).push({
        userId: row.user_id,
        status: row.status === "late" ? "going" : row.status,
        name: profile?.name?.trim() || "Classmate",
        avatarUrl: profile?.avatar_url ?? null,
      });
    }
    setByClass(next);
  }, [key, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Live updates when classmates tap a status. Debounced so a burst is one fetch.
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = subscribe("attendance", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 400);
    });
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [userId, refresh]);

  const setMine = useCallback(
    async (scheduleId: string, status: AttendanceStatus, me: { name: string; avatarUrl: string | null }) => {
      if (!userId) return false;
      const previous = byClass;
      setByClass((current) => {
        const others = (current[scheduleId] ?? []).filter((item) => item.userId !== userId);
        return { ...current, [scheduleId]: [...others, { userId, status, name: me.name, avatarUrl: me.avatarUrl }] };
      });
      const { error } = await db.upsert(
        "attendance",
        await pairId(userId, scheduleId),
        { user_id: userId, schedule_id: scheduleId, status },
        ownerOnly(userId),
      );
      if (error) {
        setByClass(previous);
        return false;
      }
      return true;
    },
    [byClass, userId]
  );

  return { byClass, setMine, refresh };
}
