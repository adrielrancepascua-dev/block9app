import { Account, AppwriteException, Client, ExecutionMethod, Functions, ID, Permission, Query, Role, Storage, TablesDB, type Models } from "appwrite";

import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, DATABASE_ID, MEDIA_BUCKET } from "@/utils/appwrite-config";

export { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, DATABASE_ID, MEDIA_BUCKET };

export const client = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
export const account = new Account(client);
export const tables = new TablesDB(client);
export const storage = new Storage(client);
export const functions = new Functions(client);

/**
 * Run an Appwrite Function and wait for its JSON reply. Returns an error message if the call
 * or the function itself failed.
 */
export async function runFunction(functionId: string, body: unknown): Promise<{ error: string | null }> {
  try {
    const execution = await functions.createExecution({
      functionId,
      body: JSON.stringify(body),
      async: false,
      method: ExecutionMethod.POST,
      headers: { "content-type": "application/json" },
    });
    if (execution.status !== "completed" || execution.responseStatusCode >= 400) {
      return { error: `Function ${functionId} failed (${execution.responseStatusCode})` };
    }
    return { error: null };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export { ID, Permission, Query, Role };

export type TableName =
  | "profiles"
  | "schedules"
  | "attendance"
  | "freedom_wall"
  | "freedom_wall_clear_votes"
  | "freedom_wall_reactions"
  | "chat_messages"
  | "chat_rooms"
  | "announcements";

export interface DbError {
  message: string;
  code?: number;
  type?: string;
}

export type Result<T> = { data: T; error: null } | { data: null; error: DbError };

/** Rows come back with Appwrite's `$` fields; give them the names the app already uses. */
export type Row<T> = T & { id: string; created_at: string; updated_at: string };

const SYSTEM_FIELDS = new Set(["$id", "$createdAt", "$updatedAt", "$permissions", "$sequence", "$tableId", "$databaseId"]);

function toRow<T>(raw: Models.Row | Models.DefaultRow): Row<T> {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) if (!SYSTEM_FIELDS.has(key)) data[key] = value;
  return { ...(data as T), id: raw.$id, created_at: raw.$createdAt, updated_at: raw.$updatedAt };
}

export function toDbError(err: unknown): DbError {
  if (err instanceof AppwriteException) return { message: err.message, code: err.code, type: err.type };
  if (err instanceof Error) return { message: err.message };
  return { message: "Something went wrong." };
}

async function wrap<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { data: await run(), error: null };
  } catch (err) {
    return { data: null, error: toDbError(err) };
  }
}

export const db = {
  list<T>(table: TableName, queries: string[] = []) {
    return wrap(async () => {
      const res = await tables.listRows({ databaseId: DATABASE_ID, tableId: table, queries });
      return res.rows.map((r) => toRow<T>(r));
    });
  },

  /** Every matching row, paged 100 at a time. */
  listAll<T>(table: TableName, queries: string[] = [], max = 2000) {
    return wrap(async () => {
      const out: Row<T>[] = [];
      let cursor: string | null = null;
      while (out.length < max) {
        const page: Models.RowList<Models.DefaultRow> = await tables.listRows({
          databaseId: DATABASE_ID,
          tableId: table,
          queries: [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])],
        });
        out.push(...page.rows.map((r) => toRow<T>(r)));
        if (page.rows.length < 100) break;
        cursor = page.rows[page.rows.length - 1].$id;
      }
      return out;
    });
  },

  count(table: TableName, queries: string[] = []) {
    return wrap(async () => {
      const res = await tables.listRows({
        databaseId: DATABASE_ID,
        tableId: table,
        queries: [...queries, Query.limit(1), Query.select(["$id"])],
      });
      return res.total;
    });
  },

  get<T>(table: TableName, id: string) {
    return wrap(async () => toRow<T>(await tables.getRow({ databaseId: DATABASE_ID, tableId: table, rowId: id })));
  },

  /** Like get, but a missing row is `null` instead of an error. */
  async maybe<T>(table: TableName, id: string): Promise<Result<Row<T> | null>> {
    const res = await db.get<T>(table, id);
    if (res.error?.code === 404) return { data: null, error: null };
    return res;
  },

  create<T>(table: TableName, data: Record<string, unknown>, opts: { id?: string; permissions?: string[] } = {}) {
    return wrap(async () =>
      toRow<T>(
        await tables.createRow({
          databaseId: DATABASE_ID,
          tableId: table,
          rowId: opts.id ?? ID.unique(),
          data,
          permissions: opts.permissions,
        }),
      ),
    );
  },

  update<T>(table: TableName, id: string, data: Record<string, unknown>) {
    return wrap(async () =>
      toRow<T>(await tables.updateRow({ databaseId: DATABASE_ID, tableId: table, rowId: id, data })),
    );
  },

  upsert<T>(table: TableName, id: string, data: Record<string, unknown>, permissions?: string[]) {
    return wrap(async () =>
      toRow<T>(await tables.upsertRow({ databaseId: DATABASE_ID, tableId: table, rowId: id, data, permissions })),
    );
  },

  remove(table: TableName, id: string) {
    return wrap(async () => {
      await tables.deleteRow({ databaseId: DATABASE_ID, tableId: table, rowId: id });
      return true;
    });
  },
};

/** Permissions for a row only its owner may change. */
export function ownerOnly(userId: string) {
  return [Permission.update(Role.user(userId)), Permission.delete(Role.user(userId))];
}

/** Stable row id for "one row per pair" tables (attendance, hearts). Max 36 chars. */
export async function pairId(a: string, b: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${a}:${b}`)));
  return "p" + Array.from(bytes.slice(0, 17), (x) => x.toString(16).padStart(2, "0")).join("");
}

export type RealtimeEvent<T> = { type: "create" | "update" | "delete"; table: TableName; row: Row<T> };

/** Listen to row changes on one or more tables. Returns an unsubscribe function. */
export function subscribe<T = Record<string, unknown>>(
  table: TableName | TableName[],
  onEvent: (event: RealtimeEvent<T>) => void,
): () => void {
  const names = Array.isArray(table) ? table : [table];
  const channels = names.map((t) => `tablesdb.${DATABASE_ID}.tables.${t}.rows`);
  try {
    return client.subscribe(channels, (message) => {
      const kind = message.events.find((e) => /\.(create|update|delete)$/.test(e));
      if (!kind) return;
      const type = kind.slice(kind.lastIndexOf(".") + 1) as RealtimeEvent<T>["type"];
      const tableName = (kind.match(/\.tables\.([^.]+)\./)?.[1] ?? names[0]) as TableName;
      onEvent({ type, table: tableName, row: toRow<T>(message.payload as Models.Row) });
    });
  } catch {
    return () => {};
  }
}

export function fileUrl(fileId: string) {
  return storage.getFileView({ bucketId: MEDIA_BUCKET, fileId }).toString();
}

/** Upload an image anyone can view; only the uploader can replace or delete it. */
export async function uploadImage(file: File, userId: string, prefix: string): Promise<Result<string>> {
  return wrap(async () => {
    const safePrefix = prefix.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
    const fileId = `${safePrefix}-${ID.unique()}`.slice(0, 36);
    const created = await storage.createFile({
      bucketId: MEDIA_BUCKET,
      fileId,
      file,
      permissions: [Permission.read(Role.any()), ...ownerOnly(userId)],
    });
    return fileUrl(created.$id);
  });
}
