/* Workspace layout sync (Cloudflare KV, same namespace as templates).
   Stores only section positions/sizes/visibility. PIN-gated by middleware.
   GET: any logged-in user (they receive Boris's layout).
   PUT: admin only — identity comes from the middleware via context.data. */
const KEY = "layout-v1";
export async function onRequestGet(context) {
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const value = await kv.get(KEY);
  return new Response(value || "null", {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
export async function onRequestPut(context) {
  const identity = context.data && context.data.identity;
  if (!identity || identity.role !== "admin")
    return Response.json({ error: "admin only: layout is read-only for users" },
                         { status: 403 });
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const body = await context.request.text();
  if (body.length > 256 * 1024) return Response.json({ error: "too large" }, { status: 413 });
  try { JSON.parse(body); } catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  await kv.put(KEY, body);
  return Response.json({ ok: true });
}
