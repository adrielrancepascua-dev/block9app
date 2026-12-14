export type NoteKind = "text" | "photo" | "drawing";

export type NoteShapeInput = {
  kind?: string | null;
  content?: string | null;
  media_w?: number | null;
  media_h?: number | null;
};

export type NoteBox = {
  width: string;
  /** Text notes only. */
  lines: number;
  fontSize: string;
};

/** How big a note sits on the wall: longer text gets wider and taller, pictures follow their shape. */
export function noteBox(post: NoteShapeInput): NoteBox {
  if ((post.kind === "photo" || post.kind === "drawing") && post.media_w && post.media_h) {
    const ratio = post.media_w / post.media_h;
    if (ratio >= 1.25) return { width: "clamp(10.5rem, 46vw, 15.5rem)", lines: 2, fontSize: "1rem" };
    if (ratio <= 0.8) return { width: "clamp(7.75rem, 33vw, 10.75rem)", lines: 2, fontSize: "1rem" };
    return { width: "clamp(8.75rem, 38vw, 12.25rem)", lines: 2, fontSize: "1rem" };
  }
  const text = post.content ?? "";
  // A line break takes about as much room as a short phrase.
  const weight = text.length + (text.match(/\n/g)?.length ?? 0) * 24;
  if (weight <= 60) return { width: "clamp(7.25rem, 30vw, 10rem)", lines: 6, fontSize: "1.2rem" };
  if (weight <= 160) return { width: "clamp(9rem, 40vw, 13rem)", lines: 8, fontSize: "1.15rem" };
  if (weight <= 400) return { width: "clamp(11rem, 52vw, 16rem)", lines: 11, fontSize: "1.1rem" };
  return { width: "clamp(12.5rem, 60vw, 18.5rem)", lines: 14, fontSize: "1.05rem" };
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1600;

export type PreparedImage = { file: File; width: number; height: number; previewUrl: string };

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("unreadable"));
    img.src = src;
  });
}

/**
 * Get a picked photo or GIF ready for the wall. GIFs stay as they are so they keep moving;
 * other photos are shrunk to at most 1600px so the wall loads fast on data.
 */
export async function prepareImage(picked: File): Promise<PreparedImage> {
  const url = URL.createObjectURL(picked);
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Couldn't open that picture. Try a JPG, PNG or GIF.");
  }
  const width = img.naturalWidth;
  const height = img.naturalHeight;

  if (picked.type === "image/gif" || /\.gif$/i.test(picked.name)) {
    if (picked.size > MAX_BYTES) {
      URL.revokeObjectURL(url);
      throw new Error("That GIF is over 8 MB. Pick a smaller one.");
    }
    const file = new File([picked], picked.name.replace(/[^\w.-]/g, "_") || "note.gif", { type: "image/gif" });
    return { file, width, height, previewUrl: url };
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    URL.revokeObjectURL(url);
    throw new Error("Couldn't process that picture.");
  }
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  URL.revokeObjectURL(url);
  if (!blob) throw new Error("Couldn't process that picture.");
  if (blob.size > MAX_BYTES) throw new Error("That picture is too big. Pick a smaller one.");
  const file = new File([blob], "note.jpg", { type: "image/jpeg" });
  return { file, width: w, height: h, previewUrl: URL.createObjectURL(blob) };
}

/** The storage file id inside a view URL we made, so the file can be removed with its note. */
export function fileIdFromUrl(url: string | null | undefined) {
  return url?.match(/\/files\/([^/?]+)\/view/)?.[1] ?? null;
}
