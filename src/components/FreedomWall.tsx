"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/context/AuthContext";
import { db, ownerOnly, pairId, Query, runFunction, storage, subscribe, uploadImage } from "@/utils/appwrite";
import { MEDIA_BUCKET } from "@/utils/appwrite-config";
import DrawPad, { type DrawPadHandle, type DrawShape } from "@/components/wall/DrawPad";
import { NOTE_FONTS, noteFont, scaledSize, type NoteFontId } from "@/components/wall/fonts";
import { fileIdFromUrl, noteBox, prepareImage, type NoteKind, type PreparedImage } from "@/components/wall/media";
import { loadProfiles } from "@/utils/profiles";
import { useVisibleInterval } from "@/utils/use-visible-interval";
import { isMissingTable } from "@/utils/use-announcements";
import { Brush, Check, Heart, ImagePlus, Loader2, Maximize2, Minus, PenLine, Plus, Trash2, Type, X } from "lucide-react";

interface ProfileData {
  name: string;
  custom_bg_url?: string | null;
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
  kind?: NoteKind | null;
  media_url?: string | null;
  media_w?: number | null;
  media_h?: number | null;
  font?: NoteFontId | null;
  /** Stacking order: when the note was last dragged (ms). Higher sits on top. */
  z?: number | null;
  profiles?: ProfileData;
}

