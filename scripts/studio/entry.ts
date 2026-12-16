// Form Studio with a stand-in server (scripts/studio-check.ts): the real screen (studio.ts), fake brands and chats, a
// fake site read, and canned Tia answers streamed in small pieces (the first builds, the second changes a built form).
import { mountStudio, STUDIO_CSS, STUDIO_HTML, type StudioApi, type StudioChat, type StudioState, type StudioThread } from "../../src/components/app/forms/studio/studio.ts";
import fx from "./fixtures.json";

/** Tia's answer that changes one question's words and adds one question after it. */
const TIA_CHANGE = `<say>Added a question about timing and made the other one read more naturally.</say><patch id="soft"><div class="soft" data-cl-show-if="mood == 'tender'" id="soft"><label class="lbl" for="why">What's weighing on you?</label><textarea class="field area" id="why" name="why"></textarea></div><div class="q2" id="startq"><label class="lbl" for="start">When do you want to start?</label><input class="field" id="start" name="start"></div></patch><did>Added a timing question</did>`;
import { studioTemplates, templatePreview } from "../../src/lib/forms/gallery/studioList.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calls: { mode: string; body: unknown }[] = [];
const w = window as unknown as { calls: typeof calls; saved: Record<string, StudioChat>; threads: Record<string, StudioThread[]>; studioState: StudioState | null };
w.calls = calls;
const people = [{ id: "u-ana", name: "Ana Diaz" }, { id: "u-bo", name: "Bo Chen" }, { id: "u-cy", name: "Cy Park" }];
const team = { key: "t-ent", name: "Enterprise", id: "q-ent", method: "rr", revision: 1, members: [{ user: "u-ana", weight: 1 }, { user: "u-bo", weight: 1 }] };
const teams: (typeof team)[] = [team];
w.saved = {};
w.threads = {};
const kits: Awaited<ReturnType<StudioApi["brands"]>> = [];
let tiaCalls = 0;
const sends: { id: string; kind: string; name: string; domain: string | null }[] = [];
const api: StudioApi = {
  start: {},
  // Brands confirmed in this run, as the workspace keeps them (oldest first), so a form opened again finds them.
  brands: async () => {
    await wait(400);
    return kits.map((k) => ({ ...k }));
  },
  meetings: async () => [
    { id: "11111111-1111-4111-8111-111111111111", name: "Intro call", length: 15, slug: "intro" },
    { id: "22222222-2222-4222-8222-222222222222", name: "Product demo", length: 30, slug: "demo", dynamic: true, who: "Locations is at least 50 → Enterprise, otherwise anyone on the team" },
  ],
  readSite: async (host) => {
    calls.push({ mode: "site", body: host });
    await wait(300);
    if (host === "nope.dev") throw Object.assign(new Error("Couldn't open nope.dev. Check the address and try again."), { browser: true });
    return { url: `https://${host}/`, site: host, name: host === "acme.dev" ? "Acme" : "Finch", logo: fx.logo, logoUrl: `https://${host}/logo.png`, logoSvg: null };
  },
  scan: async () => ({ kitId: "kit-scan" }),
  kit: async () => null,
  confirm: async (b) => {
    calls.push({ mode: "confirm", body: b });
    await wait(200);
    const kitId = (b as { name: string }).name === "Acme" ? "55555555-5555-4555-8555-555555555555" : "44444444-4444-4444-8444-444444444444";
    if (!kits.some((k) => k.id === kitId)) kits.push({ id: kitId, name: (b as { name: string }).name, site: (b as { url: string }).url.replace(/^https?:\/\//, "").replace(/\/.*$/, ""), logo: fx.logo, css: "", profile: null });
    return { kitId };
  },
  look: async (kitId, fresh) => {
    calls.push({ mode: "look", body: { kitId, fresh } });
    await wait(600);
    const profile = { industry: "health", language: "en", country: "US", languages: ["en", "es"] };
    const k = kits.find((x) => x.id === kitId);
    if (k) { k.css = fx.brand; k.profile ||= profile; }
    return { css: fx.brand, say: "Finch uses a soft green and rounded buttons.", profile };
  },
  keepCss: (id) => void calls.push({ mode: "keepCss", body: id }),
  keepProfile: (id, profile) => {
    calls.push({ mode: "keepProfile", body: { id, profile } });
    const k = kits.find((x) => x.id === id);
    if (k) k.profile = profile;
  },
  deleteBrand: async (id) => {
    calls.push({ mode: "delete", body: id });
    kits.splice(kits.findIndex((k) => k.id === id), 1);
  },
  templates: async () => {
    await wait(50);
    return studioTemplates();
  },
  templatePage: (id, css) => templatePreview(id, css),
  useTemplate: async (id, look) => {
    calls.push({ mode: "useTemplate", body: { id, look } });
    await wait(150);
    return { id: "77777777-7777-4777-8777-777777777777" };
  },
  openForm: (id) => void calls.push({ mode: "openForm", body: id }),
  pictures: async () => [{ id: "p1", url: "https://media.test/storage/v1/object/public/assets/0192f3a1-0000-7000-8000-000000000001/0192f3a1-0000-7000-8000-0000000000aa.jpg", name: "Team photo", sizes: [640, 1280, 1920] }],
  uploadPicture: async (f) => {
    calls.push({ mode: "uploadPicture", body: f.name });
    return { url: "https://media.test/storage/v1/object/public/assets/0192f3a1-0000-7000-8000-000000000001/0192f3a1-0000-7000-8000-0000000000bb.png", sizes: [] };
  },
  chats: async () => Object.values(w.saved),
  chat: async (id) => w.saved[id] ?? null,
  fromForm: async () => null,
  saveChat: async (c) => {
    calls.push({ mode: "saveChat", body: JSON.parse(JSON.stringify(c)) });
    w.saved[c.id] = JSON.parse(JSON.stringify(c));
  },
  deleteChat: async (id) => {
    calls.push({ mode: "deleteChat", body: id });
    delete w.saved[id];
  },
  // The meeting's own booking page, once the check turns it on (window.bookPages).
  bookBase: async () => ((window as unknown as { bookPages?: boolean }).bookPages ? `${location.origin}/book-test` : ""),
  page: async (url) => {
    calls.push({ mode: "page", body: url });
    return { url, preview: `<html><body><h1>Welcome aboard</h1><p>${"Thanks for joining. ".repeat(8)}</p></body></html>`, shot: null };
  },
  // Each form's chats with Tia (166), kept here by form; the check can read them (window.threads).
  threads: async (chatId) => (w.threads[chatId] ?? []).map((t) => JSON.parse(JSON.stringify(t))),
  saveThread: async (chatId, t) => {
    calls.push({ mode: "saveThread", body: { chatId, ...JSON.parse(JSON.stringify(t)) } });
    const list = (w.threads[chatId] ||= []);
    const had = list.find((x) => x.id === t.id);
    if (had) Object.assign(had, { title: t.title, messages: JSON.parse(JSON.stringify(t.messages)), updatedAt: new Date().toISOString() });
    else list.unshift({ id: t.id, title: t.title, mine: true, byName: "You", updatedAt: new Date().toISOString(), messages: JSON.parse(JSON.stringify(t.messages)) });
  },
  deleteThread: async (id) => {
    calls.push({ mode: "deleteThread", body: id });
    for (const k of Object.keys(w.threads)) w.threads[k] = w.threads[k]!.filter((x) => x.id !== id);
  },
  confirmDeleteThread: async () => true,
  // One routing team (Enterprise, round robin, two members) and the people who can join it; saves change it in place.
  routingFacts: async () => ({ teams: teams.map((t) => ({ ...t, members: t.members.map((m) => ({ ...m })) })), people }),
  saveTeam: async (t) => {
    calls.push({ mode: "saveTeam", body: t });
    const at = teams.find((x) => x.id === t.id)!;
    Object.assign(at, { method: t.method, members: t.members.map((m) => ({ ...m })), revision: at.revision + 1 });
  },
  createTeam: async (name) => {
    calls.push({ mode: "createTeam", body: name });
    const n = teams.length;
    teams.push({ key: `t-new${n}`, name, id: `q-new${n}`, method: "rr", revision: 1, members: [] });
    return { key: `t-new${n}` };
  },
  times: async (typeId) => {
    calls.push({ mode: "times", body: typeId });
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return { starts: [0, 1, 2, 26, 27].map((h) => d.getTime() + h * 3_600_000), length: typeId.startsWith("1111") ? 15 : 30 };
  },
  translate: async (texts, lang) => {
    calls.push({ mode: "translate", body: { texts, lang } });
    const fr = lang.includes("(fr)");
    const words: Record<string, string> = fr
      ? { "How was today?": "Comment était ta journée ?", "Your name": "Ton prénom", Next: "Suivant", Email: "E-mail", "Start my day": "Commencer ma journée" }
      : { "How was today?": "كيف كان يومك؟", "Your name": "اسمك", Next: "التالي", Email: "البريد الإلكتروني", "Start my day": "ابدأ يومي" };
    await wait(100);
    return texts.map((t) => words[t.trim()] ?? t);
  },
  tia: async (turns, onText, signal, o) => {
    calls.push({ mode: "tia", body: turns });
    calls.push({ mode: "tiaOpts", body: o ?? {} });
    // "Ask when they want to start": Tia rewords one question and adds another (the New and Changed marks).
    const asked = String((turns.at(-1) as { content?: string } | undefined)?.content ?? "");
    const reply = asked.startsWith("Ask when they want to start") ? TIA_CHANGE : tiaCalls++ === 0 ? fx.reply : fx.reply2;
    let all = "";
    for (let i = 0; i < reply.length; i += 400) {
      if (signal.aborted) throw Object.assign(new DOMException("stop", "AbortError"), { text: all });
      all += reply.slice(i, i + 400);
      onText(all);
      await wait(40);
    }
    return { text: all, cut: false };
  },
  publish: async (p) => {
    calls.push({ mode: "publish", body: p });
    await wait(200);
    return { formId: "33333333-3333-4333-8333-333333333333" };
  },
  formUrl: (id) => `/f/${id}`,
  openMeetings: () => void calls.push({ mode: "openMeetings", body: null }),
  openMeeting: (id) => void calls.push({ mode: "openMeeting", body: id }),
  saveDraft: async (p) => {
    calls.push({ mode: "saveDraft", body: p });
    return { formId: "33333333-3333-4333-8333-333333333333" };
  },
  sends: async () => sends,
  tools: async () => [{ id: "src-1", kind: "hubspot", name: "HubSpot", domain: "hubspot.com" }],
  addSend: async (id, to) => {
    calls.push({ mode: "addSend", body: { id, to } });
    sends.push(to === "webhook" ? { id: `d${sends.length}`, kind: "webhook", name: "hooks.acme.dev", domain: null } : { ...to, id: `d${sends.length}` });
    return true;
  },
  removeSend: async (d) => {
    calls.push({ mode: "removeSend", body: d.id });
    sends.splice(sends.findIndex((x) => x.id === d.id), 1);
    return true;
  },
  followUps: async () => [{ id: "wf-1", name: "Form follow-up", status: "draft" }],
  newFollowUp: (id, when) => void calls.push({ mode: "newFollowUp", body: { id, when } }),
  formLists: async () => [{ id: "list-1", name: "Workshop waitlist" }],
  allLists: async () => [{ id: "list-1", name: "Workshop waitlist" }, { id: "list-2", name: "Newsletter" }],
  setFormList: async (listId, formId, on) => void calls.push({ mode: "setFormList", body: { listId, formId, on } }),
  newList: async () => ({ id: "list-3", name: "New list" }),
  openWorkflow: (id) => void calls.push({ mode: "openWorkflow", body: id }),
  onState: (st) => {
    w.studioState = st;
    drawHeader();
  },
};
const el = document.getElementById("studio")!;
const shell = el.attachShadow({ mode: "open" });
shell.innerHTML = `<style>${STUDIO_CSS}</style>${STUDIO_HTML}`;

// A stand-in for the page's header (FormHeader): Preview (and Back to editor), the one button, its problem count, the
// form check (each issue with Open to its spot, never a Fix) and the message, driven the same way, through the
// Studio's state and control.
const hdr = document.createElement("div");
hdr.id = "hdr";
hdr.innerHTML = `<button id="undo">Undo</button><button id="redo">Redo</button><button id="hdrPreview">Preview</button><button id="hdrAction"></button><span id="hdrMsg"></span><div id="hdrCheck" hidden></div>`;
el.before(hdr);
function drawHeader() {
  const st = w.studioState;
  const b = document.getElementById("hdrAction") as HTMLButtonElement;
  const errs = st?.issues.filter((i) => i.level === "error").length ?? 0;
  b.textContent = st?.publishing ? "Publishing" : st?.state === "live" ? "Share" : st?.state === "changed" ? "Publish changes" : "Publish";
  b.dataset.problems = String(errs);
  b.disabled = !!st?.publishing || (st?.state !== "live" && !st?.canPublish);
  document.getElementById("hdrMsg")!.textContent = st?.msg ?? "";
  // Preview is the one way in and out of Preview, as FormHeader's: Back to editor while previewing, waiting with no form.
  const pv = document.getElementById("hdrPreview") as HTMLButtonElement;
  pv.textContent = st?.previewing ? "Back to editor" : "Preview";
  pv.disabled = !st?.canPreview && !st?.previewing;
  // Undo and redo, as FormHeader's: hidden in Preview, off with nothing to take back.
  const un = document.getElementById("undo") as HTMLButtonElement, re = document.getElementById("redo") as HTMLButtonElement;
  un.hidden = re.hidden = !!st?.previewing;
  un.disabled = !st?.canUndo;
  re.disabled = !st?.canRedo;
}
function drawCheck() {
  const box = document.getElementById("hdrCheck")!;
  box.hidden = false;
  box.innerHTML = "";
  box.style.cssText = "position:fixed;right:12px;top:40px;z-index:99;width:380px;background:#fff;color:#171717;border-radius:12px;box-shadow:0 0 0 1px #0002,0 12px 32px -12px #0005;padding:6px;font:12.5px/1.45 Inter,system-ui,sans-serif";
  const head = document.createElement("div");
  head.textContent = "FORM CHECK";
  head.style.cssText = "padding:8px;font-size:11px;font-weight:600;letter-spacing:.06em;color:#6c6c6d";
  box.append(head);
  if (!w.studioState?.issues.length) {
    const none = document.createElement("div");
    none.className = "none";
    none.textContent = "Nothing to fix";
    none.style.cssText = "border-top:1px solid #e5e5e5;padding:10px 8px;color:#6c6c6d";
    box.append(none);
  }
  for (const i of w.studioState?.issues ?? []) {
    const row = document.createElement("div");
    row.className = `issue ${i.level}`;
    row.textContent = i.text;
    row.style.cssText = `display:flex;gap:10px;align-items:flex-start;justify-content:space-between;border-top:1px solid #e5e5e5;padding:9px 8px;${i.level === "error" ? "color:#b42318" : ""}`;
    if (i.go) {
      const f = document.createElement("button");
      f.textContent = "Open";
      f.dataset.go = i.go;
      f.onclick = () => ((box.hidden = true), ctl.go(i.go!));
      row.append(f);
    }
    box.append(row);
  }
}
let ctl = mountStudio(shell, api);
(window as unknown as { drawCheck: () => void }).drawCheck = drawCheck;
// Another form, as the Forms list opens it (the Studio holds one form at a time): a new one, or a chat by id.
(window as unknown as { openStudio: (start: StudioApi["start"]) => void }).openStudio = (start) => {
  ctl.stop();
  shell.innerHTML = `<style>${STUDIO_CSS}</style>${STUDIO_HTML}`;
  api.start = start;
  ctl = mountStudio(shell, api);
};
document.getElementById("hdrPreview")!.onclick = () => ctl.preview();
document.getElementById("undo")!.onclick = () => ctl.undo();
document.getElementById("redo")!.onclick = () => ctl.redo();
document.getElementById("hdrAction")!.onclick = async () => {
  if (w.studioState?.state === "live") return void calls.push({ mode: "openShare", body: w.studioState.formId });
  const r = await ctl.publish();
  if (r === "blocked") drawCheck();
};
