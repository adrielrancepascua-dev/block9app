"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/utils/supabase";

export type AttendanceStatus = "going" | "late" | "absent";

export interface Attendee {
  userId: string;
  status: AttendanceStatus;
  name: string;
  avatarUrl: string | null;
}

type Row = {
  schedule_id: string;
  user_id: string;
  status: AttendanceStatus;
  profiles: { name?: string; avatar_url?: string | null } | { name?: string; avatar_url?: string | null }[] | null;
};

/** Who's going to each class in `scheduleIds`, plus a one-tap way to set your own status. */
export function useAttendance(scheduleIds: string[], userId: string | undefined) {
  const [byClass, setByClass] = useState<Record<string, Attendee[]>>({});
  const key = useMemo(() => [...new Set(scheduleIds)].sort().join(","), [scheduleIds]);

  const refresh = useCallback(async () => {
    const ids = key ? key.split(",") : [];
    if (!ids.length || !userId) return;
    const { data, error } = await supabase
      .from("attendance")
      .select("schedule_id, user_id, status, profiles(name, avatar_url)")
      .in("schedule_id", ids);
    if (error) return;
    const next: Record<string, Attendee[]> = {};
    for (const row of (data ?? []) as Row[]) {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      (next[row.schedule_id] ??= []).push({
        userId: row.user_id,
        status: row.status,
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
    const channel = supabase
      .channel("today_attendance")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance" }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void refresh(), 400);
      })
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void channel.unsubscribe();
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
      const { error } = await supabase
        .from("attendance")
        .upsert({ user_id: userId, schedule_id: scheduleId, status }, { onConflict: "user_id,schedule_id" });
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
