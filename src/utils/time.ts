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
