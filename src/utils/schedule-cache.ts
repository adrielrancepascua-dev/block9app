export interface Schedule {
  id: string;
  subject: string;
  room: string;
  start_time: string;
  end_time: string | null;
}

const KEY = "block9-schedules-v2";

/** Last schedule we loaded, so the app opens instantly and works offline. */
export function readCachedSchedules(): Schedule[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Schedule[]) : null;
  } catch {
    return null;
  }
}

export function writeCachedSchedules(schedules: Schedule[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(schedules));
  } catch {}
}
