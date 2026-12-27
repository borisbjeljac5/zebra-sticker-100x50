/* Template sync storage (Cloudflare KV).
   Stores only template designs, order, renames and deletions.
   Filled labels / history never leave the computer they were printed on.
   Access is already gated by the PIN middleware in ../_middleware.js.
   Requires a KV namespace bound to the Pages project as TEMPLATES_KV.

   Admin-only templates: templates the admin hid (store.hidden ids /
   user template hidden flag), and any template whose name ends in
   ".Password"
   (case-insensitive, e.g. "Denis.Password") is visible only to the
   admin (Boris). Defence in depth, enforced here on the server:
   - GET for a non-admin strips admin-only templates (and references
     to them in renamed/order/deleted) before responding.
   - PUT from a non-admin is merged: admin-only entries already in KV
     are preserved, and any admin-only entries in the user's payload
     are ignored, so a user can neither delete, overwrite nor create
     an admin-only template.
   - Admin GET/PUT are unchanged.
   Identity comes from the middleware via context.data; a missing
   identity is treated as non-admin (fail closed). */

const KEY = "templates-v1";

function isAdminOnlyName(name) {
  return typeof name === "string" &&
    name.trim().toLowerCase().endsWith(".password");
}

function isAdmin(context) {
  const identity = context.data && context.data.identity;
  return !!identity && identity.role === "admin";
}

/* IDs of admin-only templates in a store: user templates named
   *.Password, plus built-in/gLabels templates renamed to *.Password. */
function adminOnlyIds(store) {
  const ids = new Set();
  if (!store || typeof store !== "object") return ids;
  if (Array.isArray(store.hidden))
    for (const id of store.hidden) if (typeof id === "string") ids.add(id);
  if (Array.isArray(store.user))
    for (const u of store.user)
      if (u && u.id && (u.hidden || isAdminOnlyName(u.name))) ids.add(u.id);
  if (store.renamed && typeof store.renamed === "object")
    for (const [id, name] of Object.entries(store.renamed))
      if (isAdminOnlyName(name)) ids.add(id);
  if (store.overrides && typeof store.overrides === "object")
    for (const [id, ov] of Object.entries(store.overrides))
      if (ov && isAdminOnlyName(ov.name)) ids.add(id);
  return ids;
}

/* Copy of the store with every admin-only template and reference removed. */
function stripAdminOnly(store) {
  if (!store || typeof store !== "object" || Array.isArray(store)) return store;
  const ids = adminOnlyIds(store);
  const out = Object.assign({}, store);
  if (Array.isArray(store.user))
    out.user = store.user.filter(u => !(u && (u.hidden || ids.has(u.id) ||
      isAdminOnlyName(u.name))));
  /* users neither learn which templates are hidden nor hide their own */
  out.hidden = [];
  if (store.renamed && typeof store.renamed === "object") {
    out.renamed = {};
    for (const [id, name] of Object.entries(store.renamed))
      if (!ids.has(id) && !isAdminOnlyName(name)) out.renamed[id] = name;
  }
  for (const key of ["deleted", "order"])
    if (Array.isArray(store[key]))
      out[key] = store[key].filter(id => !ids.has(id));
  /* Overrides replace built-in/gLabels content; admin-only ones
     (hidden template or *.Password name) never reach a user. */
  if (store.overrides && typeof store.overrides === "object") {
    out.overrides = {};
    for (const [id, ov] of Object.entries(store.overrides))
      if (!ids.has(id) && !(ov && isAdminOnlyName(ov.name)))
        out.overrides[id] = ov;
  }
  return out;
}

/* Merge a non-admin PUT over the existing store: the user's (stripped)
   store wins for everything ordinary, but admin-only entries already
   in KV are carried over untouched. */
function mergeUserPut(incoming, existing) {
  const out = stripAdminOnly(
    incoming && typeof incoming === "object" && !Array.isArray(incoming)
      ? incoming : {});
  if (!existing || typeof existing !== "object" || Array.isArray(existing))
    return out;
  const ids = adminOnlyIds(existing);
  if (!ids.size) return out;
  /* Drop anything in the user's payload that references an existing
     admin-only id (overwrite-by-id, reordering, undeleting, renaming). */
  if (Array.isArray(out.user))
    out.user = out.user.filter(u => !(u && ids.has(u.id)));
  if (out.renamed && typeof out.renamed === "object")
    for (const id of Object.keys(out.renamed))
      if (ids.has(id)) delete out.renamed[id];
  for (const key of ["deleted", "order"])
    if (Array.isArray(out[key]))
      out[key] = out[key].filter(id => !ids.has(id));

  if (Array.isArray(existing.user)) {
    const kept = existing.user.filter(u => u && ids.has(u.id));
    out.user = (Array.isArray(out.user) ? out.user : []).concat(kept);
  }
  if (existing.renamed && typeof existing.renamed === "object") {
    out.renamed = Object.assign({}, out.renamed);
    for (const [id, name] of Object.entries(existing.renamed))
      if (ids.has(id) || isAdminOnlyName(name)) out.renamed[id] = name;
  }
  for (const key of ["deleted", "order"]) {
    if (Array.isArray(existing[key])) {
      const kept = existing[key].filter(id => ids.has(id));
      const base = Array.isArray(out[key]) ? out[key] : [];
      out[key] = base.concat(kept.filter(id => !base.includes(id)));
    }
  }
  if (Array.isArray(existing.hidden))
    out.hidden = existing.hidden.filter(id => typeof id === "string");
  /* Preserve admin-only overrides; drop user attempts to touch them.
     Ordinary overrides in the user payload (e.g. overwriting Sprejem)
     are kept, so the updated template syncs to everyone. */
  if (out.overrides && typeof out.overrides === "object")
    for (const id of Object.keys(out.overrides))
      if (ids.has(id)) delete out.overrides[id];
  if (existing.overrides && typeof existing.overrides === "object") {
    out.overrides = Object.assign({}, out.overrides);
    for (const [id, ov] of Object.entries(existing.overrides))
      if (ids.has(id) || (ov && isAdminOnlyName(ov.name)))
        out.overrides[id] = ov;
  }
  return out;
}

export async function onRequestGet(context) {
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const value = await kv.get(KEY);
  if (isAdmin(context) || !value) {
    return new Response(value || "null", {
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
  }
  let data;
  try { data = JSON.parse(value); } catch (e) { data = null; }
  return Response.json(stripAdminOnly(data), {
    headers: { "cache-control": "no-store" }
  });
}

export async function onRequestPut(context) {
  const kv = context.env.TEMPLATES_KV;
  if (!kv) return Response.json({ error: "KV not bound" }, { status: 501 });
  const body = await context.request.text();
  if (body.length > 512 * 1024)
    return Response.json({ error: "too large" }, { status: 413 });
  let incoming;
  try { incoming = JSON.parse(body); }
  catch (e) { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (isAdmin(context)) {
    await kv.put(KEY, body);
    return Response.json({ ok: true });
  }
  let existing = null;
  try { existing = JSON.parse((await kv.get(KEY)) || "null"); } catch (e) {}
  const merged = mergeUserPut(incoming, existing);
  await kv.put(KEY, JSON.stringify(merged));
  return Response.json({ ok: true });
}
