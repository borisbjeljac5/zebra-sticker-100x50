/* Workspace layout sync (Cloudflare KV, same namespace as templates).
   Stores only section positions/sizes/visibility. PIN-gated by middleware. */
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
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const body = await context.request.text();
  if (body.length > 256 * 1024) return Response.json({ error: "too large" }, { status: 413 });
  try { JSON.parse(body); } catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  await kv.put(KEY, body);
  return Response.json({ ok: true });
}
