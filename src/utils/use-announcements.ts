"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/utils/supabase";
import { useVisibleInterval } from "@/utils/use-visible-interval";

export interface Announcement {
  id: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  expiresAt: string | null;
}

const DISMISSED_KEY = "block9-dismissed-announcements";

/** True when the table isn't there yet (migration not run), so the feature hides itself. */
export const isMissingTable = (error: { code?: string; message?: string } | null) =>
  Boolean(error && (error.code === "42P01" || error.code === "PGRST205" || /could not find the table/i.test(error.message ?? "")));

function readDismissed(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function useAnnouncements(userId: string | undefined) {
  const [items, setItems] = useState<Announcement[]>([]);
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>(() => (typeof window === "undefined" ? [] : readDismissed()));

  const refresh = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from("announcements")
      .select("id, body, author_id, created_at, expires_at, profiles(name)")
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("created_at", { ascending: false })
      .limit(3);
    if (isMissingTable(error)) {
      setAvailable(false);
      return;
    }
    if (error) return;
    setAvailable(true);
    setItems(
      (data ?? []).map((row) => {
        const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
        return {
          id: row.id,
          body: row.body,
          authorId: row.author_id,
          authorName: (profile as { name?: string } | null)?.name?.trim() || "Class rep",
          createdAt: row.created_at,
          expiresAt: row.expires_at,
        };
      })
    );
  }, [userId]);

  useEffect(() => {
    const id = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(id);
  }, [refresh]);

  useVisibleInterval(() => void refresh(), 120_000, Boolean(userId));

  useEffect(() => {
    if (!userId || !available) return;
    const channel = supabase
      .channel("today_announcements")
      .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, () => void refresh())
      .subscribe();
    return () => {
      void channel.unsubscribe();
    };
  }, [userId, available, refresh]);

  const post = useCallback(
    async (body: string, expiresAt: string | null) => {
      if (!userId) return false;
      const { error } = await supabase.from("announcements").insert({ body: body.trim(), author_id: userId, expires_at: expiresAt });
      if (error) return false;
      await refresh();
      return true;
    },
    [userId, refresh]
  );

  const remove = useCallback(async (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    const { error } = await supabase.from("announcements").delete().eq("id", id);
    return !error;
  }, []);

  /** Students hide an announcement on their own device. */
  const dismiss = useCallback((id: string) => {
    setDismissed((current) => {
      const next = [...current, id].slice(-50);
      try {
        localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  return {
    available,
    items,
    visible: items.filter((item) => !dismissed.includes(item.id)),
    post,
    remove,
    dismiss,
  };
}
