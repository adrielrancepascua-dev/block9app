"use client";

import { useCallback, useEffect, useState } from "react";
import { db, Query, subscribe } from "@/utils/appwrite";
import { loadProfiles } from "@/utils/profiles";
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

/** True when the table isn't there, so the feature hides itself instead of erroring. */
export const isMissingTable = (error: { code?: number; type?: string } | null) =>
  Boolean(error && (error.code === 404 || error.type === "table_not_found"));

type AnnouncementRow = { body: string; author_id: string; expires_at: string | null };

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
    const { data, error } = await db.list<AnnouncementRow>("announcements", [
      Query.or([Query.isNull("expires_at"), Query.greaterThan("expires_at", new Date().toISOString())]),
      Query.orderDesc("$createdAt"),
      Query.limit(3),
    ]);
    if (isMissingTable(error)) {
      setAvailable(false);
      return;
    }
    if (error) return;
    setAvailable(true);
    const people = await loadProfiles(data.map((row) => row.author_id));
    setItems(
      data.map((row) => ({
        id: row.id,
        body: row.body,
        authorId: row.author_id,
        authorName: people.get(row.author_id)?.name?.trim() || "Class rep",
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      })),
    );
  }, [userId]);

  useEffect(() => {
    const id = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(id);
  }, [refresh]);

  useVisibleInterval(() => void refresh(), 120_000, Boolean(userId));

  useEffect(() => {
    if (!userId || !available) return;
    return subscribe("announcements", () => void refresh());
  }, [userId, available, refresh]);

  const post = useCallback(
    async (body: string, expiresAt: string | null) => {
      if (!userId) return false;
      const { error } = await db.create("announcements", { body: body.trim(), author_id: userId, expires_at: expiresAt });
      if (error) return false;
      await refresh();
      return true;
    },
    [userId, refresh]
  );

  const remove = useCallback(async (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    const { error } = await db.remove("announcements", id);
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
