"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/SupabaseAuthContext";
import { supabase } from "@/utils/supabase";
import { useVisibleInterval } from "@/utils/use-visible-interval";
import { getLastSeen, markSeen } from "@/utils/last-seen";
import { createPortal } from "react-dom";
import { motion, type PanInfo } from "framer-motion";
import {
  ArrowDown,
  Check,
  Copy,
  ImageIcon,
  Loader2,
  MessageCircleMore,
  Pencil,
  RefreshCw,
  Reply,
  SendHorizonal,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

interface ChatMessage {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
  authorName: string;
  authorAvatarUrl: string | null;
  replyToId: string | null;
  editedAt: string | null;
  optimistic?: boolean;
}

interface ChatRoomMeta {
  id: string;
  name: string;
  subtitle: string | null;
  avatarUrl: string | null;
  updatedAt: string | null;
}

const DEFAULT_ROOM_META: ChatRoomMeta = {
  id: "global",
  name: "Community Chat",
  subtitle: null,
  avatarUrl: null,
  updatedAt: null,
};

const MESSAGE_LIMIT = 200;
const MAX_MESSAGE_LENGTH = 500;
const REPLY_SWIPE_THRESHOLD = 72;
const LONG_PRESS_MS = 420;

const sortMessages = (messages: ChatMessage[]) =>
  [...messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

const dedupeById = (messages: ChatMessage[]) => {
  const byId = new Map<string, ChatMessage>();
  messages.forEach((message) => {
    byId.set(message.id, message);
  });
  return Array.from(byId.values());
};

const formatMessageTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const GROUP_GAP_MS = 5 * 60_000;

/** Consecutive messages from one person, a few minutes apart, render as one group. */
const sameGroup = (a: ChatMessage, b: ChatMessage) =>
  a.authorId === b.authorId &&
  Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) < GROUP_GAP_MS;

const formatDayLabel = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown day";

  const today = new Date();
  const dateOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diffDays = Math.round((todayOnly - dateOnly) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
};

const extractProfileName = (profiles: unknown): string | null => {
  if (!profiles) return null;

  if (Array.isArray(profiles)) {
    const candidate = profiles[0] as { name?: string } | undefined;
    return candidate?.name?.trim() || null;
  }

  const candidate = profiles as { name?: string };
  return candidate?.name?.trim() || null;
};

const extractProfileAvatar = (profiles: unknown): string | null => {
  if (!profiles) return null;

  if (Array.isArray(profiles)) {
    const candidate = profiles[0] as { avatar_url?: string | null } | undefined;
    return candidate?.avatar_url || null;
  }

  const candidate = profiles as { avatar_url?: string | null };
  return candidate?.avatar_url || null;
};

const getInitials = (name: string) => {
  const trimmed = name.trim();
  if (!trimmed) return "S";
  const parts = trimmed.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const shortPreview = (text: string, length = 72) => {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= length) return normalized;
  return `${normalized.slice(0, length)}...`;
};

const mapRoomRow = (row: any): ChatRoomMeta => ({
  id: row?.id || "global",
  name: (row?.name || DEFAULT_ROOM_META.name).trim() || DEFAULT_ROOM_META.name,
  subtitle: row?.subtitle?.trim() || null,
  avatarUrl: row?.avatar_url || null,
  updatedAt: row?.updated_at || null,
});

export default function ChatRoom() {
  const { user, profile } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Where you left off, read once before this visit marks everything seen.
  const [seenBefore] = useState(() => (typeof window === "undefined" ? null : getLastSeen("chat")));
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isChatAvailable, setIsChatAvailable] = useState(true);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [replyToMessageId, setReplyToMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null);

  const [roomMeta, setRoomMeta] = useState<ChatRoomMeta>(DEFAULT_ROOM_META);
  const [isRoomSettingsAvailable, setIsRoomSettingsAvailable] = useState(true);
  const [isRoomSettingsOpen, setIsRoomSettingsOpen] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState("");
  const [roomSubtitleDraft, setRoomSubtitleDraft] = useState("");
  const [roomAvatarUrlDraft, setRoomAvatarUrlDraft] = useState("");
  const [roomAvatarFile, setRoomAvatarFile] = useState<File | null>(null);
  const [roomAvatarPreviewUrl, setRoomAvatarPreviewUrl] = useState<string | null>(null);
  const [isSavingRoomSettings, setIsSavingRoomSettings] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<HTMLTextAreaElement | null>(null);
  const isAtBottomRef = useRef(true);
  const profileNameCacheRef = useRef<Record<string, string>>({});
  const profileAvatarCacheRef = useRef<Record<string, string>>({});
  const longPressTimerRef = useRef<number | null>(null);

  const myDisplayName = useMemo(() => {
    return profile?.name?.trim() || user?.email?.split("@")[0] || "You";
  }, [profile?.name, user?.email]);

  const participantCount = useMemo(() => {
    return new Set(messages.map((message) => message.authorId)).size;
  }, [messages]);

  const messageMap = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    messages.forEach((message) => {
      map.set(message.id, message);
    });
    return map;
  }, [messages]);

  const roomSubtitleText =
    roomMeta.subtitle?.trim() ||
    `${participantCount} participant${participantCount === 1 ? "" : "s"}`;

  const roomAvatarForDisplay = roomMeta.avatarUrl || null;
  const roomAvatarForEditor = roomAvatarPreviewUrl || roomAvatarUrlDraft.trim() || roomMeta.avatarUrl || "";

  const firstUnreadId = useMemo(() => {
    if (!seenBefore) return null;
    const since = new Date(seenBefore).getTime();
    return messages.find((m) => m.authorId !== user?.id && new Date(m.createdAt).getTime() > since)?.id ?? null;
  }, [messages, seenBefore, user?.id]);

  const replyToMessage = replyToMessageId ? messageMap.get(replyToMessageId) || null : null;
  const editingMessage = editingMessageId ? messageMap.get(editingMessageId) || null : null;

  useEffect(() => {
    isAtBottomRef.current = isAtBottom;
  }, [isAtBottom]);

  // Mark chat as read while it's open, and once more on the way out.
  useEffect(() => {
    markSeen("chat");
    return () => markSeen("chat");
  }, [messages.length]);

  // Grow the composer with its text, up to its max height.
  useEffect(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const clearLongPressTimer = () => {
    if (!longPressTimerRef.current) return;
    window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  };

  const releaseRoomAvatarPreview = (url: string | null) => {
    if (url) {
      URL.revokeObjectURL(url);
    }
  };

  const clearRoomAvatarSelection = () => {
    setRoomAvatarFile(null);
    releaseRoomAvatarPreview(roomAvatarPreviewUrl);
    setRoomAvatarPreviewUrl(null);
  };

  useEffect(() => {
    return () => {
      clearLongPressTimer();
      releaseRoomAvatarPreview(roomAvatarPreviewUrl);
    };
  }, [roomAvatarPreviewUrl]);

  const scrollToBottom = (behavior: ScrollBehavior = "auto") => {
    const list = listRef.current;
    if (!list) return;

    list.scrollTo({
      top: list.scrollHeight,
      behavior,
    });
  };

  const handleListScroll = () => {
    const list = listRef.current;
    if (!list) return;

    const remainingDistance = list.scrollHeight - list.scrollTop - list.clientHeight;
    setIsAtBottom(remainingDistance < 120);
  };

  const toViewMessage = (
    row: {
      id: string;
      author_id: string;
      content: string;
      created_at: string;
      reply_to_id?: string | null;
      edited_at?: string | null;
      profiles?: unknown;
    },
    fallbackName?: string,
    optimistic = false
  ): ChatMessage => {
    const fetchedName = extractProfileName(row.profiles);
    const fetchedAvatarUrl = extractProfileAvatar(row.profiles);
    const cachedName = profileNameCacheRef.current[row.author_id];
    const cachedAvatarUrl = profileAvatarCacheRef.current[row.author_id];
    const computedName = fetchedName || cachedName || fallbackName || "Student";
    const computedAvatarUrl = fetchedAvatarUrl || cachedAvatarUrl || null;

    if (computedName && computedName !== "Student") {
      profileNameCacheRef.current[row.author_id] = computedName;
    }

    if (computedAvatarUrl) {
      profileAvatarCacheRef.current[row.author_id] = computedAvatarUrl;
    }

    return {
      id: row.id,
      authorId: row.author_id,
      content: row.content,
      createdAt: row.created_at,
      authorName: computedName,
      authorAvatarUrl: computedAvatarUrl,
      replyToId: row.reply_to_id ?? null,
      editedAt: row.edited_at ?? null,
      optimistic,
    };
  };

  const fetchMessages = async (showSpinner = true) => {
    if (!user) return;

    try {
      if (showSpinner) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      setError(null);

      const { data, error: fetchError } = await supabase
        .from("chat_messages")
        .select("id, author_id, content, created_at, reply_to_id, edited_at, profiles(name, avatar_url)")
        .order("created_at", { ascending: true })
        .limit(MESSAGE_LIMIT);

      if (fetchError?.code === "42P01") {
        setIsChatAvailable(false);
        setMessages([]);
        return;
      }

      if (fetchError) throw fetchError;

      setIsChatAvailable(true);

      const mapped = (data || []).map((row: any) =>
        toViewMessage(row, row.author_id === user.id ? myDisplayName : undefined)
      );

      setMessages(sortMessages(dedupeById(mapped)));

      window.requestAnimationFrame(() => {
        scrollToBottom(showSpinner ? "auto" : "smooth");
      });
    } catch (err: any) {
      console.error("Error loading chat messages:", err?.message || err);
      setError("Could not load chat right now. Retrying automatically...");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const fetchRoomMeta = async () => {
    if (!user) return;

    try {
      const { data, error: roomError } = await supabase
        .from("chat_rooms")
        .select("id, name, subtitle, avatar_url, updated_at")
        .eq("id", "global")
        .maybeSingle();

      if (roomError?.code === "42P01") {
        setIsRoomSettingsAvailable(false);
        setRoomMeta(DEFAULT_ROOM_META);
        return;
      }

      if (roomError) throw roomError;

      if (data) {
        setRoomMeta(mapRoomRow(data));
        setIsRoomSettingsAvailable(true);
        return;
      }

      const fallbackRow = {
        id: "global",
        name: DEFAULT_ROOM_META.name,
        subtitle: DEFAULT_ROOM_META.subtitle,
        avatar_url: DEFAULT_ROOM_META.avatarUrl,
      };

      const { data: inserted, error: insertError } = await supabase
        .from("chat_rooms")
        .upsert(
          {
            ...fallbackRow,
            updated_at: new Date().toISOString(),
            updated_by: user.id,
          },
          { onConflict: "id" }
        )
        .select("id, name, subtitle, avatar_url, updated_at")
        .single();

      if (insertError?.code === "42P01") {
        setIsRoomSettingsAvailable(false);
        setRoomMeta(DEFAULT_ROOM_META);
        return;
      }

      if (insertError) throw insertError;

      setRoomMeta(mapRoomRow(inserted || fallbackRow));
      setIsRoomSettingsAvailable(true);
    } catch (err: any) {
      console.error("Error loading chat room settings:", err?.message || err);
    }
  };

  const uploadRoomAvatarFile = async (file: File) => {
    if (!user) throw new Error("User not authenticated");

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const safeExtension = extension.replace(/[^a-z0-9]/g, "") || "jpg";
    const randomPart = Math.random().toString(36).slice(2, 9);
    const path = `${user.id}/rooms/${Date.now()}-${randomPart}.${safeExtension}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, file, {
        upsert: false,
        cacheControl: "3600",
        contentType: file.type || undefined,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("chat-media").getPublicUrl(path);
    return data.publicUrl;
  };

  useEffect(() => {
    if (!user) {
      setRoomMeta(DEFAULT_ROOM_META);
      return;
    }

    void fetchRoomMeta();
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;

    void fetchMessages(true);

  }, [user?.id, myDisplayName]);

  useVisibleInterval(
    () => {
      void fetchMessages(false);
      void fetchRoomMeta();
    },
    45000,
    Boolean(user)
  );

  useEffect(() => {
    if (!user) return;

    const messageChannel = supabase
      .channel("chatroom_global_changes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages" },
        async (payload: any) => {
          const incoming = payload.new as {
            id: string;
            author_id: string;
            content: string;
            created_at: string;
            reply_to_id?: string | null;
            edited_at?: string | null;
          };

          if (!incoming?.id) return;

          let authorName =
            incoming.author_id === user.id
              ? myDisplayName
              : profileNameCacheRef.current[incoming.author_id] || "Student";
          let authorAvatarUrl =
            incoming.author_id === user.id
              ? profile?.avatar_url || null
              : profileAvatarCacheRef.current[incoming.author_id] || null;

          if (!profileNameCacheRef.current[incoming.author_id] && incoming.author_id !== user.id) {
            const { data: profileData } = await supabase
              .from("profiles")
              .select("name, avatar_url")
              .eq("user_id", incoming.author_id)
              .single();

            const resolved = profileData?.name?.trim();
            if (resolved) {
              authorName = resolved;
              profileNameCacheRef.current[incoming.author_id] = resolved;
            }

            if (profileData?.avatar_url) {
              authorAvatarUrl = profileData.avatar_url;
              profileAvatarCacheRef.current[incoming.author_id] = profileData.avatar_url;
            }
          }

          const incomingMessage: ChatMessage = {
            id: incoming.id,
            authorId: incoming.author_id,
            content: incoming.content,
            createdAt: incoming.created_at,
            authorName,
            authorAvatarUrl,
            replyToId: incoming.reply_to_id ?? null,
            editedAt: incoming.edited_at ?? null,
          };

          setMessages((prev) => {
            const withoutMatchingOptimistic = prev.filter((message) => {
              if (!message.optimistic) return true;

              const isSameAuthor = message.authorId === incomingMessage.authorId;
              const isSameContent = message.content === incomingMessage.content;
              const isSameReplyTarget = message.replyToId === incomingMessage.replyToId;
              const isCloseTimestamp =
                Math.abs(
                  new Date(message.createdAt).getTime() -
                    new Date(incomingMessage.createdAt).getTime()
                ) < 12000;

              return !(isSameAuthor && isSameContent && isSameReplyTarget && isCloseTimestamp);
            });

            if (withoutMatchingOptimistic.some((message) => message.id === incomingMessage.id)) {
              return withoutMatchingOptimistic;
            }

            return sortMessages(dedupeById([...withoutMatchingOptimistic, incomingMessage]));
          });

          if (isAtBottomRef.current) {
            window.requestAnimationFrame(() => {
              scrollToBottom("smooth");
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "chat_messages" },
        (payload: any) => {
          const updated = payload.new as {
            id: string;
            content: string;
            edited_at: string | null;
            reply_to_id: string | null;
          };

          if (!updated?.id) return;

          setMessages((prev) =>
            prev.map((message) =>
              message.id === updated.id
                ? {
                    ...message,
                    content: updated.content,
                    editedAt: updated.edited_at,
                    replyToId: updated.reply_to_id,
                    optimistic: false,
                  }
                : message
            )
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "chat_messages" },
        (payload: any) => {
          const deletedId = payload.old?.id as string | undefined;
          if (!deletedId) return;

          setMessages((prev) => prev.filter((message) => message.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      messageChannel.unsubscribe();
    };
  }, [user?.id, myDisplayName, profile?.avatar_url]);

  useEffect(() => {
    if (!user || !isRoomSettingsAvailable) return;

    const roomChannel = supabase
      .channel("chatroom_meta_changes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_rooms", filter: "id=eq.global" },
        (payload: any) => {
          setRoomMeta(mapRoomRow(payload.new));
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "chat_rooms", filter: "id=eq.global" },
        (payload: any) => {
          setRoomMeta(mapRoomRow(payload.new));
        }
      )
      .subscribe();

    return () => {
      roomChannel.unsubscribe();
    };
  }, [user?.id, isRoomSettingsAvailable]);

  const openRoomSettings = () => {
    setRoomNameDraft(roomMeta.name || DEFAULT_ROOM_META.name);
    setRoomSubtitleDraft(roomMeta.subtitle || "");
    setRoomAvatarUrlDraft(roomMeta.avatarUrl || "");
    clearRoomAvatarSelection();
    setIsRoomSettingsOpen(true);
  };

  const handleRoomAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }

    clearRoomAvatarSelection();
    setRoomAvatarFile(file);
    setRoomAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleSaveRoomSettings = async () => {
    if (!user) {
      toast.error("User not authenticated.");
      return;
    }

    if (!isRoomSettingsAvailable) {
      toast.error("Chat settings are temporarily unavailable.");
      return;
    }

    const nextRoomName = roomNameDraft.trim() || DEFAULT_ROOM_META.name;
    const nextRoomSubtitle = roomSubtitleDraft.trim() || null;
    let nextAvatarUrl = roomAvatarUrlDraft.trim() || null;

    setIsSavingRoomSettings(true);

    try {
      if (roomAvatarFile) {
        nextAvatarUrl = await uploadRoomAvatarFile(roomAvatarFile);
      }

      const payload = {
        id: "global",
        name: nextRoomName,
        subtitle: nextRoomSubtitle,
        avatar_url: nextAvatarUrl,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      };

      const { data, error: saveError } = await supabase
        .from("chat_rooms")
        .upsert(payload, { onConflict: "id" })
        .select("id, name, subtitle, avatar_url, updated_at")
        .single();

      if (saveError?.code === "42P01") {
        setIsRoomSettingsAvailable(false);
        toast.error("Chat settings are temporarily unavailable.");
        return;
      }

      if (saveError) throw saveError;

      setRoomMeta(mapRoomRow(data || payload));
      clearRoomAvatarSelection();
      setIsRoomSettingsOpen(false);
      toast.success("Chat settings updated.");
    } catch (err: any) {
      console.error("Error saving chat room settings:", err?.message || err);
      if (/bucket|storage|not found/i.test(err?.message || "")) {
        toast.error("Image upload is temporarily unavailable.");
      } else {
        toast.error("Could not update chat settings right now.");
      }
    } finally {
      setIsSavingRoomSettings(false);
    }
  };

  const setReplyTarget = (messageId: string | null) => {
    setReplyToMessageId(messageId);
    setEditingMessageId(null);
    window.requestAnimationFrame(() => {
      draftRef.current?.focus();
    });
  };

  const beginEditingMessage = (message: ChatMessage) => {
    if (message.authorId !== user?.id) return;
    setEditingMessageId(message.id);
    setReplyToMessageId(null);
    setDraft(message.content);
    setActionMessage(null);
    window.requestAnimationFrame(() => {
      if (!draftRef.current) return;
      draftRef.current.focus();
      draftRef.current.setSelectionRange(message.content.length, message.content.length);
    });
  };

  const openActionMenu = (message: ChatMessage) => {
    setActionMessage(message);
  };

  const startLongPress = (message: ChatMessage, enabled: boolean) => {
    if (!enabled) return;
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      openActionMenu(message);
    }, LONG_PRESS_MS);
  };

  const cancelLongPress = () => {
    clearLongPressTimer();
  };

  const handleSwipeToReply = (
    message: ChatMessage,
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.x < REPLY_SWIPE_THRESHOLD) return;
    setReplyTarget(message.id);
  };

  const sendMessage = async () => {
    if (!user || isSending || !isChatAvailable) return;

    const trimmed = draft.trim();
    if (!trimmed) return;

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      toast.error(`Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`);
      return;
    }

    if (editingMessageId) {
      const editingTarget = messageMap.get(editingMessageId);
      if (!editingTarget || editingTarget.authorId !== user.id) {
        toast.error("You can only edit your own messages.");
        setEditingMessageId(null);
        return;
      }

      const editedAt = new Date().toISOString();
      const previousMessages = messages;

      setMessages((prev) =>
        prev.map((message) =>
          message.id === editingMessageId
            ? {
                ...message,
                content: trimmed,
                editedAt,
                optimistic: false,
              }
            : message
        )
      );

      setDraft("");
      setIsSending(true);
      setError(null);

      try {
        const { error: updateError } = await supabase
          .from("chat_messages")
          .update({
            content: trimmed,
            edited_at: editedAt,
          })
          .eq("id", editingMessageId)
          .eq("author_id", user.id);

        if (updateError) throw updateError;
        setEditingMessageId(null);
        toast.success("Message updated.");
      } catch (err: any) {
        console.error("Error editing chat message:", err?.message || err);
        setMessages(previousMessages);
        setDraft(trimmed);
        toast.error("Could not edit that message.");
      } finally {
        setIsSending(false);
      }

      return;
    }

    const optimisticId = `temp-${Date.now()}`;
    const optimisticCreatedAt = new Date().toISOString();
    const nextReplyToId = replyToMessageId;

    const optimisticMessage: ChatMessage = {
      id: optimisticId,
      authorId: user.id,
      content: trimmed,
      createdAt: optimisticCreatedAt,
      authorName: myDisplayName,
      authorAvatarUrl: profile?.avatar_url || null,
      replyToId: nextReplyToId,
      editedAt: null,
      optimistic: true,
    };

    setMessages((prev) => sortMessages(dedupeById([...prev, optimisticMessage])));
    setDraft("");
    setReplyToMessageId(null);
    setIsSending(true);
    setError(null);

    window.requestAnimationFrame(() => {
      scrollToBottom("smooth");
    });

    try {
      const { data, error: insertError } = await supabase
        .from("chat_messages")
        .insert({
          author_id: user.id,
          content: trimmed,
          reply_to_id: nextReplyToId,
        })
        .select("id, author_id, content, created_at, reply_to_id, edited_at")
        .single();

      if (insertError?.code === "42P01") {
        setIsChatAvailable(false);
        setError("Chat is temporarily unavailable right now.");
        setMessages((prev) => prev.filter((message) => message.id !== optimisticId));
        return;
      }

      if (insertError) throw insertError;

      if (data) {
        const confirmed = toViewMessage(data, myDisplayName, false);
        setMessages((prev) => {
          const replaced = prev.map((message) =>
            message.id === optimisticId ? confirmed : message
          );
          return sortMessages(dedupeById(replaced));
        });
      }
    } catch (err: any) {
      console.error("Error sending chat message:", err?.message || err);
      setMessages((prev) => prev.filter((message) => message.id !== optimisticId));
      setDraft(trimmed);
      setReplyToMessageId(nextReplyToId);
      toast.error("Could not send your message. Try again.");
    } finally {
      setIsSending(false);
    }
  };

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleDeleteMessage = async (message: ChatMessage) => {
    if (!user) return;

    const canDelete = message.authorId === user.id || profile?.role === "admin";
    if (!canDelete) return;

    setDeletingId(message.id);
    const previousMessages = messages;
    setActionMessage(null);
    setMessages((prev) => prev.filter((m) => m.id !== message.id));

    if (editingMessageId === message.id) {
      setEditingMessageId(null);
      setDraft("");
    }

    if (replyToMessageId === message.id) {
      setReplyToMessageId(null);
    }

    try {
      const { error: deleteError } = await supabase
        .from("chat_messages")
        .delete()
        .eq("id", message.id);

      if (deleteError) throw deleteError;
      toast.success("Message deleted.");
    } catch (err: any) {
      console.error("Error deleting chat message:", err?.message || err);
      setMessages(previousMessages);
      toast.error("Could not delete that message.");
    } finally {
      setDeletingId(null);
    }
  };

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-[var(--line)] bg-[var(--quiet)] px-3.5 py-2.5 text-base text-[var(--ink)] outline-none placeholder:text-[color-mix(in_srgb,var(--muted)_55%,transparent)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 disabled:opacity-60 sm:text-sm";
  const closeRoomSettings = () => {
    setIsRoomSettingsOpen(false);
    clearRoomAvatarSelection();
  };

  return (
    <div className="flex h-full min-h-0 justify-center">
      <section className="relative flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden border-[var(--line)] bg-[var(--surface)] md:rounded-[1.6rem] md:border md:shadow-[var(--shadow-card)]">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--accent)] text-sm font-semibold text-white">
              {roomAvatarForDisplay ? (
                <img src={roomAvatarForDisplay} alt="" className="h-full w-full object-cover" />
              ) : (
                getInitials(roomMeta.name)
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-[var(--ink)]">{roomMeta.name}</h1>
              <p className="truncate text-xs text-[var(--muted)]">{roomSubtitleText}</p>
            </div>
          </div>

          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                void fetchMessages(false);
                void fetchRoomMeta();
              }}
              disabled={isLoading || isRefreshing || !isChatAvailable}
              aria-label="Refresh messages"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)] disabled:opacity-50"
            >
              <RefreshCw className={`h-[1.1rem] w-[1.1rem] ${isRefreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={openRoomSettings}
              aria-label="Chat settings"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
            >
              <SlidersHorizontal className="h-[1.1rem] w-[1.1rem]" />
            </button>
          </div>
        </header>

        {!isChatAvailable ? (
          <div className="m-4 rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900">
            Chat is temporarily unavailable. Please try again later.
          </div>
        ) : (
          <>
            <div className="relative min-h-0 flex-1">
              <div
                ref={listRef}
                onScroll={handleListScroll}
                className="h-full overflow-y-auto overscroll-contain px-3 py-3 sm:px-5"
              >
                {isLoading ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[var(--muted)]" aria-label="Loading messages" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
                      <MessageCircleMore className="h-7 w-7" />
                    </span>
                    <div>
                      <p className="font-semibold text-[var(--ink)]">No messages yet</p>
                      <p className="mt-0.5 text-sm text-[var(--muted)]">Say hi to the class.</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {messages.map((message, index) => {
                      const previous = messages[index - 1];
                      const next = messages[index + 1];
                      const showDayDivider =
                        !previous || new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
                      const startsGroup = showDayDivider || !sameGroup(previous, message);
                      const endsGroup =
                        !next ||
                        new Date(next.createdAt).toDateString() !== new Date(message.createdAt).toDateString() ||
                        !sameGroup(message, next);

                      const isMine = message.authorId === user?.id;
                      const repliedMessage = message.replyToId ? messageMap.get(message.replyToId) : null;

                      const corner = isMine
                        ? `${startsGroup ? "" : "rounded-tr-md"} ${endsGroup ? "" : "rounded-br-md"}`
                        : `${startsGroup ? "" : "rounded-tl-md"} ${endsGroup ? "" : "rounded-bl-md"}`;

                      return (
                        <React.Fragment key={message.id}>
                          {showDayDivider && (
                            <div className="my-3 flex items-center gap-3 text-[11px] font-semibold tracking-wide text-[var(--muted)] uppercase">
                              <span className="h-px flex-1 bg-[var(--line)]" />
                              {formatDayLabel(message.createdAt)}
                              <span className="h-px flex-1 bg-[var(--line)]" />
                            </div>
                          )}
                          {message.id === firstUnreadId && (
                            <div className="my-3 flex items-center gap-3 text-[11px] font-bold tracking-wide text-[#e5484d] uppercase" role="separator">
                              <span className="h-px flex-1 bg-[#e5484d]/40" />
                              New messages
                              <span className="h-px flex-1 bg-[#e5484d]/40" />
                            </div>
                          )}

                          <div className={`flex items-end gap-2 ${isMine ? "justify-end" : "justify-start"} ${startsGroup ? "mt-2" : "mt-0.5"}`}>
                            {!isMine && (
                              <div className="w-7 shrink-0">
                                {endsGroup ? (
                                  <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-[var(--quiet)] text-[10px] font-semibold text-[var(--muted)] ring-1 ring-[var(--line)]">
                                    {message.authorAvatarUrl ? (
                                      <img src={message.authorAvatarUrl} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                      getInitials(message.authorName)
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            )}

                            <motion.div
                              drag="x"
                              dragDirectionLock
                              dragConstraints={{ left: 0, right: 110 }}
                              dragElastic={0.18}
                              dragMomentum={false}
                              dragSnapToOrigin
                              onDragStart={cancelLongPress}
                              onDragEnd={(event, info) => handleSwipeToReply(message, event, info)}
                              className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${isMine ? "items-end" : "items-start"}`}
                            >
                              {!isMine && startsGroup && (
                                <p className="mb-0.5 ml-3 text-[11px] font-semibold text-[var(--muted)]">{message.authorName}</p>
                              )}

                              <div
                                onContextMenu={(event) => {
                                  event.preventDefault();
                                  openActionMenu(message);
                                }}
                                onPointerDown={() => startLongPress(message, true)}
                                onPointerUp={cancelLongPress}
                                onPointerCancel={cancelLongPress}
                                onPointerLeave={cancelLongPress}
                                title={formatMessageTime(message.createdAt)}
                                className={`select-none rounded-[1.25rem] px-3.5 py-2 sm:select-text ${corner} ${
                                  isMine
                                    ? "bg-[var(--accent)] text-white"
                                    : "bg-[var(--quiet)] text-[var(--ink)] ring-1 ring-[var(--line)]"
                                } ${deletingId === message.id || message.optimistic ? "opacity-60" : ""}`}
                              >
                                {repliedMessage && (
                                  <div
                                    className={`mb-1.5 border-l-2 pl-2 text-xs ${
                                      isMine ? "border-white/60 text-white/80" : "border-[var(--accent-text)] text-[var(--muted)]"
                                    }`}
                                  >
                                    <p className="font-semibold">
                                      {repliedMessage.authorId === user?.id ? "You" : repliedMessage.authorName}
                                    </p>
                                    <p className="line-clamp-2">{shortPreview(repliedMessage.content)}</p>
                                  </div>
                                )}
                                <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-snug">{message.content}</p>
                              </div>

                              {endsGroup ? (
                                <p className={`mt-1 px-2 text-[10px] text-[var(--muted)] tabular-nums ${isMine ? "text-right" : ""}`}>
                                  {message.optimistic ? "Sending…" : formatMessageTime(message.createdAt)}
                                  {message.editedAt ? " · Edited" : ""}
                                </p>
                              ) : message.editedAt ? (
                                <p className="mt-0.5 px-2 text-[10px] text-[var(--muted)]">Edited</p>
                              ) : null}
                            </motion.div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>

              {!isAtBottom && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    scrollToBottom("smooth");
                    setIsAtBottom(true);
                  }}
                  aria-label="Jump to latest message"
                  className="absolute right-4 bottom-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[0_8px_20px_rgba(7,17,31,0.18)] transition hover:bg-[var(--quiet)] active:scale-95"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="border-t border-[var(--line)] px-3 pt-2.5 pb-3 sm:px-4">
              {error && (
                <p role="alert" className="mb-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {error}
                </p>
              )}

              {(editingMessage || replyToMessage) && (
                <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--quiet)] py-2 pr-1 pl-3 text-xs">
                  <span className="h-8 w-0.5 shrink-0 rounded-full bg-[var(--accent-text)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--accent-text)]">
                      {editingMessage
                        ? "Editing message"
                        : `Replying to ${replyToMessage!.authorId === user?.id ? "yourself" : replyToMessage!.authorName}`}
                    </p>
                    <p className="truncate text-[var(--muted)]">{shortPreview((editingMessage || replyToMessage)!.content)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingMessage) {
                        setEditingMessageId(null);
                        setDraft("");
                      } else {
                        setReplyToMessageId(null);
                      }
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)]"
                    aria-label={editingMessage ? "Cancel edit" : "Cancel reply"}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 items-end rounded-[1.4rem] border border-[var(--line)] bg-[var(--quiet)] px-4 transition focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20">
                  <label htmlFor="chat-draft" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="chat-draft"
                    ref={draftRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleDraftKeyDown}
                    placeholder={editingMessage ? "Edit your message" : "Message the class"}
                    maxLength={MAX_MESSAGE_LENGTH}
                    disabled={isSending}
                    enterKeyHint="send"
                    className="max-h-36 min-h-11 w-full resize-none bg-transparent py-2.5 text-base leading-6 text-[var(--ink)] outline-none placeholder:text-[color-mix(in_srgb,var(--muted)_70%,transparent)] disabled:opacity-70 sm:text-[0.9375rem]"
                  />
                  {draft.length > MAX_MESSAGE_LENGTH - 100 ? (
                    <span className="mb-3 ml-2 shrink-0 text-[11px] text-[var(--muted)] tabular-nums">
                      {MAX_MESSAGE_LENGTH - draft.length}
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={isSending || !draft.trim()}
                  aria-label={editingMessage ? "Save edit" : "Send message"}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-40 disabled:active:scale-100"
                >
                  {editingMessage ? <Check className="h-5 w-5" /> : <SendHorizonal className="h-[1.1rem] w-[1.1rem]" />}
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {actionMessage && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#07111f]/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center" onClick={() => setActionMessage(null)}>
          <div
            role="menu"
            className="w-full max-w-sm overflow-hidden rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-[var(--line)] px-4 py-3">
              <p className="text-xs font-semibold text-[var(--muted)]">
                {actionMessage.authorId === user?.id ? "You" : actionMessage.authorName} · {formatMessageTime(actionMessage.createdAt)}
              </p>
              <p className="mt-1 line-clamp-3 text-sm">{actionMessage.content}</p>
            </div>
            <div className="p-1.5">
              {[
                {
                  show: true,
                  label: "Reply",
                  icon: Reply,
                  onClick: () => {
                    setReplyTarget(actionMessage.id);
                    setActionMessage(null);
                  },
                },
                {
                  show: true,
                  label: "Copy text",
                  icon: Copy,
                  onClick: () => {
                    void navigator.clipboard?.writeText(actionMessage.content).then(
                      () => toast.success("Copied."),
                      () => toast.error("Couldn't copy.")
                    );
                    setActionMessage(null);
                  },
                },
                { show: actionMessage.authorId === user?.id, label: "Edit", icon: Pencil, onClick: () => beginEditingMessage(actionMessage) },
                {
                  show: actionMessage.authorId === user?.id || profile?.role === "admin",
                  label: "Delete",
                  icon: Trash2,
                  danger: true,
                  onClick: () => void handleDeleteMessage(actionMessage),
                },
              ]
                .filter((item) => item.show)
                .map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={item.onClick}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition hover:bg-[var(--quiet)] ${
                      item.danger ? "text-[var(--danger)]" : ""
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </button>
                ))}
            </div>
          </div>
        </div>,
        document.body
      )}

      {isRoomSettingsOpen && createPortal(
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-[#07111f]/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center" onClick={closeRoomSettings}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-settings-title"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-[1.6rem] border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="chat-settings-title" className="text-xl font-semibold tracking-tight">
                Chat settings
              </h2>
              <button
                type="button"
                onClick={closeRoomSettings}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)]"
                aria-label="Close chat settings"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!isRoomSettingsAvailable && (
              <div className="mb-3 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Chat settings are temporarily unavailable.
              </div>
            )}

            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--accent)] text-lg font-semibold text-white">
                  {roomAvatarForEditor ? (
                    <img src={roomAvatarForEditor} alt="" className="h-full w-full object-cover" />
                  ) : (
                    getInitials(roomNameDraft || roomMeta.name)
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--quiet)] px-4 text-sm font-semibold transition hover:brightness-95">
                    <ImageIcon className="h-4 w-4" />
                    Upload picture
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleRoomAvatarFileChange}
                      className="hidden"
                      disabled={isSavingRoomSettings || !isRoomSettingsAvailable}
                    />
                  </label>
                  {roomAvatarFile ? (
                    <button
                      type="button"
                      onClick={clearRoomAvatarSelection}
                      disabled={isSavingRoomSettings}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <X className="h-4 w-4" />
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>

              <div>
                <label htmlFor="room-name" className="text-sm font-semibold">
                  Name
                </label>
                <input
                  id="room-name"
                  type="text"
                  value={roomNameDraft}
                  onChange={(event) => setRoomNameDraft(event.target.value)}
                  placeholder="Community Chat"
                  className={inputClass}
                  disabled={isSavingRoomSettings || !isRoomSettingsAvailable}
                />
              </div>

              <div>
                <label htmlFor="room-subtitle" className="text-sm font-semibold">
                  Subtitle
                </label>
                <input
                  id="room-subtitle"
                  type="text"
                  value={roomSubtitleDraft}
                  onChange={(event) => setRoomSubtitleDraft(event.target.value)}
                  placeholder="What this chat is about"
                  className={inputClass}
                  disabled={isSavingRoomSettings || !isRoomSettingsAvailable}
                />
              </div>

              <div>
                <label htmlFor="room-avatar-url" className="text-sm font-semibold">
                  Picture link <span className="font-normal text-[var(--muted)]">(optional)</span>
                </label>
                <input
                  id="room-avatar-url"
                  type="url"
                  value={roomAvatarUrlDraft}
                  onChange={(event) => setRoomAvatarUrlDraft(event.target.value)}
                  placeholder="https://…"
                  className={inputClass}
                  disabled={isSavingRoomSettings || !isRoomSettingsAvailable}
                />
                <p className="mt-1.5 text-xs text-[var(--muted)]">An uploaded picture wins over a link.</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSaveRoomSettings()}
              disabled={isSavingRoomSettings || !isRoomSettingsAvailable}
              className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-50"
            >
              {isSavingRoomSettings ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isSavingRoomSettings ? "Saving" : "Save"}
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