/** Notes never dragged stack by age, so newer notes cover older ones. */
const stackKey = (post: Post) => post.z ?? (Date.parse(post.created_at) || 0);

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
  const [mode, setMode] = useState<NoteKind>("text");
  const [textFont, setTextFont] = useState<NoteFontId>("hand");
  const [confirmEraseId, setConfirmEraseId] = useState<string | null>(null);
  const [picked, setPicked] = useState<PreparedImage | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [drawShape, setDrawShape] = useState<DrawShape>("square");
  const drawRef = useRef<DrawPadHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [hearts, setHearts] = useState<Record<string, string[]>>({});
  const [heartsAvailable, setHeartsAvailable] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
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

  const limitPan = (x: number, y: number, scale: number) => {
    const view = viewportRef.current;
    const span = BOARD_MULTIPLIER * scale;
    if (!view || span <= 1.02) return { x: 0, y: 0 };
    const maxX = (view.clientWidth * (span - 1)) / 2;
    const maxY = (view.clientHeight * (span - 1)) / 2;
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  // Panning and zooming write the board's transform straight to the page, at most once per frame,
  // instead of re-rendering every note on every finger movement. That re-render was the lag.
  const frameRef = useRef(0);
  const settleRef = useRef(0);
  const writeTransform = () => {
    frameRef.current = 0;
    const board = boardRef.current;
    if (!board) return;
    const { x, y } = panRef.current;
    board.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${zoomRef.current})`;
    // Only the zoom label needs React, and only when the number shown changes.
    setZoom((current) => (Math.round(current * 100) === Math.round(zoomRef.current * 100) ? current : zoomRef.current));
  };

  const applyView = (nextZoom: number, nextPan: { x: number; y: number }) => {
    const scale = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    const limited = limitPan(nextPan.x, nextPan.y, scale);
    zoomRef.current = scale;
    panRef.current = limited;
    const board = boardRef.current;
    if (board) {
      // While moving, let the GPU slide the already-drawn board. Shortly after it stops,
      // drop the hint so the browser redraws it sharp at the new zoom.
      board.style.willChange = "transform";
      window.clearTimeout(settleRef.current);
      settleRef.current = window.setTimeout(() => {
        if (boardRef.current) boardRef.current.style.willChange = "auto";
      }, 220);
    }
    if (!frameRef.current) frameRef.current = window.requestAnimationFrame(writeTransform);
  };

  useLayoutEffect(() => {
    writeTransform();
    return () => {
      window.cancelAnimationFrame(frameRef.current);
      window.clearTimeout(settleRef.current);
    };
  }, []);

  /** Where the middle of the screen is on the board, in board percent. */
  const viewCenter = () => {
    const view = viewportRef.current;
    if (!view?.clientWidth || !view.clientHeight) return { x: 50, y: 50, halfX: 12.5, halfY: 12.5 };
    const span = BOARD_MULTIPLIER * zoomRef.current;
    return {
      x: 50 - (panRef.current.x * 100) / (view.clientWidth * span),
      y: 50 - (panRef.current.y * 100) / (view.clientHeight * span),
      // Half of what's visible, in board percent.
      halfX: 50 / span,
      halfY: 50 / span,
    };
  };

  /** New notes land in the middle of what you're looking at, nudged aside if one is already there. */
  const getAutoPlacement = () => {
    const center = viewCenter();
    const spread = { x: Math.min(4, center.halfX * 0.5), y: Math.min(4, center.halfY * 0.5) };
    const place = (dx: number, dy: number) => ({
      x: Math.round(clamp(center.x + dx, 12, 88)),
      y: Math.round(clamp(center.y + dy, 14, 86)),
    });
    const candidates = [place(0, 0)];
    for (let ring = 1; ring <= 2; ring += 1) {
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2;
        candidates.push(place(Math.cos(angle) * spread.x * ring * 0.6, Math.sin(angle) * spread.y * ring * 0.6));
      }
    }
    return candidates.find((spot) => !posts.some((post) => Math.hypot(post.x_pos - spot.x, post.y_pos - spot.y) < 2)) ?? candidates[0];
  };

  /** Pan so a board spot (in percent) sits in the middle of the screen. */
  const centerOn = (x: number, y: number) => {
    const view = viewportRef.current;
    if (!view?.clientWidth) return;
    const span = BOARD_MULTIPLIER * zoomRef.current;
    applyView(zoomRef.current, {
      x: ((50 - x) / 100) * view.clientWidth * span,
      y: ((50 - y) / 100) * view.clientHeight * span,
    });
  };

  const getPostColor = (post: Post) => {
    if (post.note_color) return post.note_color;
    if (post.profiles?.custom_bg_url && post.profiles.custom_bg_url.startsWith("#")) {
      return post.profiles.custom_bg_url;
    }
    const charCode = post.id ? post.id.charCodeAt(post.id.length - 1) || 0 : 0;
    return NOTE_COLORS[charCode % NOTE_COLORS.length];
  };

  const fetchPosts = async (showSpinner = true) => {
    try {
      if (showSpinner) setIsLoading(true);
      setError(null);
      const { data, error: fetchError } = await db.list<Omit<Post, "id" | "created_at" | "author_name">>("freedom_wall", [
        Query.orderDesc("$createdAt"),
        Query.limit(100),
      ]);

      if (fetchError) throw new Error(fetchError.message);

      const people = await loadProfiles(data.map((post) => post.author_id));
      const dragging = dragRef.current;
      const postsWithAuthors: Post[] = data.map((row) => {
        const post = { ...row, profiles: people.get(row.author_id) ?? undefined };
        return {
        ...post,
        author_name: post.profiles?.name || "Unknown User",
        x_pos: dragging?.id === post.id ? dragging.x : (post.x_pos ?? Math.floor(Math.random() * 60) + 20),
        y_pos: dragging?.id === post.id ? dragging.y : (post.y_pos ?? Math.floor(Math.random() * 60) + 20),
        };
      });

      setPosts(postsWithAuthors);
      // First load: start on the newest note so the wall never looks empty when it isn't.
      if (showSpinner && postsWithAuthors[0]) {
        const newest = postsWithAuthors[0];
        window.requestAnimationFrame(() => centerOn(newest.x_pos, newest.y_pos));
      }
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
      setIsLoading(false);
      return;
    }

    fetchPosts(true);
  }, [user]);

  useVisibleInterval(
    () => {
      if (dragRef.current) return;
      void fetchPosts(false);
    },
    60000,
    Boolean(user)
  );

  useEffect(() => {
    return subscribe<Omit<Post, "id" | "created_at" | "author_name">>("freedom_wall", async ({ type, row }) => {
      if (type === "delete") {
        setPosts((prev) => prev.filter((post) => post.id !== row.id));
        return;
      }
      if (type === "update") {
        if (dragRef.current?.id === row.id) return;
        setPosts((prev) =>
          prev.map((post) =>
            post.id === row.id
              ? {
                  ...post,
                  x_pos: row.x_pos ?? post.x_pos,
                  y_pos: row.y_pos ?? post.y_pos,
                  content: row.content ?? post.content,
                  is_anonymous: row.is_anonymous ?? post.is_anonymous,
                  z: row.z ?? post.z,
                }
              : post
          )
        );
        return;
      }
      const author = (await loadProfiles([row.author_id])).get(row.author_id);
      const postWithAuthor: Post = {
        ...row,
        author_name: author?.name || "Unknown User",
        x_pos: row.x_pos ?? Math.floor(Math.random() * 60) + 20,
        y_pos: row.y_pos ?? Math.floor(Math.random() * 60) + 20,
        profiles: author ?? undefined,
      };
      setPosts((prev) => (prev.some((post) => post.id === row.id) ? prev : [postWithAuthor, ...prev]));
    });
  }, []);

  // Hearts: who liked each note. Hidden until the reactions table exists.
  const postIdsKey = posts
    .map((post) => post.id)
    .filter((id) => !id.startsWith("temp-"))
    .sort()
    .join(",");

  const fetchHearts = async (idsKey: string) => {
    if (!idsKey || !user) return;
    const { data, error: heartsError } = await db.listAll<{ post_id: string; user_id: string }>("freedom_wall_reactions", [
      Query.equal("post_id", idsKey.split(",")),
    ]);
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
    const stop = subscribe("freedom_wall_reactions", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void fetchHearts(postIdsKey), 400);
    });
    return () => {
      if (timer) clearTimeout(timer);
      stop();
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
    const rowId = await pairId(postId, user.id);
    const { error: heartError } = had
      ? await db.remove("freedom_wall_reactions", rowId)
      : await db.create("freedom_wall_reactions", { post_id: postId, user_id: user.id }, { id: rowId, permissions: ownerOnly(user.id) });
    if (heartError) setHearts(previous);
  };

  const resetComposer = () => {
    setContent("");
    setIsAnonymous(false);
    if (picked) URL.revokeObjectURL(picked.previewUrl);
    setPicked(null);
    setMode("text");
    setTextFont("hand");
  };

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setPreparing(true);
    setError(null);
    try {
      const prepared = await prepareImage(file);
      if (picked) URL.revokeObjectURL(picked.previewUrl);
      setPicked(prepared);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Couldn't open that picture.");
    } finally {
      setPreparing(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const caption = content.trim();
    if (mode === "text" && !caption) {
      setError("Please write something before posting");
      return;
    }
    if (mode === "photo" && !picked) {
      setError("Pick a photo or GIF first.");
      return;
    }
    if (mode === "drawing" && drawRef.current?.isEmpty() !== false) {
      setError("Draw something first.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const currentIsAnonymous = isAnonymous;
    const kind = mode;

    // Pictures upload first, so the note only appears once it can show its image.
    let media: { media_url: string; media_w: number; media_h: number } | null = null;
    if (kind !== "text") {
      let file: File | null = null;
      let w = 0;
      let h = 0;
      if (kind === "photo" && picked) {
        file = picked.file;
        w = picked.width;
        h = picked.height;
      } else if (kind === "drawing" && drawRef.current) {
        const blob = await drawRef.current.toBlob();
        const size = drawRef.current.size();
        if (blob) file = new File([blob], "drawing.png", { type: "image/png" });
        w = size.w;
        h = size.h;
      }
      if (!file) {
        setError("Couldn't save that. Try again.");
        setIsSubmitting(false);
        return;
      }
      const uploaded = await uploadImage(file, user.id, "wall");
      if (uploaded.error || !uploaded.data) {
        setError("Upload failed. Check your connection and try again.");
        setIsSubmitting(false);
        return;
      }
      media = { media_url: uploaded.data, media_w: w, media_h: h };
    }

    const createdAt = new Date().toISOString();
    const optimisticId = `temp-${Date.now()}`;
    const { x: placedX, y: placedY } = getAutoPlacement();
    const fields = {
      content: caption,
      author_id: user.id,
      is_anonymous: currentIsAnonymous,
      note_color: noteColor,
      x_pos: placedX,
      y_pos: placedY,
      kind,
      ...(kind === "text" && textFont !== "hand" ? { font: textFont } : {}),
      z: Date.now(),
      ...(media ?? {}),
    };

    setPosts((prev) => [{ ...fields, id: optimisticId, author_name: profile?.name || "You", created_at: createdAt }, ...prev]);
    resetComposer();
    setComposerOpen(false);

    try {
      const { data, error: insertError } = await db.create("freedom_wall", fields, { permissions: ownerOnly(user.id) });
      if (insertError) throw new Error(insertError.message);
      if (data) {
        setPosts((prev) => prev.map((post) => (post.id === optimisticId ? { ...post, id: data.id } : post)));
      }
    } catch (err: unknown) {
      console.error("Error posting:", err);
      setError("Failed to post. Please try again.");
      if (kind === "text") {
        setContent(caption);
        setIsAnonymous(currentIsAnonymous);
        setComposerOpen(true);
      }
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

    const next = { x: Math.round(drag.x), y: Math.round(drag.y), z: Date.now() };
    setPosts((prev) => prev.map((post) => (post.id === drag.id ? { ...post, x_pos: next.x, y_pos: next.y, z: next.z } : post)));

    // Your own notes (or any note, for admins) save directly. Anyone else's note moves through the
    // move-note function, which can only change where a note sits, never what it says.
    const post = posts.find((item) => item.id === drag.id);
    const direct = profile?.role === "admin" || post?.author_id === user?.id;
    const { error: updateError } = direct
      ? await db.update("freedom_wall", drag.id, { x_pos: next.x, y_pos: next.y, z: next.z })
      : await runFunction("move-note", { id: drag.id, x: next.x, y: next.y, z: next.z });
    if (updateError) {
      setPosts((prev) =>
        prev.map((post) => (post.id === drag.id ? { ...post, x_pos: drag.originX, y_pos: drag.originY } : post))
      );
      setError("Could not save note position right now.");
    }
  };

  /** A second finger means zoom: put a note that was being dragged back where it was, without saving or opening it. */
  const cancelNoteDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDraggingId(null);
    setPosts((prev) => prev.map((post) => (post.id === drag.id ? { ...post, x_pos: drag.originX, y_pos: drag.originY } : post)));
  };

  const startPinch = () => {
    const points = [...pointersRef.current.values()];
    cancelNoteDrag();
    panDragRef.current = null;
    pinchRef.current = {
      dist: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) || 1,
      zoom: zoomRef.current,
      panX: panRef.current.x,
      panY: panRef.current.y,
    };
  };

  const onBoardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-note-card='true'], [data-zoom-control='true'], [data-board-ui='true']")) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size >= 2) {
      startPinch();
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
    // Every finger counts toward a pinch, even one that started on a note.
    // Its move and up events still bubble to the board, which does the zooming.
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2) {
      startPinch();
      return;
    }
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
    if (pinchRef.current || !dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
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
    const { error: deleteError } = await db.remove("freedom_wall", postId);
    const fileId = fileIdFromUrl(post?.media_url);
    // Only the uploader may delete the file; if an admin erased it, the file just stays unused.
    if (!deleteError && fileId && ownsNote) void storage.deleteFile({ bucketId: MEDIA_BUCKET, fileId }).catch(() => {});
    if (deleteError) {
      setError("Could not delete that note.");
      return;
    }
    setPosts((prev) => prev.filter((post) => post.id !== postId));
    setSelectedPost(null);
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
    setError(null);
    try {
      const postIds = posts.map((post) => post.id).filter((id) => !id.startsWith("temp-"));
      if (postIds.length > 0) {
        const results = await Promise.all(postIds.map((id) => db.remove("freedom_wall", id)));
        const deletePostsError = results.find((result) => result.error)?.error;
        if (deletePostsError) throw new Error(deletePostsError.message);
      }
      setPosts([]);
      setSelectedPost(null);
    } catch (err: unknown) {
      console.error("Error clearing Freedom Wall:", err);
      setError("Could not clear the wall right now.");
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
  // Rebuilt only when the notes themselves change, not while the board pans or zooms.
  const noteCards = useMemo(() => {
    const stackRank = new Map([...posts].sort((a, b) => stackKey(a) - stackKey(b)).map((post, index) => [post.id, index]));
    return posts.map((post) => {
          const layer = 10 + (stackRank.get(post.id) ?? 0);
          const rotate = post.id ? (post.id.charCodeAt(0) % 7) - 3 : 0;
          const dragging = draggingId === post.id;
          const box = noteBox(post);
          const isPhoto = post.kind === "photo" && post.media_url;
          const isDrawing = post.kind === "drawing" && post.media_url;
          const who = post.is_anonymous ? "Anonymous" : post.author_name;
          const what = isPhoto ? `photo${post.content ? `: ${post.content}` : ""}` : isDrawing ? "drawing" : post.content;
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
              aria-label={`Note from ${who}: ${what}`}
              className={`absolute flex touch-none select-none flex-col rounded-[3px] text-left transition-[box-shadow,transform] duration-150 ${
                isPhoto ? "p-2 pb-2.5" : isDrawing ? "p-0 pb-2.5" : "p-3"
              } ${
                dragging
                  ? "cursor-grabbing shadow-[0_22px_32px_rgba(70,36,12,0.35)]"
                  : "cursor-grab shadow-[0_1px_1px_rgba(70,36,12,0.15),0_10px_16px_rgba(70,36,12,0.22)]"
              } ${post.id.startsWith("temp-") ? "opacity-80" : ""}`}
              style={{
                top: `${post.y_pos}%`,
                left: `${post.x_pos}%`,
                width: box.width,
                zIndex: dragging ? 100000 : layer,
                backgroundColor: isPhoto ? "#fbfaf7" : getPostColor(post),
                transform: `translate(-50%, -50%) rotate(${dragging ? 0 : rotate}deg) scale(${dragging ? 1.05 : 1})`,
                minHeight: isPhoto || isDrawing ? undefined : "7.25rem",
              }}
            >
              <span className="absolute left-1/2 top-1.5 z-10 h-3 w-3 -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a8a,#d92d2d_55%,#8f1414)] shadow-[0_2px_3px_rgba(0,0,0,0.35)]" aria-hidden="true" />
              {isPhoto || isDrawing ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={post.media_url!}
                  alt=""
                  draggable={false}
                  loading="lazy"
                  className={`pointer-events-none block w-full ${isPhoto ? "rounded-[2px] bg-black/5 object-cover" : "object-contain"}`}
                  style={{ aspectRatio: post.media_w && post.media_h ? `${post.media_w} / ${post.media_h}` : undefined }}
                />
              ) : (
                <span
                  className="mt-3 leading-tight text-[#142033] [overflow-wrap:anywhere]"
                  style={{ fontFamily: noteFont(post.font).family, fontSize: scaledSize(box.fontSize, post.font), display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: box.lines, overflow: "hidden" }}
                >
                  {post.content}
                </span>
              )}
              {(isPhoto || isDrawing) && post.content ? (
                <span className={`mt-1.5 line-clamp-2 font-[family-name:var(--font-note)] text-base leading-tight text-[#142033] ${isDrawing ? "px-2.5" : "px-0.5"}`}>
                  {post.content}
                </span>
              ) : null}
              <span className={`mt-auto flex items-center gap-2 text-xs font-semibold text-[#142033]/70 ${isPhoto ? "px-0.5 pt-1.5" : isDrawing ? "px-2.5 pt-1.5" : "pt-3"}`}>
                <span className="min-w-0 flex-1 truncate">{who}</span>
                {heartsAvailable && (hearts[post.id]?.length ?? 0) > 0 ? (
                  <span className="flex shrink-0 items-center gap-0.5 text-[#c0283f]" aria-label={`${hearts[post.id].length} hearts`}>
                    <Heart className={`h-3 w-3 ${user && hearts[post.id].includes(user.id) ? "fill-current" : ""}`} aria-hidden="true" />
                    {hearts[post.id].length}
                  </span>
                ) : null}
              </span>
            </button>
          );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, draggingId, hearts, heartsAvailable, user?.id]);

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
          style={corkStyle}
        >
        {noteCards}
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

          {profile?.role === "admin" && posts.length > 0 ? (
            <button
              type="button"
              onClick={handleAdminClearAll}
              disabled={isClearing}
              data-board-ui="true"
              className={`pointer-events-auto min-h-8 self-start whitespace-nowrap rounded-full px-3.5 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(40,20,6,0.22)] transition disabled:opacity-50 ${
                confirmClear ? "bg-[#c0222f]" : "bg-[#9f2d3a]/90"
              }`}
            >
              {isClearing ? "Clearing" : confirmClear ? "Tap again to clear everything" : "Clear wall"}
            </button>
          ) : null}

          {error ? (
            <p role="alert" data-board-ui="true" className="pointer-events-auto self-start rounded-full bg-[#9f2d3a] px-3 py-1.5 text-xs font-semibold text-white shadow-md">
              {error}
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

                <div role="tablist" aria-label="Kind of note" className="mb-4 grid grid-cols-3 gap-1 rounded-full bg-[var(--quiet)] p-1">
                  {(
                    [
                      { id: "text", label: "Write", icon: Type },
                      { id: "photo", label: "Photo / GIF", icon: ImagePlus },
                      { id: "drawing", label: "Draw", icon: Brush },
                    ] as const
                  ).map((tab) => {
                    const on = mode === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => {
                          setMode(tab.id);
                          setError(null);
                        }}
                        className={`flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition sm:text-sm ${
                          on ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {mode === "text" ? (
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
                    className="w-full resize-none bg-transparent leading-tight text-[#142033] outline-none placeholder:text-[#142033]/40"
                    style={{ fontFamily: noteFont(textFont).family, fontSize: scaledSize("1.6rem", textFont) }}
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

                ) : null}

                {mode === "text" ? (
                  <div role="radiogroup" aria-label="Font" className="mt-4 grid grid-cols-5 gap-1.5">
                    {NOTE_FONTS.map((font) => {
                      const on = textFont === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => setTextFont(font.id)}
                          className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 transition ${
                            on ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--quiet)]"
                          }`}
                        >
                          <span style={{ fontFamily: font.family, fontSize: scaledSize("1.35rem", font.id) }} className="leading-none" aria-hidden="true">
                            Aa
                          </span>
                          <span className="w-full truncate text-center text-[0.65rem] font-semibold">{font.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : mode === "photo" ? (
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
                      className="sr-only"
                      tabIndex={-1}
                      onChange={(event) => {
                        void pickImage(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                    {picked ? (
                      <div className="relative mx-auto w-fit max-w-full rotate-[-1deg] rounded-[3px] bg-[#fbfaf7] p-2.5 pb-3 shadow-[0_1px_1px_rgba(70,36,12,0.15),0_12px_24px_rgba(70,36,12,0.18)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={picked.previewUrl}
                          alt="Your picture"
                          className="block max-h-[40dvh] max-w-full rounded-[2px] object-contain"
                          style={{ aspectRatio: `${picked.width} / ${picked.height}` }}
                        />
                        <input
                          value={content}
                          onChange={(event) => setContent(event.target.value)}
                          maxLength={200}
                          placeholder="Add a caption (optional)"
                          aria-label="Caption"
                          className="mt-2 w-full bg-transparent px-0.5 font-[family-name:var(--font-note)] text-xl text-[#142033] outline-none placeholder:text-[#142033]/40"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="absolute top-3.5 right-3.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={preparing}
                        className="flex min-h-48 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--accent-text)] hover:text-[var(--accent-text)]"
                      >
                        {preparing ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" aria-hidden="true" />}
                        <span className="text-sm font-semibold">{preparing ? "Opening" : "Choose a photo or GIF"}</span>
                        <span className="text-xs">The note takes the picture&apos;s shape · up to 8 MB</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div>
                    <DrawPad ref={drawRef} background={noteColor} shape={drawShape} onShapeChange={setDrawShape} paperColors={NOTE_COLORS} onBackgroundChange={setNoteColor} />
                    <input
                      value={content}
                      onChange={(event) => setContent(event.target.value)}
                      maxLength={200}
                      placeholder="Add a caption (optional)"
                      aria-label="Caption"
                      className="mt-3 w-full rounded-xl border border-[var(--line)] bg-transparent px-3 py-2.5 text-sm outline-none focus:border-[var(--accent-text)]"
                    />
                  </div>
                )}

                {mode !== "photo" ? (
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

                ) : null}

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

                {error ? (
                  <p role="alert" className="mt-4 text-sm font-medium text-[var(--danger)]">
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmitting || preparing || (mode === "text" ? !content.trim() : mode === "photo" ? !picked : false)}
                  className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isSubmitting ? (mode === "text" ? "Pinning" : "Uploading") : "Pin it"}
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
                style={{ backgroundColor: selectedPost.kind === "photo" ? "#fbfaf7" : getPostColor(selectedPost) }}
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
                {selectedPost.media_url && (selectedPost.kind === "photo" || selectedPost.kind === "drawing") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedPost.media_url}
                    alt={selectedPost.kind === "photo" ? "Photo note" : "Drawing note"}
                    className={`block w-full ${selectedPost.kind === "photo" ? "rounded-[2px]" : ""}`}
                    style={{
                      aspectRatio: selectedPost.media_w && selectedPost.media_h ? `${selectedPost.media_w} / ${selectedPost.media_h}` : undefined,
                    }}
                  />
                ) : null}
                {selectedPost.content ? (
                  <p
                    className={`whitespace-pre-wrap break-words leading-tight text-[#142033] ${
                      selectedPost.kind === "photo" || selectedPost.kind === "drawing" ? "mt-3 font-[family-name:var(--font-note)] text-2xl" : ""
                    }`}
                    style={
                      selectedPost.kind === "photo" || selectedPost.kind === "drawing"
                        ? undefined
                        : { fontFamily: noteFont(selectedPost.font).family, fontSize: scaledSize("2rem", selectedPost.font) }
                    }
                  >
                    {selectedPost.content}
                  </p>
                ) : null}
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
                {canErase(selectedPost) && confirmEraseId !== selectedPost.id ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEraseId(selectedPost.id)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#142033]/10 px-4 text-sm font-semibold text-[#7a1f2a] transition hover:bg-[#142033]/15"
                  >
                    <Trash2 className="h-4 w-4" />
                    Erase note
                  </button>
                ) : null}
                </div>
                {canErase(selectedPost) && confirmEraseId === selectedPost.id ? (
                  <div role="alertdialog" aria-label="Erase this note?" ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })} className="mt-3 flex items-center gap-2 rounded-2xl bg-[#142033]/10 p-2 pl-4">
                    <span className="mr-auto text-sm font-semibold text-[#142033]">Erase this note for everyone?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmEraseId(null)}
                      className="min-h-10 rounded-full px-3 text-sm font-semibold text-[#142033]/70 hover:text-[#142033]"
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmEraseId(null);
                        void handleDelete(selectedPost.id);
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#b4232f] px-4 text-sm font-semibold text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                      Erase
                    </button>
                  </div>
                ) : null}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
