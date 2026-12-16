// A landing page embedded on any site (docs/landing-sites-plan.md section 2). /pages/embed.js turns each
// <div data-claritia-page="<slug>"></div> into an iframe of /l/<slug>?embed=1; that page posts its height to the
// page around it, and the iframe grows (or shrinks) to fit, so it never scrolls inside. The two scripts are plain
// strings, run as they are in browsers and in the tests.

/** The message the embedded page posts: { type, slug, height }. */
export const HEIGHT_MESSAGE = "claritia:page-height";
/** An iframe never grows past this, whatever a page says. */
export const MAX_HEIGHT_PX = 20000;
/** Before the first message: about one screen. */
export const START_HEIGHT_PX = 600;

/**
 * The script for /l/<slug>?embed=1: posts the height of <main> (not the window's, which would only ever grow with the
 * iframe) when it loads and whenever it changes. `slug` is a checked page address.
 */
export function heightScript(slug: string): string {
  return `(function(){var s=${JSON.stringify(slug)},last=-1;function send(){var m=document.querySelector("main");if(!m)return;var h=Math.ceil(m.getBoundingClientRect().height);if(h===last)return;last=h;try{window.parent.postMessage({type:${JSON.stringify(HEIGHT_MESSAGE)},slug:s,height:h},"*")}catch(e){}}if(typeof ResizeObserver==="function"){var o=new ResizeObserver(send);var m=document.querySelector("main");if(m)o.observe(m)}window.addEventListener("load",send);send()})();`;
}

// A page address, as the browser script checks it: "spring-sale" matches; "-sale" and "ab" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D%7B1%2C58%7D%5Ba-z0-9%5D%24&testString=spring-sale
const PAGE = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const PAGE_SOURCE = String(PAGE);

/**
 * /pages/embed.js. Each div gets one iframe of the page on `base`; a height message counts only when it comes from
 * that iframe's window and the app's origin, and names the iframe's page.
 */
export function embedScript(base: string): string {
  const origin = new URL(base).origin;
  return `(function(){var B=${JSON.stringify(base)},O=${JSON.stringify(origin)},T=${JSON.stringify(HEIGHT_MESSAGE)},MAX=${MAX_HEIGHT_PX},START=${START_HEIGHT_PX},R=${PAGE_SOURCE},frames=[];function one(d){if(d.getAttribute("data-claritia-mounted"))return;var s=String(d.getAttribute("data-claritia-page")||"").toLowerCase();if(!R.test(s))return;d.setAttribute("data-claritia-mounted","1");var f=document.createElement("iframe");f.src=B+"/l/"+s+"?embed=1";f.title=d.getAttribute("data-title")||"Page";f.setAttribute("loading","lazy");f.style.width="100%";f.style.border="0";f.style.display="block";f.style.height=START+"px";d.appendChild(f);frames.push({slug:s,frame:f})}function mount(){Array.prototype.forEach.call(document.querySelectorAll("[data-claritia-page]"),one)}window.addEventListener("message",function(e){if(e.origin!==O)return;var m=e.data;if(!m||m.type!==T||typeof m.height!=="number"||!(m.height>0))return;frames.forEach(function(x){if(x.frame.contentWindow===e.source&&x.slug===m.slug)x.frame.style.height=Math.min(Math.ceil(m.height),MAX)+"px"})});if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount()})();`;
}
