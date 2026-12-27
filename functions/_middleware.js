/* PIN gate for the hosted site (Cloudflare Pages Function).
   Admin PIN: SITE_PIN secret. Optional extra users: SITE_PINS secret, JSON
   object mapping name to PIN, e.g. {"Ana":"1234","Marko":"5678"}.
   Secrets live only in Cloudflare, never in this repository. If SITE_PIN is
   not set, the site stays open. Successful logins are logged (time, user,
   truncated user-agent, no IP) to KV key access-log-v1, capped at 500.
   Admin-only log page: /__admin (also deletes *.Password templates). GET /__me returns {user, role} for the
   client; only the admin role may change the section layout, so
   PUT /api/layout is admin-only (users still GET Boris's layout).
   Regular users may change their own PIN at /__pin/change; the new PIN is
   stored only as a salted SHA-256 hash in KV key pin-overrides-v1 and
   overrides SITE_PINS at login. Admin resets a user on /__admin, which
   clears the override back to the SITE_PINS PIN. The admin PIN itself is
   Cloudflare-only and cannot be changed in the app.
   2FA and QR login stay disabled. */

const COOKIE = "zebra_pin_ok";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}


const LOG_KEY = "access-log-v1";
const TEMPLATES_KEY = "templates-v1";
const OVERRIDE_KEY = "pin-overrides-v1";
const LOG_CAP = 500;
const ADMIN_USER = "Boris (admin)";

/* Automatic logout after 2 minutes without activity (Boris, 27. 12. 2026). */
const IDLE_LOGOUT_SCRIPT = `<script>(function(){var t;function r(){clearTimeout(t);` +
  `t=setTimeout(function(){location.href="/__logout";},120000);}` +
  `["pointerdown","pointermove","keydown","touchstart","wheel","click","input"]` +
  `.forEach(function(e){addEventListener(e,r,{passive:true});});r();})();<\/script>`;


function parseUserPins(env) {
  if (!env.SITE_PINS) return {};
  try {
    const obj = JSON.parse(env.SITE_PINS);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    const out = {};
    for (const [name, pin] of Object.entries(obj)) {
      const n = String(name).trim(), v = String(pin).trim();
      if (n && v) out[n] = v;
    }
    return out;
  } catch (e) { return {}; }
}
function b64urlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - text.length % 4) % 4);
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
async function cookieValue(adminPin, user, role) {
  const sig = await sha256Hex("zebra-user:" + adminPin + ":" + role + ":" + user);
  return "v2." + b64urlEncode(user) + "." + role + "." + sig;
}
async function identify(request, env, adminPin, legacyExpected) {
  const cookies = request.headers.get("cookie") || "";
  const pair = cookies.split(";").map(c => c.trim())
    .find(c => c.startsWith(COOKIE + "="));
  if (!pair) return null;
  const value = pair.slice(COOKIE.length + 1);
  if (value === legacyExpected) return { user: ADMIN_USER, role: "admin" };
  const parts = value.split(".");
  if (parts.length !== 4 || parts[0] !== "v2") return null;
  let user;
  try { user = b64urlDecode(parts[1]); } catch (e) { return null; }
  const role = parts[2];
  if (role !== "admin" && role !== "user") return null;
  const expected = await cookieValue(adminPin, user, role);
  if (value !== expected) return null;
  if (role === "user" && !(user in parseUserPins(env))) return null;
  return { user, role };
}

