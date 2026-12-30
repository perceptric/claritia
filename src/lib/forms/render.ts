// The public form as one small HTML page: no framework, fonts or images from anywhere else. The same page is the
// hosted form, the embed (in a frame) and the editor's preview. docs/form-fields.md.

import { NEED_MAX, TILES_SHOWN, type FormDef, type Question } from "./forms.ts";
import { LOGOS } from "./logos.ts";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;padding:4px;background:#fff;color:#0c0c0b;font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
form,.done{max-width:560px;margin:0 auto;display:flex;flex-direction:column;gap:20px}
.q,fieldset{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;border:0;min-width:0}
legend{padding:0;margin-bottom:8px}
label.t,legend{font-weight:500;font-size:14px}
.o{color:#6f6f6b;font-weight:400}
input[type=text],input[type=email],input[type=tel],input[type=date],input[type=datetime-local],input[type=search],textarea{width:100%;min-height:42px;padding:9px 11px;border:1px solid #8f8f8a;border-radius:6px;background:#fff;color:inherit;font:inherit}
textarea{min-height:120px;resize:vertical}
input:focus-visible,textarea:focus-visible,button:focus-visible{outline:2px solid #266df0;outline-offset:1px}
[aria-invalid=true]{border-color:#c4161c!important}
.c{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
.c input,.tile input{accent-color:#0c0c0b;width:17px;height:17px;margin:3px 0 0;flex:none}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.tile{display:flex;align-items:center;gap:9px;min-height:44px;padding:8px 10px;border:1px solid #dadad6;cursor:pointer}
.tile:hover{border-color:#0c0c0b}
.tile:has(:checked){border-color:#0c0c0b;box-shadow:inset 0 0 0 1px #0c0c0b}
.tile:has(:focus-visible){outline:2px solid #266df0;outline-offset:1px}
.tile input{margin:0}
.tile span{overflow-wrap:anywhere;min-width:0}
.logo{width:18px;height:18px;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:600}
button{min-height:44px;padding:0 20px;border:0;border-radius:6px;background:#0c0c0b;color:#fff;font:inherit;font-weight:500;cursor:pointer;align-self:flex-start}
button:disabled{opacity:.55;cursor:default}
.e{margin:0;color:#c4161c;font-size:14px}
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.done p{white-space:pre-line}
`;

// Sends the form. A submission keeps its id through every try, so a dropped connection never counts twice; changing
// an answer after a failed try starts a new one.
const JS = `
(function(){
var f=document.forms[0],done=document.querySelector(".done"),err=f.querySelector(".e"),btn=f.querySelector("button"),preview=f.dataset.preview==="1",id=make();
function make(){var b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=Array.from(b,function(x){return(x+256).toString(16).slice(1)}).join("");return[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")}
function size(){if(parent!==window)parent.postMessage({claritiaForm:f.dataset.id,height:document.body.scrollHeight},"*")}
if(window.ResizeObserver)new ResizeObserver(size).observe(document.body);size();
function clear(){err.hidden=true;f.querySelectorAll("[aria-invalid]").forEach(function(i){i.removeAttribute("aria-invalid")})}
f.addEventListener("input",function(){id=make();clear()});
f.querySelectorAll("[data-tiles]").forEach(function(s){
var all=Array.from(s.querySelectorAll("[data-tool]")),q=s.querySelector("[type=search]"),none=s.querySelector("[data-none]"),other=s.querySelector("[data-other]"),box=s.querySelector("[data-otherbox]");
function show(){var t=q?q.value.trim().toLowerCase():"";all.forEach(function(l,i){l.hidden=!(l.querySelector("input").checked||(t?l.textContent.toLowerCase().includes(t):i<${TILES_SHOWN}))})}
if(q){q.addEventListener("input",show);q.addEventListener("keydown",function(e){if(e.key==="Enter")e.preventDefault()});show()}
s.addEventListener("change",function(e){
if(e.target===none&&none.checked)s.querySelectorAll("input[type=checkbox]").forEach(function(c){if(c!==none)c.checked=false});
else if(e.target.type==="checkbox"&&e.target!==none&&e.target.checked)none.checked=false;
show();box.hidden=!other.checked;if(e.target===other&&other.checked)box.focus();
})});
function values(){var o={};Array.from(f.elements).forEach(function(i){
if(!i.name||i.name.indexOf("v.")!==0)return;var k=i.name.slice(2);
if(i.type==="checkbox"){if(i.dataset.none!==undefined){if(i.checked)o[k]="1"}else if(i.checked)(o[k]=o[k]||[]).push(i.value)}
else if(i.type==="radio"){if(i.checked)o[k]=i.value}
else if(i.dataset.otherbox!==undefined){if(!i.hidden&&i.value.trim())o[k]=i.value}
else if(i.type==="datetime-local"){if(i.value)o[k]=new Date(i.value).toISOString()}
else if(i.value.trim())o[k]=i.value});return o}
function fail(m,k){clear();err.textContent=m;err.hidden=false;
var i=k&&f.elements["v."+k];if(i&&!i.tagName)i=i[0];if(i){i.setAttribute("aria-invalid","true");i.focus()}btn.disabled=false}
async function send(b){for(var n=0;;n++){try{var r=await fetch(location.pathname,{method:"POST",headers:{"content-type":"application/json"},body:b});if(r.status<500)return r}catch(x){}
if(n>=3)return null;await new Promise(function(w){setTimeout(w,800*Math.pow(2,n))})}}
f.addEventListener("submit",async function(e){e.preventDefault();if(btn.disabled||preview)return;btn.disabled=true;err.hidden=true;
var c=f.elements.consent,r=await send(JSON.stringify({id:id,values:values(),consent:!!(c&&c.checked),fax:f.elements.fax.value,page:f.dataset.page||location.href}));
if(!r)return fail("We couldn't send this. Check your connection and try again.");
if(r.ok){f.hidden=true;done.hidden=false;done.focus();size();return}
var d=await r.json().catch(function(){return{}});fail(d.error||"Something went wrong. Please try again.",d.key)});
})();
`;

const AUTOCOMPLETE: Record<string, string> = {
  email: "email", first_name: "given-name", last_name: "family-name", company: "organization", title: "organization-title", phone: "tel", website: "url", country: "country-name", region: "address-level1",
};

const logo = (name: string) => {
  const d = LOGOS[name.trim().toLowerCase()];
  return `<span class="logo" aria-hidden="true">${d ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="${d}"/></svg>` : esc(name.trim().slice(0, 1).toUpperCase())}</span>`;
};

function question(q: Question, n: number): string {
  const id = `q${n}`;
  const name = esc(`v.${q.key}`);
  const title = `${esc(q.label)}${q.required ? "" : ' <span class="o">(optional)</span>'}`;
  const req = q.required ? ' aria-required="true"' : "";

  if (q.kind === "multi_select" && q.tiles) {
    const tools = q.options.map((o) => `<label class="tile" data-tool><input type="checkbox" name="${name}" value="${esc(o.value)}">${logo(o.label)}<span>${esc(o.label)}</span></label>`).join("");
    const search = q.options.length > TILES_SHOWN ? '<input type="search" aria-label="Search tools" placeholder="Search tools" autocomplete="off">' : "";
    return `<fieldset data-tiles><legend>${title}</legend>${search}<div class="tiles">${tools}<label class="tile"><input type="checkbox" data-other><span>Other</span></label><label class="tile"><input type="checkbox" name="${name}:none" data-none><span>None of these</span></label></div><input type="text" name="${name}:other" data-otherbox aria-label="Other tools" maxlength="200" hidden></fieldset>`;
  }
  if (q.kind === "multi_select" || q.kind === "select" || q.kind === "checkbox") {
    const options = q.kind === "checkbox" ? [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] : q.options;
    const type = q.kind === "multi_select" ? "checkbox" : "radio";
    return `<fieldset${type === "radio" ? ` role="radiogroup"${req}` : ""}><legend>${title}</legend>${options.map((o) => `<label class="c"><input type="${type}" name="${name}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join("")}</fieldset>`;
  }
  const attrs = `id="${id}" name="${name}"${req}`;
  if (q.kind === "long_text") return `<div class="q"><label class="t" for="${id}">${title}</label><textarea ${attrs} maxlength="${NEED_MAX}"></textarea></div>`;
  const type = q.kind === "email" ? "email" : q.kind === "phone" ? "tel" : q.kind === "date" ? "date" : q.kind === "datetime" ? "datetime-local" : "text";
  const mode = q.kind === "number" || q.kind === "currency" || q.kind === "percent" ? ' inputmode="decimal"' : "";
  const ac = AUTOCOMPLETE[q.key] ? ` autocomplete="${AUTOCOMPLETE[q.key]}"` : "";
  return `<div class="q"><label class="t" for="${id}">${title}</label><input type="${type}" ${attrs}${mode}${ac} maxlength="500"></div>`;
}

/** The whole page. `nonce` lets its own script and style through the page's security policy. */
export function renderForm(form: Pick<FormDef, "id" | "name" | "button" | "thanks" | "consent">, questions: Question[], opts: { nonce?: string; page?: string | null; preview?: boolean } = {}): string {
  const nonce = opts.nonce ? ` nonce="${esc(opts.nonce)}"` : "";
  const consent = form.consent ? `<label class="c"><input type="checkbox" name="consent"><span>${esc(form.consent)}</span></label>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(form.name)}</title><style${nonce}>${CSS}</style></head><body><form novalidate data-id="${esc(form.id)}"${opts.page ? ` data-page="${esc(opts.page)}"` : ""}${opts.preview ? ' data-preview="1"' : ""}>${questions.map(question).join("")}${consent}<div class="hp" aria-hidden="true"><label>Fax <input type="text" name="fax" tabindex="-1" autocomplete="off"></label></div><p class="e" role="alert" hidden></p><button type="submit">${esc(form.button)}</button></form><div class="done" role="status" tabindex="-1" hidden><p>${esc(form.thanks)}</p></div><script${nonce}>${JS}</script></body></html>`;
}

/** One line for any website: it puts the form where the script tag is and keeps its height right. */
export const EMBED_JS = `(function(){var s=document.currentScript,id=s&&s.dataset.form;if(!id||!/^[0-9a-f-]{36}$/.test(id))return;
var o=new URL(s.src).origin,f=document.createElement("iframe");
f.src=o+"/f/"+id+"?page="+encodeURIComponent(location.href.slice(0,3000));f.title=s.dataset.title||"Form";f.style.cssText="display:block;width:100%;border:0;height:480px";
s.parentNode.insertBefore(f,s.nextSibling);
addEventListener("message",function(e){if(e.source===f.contentWindow&&e.origin===o&&e.data&&e.data.claritiaForm===id&&e.data.height>0)f.style.height=Math.min(Math.ceil(e.data.height),10000)+"px"})})();`;
