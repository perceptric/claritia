// The preference page (docs/newsletter-v2-plan.md W2.3, 184): every newsletter listed on it with a switch, and
// "Unsubscribe from everything". The switches are plain checkboxes drawn as switches: the page runs no scripts.

import { esc, shell } from "./archive.ts";

export type Preferences = {
  workspace: string;
  headline: string | null;
  intro: string | null;
  logo_url: string | null;
  email: string;
  all_off: boolean;
  newsletters: { id: string; name: string; description: string; on: boolean }[];
};

const STYLE = `<style>
.prefs{list-style:none;margin:0 0 24px;padding:0}
.prefs li{border-top:1px solid var(--line)}
.prefs li:last-child{border-bottom:1px solid var(--line)}
.prefs label{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:14px 0;cursor:pointer}
.prefs .n{display:flex;flex-direction:column;gap:2px;min-width:0}
.prefs .nm{font-weight:500;overflow-wrap:anywhere}
.prefs .ds{color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.sw{appearance:none;-webkit-appearance:none;flex:none;margin:2px 0 0;width:36px;height:20px;border-radius:999px;background:var(--chip);box-shadow:inset 0 0 0 1px var(--ring);position:relative;cursor:pointer;transition:background 140ms cubic-bezier(.2,.8,.2,1)}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--card);box-shadow:0 1px 2px rgb(0 0 0/.2);transition:transform 140ms cubic-bezier(.2,.8,.2,1)}
.sw:checked{background:#1f8a5b;box-shadow:none}
.sw:checked::after{transform:translateX(16px)}
.sw:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.top{display:flex;align-items:center;gap:10px;margin:0 0 20px;font-weight:500}
.top .logo,.top .letter{border-radius:8px}
.to{font-size:14px;color:var(--muted);margin:0 0 20px}
.off{margin:0 0 20px;padding:12px 14px;border-radius:10px;background:var(--chip);font-size:14px}
@media (prefers-reduced-motion:reduce){.sw,.sw::after{transition:none}}
</style>`;

const LOGO = 28;

function top(p: Preferences): string {
  const mark = p.logo_url
    ? `<img class="logo" src="${esc(p.logo_url)}" alt="" width="${LOGO}" height="${LOGO}" style="width:${LOGO}px;height:${LOGO}px">`
    : `<span class="logo letter" aria-hidden="true" style="width:${LOGO}px;height:${LOGO}px;font-size:12px">${esc(p.workspace.slice(0, 1).toUpperCase())}</span>`;
  return `<p class="top">${mark}<span>${esc(p.workspace)}</span></p>`;
}

const head = (title: string) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>${STYLE}`;

/** The page: the switches and Save in one form, "Unsubscribe from everything" as the form's second button. */
export function preferencesPage(p: Preferences, action: string): string {
  const title = p.headline || "Choose what you get";
  const items = p.newsletters
    .map(
      (n) =>
        `<li><label><span class="n"><span class="nm">${esc(n.name)}</span>${n.description ? `<span class="ds">${esc(n.description)}</span>` : ""}</span><input class="sw" type="checkbox" name="on" value="${esc(n.id)}"${n.on && !p.all_off ? " checked" : ""} aria-label="${esc(n.name)}"></label></li>`,
    )
    .join("");
  const off = p.all_off ? `<p class="off">You unsubscribed from everything. Turn on what you'd like to get again.</p>` : "";
  const list = p.newsletters.length ? `<ul class="prefs">${items}</ul>` : `<p class="to">There's nothing to choose from yet.</p>`;
  const buttons = `<div class="row">${p.newsletters.length ? `<button type="submit">Save</button>` : ""}${p.all_off ? "" : `<button class="ghost" type="submit" name="all" value="1">Unsubscribe from everything</button>`}</div>`;
  return shell(
    head(title),
    `<section class="note">${top(p)}<h1>${esc(title)}</h1>${p.intro ? `<p class="lead">${esc(p.intro)}</p>` : ""}<p class="to">Emails to ${esc(p.email)}</p>${off}<form method="post" action="${esc(action)}">${list}${buttons}</form></section>`,
    true,
  );
}

/** After saving. */
export function preferencesSaved(p: Preferences, all: boolean, back: string): string {
  const words = all ? "You won't get any more emails from us." : "Your choices are saved.";
  return shell(head("Saved"), `<section class="note">${top(p)}<h1>${all ? "You're unsubscribed" : "Saved"}</h1><p class="lead">${esc(words)}</p><a class="btn" href="${esc(back)}">Change again</a></section>`, true);
}
