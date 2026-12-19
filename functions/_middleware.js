/* PIN gate for the hosted site (Cloudflare Pages Function).
   The PIN itself lives only in the SITE_PIN environment variable set in
   the Cloudflare dashboard, never in this repository. If SITE_PIN is not
   set, the site stays open, so deploying this file cannot lock anyone out
   before the PIN is configured. */

const COOKIE = "zebra_pin_ok";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function loginPage(error) {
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

export async function onRequest(context) {
  const { request, env, next } = context;
  const pin = env.SITE_PIN;
  if (!pin) return next(); /* not configured yet: site stays open */

  const url = new URL(request.url);
  const expected = await sha256Hex("zebra-pin:" + pin);

  if (url.pathname === "/__pin" && request.method === "POST") {
    const form = await request.formData();
    const given = String(form.get("pin") || "").trim();
    if (given === pin) {
      const remember = form.get("remember") === "24h";
      const maxAge = remember ? `; Max-Age=${60 * 60 * 24}` : "";
      return new Response(null, {
        status: 303,
        headers: {
          location: "/",
          "set-cookie": `${COOKIE}=${expected}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge}`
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

  const cookies = request.headers.get("cookie") || "";
  const ok = cookies.split(";").some(c => c.trim() === `${COOKIE}=${expected}`);
  if (ok) return next();
  return loginPage(false);
}
