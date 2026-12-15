// Lets any signed-in classmate move any Freedom Wall note.
// Only the position (x_pos, y_pos) and stacking order (z) change: the text, colour and author stay as they are,
// which is why this runs here with a server key instead of opening row updates to everyone.
export default async ({ req, res, error }) => {
  const userId = req.headers["x-appwrite-user-id"];
  if (!userId) return res.json({ ok: false, message: "Sign in first." }, 401);

  let body = req.bodyJson;
  if (!body && req.bodyText) {
    try {
      body = JSON.parse(req.bodyText);
    } catch {
      body = null;
    }
  }
  const id = typeof body?.id === "string" ? body.id : "";
  const x = Number(body?.x);
  const y = Number(body?.y);
  const z = Number(body?.z);
  const valid = /^[A-Za-z0-9._-]{1,36}$/.test(id) && [x, y].every((n) => Number.isFinite(n) && n >= -10 && n <= 110);
  if (!valid) return res.json({ ok: false, message: "Bad move." }, 400);
  // Stacking order is a timestamp; never let one jump far into the future and pin itself on top for good.
  const now = Date.now();
  const zSafe = Number.isFinite(z) ? Math.min(Math.round(z), now + 60_000) : now;

  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
  const project = process.env.APPWRITE_FUNCTION_PROJECT_ID;
  const headers = { "Content-Type": "application/json", "X-Appwrite-Project": project, "X-Appwrite-Key": req.headers["x-appwrite-key"] };
  const url = `${endpoint}/tablesdb/block9/tables/freedom_wall/rows/${encodeURIComponent(id)}`;
  const upd = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ data: { x_pos: Math.round(x), y_pos: Math.round(y), z: zSafe } }),
  });
  if (!upd.ok) {
    error(`move ${id} failed: ${upd.status} ${await upd.text()}`);
    return res.json({ ok: false }, upd.status === 404 ? 404 : 500);
  }
  return res.json({ ok: true });
};
