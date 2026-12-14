"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Eraser, PenLine, Trash2, Undo2 } from "lucide-react";

export type DrawShape = "square" | "wide" | "tall";

export const DRAW_SHAPES: Record<DrawShape, { label: string; w: number; h: number }> = {
  square: { label: "Square", w: 900, h: 900 },
  wide: { label: "Wide", w: 1200, h: 800 },
  tall: { label: "Tall", w: 800, h: 1200 },
};

const PEN_COLORS = ["#142033", "#ffffff", "#e5484d", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#8b5a2b"];
const SIZES = [
  { label: "Thin", px: 6 },
  { label: "Medium", px: 14 },
  { label: "Thick", px: 30 },
];

type Stroke = { color: string; size: number; erase: boolean; points: { x: number; y: number }[] };

export type DrawPadHandle = {
  isEmpty: () => boolean;
  /** Transparent PNG of the strokes; the note color sits behind it on the wall. */
  toBlob: () => Promise<Blob | null>;
  size: () => { w: number; h: number };
};

function paint(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const pts = stroke.points;
  if (!pts.length) return;
  ctx.save();
  ctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Smooth through midpoints so quick strokes don't look jagged.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

export default function DrawPad({
  ref,
  background,
  shape,
  onShapeChange,
}: {
  ref?: Ref<DrawPadHandle>;
  background: string;
  shape: DrawShape;
  onShapeChange: (shape: DrawShape) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeRef = useRef<{ pointerId: number; stroke: Stroke } | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [size, setSize] = useState(SIZES[1].px);
  const [erasing, setErasing] = useState(false);
  const dims = DRAW_SHAPES[shape];

  const redraw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) paint(ctx, stroke);
  };

  useEffect(() => {
    redraw();
  }, [shape]);

  useImperativeHandle(ref, () => ({
    isEmpty: () => strokesRef.current.length === 0,
    toBlob: () =>
      new Promise((resolve) => {
        const canvas = canvasRef.current;
        if (!canvas) return resolve(null);
        canvas.toBlob((blob) => resolve(blob), "image/png");
      }),
    size: () => ({ w: dims.w, h: dims.h }),
  }));

  const toCanvas = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: Stroke = { color, size, erase: erasing, points: [toCanvas(event)] };
    activeRef.current = { pointerId: event.pointerId, stroke };
    strokesRef.current.push(stroke);
    const ctx = event.currentTarget.getContext("2d");
    if (ctx) paint(ctx, stroke);
  };

  const onMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const active = activeRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    for (const e of events) {
      active.stroke.points.push({
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      });
    }
    redraw();
  };

  const onUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeRef.current?.pointerId !== event.pointerId) return;
    activeRef.current = null;
    setStrokeCount(strokesRef.current.length);
  };

  const undo = () => {
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redraw();
  };

  const clear = () => {
    strokesRef.current = [];
    setStrokeCount(0);
    redraw();
  };

  const tool = "flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition";

  return (
    <div>
      <div role="radiogroup" aria-label="Note size" className="mb-3 grid grid-cols-3 gap-2">
        {(Object.keys(DRAW_SHAPES) as DrawShape[]).map((key) => {
          const on = key === shape;
          const s = DRAW_SHAPES[key];
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!on && strokeCount > 0}
              onClick={() => onShapeChange(key)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition disabled:opacity-40 ${
                on ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--quiet)]"
              }`}
            >
              <span
                aria-hidden="true"
                className="rounded-[2px] border-2 border-current"
                style={{ width: (s.w / 1200) * 18, height: (s.h / 1200) * 18 }}
              />
              {s.label}
            </button>
          );
        })}
      </div>
      {strokeCount > 0 ? <p className="-mt-1 mb-2 text-xs text-[var(--muted)]">Clear the drawing to change its size.</p> : null}

      <div
        className="relative mx-auto overflow-hidden rounded-[3px] shadow-[0_1px_1px_rgba(70,36,12,0.15),0_12px_24px_rgba(70,36,12,0.18)]"
        style={{ backgroundColor: background, aspectRatio: `${dims.w} / ${dims.h}`, maxHeight: "46dvh", maxWidth: "100%" }}
      >
        <canvas
          ref={canvasRef}
          width={dims.w}
          height={dims.h}
          aria-label="Drawing area"
          className={`block h-full w-full touch-none ${erasing ? "cursor-cell" : "cursor-crosshair"}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        {strokeCount === 0 ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center font-[family-name:var(--font-note)] text-2xl text-[#142033]/35">
            Draw here
          </p>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-1" role="radiogroup" aria-label="Pen color">
        {PEN_COLORS.map((c) => {
          const on = !erasing && color === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`Pen color ${c}`}
              onClick={() => {
                setColor(c);
                setErasing(false);
              }}
              className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-[var(--surface)] transition ${on ? "ring-2 ring-[var(--ink)]" : "ring-1 ring-black/15 hover:scale-110"}`}
              style={{ backgroundColor: c }}
            />
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-1">
        <div className="flex rounded-full bg-[var(--quiet)] p-1" role="radiogroup" aria-label="Brush size">
          {SIZES.map((s) => (
            <button
              key={s.px}
              type="button"
              role="radio"
              aria-checked={size === s.px}
              aria-label={s.label}
              onClick={() => setSize(s.px)}
              className={`flex h-8 w-9 items-center justify-center rounded-full transition ${size === s.px ? "bg-[var(--surface)] shadow-sm" : ""}`}
            >
              <span className="rounded-full bg-[var(--ink)]" style={{ width: 3 + s.px / 3, height: 3 + s.px / 3 }} />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={!erasing}
          aria-label="Pen"
          onClick={() => setErasing(false)}
          className={`${tool} ${!erasing ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--muted)] hover:bg-[var(--quiet)]"}`}
        >
          <PenLine className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Pen</span>
        </button>
        <button
          type="button"
          aria-pressed={erasing}
          aria-label="Eraser"
          onClick={() => setErasing(true)}
          className={`${tool} ${erasing ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--muted)] hover:bg-[var(--quiet)]"}`}
        >
          <Eraser className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Eraser</span>
        </button>
        <span className="flex-1" />
        <button type="button" onClick={undo} disabled={strokeCount === 0} aria-label="Undo" className={`${tool} text-[var(--muted)] hover:bg-[var(--quiet)] disabled:opacity-40`}>
          <Undo2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={clear} disabled={strokeCount === 0} aria-label="Clear drawing" className={`${tool} text-[var(--muted)] hover:bg-[var(--quiet)] disabled:opacity-40`}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
