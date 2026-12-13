"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { db, Query, subscribe } from "@/utils/appwrite";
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
    const since = (area: "chat" | "wall") => [
      Query.greaterThan("$createdAt", getLastSeen(area)),
      Query.notEqual("author_id", userId),
    ];
    const [chatRes, wallRes] = await Promise.all([
      db.count("chat_messages", since("chat")),
      db.count("freedom_wall", since("wall")),
    ]);
    if (chatRes.data !== null) setChat(chatRes.data);
    if (wallRes.data !== null) setWall(wallRes.data);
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
    return subscribe<{ author_id?: string }>(["chat_messages", "freedom_wall"], ({ type, table, row }) => {
      if (type !== "create" || row.author_id === userId) return;
      if (table === "chat_messages") {
        if (window.location.pathname.startsWith("/chat")) markSeen("chat");
        else setChat((count) => count + 1);
      } else {
        if (window.location.pathname.startsWith("/freedom-wall")) markSeen("wall");
        else setWall((count) => count + 1);
      }
    });
  }, [userId]);

  return { chat: onChat ? 0 : chat, wall: onWall ? 0 : wall };
}
