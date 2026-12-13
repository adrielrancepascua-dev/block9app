"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/context/SupabaseAuthContext";
import { supabase } from "@/utils/supabase";
import { useVisibleInterval } from "@/utils/use-visible-interval";
import { isMissingTable } from "@/utils/use-announcements";
import { Check, Heart, Loader2, Maximize2, Minus, PenLine, Plus, Trash2, X } from "lucide-react";

interface ProfileData {
  name: string;
  custom_bg_url?: string;
}

interface Post {
  id: string;
  content: string;
  author_id: string;
  author_name: string;
  is_anonymous: boolean;
  created_at: string;
  x_pos: number;
  y_pos: number;
  note_color?: string | null;
  profiles?: ProfileData;
}

interface DragState {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
  moved: boolean;
}

const NOTE_COLORS = ["#ffe56a", "#ffc1cc", "#ffd7b5", "#d7f5c8", "#c9e4ff", "#e4d4ff"];
const CLEAR_VOTE_TARGET = 35;

const timeAgo = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function FreedomWall() {
  const { user, profile } = useAuth();
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [clearVoteCount, setClearVoteCount] = useState(0);
  const [hasVotedToClear, setHasVotedToClear] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [isVoteFeatureAvailable, setIsVoteFeatureAvailable] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [hearts, setHearts] = useState<Record<string, string[]>>({});
  const [heartsAvailable, setHeartsAvailable] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; zoom: number; panX: number; panY: number } | null>(null);
  const panDragRef = useRef<{ pointerId: number; x: number; y: number; originX: number; originY: number } | null>(null);
  const BOARD_MULTIPLIER = 4;
  const MIN_ZOOM = 1 / 4;
  const MAX_ZOOM = 1.6;

  const clearProgress = Math.min(100, (clearVoteCount / CLEAR_VOTE_TARGET) * 100);

  const limitPan = (x: number, y: number, scale: number) => {
    const view = viewportRef.current;
    const span = BOARD_MULTIPLIER * scale;
    if (!view || span <= 1.02) return { x: 0, y: 0 };
    const maxX = (view.clientWidth * (span - 1)) / 2;
    const maxY = (view.clientHeight * (span - 1)) / 2;
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  const applyView = (nextZoom: number, nextPan: { x: number; y: number }) => {
    const scale = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    const limited = limitPan(nextPan.x, nextPan.y, scale);
    zoomRef.current = scale;
    panRef.current = limited;
    setZoom(scale);
    setPan(limited);
  };

  const getAutoPlacement = () => {
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const spot = {
        x: Math.round(10 + Math.random() * 80),
        y: Math.round(10 + Math.random() * 80),
      };
      const crowded = posts.some((post) => Math.hypot(post.x_pos - spot.x, post.y_pos - spot.y) < 7);
      if (!crowded) return spot;
    }
    return {
      x: Math.round(10 + Math.random() * 80),
      y: Math.round(10 + Math.random() * 80),
    };
  };

  const getPostColor = (post: Post) => {
    if (post.note_color) return post.note_color;
    if (post.profiles?.custom_bg_url && post.profiles.custom_bg_url.startsWith("#")) {
      return post.profiles.custom_bg_url;
    }
    const charCode = post.id ? post.id.charCodeAt(post.id.length - 1) || 0 : 0;
    return NOTE_COLORS[charCode % NOTE_COLORS.length];
  };

  const fetchClearVotes = async () => {
    if (!user) {
      setClearVoteCount(0);
      setHasVotedToClear(false);
      setVoteError(null);
      return;
    }

    try {
      const [{ count, error: countError }, { data: myVotes, error: myVotesError }] = await Promise.all([
        supabase.from("freedom_wall_clear_votes").select("user_id", { count: "exact", head: true }),
        supabase.from("freedom_wall_clear_votes").select("user_id").eq("user_id", user.id).limit(1),
      ]);

      if (countError?.code === "42P01" || myVotesError?.code === "42P01") {
        setIsVoteFeatureAvailable(false);
        return;
      }

      if (countError) throw countError;
      if (myVotesError) throw myVotesError;

      setIsVoteFeatureAvailable(true);
      setClearVoteCount(count ?? 0);
      setHasVotedToClear((myVotes?.length ?? 0) > 0);
      setVoteError(null);
    } catch (err: unknown) {
      console.error("Error fetching clear votes:", err);
      setVoteError("Vote status is temporarily unavailable.");
    }
  };

  const fetchPosts = async (showSpinner = true) => {
    try {
      if (showSpinner) setIsLoading(true);
      setError(null);
      const { data, error: fetchError } = await supabase
        .from("freedom_wall")
        .select("*, profiles(name, custom_bg_url)")
        .order("created_at", { ascending: false })
        .limit(100);

      if (fetchError) throw fetchError;

      const dragging = dragRef.current;
      const postsWithAuthors = (data || []).map((post: Post & { profiles?: ProfileData }) => ({
        ...post,
        author_name: post.profiles?.name || "Unknown User",
        x_pos: dragging?.id === post.id ? dragging.x : (post.x_pos ?? Math.floor(Math.random() * 60) + 20),
        y_pos: dragging?.id === post.id ? dragging.y : (post.y_pos ?? Math.floor(Math.random() * 60) + 20),
      }));

      setPosts(postsWithAuthors);
    } catch (err: unknown) {
      console.error("Error fetching posts:", err);
      setError("Failed to load posts");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!user) {
      setPosts([]);
      setClearVoteCount(0);
      setHasVotedToClear(false);
      setIsLoading(false);
      return;
    }

    fetchPosts(true);
    fetchClearVotes();
  }, [user]);

  useVisibleInterval(
    () => {
      if (dragRef.current) return;
      void fetchPosts(false);
      void fetchClearVotes();
    },
    60000,
    Boolean(user)
  );

  useEffect(() => {
    if (!user) return;
    const voteChannel = supabase
      .channel("freedom_wall_clear_vote_changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "freedom_wall_clear_votes" }, () => {
        fetchClearVotes();
      })
      .subscribe();
    return () => {
      voteChannel.unsubscribe();
    };
  }, [user]);

  useEffect(() => {
    const channel = supabase
      .channel("freedom_wall_changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "freedom_wall" }, async (payload) => {
        const newPost = payload.new as Post;
        const { data: profileData } = await supabase
          .from("profiles")
          .select("name, custom_bg_url")
          .eq("user_id", newPost.author_id)
          .single();

        const postWithAuthor: Post = {
          ...newPost,
          author_name: profileData?.name || "Unknown User",
          x_pos: newPost.x_pos ?? Math.floor(Math.random() * 60) + 20,
          y_pos: newPost.y_pos ?? Math.floor(Math.random() * 60) + 20,
          profiles: profileData || undefined,
        };

        setPosts((prev) => (prev.some((post) => post.id === newPost.id) ? prev : [postWithAuthor, ...prev]));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "freedom_wall" }, (payload) => {
        const oldId = (payload.old as { id?: string }).id;
        setPosts((prev) => prev.filter((post) => post.id !== oldId));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "freedom_wall" }, (payload) => {
        const updatedPost = payload.new as Post;
        if (dragRef.current?.id === updatedPost.id) return;
        setPosts((prev) =>
          prev.map((post) =>
            post.id === updatedPost.id
              ? {
                  ...post,
                  x_pos: updatedPost.x_pos ?? post.x_pos,
                  y_pos: updatedPost.y_pos ?? post.y_pos,
                  content: updatedPost.content ?? post.content,
                  is_anonymous: updatedPost.is_anonymous ?? post.is_anonymous,
                }
              : post
          )
        );
      })
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, []);

  // Hearts: who liked each note. Hidden until the reactions table exists.
  const postIdsKey = posts
    .map((post) => post.id)
    .filter((id) => !id.startsWith("temp-"))
    .sort()
    .join(",");

  const fetchHearts = async (idsKey: string) => {
    if (!idsKey || !user) return;
    const { data, error: heartsError } = await supabase
      .from("freedom_wall_reactions")
      .select("post_id, user_id")
      .in("post_id", idsKey.split(","));
    if (isMissingTable(heartsError)) {
      setHeartsAvailable(false);
      return;
    }
    if (heartsError) return;
    const next: Record<string, string[]> = {};
    for (const row of data ?? []) (next[row.post_id] ??= []).push(row.user_id);
    setHearts(next);
    setHeartsAvailable(true);
  };

  useEffect(() => {
    const id = window.setTimeout(() => void fetchHearts(postIdsKey), 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postIdsKey, user?.id]);

  useEffect(() => {
    if (!user || !heartsAvailable) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel("freedom_wall_hearts")
      .on("postgres_changes", { event: "*", schema: "public", table: "freedom_wall_reactions" }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void fetchHearts(postIdsKey), 400);
      })
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void channel.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, heartsAvailable, postIdsKey]);

  const toggleHeart = async (postId: string) => {
    if (!user || postId.startsWith("temp-")) return;
    const had = (hearts[postId] ?? []).includes(user.id);
    const previous = hearts;
    setHearts((current) => ({
      ...current,
      [postId]: had ? (current[postId] ?? []).filter((id) => id !== user.id) : [...(current[postId] ?? []), user.id],
    }));
    const { error: heartError } = had
      ? await supabase.from("freedom_wall_reactions").delete().eq("post_id", postId).eq("user_id", user.id)
      : await supabase.from("freedom_wall_reactions").insert({ post_id: postId, user_id: user.id });
    if (heartError) setHearts(previous);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim() || !user) {
      setError("Please write something before posting");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const currentContent = content.trim();
    const currentIsAnonymous = isAnonymous;
    const createdAt = new Date().toISOString();
    const optimisticId = `temp-${Date.now()}`;
    const { x: placedX, y: placedY } = getAutoPlacement();

    const optimisticPost: Post = {
      id: optimisticId,
      content: currentContent,
      author_id: user.id,
      author_name: profile?.name || "You",
      is_anonymous: currentIsAnonymous,
      created_at: createdAt,
      note_color: noteColor,
      x_pos: placedX,
      y_pos: placedY,
    };

    setPosts((prev) => [optimisticPost, ...prev]);
    setContent("");
    setIsAnonymous(false);
    setComposerOpen(false);

    try {
      const { data, error: insertError } = await supabase
        .from("freedom_wall")
        .insert({
          content: currentContent,
          author_id: user.id,
          is_anonymous: currentIsAnonymous,
          note_color: noteColor,
          created_at: createdAt,
          x_pos: placedX,
          y_pos: placedY,
        })
        .select()
        .single();

      if (insertError) throw insertError;
      if (data) {
        setPosts((prev) => prev.map((post) => (post.id === optimisticId ? { ...post, id: data.id } : post)));
      }
    } catch (err: unknown) {
      console.error("Error posting:", err);
      setError("Failed to post. Please try again.");
      setContent(currentContent);
      setIsAnonymous(currentIsAnonymous);
      setComposerOpen(true);
      setPosts((prev) => prev.filter((post) => post.id !== optimisticId));
    } finally {
      setIsSubmitting(false);
    }
  };

  const moveDrag = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    const board = boardRef.current;
    if (!drag || !board) return;
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = ((clientX - drag.startX) / rect.width) * 100;
    const dy = ((clientY - drag.startY) / rect.height) * 100;
    if (Math.hypot(clientX - drag.startX, clientY - drag.startY) > 8) drag.moved = true;
    drag.x = clamp(drag.originX + dx, 12, 88);
    drag.y = clamp(drag.originY + dy, 14, 86);
    setPosts((prev) => prev.map((post) => (post.id === drag.id ? { ...post, x_pos: drag.x, y_pos: drag.y } : post)));
  };

  const finishDrag = async () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDraggingId(null);
    if (!drag || !drag.moved || drag.id.startsWith("temp-")) return;

    const next = { x: Math.round(drag.x), y: Math.round(drag.y) };
    setPosts((prev) => prev.map((post) => (post.id === drag.id ? { ...post, x_pos: next.x, y_pos: next.y } : post)));

    const { error: updateError } = await supabase.from("freedom_wall").update({ x_pos: next.x, y_pos: next.y }).eq("id", drag.id);
    if (updateError) {
      setPosts((prev) =>
        prev.map((post) => (post.id === drag.id ? { ...post, x_pos: drag.originX, y_pos: drag.originY } : post))
      );
      setError("Could not save note position right now.");
    }
  };

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-note-card='true'], [data-zoom-control='true'], [data-board-ui='true']")) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size >= 2) {
      const points = [...pointersRef.current.values()];
      pinchRef.current = {
        dist: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1,
        zoom: zoomRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      panDragRef.current = null;
      return;
    }
    if (zoomRef.current > MIN_ZOOM + 0.02) {
      panDragRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        originX: panRef.current.x,
        originY: panRef.current.y,
      };
    }
  };

  const onBoardPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const points = [...pointersRef.current.values()];
      const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1;
      applyView(pinchRef.current.zoom * (dist / pinchRef.current.dist), {
        x: pinchRef.current.panX,
        y: pinchRef.current.panY,
      });
      return;
    }
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    applyView(zoomRef.current, {
      x: drag.originX + event.clientX - drag.x,
      y: drag.originY + event.clientY - drag.y,
    });
  };

  const onBoardPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (panDragRef.current?.pointerId === event.pointerId) panDragRef.current = null;
    if (pointersRef.current.size < 2) pinchRef.current = null;
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const next = zoomRef.current * (event.deltaY < 0 ? 1.08 : 0.92);
      applyView(next, panRef.current);
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  const onNotePointerDown = (event: React.PointerEvent<HTMLButtonElement>, post: Post) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id: post.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: post.x_pos,
      originY: post.y_pos,
      x: post.x_pos,
      y: post.y_pos,
      moved: false,
    };
    setDraggingId(post.id);
  };

  const onNotePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    moveDrag(event.clientX, event.clientY);
  };

  const onNotePointerUp = (event: React.PointerEvent<HTMLButtonElement>, post: Post) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    const moved = dragRef.current.moved;
    void finishDrag();
    if (!moved) setSelectedPost(post);
  };

  const handleDelete = async (postId: string) => {
    const post = posts.find((item) => item.id === postId);
    const ownsNote = post?.author_id === user?.id;
    if (profile?.role !== "admin" && !ownsNote) return;
    const { error: deleteError } = await supabase.from("freedom_wall").delete().eq("id", postId);
    if (deleteError) {
      setError("Could not delete that note.");
      return;
    }
    setPosts((prev) => prev.filter((post) => post.id !== postId));
    setSelectedPost(null);
  };

  const handleVoteToClear = async () => {
    if (!user || hasVotedToClear || !isVoteFeatureAvailable) return;
    setIsVoting(true);
    setVoteError(null);
    try {
      const { error: voteInsertError } = await supabase
        .from("freedom_wall_clear_votes")
        .upsert({ user_id: user.id, created_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (voteInsertError?.code === "42P01") {
        setIsVoteFeatureAvailable(false);
        return;
      }
      if (voteInsertError) throw voteInsertError;
      await fetchClearVotes();
    } catch (err: unknown) {
      console.error("Error voting to clear wall:", err);
      setVoteError("Could not submit your vote right now.");
    } finally {
      setIsVoting(false);
    }
  };

  const handleAdminClearAll = async () => {
    if (profile?.role !== "admin") return;
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    setConfirmClear(false);
    setIsClearing(true);
    setVoteError(null);
    try {
      const postIds = posts.map((post) => post.id).filter((id) => !id.startsWith("temp-"));
      if (postIds.length > 0) {
        const { error: deletePostsError } = await supabase.from("freedom_wall").delete().in("id", postIds);
        if (deletePostsError) throw deletePostsError;
      }
      await supabase.from("freedom_wall_clear_votes").delete().not("user_id", "is", null);
      setPosts([]);
      setClearVoteCount(0);
      setHasVotedToClear(false);
      setSelectedPost(null);
    } catch (err: unknown) {
      console.error("Error clearing Freedom Wall:", err);
      setVoteError("Could not clear the wall right now.");
    } finally {
      setIsClearing(false);
    }
  };

  const corkStyle: React.CSSProperties = {
    backgroundColor: "#c9894a",
    backgroundImage:
      "radial-gradient(circle at 18% 22%, rgba(255,236,210,0.45) 0 1px, transparent 1.5px), radial-gradient(circle at 74% 68%, rgba(92,48,16,0.25) 0 1px, transparent 1.5px), linear-gradient(165deg, #e7bc86 0%, #d09255 46%, #c07a3d 100%)",
    backgroundSize: "18px 18px, 26px 26px, auto",
  };

  const canErase = (post: Post) => profile?.role === "admin" || post.author_id === user?.id;
  const zoomPercent = Math.round(zoom * 100);

  return (
    <div className="relative flex h-full flex-col pb-[calc(4.6rem+env(safe-area-inset-bottom))] md:pb-4" style={corkStyle}>
      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 touch-none overflow-hidden bg-[#6a3d22]"
        onPointerDown={onBoardPointerDown}
        onPointerMove={onBoardPointerMove}
        onPointerUp={onBoardPointerUp}
        onPointerCancel={onBoardPointerUp}
      >
        <div
          ref={boardRef}
          className="absolute left-1/2 top-1/2 h-[400%] w-[400%] origin-center"
          style={{
            ...corkStyle,
            transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
          }}
        >
        {posts.map((post) => {
          const rotate = post.id ? (post.id.charCodeAt(0) % 7) - 3 : 0;
          const dragging = draggingId === post.id;
          return (
            <button
              key={post.id}
              type="button"
              data-note-card="true"
              data-note-id={post.id}
              onPointerDown={(event) => onNotePointerDown(event, post)}
              onPointerMove={onNotePointerMove}
              onPointerUp={(event) => onNotePointerUp(event, post)}
              onPointerCancel={(event) => onNotePointerUp(event, post)}
              aria-label={`Note from ${post.is_anonymous ? "Anonymous" : post.author_name}: ${post.content}`}
              className={`absolute flex w-[clamp(7.25rem,30vw,10rem)] touch-none select-none flex-col rounded-[3px] p-3 text-left transition-[box-shadow,transform] duration-150 ${
                dragging
                  ? "z-30 cursor-grabbing shadow-[0_22px_32px_rgba(70,36,12,0.35)]"
                  : "z-10 cursor-grab shadow-[0_1px_1px_rgba(70,36,12,0.15),0_10px_16px_rgba(70,36,12,0.22)]"
              } ${post.id.startsWith("temp-") ? "opacity-80" : ""}`}
              style={{
                top: `${post.y_pos}%`,
                left: `${post.x_pos}%`,
                backgroundColor: getPostColor(post),
                transform: `translate(-50%, -50%) rotate(${dragging ? 0 : rotate}deg) scale(${dragging ? 1.05 : 1})`,
                minHeight: "7.25rem",
              }}
            >
              <span className="absolute left-1/2 top-1.5 h-3 w-3 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a8a,#d92d2d_55%,#8f1414)] shadow-[0_2px_3px_rgba(0,0,0,0.35)]" aria-hidden="true" />
              <span className="mt-3 line-clamp-6 font-[family-name:var(--font-note)] text-[1.2rem] leading-tight text-[#142033]">
                {post.content}
              </span>
              <span className="mt-auto flex items-center gap-2 pt-3 text-xs font-semibold text-[#142033]/70">
                <span className="min-w-0 flex-1 truncate">{post.is_anonymous ? "Anonymous" : post.author_name}</span>
                {heartsAvailable && (hearts[post.id]?.length ?? 0) > 0 ? (
                  <span className="flex shrink-0 items-center gap-0.5 text-[#c0283f]" aria-label={`${hearts[post.id].length} hearts`}>
                    <Heart className={`h-3 w-3 ${user && hearts[post.id].includes(user.id) ? "fill-current" : ""}`} aria-hidden="true" />
                    {hearts[post.id].length}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
        </div>

        {/* Floating toolbar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 bg-gradient-to-b from-[#3a2412]/45 to-transparent px-3 pt-3 pb-8 sm:px-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-white [text-shadow:0_1px_10px_rgba(40,20,6,0.55)]">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Freedom Wall</h1>
              <p className="text-sm text-white/85">
                {isLoading ? "Loading notes" : `${posts.length} ${posts.length === 1 ? "note" : "notes"}`}
                <span className="hidden sm:inline"> · Drag to move, pinch or scroll to zoom</span>
              </p>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setComposerOpen(true);
                }}
                data-board-ui="true"
                className="pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[#142033] pr-4 pl-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(40,20,6,0.35)] transition hover:bg-[#1f2f48] active:scale-[0.97]"
              >
                <PenLine className="h-4 w-4" aria-hidden="true" />
                Pin a note
              </button>
            ) : null}
          </div>

          {isVoteFeatureAvailable ? (
            <div data-board-ui="true" className="pointer-events-auto flex max-w-full items-center gap-2 self-start rounded-full bg-[#fff8ee]/90 py-1 pr-1 pl-3 text-xs font-semibold text-[#3a2412] shadow-[0_6px_18px_rgba(40,20,6,0.22)] backdrop-blur-md">
              <span className="whitespace-nowrap tabular-nums">
                Clear votes {clearVoteCount}/{CLEAR_VOTE_TARGET}
              </span>
              <span className="h-1.5 w-14 overflow-hidden rounded-full bg-[#7a4e2d]/20 sm:w-20" aria-hidden="true">
                <span className="block h-full rounded-full bg-[#c0582d] transition-[width] duration-500" style={{ width: `${clearProgress}%` }} />
              </span>
              <button
                type="button"
                onClick={handleVoteToClear}
                disabled={isVoting || hasVotedToClear || !user}
                className={`inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 transition ${
                  hasVotedToClear ? "bg-transparent text-[#5a3418]" : "bg-[#3a2412] text-white hover:bg-[#4d3119]"
                } disabled:cursor-default`}
              >
                {hasVotedToClear ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                {hasVotedToClear ? "Voted" : isVoting ? "Sending" : "Vote"}
              </button>
              {profile?.role === "admin" ? (
                <button
                  type="button"
                  onClick={handleAdminClearAll}
                  disabled={isClearing || posts.length === 0}
                  className={`min-h-8 whitespace-nowrap rounded-full px-3 text-white transition disabled:opacity-50 ${
                    confirmClear ? "bg-[#c0222f]" : "bg-[#9f2d3a]"
                  }`}
                >
                  {isClearing ? "Clearing" : confirmClear ? "Tap to confirm" : "Clear"}
                </button>
              ) : null}
            </div>
          ) : null}

          {voteError || error ? (
            <p role="alert" data-board-ui="true" className="pointer-events-auto self-start rounded-full bg-[#9f2d3a] px-3 py-1.5 text-xs font-semibold text-white shadow-md">
              {error || voteError}
            </p>
          ) : null}
        </div>

        {isLoading ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#fff8ee]/80" aria-label="Loading notes" />
          </div>
        ) : null}

        {!isLoading && posts.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="relative max-w-[16rem] -rotate-2 rounded-[3px] bg-[#ffe56a] px-6 pt-8 pb-6 text-center text-[#3a2412] shadow-[0_14px_24px_rgba(70,36,12,0.3)]">
              <span className="absolute left-1/2 top-2 h-3 w-3 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a8a,#d92d2d_55%,#8f1414)]" aria-hidden="true" />
              <p className="font-[family-name:var(--font-note)] text-[1.7rem] leading-none">The wall is open</p>
              <p className="mt-2 text-sm leading-relaxed">Pin the first note. Your name shows unless you go anonymous.</p>
            </div>
          </div>
        ) : null}

        <div
          data-zoom-control="true"
          className="absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-full bg-[#2a190c]/80 p-1 text-white shadow-[0_8px_20px_rgba(40,20,6,0.35)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => applyView(zoomRef.current / 1.45, panRef.current)}
            className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/15"
            aria-label="Zoom out"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => applyView(MIN_ZOOM, { x: 0, y: 0 })}
            className="flex h-9 min-w-12 items-center justify-center gap-1 rounded-full px-2 text-xs font-semibold tabular-nums transition hover:bg-white/15"
            aria-label="Zoom out to see the whole wall"
            title="See the whole wall"
          >
            {zoom <= MIN_ZOOM + 0.01 ? <Maximize2 className="h-3.5 w-3.5" /> : `${zoomPercent}%`}
          </button>
          <button
            type="button"
            onClick={() => applyView(zoomRef.current * 1.45, panRef.current)}
            className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/15"
            aria-label="Zoom in"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isMounted && composerOpen
        ? createPortal(
            <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#07111f]/55 backdrop-blur-[2px] sm:items-center sm:p-6">
              <button type="button" className="absolute inset-0" aria-label="Close the note composer" onClick={() => setComposerOpen(false)} />
              <form
                onSubmit={handleSubmit}
                role="dialog"
                aria-modal="true"
                aria-labelledby="pin-title"
                className="relative z-10 max-h-[min(92dvh,720px)] w-full max-w-md overflow-y-auto rounded-t-[1.75rem] border border-[var(--line)] bg-[var(--surface)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--ink)] shadow-2xl sm:rounded-[1.75rem] sm:p-6"
              >
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 id="pin-title" className="text-xl font-semibold tracking-tight">
                    Pin a note
                  </h2>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--quiet)]"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div
                  className="relative mx-auto rounded-[3px] px-5 pt-7 pb-3 shadow-[0_1px_1px_rgba(70,36,12,0.15),0_12px_24px_rgba(70,36,12,0.18)] transition-colors"
                  style={{ backgroundColor: noteColor }}
                >
                  <span className="absolute left-1/2 top-2.5 h-3 w-3 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a8a,#d92d2d_55%,#8f1414)] shadow-[0_2px_3px_rgba(0,0,0,0.35)]" aria-hidden="true" />
                  <label htmlFor="content" className="sr-only">
                    Your note
                  </label>
                  <textarea
                    id="content"
                    rows={5}
                    autoFocus
                    placeholder="Write it the way you'd say it…"
                    className="w-full resize-none bg-transparent font-[family-name:var(--font-note)] text-[1.6rem] leading-tight text-[#142033] outline-none placeholder:text-[#142033]/40"
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    disabled={isSubmitting}
                    maxLength={2000}
                  />
                  <div className="flex items-center justify-between text-xs font-semibold text-[#142033]/60">
                    <span>{isAnonymous ? "Anonymous" : profile?.name?.trim() || "You"}</span>
                    {content.length > 1600 ? <span className="tabular-nums">{2000 - content.length}</span> : null}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3">
                  <div className="flex gap-2" role="radiogroup" aria-label="Note color">
                    {NOTE_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        role="radio"
                        aria-checked={noteColor === color}
                        aria-label={`Note color ${color}`}
                        onClick={() => setNoteColor(color)}
                        className={`flex h-8 w-8 items-center justify-center rounded-full shadow-sm ring-offset-2 ring-offset-[var(--surface)] transition ${
                          noteColor === color ? "ring-2 ring-[var(--ink)]" : "ring-1 ring-black/10 hover:scale-110"
                        }`}
                        style={{ backgroundColor: color }}
                      >
                        {noteColor === color ? <Check className="h-4 w-4 text-[#142033]" strokeWidth={3} aria-hidden="true" /> : null}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[var(--quiet)] px-4 py-3">
                  <span>
                    <span className="block text-sm font-semibold">Post anonymously</span>
                    <span className="block text-xs text-[var(--muted)]">Your name won&apos;t show on the note.</span>
                  </span>
                  <input type="checkbox" className="peer sr-only" checked={isAnonymous} onChange={(event) => setIsAnonymous(event.target.checked)} />
                  <span
                    aria-hidden="true"
                    className="relative h-7 w-12 shrink-0 rounded-full bg-[color-mix(in_srgb,var(--muted)_35%,transparent)] transition-colors after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-text)]"
                  />
                </label>

                <button
                  type="submit"
                  disabled={isSubmitting || !content.trim()}
                  className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isSubmitting ? "Pinning" : "Pin it"}
                </button>
              </form>
            </div>,
            document.body
          )
        : null}

      {isMounted && selectedPost
        ? createPortal(
            <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#07111f]/60 p-5 backdrop-blur-[2px]">
              <button type="button" className="absolute inset-0" aria-label="Close note" onClick={() => setSelectedPost(null)} />
              <div
                role="dialog"
                aria-modal="true"
                className="relative z-10 max-h-[min(84dvh,680px)] w-full max-w-sm overflow-y-auto rounded-[4px] px-6 pt-10 pb-6 shadow-[0_30px_60px_rgba(0,0,0,0.4)]"
                style={{ backgroundColor: getPostColor(selectedPost) }}
              >
                <span className="absolute left-1/2 top-3 h-4 w-4 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a8a,#d92d2d_55%,#8f1414)] shadow-[0_2px_4px_rgba(0,0,0,0.35)]" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setSelectedPost(null)}
                  className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full text-[#142033]/70 transition hover:bg-black/10"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
                <p className="whitespace-pre-wrap break-words font-[family-name:var(--font-note)] text-[2rem] leading-tight text-[#142033]">
                  {selectedPost.content}
                </p>
                <p className="mt-6 text-sm font-semibold text-[#142033]/70">
                  {selectedPost.is_anonymous ? "Anonymous" : selectedPost.author_name}
                  <span className="font-normal"> · {timeAgo(selectedPost.created_at)}</span>
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                {heartsAvailable && !selectedPost.id.startsWith("temp-") ? (
                  (() => {
                    const liked = Boolean(user && (hearts[selectedPost.id] ?? []).includes(user.id));
                    const count = hearts[selectedPost.id]?.length ?? 0;
                    return (
                      <button
                        type="button"
                        onClick={() => void toggleHeart(selectedPost.id)}
                        aria-pressed={liked}
                        aria-label={liked ? "Remove your heart" : "Heart this note"}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition active:scale-95 ${
                          liked ? "bg-[#c0283f] text-white" : "bg-[#142033]/10 text-[#142033] hover:bg-[#142033]/15"
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} aria-hidden="true" />
                        {count > 0 ? count : "Heart"}
                      </button>
                    );
                  })()
                ) : null}
                {canErase(selectedPost) ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedPost.id)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#142033]/10 px-4 text-sm font-semibold text-[#7a1f2a] transition hover:bg-[#142033]/15"
                  >
                    <Trash2 className="h-4 w-4" />
                    Erase note
                  </button>
                ) : null}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
