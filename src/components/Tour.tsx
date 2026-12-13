"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type TourStep = {
  /** data-tour names to look for, in order of preference. No target: a centered card. */
  target?: string[];
  title: string;
  body: string;
  /** Leave the step out when none of its targets are on screen. */
  optional?: boolean;
};

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 8;
const GAP = 14;
const EDGE = 12;

/** The first matching element that is actually laid out (mobile and desktop navs both exist in the DOM). */
function findTarget(names: string[] | undefined): HTMLElement | null {
  if (!names) return null;
  for (const name of names) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

function sameRect(a: Rect | null, b: Rect | null) {
  if (!a || !b) return a === b;
  return Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

export default function Tour({ steps, onClose }: { steps: TourStep[]; onClose: (completed: boolean) => void }) {
  // Decide once, at the start, which optional steps apply, so the "3 / 9" count stays put.
  const [list] = useState(() => steps.filter((s) => !s.optional || findTarget(s.target)));
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [shown, setShown] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const step = list[index];
  const last = index === list.length - 1;

  const next = useCallback(() => {
    if (last) onClose(true);
    else setIndex((i) => Math.min(i + 1, list.length - 1));
  }, [last, list.length, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

  // Bring the target into view when the step changes.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = findTarget(step?.target);
    if (el) {
      const r = el.getBoundingClientRect();
      const fixed = getComputedStyle(el.closest("nav") ?? el).position === "fixed";
      const offscreen = r.top < 80 || r.bottom > window.innerHeight - 200;
      if (!fixed && offscreen) {
        el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      }
    }
    nextRef.current?.focus({ preventScroll: true });
  }, [step]);

  // Follow the target every frame: it may scroll, animate in, or resize.
  useEffect(() => {
    let frame = 0;
    let prev: Rect | null | undefined = undefined;
    const tick = () => {
      const el = findTarget(step?.target);
      let r: Rect | null = null;
      if (el) {
        const b = el.getBoundingClientRect();
        r = { top: b.top - PAD, left: b.left - PAD, width: b.width + PAD * 2, height: b.height + PAD * 2 };
      }
      if (prev === undefined || !sameRect(prev, r)) {
        prev = r;
        setRect(r);
      }
      setViewport((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
      setShown(true);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setCardHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false);
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, onClose]);

  if (!step || typeof document === "undefined") return null;

  // Place the card below the spotlight if it fits, else above, else centered.
  const cardWidth = Math.min(360, viewport.w - EDGE * 2);
  let cardTop: number;
  let cardLeft: number;
  if (rect && viewport.h) {
    const below = rect.top + rect.height + GAP;
    const above = rect.top - GAP - cardHeight;
    if (below + cardHeight <= viewport.h - EDGE) cardTop = below;
    else if (above >= EDGE) cardTop = above;
    else cardTop = Math.max(EDGE, viewport.h - cardHeight - EDGE);
    const centerX = rect.left + rect.width / 2;
    cardLeft = Math.min(Math.max(centerX - cardWidth / 2, EDGE), viewport.w - cardWidth - EDGE);
  } else {
    cardTop = Math.max(EDGE, (viewport.h - cardHeight) / 2);
    cardLeft = (viewport.w - cardWidth) / 2;
  }

  const motion = "transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none";
  // Without a target the spotlight collapses to a point in the middle, so the whole screen dims.
  const spot = rect ?? { top: viewport.h / 2, left: viewport.w / 2, width: 0, height: 0 };

  return createPortal(
    <div className={`fixed inset-0 z-[100] ${shown ? "opacity-100" : "opacity-0"} transition-opacity duration-200`}>
      {/* Catches taps so the app underneath can't be used mid-tour. */}
      <div className="absolute inset-0" aria-hidden="true" />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-[1.6rem] ${motion}`}
        style={{
          top: spot.top,
          left: spot.left,
          width: spot.width,
          height: spot.height,
          boxShadow: "0 0 0 9999px rgba(5, 10, 20, 0.68)",
          outline: rect ? "2px solid rgba(255,255,255,0.85)" : "none",
          outlineOffset: 0,
        }}
      />

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={`absolute rounded-[1.4rem] border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--ink)] shadow-[0_20px_60px_rgba(0,0,0,0.35)] ${motion}`}
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-bold tracking-wide text-[var(--accent-text)] tabular-nums" aria-live="polite">
            {index + 1} / {list.length}
          </span>
          {!last ? (
            <button
              type="button"
              onClick={() => onClose(false)}
              className="-mr-2 -mt-1 flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
            >
              Skip
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <h2 id="tour-title" className="mt-2 text-lg font-semibold leading-snug tracking-tight">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
          {step.body}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {list.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-5 bg-[var(--accent)]" : "w-1.5 bg-[var(--line)]"}`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {index > 0 ? (
              <button
                type="button"
                onClick={back}
                className="min-h-10 rounded-full px-4 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--quiet)] hover:text-[var(--ink)]"
              >
                Back
              </button>
            ) : null}
            <button
              ref={nextRef}
              type="button"
              onClick={next}
              className="min-h-10 whitespace-nowrap rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-[0.97]"
            >
              {last ? "Let's go" : index === 0 ? "Show me" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
