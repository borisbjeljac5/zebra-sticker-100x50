/* Workspace layout sync (Cloudflare KV, same namespace as templates).
   Stores only section positions/sizes/visibility. PIN-gated by middleware.
   GET: any logged-in user (they receive Boris's layout).
   PUT: admin only — identity comes from the middleware via context.data.
   History: before an admin PUT overwrites the layout, the previous layout
   is snapshotted into layout-history-v1 (newest first, cap 20, at most one
   snapshot per 5 minutes so dragging does not flood it). There was no
   history before this, so older layouts cannot be recovered.
   GET ?history=1 (admin): snapshot timestamps.
   POST {restore:"<ts>"} (admin): make that snapshot the current layout,
   snapshotting the layout it replaces first.
   POST {saveSnapshot:true, layout:{...}, ts} (admin): store the sent
   layout as current and force-snapshot it into history (Save layout
   button), bypassing the 5-minute throttle. */
const KEY = "layout-v1";
const HISTORY_KEY = "layout-history-v1";
const HISTORY_CAP = 20;
const SNAPSHOT_MIN_MS = 5 * 60 * 1000;

function isAdmin(context) {
  const identity = context.data && context.data.identity;
  return !!identity && identity.role === "admin";
}
async function readHistory(kv) {
  try {
    const raw = await kv.get(HISTORY_KEY);
    const hist = raw ? JSON.parse(raw) : [];
    return Array.isArray(hist) ? hist.filter(e => e && e.ts && e.layout) : [];
  } catch (e) { return []; }
}
async function snapshotLayout(kv, parsed, force) {
  const hist = await readHistory(kv);
  if (!force && hist.length &&
      JSON.stringify(hist[0].layout) === JSON.stringify(parsed)) return;
  if (!force && hist.length &&
      Date.now() - Date.parse(hist[0].ts) < SNAPSHOT_MIN_MS) return;
  const ts = new Date().toISOString();
  hist.unshift({ ts, layout: parsed });
  await kv.put(HISTORY_KEY, JSON.stringify(hist.slice(0, HISTORY_CAP)));
  return ts;
}
async function snapshotCurrent(kv, force) {
  const current = await kv.get(KEY);
  if (!current) return;
  let parsed;
  try { parsed = JSON.parse(current); } catch (e) { return; }
  return snapshotLayout(kv, parsed, force);
}

export async function onRequestGet(context) {
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const url = new URL(context.request.url);
  if (url.searchParams.get("history")) {
    if (!isAdmin(context))
      return Response.json({ error: "admin only" }, { status: 403 });
    const hist = await readHistory(kv);
    return Response.json({ history: hist.map(e => ({ ts: e.ts })) },
      { headers: { "cache-control": "no-store" } });
  }
  const value = await kv.get(KEY);
  return new Response(value || "null", {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
export async function onRequestPut(context) {
  if (!isAdmin(context))
    return Response.json({ error: "admin only: layout is read-only for users" },
                         { status: 403 });
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const body = await context.request.text();
  if (body.length > 256 * 1024) return Response.json({ error: "too large" }, { status: 413 });
  try { JSON.parse(body); } catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  const current = await kv.get(KEY);
  if (current !== body) await snapshotCurrent(kv, false);
  await kv.put(KEY, body);
  return Response.json({ ok: true });
}
export async function onRequestPost(context) {
  if (!isAdmin(context))
    return Response.json({ error: "admin only" }, { status: 403 });
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  let req;
  try { req = await context.request.json(); }
  catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (req && req.saveSnapshot) {
    const lay = req.layout;
    if (!lay || typeof lay !== "object" || Array.isArray(lay))
      return Response.json({ error: "layout required" }, { status: 400 });
    const body = JSON.stringify({ layout: lay,
      ts: Number(req.ts) || Date.now() });
    if (body.length > 256 * 1024)
      return Response.json({ error: "too large" }, { status: 413 });
    await kv.put(KEY, body);
    const ts = await snapshotLayout(kv, JSON.parse(body), true);
    return Response.json({ ok: true, saved: ts },
      { headers: { "cache-control": "no-store" } });
  }
  const hist = await readHistory(kv);
  const entry = hist.find(e => e.ts === (req && req.restore));
  if (!entry) return Response.json({ error: "snapshot not found" }, { status: 404 });
  await snapshotCurrent(kv, true); /* the replaced layout stays recoverable */
  await kv.put(KEY, JSON.stringify(entry.layout));
  return Response.json({ ok: true, restored: entry.layout },
    { headers: { "cache-control": "no-store" } });
}
