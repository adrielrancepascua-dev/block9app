const toDate = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "8:00 AM" */
export function formatTime(value?: string | null) {
  const date = toDate(value);
  return date ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
}

/** "8:00 – 9:30 AM", or "11:00 AM – 1:00 PM" when the span crosses noon. */
export function formatSpan(start?: string | null, end?: string | null) {
  const startDate = toDate(start);
  const endDate = toDate(end);
  if (!startDate) return "Time not set";
  if (!endDate) return formatTime(start);

  const parts = (date: Date) =>
    new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).formatToParts(date);
  const startParts = parts(startDate);
  const endParts = parts(endDate);
  const period = (p: Intl.DateTimeFormatPart[]) => p.find((part) => part.type === "dayPeriod")?.value;

  if (period(startParts) && period(startParts) === period(endParts)) {
    const bare = startParts
      .filter((part) => part.type !== "dayPeriod")
      .map((part) => part.value)
      .join("")
      .trim();
    return `${bare} – ${formatTime(end)}`;
  }
  return `${formatTime(start)} – ${formatTime(end)}`;
}

export const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const fromDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Classes without an end time are treated as one hour long. */
export const classEnd = (item: { start_time: string; end_time: string | null }) =>
  item.end_time ? new Date(item.end_time).getTime() : new Date(item.start_time).getTime() + 60 * 60_000;

/** "12 min", "1 h 20 min", "3 h". */
export function durationLabel(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function greeting(now: Date) {
  const hour = now.getHours();
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** "Today", "Tomorrow", or "Monday, Dec 15". */
export function relativeDay(date: Date, now: Date) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(date) - day(now)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}