async function getPinOverrides(env) {
  if (!env.TEMPLATES_KV) return {};
  try {
    const raw = await env.TEMPLATES_KV.get(OVERRIDE_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return (obj && typeof obj === "object" && !Array.isArray(obj)) ? obj : {};
  } catch (e) { return {}; }
}
async function pinMatchesOverride(pin, override) {
  if (!override || !override.salt || !override.hash) return false;
  return (await sha256Hex(override.salt + ":" + pin)) === override.hash;
}
/* Effective PIN check: a stored override replaces the SITE_PINS PIN. */
async function userPinOk(env, overrides, name, given) {
  if (overrides[name]) return pinMatchesOverride(given, overrides[name]);
  return given === parseUserPins(env)[name];
}
function changePinPage(user, message, status) {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Zebralab — change PIN</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#132a2e;font-family:system-ui,sans-serif;color:#17202a}
.card{background:#fff;border-radius:16px;padding:32px 28px;width:min(340px,88vw);
box-shadow:0 18px 50px rgba(0,0,0,.35)}h1{font-size:18px;margin:0 0 4px}
p{color:#64707d;font-size:13.5px;margin:0 0 18px}label{display:block;font-size:13px;
font-weight:600;margin:12px 0 5px}
input{width:100%;box-sizing:border-box;font-size:22px;letter-spacing:.35em;text-align:center;
padding:10px 8px 10px 16px;border:1.5px solid #d8dee5;border-radius:10px;outline:none}
input:focus{border-color:#0f766e}
button{width:100%;margin-top:18px;padding:12px;border:none;border-radius:10px;
background:#0f766e;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
.msg{font-size:13.5px;font-weight:600;margin-top:14px;min-height:18px;text-align:center}
.err{color:#b3261e}.ok{color:#0f766e}a{color:#0f766e}</style></head><body>
<form class="card" method="POST" action="/__pin/change">
<h1>Change PIN</h1><p>Signed in as ${esc(user)}. New PIN: 4–8 digits.</p>
<label for="current">Current PIN</label>
<input id="current" name="current" type="password" inputmode="numeric"
 autocomplete="current-password" required autofocus>
<label for="new">New PIN</label>
<input id="new" name="new" type="password" inputmode="numeric"
 autocomplete="new-password" required>
<label for="confirm">New PIN again</label>
<input id="confirm" name="confirm" type="password" inputmode="numeric"
 autocomplete="new-password" required>
<button type="submit">Change PIN</button>
<div class="msg ${message && message.ok ? "ok" : "err"}">${message ? esc(message.text) : ""}</div>
<p style="text-align:center;margin-top:10px"><a href="/">Back to zebralab</a></p>
</form>${IDLE_LOGOUT_SCRIPT}</body></html>`, {
    status: status || 200,
    headers: { "content-type": "text/html; charset=utf-8",
               "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" }
  });
}

async function logAccess(env, request, user, role) {
  if (!env.TEMPLATES_KV) return;
  try {
    let log = [];
    const raw = await env.TEMPLATES_KV.get(LOG_KEY);
    if (raw) { try { log = JSON.parse(raw); } catch (e) { log = []; } }
    if (!Array.isArray(log)) log = [];
    log.push({
      time: new Date().toISOString(),
      user, role,
      ua: String(request.headers.get("user-agent") || "").slice(0, 160)
    });
    if (log.length > LOG_CAP) log = log.slice(-LOG_CAP);
    await env.TEMPLATES_KV.put(LOG_KEY, JSON.stringify(log));
  } catch (e) { /* logging must never block login */ }
}
function esc(text) {
  return String(text).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function isPasswordTemplateName(name) {
  return typeof name === "string" &&
    name.trim().toLowerCase().endsWith(".password");
}
async function getTemplateStore(env) {
  if (!env.TEMPLATES_KV) return null;
  try {
    const raw = await env.TEMPLATES_KV.get(TEMPLATES_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return (obj && typeof obj === "object" && !Array.isArray(obj)) ? obj : null;
  } catch (e) { return null; }
}
function countPasswordTemplates(store) {
  if (!store || !Array.isArray(store.user)) return 0;
  return store.user.filter(u => u && isPasswordTemplateName(u.name)).length;
}
/* Remove every *.Password user template plus references to them in
   renamed/order/deleted. Everything else is preserved untouched.
   Returns how many templates were deleted. Contents are never shown. */
async function deletePasswordTemplates(env) {
  const store = await getTemplateStore(env);
  if (!store) return 0;
  const removedIds = new Set();
  let deleted = 0;
  if (Array.isArray(store.user)) {
    store.user = store.user.filter(u => {
      if (u && isPasswordTemplateName(u.name)) {
        deleted++;
        if (u.id) removedIds.add(u.id);
        return false;
      }
      return true;
    });
  }
  if (store.renamed && typeof store.renamed === "object") {
    for (const [id, name] of Object.entries(store.renamed))
      if (removedIds.has(id) || isPasswordTemplateName(name))
        delete store.renamed[id];
  }
  for (const key of ["deleted", "order"])
    if (Array.isArray(store[key]))
      store[key] = store[key].filter(id => !removedIds.has(id));
  if (deleted || removedIds.size)
    await env.TEMPLATES_KV.put(TEMPLATES_KEY, JSON.stringify(store));
  return deleted;
}
async function adminPage(env, notice) {
  const overrides = await getPinOverrides(env);
  const passwordTemplateCount = countPasswordTemplates(await getTemplateStore(env));
  const userNames = Object.keys(parseUserPins(env)).sort();
  let log = [];
  if (env.TEMPLATES_KV) {
    try {
      const raw = await env.TEMPLATES_KV.get(LOG_KEY);
      if (raw) { try { log = JSON.parse(raw); } catch (e) { log = []; } }
    } catch (e) { log = []; /* a KV hiccup must never hide the admin page */ }
  }
  if (!Array.isArray(log)) log = [];
  const counts = {};
  for (const e of log) counts[e.user] = (counts[e.user] || 0) + 1;
  const countRows = Object.entries(counts).sort((a, b) => b[1] - a[1])
    .map(([u, n]) => `<tr><td>${esc(u)}</td><td>${n}</td></tr>`).join("") ||
    `<tr><td colspan="2">No logins logged yet.</td></tr>`;
  const rows = [...log].reverse().slice(0, 200).map(e =>
    `<tr><td>${esc(e.time)}</td><td>${esc(e.user)}</td><td>${esc(e.role || "")}</td><td class="ua">${esc(e.ua || "")}</td></tr>`
  ).join("");
  const userRows = userNames.map(u => `<tr><td>${esc(u)}</td>` +
    `<td>${overrides[u] ? "own PIN (changed)" : "SITE_PINS PIN"}</td>` +
    `<td>${overrides[u]
      ? `<form method="POST" action="/__admin/reset-pin" style="margin:0"
          onsubmit="return confirm('Reset ${esc(u)} back to the SITE_PINS PIN?')">
         <input type="hidden" name="user" value="${esc(u)}">
         <button type="submit">Reset PIN</button></form>`
      : ""}</td></tr>`).join("") ||
    `<tr><td colspan="3">No users in SITE_PINS.</td></tr>`;
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Zebralab access log</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#17202a;background:#f6f8f8}
table{border-collapse:collapse;background:#fff;margin:0 0 28px;min-width:min(680px,100%)}
th,td{border:1px solid #d8dee5;padding:7px 10px;text-align:left;font-size:14px}
th{background:#132a2e;color:#fff}.ua{font-size:12px;color:#64707d;word-break:break-all}
button{padding:10px 16px;border:none;border-radius:9px;background:#b3261e;color:#fff;
font-weight:700;cursor:pointer}</style></head><body>
<h1>Zebralab access log</h1>
<h2>Password templates</h2>
<p>${passwordTemplateCount} admin-only *.Password template(s) in synced templates. Contents are never shown here.</p>
${notice ? `<p><strong>${esc(notice)}</strong></p>` : ""}
<form method="POST" action="/__admin/delete-password-templates"
 onsubmit="return confirm('Delete ALL *.Password templates permanently? This cannot be undone.')">
<button type="submit">Delete all *.Password templates</button></form>
<p>${log.length} logged login(s), newest first, capped at ${LOG_CAP}. Times UTC. You are logged out automatically after 2 minutes without activity.</p>
<h2>Users</h2>
<table><tr><th>User</th><th>PIN</th><th></th></tr>${userRows}</table>
<h2>Logins per user</h2>
<table><tr><th>User</th><th>Logins</th></tr>${countRows}</table>
<h2>Recent logins</h2>
<table><tr><th>Time</th><th>User</th><th>Role</th><th>Browser / device</th></tr>${rows}</table>
<form method="POST" action="/__admin/clear"
 onsubmit="return confirm('Clear the whole access log?')">
<button type="submit">Clear log</button></form>
<p><a href="/">Back to zebralab</a></p>
${IDLE_LOGOUT_SCRIPT}</body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8",
               "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" }
  });
}

function base32Decode(str){
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits=0,value=0,out=[];
  for(const ch of str.toUpperCase().replace(/[^A-Z2-7]/g,"")){
    value=(value<<5)|alphabet.indexOf(ch); bits+=5;
    if(bits>=8){ out.push((value>>>(bits-8))&255); bits-=8; }
  }
  return new Uint8Array(out);
}
async function totpOk(secret,code){
  return true; /* 2FA disabled by Boris 25. 12. 2026, re-enable on his word */
  if(!secret) return true;
  const counter=Math.floor(Date.now()/30000);
  for(const c of [counter-1,counter,counter+1]){
    const msg=new ArrayBuffer(8); const dv=new DataView(msg);
    dv.setUint32(4,c>>>0);
    const key=await crypto.subtle.importKey("raw",base32Decode(secret),
      {name:"HMAC",hash:"SHA-1"},false,["sign"]);
    const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,msg));
    const off=sig[sig.length-1]&15;
    const num=((sig[off]&127)<<24)|((sig[off+1]&255)<<16)|((sig[off+2]&255)<<8)|(sig[off+3]&255);
    if(String(num%1000000).padStart(6,"0")===String(code||"").trim()) return true;
  }
  return false;
}

function loginPage(error,qrToken) {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Zebra Sticker — PIN</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
       background:#132a2e;font-family:system-ui,sans-serif;color:#17202a}
  .card{background:#fff;border-radius:16px;padding:32px 28px;width:min(320px,88vw);
        text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.35)}
  .logo{width:64px;height:38px;background:#fff;border:2px solid #132a2e;border-radius:6px;
        margin:0 auto 14px;position:relative}
  .logo::before{content:"";position:absolute;left:7px;right:20px;top:9px;height:5px;
        background:#132a2e;border-radius:3px}
  .logo::after{content:"";position:absolute;left:7px;right:30px;top:20px;height:4px;
        background:#7fa8a3;border-radius:3px}
  h1{font-size:18px;margin:0 0 4px}
  p{color:#64707d;font-size:13.5px;margin:0 0 18px}
  input{width:100%;box-sizing:border-box;font-size:26px;letter-spacing:.45em;text-align:center;
        padding:12px 8px 12px 20px;border:1.5px solid #d8dee5;border-radius:10px;outline:none}
  input:focus{border-color:#0f766e}
  button{width:100%;margin-top:14px;padding:12px;border:none;border-radius:10px;
         background:#0f766e;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
  .err{color:#b3261e;font-size:13.5px;font-weight:600;margin-top:12px;min-height:18px}
  .remember{display:flex;align-items:center;justify-content:center;gap:8px;
            margin-top:14px;font-size:14px;color:#17202a;cursor:pointer}
  .remember input{width:18px;height:18px;padding:0;accent-color:#0f766e;cursor:pointer}
</style></head><body>
<form class="card" method="POST" action="/__pin">
  <div class="logo" aria-hidden="true"></div>
  <h1>Zebra Sticker 100×50</h1>
  <p>Enter the PIN to continue</p>
  <input name="pin" type="password" inputmode="numeric" autocomplete="off"
         autofocus required aria-label="PIN">
  <label class="remember"><input type="checkbox" name="remember" value="24h">
    Remember this browser for 24 hours</label>
  
  <button type="submit">Unlock</button>
  <div class="err">${error ? "Wrong PIN, try again." : ""}</div>
</form></body></html>`, {
    status: error ? 401 : 200,
    headers: { "content-type": "text/html; charset=utf-8",
               "cache-control": "no-store",
               "x-robots-tag": "noindex, nofollow" }
  });
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const pin = env.SITE_PIN;
  const url = new URL(request.url);
  if (!pin) { /* not configured yet: site stays open, full (admin) editing */
    const identity = { user: "Local (admin)", role: "admin" };
    if (context.data) context.data.identity = identity;
    if (url.pathname === "/__me" && request.method === "GET")
      return jsonResponse(identity);
    return next();
  }

  const expected = await sha256Hex("zebra-pin:" + pin);

  if (url.pathname === "/__pin" && request.method === "POST") {
    const form = await request.formData();
    const given = String(form.get("pin") || "").trim();
    let identity = null;
    if (given === pin) identity = { user: ADMIN_USER, role: "admin" };
    else {
      const overrides = await getPinOverrides(env);
      for (const name of Object.keys(parseUserPins(env))) {
        if (await userPinOk(env, overrides, name, given)) {
          identity = { user: name, role: "user" }; break;
        }
      }
    }
    if (identity && await totpOk(env.TOTP_SECRET, form.get("totp"))) {
      const remember = form.get("remember") === "24h";
      const maxAge = remember ? `; Max-Age=${60 * 60 * 24}` : "";
      const value = await cookieValue(pin, identity.user, identity.role);
      await logAccess(env, request, identity.user, identity.role);
      return new Response(null, {
        status: 303,
        headers: {
          location: "/",
          "set-cookie": `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge}`
        }
      });
    }
    return loginPage(true);
  }

  if (url.pathname === "/__logout") {
    return new Response(null, {
      status: 303,
      headers: {
        location: "/",
        "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
      }
    });
  }


  const identity = await identify(request, env, pin, expected);

  if (url.pathname === "/__pin/change") {
    if (!identity) return loginPage(false);
    if (identity.role !== "user")
      return new Response("The admin PIN is set in Cloudflare only.",
        { status: 403, headers: { "cache-control": "no-store" } });
    if (request.method === "GET")
      return changePinPage(identity.user,
        url.searchParams.get("done") ? { ok: true, text: "PIN changed." } : null);
    if (request.method !== "POST")
      return new Response("Method not allowed.", { status: 405 });
    const form = await request.formData();
    const current = String(form.get("current") || "").trim();
    const nextPin = String(form.get("new") || "").trim();
    const confirm = String(form.get("confirm") || "").trim();
    const overrides = await getPinOverrides(env);
    if (!(await userPinOk(env, overrides, identity.user, current)))
      return changePinPage(identity.user,
        { text: "Current PIN is wrong." }, 403);
    if (!/^\d{4,8}$/.test(nextPin))
      return changePinPage(identity.user,
        { text: "New PIN must be 4–8 digits." }, 400);
    if (nextPin !== confirm)
      return changePinPage(identity.user,
        { text: "New PINs do not match." }, 400);
    if (nextPin === current)
      return changePinPage(identity.user,
        { text: "New PIN is the same as the current one." }, 400);
    let taken = nextPin === pin;
    if (!taken) {
      for (const name of Object.keys(parseUserPins(env))) {
        if (name !== identity.user &&
            await userPinOk(env, overrides, name, nextPin)) { taken = true; break; }
      }
    }
    if (taken)
      return changePinPage(identity.user,
        { text: "That PIN is already in use, choose another." }, 400);
    if (!env.TEMPLATES_KV)
      return changePinPage(identity.user,
        { text: "PIN storage is not available." }, 503);
    const salt = [...crypto.getRandomValues(new Uint8Array(16))]
      .map(b => b.toString(16).padStart(2, "0")).join("");
    overrides[identity.user] = {
      salt, hash: await sha256Hex(salt + ":" + nextPin),
      changed: new Date().toISOString()
    };
    await env.TEMPLATES_KV.put(OVERRIDE_KEY, JSON.stringify(overrides));
    return new Response(null, {
      status: 303, headers: { location: "/__pin/change?done=1" }
    });
  }
  if (url.pathname === "/__me") {
    if (request.method !== "GET")
      return jsonResponse({ error: "method not allowed" }, 405);
    if (!identity) return jsonResponse({ error: "not logged in" }, 401);
    return jsonResponse({ user: identity.user, role: identity.role });
  }
  if (url.pathname === "/api/layout" &&
      (request.method === "PUT" || request.method === "POST")) {
    if (!identity) return jsonResponse({ error: "not logged in" }, 401);
    if (identity.role !== "admin")
      return jsonResponse({ error: "admin only: layout is read-only for users" }, 403);
  }
  if (url.pathname === "/__admin" || url.pathname === "/__admin/clear" ||
      url.pathname === "/__admin/reset-pin" ||
      url.pathname === "/__admin/delete-password-templates") {
    if (!identity) return loginPage(false);
    if (identity.role !== "admin")
      return new Response("Admin only.", { status: 403,
        headers: { "cache-control": "no-store" } });
    if (url.pathname === "/__admin/clear" && request.method === "POST") {
      if (env.TEMPLATES_KV) await env.TEMPLATES_KV.delete(LOG_KEY);
      return new Response(null, { status: 303, headers: { location: "/__admin" } });
    }
    if (url.pathname === "/__admin/reset-pin" && request.method === "POST") {
      const form = await request.formData();
      const target = String(form.get("user") || "");
      if (env.TEMPLATES_KV && target) {
        const overrides = await getPinOverrides(env);
        if (overrides[target]) {
          delete overrides[target];
          await env.TEMPLATES_KV.put(OVERRIDE_KEY, JSON.stringify(overrides));
        }
      }
      return new Response(null, { status: 303, headers: { location: "/__admin" } });
    }
    if (url.pathname === "/__admin/delete-password-templates" &&
        request.method === "POST") {
      const deleted = await deletePasswordTemplates(env);
      return new Response(null, { status: 303,
        headers: { location: "/__admin?deleted=" + deleted } });
    }
    if (url.pathname === "/__admin") {
      const d = url.searchParams.get("deleted");
      const notice = d !== null && /^\d+$/.test(d)
        ? `Deleted ${d} *.Password template(s).` : null;
      return adminPage(env, notice);
    }
    return new Response("Method not allowed.", { status: 405 });
  }
  if (identity) {
    if (context.data) context.data.identity = identity;
    return next();
  }
  return loginPage(false);
}
