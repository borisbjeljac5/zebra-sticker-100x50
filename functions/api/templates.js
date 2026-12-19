/* Template sync storage (Cloudflare KV).
   Stores only template designs, order, renames and deletions.
   Filled labels / history never leave the computer they were printed on.
   Access is already gated by the PIN middleware in ../_middleware.js.
   Requires a KV namespace bound to the Pages project as TEMPLATES_KV. */

const KEY = "templates-v1";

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
  if (body.length > 512 * 1024)
    return Response.json({ error: "too large" }, { status: 413 });
  try { JSON.parse(body); }
  catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  await kv.put(KEY, body);
  return Response.json({ ok: true });
}
