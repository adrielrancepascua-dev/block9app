"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/utils/supabase";
import { getLastSeen, markSeen, onSeen } from "@/utils/last-seen";
import { useVisibleInterval } from "@/utils/use-visible-interval";

/**
 * Unread chat messages and new wall notes since this person last looked.
 * Visiting a tab clears its badge. Realtime inserts bump the counts live.
 */
export function useUnread(userId: string | undefined) {
  const pathname = usePathname();
  const [chat, setChat] = useState(0);
  const [wall, setWall] = useState(0);
  const onChat = pathname.startsWith("/chat");
  const onWall = pathname.startsWith("/freedom-wall");

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [chatRes, wallRes] = await Promise.all([
      supabase
        .from("chat_messages")
        .select("id", { count: "exact", head: true })
        .gt("created_at", getLastSeen("chat"))
        .neq("author_id", userId),
      supabase
        .from("freedom_wall")
        .select("id", { count: "exact", head: true })
        .gt("created_at", getLastSeen("wall"))
        .neq("author_id", userId),
    ]);
    if (!chatRes.error) setChat(chatRes.count ?? 0);
    if (!wallRes.error) setWall(wallRes.count ?? 0);
  }, [userId]);

  // Being on the wall means you've seen it. Chat marks itself, so it can show where you left off first.
  useEffect(() => {
    if (onWall) markSeen("wall");
  }, [onWall]);

  useEffect(() => onSeen((area) => (area === "chat" ? setChat(0) : setWall(0))), []);

  useEffect(() => {
    const id = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(id);
  }, [refresh]);

  useVisibleInterval(() => void refresh(), 90_000, Boolean(userId));

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel("nav_unread")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
        const row = payload.new as { author_id?: string };
        if (row.author_id === userId) return;
        if (window.location.pathname.startsWith("/chat")) markSeen("chat");
        else setChat((count) => count + 1);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "freedom_wall" }, (payload) => {
        const row = payload.new as { author_id?: string };
        if (row.author_id === userId) return;
        if (window.location.pathname.startsWith("/freedom-wall")) markSeen("wall");
        else setWall((count) => count + 1);
      })
      .subscribe();
    return () => {
      void channel.unsubscribe();
    };
  }, [userId]);

  return { chat: onChat ? 0 : chat, wall: onWall ? 0 : wall };
}
