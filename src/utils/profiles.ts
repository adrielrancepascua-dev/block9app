import { db, Query } from "@/utils/appwrite";

export interface PublicProfile {
  name: string;
  avatar_url: string | null;
  custom_bg_url: string | null;
}

type ProfileRow = { name: string; avatar_url: string | null; custom_bg_url: string | null };

const cache = new Map<string, PublicProfile>();
const inflight = new Map<string, Promise<void>>();

/** Look up names and photos for a set of user ids. Cached for the session; a class is small. */
export async function loadProfiles(ids: Iterable<string>, { fresh = false } = {}): Promise<Map<string, PublicProfile>> {
  const wanted = [...new Set([...ids].filter(Boolean))];
  const missing = fresh ? wanted : wanted.filter((id) => !cache.has(id) && !inflight.has(id));
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    const job = (async () => {
      const res = await db.list<ProfileRow>("profiles", [Query.equal("$id", chunk), Query.limit(100)]);
      for (const row of res.data ?? []) {
        cache.set(row.id, { name: row.name, avatar_url: row.avatar_url ?? null, custom_bg_url: row.custom_bg_url ?? null });
      }
    })();
    chunk.forEach((id) => inflight.set(id, job));
    try {
      await job;
    } finally {
      chunk.forEach((id) => inflight.delete(id));
    }
  }
  await Promise.all(wanted.map((id) => inflight.get(id)).filter(Boolean));
  return new Map(wanted.filter((id) => cache.has(id)).map((id) => [id, cache.get(id)!]));
}

export function cachedProfile(id: string) {
  return cache.get(id) ?? null;
}

export function rememberProfile(id: string, profile: Partial<PublicProfile>) {
  const current = cache.get(id) ?? { name: "", avatar_url: null, custom_bg_url: null };
  cache.set(id, { ...current, ...profile });
}

/** Attach `profiles: {name, avatar_url, custom_bg_url}` to rows by their author column. */
export async function withProfiles<T extends Record<string, unknown>>(rows: T[], key: keyof T = "author_id" as keyof T) {
  const map = await loadProfiles(rows.map((row) => String(row[key] ?? "")));
  return rows.map((row) => ({ ...row, profiles: map.get(String(row[key] ?? "")) ?? null }));
}
