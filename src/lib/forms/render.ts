// The embed made before the form builder: one script tag that finds its form's spot. Sites that pasted it keep
// working. It now places <claritia-form> right in the page and loads the form script once (`script`, the versioned
// address), so the form loads as fast as a pasted element; the element keeps the visitor's UTMs, hands the email to
// Claritia's site script and opens a redirect itself (src/lib/forms/element.ts). A site that needs the form walled
// off adds data-claritia-iframe to the tag: then the form's own page (/f/<id>) is framed, as before, lazy only when
// it starts below the fold. Either way `claritia:submit` bubbles from the form's spot after a fill.
//
// With data-site="<site key>" (or ?site=<key> on its address) it's also the Visitors tag (227, docs/visitors-plan.md):
// each page view, including a single-page app's moves, goes to /api/visits/<key>, with the time the page was in front
// when it's hidden or left, and a fill on the page (a form in the page or in a frame) names that day's visit. It sends
// nothing under Global Privacy Control or Do Not Track, or after Claritia.consent(false), and sets no cookies.

/** The embed: one script tag finds its form's spot, keeps the visitor's first and latest UTMs, and places the form. */
export function embedScript(appBase: string, script = "/forms/v1.js"): string {
  return `(function(){
var B=${JSON.stringify(appBase)};var S=B+${JSON.stringify(script)};var K=["utm_source","utm_medium","utm_campaign","utm_term","utm_content","gclid","fbclid","li_fat_id","msclkid"];
function st(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||"null");localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}}
var q=new URLSearchParams(location.search);var now={};K.forEach(function(k){var v=q.get(k);if(v)now[k]=v.slice(0,300)});
if(Object.keys(now).length){st("_clr_utm",now);if(!st("_clr_utm1"))st("_clr_utm1",now)}
function ctx(){return{utm:st("_clr_utm")||{},first:st("_clr_utm1")||{},page:location.href.split("#")[0].split("?")[0],referrer:document.referrer||null}}
function b64(o){return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
var fill=function(){};var cs=document.currentScript;
function vk(){var el=cs&&cs.getAttribute("data-site")?cs:document.querySelector('script[data-site][src*="/f/embed.js"]');var k=el&&el.getAttribute("data-site");if(!k&&cs&&cs.src)try{k=new URL(cs.src).searchParams.get("site")}catch(e){}return k&&/^[0-9a-f]{32}$/.test(k)?k:null}
var V=vk();var api=window.Claritia=window.Claritia||{};
api.consent=function(yes){try{if(yes)localStorage.removeItem("_clr_off");else localStorage.setItem("_clr_off","1")}catch(e){}api.off=!yes};
try{api.off=api.off||localStorage.getItem("_clr_off")==="1"}catch(e){}
if(V&&!window.__clrv&&!navigator.globalPrivacyControl&&navigator.doNotTrack!=="1"&&window.doNotTrack!=="1"){window.__clrv=1;var U=B+"/api/visits/"+V;
var send=function(o){if(api.off)return;var d=JSON.stringify(o);try{if(navigator.sendBeacon&&navigator.sendBeacon(U,new Blob([d],{type:"text/plain"})))return}catch(e){}try{fetch(U,{method:"POST",body:d,keepalive:true,credentials:"omit",headers:{"Content-Type":"text/plain"}})}catch(e){}};
var last="",on=document.visibilityState!=="hidden",since=Date.now(),acc=0;
var tick=function(){var t=Date.now();if(on)acc+=t-since;since=t};
var flush=function(){tick();if(acc>=1000)send({k:"time",ms:acc});acc=0};
var view=function(){var p=location.pathname;if(p===last)return;if(last)flush();last=p;var u=new URLSearchParams(location.search);
send({k:"view",p:p,r:document.referrer||null,us:u.get("utm_source"),um:u.get("utm_medium"),pd:u.get("gclid")||u.get("fbclid")||u.get("msclkid")||u.get("li_fat_id")?1:0})};
fill=function(s){if(/^[0-9a-f-]{36}$/.test(s||""))send({k:"fill",s:s})};
document.addEventListener("claritia:submitted",function(e){fill(e.detail&&e.detail.submissionId)});
document.addEventListener("visibilitychange",function(){tick();on=document.visibilityState!=="hidden";if(!on)flush()});
window.addEventListener("pagehide",flush);
["pushState","replaceState"].forEach(function(m){var o=history[m];history[m]=function(){var r=o.apply(this,arguments);setTimeout(view,0);return r}});
window.addEventListener("popstate",function(){setTimeout(view,0)});view()}
function load(){if(window.customElements&&customElements.get("claritia-form"))return;if(document.querySelector('script[data-claritia-forms]'))return;
var s=document.createElement("script");s.src=S;s.async=true;s.setAttribute("data-claritia-forms","1");(document.head||document.documentElement).appendChild(s)}
function below(el){try{return el.getBoundingClientRect().top>(window.innerHeight||document.documentElement.clientHeight)}catch(e){return false}}
function frame(el,id){var fr=document.createElement("iframe");fr.src=B+"/f/"+id+"?c="+b64(ctx());fr.title="Form";if(below(el))fr.loading="lazy";fr.style.cssText="width:100%;border:0;display:block;min-height:120px";fr.setAttribute("data-claritia-frame",id);el.appendChild(fr)}
function inline(el,id){var f=document.createElement("claritia-form");f.setAttribute("form-id",id);
f.addEventListener("claritia:submitted",function(){try{f.dispatchEvent(new CustomEvent("claritia:submit",{bubbles:true,detail:{form:id}}))}catch(x){}});el.appendChild(f);load()}
function mount(el,iso){if(el.__clr)return;el.__clr=1;var id=el.getAttribute("data-claritia-form");if(!/^[0-9a-f-]{36}$/.test(id||""))return;if(iso)frame(el,id);else inline(el,id)}
function scan(){document.querySelectorAll("[data-claritia-form]").forEach(function(el){var iso=el.hasAttribute("data-claritia-iframe");if(el.tagName==="SCRIPT"){var d=document.createElement("div");d.setAttribute("data-claritia-form",el.getAttribute("data-claritia-form"));el.parentNode.insertBefore(d,el);el.removeAttribute("data-claritia-form");mount(d,iso)}else mount(el,iso)})}
window.addEventListener("message",function(e){if(e.origin!==B||!e.data||typeof e.data!=="object")return;var d=e.data;
document.querySelectorAll('iframe[data-claritia-frame="'+d.id+'"]').forEach(function(fr){if(fr.contentWindow!==e.source)return;
if(d.type==="claritia-form"&&d.height)fr.style.height=Math.min(d.height+8,5000)+"px";
if(d.type==="claritia-form-done"){if(typeof d.sid==="string")fill(d.sid);if(d.email&&typeof window.claritia==="function")try{window.claritia("form",d.email)}catch(x){}
try{fr.dispatchEvent(new CustomEvent("claritia:submit",{bubbles:true,detail:{form:d.id}}))}catch(x){}
if(d.redirect&&/^https:\\/\\//.test(d.redirect))location.href=d.redirect}})});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan);else scan();
})();`;
}
