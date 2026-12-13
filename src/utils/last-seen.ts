export type SeenArea = "chat" | "wall";

const key = (area: SeenArea) => `block9-seen-${area}`;
const EVENT = "block9-seen";

/** When this person last looked at an area. First visit counts as "now" so new users start with no badge. */
export function getLastSeen(area: SeenArea): string {
  try {
    const value = localStorage.getItem(key(area));
    if (value) return value;
    const now = new Date().toISOString();
    localStorage.setItem(key(area), now);
    return now;
  } catch {
    return new Date().toISOString();
  }
}

export function markSeen(area: SeenArea) {
  try {
    localStorage.setItem(key(area), new Date().toISOString());
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: area }));
}

export function onSeen(listener: (area: SeenArea) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<SeenArea>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
