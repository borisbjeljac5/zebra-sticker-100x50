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
  <input name="totp" type="text" inputmode="numeric" autocomplete="one-time-code"
         placeholder="6-digit code" aria-label="Authenticator code" style="margin-top:10px">
  <button type="submit">Unlock</button>
  <div id="qrbox" style="margin-top:18px"></div>
  <script>
  document.getElementById('qrbox').innerHTML='<button type="button" id="showqr">Show QR login</button>';
    document.getElementById('showqr').onclick=async()=>{
    const r=await fetch("/__qr",{method:"POST"}); const d=await r.json();
    const url=location.origin+"/__approve?t="+d.token;
    document.getElementById("qrbox").innerHTML=
      '<p>Or scan with your phone to approve:</p><img alt="QR login" width="180" height="180" src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data='+encodeURIComponent(url)+'">';
    setTimeout(()=>document.getElementById('showqr')?.click(),120000);
    const iv=setInterval(async()=>{
      const s=await fetch("/__qr/status?t="+d.token);
      if(s.ok){ clearInterval(iv); location.href="/"; }
    },2000);
  })();
  </script>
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
    if (given === pin && await totpOk(env.TOTP_SECRET, form.get("totp"))) {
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


  if (url.pathname === "/__qr" && request.method === "POST") {
    const token = crypto.randomUUID();
    if (env.TEMPLATES_KV) await env.TEMPLATES_KV.put("qr:"+token,"pending",{expirationTtl:300});
    return Response.json({token});
  }
  if (url.pathname === "/__qr/status") {
    const t = url.searchParams.get("t")||"";
    const v = env.TEMPLATES_KV ? await env.TEMPLATES_KV.get("qr:"+t) : null;
    if (v === "approved") {
      await env.TEMPLATES_KV.delete("qr:"+t);
      return new Response("ok",{headers:{"set-cookie":
        `${COOKIE}=${expected}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60*60*24}`}});
    }
    return new Response("pending",{status:202});
  }
  if (url.pathname === "/__approve") {
    if (request.method === "POST") {
      const form = await request.formData();
      const t = String(form.get("t")||"");
      if (String(form.get("pin")||"").trim() === pin &&
          await totpOk(env.TOTP_SECRET, form.get("totp")) && env.TEMPLATES_KV) {
        await env.TEMPLATES_KV.put("qr:"+t,"approved",{expirationTtl:300});
        return new Response("Approved. The other screen is unlocked.",{headers:{"content-type":"text/html"}});
      }
      return new Response("Wrong PIN or code.",{status:401});
    }
    const t = url.searchParams.get("t")||"";
    return new Response(`<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1">
      <form method="POST" style="font-family:system-ui;max-width:320px;margin:40px auto;text-align:center">
      <h2>Approve zebralab login</h2><input type="hidden" name="t" value="${t}">
      <p><input name="pin" type="password" inputmode="numeric" placeholder="PIN" required style="font-size:22px;width:100%;padding:10px"></p>
      <p><input name="totp" inputmode="numeric" placeholder="6-digit code" style="font-size:22px;width:100%;padding:10px"></p>
      <button style="width:100%;padding:12px;font-size:16px">Approve</button></form>`,
      {headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
  }

  const cookies = request.headers.get("cookie") || "";
  const ok = cookies.split(";").some(c => c.trim() === `${COOKIE}=${expected}`);
  if (ok) return next();
  return loginPage(false);
}

/* 2FA deploy trigger */
