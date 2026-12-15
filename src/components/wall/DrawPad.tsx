"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { Check, Eraser, Maximize2, PenLine, Redo2, Trash2, Undo2 } from "lucide-react";

/** "fill" takes the shape of the free space on screen in full screen mode, so the note is as big as it can be. */
export type DrawShape = "square" | "wide" | "tall" | "fill";
type FixedShape = Exclude<DrawShape, "fill">;

export const DRAW_SHAPES: Record<FixedShape, { label: string; w: number; h: number }> = {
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

type Point = { x: number; y: number };
type Stroke = { color: string; size: number; erase: boolean; points: Point[] };

export type DrawPadHandle = {
  isEmpty: () => boolean;
  /** Transparent PNG of the strokes; the note color sits behind it on the wall. */
  toBlob: () => Promise<Blob | null>;
  size: () => { w: number; h: number };
};

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function style(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  ctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function dot(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const p = stroke.points[0];
  ctx.save();
  style(ctx, stroke);
  ctx.beginPath();
  ctx.arc(p.x, p.y, stroke.size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw only the piece of the stroke that point k adds, so drawing stays fast however many strokes
 * are already on the note. Pieces join through midpoints with curves, which keeps lines smooth.
 */
function segment(ctx: CanvasRenderingContext2D, stroke: Stroke, k: number) {
  const p = stroke.points;
  ctx.save();
  style(ctx, stroke);
  ctx.beginPath();
  if (k === 1) {
    ctx.moveTo(p[0].x, p[0].y);
    const m = mid(p[0], p[1]);
    ctx.lineTo(m.x, m.y);
  } else {
    const from = mid(p[k - 2], p[k - 1]);
    const to = mid(p[k - 1], p[k]);
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(p[k - 1].x, p[k - 1].y, to.x, to.y);
  }
  ctx.stroke();
  ctx.restore();
}

function tail(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const p = stroke.points;
  if (p.length < 2) return;
  const from = mid(p[p.length - 2], p[p.length - 1]);
  const last = p[p.length - 1];
  ctx.save();
  style(ctx, stroke);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

/** The whole stroke at once, the same shape the pieces above make. Used after undo or a resize. */
function paint(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (!stroke.points.length) return;
  dot(ctx, stroke);
  for (let k = 1; k < stroke.points.length; k++) segment(ctx, stroke, k);
  tail(ctx, stroke);
}

export default function DrawPad({
  ref,
  background,
  shape,
  onShapeChange,
  paperColors,
  onBackgroundChange,
}: {
  ref?: Ref<DrawPadHandle>;
  background: string;
  shape: DrawShape;
  onShapeChange: (shape: DrawShape) => void;
  /** Note colors to offer as paper in full screen. */
  paperColors?: string[];
  onBackgroundChange?: (color: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeRef = useRef<{ pointerId: number; stroke: Stroke } | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  /** Strokes taken back by Undo, newest last. A new stroke or Clear empties it. */
  const redoRef = useRef<Stroke[]>([]);
  const [redoCount, setRedoCount] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [size, setSize] = useState(SIZES[1].px);
  const [erasing, setErasing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pushedHistory = useRef(false);
  const [fillDims, setFillDims] = useState({ w: 1200, h: 800 });
  const dims = shape === "fill" ? { label: "Fill", ...fillDims } : DRAW_SHAPES[shape];

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokesRef.current) paint(ctx, stroke);
  }, []);

  // The canvas is a new element when switching in or out of full screen: paint the strokes back onto it.
  const attachCanvas = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node;
      if (node) redraw();
    },
    [redraw]
  );

  useEffect(() => {
    redraw();
  }, [dims.w, dims.h, redraw]);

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

  // Full screen: fit the note into whatever space the tools leave, in portrait or landscape.
  useEffect(() => {
    if (!fullscreen) return;
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const sw = stage.clientWidth;
      const sh = stage.clientHeight;
      if (!sw || !sh) return;
      let target = { w: dims.w, h: dims.h };
      // Until the first stroke, a "fill" note takes the exact shape of the space, sideways or upright.
      if (shape === "fill" && strokesRef.current.length === 0) {
        const ratio = Math.min(2.4, Math.max(0.45, sw / sh));
        target = ratio >= 1 ? { w: 1400, h: Math.round(1400 / ratio) } : { w: Math.round(1400 * ratio), h: 1400 };
        setFillDims((prev) => (prev.w === target.w && prev.h === target.h ? prev : target));
      }
      const scale = Math.min(sw / target.w, sh / target.h);
      setFit({ w: Math.floor(target.w * scale), h: Math.floor(target.h * scale) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fullscreen, shape, dims.w, dims.h]);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  // The phone's back button leaves full screen instead of leaving the page and losing the drawing.
  useEffect(() => {
    if (!fullscreen) return;
    const onPop = () => {
      pushedHistory.current = false;
      closeFullscreen();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [fullscreen, closeFullscreen]);

  const openFullscreen = () => {
    // Nothing drawn yet: make the note as big as the screen allows.
    if (strokesRef.current.length === 0) onShapeChange("fill");
    setFullscreen(true);
    window.history.pushState({ drawing: true }, "");
    pushedHistory.current = true;
    // Also hide the browser's bars where the browser allows it (Android Chrome does; iPhone Safari doesn't).
    void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const done = () => {
    if (pushedHistory.current) {
      pushedHistory.current = false;
      window.history.back();
    }
    closeFullscreen();
  };

  const toCanvas = (canvas: HTMLCanvasElement, clientX: number, clientY: number): Point => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const endStroke = () => {
    const active = activeRef.current;
    if (!active) return;
    activeRef.current = null;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) tail(ctx, active.stroke);
    setStrokeCount(strokesRef.current.length);
  };

  const onDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const active = activeRef.current;
    if (active) {
      // A second finger or a palm while drawing: ignore it. But if the first stroke's finger was lost
      // without the browser telling us, finish that stroke so drawing never gets stuck.
      if (canvas.hasPointerCapture(active.pointerId)) return;
      endStroke();
    }
    canvas.setPointerCapture(event.pointerId);
    const stroke: Stroke = { color, size, erase: erasing, points: [toCanvas(canvas, event.clientX, event.clientY)] };
    activeRef.current = { pointerId: event.pointerId, stroke };
    strokesRef.current.push(stroke);
    if (redoRef.current.length) {
      redoRef.current = [];
      setRedoCount(0);
    }
    setConfirmClear(false);
    const ctx = canvas.getContext("2d");
    if (ctx) dot(ctx, stroke);
  };

  const onMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const active = activeRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const canvas = event.currentTarget;
    const ctx = canvas.getContext("2d");
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const points = active.stroke.points;
    for (const e of events.length ? events : [event.nativeEvent]) {
      const p = toCanvas(canvas, e.clientX, e.clientY);
      const last = points[points.length - 1];
      if (Math.abs(p.x - last.x) < 0.5 && Math.abs(p.y - last.y) < 0.5) continue;
      points.push(p);
      if (ctx) segment(ctx, active.stroke, points.length - 1);
    }
  };

  const onUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeRef.current?.pointerId !== event.pointerId) return;
    endStroke();
  };

  const undo = () => {
    endStroke();
    const stroke = strokesRef.current.pop();
    if (stroke) {
      redoRef.current.push(stroke);
      setRedoCount(redoRef.current.length);
    }
    setStrokeCount(strokesRef.current.length);
    redraw();
  };

  const redo = () => {
    endStroke();
    const stroke = redoRef.current.pop();
    if (!stroke) return;
    strokesRef.current.push(stroke);
    setRedoCount(redoRef.current.length);
    setStrokeCount(strokesRef.current.length);
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) paint(ctx, stroke);
  };

  const clear = () => {
    activeRef.current = null;
    strokesRef.current = [];
    redoRef.current = [];
    setStrokeCount(0);
    setRedoCount(0);
    setConfirmClear(false);
    redraw();
  };

  /** Undo, Redo and Clear (Clear asks first). */
  const historyButtons = (iconClass: string, extra = "") => (
    <>
      <button type="button" onClick={undo} disabled={strokeCount === 0} aria-label="Undo" className={`${tool} ${extra} text-[var(--muted)] hover:bg-[var(--quiet)] disabled:opacity-40`}>
        <Undo2 className={iconClass} />
      </button>
      <button type="button" onClick={redo} disabled={redoCount === 0} aria-label="Redo" className={`${tool} ${extra} text-[var(--muted)] hover:bg-[var(--quiet)] disabled:opacity-40`}>
        <Redo2 className={iconClass} />
      </button>
      <button
        type="button"
        onClick={() => setConfirmClear(true)}
        disabled={strokeCount === 0}
        aria-label="Clear drawing"
        className={`${tool} ${extra} text-[var(--muted)] hover:bg-[var(--quiet)] disabled:opacity-40`}
      >
        <Trash2 className={iconClass} />
      </button>
    </>
  );

  const clearConfirm = confirmClear ? (
    <div className="absolute inset-x-2 bottom-2 z-10 flex items-center gap-2 rounded-2xl bg-[#142033]/90 p-1.5 pl-4 text-white shadow-lg backdrop-blur-sm" role="alertdialog" aria-label="Clear the whole drawing?">
      <span className="mr-auto text-sm font-semibold">Clear the whole drawing?</span>
      <button type="button" onClick={() => setConfirmClear(false)} className="min-h-10 rounded-full px-3 text-sm font-semibold text-white/80 hover:text-white">
        Keep
      </button>
      <button type="button" onClick={clear} className="min-h-10 rounded-full bg-[#d6404c] px-4 text-sm font-semibold text-white">
        Clear
      </button>
    </div>
  ) : null;

  const tool = "flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition";

  const canvasEl = (
    <canvas
      ref={attachCanvas}
      width={dims.w}
      height={dims.h}
      aria-label="Drawing area"
      className={`block h-full w-full touch-none ${erasing ? "cursor-cell" : "cursor-crosshair"}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
    />
  );

  const hint =
    strokeCount === 0 ? (
      <p className="pointer-events-none absolute inset-0 flex items-center justify-center font-[family-name:var(--font-note)] text-2xl text-[#142033]/35">
        Draw here
      </p>
    ) : null;

  const shapePicker = (compact: boolean) => (
    <div role="radiogroup" aria-label="Note size" className={compact ? "flex gap-1" : `grid gap-2 ${shape === "fill" ? "grid-cols-4" : "grid-cols-3"}`}>
      {(compact || shape === "fill") ? (
        <button
          type="button"
          role="radio"
          aria-checked={shape === "fill"}
          aria-label="Fill the screen"
          disabled={shape !== "fill" && strokeCount > 0}
          onClick={() => onShapeChange("fill")}
          className={`flex items-center justify-center gap-2 border text-sm font-semibold transition disabled:opacity-35 ${
            compact ? "h-10 w-10 rounded-full" : "min-h-11 rounded-xl"
          } ${
            shape === "fill" ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--quiet)]"
          }`}
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          {compact ? null : "Fill"}
        </button>
      ) : null}
      {(Object.keys(DRAW_SHAPES) as FixedShape[]).map((key) => {
        const on = key === shape;
        const s = DRAW_SHAPES[key];
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={s.label}
            disabled={!on && strokeCount > 0}
            onClick={() => onShapeChange(key)}
            className={`flex items-center justify-center gap-2 border text-sm font-semibold transition disabled:opacity-35 ${
              compact ? "h-10 w-10 rounded-full" : "min-h-11 rounded-xl"
            } ${
              on ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--quiet)]"
            }`}
          >
            <span aria-hidden="true" className="rounded-[2px] border-2 border-current" style={{ width: (s.w / 1200) * 18, height: (s.h / 1200) * 18 }} />
            {compact ? null : s.label}
          </button>
        );
      })}
    </div>
  );

  const penColors = (cols?: number) => (
    <div
      role="radiogroup"
      aria-label="Pen color"
      className={cols ? "grid gap-1.5" : "flex flex-wrap justify-between gap-1"}
      style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}
    >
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
            className={`mx-auto h-7 w-7 rounded-full ring-offset-2 ring-offset-[var(--surface)] transition ${on ? "ring-2 ring-[var(--ink)]" : "ring-1 ring-black/15 hover:scale-110"}`}
            style={{ backgroundColor: c }}
          />
        );
      })}
    </div>
  );

  const brushRow = (withHistory: boolean) => (
    <div className="flex flex-wrap items-center gap-1">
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
      </button>
      <button
        type="button"
        aria-pressed={erasing}
        aria-label="Eraser"
        onClick={() => setErasing(true)}
        className={`${tool} ${erasing ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--muted)] hover:bg-[var(--quiet)]"}`}
      >
        <Eraser className="h-4 w-4" aria-hidden="true" />
      </button>
      {withHistory ? (
        <>
          <span className="flex-1" />
          {historyButtons("h-4 w-4", "px-2")}
        </>
      ) : null}
    </div>
  );

  const paperPicker =
    paperColors && onBackgroundChange ? (
      <div role="radiogroup" aria-label="Paper color" className="flex flex-wrap gap-1.5">
        {paperColors.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={background === c}
            aria-label={`Paper color ${c}`}
            onClick={() => onBackgroundChange(c)}
            className={`h-7 w-7 rounded-md ring-offset-2 ring-offset-[var(--surface)] ${background === c ? "ring-2 ring-[var(--ink)]" : "ring-1 ring-black/15"}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    ) : null;

  if (fullscreen && typeof document !== "undefined") {
    return (
      <>
        <p className="py-10 text-center text-sm text-[var(--muted)]">Drawing in full screen…</p>
        {createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Draw in full screen"
            className="fixed inset-0 z-[300] flex flex-col bg-[var(--surface)] text-[var(--ink)] landscape:flex-row"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              paddingBottom: "env(safe-area-inset-bottom)",
              paddingLeft: "env(safe-area-inset-left)",
              paddingRight: "env(safe-area-inset-right)",
            }}
          >
            {/* Portrait: top bar. Landscape: this moves into the side panel below. */}
            <div className="flex shrink-0 items-center gap-2 border-b border-[var(--line)] px-3 py-2 landscape:hidden">
              {shapePicker(true)}
              <span className="flex-1" />
              <button type="button" onClick={done} className="flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white">
                <Check className="h-4 w-4" aria-hidden="true" />
                Done
              </button>
            </div>

            <div className="relative min-h-0 min-w-0 flex-1">
              <div ref={stageRef} className="absolute inset-2 flex items-center justify-center">
                <div
                  className="relative overflow-hidden rounded-[3px] shadow-[0_1px_1px_rgba(70,36,12,0.15),0_12px_24px_rgba(70,36,12,0.18)]"
                  style={{ backgroundColor: background, width: fit?.w ?? 0, height: fit?.h ?? 0 }}
                >
                  {canvasEl}
                  {hint}
                  {clearConfirm}
                </div>
              </div>
            </div>

            {/* Portrait: tools along the bottom. Landscape: a side panel with everything. */}
            <div className="shrink-0 space-y-2.5 border-t border-[var(--line)] px-3 pt-2.5 pb-3 landscape:w-60 landscape:overflow-y-auto landscape:border-t-0 landscape:border-l landscape:pt-3">
              <div className="hidden items-center gap-1 landscape:flex">
                <button
                  type="button"
                  onClick={done}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] text-sm font-semibold text-white"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Done
                </button>
              </div>
              <div className="hidden items-center justify-between landscape:flex">{historyButtons("h-4 w-4", "flex-1")}</div>
              <div className="hidden landscape:block">{shapePicker(true)}</div>
              <div className="landscape:hidden">{penColors()}</div>
              <div className="hidden landscape:block">{penColors(5)}</div>
              <div className="landscape:hidden">{brushRow(true)}</div>
              <div className="hidden landscape:block">{brushRow(false)}</div>
              {paperPicker ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--muted)]">Paper</span>
                  {paperPicker}
                </div>
              ) : null}
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  return (
    <div>
      <div className="mb-3">{shapePicker(false)}</div>
      {strokeCount > 0 ? <p className="-mt-1 mb-2 text-xs text-[var(--muted)]">Clear the drawing to change its size.</p> : null}

      <div
        className="relative mx-auto overflow-hidden rounded-[3px] shadow-[0_1px_1px_rgba(70,36,12,0.15),0_12px_24px_rgba(70,36,12,0.18)]"
        style={{ backgroundColor: background, aspectRatio: `${dims.w} / ${dims.h}`, maxHeight: "46dvh", maxWidth: "100%" }}
      >
        {canvasEl}
        {hint}
        {clearConfirm}
        <button
          type="button"
          onClick={openFullscreen}
          aria-label="Draw in full screen"
          className="absolute top-2 right-2 flex h-9 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-semibold text-white backdrop-blur-sm"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          Full screen
        </button>
      </div>

      <div className="mt-3">{penColors()}</div>
      <div className="mt-3">{brushRow(true)}</div>
    </div>
  );
}
