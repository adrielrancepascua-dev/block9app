export type NoteFontId = "hand" | "marker" | "clean" | "serif" | "type";

/** Fonts for text notes. scale evens out how big each font looks at the same size. */
export const NOTE_FONTS: { id: NoteFontId; label: string; family: string; scale: number }[] = [
  { id: "hand", label: "Script", family: "var(--font-note)", scale: 1 },
  { id: "marker", label: "Marker", family: "var(--font-note-marker)", scale: 0.8 },
  { id: "clean", label: "Clean", family: "var(--font-geist-sans)", scale: 0.74 },
  { id: "serif", label: "Classic", family: "var(--font-note-serif)", scale: 0.8 },
  { id: "type", label: "Typewriter", family: "var(--font-note-type)", scale: 0.66 },
];

export function noteFont(id: string | null | undefined) {
  return NOTE_FONTS.find((font) => font.id === id) ?? NOTE_FONTS[0];
}

/** "1.2rem" in Handwritten becomes the right size in the chosen font. */
export function scaledSize(size: string, id: string | null | undefined) {
  const match = size.match(/^([\d.]+)rem$/);
  if (!match) return size;
  return `${(parseFloat(match[1]) * noteFont(id).scale).toFixed(3)}rem`;
}
