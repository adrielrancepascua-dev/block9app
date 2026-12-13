import { NextResponse } from "next/server";
import { Client, Query, TablesDB } from "node-appwrite";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, DATABASE_ID } from "@/utils/appwrite-config";

interface WidgetScheduleRow {
  id: string;
  subject: string;
  room: string | null;
  start_time: string;
  end_time: string | null;
}

const MANILA_OFFSET_MINUTES = 8 * 60;

const formatClock = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "TBA";

  return d.toLocaleTimeString("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const getManilaDayRange = () => {
  const now = new Date();

  // Convert "now" to Manila-local clock by shifting from UTC.
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const manilaNow = new Date(utcMs + MANILA_OFFSET_MINUTES * 60_000);

  const year = manilaNow.getUTCFullYear();
  const month = manilaNow.getUTCMonth();
  const day = manilaNow.getUTCDate();

  const dayStartUtcMs = Date.UTC(year, month, day, 0, 0, 0) - MANILA_OFFSET_MINUTES * 60_000;
  const nextDayStartUtcMs = Date.UTC(year, month, day + 1, 0, 0, 0) - MANILA_OFFSET_MINUTES * 60_000;

  const dateLabel = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return {
    dateLabel,
    startIso: new Date(dayStartUtcMs).toISOString(),
    endExclusiveIso: new Date(nextDayStartUtcMs).toISOString(),
  };
};

export async function GET(request: Request) {
  const requiredWidgetKey = process.env.WIDGET_API_KEY;

  if (requiredWidgetKey) {
    const url = new URL(request.url);
    const incomingKey = url.searchParams.get("key")?.trim();

    if (!incomingKey || incomingKey !== requiredWidgetKey) {
      return NextResponse.json({ message: "Unauthorized widget key." }, { status: 401 });
    }
  }

  try {
    // Schedules are readable without signing in, so no API key is needed here.
    const tables = new TablesDB(new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID));

    const { dateLabel, startIso, endExclusiveIso } = getManilaDayRange();

    const { rows } = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId: "schedules",
      queries: [
        Query.greaterThanEqual("start_time", startIso),
        Query.lessThan("start_time", endExclusiveIso),
        Query.orderAsc("start_time"),
        Query.limit(50),
      ],
    });

    const schedules = (rows as unknown as (WidgetScheduleRow & { $id: string })[]).map((item) => ({
      id: item.$id,
      subject: item.subject,
      room: item.room,
      start_time: item.start_time,
      end_time: item.end_time,
      start_label: formatClock(item.start_time),
      end_label: item.end_time ? formatClock(item.end_time) : null,
    }));

    return NextResponse.json(
      {
        date: dateLabel,
        timezone: "Asia/Manila",
        total: schedules.length,
        schedules,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
        },
      }
    );
  } catch (err: unknown) {
    console.error("Widget schedule fetch failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ message: "Could not load today's schedule right now." }, { status: 500 });
  }
}