// The newsletter signup forms script (docs/v4-kd.md), served at /api/newsletter-forms/script. A small script of its
// own, apart from the <claritia-form> bundle (src/lib/forms/element.ts, held to 45 KB gzipped): it draws
// <claritia-newsletter form="<id>"> as an inline form, a modal, a slide-in or a sticky bar, in a shadow root so the
// site's styles can't reach it. Every word from the form's settings is set as text, never as HTML.
//   Shows: modal and slide-in after N seconds, past N% of the page, or when the mouse leaves the page; once a visit,
//   and not again for 7 days after a close. The sticky bar shows at once until it's closed.
//   Returning subscribers: known by a mark this script keeps after a join, or by ?cl=<code> on the address (an
//   issue's links carry it): the form shows, hides, or shows its message, as the form says.
//   Spam: a hidden field, a stamp from the server (a fill under 2 seconds is refused there), and Turnstile when the
//   form has it on and the server has its keys.

const SCRIPT = String.raw`(function(){
if (window.__clnl) return; window.__clnl = 1;
var BASE = "__BASE__";
var WEEK = 6048e5;
function ls(k, v){ try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){ return null; } }
function ss(k, v){ try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch(e){ return null; } }
function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
var CSS = ":host{all:initial;font:15px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#0a0a0a;--bg:#fff;--muted:#5f5f5c;--ring:rgb(10 10 10/.14);--btn:#0a0a0a;--btn-ink:#fff}"
 + "@media (prefers-color-scheme:dark){:host{color:#f5f5f3;--bg:#1c1c1a;--muted:#a8a8a3;--ring:rgb(242 241 237/.2);--btn:#f5f5f3;--btn-ink:#121211}}"
 + ".box{background:var(--bg);border-radius:12px;box-shadow:0 0 0 1px var(--ring);padding:20px;max-width:480px;box-sizing:border-box}"
 + "h2{font-size:18px;line-height:1.25;margin:0 0 4px;font-weight:600;overflow-wrap:anywhere}p{margin:0 0 12px;color:var(--muted);overflow-wrap:anywhere}"
 + "form{display:flex;flex-wrap:wrap;gap:8px;margin:0}input[type=email],input[type=text]{flex:1 1 200px;min-width:0;height:40px;padding:0 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px var(--ring);font:inherit;background:var(--bg);color:inherit;outline:none;box-sizing:border-box}"
 + "button{height:40px;padding:0 18px;border:0;border-radius:6px;background:var(--btn);color:var(--btn-ink);font:500 14px/1 inherit;cursor:pointer}button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid #1f8a5b;outline-offset:2px}"
 + "label.c{display:flex;gap:8px;align-items:flex-start;width:100%;font-size:13px;color:var(--muted)}.trap{position:absolute;left:-9999px}.err{color:#c2410c;font-size:13px;width:100%;margin:0}"
 + ".x{position:absolute;top:8px;right:8px;width:28px;height:28px;border-radius:50%;background:transparent;color:var(--muted);padding:0;font-size:18px;line-height:28px}"
 + ".veil{position:fixed;inset:0;background:rgb(0 0 0/.45);display:grid;place-items:center;padding:16px;z-index:2147483000}.veil .box{position:relative;width:100%}"
 + ".slide{position:fixed;bottom:16px;z-index:2147483000;width:min(380px,calc(100vw - 32px))}.slide .box{position:relative}.slide.left{left:16px}.slide.right{right:16px}"
 + ".bar{position:fixed;left:0;right:0;z-index:2147483000;background:var(--bg);box-shadow:0 0 0 1px var(--ring);padding:10px 44px 10px 16px}.bar.top{top:0}.bar.bottom{bottom:0}"
 + ".bar .in{max-width:960px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}.bar h2{font-size:15px;margin:0}.bar p{display:none}.bar form{flex:1 1 320px}"
 + "a{color:inherit}@media (prefers-reduced-motion:no-preference){.slide,.bar,.veil .box{animation:in .2s cubic-bezier(.2,.8,.2,1)}}@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}";
function returning(slug){ var q = new URLSearchParams(location.search); if (q.get("cl")) { ls("clnl:" + slug, "1"); return true; } return ls("clnl:" + slug) === "1"; }
function post(path, body){ return fetch(BASE + "/api/newsletter-forms/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(function(r){ return r.json().catch(function(){ return { error: "Try again in a minute." }; }); }); }
function draw(host, f){
  var s = f.settings, root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host, shape = f.shape;
  var style = el("style"); style.textContent = CSS; root.appendChild(style);
  var box = el("div", "box"), wrap = box, closeKey = "clnl-closed:" + f.id;
  function close(){ ls(closeKey, String(Date.now())); host.remove(); }
  if (shape === "modal") { wrap = el("div", "veil"); wrap.appendChild(box); wrap.addEventListener("click", function(e){ if (e.target === wrap) close(); }); }
  if (shape === "slidein") { wrap = el("div", "slide " + (s.side === "left" ? "left" : "right")); wrap.appendChild(box); }
  if (shape === "sticky") { wrap = el("div", "bar " + (s.position === "top" ? "top" : "bottom")); box = el("div", "in"); wrap.appendChild(box); }
  if (shape !== "inline") { var x = el("button", "x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = close; (shape === "sticky" ? wrap : box).appendChild(x); }
  if (shape === "modal") document.addEventListener("keydown", function(e){ if (e.key === "Escape" && host.isConnected) close(); });
  root.appendChild(wrap);
  if (f.known && s.returning === "message") { box.appendChild(el("p", "", s.returningText)); return; }
  if (s.heading) box.appendChild(el("h2", "", s.heading));
  if (s.line) box.appendChild(el("p", "", s.line));
  var form = el("form"), err = el("p", "err");
  var email = el("input"); email.type = "email"; email.name = "email"; email.required = true; email.placeholder = s.placeholder || "you@example.com"; email.setAttribute("aria-label", "Email address"); email.autocomplete = "email";
  var trap = el("input", "trap"); trap.type = "text"; trap.name = "website"; trap.tabIndex = -1; trap.autocomplete = "off"; trap.setAttribute("aria-hidden", "true");
  form.appendChild(trap);
  var inputs = (s.fields || []).map(function(fd){ var i = el("input"); i.type = "text"; i.name = fd.key; i.placeholder = fd.label; i.required = !!fd.required; i.setAttribute("aria-label", fd.label); form.appendChild(i); return i; });
  form.appendChild(email);
  var consent = null;
  if (s.consent && s.consent.on) { var lab = el("label", "c"); consent = el("input"); consent.type = "checkbox"; consent.required = true; lab.appendChild(consent); lab.appendChild(el("span", "", s.consent.text)); form.appendChild(lab); }
  var ts = null;
  if (f.turnstile) { ts = document.createElement("div"); host.appendChild(ts); form.appendChild(document.createElement("slot")); var sc = document.createElement("script"); sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=__clnlTs"; window.__clnlTs = function(){ window.turnstile.render(ts, { sitekey: f.turnstile }); }; document.head.appendChild(sc); }
  var btn = el("button", "", s.button || "Subscribe"); btn.type = "submit"; form.appendChild(btn); form.appendChild(err);
  form.onsubmit = function(e){
    e.preventDefault(); err.textContent = ""; btn.disabled = true;
    var fields = {}; inputs.forEach(function(i){ fields[i.name] = i.value; });
    var token = ts && window.turnstile ? window.turnstile.getResponse(ts) : "";
    post(f.id + "/join", { email: email.value, first_name: fields.first_name || "", fields: fields, consent: consent ? consent.checked : false, stamp: f.stamp, website: trap.value, turnstile: token, page: location.href }).then(function(r){
      btn.disabled = false;
      if (r.error) { err.textContent = r.error; if (r.suggestion) email.value = r.suggestion; return; }
      ls("clnl:" + f.slug, "1");
      if (r.redirect) { location.href = r.redirect; return; }
      form.remove();
      box.appendChild(el("p", "", r.message || "Thanks for joining."));
      if (r.download) { var a = el("a", "", "Download"); a.href = r.download; a.target = "_blank"; a.rel = "noopener"; var b = el("p"); b.appendChild(a); box.appendChild(b); }
    }, function(){ btn.disabled = false; err.textContent = "Try again in a minute."; });
  };
  box.appendChild(form);
}
function start(host){
  var id = host.getAttribute("form"); if (!id || host.__clnl) return; host.__clnl = 1;
  fetch(BASE + "/api/newsletter-forms/" + encodeURIComponent(id)).then(function(r){ return r.ok ? r.json() : null; }).then(function(f){
    if (!f || !f.settings) return;
    var s = f.settings, shape = f.shape; f.known = returning(f.slug);
    if (f.known && s.returning === "hide") return;
    var closed = Number(ls("clnl-closed:" + f.id) || 0);
    if (shape !== "inline" && Date.now() - closed < WEEK) return;
    var shown = false;
    function show(){
      if (shown) return; shown = true;
      if (shape === "modal" || shape === "slidein") { if (ss("clnl-shown:" + f.id)) return; ss("clnl-shown:" + f.id, "1"); }
      if (shape !== "inline") document.body.appendChild(host);
      draw(host, f); post(f.id + "/seen", {});
    }
    if (shape === "inline" || shape === "sticky") return show();
    var t = s.trigger || {}, any = false;
    if (t.seconds !== null && t.seconds !== undefined) { any = true; setTimeout(show, Math.max(0, t.seconds) * 1000); }
    if (t.scroll) { any = true; addEventListener("scroll", function(){ var h = document.documentElement; if ((h.scrollTop + innerHeight) / Math.max(1, h.scrollHeight) * 100 >= t.scroll) show(); }, { passive: true }); }
    if (t.exit) { any = true; document.addEventListener("mouseout", function(e){ if (!e.relatedTarget && e.clientY <= 0) show(); }); }
    if (!any) show();
  }, function(){});
}
if (window.customElements && !customElements.get("claritia-newsletter")) customElements.define("claritia-newsletter", class extends HTMLElement { connectedCallback(){ start(this); } });
})();`;

// Quotes and backslashes, which could end the script's string: both in 'a"b\\c' match; "https://a.com" has none.
// https://regex101.com/?regex=%5B%22%5C%5C%5D&testString=a%22b%5Cc
const QUOTES = /["\\]/g;

/** The script with the app's address in it. */
export const formScript = (base: string) => SCRIPT.replace("__BASE__", base.replace(QUOTES, ""));
