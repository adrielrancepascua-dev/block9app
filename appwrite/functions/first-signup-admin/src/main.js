// Runs on users.*.create. Makes the new user an admin while there is only one admin (the owner).
// After the first new admin exists, it does nothing.
export default async ({ req, res, log, error }) => {
  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
  const project = process.env.APPWRITE_FUNCTION_PROJECT_ID;
  const key = req.headers["x-appwrite-key"];
  const headers = { "Content-Type": "application/json", "X-Appwrite-Project": project, "X-Appwrite-Key": key };

  let user = req.bodyJson;
  if (!user && req.bodyText) user = JSON.parse(req.bodyText);
  if (!user || !user.$id) return res.json({ skipped: "no user in event" });

  const q = encodeURIComponent(JSON.stringify({ method: "limit", values: [500] }));
  const list = await fetch(`${endpoint}/users?queries[]=${q}`, { headers });
  if (!list.ok) {
    error(`list users failed: ${list.status} ${await list.text()}`);
    return res.json({ ok: false }, 500);
  }
  const { users = [] } = await list.json();
  const admins = users.filter((u) => (u.labels || []).includes("admin") && u.$id !== user.$id);
  if (admins.length !== 1) {
    log(`Not promoting ${user.$id}: ${admins.length} admins already.`);
    return res.json({ skipped: "co-admin already chosen" });
  }

  const labels = Array.from(new Set([...(user.labels || []), "admin"]));
  const upd = await fetch(`${endpoint}/users/${user.$id}/labels`, { method: "PUT", headers, body: JSON.stringify({ labels }) });
  if (!upd.ok) {
    error(`label update failed: ${upd.status} ${await upd.text()}`);
    return res.json({ ok: false }, 500);
  }
  log(`Made ${user.name || user.$id} an admin.`);
  return res.json({ promoted: user.$id });
};
