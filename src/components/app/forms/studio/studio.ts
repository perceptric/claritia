/* eslint-disable */
// @ts-nocheck
import { checkForm, DEFAULT_CONSENT, emptyForm } from "../../../../lib/forms/schema";
import { userMessage } from "../../../../lib/errors";
import { formToPage } from "../../../../lib/studio/fromForm";
import { checkStudioPage } from "../../../../lib/studio/check";
import { cleanPage, isRouting } from "../../../../lib/studio/page";
import { guardSheet } from "../../../../lib/studio/guard";
import { guardCss } from "../../../../lib/studio/guardCss";
import { allowedFonts, brandFonts, readableCssText, readBlock, writeBlock } from "../../../../lib/studio/readable";
import { AT_REST, measureWidth } from "../../../../lib/studio/measure";
import { pageNumbers } from "../../../../lib/studio/numbers";
import { styleCssById, styleName } from "../../../../lib/studio/styleCss";
import { THEMES } from "../../../../lib/forms/gallery/themes";
import { cleanRoute, condsOf, neverRuns, OP_LABEL, PAST_ROUTES, ROUTE_OPS, routeIndex, routeKind, routeMeeting, routeStart, ruleWords, sampleFor, withConds } from "../../../../lib/studio/routes";
import { linkProblem, SCHEDULERS } from "../../../../lib/forms/schedule";
import { INDUSTRIES, industryOf, isRtl, languageName, profileWords, recipeText } from "../../../../lib/studio/industries";
import { ACCESS_CSS, around, CAL_CSS, confetti, consentSpot, limitMsg, linkErrors, pageBox, pipes, showCover, shuffle, zoneWords } from "../../../../lib/studio/runtime";
import { MEDIA_CSS, ONE_CSS, oneKeys, PICK_CSS, pickers, showMedia, splitOne } from "../../../../lib/studio/pageParts";
import { sizedUrl, widthsOf } from "../../../../lib/forms/media";
import { baseName, isLayout, PICK_KINDS, SAVES, QGROUPS, QNAME, questionHtml, readJumps, renameValueIn, stepShowIfs, TEXT_KINDS, uniqueName, uniqueValue, valueFollows, writeJumps } from "../../../../lib/studio/builder";
import { TIA_STYLE, tiaSvg } from "../../../../lib/studio/tia";
import { cleanMessages, cleanTitle, earlierMessages, turnsOf, whenWords } from "../../../../lib/studio/threads";
import { markSvg } from "../../../Logo";
import type { StudioTemplate } from "../../../../lib/forms/gallery/studioList";
import { UserError } from "@/lib/errors";

// Form Studio (docs/forms-chat-plan.md, docs/studio-v2-plan.md): the form's pages on the left, the live form in the
// middle with Tia's bar under it (one place to talk to Tia; each form keeps its chats, Part 13), and the panel on the
// right, drawn in a shadow root so the brand's CSS and the form's own CSS never touch the app. The
// form is three texts: its HTML, its own CSS and the brand's CSS. Tia (Claude Opus, on the server: /api/studio)
// writes them; Edit changes them right on the form (pick, type in place, the floating bar, the Style and Settings
// panel, Layers) and Code by hand. Plain DOM, so every piece of a streamed answer paints without React in the way.
// `mountStudio` returns the cleanup.

export const STUDIO_CSS =
  TIA_STYLE +
  `
:host {
  --bg: var(--color-card); --paper: var(--color-paper); --paper-deep: var(--color-paper-deep); --ink: var(--color-ink);
  --body: var(--color-body); --muted: var(--color-muted); --faint: var(--color-faint); --line: var(--color-line);
  --brand: var(--color-brand, #333333); --on-brand: var(--color-on-brand, #ffffff);
  --line-strong: var(--color-line-strong); --hover: var(--color-hover); --signal: var(--color-signal); --signal-soft: var(--color-signal-soft);
  --pick: var(--color-sky); --rose: var(--color-rose); --warn: var(--color-warning); --scrim: var(--color-scrim); --sans: var(--font-sans); --mono: var(--font-mono);
  --ease: var(--ease-out, cubic-bezier(.22, 1, .36, 1));
  display: block; height: 100%; min-height: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); font-size: 13px;
  /* The columns fit the room the page gives them (beside the app's sidebar), not the whole window. */
  container: studio / inline-size;
}
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; }
button:disabled { cursor: default; opacity: .4; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
input:focus-visible, textarea:focus-visible, select:focus-visible { outline: none; }
.app, .chat, .bar, .panel, .navi { user-select: none; -webkit-user-select: none; }
input, textarea { user-select: text; -webkit-user-select: text; }
.tia { --tia-ink: var(--ink); --tia-face: var(--bg); --tia-signal: var(--signal); }
.app { height: 100%; min-height: 0; display: flex; position: relative; }

/* Chat */
.chat { flex: 0 1 240px; min-width: 196px; display: flex; flex-direction: column; border-right: 1px solid var(--line); min-height: 0; }
.chat.prev .ptools { visibility: hidden; }
.chathead { height: 40px; flex: none; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 8px 0 16px; }
.chathead .phtitle { font-size: 12px; font-weight: 500; color: var(--muted); }
.chathead .ib { width: 26px; height: 26px; }
.bempty { width: 20px; height: 20px; border-radius: 999px; border: 1px dashed var(--line-strong); color: var(--muted); display: inline-flex; align-items: center; justify-content: center; flex: none; font-size: 10.5px; font-weight: 600; }
.ib { width: 30px; height: 30px; border-radius: 999px; border: 0; background: transparent; color: var(--muted); display: inline-flex; align-items: center; justify-content: center; flex: none; position: relative; }
.ib:hover:not(:disabled) { background: var(--hover); color: var(--ink); }
.brandrow { flex: none; padding: 10px 12px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; }
.brandbtn { width: 100%; height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); text-align: left; }
.brandbtn:hover { border-color: var(--line-strong); }
.brandbtn .nm { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; text-align: start; }
.bstatus { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.profile { align-self: flex-start; max-width: 100%; height: 24px; padding: 0 10px; border-radius: 999px; border: 0; background: var(--paper-deep); color: var(--body); font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
.profile span { min-width: 0; overflow-wrap: anywhere; text-align: start; }
.profile:hover { color: var(--ink); }
.bstatus.err { color: var(--warn); }
.bstatus .pill { margin-left: auto; }
.msgs { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 14px; display: flex; flex-direction: column; gap: 14px; }
.msg { display: flex; flex-direction: column; gap: 6px; }
.msg.me { align-items: flex-end; }
.msg.me .text { background: var(--paper-deep); padding: 8px 12px; border-radius: 14px; max-width: 88%; white-space: pre-wrap; overflow-wrap: anywhere; }
.who { display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 12px; }
.msg.ai .text { color: var(--body); line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.status { color: var(--muted); font-size: 12px; }
.did { display: inline-flex; align-items: center; gap: 6px; color: var(--signal); font-size: 12px; font-weight: 500; }
.ask { border: 1px solid var(--line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.starts { display: flex; flex-direction: column; gap: 6px; }
.starts button { text-align: left; border: 1px solid var(--line); background: var(--bg); border-radius: 10px; padding: 10px 12px; color: var(--body); }
.starts button:hover { border-color: var(--line-strong); color: var(--ink); }
.err { color: var(--warn); font-size: 12.5px; }
.compose { flex: none; padding: 10px 12px 14px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; }
.about { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 6px 0 10px; border-radius: 999px; background: var(--paper-deep); font-size: 12px; max-width: 100%; }
.about span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.about button { border: 0; background: transparent; color: var(--muted); width: 18px; height: 18px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; }
.box { display: flex; align-items: flex-end; gap: 6px; border: 0; box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .05); border-radius: 18px; padding: 6px; }
.box .attach { width: 32px; height: 32px; }
.box.drop { border-color: var(--ink); background: var(--hover); }
.fchip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 999px; background: var(--paper-deep); font-size: 12px; color: var(--body); max-width: 220px; }
.fchip span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fchip button { border: 0; background: transparent; color: var(--muted); width: 16px; height: 16px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; }
.box textarea { flex: 1; min-width: 0; border: 0; outline: 0; resize: none; background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; line-height: 1.45; max-height: 140px; padding-block: 6px; }
.box textarea:disabled { cursor: default; }
.send { width: 32px; height: 32px; border-radius: 999px; border: 0; background: var(--ink); color: var(--bg); display: inline-flex; align-items: center; justify-content: center; flex: none; }

/* Stage */
.stage { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.bar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 12px 16px 0; background: var(--paper); }
/* Add field lives in the pages list, Logic in the page's header: their old buttons stay for the code, out of sight. */
#addFieldBtn, #logicBtn, #logicBack { display: none !important; }
.grp { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 6px; background: var(--paper-deep); }
.grp .ib { width: 32px; height: 28px; border-radius: 6px; }
.grp .ib[aria-selected="true"], .grp .ib[aria-pressed="true"], .ib.on { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(10 10 10 / .06); }
.spacer { flex: 1; }
.vsep { width: 1px; height: 20px; background: var(--line); margin: 0 4px; }
.langbtn { height: 30px; padding: 0 10px 0 8px; border-radius: 999px; border: 0; background: transparent; color: var(--muted); display: inline-flex; align-items: center; gap: 6px; font: 500 12px var(--sans); position: relative; flex: none; }
.langbtn:hover { background: var(--hover); color: var(--ink); }
.langbtn.on { background: var(--paper-deep); color: var(--ink); }
.issue { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; gap: 10px; align-items: start; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; line-height: 1.45; }
.issue + .issue { border-top: 1px solid var(--line); }
.issue .lv { width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: var(--faint); }
.issue .lv.err { background: var(--rose); }
.issue .pill { height: 26px; }
.ihead { display: flex; align-items: center; gap: 8px; padding: 8px 10px 4px; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.ihead .pill { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 500; }
[data-tip]::after { content: attr(data-tip); position: absolute; top: calc(100% + 6px); left: 50%; transform: translateX(-50%) translateY(-2px); background: var(--ink); color: var(--bg); font-size: 11.5px; font-weight: 500; padding: 4px 8px; border-radius: 6px; white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity .12s, transform .12s; z-index: 70; }
[data-tip]:hover::after, [data-tip]:focus-visible::after { opacity: 1; transform: translateX(-50%); }
[aria-expanded="true"][data-tip]::after { display: none; }
.tipleft[data-tip]::after { left: auto; right: 0; transform: translateY(-2px); }
.tipleft[data-tip]:hover::after, .tipleft[data-tip]:focus-visible::after { transform: none; }
.tipright[data-tip]::after { left: 0; transform: translateY(-2px); }
.tipright[data-tip]:hover::after, .tipright[data-tip]:focus-visible::after { transform: none; }
.work { flex: 1; min-height: 0; display: flex; }
.mid { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.pscroll .seg, .lside .seg { display: flex; flex-wrap: nowrap; justify-self: stretch; }
.pscroll .seg button, .lside .seg button { flex: 1 1 0; min-width: 0; padding: 0 6px; }
.resetadv { align-self: flex-start; }
.gallerybtn { justify-content: center; background: var(--paper-deep); border-color: var(--line-strong); color: var(--ink); }
.agroup { border-radius: 10px; box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.ahead { width: 100%; border: 0; background: var(--bg); padding: 11px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 500; color: var(--ink); }
.abody { padding: 4px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
.throw { display: flex; align-items: center; gap: 8px; min-width: 0; }
.thname { flex: 1; min-width: 0; font-size: 12.5px; font-weight: 500; color: var(--ink); overflow-wrap: anywhere; }
.dlgbox.tbox { width: min(880px, 100%); gap: 16px; }
.tbox .thead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tbox .seg { align-self: center; }
.tgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
.tcard { border: 0; background: transparent; padding: 0; display: flex; flex-direction: column; gap: 6px; text-align: center; min-width: 0; }
.tcard .tsw { height: 104px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 10px; padding: 0 20px; transition: transform .15s var(--ease); }
.tcard:hover .tsw { transform: translateY(-2px); }
.tcard[aria-pressed="true"] .tsw { box-shadow: 0 0 0 2px var(--ink); }
.tcard .tsw b { font-size: 15px; font-weight: 600; }
.tcard .tsw i { font-style: normal; font-size: 13px; font-weight: 500; padding: 7px 14px; }
.tcard .nm { font-size: 13px; color: var(--body); overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .tcard .tsw { transition: none; } }
.themes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.themes .th { border: 0; background: transparent; padding: 0; display: flex; flex-direction: column; gap: 4px; text-align: left; min-width: 0; }
.themes .sw2 { height: 40px; border-radius: 8px; box-shadow: 0 0 0 1px var(--line); display: flex; align-items: center; justify-content: center; overflow: hidden; }
.themes .sw2 i { width: 62%; height: 58%; border-radius: 4px; display: flex; align-items: flex-end; padding: 3px; }
.themes .sw2 u { width: 40%; height: 5px; border-radius: 3px; }
.themes .sw2.brand { background: var(--paper); }
.themes .sw2.brand img { max-width: 80%; max-height: 26px; object-fit: contain; }
.themes .sw2.brand b { font-size: 14px; color: var(--ink); }
.themes .th[aria-pressed="true"] .sw2 { box-shadow: 0 0 0 2px var(--ink); }
.themes .nm { font-size: 11.5px; color: var(--body); overflow-wrap: anywhere; }
.navi { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.navi .ptitle { display: none; }
.adds { min-height: 0; display: flex; flex-direction: column; padding-top: 10px; }
.adds .ptitle { display: none; }
.adds .in { margin: 0 10px 8px; width: auto; flex: none; height: 30px; }
.aibody { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.sidemode { flex: none; padding: 10px 10px 8px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; }
.mseg { display: flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--paper-deep); }
.mseg button { flex: 1; height: 28px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); font-size: 12.5px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.mseg button[aria-selected="true"] { background: var(--bg); color: var(--ink); font-weight: 500; box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(10 10 10 / .06); }
.mseg .tia { width: 16px; height: 16px; }
.mdot { width: 6px; height: 6px; border-radius: 999px; background: var(--signal); }
.subt { display: flex; gap: 2px; }
.subt button { height: 26px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: var(--muted); font-size: 12.5px; }
.subt button[aria-selected="true"] { background: var(--paper); color: var(--ink); font-weight: 500; box-shadow: 0 0 0 1px var(--line); }
.addlist.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; align-content: start; }
.addlist.grid .ag { grid-column: 1 / -1; padding: 8px 2px 0; }
.adds.pop2 .addlist.grid { grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 0 10px 12px; }
.addlist.grid button { height: auto; flex-direction: column; justify-content: center; gap: 5px; padding: 9px 4px 7px; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); text-align: center; font-size: 11.5px; line-height: 1.25; min-width: 0; }
.lk { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 6px; background: var(--color-lilac-wash); color: var(--color-lilac); font-size: 10.5px; font-weight: 500; }
.addlist.grid button:hover { box-shadow: 0 0 0 1px var(--line-strong), 0 2px 6px rgb(0 0 0 / .06); background: var(--bg); }
.addlist.grid button i { width: 30px; height: 30px; border-radius: 8px; box-shadow: none; }
.addlist.grid button i svg { width: 16px; height: 16px; }
.addlist.grid button .nm { overflow-wrap: anywhere; }
.ptools { display: flex; align-items: center; gap: 2px; min-width: 0; }
.pagesec { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; padding: 4px 8px 16px; gap: 1px; }
.steps { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.steps .pg { position: relative; display: flex; align-items: center; gap: 2px; min-width: 0; border-radius: 8px; padding-inline-end: 4px; }
.steps .pg:hover { background: var(--hover); }
.steps .pg.on { background: var(--paper-deep); }
.steps .pg.drop { box-shadow: 0 -2px 0 var(--brand); }
.steps .pg[draggable="true"] { cursor: grab; }
.steps .sp { flex: 1; min-width: 0; min-height: 32px; padding: 6px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--ink); font-size: 13px; font-weight: 500; line-height: 1.35; text-align: start; display: flex; align-items: center; gap: 8px; }
.steps .sp span:last-child { min-width: 0; overflow-wrap: anywhere; }
.steps .pg.on .sp { font-weight: 600; }
.steps .sp .n { width: 16px; display: inline-flex; align-items: center; justify-content: center; flex: none; font: 400 12px var(--sans); color: var(--faint); font-variant-numeric: tabular-nums; }
.steps .pg .pm { width: 24px; height: 24px; opacity: 0; }
/* The questions on the page in view, under its row: a click picks one; Add field opens the fields list. */
.steps .fq { min-height: 32px; padding: 6px 8px 6px 32px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); font-size: 13px; line-height: 1.35; text-align: start; display: flex; align-items: center; gap: 8px; min-width: 0; }
.steps .fq:hover { background: var(--hover); color: var(--ink); }
.steps .fq span { min-width: 0; overflow-wrap: anywhere; }
.steps .fq[aria-current="true"] { color: var(--ink); font-weight: 500; }
.steps .fq svg { flex: none; color: var(--faint); }
.steps .pg:hover .pm, .steps .pg.on .pm, .steps .pg .pm:focus-visible, .steps .pg .pm[aria-expanded="true"] { opacity: 1; }
/* Renaming a page: the row is the box, so the field inside has no line or ring of its own. */
.steps .pg .ren, .steps .pg .ren:focus { flex: 1; min-width: 0; height: 40px; margin: 0; padding: 0 12px; background: transparent; box-shadow: none; }
.stepdock { flex: none; display: flex; justify-content: center; padding: 10px 16px 14px; background: var(--paper); }
.stepdock { position: relative; }
.tdock { width: min(720px, 100%); position: relative; display: flex; flex-direction: column; gap: 6px; }
.tdock > .about, .tdock > .chips { align-self: flex-start; }
.askbox { width: 100%; display: flex; align-items: center; gap: 4px; padding: 5px 5px 5px 14px; border-radius: 999px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 8px 24px -12px rgb(0 0 0 / .2); }
.askbox.drop { box-shadow: 0 0 0 2px var(--brand); }
.askbox .ib { width: 32px; height: 32px; }
/* Tia's chat: a column beside the form, in the panel's place, so it never covers the form. */
.thread { flex: 0 1 360px; min-width: 288px; border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; background: var(--bg); animation: thin .2s var(--ease) both; }
@keyframes thin { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: none; } }
.thhead { flex: none; min-height: 44px; display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--line); }
/* Tia's last reply, one line above the bar while the chat is closed. */
.lastline { align-self: center; max-width: 100%; display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 12px; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); font-size: 12.5px; color: var(--body); }
.lastline .llic { display: inline-flex; color: var(--signal); flex: none; }
.lastline .lltx { min-width: 0; overflow-wrap: anywhere; }
.lastline .llopen { flex: none; height: 26px; padding: 0 10px; border: 0; border-radius: 999px; background: var(--paper-deep); color: var(--ink); font: inherit; font-weight: 500; cursor: pointer; }
.lastline .llopen:hover { background: var(--hover, var(--paper-deep)); }
.ptabs .chattab { margin-left: auto; flex: none; }
.thtitle { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; }
.thtitle b { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.thtitle small { color: var(--muted); font-size: 12px; }
.thread .msgs { padding: 14px; }
.tipup[data-tip]::after { top: auto; bottom: calc(100% + 6px); transform: translateX(-50%) translateY(2px); }
.tipup[data-tip]:hover::after, .tipup[data-tip]:focus-visible::after { transform: translateX(-50%); }
.thmi { height: auto; min-height: 44px; padding: 6px 10px; }
/* Chats on this form: a list in the chat column, in place of the messages. */
.thlist { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.throw { display: flex; align-items: center; gap: 4px; border-radius: 10px; }
.throw:hover, .throw.on { background: var(--paper-deep); }
.throw .thpick { flex: 1; min-width: 0; border: 0; background: transparent; text-align: start; padding: 8px 10px; border-radius: 10px; display: flex; flex-direction: column; gap: 2px; color: var(--ink); font: 13px var(--sans); cursor: pointer; }
.throw .thpick span { overflow-wrap: anywhere; }
.throw .thpick small { color: var(--muted); font-size: 12px; }
.throw .ib { opacity: 0; margin-right: 4px; }
.throw:hover .ib, .throw .ib:focus-visible { opacity: 1; }
.thnm { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.thnm .nm { overflow-wrap: anywhere; }
.thnm small { color: var(--muted); font-size: 11.5px; }
.mempty { padding: 6px 10px 8px; }
/* The look: one card in Design, and one gallery behind Change. */
.themesec { display: flex; flex-direction: column; gap: 8px; }
.tcard2 { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); min-width: 0; }
.tprev { flex: none; width: 64px; height: 48px; border-radius: 8px; box-shadow: 0 0 0 1px var(--line); display: flex; flex-direction: column; justify-content: center; gap: 4px; padding: 8px; overflow: hidden; }
.tprev i { display: block; height: 4px; border-radius: 2px; }
.tprev u { display: block; width: 24px; height: 9px; border-radius: 999px; margin-top: 2px; }
.tprev.none { box-shadow: none; border: 1px dashed var(--line-strong); }
.tmeta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.tmeta b { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.tmeta small { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.tbody2 { display: flex; flex-direction: column; gap: 12px; }
.tsec { margin: 8px 0 0; font-size: 12px; font-weight: 500; color: var(--muted); }
.tcell { position: relative; min-width: 0; display: flex; flex-direction: column; }
.tcell > .ib { position: absolute; top: 6px; right: 6px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); }
.tcell .mdel { flex-direction: column; align-items: stretch; height: 100%; justify-content: center; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); padding: 12px; }
.tcell .mdel div { display: flex; flex-wrap: wrap; gap: 6px; }
.ownsite2 { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ownsite2 .in { flex: 1 1 200px; min-width: 0; }
.askbox .tia { position: relative; display: inline-flex; flex: none; }
.askbox .tia .mdot { position: absolute; top: -2px; right: -3px; }
.askbox input { flex: 1; min-width: 0; height: 34px; border: 0; outline: none; background: transparent; font: inherit; font-size: 13.5px; color: var(--ink); }
.askbox .pill { height: 34px; padding: 0 18px; border-radius: 999px; }
.tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tools .pill[aria-pressed="true"] { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
.chat { position: relative; }
.aibody { position: absolute; z-index: 40; inset: 52px 0 0 0; background: var(--bg); }
.aihead { height: 52px; flex: none; display: flex; align-items: center; gap: 8px; padding: 0 10px 0 14px; border-bottom: 1px solid var(--line); font-size: 13.5px; }
.mid { position: relative; }
.adds.pop2 { position: absolute; z-index: 30; top: 8px; left: 12px; width: min(560px, calc(100% - 24px)); max-height: min(72vh, 640px); flex: none; background: var(--bg); border-radius: 14px; box-shadow: 0 0 0 1px var(--line), 0 24px 48px -16px rgb(0 0 0 / .3); overflow: hidden; }
.adds.pop2 .addlist { overflow-y: auto; }
.adds.pop2.dragging { opacity: 0; pointer-events: none; }
.tipup[data-tip]::after { top: auto; bottom: calc(100% + 6px); transform: translateX(-50%) translateY(2px); }
.tipup.tipleft[data-tip]::after { transform: translateY(2px); }
.tipup[data-tip]:hover::after, .tipup[data-tip]:focus-visible::after { transform: translateX(-50%); }
.tipup.tipleft[data-tip]:hover::after, .tipup.tipleft[data-tip]:focus-visible::after { transform: none; }
.peekbar { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.peeknm { font-weight: 600; color: var(--ink); min-width: 0; overflow-wrap: anywhere; }
.peekbar .primary { margin-inline-start: auto; }
.peekbar:not([hidden]) ~ .spacer { display: none; }
.addlist { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 12px; display: flex; flex-direction: column; gap: 1px; }
.addlist .ag { font-size: 11px; color: var(--faint); padding: 8px 6px 3px; }
.addlist button { flex: none; height: 32px; border: 0; background: transparent; border-radius: 7px; display: flex; align-items: center; gap: 9px; padding: 0 6px; text-align: left; font-size: 12.5px; color: var(--ink); cursor: grab; }
.addlist button:hover { background: var(--hover); }
.addlist button i { width: 22px; height: 22px; border-radius: 6px; background: var(--paper); box-shadow: 0 0 0 1px var(--line); display: inline-flex; align-items: center; justify-content: center; color: var(--muted); flex: none; }
.dropl { position: absolute; height: 3px; border-radius: 2px; background: var(--pick); pointer-events: none; z-index: 4; }
.mh { font-size: 11px; color: var(--faint); padding: 6px 10px 2px; }
.jrow { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.swatches button { width: 24px; height: 24px; border-radius: 999px; border: 0; box-shadow: 0 0 0 1px rgb(0 0 0 / .12); }
.swatches button[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--ink); }
.hchips { display: flex; flex-wrap: wrap; gap: 6px; }
.phthumb { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 8px; background: var(--paper-deep); }
.phacts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.phgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.phgrid button { aspect-ratio: 1; padding: 0; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; background: var(--paper-deep); color: var(--muted); display: flex; align-items: center; justify-content: center; }
.phgrid button[aria-pressed="true"] { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand); }
.phgrid img { width: 100%; height: 100%; object-fit: cover; display: block; }
.phgrid .phup { flex-direction: column; gap: 4px; border-style: dashed; border-color: var(--line-strong); background: var(--bg); font-size: 11.5px; color: var(--body); }
.phgrid .phup:hover { border-color: var(--line-strong); color: var(--ink); }
.focus3 { display: grid; grid-template-columns: repeat(3, 22px); gap: 4px; }
.focus3 button { width: 22px; height: 22px; padding: 0; border-radius: 4px; border: 1px solid var(--line-strong); background: var(--bg); }
.focus3 button[aria-pressed="true"] { background: var(--ink); border-color: var(--ink); }
.hchip { height: 24px; display: inline-flex; align-items: center; gap: 2px; padding: 0 2px 0 9px; border-radius: 999px; background: var(--paper-deep); font: 11.5px var(--mono); }
.ptitle { height: 38px; flex: none; display: flex; align-items: center; padding: 0 12px; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.tree { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 10px; display: flex; flex-direction: column; }
.tree button { flex: none; height: 26px; border: 0; background: transparent; text-align: left; border-radius: 5px; color: var(--body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; display: flex; align-items: center; gap: 6px; }
.tree button:hover { background: var(--hover); }
.tree button.sel { background: var(--ink); color: var(--bg); }
.tree .tg { font-family: var(--mono); font-size: 10.5px; opacity: .6; }
.canvas { flex: 1; min-width: 0; overflow: auto; background: var(--paper); padding: 20px; display: flex; justify-content: center; position: relative; }
.frame { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 1100px; align-self: center; min-height: 100%; height: max-content; border-radius: 12px; box-shadow: 0 0 0 1px var(--line), 0 8px 28px -12px rgb(0 0 0 / .18); transition: max-width .32s var(--ease); background: var(--bg); }
.frame.tablet { max-width: 768px; }
.frame.phone { max-width: 390px; }
#host { flex: 1 0 auto; display: flex; flex-direction: column; border-radius: 12px; overflow: clip; }
.ov { position: absolute; pointer-events: none; }
#hov { border: 1px dashed var(--pick); border-radius: 2px; }
#hovtag, #seltag { position: absolute; top: -20px; left: -1px; height: 18px; padding: 0 6px; border-radius: 4px 4px 4px 0; font: 500 11px/18px var(--sans); white-space: nowrap; }
#hovtag { background: color-mix(in srgb, var(--pick) 14%, var(--bg)); color: var(--pick); }
#sel { border: 2px solid var(--pick); border-radius: 2px; }
#seltag { background: var(--pick); color: #fff; }
#fbar { position: absolute; z-index: 5; display: flex; gap: 2px; padding: 3px; background: var(--ink); border-radius: 999px; box-shadow: 0 8px 20px -8px rgb(0 0 0 / .45); }
#fbar .ib { width: 28px; height: 28px; color: var(--bg); }
#fbar .ib:hover { background: rgb(255 255 255 / .16); color: var(--bg); }
#fbar .ib[data-tip]::after { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line); }
#fbar .tia { --tia-ink: var(--bg); --tia-face: var(--ink); }
.empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--muted); padding: 80px 24px; text-align: center; flex: 1; }
.empty.gal { justify-content: flex-start; align-items: stretch; text-align: start; padding: 28px clamp(16px, 4vw, 36px) 36px; color: var(--body); }
.wait { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.tpls { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 1040px; margin: 0 auto; }
.tplhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
.tplhead h2 { margin: 0; font: 600 18px/1.3 var(--sans); color: var(--ink); min-width: 0; }
.tplact { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; flex: 0 1 auto; }
.tplq { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--faint); width: 240px; flex: 0 1 240px; min-width: 160px; box-sizing: border-box; }
.tplq input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: 13px var(--sans); }
.tplfam { display: flex; flex-wrap: wrap; gap: 6px; }
.tplfam button { height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--body); font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px; }
.tplfam button:hover { border-color: var(--line-strong); color: var(--ink); }
.tplfam button[aria-pressed="true"] { background: var(--ink); border-color: var(--ink); color: var(--bg); }
.tplfam button span { color: inherit; opacity: .6; font-variant-numeric: tabular-nums; }
.tplgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(190px, 100%), 1fr)); gap: 12px; }
.tpl { display: flex; flex-direction: column; min-width: 0; padding: 0; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); text-align: start; overflow: hidden; transition: border-color .12s var(--ease), box-shadow .12s var(--ease), transform .12s var(--ease); }
.tpl:hover:not(:disabled) { border-color: var(--line-strong); box-shadow: 0 8px 20px -12px rgb(0 0 0 / .25); transform: translateY(-1px); }
.tpl:disabled { opacity: .55; }
.tpl.making { opacity: 1; border-color: var(--brand); }
.tpl .t-form { display: flex; flex-direction: column; gap: 10px; padding: 16px 16px 14px; border-bottom: 1px solid var(--line); background: var(--f-card); color: var(--f-text); text-align: start; }
.tpl .t-h { font-size: 14px; line-height: 1.25; letter-spacing: -.01em; color: var(--f-text); overflow-wrap: anywhere; }
.tpl .t-q { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.tpl .t-l { font-size: 11px; line-height: 1.35; font-weight: 500; color: var(--f-text); overflow-wrap: anywhere; }
.tpl .t-in { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 22px; padding: 0 8px; border: 1px solid var(--f-line); background: var(--f-field); font-size: 10.5px; color: var(--f-muted); box-sizing: border-box; }
.tpl .t-in.tall { min-height: 40px; }
.tpl .t-ops { display: flex; flex-direction: column; gap: 4px; }
.tpl .t-op { display: flex; align-items: center; gap: 6px; min-height: 22px; padding: 3px 8px; border: 1px solid var(--f-line); background: var(--f-field); font-size: 10.5px; line-height: 1.3; color: var(--f-text); overflow-wrap: anywhere; box-sizing: border-box; }
.tpl .t-op i { flex: none; width: 8px; height: 8px; border: 1px solid var(--f-muted); border-radius: 50%; }
.tpl .t-op i.sq { border-radius: 2px; }
.tpl .t-sc { display: flex; flex-wrap: wrap; gap: 3px; }
.tpl .t-sc span { min-width: 16px; height: 18px; padding: 0 3px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--f-line); background: var(--f-field); font-size: 9.5px; color: var(--f-text); box-sizing: border-box; }
.tpl .t-stars { font-size: 13px; letter-spacing: 2px; color: var(--f-line); }
.tpl .t-chk { display: flex; align-items: flex-start; gap: 6px; }
.tpl .t-chk i { flex: none; width: 10px; height: 10px; margin-top: 1px; border: 1px solid var(--f-muted); border-radius: 2px; }
.tpl .t-cov { display: grid; grid-template-columns: 40% minmax(0, 1fr); border-bottom: 1px solid var(--line); background: var(--f-card); color: var(--f-text); min-height: 150px; }
.tpl .t-cov.right { grid-template-columns: minmax(0, 1fr) 40%; }
.tpl .t-cov.right img { order: 2; }
.tpl .t-cov img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tpl .t-cov .t-form { border-bottom: 0; justify-content: center; }
.tpl .t-btn { align-self: flex-start; max-width: 100%; padding: 5px 12px; font-size: 10.5px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.tpl .t-tx { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; min-width: 0; }
.tpl .t-nm { font: 500 13px/1.35 var(--sans); color: var(--ink); overflow-wrap: anywhere; }
.tpl .t-bl { font-size: 12px; line-height: 1.45; color: var(--muted); overflow-wrap: anywhere; }
.tpl .t-mt { font-size: 11.5px; color: var(--faint); }
.tplfoot { display: flex; justify-content: center; }
.tplnone { grid-column: 1 / -1; padding: 40px 0; text-align: center; color: var(--muted); }
@media (prefers-reduced-motion: reduce) { .tpl { transition: none; } .tpl:hover:not(:disabled) { transform: none; } }
.sk { width: min(380px, 100%); border: 1px solid var(--line); border-radius: 10px; padding: 22px; display: flex; flex-direction: column; gap: 12px; }
.sk span { display: block; height: 10px; border-radius: 4px; background: var(--paper-deep); }
.sk .b2 { height: 32px; border: 1px solid var(--line); background: var(--paper); }
.sk .bt2 { height: 32px; width: 40%; border-radius: 999px; background: var(--ink); opacity: .85; }
.live .sk span { animation: shim 1.6s ease-in-out infinite; }
@keyframes shim { 50% { opacity: .45; } }
.code { flex: 1; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 10px; padding: 16px; }
.code textarea { width: 100%; height: 100%; resize: none; border: 1px solid var(--line-strong); border-radius: 8px; padding: 12px; background: var(--bg); color: var(--ink); font: 12px/1.55 var(--mono); }
.seg { display: inline-flex; padding: 2px; border-radius: 6px; background: var(--paper-deep); justify-self: start; }
.seg button { height: 26px; padding: 0 12px; border-radius: 5px; border: 0; background: transparent; color: var(--muted); font-size: 12px; }
.seg button[aria-pressed="true"] { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line); }
.pill { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: var(--body); font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.pill:hover:not(:disabled) { border-color: var(--line-strong); color: var(--ink); }
.pill.primary { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
.pill.primary:hover:not(:disabled) { color: var(--on-brand); border-color: var(--brand); opacity: .9; }
.pill.on { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
.pill.on:hover:not(:disabled) { color: var(--on-brand); border-color: var(--brand); }
.pill .logo { width: 16px; height: 16px; border-radius: 4px; flex: none; object-fit: contain; }
.pill .logo.mark { border-radius: 0; }
.cstage { flex: 1; min-width: 0; max-width: 1100px; display: flex; flex-direction: column; gap: 12px; }
.cstage > .frame, .cstage > .asbar { flex: none; }
.flow { display: flex; flex-direction: column; gap: 10px; }
.logic { flex: 1; min-height: 0; display: flex; background: var(--paper); }
.lmain { flex: 1; min-width: 0; overflow: auto; padding: 32px 24px; background-image: radial-gradient(var(--line) 1px, transparent 1px); background-size: 18px 18px; }
.lgraph { display: flex; flex-direction: column; align-items: center; margin: 0 auto; max-width: 420px; }
.lstep { display: flex; flex-direction: column; align-items: center; width: 100%; }
.lcol { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.lnode { min-height: 46px; border: 0; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .05); padding: 8px 12px; display: flex; align-items: center; gap: 10px; text-align: start; font-size: 13px; color: var(--ink); }
.lnode[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--brand); }
.lnode .n { width: 24px; height: 24px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; flex: none; font: 600 11px var(--sans); background: var(--paper-deep); }
.lnode.end .n { background: var(--paper-deep); color: var(--ink); }
.lnode span:last-child { min-width: 0; overflow-wrap: anywhere; }
.lchip { font-size: 12px; line-height: 1.35; padding: 6px 8px; border-radius: 8px; background: var(--paper-deep); color: var(--ink); overflow-wrap: anywhere; }
.lchip.if { background: var(--paper-deep); }
.larrow { width: 36px; height: 32px; transform: rotate(90deg); display: flex; align-items: center; justify-content: center; color: var(--faint); flex: none; }
.lroutes { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.lroute { padding: 8px 12px; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); font-size: 12.5px; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
.lroute b { font-weight: 600; color: var(--ink); }
.lroute span { color: var(--muted); }
.lside { flex: 0 1 380px; min-width: 300px; overflow-y: auto; padding: 16px; background: var(--bg); border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; }
.lside h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.lgbody { display: flex; flex-direction: column; gap: 12px; }
.lgbody .sec { padding: 0; border: 0; }
.endbox { flex: none; display: flex; flex-direction: column; gap: 10px; padding: 0 10px 12px; margin-bottom: 10px; border-bottom: 1px solid var(--line); }
.endbox .card2 { padding: 12px; gap: 10px; }
.endbox .lbl { color: var(--muted); font-size: 12px; }
.endbox .seg { display: flex; flex-wrap: wrap; }
.endbox .seg button { flex: 1 1 auto; }
.redir { margin: auto; padding: 48px 24px; text-align: center; color: var(--body); font-size: 14px; overflow-wrap: anywhere; }
.asbar { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.asbar .chips { align-items: center; }
.asbar .w { color: var(--muted); font-size: 12.5px; margin-right: 2px; }
.asbar p { margin: 0; font-size: 12.5px; color: var(--body); }
.rcard { gap: 10px; padding: 12px; }
.rcard.on { box-shadow: 0 0 0 1px var(--brand); border-color: var(--brand); }
.rhead { display: flex; align-items: center; gap: 4px; min-width: 0; }
.rnum { width: 20px; height: 20px; border-radius: 6px; background: var(--paper-deep); font: 600 11px var(--sans); display: inline-flex; align-items: center; justify-content: center; flex: none; margin-right: 4px; }
.rname { flex: 1; min-width: 0; border: 0; background: transparent; padding: 0; text-align: start; font: 600 13px var(--sans); color: var(--ink); overflow-wrap: anywhere; }
.rhead .in { flex: 1; min-width: 0; height: 30px; font-weight: 600; }
.rsum { border: 0; background: transparent; padding: 0; text-align: start; display: flex; flex-direction: column; gap: 2px; font-size: 12.5px; color: var(--muted); line-height: 1.45; overflow-wrap: anywhere; }
.rsum b { font-weight: 500; color: var(--ink); }
.rcard .rule:first-of-type { border-top: 0; padding-top: 0; }
.rcard .lbl { color: var(--muted); font-size: 12px; }
.rwarn { margin: 0; color: var(--warn); font-size: 12.5px; line-height: 1.45; }
.card2 { border: 1px solid var(--line); border-radius: 10px; background: var(--bg); padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.card2 h3 { margin: 0; font-size: 14px; font-weight: 600; }
.rule { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; border-top: 1px solid var(--line); padding-top: 12px; }
.rule .w { color: var(--muted); font-size: 12px; }
.rule .in.num { width: 84px; height: 30px; }
.rule .in.txt { width: 160px; height: 30px; }
.who { display: flex; align-items: center; gap: 10px; }
.who p { flex: 1; min-width: 0; margin: 0; font-size: 12.5px; font-weight: 400; line-height: 1.5; color: var(--body); }
.arow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.tbox { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 10px; background: var(--paper-deep); }
.tmems { display: flex; flex-direction: column; gap: 4px; }
.tmem { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 32px; }
.tav { width: 24px; height: 24px; border-radius: 999px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; flex: none; }
.tname { flex: 1; min-width: 0; font-size: 13px; overflow-wrap: anywhere; }
.tmem .tw { width: 56px; height: 28px; flex: none; }
.tfix { font-size: 13px; min-width: 0; overflow-wrap: anywhere; }
.arow .w { color: var(--muted); font-size: 12px; min-width: 64px; }
.arow .in.wide { flex: 1; min-width: 180px; height: 30px; }
.arow .pill > span:first-child { display: inline-flex; }
.ib.sm { width: 18px; height: 18px; margin-right: -6px; }

/* Element panel */
.panel { flex: 0 1 320px; min-width: 272px; border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; background: var(--bg); }
.ptabs { height: 44px; flex: none; display: flex; align-items: center; gap: 4px; padding: 0 10px; border-bottom: 1px solid var(--line); }
.ptabs .pt { height: 30px; padding: 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
.ptabs .pt[aria-selected="true"] { background: var(--paper-deep); color: var(--ink); }
.ptabs .who2 { font-size: 13px; font-weight: 600; color: var(--ink); padding: 0 4px; overflow-wrap: anywhere; }
.pscroll { flex: 1; min-height: 0; overflow-y: auto; }
.sec { padding: 12px 14px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; }
.sec h4 { margin: 0; font-size: 12.5px; font-weight: 600; color: var(--ink); }
.sel-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.cls { height: 24px; padding: 0 9px; border-radius: 999px; background: var(--pick); color: #fff; font: 500 11.5px/24px var(--mono); }
.cls.off { background: var(--paper-deep); color: var(--muted); }
.icons { display: flex; gap: 2px; padding: 2px; background: var(--paper-deep); border-radius: 8px; }
.icons .ib { width: auto; flex: 1; height: 26px; border-radius: 6px; }
.icons .ib[aria-pressed="true"] { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line); }
.g2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px; }
.g3 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 6px; }
.num { position: relative; display: flex; align-items: center; height: 28px; border-radius: 6px; background: var(--paper-deep); }
.num .k { min-width: 22px; padding: 0 5px; flex: none; text-align: center; color: var(--faint); font-size: 11px; font-weight: 600; cursor: ew-resize; }
.num input { flex: 1; width: 100%; min-width: 0; height: 100%; border: 0; background: transparent; color: var(--ink); font: 12px var(--sans); padding-right: 6px; }
.num input::placeholder { color: var(--faint); }
.num .k { user-select: none; -webkit-user-select: none; touch-action: none; }
.bx:focus { outline: none; background: var(--bg); }
.fold { display: flex; align-items: center; justify-content: space-between; gap: 8px; border: 0; background: none; padding: 0; color: var(--muted); }
.fold h4 { pointer-events: none; }
.fold .ib { width: 22px; height: 22px; }
.row3 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px; align-items: center; }
.qs .row3 { grid-template-columns: 104px minmax(0, 1fr); }
.lbl2 { font-size: 12px; color: var(--body); }
.slide { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 8px; align-items: center; }
.slide input[type=range] { width: 100%; accent-color: var(--ink); }
.cross { display: grid; grid-template-columns: 1fr 1fr 1fr; grid-template-rows: auto auto auto; gap: 6px; align-items: center; }
.cross .c { height: 26px; border-radius: 6px; border: 1px dashed var(--line-strong); }
.boxm { position: relative; border-radius: 8px; background: var(--paper-deep); padding: 22px 30px; display: flex; flex-direction: column; }
.boxp { position: relative; border-radius: 6px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); padding: 22px 34px; display: flex; align-items: center; justify-content: center; }
.boxc { height: 22px; min-width: 56px; border-radius: 4px; background: var(--paper); box-shadow: 0 0 0 1px var(--line); font: 11px/22px var(--sans); color: var(--muted); text-align: center; padding: 0 6px; }
.bx { position: absolute; width: 34px; height: 18px; border: 0; background: transparent; color: var(--ink); font: 11px var(--sans); text-align: center; padding: 0; border-radius: 4px; }
.bx::placeholder { color: var(--faint); }
.bx:focus { background: var(--bg); outline: 0; }
.bx.t { top: 2px; left: 50%; transform: translateX(-50%); } .bx.b { bottom: 2px; left: 50%; transform: translateX(-50%); }
.bx.l { left: 0; top: 50%; transform: translateY(-50%); } .bx.r { right: 0; top: 50%; transform: translateY(-50%); }
.bl { position: absolute; top: 3px; left: 7px; font-size: 9.5px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--faint); }
.colorrow { display: flex; align-items: center; gap: 8px; min-height: 34px; border-radius: 8px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); padding: 0 8px; border: 0; width: 100%; text-align: left; }
.dot { width: 16px; height: 16px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .15); flex: none; overflow: hidden; }
.dot i { display: block; width: 100%; height: 100%; }
.colorrow .v { flex: 1; min-width: 0; font-size: 12.5px; color: var(--ink); overflow-wrap: anywhere; }
.colorrow .v.ph { color: var(--muted); }
.pal { display: grid; grid-template-columns: repeat(6, 24px); gap: 6px; padding: 8px; }
.pal button { width: 24px; height: 24px; border-radius: 999px; border: 0; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .15); }
.lbl { font-size: 12px; color: var(--muted); }
.row2 { display: grid; grid-template-columns: 104px minmax(0, 1fr); align-items: center; gap: 10px; }
.in { height: 34px; width: 100%; min-width: 0; border: 0; border-radius: 8px; padding: 0 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .04); color: var(--ink); font: 13px var(--sans); }
.in::placeholder { color: var(--faint); }
.in:focus { outline: 0; }
.dd { height: 28px; width: 100%; min-width: 0; border: 0; border-radius: 6px; background: var(--paper-deep); color: var(--ink); display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 0 8px; font-size: 12px; text-align: left; }
.dd span:first-child { min-width: 0; overflow-wrap: anywhere; text-align: start; }
.dd { height: auto; min-height: 34px; padding: 4px 10px; border-radius: 8px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .04); font-size: 13px; }
.dd:hover { box-shadow: 0 0 0 1px var(--line-strong), 0 1px 2px rgb(0 0 0 / .04); }
.sw { width: 32px; height: 18px; border-radius: 999px; border: 0; background: var(--line-strong); position: relative; padding: 0; flex: none; }
.sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 999px; background: var(--bg); transition: transform .15s var(--ease); }
.sw[aria-checked="true"] { background: var(--brand); }
.sw[aria-checked="true"]::after { transform: translateX(14px); }
.opts { display: flex; flex-direction: column; gap: 4px; }
.opt { display: flex; gap: 4px; align-items: center; }
.cond { display: grid; grid-template-columns: 1fr 64px 1fr 24px; gap: 4px; align-items: center; }
.hint0 { color: var(--muted); font-size: 12px; line-height: 1.5; margin: 0; }

/* Floating: menus, the toast, the brand dialog */
.menu { position: fixed; z-index: 60; background: var(--bg); border-radius: 12px; padding: 6px; box-shadow: 0 0 0 1px var(--line), 0 12px 32px -12px rgb(0 0 0 / .3); display: flex; flex-direction: column; min-width: 200px; max-height: 420px; overflow-y: auto; }
.menu .search { height: 32px; margin: 4px; border: 1px solid var(--line-strong); border-radius: 6px; padding: 0 10px; background: var(--bg); color: var(--ink); font: inherit; }
.mrow { display: flex; align-items: center; gap: 2px; }
.menu > .mi { flex: none; }
.mi { flex: 1; min-width: 0; height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; text-align: left; }
.mi:hover, .mi[aria-checked="true"] { background: var(--hover); }
.mi .nm { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.mi.small { height: 36px; padding: 0 12px; font-size: 13px; }
.dd .ddl { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dd .logo, .mi .logo, .dd .ddl > svg, .mi > svg:first-child { width: 16px; height: 16px; border-radius: 4px; flex: none; object-fit: contain; }
.dd .logo.mark, .mi .logo.mark { border-radius: 0; }
.mi .mst { margin-inline-start: auto; padding-inline-start: 8px; font-size: 12px; color: var(--muted); }
.nset { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
.mi svg { flex: none; color: var(--muted); }
.mi.danger, .mi.danger svg { color: var(--rose); }
.mi:disabled { opacity: .45; }
.msep { height: 1px; background: var(--line); margin: 4px 2px; }
.mdel { display: flex; align-items: center; gap: 6px; padding: 6px 10px; font-size: 12.5px; }
.mdel .q { flex: 1; }
.toast { position: fixed; left: 50%; bottom: 84px; transform: translateX(-50%); background: var(--ink); color: var(--bg); padding: 10px 16px; border-radius: 999px; font-weight: 500; z-index: 80; }
.dlg { position: fixed; inset: 0; z-index: 75; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 16px; }
.dlgbox { width: min(460px, 100%); max-height: calc(100% - 32px); overflow-y: auto; background: var(--bg); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 24px 64px -24px rgb(0 0 0 / .5); }
.dlgbox h2 { margin: 0; font-size: 17px; font-weight: 600; }
.dlgbox .acts { display: flex; justify-content: flex-end; gap: 8px; }
.dlgbox .in { height: 36px; font-size: 13.5px; padding: 0 10px; }
.siteform { display: flex; gap: 8px; }
.siteform .pill { height: 36px; }
.confirm { display: flex; align-items: center; gap: 14px; border: 1px solid var(--line); border-radius: 10px; padding: 16px; }
.confirm img { height: 36px; max-width: 140px; object-fit: contain; }
.confirm .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.confirm .t span { color: var(--muted); font-size: 12.5px; }
.nameedit { font-size: 16px !important; font-weight: 600; }
.working { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12.5px; }

/* The look menu under the brand button: your own brand from its website, the workspace's brands, then every style */
.menu.lookmenu { max-height: min(640px, calc(100vh - 80px)); padding: 6px; }
.lookmenu .mh { display: flex; align-items: center; gap: 8px; padding: 8px 8px 6px; font-size: 12px; font-weight: 500; color: var(--muted); }
.ownsite { display: flex; flex-direction: column; padding: 2px 4px 6px; }
.ownsite .mh { color: var(--ink); font-size: 13px; padding: 6px 4px 8px; }
.ownsite .siteform .in { flex: 1; min-width: 0; height: 34px; }
.ownsite .siteform .pill { height: 34px; }
.lookmenu .themes { padding: 2px 6px 6px; }
.lookmenu .themes .nm { white-space: normal; overflow: visible; }

/* Learning a website's look: a sketch of the site that Tia's corners move over, then paint in the brand's colors */
.dlgbox.learnbox { width: min(560px, 100%); padding: 0; gap: 0; }
.learn { display: flex; flex-direction: column; }
.lsite { position: relative; margin: 16px 16px 0; border-radius: 12px; overflow: hidden; background: var(--paper); box-shadow: 0 0 0 1px var(--line); font-family: var(--sans); }
.lsite .lbar { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; background: var(--bg); box-shadow: 0 1px 0 var(--line); font-size: 12px; color: var(--muted); }
.lsite .lbar .fav { width: 14px; height: 14px; border-radius: 4px; background: var(--line-strong); flex: none; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.lsite .lbar .fav img { max-width: 100%; max-height: 100%; object-fit: contain; }
.lsite .lbar .host { min-width: 0; overflow-wrap: anywhere; }
.lpage { position: relative; display: flex; flex-direction: column; gap: 18px; padding: 16px 20px 22px; background: var(--paper); color: var(--ink); transition: background-color .38s var(--ease), color .38s var(--ease); }
.lnav { display: flex; align-items: center; gap: 14px; min-height: 26px; }
.llogo { height: 24px; min-width: 64px; max-width: 140px; display: flex; align-items: center; }
.llogo img { max-height: 24px; max-width: 140px; object-fit: contain; }
.llogo .ph { width: 64px; height: 12px; border-radius: 3px; background: var(--line-strong); }
.lnav .links { display: flex; gap: 10px; flex: 1; justify-content: flex-end; }
.lnav .links i, .lhero .ln i { display: block; height: 6px; border-radius: 3px; background: var(--line-strong); transition: background-color .38s var(--ease), opacity .38s var(--ease); }
.lnav .links i { width: 34px; }
.lbody { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; align-items: center; }
.lhero { display: flex; flex-direction: column; gap: 10px; }
.lh1 { margin: 0; font-size: 22px; line-height: 1.12; font-weight: 650; letter-spacing: -.02em; color: var(--ink); overflow-wrap: anywhere; transition: color .38s var(--ease); }
.lhero .ln { display: flex; flex-direction: column; gap: 6px; }
.lbtn { align-self: flex-start; height: 28px; padding: 0 14px; border-radius: 6px; background: var(--line-strong); color: transparent; display: inline-flex; align-items: center; font-size: 12px; font-weight: 600; transition: background-color .38s var(--ease), color .38s var(--ease), border-radius .38s var(--ease); }
.lform { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); transition: background-color .38s var(--ease), box-shadow .38s var(--ease), border-radius .38s var(--ease); }
.lform .fl { height: 26px; border-radius: 6px; background: var(--paper); box-shadow: inset 0 0 0 1px var(--line); transition: background-color .38s var(--ease), box-shadow .38s var(--ease), border-radius .38s var(--ease); }
.lform .lbtn { align-self: stretch; justify-content: center; }
.lcatch { position: absolute; left: 0; top: 0; width: 40px; height: 40px; pointer-events: none; transition: transform .38s var(--ease), width .38s var(--ease), height .38s var(--ease), opacity .28s var(--ease); }
.lcatch i { position: absolute; width: 12px; height: 12px; border: 0 solid var(--signal); }
.lcatch i:nth-child(1) { left: 0; top: 0; border-left-width: 2px; border-top-width: 2px; }
.lcatch i:nth-child(2) { right: 0; top: 0; border-right-width: 2px; border-top-width: 2px; }
.lcatch i:nth-child(3) { left: 0; bottom: 0; border-left-width: 2px; border-bottom-width: 2px; }
.lcatch i:nth-child(4) { right: 0; bottom: 0; border-right-width: 2px; border-bottom-width: 2px; }
.lscan { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--signal); opacity: .5; pointer-events: none; animation: lscan 2.4s var(--ease) infinite alternate; }
@keyframes lscan { from { transform: translateY(32px); } to { transform: translateY(var(--lscan-to, 220px)); } }
.learn.done .lscan, .learn.done .lcatch, .learn.real .lscan, .learn.real .lcatch { opacity: 0; }
/* The site's own home page, in a frame that runs nothing, drawn at desktop width and scaled to fit. */
.lreal { position: relative; overflow: hidden; background: #fff; aspect-ratio: 16 / 10; }
.lreal iframe { position: absolute; left: 0; top: 0; width: 1280px; height: 800px; border: 0; transform-origin: 0 0; pointer-events: none; background: #fff; }
.lreal img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
/* Painted: the sketch in the brand's own colors, fonts and corners */
.learn.painted .lpage { background: var(--brand-bg, var(--paper)); color: var(--brand-text, var(--ink)); font-family: var(--brand-font, var(--sans)); }
.learn.painted .lh1 { color: var(--brand-text, var(--ink)); font-family: var(--brand-head, var(--brand-font, var(--sans))); }
.learn.painted .lnav .links i, .learn.painted .lhero .ln i { background: var(--brand-muted, var(--brand-text, var(--line-strong))); opacity: .35; }
.learn.painted .lbtn { background: var(--brand-primary, var(--ink)); color: var(--brand-on-primary, var(--bg)); border-radius: var(--brand-btn-radius, 6px); }
.learn.painted .lform { background: var(--brand-surface, var(--brand-bg, var(--bg))); box-shadow: 0 0 0 1px var(--brand-line, var(--line)); border-radius: var(--brand-card-radius, 10px); }
.learn.painted .lform .fl { background: var(--brand-field, var(--brand-bg, var(--paper))); box-shadow: inset 0 0 0 var(--brand-bw, 1px) var(--brand-line, var(--line)); border-radius: var(--brand-radius, 6px); }
.llower { display: flex; flex-direction: column; gap: 14px; padding: 18px 20px 20px; }
.llower h2 { margin: 0; font-size: 17px; font-weight: 600; overflow-wrap: anywhere; }
.lsteps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.lsteps li { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--faint); transition: color .15s var(--ease); }
.lsteps li .dot { width: 18px; height: 18px; flex: none; display: flex; align-items: center; justify-content: center; }
.lsteps li .dot::before { content: ""; width: 6px; height: 6px; border-radius: 999px; background: var(--line-strong); }
.lsteps li.now { color: var(--ink); }
.lsteps li.now .dot::before { display: none; }
.lsteps li.ok { color: var(--body); }
.lsteps li.ok .dot { color: var(--signal); }
.lsteps li.ok .dot::before { display: none; }
.lsteps li { animation: lrise .28s var(--ease) both; }
@keyframes lrise { from { opacity: 0; transform: translateY(6px); } }
.lfound { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.lfound .chip { display: inline-flex; align-items: center; gap: 8px; min-height: 30px; padding: 4px 12px 4px 5px; border-radius: 999px; box-shadow: 0 0 0 1px var(--line); font-size: 12.5px; color: var(--body); }
.lfound .chip b { width: 20px; height: 20px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .08); flex: none; }
.lfound .chip .aa { font-size: 15px; color: var(--ink); line-height: 1; }
.llower .confirm { padding: 12px 14px; }
@media (max-width: 520px) { .lbody { grid-template-columns: minmax(0, 1fr); } .lform { display: none; } }
@media (prefers-reduced-motion: reduce) { .lcatch, .lpage, .lh1, .lbtn, .lform, .lform .fl, .lnav .links i, .lhero .ln i, .lsteps li { transition: none; animation: none; } .lscan { animation: none; display: none; } }

/* ── Form Studio, redesigned (docs/forms-redesign-plan.md Part B) ───────────────────────────────────────── */
/* The pages column: counts, each question with its type and a red star when required, On submission at the foot. */
.steps .sp .cnt { margin-inline-start: auto; padding-inline-start: 8px; font: 400 12px var(--sans); color: var(--faint); font-variant-numeric: tabular-nums; flex: none; }
.steps .sp .n { width: 18px; height: 18px; border-radius: 5px; background: var(--paper-deep); color: var(--muted); font: 500 11px var(--sans); }
.steps .pg.on .sp .n { background: var(--brand); color: var(--on-brand); }
.steps .pg.end .sp .n { background: transparent; color: var(--muted); }
.steps .sp .pw { min-width: 0; overflow-wrap: anywhere; }
.steps .fq { padding-left: 30px; gap: 8px; }
.steps .fq .qi { display: inline-flex; flex: none; color: var(--faint); }
.steps .fq .qw { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.steps .fq .req { flex: none; color: var(--rose); font-weight: 600; }
.steps .fq[aria-current="true"] { background: var(--paper-deep); box-shadow: inset 2px 0 0 var(--brand); }
.steps .fq.add { color: var(--faint); }
.steps .fq.add:hover { color: var(--ink); }
.subfoot { flex: none; display: flex; align-items: center; gap: 8px; min-height: 44px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); background: var(--bg); color: var(--ink); font-size: 13px; text-align: start; }
.subfoot:hover { background: var(--hover); }
.subfoot svg { flex: none; color: var(--muted); }
.subfoot .sfw { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.subfoot .cnt { flex: none; color: var(--faint); font-size: 12px; }
.subfoot[aria-pressed="true"] { background: var(--paper-deep); }

/* Above the form: the pages as steps, then the devices and Languages. */
.tools { flex: 1 1 auto; min-width: 0; }
.tsteps { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; min-width: 0; }
.tsteps .ts { height: 30px; max-width: 100%; display: inline-flex; align-items: center; gap: 7px; padding: 0 10px 0 6px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); font-size: 13px; }
.tsteps .ts:hover { color: var(--ink); background: var(--hover); }
.tsteps .ts .tn { width: 18px; height: 18px; border-radius: 999px; flex: none; display: inline-flex; align-items: center; justify-content: center; font: 500 11px var(--sans); box-shadow: inset 0 0 0 1px var(--line-strong); color: var(--muted); }
.tsteps .ts .tw { min-width: 0; overflow-wrap: anywhere; text-align: start; }
.tsteps .ts.done .tn { box-shadow: none; color: var(--signal); }
.tsteps .ts.on { background: var(--bg); color: var(--ink); font-weight: 500; box-shadow: var(--shadow-chip, 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .05)); }
.tsteps .ts.on .tn { background: var(--brand); color: var(--on-brand); box-shadow: none; }
.tsteps .ts.end .tn { box-shadow: inset 0 0 0 1px var(--line-strong); }
.langbtn { width: 30px; padding: 0; justify-content: center; }
.mid.inlogic > .bar, .mid.inlogic > .stepdock { display: none; }

/* The + between questions opens Add a question at that spot. */
#gaps { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
.gapline { position: absolute; height: 0; display: flex; justify-content: center; }
.gapline::before { content: ""; position: absolute; left: 0; right: 0; top: 0; border-top: 1px solid var(--line); opacity: 0; transition: opacity .15s var(--ease); }
.gapline:hover::before, .gapline:focus-within::before { opacity: 1; }
.gap { pointer-events: auto; position: relative; top: -11px; width: 22px; height: 22px; border-radius: 999px; border: 0; padding: 0; background: var(--bg); color: var(--muted); box-shadow: 0 0 0 1px var(--line-strong); display: inline-flex; align-items: center; justify-content: center; opacity: .55; transition: opacity .15s var(--ease); }
.gap:hover, .gap:focus-visible { opacity: 1; color: var(--ink); }

/* The picked question's bar, in words: its type (a menu), Move, Copy, Delete, Ask Tia. */
#fbar { border-radius: 8px; padding: 3px; gap: 2px; align-items: center; flex-wrap: nowrap; }
#fbar .fw { height: 28px; display: inline-flex; align-items: center; gap: 6px; padding: 0 9px; border: 0; border-radius: 6px; background: transparent; color: var(--bg); font-size: 12.5px; font-weight: 500; white-space: nowrap; }
#fbar button.fw:hover { background: rgb(255 255 255 / .16); }
#fbar .fw svg { flex: none; }
#seltag { visibility: hidden; }
#fbar .fsep { width: 1px; height: 16px; background: rgb(255 255 255 / .22); margin: 0 3px; flex: none; }
#fbar .ib { border-radius: 6px; }

/* Tia's changes: New (green) and Changed (ink) on the form, and the bar to undo or keep them. */
#marks { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
#marks .mark { position: absolute; border-radius: 10px; box-shadow: 0 0 0 2px var(--line-strong); }
#marks .mark.new { box-shadow: 0 0 0 2px var(--signal); background: color-mix(in srgb, var(--signal) 6%, transparent); }
#marks .mtag { position: absolute; top: -10px; right: 8px; height: 18px; padding: 0 6px; border-radius: 6px; background: var(--ink); color: var(--bg); font: 500 11px/18px var(--sans); }
#marks .mark.new .mtag { background: var(--signal); color: var(--on-brand); }
.tiabar { align-self: center; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 5px 5px 5px 14px; border-radius: 10px; background: var(--ink); color: var(--bg); font-size: 13px; box-shadow: 0 12px 28px -12px rgb(0 0 0 / .45); max-width: 100%; }
.tiabar span { min-width: 0; overflow-wrap: anywhere; margin-inline-end: 4px; }
.tiabar button { height: 28px; padding: 0 12px; border: 0; border-radius: 6px; font: inherit; font-weight: 500; }
.tiabar .tbu { background: rgb(255 255 255 / .14); color: var(--bg); }
.tiabar .tbu:hover { background: rgb(255 255 255 / .22); }
.tiabar .tbk { background: var(--bg); color: var(--ink); }
.chg { display: flex; flex-direction: column; border-radius: 10px; box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.chg .chr { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; font-size: 12.5px; color: var(--body); }
.chg .chr + .chr { border-top: 1px solid var(--line); }
.chg .chr i { display: inline-flex; flex: none; margin-top: 2px; color: var(--muted); }
.chg .chr.new i, .chg .chr.new .cw { color: var(--signal); }
.chg .cw { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.chg .ck { flex: none; color: var(--faint); font-size: 12px; }

/* Add a question: search, Describe it, groups of tiles, the keys. */
.adds.pop2 { border-radius: 12px; padding-top: 0; }
.addsq { flex: none; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; border-bottom: 1px solid var(--line); color: var(--faint); }
.addsq input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--ink); font: 13px var(--sans); }
.addsq input::placeholder { color: var(--faint); }
.adds kbd { min-width: 20px; height: 20px; padding: 0 5px; border-radius: 6px; box-shadow: 0 0 0 1px var(--line-strong); display: inline-flex; align-items: center; justify-content: center; font: 500 11px var(--sans); color: var(--muted); flex: none; }
.adesc { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; min-height: 44px; padding: 8px 12px; border: 0; border-bottom: 1px solid var(--line); background: transparent; text-align: start; color: var(--ink); font-size: 13px; }
.adesc:hover { background: var(--hover); }
.adesc .spark { display: inline-flex; flex: none; }
.adesc b { font-weight: 500; }
.adesc span:last-child { color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
.adds.pop2 .addlist.grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px 6px; padding: 4px 8px 10px; }
.addlist.grid .ag { padding: 10px 4px 4px; font-size: 12px; color: var(--muted); }
.addlist.grid button { flex-direction: row; justify-content: flex-start; align-items: center; gap: 10px; min-height: 38px; padding: 4px 6px; border-radius: 6px; background: transparent; box-shadow: none; text-align: start; font-size: 13px; color: var(--ink); }
.addlist.grid button:hover, .addlist.grid button.act { background: var(--hover); box-shadow: none; }
.addlist.grid button i { width: 26px; height: 26px; border-radius: 6px; background: var(--paper-deep); box-shadow: none; color: var(--body); }
.addlist.grid button.act i { background: var(--ink); color: var(--bg); }
.addlist.grid button i svg { width: 14px; height: 14px; }
.addlist .anone { grid-column: 1 / -1; margin: 0; padding: 16px 4px; color: var(--muted); font-size: 13px; }
.addfoot { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 8px 12px; border-top: 1px solid var(--line); color: var(--faint); font-size: 12px; }
.addfoot span { margin-inline-end: 6px; }
.addfoot button { margin-inline-start: auto; border: 0; background: transparent; padding: 0; color: var(--muted); font: 12px var(--sans); }
.addfoot button:hover { color: var(--ink); }
@container studio (max-width: 1100px) { .adds.pop2 .addlist.grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }

/* The panel: Question and Design as tabs, Chat at the right. */
.ptabs { gap: 2px; padding: 0 8px; }
.ptabs .pt { border-radius: 6px; font-size: 13px; }
.ptabs .pt:hover { color: var(--ink); }
.ptabs .pt[aria-selected="true"] { background: var(--paper-deep); color: var(--ink); font-weight: 500; }
.ptabs .pt .spark { display: inline-flex; }
.slbl { font-size: 12.5px; color: var(--muted); }
.stack { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.shead { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.lnk { border: 0; background: transparent; padding: 0; color: var(--ink); font: 500 12.5px var(--sans); }
.lnk:hover { text-decoration: underline; }
.qsec { gap: 12px; }
.qsec .row2 { grid-template-columns: minmax(0, 1fr) auto; }
.qsec .row2 .lbl { font-size: 12.5px; }
.tdd .ddl span { min-width: 0; overflow-wrap: anywhere; }
.tstatic { display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 4px 10px; border-radius: 8px; background: var(--paper); color: var(--ink); }
.tstatic svg { flex: none; color: var(--muted); }
.chs .chead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.chs .opts { gap: 6px; }
.chs .opt { gap: 6px; }
.chs .opt.drop { box-shadow: 0 -2px 0 var(--brand); }
.grip { width: 18px; height: 30px; flex: none; border: 0; padding: 0; border-radius: 6px; background: transparent; color: var(--faint); display: inline-flex; align-items: center; justify-content: center; cursor: grab; position: relative; }
.grip:hover { color: var(--ink); background: var(--hover); }
.addch { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 8px 0 24px; border: 0; border-radius: 6px; background: transparent; color: var(--body); font-size: 13px; }
.addch:hover { color: var(--ink); background: var(--hover); }
.fx { border-bottom: 1px solid var(--line); }
.frow { width: 100%; min-height: 44px; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border: 0; background: transparent; color: var(--ink); text-align: start; font-size: 13px; }
.frow:hover { background: var(--hover); }
.frow i { display: inline-flex; flex: none; color: var(--muted); }
.frow .fl { flex: none; font-weight: 500; }
.frow .fv { flex: 1; min-width: 0; text-align: end; color: var(--muted); overflow-wrap: anywhere; }
.frow .fc { display: inline-flex; flex: none; color: var(--faint); transform: rotate(-90deg); transition: transform .15s var(--ease); }
.frow[aria-expanded="true"] .fc { transform: none; }
.fbody { display: flex; flex-direction: column; }
.fbody > .sec:last-child, .fbody > .sec.qs:last-child { border-bottom: 0; }
.fbody > .row2, .fbody > .rulew, .fbody > div:not(.sec) { margin: 0 14px 10px; }
.rulew { margin: 0; font-size: 12.5px; color: var(--body); overflow-wrap: anywhere; }

/* The Design tab: Look and Layout as pictures, swatches, Corners. */
.lks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.lkt { min-width: 0; display: flex; flex-direction: column; border: 0; padding: 0; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); overflow: hidden; text-align: start; }
.lkt:hover { box-shadow: 0 0 0 1px var(--line-strong); }
.lkt[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--brand); }
.lkp { height: 48px; display: flex; align-items: center; justify-content: center; padding: 6px; }
.lkc { width: 100%; height: 100%; border-radius: 4px; display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 8px; }
.lkc i { display: block; height: 3px; width: 60%; border-radius: 2px; }
.lkc u { display: block; height: 7px; width: 46%; margin-top: 2px; }
.lkn { padding: 5px 8px 6px; font-size: 12px; color: var(--body); overflow-wrap: anywhere; }
.lays { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.lay { min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px 8px; border: 0; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--muted); font-size: 12px; }
.lay:hover { box-shadow: 0 0 0 1px var(--line-strong); color: var(--ink); }
.lay[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--brand); color: var(--ink); }
.lay .lt { overflow-wrap: anywhere; text-align: center; }
.lp { width: 34px; height: 28px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px var(--line-strong); display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 6px; }
.lp i { display: block; height: 2px; border-radius: 1px; background: var(--line-strong); }
.lp.one u { display: block; height: 4px; width: 40%; border-radius: 1px; background: currentColor; }
.lp.side { flex-direction: row; align-items: stretch; padding: 3px; gap: 4px; }
.lp.side b { width: 40%; border-radius: 2px; background: var(--paper-deep); }
.lp.side span { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
.swatches .swc { width: 24px; height: 24px; }
.swatches .swc.add { background: var(--bg); color: var(--muted); display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 0 0 1px var(--line-strong); }
.in.code { height: auto; padding: 8px 10px; font: 12px/1.5 var(--mono); resize: vertical; }

/* Logic as a map. */
.lmain { padding: 0; display: flex; flex-direction: column; }
.lgraph { max-width: none; width: 100%; align-items: stretch; min-height: 100%; }
.lhead { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-height: 52px; padding: 8px 16px; background: var(--bg); border-bottom: 1px solid var(--line); }
.lhead b { font-weight: 600; color: var(--ink); }
.lhead .lmeta { color: var(--muted); }
.lhead .pill.ghost { border-color: transparent; background: transparent; }
.lhead .pill.ghost:hover { background: var(--hover); }
.lcanvas { position: relative; display: flex; align-items: flex-start; gap: 48px; padding: 28px 24px 40px; min-width: max-content; }
.lcolm { position: relative; z-index: 1; width: 212px; flex: none; display: flex; flex-direction: column; gap: 28px; }
.lcolm.pages { gap: 32px; margin-right: 16px; }
.lcard { display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / .05); }
.lcard.on { box-shadow: 0 0 0 2px var(--brand); }
.lnode { min-height: 0; box-shadow: none; padding: 6px; border-radius: 8px; gap: 8px; align-items: flex-start; background: transparent; width: 100%; text-align: start; }
.lnode:hover { background: var(--hover); }
.lnode.static:hover { background: transparent; }
.lnode[aria-pressed="true"] { box-shadow: none; }
.lnode i { display: inline-flex; flex: none; margin-top: 1px; color: var(--muted); }
.lnode .lnm { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.lnode .lnm b { font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.lnode .lnm small { font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
.lrule { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; padding: 4px 8px; border: 0; border-radius: 6px; background: var(--paper); color: var(--body); font-size: 12px; text-align: start; width: 100%; }
button.lrule:hover { background: var(--paper-deep); }
.lrule.on { background: var(--brand); color: var(--on-brand); }
.lrule.never { opacity: .55; }
.lrule .lw { min-width: 0; overflow-wrap: anywhere; }
.lrule .lto { flex: none; max-width: 50%; display: inline-flex; align-items: center; gap: 4px; overflow-wrap: anywhere; text-align: end; }
.lrule .lto svg { flex: none; }
.ldead { display: flex; align-items: center; gap: 6px; margin: 0; padding: 2px 6px 4px; color: var(--rose); font-size: 12px; }
.ldead svg { flex: none; }
.lwires { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 0; overflow: visible; }
.lwires path { fill: none; stroke: var(--line-strong); stroke-width: 1.5; }
.lwires path.on { stroke: var(--ink); stroke-width: 2; }
.lwires path.dash { stroke-dasharray: 4 4; }
.sent { gap: 10px; }
.srow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.srow .dd { width: auto; flex: 0 1 auto; max-width: 100%; }
.sw0 { color: var(--muted); font-size: 13px; }
.sfix { font-weight: 500; color: var(--ink); overflow-wrap: anywhere; }
.lsent { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 36px; padding: 6px 10px; border: 0; border-radius: 8px; background: var(--paper); color: var(--ink); font-size: 13px; text-align: start; }
.lsent:hover { background: var(--paper-deep); }
.lsent span:first-child { min-width: 0; overflow-wrap: anywhere; }
.lsent svg { flex: none; transform: rotate(-90deg); color: var(--faint); }
.lpath { display: flex; align-items: flex-start; gap: 8px; margin: 0; color: var(--body); font-size: 13px; line-height: 1.45; }
.lpath svg { flex: none; margin-top: 3px; color: var(--muted); }
.lpath span { min-width: 0; overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .frow .fc, .gap, .gapline::before { transition: none; } }

@container studio (max-width: 900px) {
  /* One column that scrolls: the pages, the bar, the form in a box of its own height with Tia's bar under it, then the
     panel. Nothing sits over anything. */
  .app { flex-direction: column; height: 100%; overflow-y: auto; }
  .chat, .stage, .work, .mid { flex: none; }
  .chat, .chat.folded { width: auto; border-right: 0; border-bottom: 1px solid var(--line); }
  .chat.folded .chathead { justify-content: flex-start; padding: 0 12px; }
  .msgs { max-height: 40vh; }
  .bar { flex-wrap: wrap; height: auto; padding: 8px 12px; row-gap: 8px; }
  .work { flex-direction: column; }
  .navi { width: auto; border-right: 0; border-bottom: 1px solid var(--line); max-height: 220px; }
  .adds { width: auto; border-right: 0; border-bottom: 1px solid var(--line); max-height: 220px; }
  .canvas { flex: none; height: 70vh; min-height: 0; padding: 12px; }
  .panel, .thread { width: auto; flex: none; min-height: 50vh; border-left: 0; border-top: 1px solid var(--line); }
  .pscroll { overflow: visible; }
  .chat { min-height: 0; }
  .pagesec { flex: none; max-height: 260px; }
  .aibody { position: relative; inset: auto; height: 70vh; display: flex; flex-direction: column; }
  .aibody[hidden] { display: none; }
  .msgs { max-height: none; flex: 1; }
  .adds.pop2 { left: 8px; width: calc(100% - 16px); max-height: calc(70vh - 16px); }
  .canvas { flex-direction: column; justify-content: flex-start; }
  .logic { flex-direction: column; }
  .lside { width: auto; border-left: 0; border-top: 1px solid var(--line); }
}
@media (prefers-reduced-motion: reduce) { .chat, .frame { transition: none; } .live .sk span, .thread { animation: none; } }
`;

const SVG = (d, w = 16) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
/** The sparkle, AI's mark across the app (src/components/app/Ai.tsx). */
const SPARK = (w = 14) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M19 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>`;
const P = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  brush: '<path d="M9.06 11.9 17.6 3.4a2 2 0 0 1 2.9 2.9l-8.5 8.5"/><path d="M7 14a3 3 0 0 0-3 3c0 1.5-1 2-2 2 1 1.5 3 2 4 2a4 4 0 0 0 4-4 3 3 0 0 0-3-3z"/>',
  swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h13a4 4 0 0 1 4 4"/><path d="m17 20 4-4-4-4"/><path d="M21 16H8a4 4 0 0 1-4-4"/>',
  short: '<path d="M4 9h16M4 15h10"/>', long: '<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>', email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  qphone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', address: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  choice: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', checks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', dropdown: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m14 11 2 2 2-2"/>',
  yesno: '<path d="M20 6 9 17l-5-5"/>', ranking: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', rating: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  scale: '<path d="M4 18V12M9 18V8M14 18v-6M19 18V5"/>', number: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>', payment: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/>',
  date: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', file: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  signature: '<path d="M3 17c3-1 4-9 7-9s-1 9 2 9 3-4 5-4 2 3 4 3"/>', heading: '<path d="M6 4v16M18 4v16M6 12h12"/>', qtext: '<path d="M5 6h14M12 6v13"/>', divider: '<path d="M4 12h16"/>',
  back: '<path d="m15 18-6-6 6-6"/>', link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', cursor: '<path d="m4 4 7 17 2.5-7.5L21 11z"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>', layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  desk: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', tab: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>', restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  send: '<path d="M12 19V5M5 12l7-7 7 7"/>', minus: '<path d="M6 12h12"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', chev: '<path d="m6 9 6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  toggle: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="3"/>', face: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8M9 10h.01M15 10h.01"/>', thumb: '<path d="M7 11v9H4v-9zM7 11l4-7c1.4 0 2.2 1 2 2.4L12.5 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/>', pie: '<path d="M12 3v9h9a9 9 0 1 1-9-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', cart: '<path d="M3 4h2l2.4 11h10.2L20 8H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', mapi: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>', calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>', progress: '<rect x="3" y="10" width="18" height="4" rx="2"/><path d="M3 12h10"/>', play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>', quizi: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01"/>', review: '<path d="M9 5h10M9 12h10M9 19h10M4 5l1 1 2-2M4 12l1 1 2-2M4 19l1 1 2-2"/>', section: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  qname: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', company: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>', jobtitle: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', country: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>', birthday: '<path d="M4 21h16M5 21v-8h14v8M12 13V9M12 6v.01"/><path d="M5 17c2 0 2-1.5 3.5-1.5S10 17 12 17s2-1.5 3.5-1.5S17 17 19 17"/>', matrix: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>', likert: '<path d="M4 12h16"/><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', agree: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', nps: '<path d="M3 17h2v3H3zM8 14h2v6H8zM13 11h2v9h-2zM18 7h2v13h-2z"/>', slider: '<path d="M4 12h16"/><circle cx="14" cy="12" r="3"/>', currency: '<path d="M12 3v18M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H8"/>', percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>', datetime: '<rect x="3" y="5" width="12" height="12" rx="2"/><path d="M3 9h12M7 3v4M11 3v4"/><circle cx="17" cy="17" r="4"/><path d="M17 15.5V17l1 1"/>', month: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h10"/>', daterange: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 15h10M7 15l2-2M17 15l-2 2"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>', color: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h9"/>', hidden: '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c5 0 9 5 9 7 0 .9-.6 2.1-1.7 3.4M6.3 6.3C4.2 7.7 3 9.8 3 12c0 2 4 7 9 7 1.5 0 2.9-.4 4.1-1"/>', del: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  imgUp: '<path d="M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/><path d="m14 19.5 3-3 3 3"/><path d="M17 22v-5.5"/><circle cx="9" cy="9" r="2"/>', pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', clip2: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', dup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', parent: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/>',
  style: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 21 9.8C21 6 17 3 12 3z"/>', set: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  block: '<rect x="4" y="5" width="16" height="14" rx="2"/>', row: '<rect x="3" y="7" width="7" height="10" rx="1.5"/><rect x="14" y="7" width="7" height="10" rx="1.5"/>', col: '<rect x="6" y="3" width="12" height="7" rx="1.5"/><rect x="6" y="14" width="12" height="7" rx="1.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>', none: '<circle cx="12" cy="12" r="8"/><path d="m6.5 17.5 11-11"/>',
  al: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>', ac: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>', ar: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  js: '<path d="M4 4v16"/><rect x="8" y="7" width="6" height="10" rx="1"/>', jc: '<path d="M12 4v16"/><rect x="7" y="7" width="10" height="10" rx="1"/>', je: '<path d="M20 4v16"/><rect x="10" y="7" width="6" height="10" rx="1"/>', jb: '<path d="M4 4v16M20 4v16"/><rect x="8" y="7" width="3" height="10" rx="1"/><rect x="13" y="7" width="3" height="10" rx="1"/>',
  case0: '<path d="M4 18 8 6l4 12M5.5 14h5M15 18v-6a2.5 2.5 0 0 1 5 0v6M15 15h5"/>', caseU: '<path d="M3 18 7 6l4 12M4.5 14h5M14 18 17 6l4 12M15 14h5"/>', caseL: '<path d="M8 18v-5a2.5 2.5 0 0 1 5 0v5M8 15h5M16 9v9"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  warn: '<path d="M12 4 2.5 20h19L12 4zM12 10v4M12 17v.5"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-6 3-11 6"/>',
  grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  check: '<path d="m5 12 5 5 9-10"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>', stop: "", clip: '<path d="m21 11-8.6 8.6a5 5 0 0 1-7-7l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

/** The floating bar: its width before it's drawn, the room it takes above a pick, and its gap to the pick. */
const FBAR_GUESS = 360;
const FBAR_ROOM = 48;
const FBAR_GAP = 6;
/** Where the + under the last question of a page sits, below it. */
const GAP_BELOW = 12;
/** A text box's or a pick's kind (builder.ts TEXT_KINDS, PICK_KINDS) as the Add list's type, for its icon. */
const KIND_ICON = { text: "short", textarea: "long", email: "email", tel: "phone", url: "website", number: "number", radio: "choice", checkbox: "checks", select: "dropdown" };
/** Add a question: its widest, its gap to the column's edge, and its tiles per row (the arrow keys move by a row). */
const ADD_WIDTH = 600;
const ADD_EDGE = 12;
const ADD_COLS = 4;
/** The least height Add a question takes, scrolling inside, when the room by its spot is short. */
const ADD_MIN = 240;
/** The common types the Add menu opens on, in five groups (docs/forms-redesign-plan.md B5); search reaches all. */
const FEATURED = [
  ["Contact", ["name", "email", "phone", "company", "website", "jobtitle"]],
  ["Choice", ["choice", "checks", "dropdown", "rating", "pictures", "ranking"]],
  ["Text and numbers", ["short", "long", "number"]],
  ["Dates and meetings", ["meeting", "date", "time"]],
  ["More", ["file", "payment", "signature"]],
];
const ALL_TYPES = QGROUPS.reduce((n, [, xs]) => n + xs.length, 0);
/** A block's type, and a box's input type, as the Add list names its icon. */
const BLOCK_ICON = { list: "longlist", slots: "availability", grid: "matrix", result: "score", image: "picture", group: "group" };
const INPUT_ICON = { radio: "choice", email: "email", tel: "phone", number: "number", date: "date", time: "time", url: "website", range: "slider", month: "month", "datetime-local": "datetime", color: "color", file: "file" };
/** A new page's heading until its first question names it, and the longest page name. */
const NEW_PAGE = "New page";
/** The most choices one pasted list adds. */
const PASTE_MAX = 100;
const PAGE_NAME_MAX = 40;
/** How a team distributes meetings, in the words schedulers use (src/lib/router/types.ts METHODS). */
const METHOD_LABEL = { rr: "Round robin", weighted: "Weighted round robin", load: "Load balanced" };

export const STUDIO_HTML = `
<div class="app" id="app">
  <section class="chat" id="chat" aria-label="Pages">
    <div class="chathead"><span class="phtitle">Pages</span><div class="ptools" id="pageTools" role="toolbar" aria-label="Add page"></div></div>
    <div class="pagesec" id="pageSec"><div class="steps" id="stepBar" role="list" aria-label="Pages" hidden></div></div>
    <button type="button" class="subfoot" id="subFoot" hidden></button>
  </section>
  <section class="stage" aria-label="Form">
    <div class="work" id="work">
      <div class="mid" id="mid">
        <div class="bar" id="bar">
          <button class="pill" id="restartBtn" hidden>${SVG(P.restart, 14)}Restart</button>
          <div class="peekbar" id="peekBar" hidden><button class="pill" id="peekBack">${SVG(P.back, 14)}All templates</button><span class="peeknm" id="peekName"></span><button class="pill primary" id="peekUse">Use this template</button></div>
          <div class="tools" id="tools"><button class="pill" id="logicBack" hidden>${SVG(P.back, 14)}Back to form</button><button class="pill" id="addFieldBtn" aria-haspopup="true" aria-expanded="false" hidden>${SVG(P.plus, 14)}Add question</button><button class="pill" id="logicBtn" aria-pressed="false" hidden>Logic</button><div class="tsteps" id="topSteps" role="list" aria-label="Pages"></div></div>
          <span class="spacer"></span>
          <div class="grp" id="devGrp" role="group" aria-label="Device">
            <button class="ib" id="d-desk" data-tip="Desktop" aria-label="Desktop" aria-pressed="true">${SVG(P.desk)}</button>
            <button class="ib" id="d-phone" data-tip="Phone" aria-label="Phone" aria-pressed="false">${SVG(P.phone)}</button>
          </div>
          <button class="langbtn" id="langBtn" data-tip="Languages" aria-label="Languages" aria-haspopup="menu"></button>
        </div>
    <aside class="adds pop2" id="adds" role="dialog" aria-label="Add a question" hidden><label class="addsq">${SVG(P.search, 14)}<input id="addQ" placeholder="Search questions" aria-label="Search questions" autocomplete="off"><kbd>/</kbd></label><button type="button" class="adesc" id="addDescribe"><span class="spark" aria-hidden="true">${SPARK(15)}</span><b>Describe it</b><span>Tia writes the question and its choices</span></button><div class="addlist grid" id="addList" role="listbox" aria-label="Question types"></div><div class="addfoot"><kbd>${SVG(P.up, 11)}</kbd><kbd>${SVG(P.down, 11)}</kbd><span>to move</span><kbd>Enter</kbd><span>to add</span><button type="button" id="addAll"></button></div></aside>
      <div class="canvas" id="canvas">
        <div class="cstage" id="stage">
        <div class="asbar" id="asBar" role="group" aria-label="Preview as" hidden></div>
        <div class="frame" id="frame">
          <div id="host"></div>
          <div class="empty" id="empty" hidden><div class="wait" id="tplWait"><div class="sk" aria-hidden="true"><span style="width:55%;height:16px"></span><span style="width:80%"></span><span class="b2"></span><span style="width:30%"></span><span class="b2"></span><span class="bt2"></span></div><span id="emptyText">Your form shows here as Tia builds it</span></div><div class="tpls" id="tpls" hidden><div class="tplhead"><h2 id="tplTitle">Start from a template</h2><div class="tplact"><label class="tplq">${SVG(P.search, 14)}<input id="tplQ" type="search" placeholder="Search templates" aria-label="Search templates" autocomplete="off"></label><button class="pill" id="blankBtn">${SVG(P.plus, 13)}Start blank</button></div></div><div class="tplfam" id="tplFam" role="group" aria-label="Category"></div><div class="tplgrid" id="tplGrid"></div><div class="tplfoot"><button class="pill" id="tplMore" hidden>Show more</button></div></div></div>
          <div class="ov" id="hov" hidden><span id="hovtag"></span></div>
          <div class="ov" id="sel" hidden><span id="seltag"></span></div>
          <div class="dropl" id="dropl" hidden></div>
          <div id="gaps"></div>
          <div id="marks"></div>
          <div id="fbar" hidden></div>
        </div>
        </div>
      </div>
      <div class="logic" id="logicView" hidden><div class="lmain"><div class="lgraph" id="lgraph" role="list" aria-label="The form's flow"></div></div><aside class="lside" aria-label="Logic"><h3 id="ltitle"></h3><div class="lgbody" id="lbody"></div><div class="flow" id="flow" aria-label="Team meeting" hidden></div></aside></div>
      <div class="code" id="codeView" hidden>
        <div class="seg" role="group" aria-label="File"><button id="c-html" aria-pressed="true">HTML</button><button id="c-css" aria-pressed="false">Form CSS</button><button id="c-brand" aria-pressed="false">Brand CSS</button></div>
        <textarea id="codeText" spellcheck="false" aria-label="Code"></textarea>
        <div><button class="pill primary" id="codeApply">Apply</button></div>
      </div>
      <div class="stepdock" id="stepDock"><div class="tdock" id="tDock">
        <div class="tiabar" id="tiaBar" role="status" hidden><span id="tiaBarText"></span><button type="button" class="tbu" id="tiaUndo">Undo</button><button type="button" class="tbk" id="tiaKeep">Keep</button></div>
        <div class="lastline" id="lastLine" hidden><span class="llic" aria-hidden="true">${SVG(P.check, 13)}</span><span class="lltx" id="lastText"></span><button type="button" class="llopen" id="lastOpen">Open chat</button></div>
        <div class="about" id="about" hidden><span id="aboutText"></span><button type="button" id="aboutX" aria-label="Not about this element">${SVG(P.x, 12)}</button></div>
        <div class="chips" id="attached" hidden></div>
        <form class="askbox" id="askBox"><span class="tia" aria-hidden="true">${tiaSvg(18)}<span class="mdot" id="aiDot" hidden></span></span><input id="askIn" autocomplete="off" placeholder="Build with Tia: add questions, logic, design…" aria-label="Ask Tia"><button class="ib tipup" type="button" id="attachBtn" data-tip="Attach a picture, PDF or text file" aria-label="Attach a file">${SVG(P.clip, 16)}</button><input type="file" id="fileIn" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.csv,.md,.json,text/plain,text/csv,text/markdown" hidden><button class="pill" type="submit" id="send">${SVG(P.send, 14)}Ask</button></form>
      </div></div>
      </div>
      <section class="thread" id="thread" aria-label="Chat with Tia" hidden><div class="thhead"><span class="thtitle"><b id="thTitle"></b><small id="thWho"></small></span><button class="ib tipleft" type="button" id="thNew" data-tip="New chat" aria-label="New chat">${SVG(P.plus, 15)}</button><button class="ib tipleft" type="button" id="thHist" data-tip="Chats on this form" aria-label="Chats on this form" aria-pressed="false">${SVG(P.time, 15)}</button><button class="ib tipleft" type="button" id="thFold" data-tip="Close the chat" aria-label="Close the chat">${SVG(P.x, 14)}</button></div><div class="thlist" id="thList" role="list" aria-label="Chats on this form" hidden></div><div class="msgs" id="msgs" aria-live="polite"></div></section>
      <aside class="panel" id="panel" aria-label="Element" hidden>
        <div class="ptabs" role="tablist" aria-label="Panel"><button class="pt" type="button" role="tab" id="questionTab" aria-selected="true"><span id="selName"></span></button><button class="pt" type="button" role="tab" id="designBtn" aria-selected="false" aria-pressed="false">Design</button><button class="pt chattab" type="button" id="chatTab" aria-label="Chat with Tia"><span class="spark" aria-hidden="true">${SPARK(14)}</span>Chat</button></div>
        <div class="pscroll" id="pscroll"></div>
      </aside>
    </div>
  </section>
</div>
<div id="layer"></div>`;

export type StudioBrand = { id: string; name: string; site: string; logo: string | null; logos?: string[]; css: string; profile?: { industry: string; language: string; country: string; languages: string[] } | null };
export type StudioMeeting = { id: string; name: string; length: number; slug?: string; dynamic?: boolean; who?: string };
export type StudioChat = { id: string; name: string; state: "new" | "draft" | "live" | "changed"; brandId: string; formId: string; updatedAt?: string; brandCss?: string; body?: { html: string; css: string; after: unknown; turns: unknown[]; log: unknown[] } };
export type StudioSend = { id: string; kind: string; name: string; domain: string | null };
/** One chat about a form: who started it (by name, or You), when it last changed, its messages. */
export type StudioThread = { id: string; title: string; mine: boolean; byName: string; updatedAt?: string; messages: unknown[] };

/** A routing team as a Team meeting rule shows it: its members in round-robin order and how it distributes meetings. */
export type StudioTeam = { key: string; name: string; id?: string; method?: string; revision?: number; members?: { user: string; weight: number }[] };

export type StudioApi = {
  brands(): Promise<StudioBrand[]>;
  meetings(): Promise<StudioMeeting[]>;
  /** Whether the booking calendar wears the form's style (paid plans) or the plain calendar (Free). */
  calendarBrand?(): Promise<boolean>;
  /** What the plan doesn't have (docs/pricing.md): Add field's types ("signature", "payment") and "routing" → its plan's name and line. */
  planLocks?(): Promise<Record<string, { plan: string; line: string }>>;
  /** Routing's teams (a team key each) and people, for who takes a rule's meeting. */
  /** The workspace's booking pages ("https://tryclaritia.com/book/acme"), for the meeting's own page in the Ending. */
  bookBase?(): Promise<string>;
  routingFacts?(): Promise<{ teams: StudioTeam[]; people: { id: string; name: string }[] }>;
  /** Saves a team's distribution and members (Routing › Teams' own save). */
  saveTeam?(t: { id: string; name: string; method: string; revision: number; members: { user: string; weight: number }[] }): Promise<void>;
  /** A new team with no members yet; resolves to its key. */
  createTeam?(name: string): Promise<{ key: string }>;
  /** preview: the home page with its scripts out, for a frame that runs nothing; shot: its share picture. */
  /** The page an address shows, for the Ending's Redirect on the canvas. */
  page?(url: string): Promise<{ url: string; preview: string | null; shot: string | null }>;
  readSite(host: string): Promise<{ url: string; site: string; name: string; logo: string | null; logoUrl: string | null; logoSvg: string | null; preview?: string | null; shot?: string | null }>;
  scan(host: string): Promise<{ kitId: string }>;
  kit(id: string): Promise<{ name: string; logo: string | null; logoUrl: string | null; logoSvg: string | null; scanStatus: string | null } | null>;
  confirm(b: { url: string; name: string; logoUrl: string | null; logoSvg: string | null }): Promise<{ kitId: string }>;
  look(kitId: string, fresh: boolean): Promise<{ css: string; say: string; profile?: StudioBrand["profile"] }>;
  keepProfile(kitId: string, profile: NonNullable<StudioBrand["profile"]>): void;
  keepCss(kitId: string, css: string): void;
  deleteBrand(id: string): Promise<void>;
  /** Every chat, newest first, with or without its body. */
  chats(): Promise<StudioChat[]>;
  /** One chat with its body. */
  chat(id: string): Promise<StudioChat | null>;
  /** A published form that has no chat yet, as a chat (the forms from the Studio's first version). */
  fromForm(formId: string): Promise<StudioChat | null>;
  saveChat(c: StudioChat): Promise<void>;
  deleteChat(id: string): Promise<void>;
  /** brand: the chat's brand block (cached on the server); built: a change to a built form; files: attached to this message. */
  tia(turns: { role: "user" | "assistant"; content: string }[], onText: (all: string) => void, signal: AbortSignal, o?: { brand?: string; built?: boolean; files?: { name: string; type: string; data: string }[] }): Promise<{ text: string; cut: boolean }>;
  /** A meeting type's real open times (epoch ms starts) and its length, for the preview's calendar. */
  times(typeId: string): Promise<{ starts: number[]; length: number }>;
  /** The form's words in another language, in the same order. */
  translate(texts: string[], lang: string): Promise<string[]>;
  publish(p: { formId: string | null; name: string; html: string; css: string; brand: string; after: unknown; kitId: string; lang?: string; langs?: Record<string, string> }): Promise<{ formId: string; problem?: string }>;
  formUrl(id: string): string;
  openMeetings(): void;
  /** One meeting type, open in its panel (Edit routing). */
  openMeeting(id: string): void;
  /** Keep the form as a draft without publishing, for what needs its id (Send to, Follow-ups). */
  saveDraft(p: { formId: string | null; name: string; html: string; css: string; brand: string; after: unknown; kitId: string; lang?: string; langs?: Record<string, string> }): Promise<{ formId: string }>;
  /** Where the form's sends go besides Claritia: CRMs and webhooks. */
  sends(formId: string): Promise<StudioSend[]>;
  /** Connected tools a form can send to. */
  tools(): Promise<StudioSend[]>;
  addSend(formId: string, to: StudioSend | "webhook"): Promise<boolean>;
  removeSend(d: StudioSend): Promise<boolean>;
  /** This form's chats with Tia (166), newest first; null when the server doesn't keep them yet (they stay with the form). */
  threads?(chatId: string): Promise<StudioThread[] | null>;
  /** Saves one chat after an answer (made on its first save); throws with `missing` before 166. */
  saveThread?(chatId: string, t: { id: string; title: string; messages: unknown[] }): Promise<void>;
  deleteThread?(id: string): Promise<void>;
  /** Asks before a chat is deleted (the form stays). */
  confirmDeleteThread?(title: string): Promise<boolean>;
  /** Workflows that start on this form. */
  followUps(formId: string): Promise<{ id: string; name: string; status: string }[]>;
  newFollowUp(formId: string, when: "sent" | "not_booked"): void;
  /** Add to a list (list_forms, 157): the lists this form's fills join, every list, and changing one. */
  formLists(formId: string): Promise<{ id: string; name: string }[]>;
  allLists(): Promise<{ id: string; name: string }[]>;
  setFormList(listId: string, formId: string, on: boolean): Promise<void>;
  newList(): Promise<{ id: string; name: string } | null>;
  openWorkflow(id: string): void;
  /** The form's Salesforce Campaign (222): its link, the org's Campaigns, and linking one (null unlinks). */
  crmLink?(formId: string): Promise<{ source_id: string | null; link: { campaign_id: string; campaign_name: string } | null }>;
  crmCampaigns?(sourceId: string): Promise<{ id: string; name: string }[]>;
  setCrmCampaign?(sourceId: string, formId: string, c: { id: string; name: string } | null): Promise<boolean>;
  /** The people who take meetings, by name (the Team member field). */
  people?(): Promise<string[]>;
  /** The gallery's templates, most used first, and its families with labels. */
  templates(): Promise<{ list: StudioTemplate[]; families: { id: string; label: string }[] }>;
  /** A template's page as it will look in `css` (the chat's brand or style; else its own style), before it's made. */
  templatePage(id: string, css?: string): Promise<{ html: string; css: string; brand: string }>;
  /** Make a form from a template in a brand, a style, or the template's own style; its id. */
  useTemplate(id: string, look: { kitId?: string; theme?: string }): Promise<{ id: string; workflowError?: string }>;
  /** Open a form in the Studio. */
  openForm(id: string): void;
  /** The workspace's photos (Settings › Brand's library), newest first, with the widths each one has. */
  pictures?(): Promise<{ id: string; url: string; name: string; sizes: number[] }[]>;
  /** Upload a photo to the library: its address and widths. */
  uploadPicture?(file: File): Promise<{ url: string; sizes: number[] }>;
  /** The page's header draws the state, the form check and Publish (docs/form-ui-plan.md step 1). */
  onState?(s: StudioState): void;
  /** Where to start: a published form's chat, one chat, a new chat (New form), or the last one. */
  /** text: words to put in the message box of a new chat, unsent (the gallery's Describe your form). */
  start: { formId?: string; chatId?: string; fresh?: boolean; text?: string };
};

/** One thing the form check found, and where the owner fixes it (src/lib/studio/check.ts IssueGo). */
export type StudioIssue = { level: "error" | "warning"; text: string; go?: string };
/** What the header shows: the open chat and its form, whether it can publish, and the form check. */
export type StudioState = { ready: boolean; chatId: string; formId: string; name: string; state: "new" | "draft" | "live" | "changed"; canPublish: boolean; publishing: boolean; issues: StudioIssue[]; measured?: string[]; msg: string; previewing?: boolean; canPreview?: boolean; canUndo?: boolean; canRedo?: boolean; /** Logic is open (the page's header shows its tab picked). */ logic?: boolean; canLogic?: boolean };
/** What the header can ask of the Studio. */
export type StudioControl = {
  stop(): void;
  /** Publish once the form check passes: "blocked" when it found problems (they're in the state's issues). */
  publish(): Promise<"live" | "blocked" | "failed">;
  /** Take the owner to where a form check issue is fixed: On submission, Languages, Add, a page or a question. */
  go(where: string): void;
  /** Preview the form on the whole screen, or go back to the editor. */
  preview(): void;
  undo(): void;
  redo(): void;
  rename(name: string): void;
  /** Open Logic (the form's flow) or go back to the form: the page's header has Build and Logic as tabs. */
  logic(on: boolean): void;
};

/** What every page wears in the Studio before its brand: Claritia's own parts, as the form script draws them. */
export const PAGE_BASE = `${ACCESS_CSS}${PICK_CSS}${MEDIA_CSS}${ONE_CSS}.cl-edit [data-cl-step],.cl-edit [data-cl-thanks]{animation:none!important}.cl-edit select{cursor:pointer}.cl-bookframe{display:block;width:100%;height:640px;border:0;background:transparent;color-scheme:normal}.cl-ss{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(0,1.6fr) minmax(100px,.7fr);background:#fff;color:#171717;font:14px system-ui,sans-serif;border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.08),0 1px 3px rgba(0,0,0,.06);overflow:hidden;text-align:start}.cl-ss>div{padding:20px;min-width:0}.cl-ss-side{border-inline-end:1px solid rgba(0,0,0,.08);display:flex;flex-direction:column;gap:6px}.cl-ss-tool{display:flex;align-items:center;gap:6px;color:#525252;font-size:12px}.cl-ss-tool .cl-ss-ico,.cl-ss-tool svg{width:16px;height:16px;border-radius:4px;margin:0;flex:none}.cl-ss-av{width:40px;height:40px;border-radius:999px;background:#e5e5e5;margin:6px 0 2px}.cl-ss-side b{font-size:17px}.cl-ss-side p{margin:0;color:#525252;font-size:13px}.cl-ss-main{display:flex;flex-direction:column;gap:10px}.cl-ss-main>b{font-size:15px}.cl-ss-mo{color:#525252;font-size:13px}.cl-ss-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:12px}.cl-ss-grid i{font-style:normal;color:#a3a3a3;font-size:11px;padding-bottom:2px}.cl-ss-grid span{aspect-ratio:1;display:flex;align-items:center;justify-content:center;border-radius:999px;color:#a3a3a3}.cl-ss-grid span.on{color:#171717;font-weight:600;background:rgba(0,0,0,.05)}.cl-ss-grid span.pick{background:#171717;color:#fff}.cl-ss-times{display:flex;flex-direction:column;gap:6px;border-inline-start:1px solid rgba(0,0,0,.08)}.cl-ss-times small{color:#525252;font-size:12px;margin-bottom:2px}.cl-ss-times span{border-radius:8px;box-shadow:0 0 0 1px rgba(0,0,0,.14);padding:8px 6px;text-align:center;font-size:13px;font-weight:500}.cl-ss-note{grid-column:1/-1;padding:10px 20px!important;border-top:1px solid rgba(0,0,0,.08);background:#fafafa;color:#525252;font-size:12px;text-align:center}@container (max-width:620px){.cl-ss{grid-template-columns:1fr}.cl-ss-side,.cl-ss-times{border:0!important}}@media (max-width:620px){.cl-ss{grid-template-columns:1fr}.cl-ss-side,.cl-ss-times{border:0!important}}.cl-rdr{display:flex;flex-direction:column;min-height:560px;background:#fff;color:#171717;font:14px system-ui,sans-serif}.cl-rdr-bar{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(0,0,0,.08);background:#fafafa}.cl-rdr-url{flex:1;min-width:0;overflow-wrap:anywhere;color:#525252;font-size:13px}.cl-rdr-bar a{color:#086444;font-weight:500;text-decoration:none}.cl-rdr-win{position:relative;overflow:hidden;flex:1;min-height:360px}.cl-rdr-win iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;background:#fff}.cl-rdr-shot{display:block;width:100%;height:auto}.cl-rdr-msg{margin:auto;padding:48px 24px;text-align:center;color:#525252}.cl-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:96px;border-style:dashed!important;text-align:center;opacity:.85}.cl-bookph{border:1px dashed rgba(127,127,127,.6);border-radius:10px;padding:18px;text-align:center;font:500 12px system-ui,sans-serif;opacity:.7}.cl-divider{font:600 11px/1 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#7a7a7a;border-top:1px dashed rgba(127,127,127,.55);padding:10px 0 0;margin:20px 0 10px}.cl-edit [data-cl-if]{outline:1px dashed rgba(109,40,217,.55);outline-offset:3px}.cl-edit [data-cl-if]::before{content:attr(data-cl-if);display:block;width:max-content;max-width:100%;font:500 11px/1.7 system-ui,sans-serif;color:#6d28d9;background:rgba(109,40,217,.08);border-radius:4px;padding:0 6px;margin-bottom:6px;white-space:normal}.cl-block{display:flex;flex-direction:column;gap:8px}.cl-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cl-addr{display:flex;flex-direction:column;gap:8px}.cl-rate{display:flex;flex-wrap:wrap;gap:6px;font-size:26px;line-height:1;opacity:.6}.cl-ends{display:flex;justify-content:space-between;gap:12px;font-size:12px;opacity:.6}.cl-num{font-size:14px;border:1px solid currentColor;border-radius:8px;padding:8px 12px}.cl-sign{min-height:110px}.cl-calc{display:block;font-variant-numeric:tabular-nums}.cl-pay{display:flex;justify-content:space-between;gap:12px;align-items:baseline}.cl-pay b,.cl-res b{font-size:1.4em;font-variant-numeric:tabular-nums}.cl-res{display:flex;flex-direction:column;gap:4px}.cl-grid{width:100%;border-collapse:collapse}.cl-grid th,.cl-grid td{padding:6px;text-align:center}.cl-grid th:first-child,.cl-grid td:first-child{text-align:start}.cl-rank{margin:0;padding-inline-start:20px;display:flex;flex-direction:column;gap:6px}.cl-hid{font:500 11px/1.8 system-ui,sans-serif;opacity:.6;border:1px dashed currentColor;border-radius:6px;padding:0 8px;width:max-content}
.cl-consent{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.4;opacity:.85}.cl-consent input{margin:2px 0 0}
.cl-pick{display:flex;justify-content:space-between;align-items:center;gap:8px;opacity:.75}.cl-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}.cl-card{display:flex;flex-direction:column;gap:6px;padding:8px;height:auto}.cl-card img,.cl-ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;background:rgba(127,127,127,.15);display:block}.cl-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.cl-row>input{flex:1 1 120px;min-width:0}.cl-btn2{display:inline-flex;width:max-content;font:500 12px/1 system-ui,sans-serif;border:1px solid currentColor;border-radius:999px;padding:7px 12px;opacity:.7}.cl-qty{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;align-items:center}.cl-step{display:inline-flex;gap:12px;align-items:center;border:1px solid rgba(127,127,127,.5);border-radius:999px;padding:4px 12px}.cl-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.cl-chip{display:inline-flex;align-items:center;padding:6px 12px;height:auto;width:auto;border-radius:999px;border:1px solid rgba(127,127,127,.5);font-size:13px}.cl-map{height:160px;position:relative;background:repeating-linear-gradient(45deg,rgba(127,127,127,.08) 0 12px,rgba(127,127,127,.14) 12px 24px)}.cl-pin{position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-16px 0 0 -8px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#d93025}.cl-crop{width:160px;aspect-ratio:1;height:auto}.cl-media{border:1px dashed rgba(127,127,127,.6);border-radius:10px;padding:22px;text-align:center;font:500 12px system-ui,sans-serif;opacity:.7;overflow-wrap:anywhere}.cl-edit [data-cl-review]:empty::before{content:"Answer review: the answers show here before sending";display:block;font:500 12px system-ui,sans-serif;opacity:.6;border:1px dashed rgba(127,127,127,.6);border-radius:8px;padding:14px}.cl-edit .cl-section{outline:1px dashed rgba(127,127,127,.45);outline-offset:6px;border-radius:4px}
:host{all:initial;display:flex;flex-direction:column;flex:1 0 auto}*,*::before,*::after{box-sizing:border-box}[hidden]{display:none!important}.cl-root{flex:1 0 auto;min-height:560px;display:flex;flex-direction:column}.cl-root>*{flex:1 0 auto}
${CAL_CSS}
.cl-edit [data-k]{cursor:default}.cl-edit [contenteditable]{outline:none;cursor:text}`;

export function mountStudio(shell: ShadowRoot, api: StudioApi): StudioControl {
  const $ = (id) => shell.getElementById(id);
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "text") e.textContent = v;
      else if (k === "html") e.innerHTML = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  };
  const off = [];
  // Each way to show a brand's logo, best first (Studio.tsx's logosOf), and an <img> that moves to the next one when a
  // picture won't load, then gives up (hidden, or the brand's letter).
  const logoList = (b) => (b?.logos?.length ? b.logos : b?.logo ? [b.logo] : []);
  const tryLogo = (img, list, giveUp) => {
    let i = 0;
    const next = () => { if (i >= list.length) { img.onerror = null; giveUp?.(); return; } img.src = list[i++]; };
    img.onerror = next;
    next();
  };
  const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
  let alive = true;

  // ── State ─────────────────────────────────────────────────────────────────────────────────────────────
  let brands = [];
  let MEETINGS = [];
  // Paid plans book in the form's own style; Free gets the plain calendar.
  let CAL_BRAND = true;
  // Add field's types the plan doesn't have (signature, payment), with the plan's name and the line.
  let LOCKED = {};
  // The people who take meetings, for the Team member field.
  let PEOPLE = ["Anyone"];
  let chats = [];
  let cur = null;
  let loaded = false;
  const looking = new Set();
  const S = { state: "", open: new Set(), view: 0, hold: "", lang: "", translating: "", mode: "preview", device: "desk", sel: null, about: null, busy: false, ptab: "settings", scope: "class", nav: false, adds: true, file: "html", publishing: false, pubMsg: "", folds: new Set(), marks: null, addAt: null, addAll: false };
  const hist = {};
  const TG = { list: null, fams: [], fam: "all", q: "", n: 48, making: "" };
  // A template open for a look before it's used: its page in the canvas, in Preview, with nothing saved.
  let PK = null;
  const H = () => (hist[cur?.id || "-"] ||= { past: [], future: [] });
  // A form in one of the website's styles (src/lib/studio/styleCss.ts) has the style as its look, kept on its chat
  // (body.style, and body.styleCss once its CSS is edited), until a brand is picked.
  const styled = new WeakMap();
  const styleBrand = (c) => {
    const id = c?.body?.style;
    if (!id) return null;
    let b = styled.get(c);
    if (!b || b.style !== id) { b = { id: "", style: id, name: styleName(id), site: "", logo: null, css: c.body.styleCss ? readableCssText(c.body.styleCss) : styleCssById(id), profile: null, lookErr: "" }; styled.set(c, b); }
    return b;
  };
  const brandOf = (c) => brands.find((b) => b.id === c?.brandId) || styleBrand(c) || null;
  const blank = (brandId) => ({ id: uuid(), name: "New form", state: "new", brandId: brandId || "", formId: "", body: { html: "", css: "", after: { kind: "thanks", url: "", meeting: MEETINGS[0]?.id || "", routes: [] }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } });
  const body = () => cur.body;

  // Saved a second after the last change, and when the page closes.
  let saveT = 0;
  const dropped = new Set();
  function save(now) {
    if (!cur || dropped.has(cur.id) || PK) return;
    cur.updatedAt = new Date().toISOString();
    const c = cur;
    clearTimeout(saveT);
    const go = () => api.saveChat({ id: c.id, name: c.name, state: c.state, brandId: c.brandId, formId: c.formId, body: c.body }).catch(() => {});
    if (now) return go();
    saveT = setTimeout(go, 1000);
  }

  // ── The form's source tree ────────────────────────────────────────────────────────────────────────────
  let src = document.createElement("div");
  let kSeq = 0;
  const DROP = "script,iframe,frame,frameset,object,embed,link,meta,base,noscript,template,portal";
  function clean(html) {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    doc.body.querySelectorAll(DROP).forEach((n) => n.remove());
    doc.body.querySelectorAll("*").forEach((el) => {
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase(), v = a.value.trim().toLowerCase();
        if (n.startsWith("on") || n === "action" || n === "formaction" || n === "srcdoc" || (["href", "src", "xlink:href", "poster"].includes(n) && (/^(javascript|vbscript):/.test(v) || (v.startsWith("data:") && !v.startsWith("data:image/"))))) el.removeAttribute(a.name);
      }
      if (el.tagName === "FORM") el.setAttribute("novalidate", "");
    });
    return doc.body;
  }
  function setSource(html) { src = clean(html || ""); src.querySelectorAll("*").forEach((el) => el.setAttribute("data-k", String(++kSeq))); ensureIds(); }
  // Each question keeps its field id (data-cl-id) when it's renamed or Tia writes the page again, so past answers, the
  // CRM link and reports keep working (docs/studio-v2-plan.md 6.6).
  function ensureIds() {
    if (!cur) return;
    const ids = (cur.body.ids ||= {});
    const used = new Set([...src.querySelectorAll("[data-cl-id]")].map((e) => e.getAttribute("data-cl-id")));
    const groups = new Map();
    src.querySelectorAll("input[name],textarea[name],select[name]").forEach((el) => { if (el.type === "hidden" || el.type === "submit") return; if (!groups.has(el.name)) groups.set(el.name, []); groups.get(el.name).push(el); });
    src.querySelectorAll("[data-cl-field][data-cl-name]").forEach((el) => { const n = el.getAttribute("data-cl-name"); if (!groups.has(n)) groups.set(n, []); groups.get(n).push(el); });
    const make = (name) => { let base = name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "q"; if (!/^[a-z]/.test(base)) base = `q${base}`.slice(0, 20); let id = base; for (let i = 2; used.has(id); i++) id = `${base.slice(0, 18)}${i}`; return id; };
    for (const [name, els] of groups) {
      let id = els.map((e) => e.getAttribute("data-cl-id")).find((x) => /^[a-z][a-z0-9]{0,23}$/.test(x || ""));
      if (!id) { id = ids[name] && /^[a-z][a-z0-9]{0,23}$/.test(ids[name]) && !used.has(ids[name]) ? ids[name] : make(name); used.add(id); }
      els.forEach((e) => e.setAttribute("data-cl-id", id));
      ids[name] = id;
    }
  }
  function sourceHtml() { const c = src.cloneNode(true); c.querySelectorAll("[data-k]").forEach((e) => e.removeAttribute("data-k")); return c.innerHTML.trim(); }
  const byK = (k) => src.querySelector(`[data-k="${k}"]`);
  const built = () => !!src.firstElementChild;

  const IMPORT = /@import\s+(?:url\(\s*(["']?)([^"')]+)\1\s*\)|(["'])([^"']+)\3)[^;\n]*;?/gi;
  const fontsOn = new Set();
  function cssFor(css) {
    const out = String(css || "").replace(IMPORT, (_m, _a, u1, _b, u2) => {
      const u = (u1 || u2 || "").trim();
      if (/^https:\/\/fonts\.googleapis\.com\//.test(u) && !fontsOn.has(u)) { fontsOn.add(u); document.head.append(h("link", { rel: "stylesheet", href: u })); }
      return "";
    });
    return out.replace(/(^|[\s,{}])(?::root|html|body)(?=[\s,{:.\[])/g, "$1:host").replace(/expression\s*\(|javascript:|behavior\s*:|-moz-binding/gi, "x-blocked:").replace(/<\/?style[^>]*>/gi, "");
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────────────────
  const host = $("host");
  const root = host.attachShadow({ mode: "open" });
  const BASE = PAGE_BASE;
  /** The page's styles as every form wears them: Claritia's base, the brand's, the form's own, and the guard last. */
  const pageCss = (brand, form) => `${BASE}\n/* brand */\n${cssFor(guardCss(brand || ""))}\n/* form */\n${cssFor(guardCss(form || ""))}\n/* guard */\n${guardSheet(brand || "", form || "")}`;
  let stepAt = 0, done = false, coverOn = true;
  // One question at a time in Preview: each screen's page in Edit (oneMap), and the page Preview was opened on.
  let oneMap = [], previewFrom = null;
  function draw() {
    const has = built();
    // Nothing shows until a chat is open: a form that's still loading never flashes the templates.
    $("empty").hidden = has || !cur;
    host.hidden = !has;
    root.innerHTML = "";
    if (!has) { $("stepBar").hidden = true; $("stepDock").hidden = !cur || S.mode === "code" || S.mode === "preview"; chromeUi(); if (cur) { emptyUi(); void tplLoad(); } runCheck(); return overlay(); }
    const st = document.createElement("style");
    st.textContent = pageCss(PK ? PK.brand : brandOf(cur)?.css || S.hold, PK ? PK.css : body().css);
    const wrap = h("div", { class: S.mode === "edit" ? "cl-root cl-edit" : "cl-root" });
    // Another language shows as written (Preview only; Edit and Code work on the form's own language).
    const other = S.mode !== "edit" && S.lang && body().langs?.[S.lang];
    if (other) wrap.innerHTML = clean(other).innerHTML;
    else wrap.append(...[...src.cloneNode(true).childNodes]);
    const lang = other ? S.lang : mainLang();
    if (lang) { wrap.setAttribute("lang", lang); wrap.setAttribute("dir", isRtl(lang) ? "rtl" : "ltr"); }
    root.append(st, wrap);
    const logos = PK ? (PK.logo ? [PK.logo] : []) : logoList(brandOf(cur));
    wrap.querySelectorAll("img[data-cl-logo]").forEach((img) => { if (logos.length) tryLogo(img, logos, () => { img.hidden = true; }); else img.hidden = true; });
    // Claritia blocks, as the live form draws them (the form script fills them with its own inputs).
    wrap.querySelectorAll("[data-cl-field]").forEach((hd) => hd.replaceChildren(blockPreview(hd)));
    // The consent line every form shows where the law asks for it, as the live form draws it.
    const sendBtn = [...wrap.querySelectorAll("[type=submit]")].find((b) => !b.closest("[data-cl-thanks]"));
    if (sendBtn) consentSpot(sendBtn, wrap).before(h("label", { class: "check cl-consent" }, h("input", { type: "checkbox", tabindex: "-1" }), h("span", { text: DEFAULT_CONSENT })));
    if (S.mode === "edit") {
      // Each part shown only if an answer says so wears its condition in words.
      wrap.querySelectorAll("[data-cl-show-if]").forEach((el) => { if (!el.hasAttribute("data-cl-step")) el.setAttribute("data-cl-if", ifWords(el.getAttribute("data-cl-show-if"))); });
      // The booking spot, which the calendar fills after the send.
      wrap.querySelectorAll("[data-cl-book]").forEach((x) => (body().after?.kind === "meeting" ? x.replaceChildren(h("div", { class: "cl-bookph", text: "Booking calendar" })) : x.replaceChildren()));
      // All steps at once: a divider names each.
      if (S.view === "all") {
        stepsIn(wrap).forEach((st, i) => st.before(h("div", { class: "cl-divider", text: stepName(st, i) })));
        wrap.querySelector("[data-cl-thanks]")?.before(h("div", { class: "cl-divider", text: "Ending" }));
      }
    }
    run(wrap);
    // A Redirect ending has no page of its own: the Ending says where people go.
    if (S.mode === "edit" && S.view === "thanks" && body().after?.kind === "page") wrap.replaceChildren(redirectBox());
    stepUi();
    asUi();
    requestAnimationFrame(overlay);
    runCheck();
  }
  // Preview as (On submission with Routing): one chip per rule and Otherwise; the booking page shows what that lead
  // gets, and says so when an earlier rule catches them first.
  function asUi() {
    const bar = $("asBar"), a = body().after;
    const routes = S.mode === "edit" && S.view === "thanks" && a?.kind === "meeting" && (!a.tool || a.tool === "claritia") && isRouting(a) ? (a.routes || []).map(cleanRoute).filter(Boolean) : [];
    bar.hidden = !routes.length;
    if (!routes.length) return bar.replaceChildren();
    if (!(S.as >= -1 && S.as < routes.length)) S.as = 0;
    const qs = cleanPage(sourceHtml()).questions;
    const pick = (i) => { S.as = i; openRule = i; draw(); endUi(); };
    const chip = (i, text) => h("button", { class: `pill${S.as === i ? " on" : ""}`, "aria-pressed": String(S.as === i), text, onclick: () => pick(i) });
    const lead = S.as >= 0 ? sampleFor(routes[S.as], qs) : { values: {}, past: {} };
    const hit = routeIndex(routes, lead.values, qs, lead.past);
    const nameOf = (i) => `Rule ${i + 1}${routes[i].name ? `, ${routes[i].name},` : ""}`;
    const line = hit !== S.as ? (hit >= 0 ? `${nameOf(hit)} catches this lead first.` : "No rule catches this lead, so Otherwise books it.") : "";
    bar.replaceChildren(h("div", { class: "chips" }, h("span", { class: "w", text: "Preview as" }), ...routes.map((r, i) => chip(i, `${i + 1}. ${r.name || `Rule ${i + 1}`}`)), chip(-1, "Otherwise")), ...(line ? [h("p", { text: line })] : []));
  }
  const live = (k) => root.querySelector(`[data-k="${k}"]`);
  const BLOCK_NAMES = { file: "File upload", phone: "Phone", address: "Address", date: "Date", time: "Time", daterange: "Date range", rating: "Rating", signature: "Signature", country: "Country", calc: "Calculation", payment: "Payment", result: "Result", grid: "Grid", ranking: "Ranking", hidden: "Hidden value", list: "Searchable list", pictures: "Picture choice", group: "Repeating group", sum: "Points to spread", range: "Range slider", table: "Table input", slots: "Availability grid", products: "Product picker", amount: "Amount picker", duration: "Duration", rich: "Rich text", draw: "Drawing", location: "Current location", map: "Map pin", record: "Audio or video answer", crop: "Image with crop", image: "Image", video: "Video" };
  const listOf = (raw) => String(raw || "").split("|").map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf("::"); return i > 0 ? x.slice(i + 2) : x; });
  function blockPreview(hd) {
    const type = hd.getAttribute("data-cl-field");
    const label = hd.getAttribute("data-cl-label") || hd.getAttribute("data-cl-name") || BLOCK_NAMES[type] || "";
    const inp = (a) => h("input", { class: "field", tabindex: "-1", ...a });
    const box = h("div", { class: "cl-block" }, h("label", { class: "label", text: `${label}${hd.hasAttribute("data-cl-required") ? " *" : ""}` }));
    if (type === "file") box.append(h("div", { class: "field cl-drop", html: `${SVG(P.imgUp, 18)}<span>Drop a file or click to upload</span>` }));
    else if (type === "phone") box.append(inp({ type: "tel", placeholder: "+1 555 123 4567" }));
    else if (type === "date") box.append(inp({ type: "date" }));
    else if (type === "time") box.append(inp({ type: "time" }));
    else if (type === "daterange") box.append(h("div", { class: "cl-two" }, inp({ type: "date" }), inp({ type: "date" })));
    else if (type === "address") box.append(h("div", { class: "cl-addr" }, inp({ placeholder: "Street address" }), h("div", { class: "cl-two" }, inp({ placeholder: "City" }), inp({ placeholder: "Postcode" })), inp({ placeholder: "Country" })));
    else if (type === "country") box.append(inp({ placeholder: "Country" }));
    else if (type === "rating" && /^(faces|thumbs)$/.test(hd.getAttribute("data-cl-style") || "")) {
      const th = hd.getAttribute("data-cl-style") === "thumbs";
      box.append(h("div", { class: "cl-rate" }, ...(th ? [180, 0] : [0, 1, 2, 3, 4]).map((x) => h("span", { html: SVG(th ? P.thumb : P.face, 30), style: th && x ? "" : th ? "transform:rotate(180deg);display:inline-flex" : "display:inline-flex" }))));
    }
    else if (type === "rating") {
      const n = Math.min(10, Math.max(3, Number(hd.getAttribute("data-cl-scale")) || 5)); const nums = hd.getAttribute("data-cl-style") === "numbers";
      const low = nums && hd.hasAttribute("data-cl-zero") ? 0 : 1;
      box.append(h("div", { class: "cl-rate" }, ...Array.from({ length: n - low + 1 }, (_, i) => h("span", { class: nums ? "cl-num" : "", text: nums ? String(i + low) : "\u2605" }))));
      const lo = hd.getAttribute("data-cl-low"), hi = hd.getAttribute("data-cl-high");
      if (lo || hi) box.append(h("div", { class: "cl-ends" }, h("span", { text: lo || "" }), h("span", { text: hi || "" })));
    }
    else if (type === "signature") box.append(h("div", { class: "field cl-sign" }));
    else if (type === "calc") { if (hd.hasAttribute("data-cl-hide")) return S.mode === "edit" ? h("span", { class: "cl-hid", text: `${label} (worked out, not shown)` }) : h("span"); box.append(h("output", { class: "field cl-calc", "data-cl-num": hd.getAttribute("data-cl-name") || "", text: "—" })); }
    else if (type === "payment") return h("div", { class: "text cl-pay" }, h("span", { text: hd.getAttribute("data-cl-label") || "Total" }), h("b", { "data-cl-num": hd.getAttribute("data-cl-name") || "", text: "—" }));
    else if (type === "result") return h("div", { class: "card cl-res" }, h("span", { class: "label", text: hd.getAttribute("data-cl-label") || "Your result" }), h("b", { "data-cl-num": hd.getAttribute("data-cl-name") || "", text: "—" }));
    else if (type === "grid") { const cols = listOf(hd.getAttribute("data-cl-cols")); box.append(h("table", { class: "cl-grid" }, h("tr", {}, h("th", {}), ...cols.map((c) => h("th", { class: "label", text: c }))), ...listOf(hd.getAttribute("data-cl-rows")).map((r) => h("tr", {}, h("td", { class: "text", text: r }), ...cols.map(() => h("td", {}, h("input", { type: "radio", tabindex: "-1" }))))))); }
    else if (type === "ranking") box.append(h("ol", { class: "cl-rank" }, ...listOf(hd.getAttribute("data-cl-options")).map((o) => h("li", { class: "field", text: o }))));
    else if (type === "list") {
      const opts = listOf(hd.getAttribute("data-cl-options"));
      const by = hd.getAttribute("data-cl-by");
      box.append(h("div", { class: "field cl-pick" }, h("span", { text: by ? `Options follow ${by}` : hd.hasAttribute("data-cl-multi") ? "Choose any" : opts.length > 8 ? `Search ${opts.length} options` : "Choose one" }), h("span", { text: "\u25be" })));
    }
    else if (type === "pictures") { const imgs = String(hd.getAttribute("data-cl-images") || "").split("|"); box.append(h("div", { class: "cl-cards" }, ...listOf(hd.getAttribute("data-cl-options")).map((o, i) => h("div", { class: "field cl-card" }, /^https:\/\//.test(imgs[i] || "") ? h("img", { src: imgs[i], alt: "" }) : h("span", { class: "cl-ph" }), h("span", { text: o }))))); }
    else if (type === "group") { const fs = String(hd.getAttribute("data-cl-fields") || "").split("|").filter(Boolean).map((x) => x.split("::")[0]); box.append(h("div", { class: "cl-row" }, ...fs.map((x) => inp({ placeholder: x }))), h("span", { class: "cl-btn2", text: `+ ${hd.getAttribute("data-cl-add") || "Add another"}` })); }
    else if (type === "sum") { const t = hd.getAttribute("data-cl-total") || "100"; box.append(h("div", { class: "cl-qty" }, ...listOf(hd.getAttribute("data-cl-options")).flatMap((o) => [h("span", { class: "text", text: o }), inp({ placeholder: "0", style: "width:72px" })])), h("span", { class: "cl-ends", text: `${t} points left` })); }
    else if (type === "range") box.append(h("div", { class: "cl-two" }, inp({ value: hd.getAttribute("data-cl-min") || "0" }), inp({ value: hd.getAttribute("data-cl-max") || "100" })));
    else if (type === "table" || type === "slots") { const cols = listOf(hd.getAttribute("data-cl-cols")); box.append(h("table", { class: "cl-grid" }, h("tr", {}, h("th", {}), ...cols.map((c) => h("th", { class: "label", text: c }))), ...listOf(hd.getAttribute("data-cl-rows")).map((r) => h("tr", {}, h("td", { class: "text", text: r }), ...cols.map(() => h("td", {}, type === "slots" ? h("input", { type: "checkbox", tabindex: "-1" }) : inp({}))))))); }
    else if (type === "products") { const pr = String(hd.getAttribute("data-cl-prices") || "").split("|"); const cur = hd.getAttribute("data-cl-currency") || "USD"; const fmt = (n) => { try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(Number(n) || 0); } catch { return String(n); } }; box.append(h("div", { class: "cl-qty" }, ...listOf(hd.getAttribute("data-cl-options")).flatMap((o, i) => [h("span", { class: "text", text: `${o}  ${fmt(pr[i])}` }), h("span", { class: "cl-step" }, h("span", { text: "\u2212" }), h("b", { text: "0" }), h("span", { text: "+" }))]))); }
    else if (type === "amount") box.append(h("div", { class: "cl-chips" }, ...String(hd.getAttribute("data-cl-amounts") || "").split("|").filter(Boolean).map((a) => h("span", { class: "field cl-chip", text: a })), inp({ placeholder: "Other amount" })));
    else if (type === "duration") box.append(h("div", { class: "cl-two" }, inp({ placeholder: "Hours" }), inp({ placeholder: "Minutes" })));
    else if (type === "rich") box.append(h("div", { class: "cl-chips" }, ...["B", "I", "\u2022", "1.", "Link"].map((x) => h("span", { class: "cl-chip", text: x }))), h("textarea", { class: "field", rows: "4", tabindex: "-1" }));
    else if (type === "draw") box.append(h("div", { class: "field cl-sign", style: "min-height:180px" }));
    else if (type === "location") box.append(h("div", { class: "cl-row" }, inp({ placeholder: "City, address or coordinates" }), h("span", { class: "cl-btn2", text: "Use my location" })));
    else if (type === "map") box.append(h("div", { class: "field cl-map" }, h("span", { class: "cl-pin" })), h("span", { class: "cl-btn2", text: "Use my location" }));
    else if (type === "record") box.append(h("span", { class: "cl-btn2", text: "Start recording" }));
    else if (type === "crop") box.append(inp({ type: "file" }), h("div", { class: "field cl-crop" }));
    else if (type === "image") { const src = hd.getAttribute("data-cl-src") || ""; return /^https:\/\//.test(src) ? h("img", { src, alt: hd.getAttribute("data-cl-alt") || "", style: "max-width:100%;border-radius:8px" }) : h("div", { class: "cl-media", text: "Image: add its address in Settings" }); }
    else if (type === "video") { const src = hd.getAttribute("data-cl-src") || ""; return h("div", { class: "cl-media", text: src ? `Video: ${src}` : "Video: add a YouTube, Vimeo or Loom link in Settings" }); }
    else if (type === "hidden") return S.mode === "edit" ? h("span", { class: "cl-hid", text: `Hidden value: ${hd.getAttribute("data-cl-param") || hd.getAttribute("data-cl-name") || ""}` }) : h("span");
    return box;
  }

  // The form's own rules, the same contract the form script runs (src/lib/studio/runtime.ts).
  function values(w) { const v = {}; w.querySelectorAll("input[name],textarea[name],select[name]").forEach((el) => { const n = el.name; if (el.type === "radio") { if (el.checked) v[n] = el.value; else if (!(n in v)) v[n] = ""; } else if (el.type === "checkbox") { v[n] = v[n] || []; if (el.checked) v[n].push(el.value === "on" ? "yes" : el.value); } else v[n] = el.value.trim(); }); return v; }
  function holds(expr, v) { return expr.split(/\s+or\s+/i).some((p) => p.split(/\s+and\s+/i).every((c) => clause(c.trim(), v))); }
  function clause(c, v) {
    let m = /^([\w-]+)\s+(filled|empty)$/i.exec(c);
    if (m) { const x = v[m[1]]; const f = Array.isArray(x) ? x.length > 0 : !!x; return m[2].toLowerCase() === "filled" ? f : !f; }
    m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c);
    if (m) { const list = [...m[2].matchAll(/'([^']*)'|"([^"]*)"|([^,\s]+)/g)].map((y) => y[1] ?? y[2] ?? y[3]); const x = v[m[1]]; return Array.isArray(x) ? x.some((y) => list.includes(y)) : list.includes(x); }
    m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(\S+))$/.exec(c);
    if (!m) return true;
    const x = v[m[1]], val = m[3] ?? m[4] ?? m[5], list = Array.isArray(x) ? x : [x ?? ""];
    if (m[2] === "==") return list.includes(val);
    if (m[2] === "!=") return !list.includes(val);
    const n = Number(list[0]), t = Number(val);
    if (!Number.isFinite(n) || !Number.isFinite(t)) return false;
    return m[2] === ">" ? n > t : m[2] === "<" ? n < t : m[2] === ">=" ? n >= t : n <= t;
  }
  function run(w) {
    oneMap = S.mode !== "edit" ? splitOne(w) : [];
    if (oneMap.length) {
      oneKeys(w);
      if (previewFrom !== null) { const i = oneMap.indexOf(previewFrom); stepAt = i >= 0 ? i : 0; }
    }
    previewFrom = null;
    linkErrors(w);
    if (S.mode !== "edit") { shuffle(w); pickers(w); }
    const steps = [...w.querySelectorAll("[data-cl-step]")], thanks = w.querySelector("[data-cl-thanks]"), editing = S.mode === "edit";
    // The welcome screen and the photos (docs/forms-media-plan.md): Edit shows the screen picked, Preview runs them.
    const cover = w.querySelector("[data-cl-cover]"), page = pageBox(w);
    const single = () => w.querySelector("form[data-cl-media],.form-card[data-cl-media]");
    // Totals, payments and scores, worked out the way the live form and the server do; calcs join the answers by name.
    const nums = () => {
      if (!w.querySelector("[data-cl-num]")) return {};
      let n = {};
      try { n = pageNumbers(body().html, values(w)); } catch { n = {}; }
      w.querySelectorAll("[data-cl-num]").forEach((x) => { const k = x.getAttribute("data-cl-num"); if (n[k]) x.textContent = n[k].text; });
      return Object.fromEntries(Object.entries(n).map(([k, x]) => [k, x.value === null ? "" : String(x.value)]));
    };
    const apply = () => {
      const v = { ...values(w), ...nums() };
      w.querySelectorAll("[data-cl-show-if]").forEach((el) => { if (!el.hasAttribute("data-cl-step")) el.hidden = !editing && !holds(el.getAttribute("data-cl-show-if"), v); });
      const shown = steps.filter((s) => !s.hasAttribute("data-cl-show-if") || holds(s.getAttribute("data-cl-show-if"), v));
      if (stepAt >= steps.length) stepAt = 0;
      // Edit shows the step picked in the step bar (or all of them); Preview runs the form.
      const view = S.view;
      steps.forEach((s, i) => (s.hidden = editing ? !(view === "all" || view === i) : done || i !== stepAt));
      if (thanks) thanks.hidden = editing ? !(view === "all" || view === "thanks") : !done;
      // The thank-you takes the form's place, heading included, once sent and in Edit when the thank-you is picked.
      if (thanks && ((editing && view === "thanks") || (!editing && done))) for (const x of around(thanks, w)) x.hidden = true;
      const pos = shown.indexOf(steps[stepAt]);
      const p = steps.length ? (done ? 1 : (Math.max(0, pos) + 1) / Math.max(1, shown.length)) : done ? 1 : 0;
      w.querySelectorAll("[data-cl-progress]").forEach((el) => el.style.setProperty("--cl-progress", String(editing ? 0.5 : p)));
      // Answers in text show as typed in Preview; Edit keeps {first_name} so it can be changed.
      if (!editing) pipes(w, v);
      const onC = !!cover && (editing ? view === "cover" : coverOn && !done);
      if (cover && editing && view === "all") { cover.hidden = false; for (const x of page.children) x.removeAttribute("data-cl-behind-cover"); }
      else if (cover) showCover(page, cover, onC);
      showMedia(page, editing ? (view === "all" ? null : view === "cover" ? cover : view === "thanks" ? thanks : (steps[view] ?? single())) : onC ? cover : done ? thanks : (steps[stepAt] ?? single()));
      return shown;
    };
    const check = (scope) => {
      let ok = true; const seen = new Set();
      for (const el of scope.querySelectorAll("input[name],textarea[name],select[name]")) {
        if (el.closest("[hidden]") || seen.has(el.name)) continue; seen.add(el.name);
        const group = [...scope.querySelectorAll(`[name="${CSS.escape(el.name)}"]`)].filter((x) => !x.closest("[hidden]"));
        const filled = el.type === "radio" || el.type === "checkbox" ? group.some((x) => x.checked) : !!el.value.trim();
        const msg = group.some((x) => x.required) && !filled ? "Fill this in." : el.type === "email" && el.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value) ? "Enter a valid email." : limitMsg(el, group);
        group.forEach((x) => x.setAttribute("aria-invalid", msg ? "true" : "false"));
        const er = w.querySelector(`[data-cl-error-for="${CSS.escape(el.name)}"]`); if (er) er.textContent = msg;
        if (msg) ok = false;
      }
      return ok;
    };
    const move = (dir) => { const shown = apply(); let i = stepAt + dir; while (i >= 0 && i < steps.length && !shown.includes(steps[i])) i += dir; if (i >= 0 && i < steps.length) stepAt = i; w.setAttribute("data-cl-dir", dir < 0 ? "b" : "f"); apply(); };
    w.addEventListener("input", apply); w.addEventListener("change", apply);
    w.addEventListener("click", (e) => {
      if (editing) return;
      const t = e.target.closest?.("[data-cl-next],[data-cl-back],[data-cl-start],[type=submit]");
      if (!t) return;
      e.preventDefault();
      if (t.hasAttribute("data-cl-start")) { coverOn = false; apply(); stepUi(); return; }
      if (t.hasAttribute("data-cl-back")) return move(-1);
      if (t.hasAttribute("data-cl-next")) { if (check(steps[stepAt] || w)) move(1); return; }
      if (check(w)) { done = true; apply(); booking(w, values(w)); if (thanks?.hasAttribute("data-cl-confetti")) confetti(pageBox(w)); }
    });
    w.addEventListener("submit", (e) => e.preventDefault());
    apply();
    if (done && !editing) booking(w, values(w));
    // Edit shows the booking under the message, as visitors will see it.
    if (editing && S.view === "thanks" && body().after?.kind === "meeting" && w.querySelector("[data-cl-thanks] [data-cl-book]")) booking(w, {});
  }
  // After the send in the preview: the page, or a sample of the booking calendar for the meeting the answers pick.
  // Real open times per meeting type, read once a minute at most.
  const timesCache = new Map();
  let bookBaseCache = null;
  const bookBaseP = () => (bookBaseCache ||= api.bookBase ? api.bookBase().then((b) => { if (!b) bookBaseCache = null; return b; }, () => { bookBaseCache = null; return ""; }) : Promise.resolve(""));
  const timesFor = (id) => { const hit = timesCache.get(id); if (hit && Date.now() - hit.at < 60_000) return hit.p; const p = api.times(id).catch(() => null); timesCache.set(id, { at: Date.now(), p }); return p; };
  function booking(w, v) {
    const a0 = body().after;
    const spot0 = w.querySelector("[data-cl-book]") || w.querySelector("[data-cl-thanks]");
    // An outside scheduler opens in the form, as it will live.
    if (a0.kind === "meeting" && a0.tool && a0.tool !== "claritia" && spot0) {
      spot0.hidden = false;
      spot0.replaceChildren(!linkProblem(a0.tool, a0.link || "") ? h("iframe", { src: a0.link, title: "Book a meeting", style: "width:100%;min-height:640px;border:0", loading: "lazy" }) : schedSample(a0.tool));
      return;
    }
    if (a0.kind === "meeting" && spot0) return realCalendar(w, v, spot0);
    return sampleCalendar(w);
  }
  // An outside scheduler with no link yet: a sample of its booking page (the tool, a month with open days and times),
  // so the Ending shows what people will book on. It turns into the real page once the link is in.
  function schedSample(tool) {
    const x = SCHEDULERS.find((t) => t.value === tool);
    const now = new Date();
    const y = now.getFullYear(), mo = now.getMonth();
    const lead = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
    const cells = Array.from({ length: lead }, () => h("span"));
    let picked = false;
    for (let d = 1; d <= days; d++) {
      const wd = (lead + d - 1) % 7;
      const open = d > now.getDate() && wd > 0 && wd < 6;
      const pick = open && !picked;
      if (pick) picked = true;
      cells.push(h("span", { class: pick ? "on pick" : open ? "on" : "", text: String(d) }));
    }
    const month = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const label = x?.label && tool !== "link" ? x.label : "your scheduler";
    const toolRow = h("span", { class: "cl-ss-tool", html: `${logoImg(x?.domain || "").replace('class="logo"', 'class="cl-ss-ico"')}<span></span>` });
    toolRow.lastChild.textContent = tool === "link" ? "Your scheduler" : x?.label || "";
    return h("div", { class: "cl-ss", role: "img", "aria-label": `Sample of ${label}` },
      h("div", { class: "cl-ss-side" }, toolRow, h("span", { class: "cl-ss-av" }), h("b", { text: "Intro call" }), h("p", { text: "30 min" }), h("p", { text: "Video call" })),
      h("div", { class: "cl-ss-main" }, h("b", { text: "Pick a date and time" }), h("span", { class: "cl-ss-mo", text: month }), h("div", { class: "cl-ss-grid" }, ...["S", "M", "T", "W", "T", "F", "S"].map((d) => h("i", { text: d })), ...cells)),
      h("div", { class: "cl-ss-times" }, h("small", { text: "Times" }), ...["9:00", "9:30", "10:30", "11:00", "13:30", "15:00"].map((t) => h("span", { text: t }))),
      h("div", { class: "cl-ss-note", text: `Sample. Paste your ${label === "your scheduler" ? "scheduler's" : label} link in Book with` }));
  }
  // Claritia's calendar with the meeting type's real open times, in the brand's classes, as the live form draws it.
  const calBtn = (on) => (CAL_BRAND ? (on ? "btn" : "btn-secondary") : "");
  async function realCalendar(w, v, spot) {
    const a = body().after;
    // The same rows the live form runs; past fills aren't known in the preview, so those rows wait.
    const routes = isRouting(a) ? (a.routes || []).map(cleanRoute).filter(Boolean) : [];
    const qs0 = cleanPage(sourceHtml()).questions;
    // On submission: the lead picked in Preview as, run through every rule as a live lead would be.
    const as = S.mode === "edit" && S.view === "thanks" && routes.length ? (S.as >= 0 && routes[S.as] ? sampleFor(routes[S.as], qs0) : { values: {}, past: {} }) : null;
    const m = MEETINGS.find((x) => x.id === (as ? routeMeeting(routes, a.meeting, as.values, qs0, as.past) : routeMeeting(routes, a.meeting, v, qs0))) || MEETINGS[0];
    spot.hidden = false;
    if (!m) return spot.replaceChildren(h("p", { class: "text", text: "No meeting types yet." }));
    // The meeting's own booking page, as Meetings sets it (its words, lengths, questions, place, host and look), in
    // preview: everything works but Book. A Team meeting's rule that names a person books with them.
    const hit = routes.length ? routeIndex(routes, as ? as.values : v, qs0, as ? as.past : {}) : -1;
    const withUser = hit >= 0 && routes[hit].with?.kind === "user" ? routes[hit].with.id : "";
    const base = m.slug ? await bookBaseP() : "";
    if (!spot.isConnected) return;
    if (base) {
      const url = `${base}/${m.slug}?embed=1&preview=1${withUser ? `&host=${encodeURIComponent(withUser)}` : ""}`;
      const f = h("iframe", { class: "cl-bookframe", src: url, title: `${m.name}: booking page`, loading: "lazy", allow: "payment" });
      let origin = "";
      try { origin = new URL(base).origin; } catch {}
      const onMsg = (e) => { if (!f.isConnected) return removeEventListener("message", onMsg); if (e.source !== f.contentWindow || (e.origin !== origin && e.origin !== origin.replace("://", "://app."))) return; const d = e.data; if (d?.claritia === true && d.type === "book:height" && typeof d.height === "number") f.style.height = `${Math.max(320, Math.min(2400, Math.round(d.height)))}px`; };
      addEventListener("message", onMsg);
      return spot.replaceChildren(f);
    }
    spot.replaceChildren(h("p", { class: "text", text: "\u2026" }));
    const t = await timesFor(m.id);
    if (!spot.isConnected) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const fmt = (ms, o) => new Intl.DateTimeFormat(undefined, { timeZone: zone, ...o }).format(ms);
    const days = [];
    for (const s of t?.starts || []) { const k = fmt(s, { year: "numeric", month: "2-digit", day: "2-digit" }); let d = days.find((x) => x.k === k); if (!d) { if (days.length >= 14) continue; d = { k, starts: [] }; days.push(d); } d.starts.push(s); }
    // The same calendar the live form draws in a studio page (CAL_CSS), with the meeting's real open times.
    const cal = h("div", { class: CAL_BRAND ? "cl-cal" : "cl-cal cl-plain" }, h("div", { class: "cl-host" }, h("div", {}, h("b", { text: m.name }), h("small", { text: `${t?.length || m.length} min` }))));
    if (!days.length) { cal.append(h("p", { class: "text", text: t ? "No open times right now." : "Couldn't read the open times." })); return spot.replaceChildren(cal); }
    let pick = days[0], more = false;
    const dRow = h("div", { class: "cl-days", role: "group", "aria-label": "Day" }), tRow = h("div", { class: "cl-times", role: "group", "aria-label": "Times" }), moreBtn = h("button", { type: "button", class: "cl-link" });
    const drawDays = () => dRow.replaceChildren(...days.map((d) => h("button", { type: "button", class: `${calBtn(d === pick)} cl-day`, "aria-pressed": String(d === pick), onclick: () => { pick = d; more = false; drawDays(); drawTimes(); } }, h("small", { text: fmt(d.starts[0], { weekday: "short" }) }), h("strong", { text: fmt(d.starts[0], { month: "short", day: "numeric" }) }))));
    const drawTimes = () => {
      const shown = more ? pick.starts : pick.starts.slice(0, 9);
      tRow.replaceChildren(...shown.map((s) => h("button", { type: "button", class: `${calBtn(false)} cl-time`, text: fmt(s, { hour: "numeric", minute: "2-digit" }), onclick: () => cal.replaceChildren(h("h3", { class: CAL_BRAND ? "heading" : "", text: "You're booked" }), h("p", { class: CAL_BRAND ? "text" : "", text: `${fmt(s, { weekday: "long", month: "long", day: "numeric" })}, ${fmt(s, { hour: "numeric", minute: "2-digit" })}. Preview only: nothing was booked.` })) })));
      moreBtn.hidden = shown.length >= pick.starts.length;
      moreBtn.textContent = `${pick.starts.length - shown.length} more times`;
    };
    moreBtn.onclick = () => { more = true; drawTimes(); };
    drawDays(); drawTimes();
    cal.append(dRow, tRow, moreBtn, h("div", { class: "cl-zone" }, h("span", { text: `Times in ${zoneWords(zone)}` })));
    spot.replaceChildren(cal);
  }

  // After the send to a page: the preview says where it goes.
  function sampleCalendar(w) {
    const a = body().after;
    if (a.kind === "page") w.replaceChildren(redirectBox());
  }
  // Redirect: the page people land on, fetched by the server without its scripts and drawn in a frame that runs
  // nothing, at the device's width (docs/ending-plan.md Part 3). Kept per address while the Studio is open.
  const pageLooks = new Map();
  function redirectBox() {
    const url = body().after?.url || "";
    const box = h("div", { class: "cl-rdr" });
    if (!/^https?:\/\/\S+\.\S+/.test(url)) { box.append(h("p", { class: "cl-rdr-msg", text: "Add the page's address in Ending type" })); return box; }
    const bar = h("div", { class: "cl-rdr-bar" }, h("span", { class: "cl-rdr-url", text: url }), h("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: "Open" }));
    const win = h("div", { class: "cl-rdr-win" });
    box.append(bar, win);
    const show = (look) => {
      if (!box.isConnected && win.childNodes.length) return;
      win.replaceChildren();
      if (look?.preview) {
        const w0 = S.device === "phone" ? 390 : S.device === "tab" ? 768 : 1280;
        const f = h("iframe", { sandbox: "", referrerpolicy: "no-referrer", title: `The page at ${url}`, tabindex: "-1" });
        f.style.width = `${w0}px`; f.style.height = `${Math.round(w0 * 0.66)}px`;
        f.srcdoc = look.preview;
        win.append(f);
        const fit = () => { if (!win.clientWidth) return; const k = win.clientWidth / w0; f.style.transform = `scale(${k})`; win.style.height = `${Math.round(w0 * 0.66 * k)}px`; };
        new ResizeObserver(fit).observe(win);
        requestAnimationFrame(fit);
      } else if (look?.shot) win.append(h("img", { class: "cl-rdr-shot", src: look.shot, alt: "" }));
      else win.append(h("p", { class: "cl-rdr-msg", text: look ? "This page can't be shown here" : "…" }));
    };
    const hit = pageLooks.get(url);
    if (hit) { hit.then(show); return box; }
    show(null);
    if (!api.page) { show({}); return box; }
    const p = api.page(url).catch(() => ({ preview: null, shot: null }));
    pageLooks.set(url, p);
    p.then(show);
    return box;
  }


  // ── Edit on the form: hover tags, pick, type in place, the floating bar ─────────────────────────────────
  const NAMES = { H1: "Heading", H2: "Heading", H3: "Heading", H4: "Heading", P: "Text", SPAN: "Text", LABEL: "Label", BUTTON: "Button", INPUT: "Input", TEXTAREA: "Text box", SELECT: "Dropdown", IMG: "Logo", FORM: "Form", SECTION: "Step", DIV: "Box", I: "Fill", B: "Text", STRONG: "Text", EM: "Text", A: "Link", UL: "List", LI: "Item", FIELDSET: "Group", LEGEND: "Heading" };
  const nameOf = (el) => { if (!el) return ""; const qk = questionKind(el); if (qk) return qk; if (el.hasAttribute?.("data-cl-field")) return BLOCK_NAMES[el.getAttribute("data-cl-field")] || "Block"; if (el.matches?.("label.choice,label.check")) return "Choice"; if (el.hasAttribute?.("data-cl-step")) return "Page"; if (el.matches?.("label.choice span,label.check span")) return "Choice"; if (el.matches?.(CONTROLS)) { const q = qOf(el); const k = q && questionKind(q); if (k) return k; } if (el.hasAttribute?.("data-cl-thanks")) return "Thanks"; if (el.hasAttribute?.("data-cl-book")) return "Booking"; return NAMES[el.tagName] || "Box"; };
  // "Logo" → "logos", "Box" → "boxes", "Text" → "texts".
  const plural = (n) => { const w = String(n || "item").toLowerCase(); return /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`; };
  const leaf = (el) => el && !el.children.length && !["INPUT", "IMG", "TEXTAREA", "SELECT", "BR", "HR"].includes(el.tagName) && el.textContent.trim();
  const kOf = (e) => e.composedPath().find((n) => n instanceof Element && n.hasAttribute?.("data-k"));
  let editingK = null;
  // A screen's photo is drawn as the page runs (src/lib/studio/pageParts.ts), so it has no key of its own: it stands
  // for the screen showing, and picking it picks that screen's photo, never the page around it.
  const figOf = (e) => e.composedPath().find((n) => n instanceof Element && n.classList?.contains("cl-fig"));
  root.addEventListener("mousemove", (e) => {
    if (S.mode !== "edit") return;
    const fig = figOf(e);
    if (fig) { place($("hov"), isPhoto() ? null : fig, $("hovtag")); if (!isPhoto()) $("hovtag").textContent = "Photo"; return; }
    const el = kOf(e);
    place($("hov"), el && (el.getAttribute("data-k") !== S.sel || isPhoto()) ? el : null, $("hovtag"));
  });
  root.addEventListener("mouseleave", () => ($("hov").hidden = true));
  // In Edit a dropdown on the form is picked like anything else, so the browser's own list never opens.
  root.addEventListener("mousedown", (e) => { if (S.mode === "edit" && e.composedPath()[0]?.closest?.("select")) e.preventDefault(); }, true);
  root.addEventListener("click", (e) => {
    if (S.mode !== "edit") return;
    const fig = figOf(e);
    if (fig) {
      e.preventDefault(); e.stopPropagation();
      const scr = screenEl();
      if (scr?.getAttribute("data-k")) selectPhoto(scr.getAttribute("data-k"));
      return;
    }
    const el = kOf(e);
    if (!el || el.isContentEditable) return;
    e.preventDefault(); e.stopPropagation();
    const k = el.getAttribute("data-k");
    if (S.side === "ai") setSide("build");
    if (k === S.sel && leaf(el)) return typeIn(el);
    // A click inside a question picks the whole question first (docs/forms-redesign-plan.md B4); inside the picked
    // question it picks the part, and words type in place at once.
    const qk = questionKeyOf(k);
    if (qk && qk !== k) {
      const inside = S.sel && (S.sel === qk || byK(qk)?.contains(byK(S.sel)));
      if (!inside) return select(qk);
      select(k);
      if (leaf(el)) typeIn(live(k));
      return;
    }
    select(k);
  }, true);
  /** The key of the one question a part belongs to, or "" when it isn't inside a single question. */
  function questionKeyOf(k) {
    const sk = byK(k);
    if (!sk || namesIn(sk).size > 1) return "";
    const q = qOf(sk);
    if (!q || q === sk || !q.contains(sk) || namesIn(q).size !== 1) return "";
    return q.getAttribute("data-k") || "";
  }
  root.addEventListener("dblclick", (e) => { if (S.mode !== "edit") return; const el = kOf(e); if (el && leaf(el)) { e.preventDefault(); select(el.getAttribute("data-k")); typeIn(live(el.getAttribute("data-k"))); } }, true);
  function typeIn(el) {
    if (!el) return;
    editingK = el.getAttribute("data-k");
    const before = el.textContent;
    try { el.contentEditable = "plaintext-only"; } catch { el.contentEditable = "true"; }
    el.focus();
    try { const r = document.createRange(); r.selectNodeContents(el); const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r); } catch {}
    let ended = false;
    const end = (keep) => {
      if (ended) return; ended = true;
      el.removeEventListener("keydown", key); el.removeEventListener("blur", blur);
      el.contentEditable = "false"; editingK = null;
      const sk = byK(el.getAttribute("data-k"));
      const text = el.textContent.replace(/\s+/g, " ").trim();
      if (keep && sk && text && text !== before.trim()) { snap(); sk.textContent = text; commit(); } else draw();
    };
    const key = (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); end(true); } if (ev.key === "Escape") { ev.preventDefault(); el.textContent = before; end(false); } ev.stopPropagation(); };
    const blur = () => end(true);
    el.addEventListener("keydown", key); el.addEventListener("blur", blur);
  }
  function place(box, el, tag) {
    if (!el) { box.hidden = true; return null; }
    const f = $("frame").getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!r.width && !r.height) { box.hidden = true; return null; }
    Object.assign(box.style, { left: `${r.left - f.left}px`, top: `${r.top - f.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    // Named from the form's source, as the panel names it (the drawn copy can differ, a Claritia block for one).
    if (tag) { const k = el.getAttribute?.("data-k"); tag.textContent = nameOf((k && byK(k)) || el); }
    box.hidden = false;
    return { top: r.top - f.top, left: r.left - f.left, width: r.width, height: r.height };
  }
  // ── Tia's changes: New and Changed on the form until they're kept (docs/forms-redesign-plan.md B9) ─────────
  /** Each question on a page of HTML by its name: its words, its choices and whether it's required. */
  const questionsOfHtml = (html) => new Map(cleanPage(html).questions.filter((q) => q.type !== "hidden").map((q) => [q.name, { words: q.label || q.name, opts: (q.options || []).map((o) => o.label).join("|"), req: !!q.required }]));
  /** The questions a turn of Tia's added or changed, in the form's order. */
  function tiaChanges(beforeHtml, afterHtml) {
    const was = questionsOfHtml(beforeHtml);
    return [...questionsOfHtml(afterHtml)].flatMap(([name, q]) => {
      const a = was.get(name);
      if (!a) return [{ name, kind: "new", words: q.words }];
      const same = a.words === q.words && a.opts === q.opts && a.req === q.req;
      return same ? [] : [{ name, kind: "changed", words: q.words, was: a.words }];
    });
  }
  /** The marks go when the owner keeps Tia's changes, undoes them, or changes the form. */
  function clearMarks() { if (!S.marks) return; S.marks = null; marksUi(); }
  function marksUi() {
    const box = $("marks"); box.innerHTML = "";
    const list = S.marks?.list || [];
    $("tiaBar").hidden = !list.length;
    $("tiaBarText").textContent = list.length === 1 ? "Tia changed 1 question" : `Tia changed ${list.length} questions`;
    if (!list.length || S.mode === "code" || S.logic) return;
    list.forEach((m) => {
      const ctl = src.querySelector(`[name="${CSS.escape(m.name)}"]`);
      const k = ctl && qOf(ctl)?.getAttribute("data-k");
      const el = k && live(k);
      if (!el) return;
      const ring = h("div", { class: `mark ${m.kind}` }, h("span", { class: "mtag", text: m.kind === "new" ? "New" : "Changed" }));
      box.append(ring);
      place(ring, el);
    });
  }
  $("tiaKeep").onclick = () => clearMarks();
  // Undo puts the form back as it was before Tia's turn, as one step (with any tune the form check made after it).
  $("tiaUndo").onclick = () => {
    const from = S.marks?.from ?? 0;
    S.marks = null;
    while (H().past.length >= from && H().past.length) undo();
    marksUi();
  };

  function overlay() {
    // A timer or a resize can land after the Studio closed (another tab of the form's page).
    if (!alive) return;
    const el = S.mode === "edit" && S.sel ? (isPhoto() ? root.querySelector(".cl-fig") : live(S.sel)) : null;
    const box = place($("sel"), el, $("seltag"));
    const fb = $("fbar");
    marksUi();
    if (!box) { fb.hidden = true; gapsUi(); return; }
    fb.hidden = false;
    fb.innerHTML = "";
    const b = (tip, ic, fn) => h("button", { class: "ib", "data-tip": tip, "aria-label": tip, html: SVG(ic, 15), onclick: (e) => { e.stopPropagation(); fn(); } });
    if (isPhoto()) {
      $("seltag").textContent = "Photo";
      fb.append(b("Remove photo", P.del, del), h("button", { class: "ib", "data-tip": "Ask Tia about this", "aria-label": "Ask Tia about this", html: tiaSvg(16), onclick: (e) => { e.stopPropagation(); askAbout(); } }));
      fb.style.left = `${Math.max(0, Math.min(box.left + box.width - 66, $("frame").clientWidth - 66))}px`;
      fb.style.top = `${box.top > 62 ? box.top - 58 : box.top + 8}px`;
      gapsUi();
      return;
    }
    // The bar has words (docs/forms-redesign-plan.md B4): the question's type (a menu when it can change), Move, Copy,
    // Delete and Ask Tia.
    const kinds = kindsOf(byK(S.sel));
    const word = (id, label, html, fn, cls = "") => h("button", { class: `fw${cls}`, ...(id ? { id } : {}), "aria-label": label, html, onclick: (e) => { e.stopPropagation(); fn(e.currentTarget); } });
    const kindName = kinds ? [...TEXT_KINDS, ...PICK_KINDS].find(([v]) => v === kinds.now)?.[1] || nameOf(byK(S.sel)) : nameOf(byK(S.sel));
    const typeEl = kinds
      ? word("typeBtn", "Change field type", `${SVG(TI(KIND_ICON[kinds.now] || "short"), 14)}<span></span>${SVG(P.chev, 12)}`, (b) => typeChangeMenu(b), " fty")
      : h("span", { class: "fw fty static", html: `${SVG(P.block, 14)}<span></span>` });
    typeEl.querySelector("span").textContent = kindName;
    fb.append(typeEl, h("i", { class: "fsep" }), b("Move up", P.up, () => move(-1)), b("Move down", P.down, () => move(1)), b("Duplicate", P.dup, dup), b("Delete", P.del, del), h("i", { class: "fsep" }), word("", "Ask Tia about this", `<span class="spark" aria-hidden="true">${SPARK(14)}</span><span>Ask Tia</span>`, () => askAbout()));
    const w = fb.offsetWidth || FBAR_GUESS;
    fb.style.left = `${Math.max(0, Math.min(box.left, $("frame").clientWidth - w))}px`;
    fb.style.top = `${box.top > FBAR_ROOM ? box.top - FBAR_ROOM + FBAR_GAP : box.top + box.height + FBAR_GAP}px`;
    gapsUi();
  }
  /**
   * A + on the line under each question of the page in view (docs/forms-redesign-plan.md B4): it opens Add a question
   * right there. The questions are read from the drawn page, so the +s follow scrolling and the device.
   */
  function gapsUi() {
    const box = $("gaps");
    box.replaceChildren();
    if (S.mode !== "edit" || !built() || S.logic || PK || typeof S.view !== "number") return;
    const steps = stepsIn(src);
    const scope = steps[S.view] || (steps.length ? null : src.querySelector("form"));
    if (!scope) return;
    const qs = [...new Set([...scope.querySelectorAll(CONTROLS)].map(qOf).filter((q) => q && q !== src && !q.matches(SCREENS)))];
    const f = $("frame").getBoundingClientRect();
    qs.forEach((q, i) => {
      const lv = live(endOf(q).getAttribute("data-k")) || live(q.getAttribute("data-k"));
      const r = lv?.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return;
      const nextLv = qs[i + 1] && live(startOf(qs[i + 1]).getAttribute("data-k"));
      const nr = nextLv?.getBoundingClientRect();
      // Just under the question, or halfway to the next one when they sit close (never over the next one's words).
      const room = nr ? nr.top - r.bottom : Infinity;
      const y = room < GAP_BELOW * 2 ? r.bottom + Math.max(0, room) / 2 : r.bottom + GAP_BELOW;
      const btn = h("button", { type: "button", class: "gap", "data-gap": String(i), "aria-label": "Add a question here", "data-tip": "Add a question", html: SVG(P.plus, 12), onclick: (e) => { e.stopPropagation(); addsOpen(true, e.currentTarget, { after: endOf(q) }); } });
      const line = h("div", { class: "gapline" }, btn);
      Object.assign(line.style, { left: `${r.left - f.left}px`, width: `${r.width}px`, top: `${y - f.top}px` });
      box.append(line);
    });
  }
  /** Whether the pick is a screen's photo (S.photo holds the screen's key; any other pick ends it). */
  const isPhoto = () => !!S.photo && S.photo === S.sel;
  /** Pick a screen's photo: its settings on the right, Remove on the bar. */
  function selectPhoto(k) {
    S.sel = k; S.photo = k; S.design = false;
    $("hov").hidden = true;
    if (S.mode === "edit") { panel(); tree(); overlay(); }
  }
  function select(k) {
    S.sel = k;
    S.photo = "";
    if (k) S.design = false;
    // Picked in Layers inside another step: show that step.
    const el = byK(k);
    if (S.mode === "edit" && el && S.view !== "all") {
      const steps = stepsIn(src), st = steps.findIndex((x) => x.contains(el));
      const v = el.closest("[data-cl-cover]") ? "cover" : el.closest("[data-cl-thanks]") ? "thanks" : st >= 0 ? st : S.view;
      if (v !== S.view && (st >= 0 || v === "thanks" || v === "cover")) { S.view = v; draw(); }
    }
    if (S.mode === "edit") { panel(); tree(); overlay(); }
    $("hov").hidden = true;
  }
  function move(dir) { const el = byK(S.sel); if (!el) return; const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling; if (!sib) return toast(dir < 0 ? "Already first" : "Already last"); snap(); dir < 0 ? sib.before(el) : sib.after(el); commit(); }
  function dup() { const el = byK(S.sel); if (!el || el === src.firstElementChild) return; snap(); const c = el.cloneNode(true); [c, ...c.querySelectorAll("[data-k]")].forEach((x) => x.setAttribute("data-k", String(++kSeq))); if (c.id) c.id = `${c.id}-2`; c.querySelectorAll("[id]").forEach((x) => (x.id = `${x.id}-2`)); el.after(c); S.sel = c.getAttribute("data-k"); commit(); }
  function del() {
    if (isPhoto()) { const sc = byK(S.sel); if (!sc) return; snap(); for (const a of ["data-cl-media", "data-cl-sizes", "data-cl-layout", "data-cl-focus", "data-cl-alt"]) sc.removeAttribute(a); S.photo = ""; S.sel = null; commit(); toast("Photo removed. Undo with Cmd+Z."); return; }
    const el = byK(S.sel); if (!el || el === src.firstElementChild) return; snap(); const p = el.parentElement; el.remove(); S.sel = p && p !== src ? p.getAttribute("data-k") : null; commit(); toast("Deleted. Undo with Cmd+Z."); }
  function parent() { const el = byK(S.sel); const p = el?.parentElement; if (p && p !== src) select(p.getAttribute("data-k")); }
  function askAbout() {
    const el = byK(S.sel); if (!el) return;
    if (!el.id) { el.id = `el${S.sel}`; body().html = sourceHtml(); }
    S.about = isPhoto() ? { id: el.id, label: `the photo on ${el.hasAttribute("data-cl-cover") ? "the Welcome screen" : nameOf(el)} #${el.id}` } : { id: el.id, label: `${nameOf(el)}${leaf(el) ? `: ${el.textContent.trim().slice(0, 40)}` : ` #${el.id}`}` };
    setSide("ai"); aboutUi(); $("askIn").focus();
  }
  listen(document, "keydown", (e) => {
    if (!alive || S.mode !== "edit" || !S.sel || editingK) return;
    const t = e.composedPath()[0];
    if (t?.closest?.("input,textarea,[contenteditable]")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); del(); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); dup(); }
    else if (e.key === "Escape") { if (menuEl || $("brandDlg")) return; parent(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const el = byK(S.sel); const n = e.key === "ArrowDown" ? el?.nextElementSibling : el?.previousElementSibling; if (n) select(n.getAttribute("data-k")); }
    else if (e.key === "Enter" && leaf(byK(S.sel))) { e.preventDefault(); typeIn(live(S.sel)); }
  });
  listen(document, "keydown", (e) => { const mod = e.metaKey || e.ctrlKey; if (!alive || !mod || e.key.toLowerCase() !== "z") return; const t = e.composedPath()[0]; if (t?.closest?.("input,textarea,[contenteditable]")) return; if (!shell.host.isConnected) return; e.preventDefault(); e.shiftKey ? redo() : undo(); });
  $("canvas").addEventListener("scroll", () => { overlay(); $("hov").hidden = true; });
  // A click beside the form picks nothing: the panel shows the whole form's settings.
  $("canvas").addEventListener("click", (e) => { if (S.mode !== "edit" || !S.sel || e.target.closest?.("#host,#fbar,#sel")) return; S.sel = null; panel(); tree(); overlay(); });
  listen(window, "resize", () => overlay());

  // ── Steps (multi-page forms): pills to see one step at a time, the thank-you and all of them; tools to add,
  // copy, move and remove steps. Next and send buttons follow the order. ──────────────────────────────────────
  const stepsIn = (r) => [...r.querySelectorAll("[data-cl-step]")].filter((x) => !x.parentElement?.closest("[data-cl-thanks]"));
  const stepName = (st, i) => st.getAttribute("data-cl-page") || `Page ${i + 1}`;
  function ifWords(expr) {
    const qs = questions();
    const label = (n) => { const el = src.querySelector(`[name="${CSS.escape(n)}"]`); const lab = el?.id ? src.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null; return (lab?.textContent || n.replace(/[_-]+/g, " ")).trim(); };
    const opt = (n, v) => qs.find((q) => q.name === n)?.options.find((o) => o.value === v)?.label || v;
    return `Shown if ${String(expr).split(/\s+(and|or)\s+/i).map((c) => {
      if (/^(and|or)$/i.test(c)) return c.toLowerCase();
      let m = /^([\w-]+)\s+(filled|empty)$/i.exec(c.trim());
      if (m) return `${label(m[1])} is ${m[2].toLowerCase() === "filled" ? "answered" : "empty"}`;
      m = /^([\w-]+)\s+within\s+(\d+)\s+days$/i.exec(c.trim());
      if (m) return `${label(m[1])} is within the next ${m[2]} days`;
      m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c.trim());
      if (m) return `${label(m[1])} is ${[...m[2].matchAll(/'([^']*)'|"([^"]*)"/g)].map((y) => opt(m[1], y[1] ?? y[2])).join(" or ")}`;
      m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(\S+))$/.exec(c.trim());
      if (!m) return c;
      const v = m[3] ?? m[4] ?? m[5];
      const day = /^\d{4}-\d{2}-\d{2}$/.test(v);
      return `${label(m[1])} ${(day ? { ">": "is after", "<": "is before", ">=": "is on or after", "<=": "is on or before" } : {})[m[2]] || { "==": "is", "!=": "is not", ">": "is over", "<": "is under", ">=": "is at least", "<=": "is at most" }[m[2]]} ${opt(m[1], v)}`;
    }).join(" ")}`;
  }
  function stepUi() {
    const bar = $("stepBar");
    const steps = stepsIn(src), thanks = src.querySelector("[data-cl-thanks]");
    bar.hidden = !cur || !built() || S.mode === "code";
    // The Tia box sits under the form in every view but Code; the editing tools over it only while editing.
    $("stepDock").hidden = !cur || S.mode === "code";
    $("stepDock").hidden = $("stepDock").hidden || S.mode === "preview";
    chromeUi();
    $("designBtn").setAttribute("aria-pressed", String(!!S.design && S.mode === "edit"));
    if (bar.hidden) { $("pageTools").innerHTML = ""; return; }
    const editing = S.mode === "edit";
    const cover = src.querySelector("[data-cl-cover]");
    if (editing && ((typeof S.view === "number" && S.view >= Math.max(1, steps.length)) || (S.view === "cover" && !cover))) S.view = 0;
    bar.innerHTML = "";
    // Pages in the sidebar (Youform's blocks list): the welcome screen, each page, then the Ending. While editing, a
    // page drags to a new place, and its ⋯ renames, duplicates, copies, times or deletes it.
    const go = (v) => {
      if (editing && S.logic) { S.lsel = v; S.view = v; logicUi(); endUi(); stepUi(); }
      else if (editing) { S.view = v; S.sel = null; S.design = false; draw(); panel(); tree(); endUi(); }
      else { if (v === "thanks") done = true; else if (v === "cover") { done = false; coverOn = true; } else { done = false; coverOn = false; stepAt = oneMap.length ? Math.max(0, oneMap.indexOf(v)) : v; } draw(); }
    };
    const at = editing ? S.view : done ? "thanks" : coverOn && cover ? "cover" : oneMap.length ? (oneMap[stepAt] ?? 0) : stepAt;
    const count = (v) => { const sc = v === "cover" ? cover : v === "thanks" ? null : steps[v] || (steps.length ? null : src.querySelector("form")); return sc ? questionsIn(sc).length : 0; };
    const tab = (mark, text, v, menu, drag, cls = "") => {
      const on = at === v;
      const wrap = h("div", { class: `pg${on ? " on" : ""}${cls ? ` ${cls}` : ""}`, role: "listitem" });
      if (renaming === v && editing) {
        const i = h("input", { class: "in ren", value: text, "aria-label": "Page name" });
        const done2 = (keep) => { if (renaming !== v) return; renaming = null; if (keep) renameStep(v, i.value); else stepUi(); };
        i.addEventListener("keydown", (e) => { if (e.key === "Enter") done2(true); if (e.key === "Escape") done2(false); });
        i.addEventListener("blur", () => done2(true));
        wrap.append(i);
        requestAnimationFrame(() => { i.focus(); i.select(); });
        return wrap;
      }
      const n = count(v);
      wrap.append(h("button", { class: "sp", "aria-pressed": String(on), onclick: () => go(v), ondblclick: () => { if (editing && typeof v === "number") { renaming = v; stepUi(); } } }, h("span", { class: "n", ...(mark.startsWith("<") ? { html: mark } : { text: mark }) }), h("span", { class: "pw", text }), ...(n ? [h("span", { class: "cnt", "aria-label": `${n} ${n === 1 ? "question" : "questions"}`, text: String(n) })] : [])));
      if (editing && menu) wrap.append(h("button", { class: "ib pm", "aria-label": `${text} options`, "data-tip": "Options", "aria-haspopup": "menu", html: SVG(P.more, 14), onclick: (e) => openMenu(e.currentTarget, menu(), 200) }));
      if (editing && drag !== undefined) {
        wrap.setAttribute("draggable", "true");
        wrap.addEventListener("dragstart", (e) => { dragPage = drag; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", `page:${drag}`); } catch {} });
        wrap.addEventListener("dragend", () => { dragPage = null; bar.querySelectorAll(".drop").forEach((x) => x.classList.remove("drop")); });
        wrap.addEventListener("dragover", (e) => { if (dragPage === null || dragPage === drag) return; e.preventDefault(); wrap.classList.add("drop"); });
        wrap.addEventListener("dragleave", () => wrap.classList.remove("drop"));
        wrap.addEventListener("drop", (e) => { if (dragPage === null) return; e.preventDefault(); const from = dragPage; dragPage = null; moveStepTo(from, drag); });
      }
      return wrap;
    };
    const item = (ic, text, fn, off, danger) => { const b = h("button", { class: `mi small${danger ? " danger" : ""}`, role: "menuitem", disabled: off || null, html: `${SVG(ic, 15)}<span class="nm"></span>`, onclick: () => { closeMenu(); fn(); } }); b.querySelector(".nm").textContent = text; return b; };
    const pageMenu = (i) => () => [
      item(P.pen, "Rename", () => { renaming = i; stepUi(); }),
      item(P.dup, "Duplicate", () => dupStep(i)),
      item(P.clip2, "Copy", () => copyPage(i)),
      item(P.time, "Timer", () => requestAnimationFrame(() => { const b = bar.querySelectorAll(".pg .pm")[i + (cover ? 1 : 0)]; if (b) timerMenu(b, i); })),
      h("div", { class: "msep" }),
      item(P.del, "Delete", () => delStep(i), steps.length < 2, true),
    ];
    // Every row numbered in order, the Welcome screen and the Ending included; the page in view lists its questions.
    let n = 0;
    if (cover) bar.append(tab(String(++n), "Welcome", "cover", editing ? () => [item(P.del, "Delete", () => delCover(), false, true)] : null));
    if (cover && at === "cover") fieldRows(bar, cover, editing);
    if (steps.length) steps.forEach((st, i) => { bar.append(tab(String(++n), stepName(st, i), i, pageMenu(i), steps.length > 1 ? i : undefined)); if (at === i) fieldRows(bar, st, editing); });
    else { bar.append(tab(String(++n), "Page 1", 0, null)); if (at === 0) fieldRows(bar, null, editing); }
    if (thanks) bar.append(tab(SVG(P.check, 12), endKindName(), "thanks", null, undefined, "end"));
    if (thanks && at === "thanks") fieldRows(bar, thanks, editing);
    topSteps(cover, steps, thanks, at, go);
    subFootUi(go);
    pageTools();
    logicUi();
  }
  /**
   * The pages as steps above the form (docs/forms-redesign-plan.md B3): the ones before the page in view ticked, the
   * one in view black, the Ending last. A click opens that page, in Edit or in Preview.
   */
  function topSteps(cover, steps, thanks, at, go) {
    const box = $("topSteps");
    const all = [...(cover ? [["cover", "Welcome"]] : []), ...(steps.length ? steps.map((st, i) => [i, stepName(st, i)]) : [[0, "Page 1"]]), ...(thanks ? [["thanks", endKindName()]] : [])];
    const here = all.findIndex(([v]) => v === at);
    box.replaceChildren(...all.map(([v, name], i) => {
      const end = v === "thanks";
      const state = i === here ? "on" : i < here ? "done" : "next";
      const mark = state === "done" || end ? SVG(P.check, 11) : String(i + 1);
      const b = h("button", { type: "button", class: `ts ${state}${end ? " end" : ""}`, role: "listitem", "aria-current": state === "on" ? "step" : null, onclick: () => go(v) }, h("span", { class: "tn", ...(mark.startsWith("<") ? { html: mark } : { text: mark }) }), h("span", { class: "tw", text: name }));
      return b;
    }));
    box.hidden = all.length < 2;
  }
  /** On submission at the foot of the pages: what the send does, with its rule count. It opens the Ending. */
  function subFootUi(go) {
    const f = $("subFoot");
    f.hidden = S.mode !== "edit" || !built();
    if (f.hidden) return;
    const a = body().after;
    const n = a?.kind === "meeting" && isRouting(a) ? (a.routes || []).map(cleanRoute).filter(Boolean).length : 0;
    f.innerHTML = `${SVG(P.bolt, 14)}<span class="sfw">On submission</span><span class="cnt"></span>`;
    f.querySelector(".cnt").textContent = n ? `${n} ${n === 1 ? "rule" : "rules"}` : endKindName();
    f.setAttribute("aria-pressed", String(S.view === "thanks"));
    f.onclick = () => go("thanks");
  }
  /**
   * What shows around the canvas. The pages, Add field, Design, Logic, the panel and the devices wait for a form: the
   * templates get the whole width, with Start blank as their one way to begin without a template, and no bar over
   * them. Undo and redo are in the page's header (the state's canUndo and canRedo), so undoing back to the templates
   * can be redone.
   */
  function chromeUi() {
    const has = built();
    $("chat").hidden = !has;
    $("tools").hidden = S.mode !== "edit" || !has;
    $("panel").hidden = S.mode !== "edit" || !!S.logic || !has || S.side === "ai";
    $("devGrp").hidden = !has;
    $("bar").hidden = !has && !PK;
    if (has) return;
    // Logic or Design left on when the form went empty never comes back over the templates or a new form.
    S.logic = false; S.design = false;
    $("logicView").hidden = true;
    $("logicBtn").setAttribute("aria-pressed", "false");
    if (S.mode !== "code") $("canvas").hidden = false;
  }
  /**
   * The questions on the page in view, as rows under its own row: a click picks the question on the form (its
   * settings open on the right), and Add field opens the fields list. Only while editing, outside Logic.
   */
  function fieldRows(bar, st, editing) {
    if (!editing || S.logic) return;
    const scope = st || src.querySelector("form") || src.firstElementChild || src;
    const picked = S.sel ? byK(S.sel) : null;
    for (const q of questionsIn(scope)) {
      const k = q.getAttribute("data-k");
      if (!k) continue;
      const words = fieldWords(q) || questionKind(q) || nameIn(controlOf(q) || q) || "Question";
      const on = !!picked && (picked === q || q.contains(picked));
      const b = h("button", { class: "fq", type: "button", role: "listitem", "data-q": k, "aria-current": String(on), html: `<i class="qi">${SVG(TI(iconOf(q)), 13)}</i><span class="qw"></span>`, onclick: () => { select(k); requestAnimationFrame(() => { live(k)?.scrollIntoView?.({ block: "nearest" }); overlay(); }); } });
      b.querySelector(".qw").textContent = words;
      if (isRequired(q)) b.append(h("span", { class: "req", "aria-label": "Required", text: "*" }));
      bar.append(b);
    }
    bar.append(h("button", { class: "fq add", type: "button", role: "listitem", "data-adds": "", "aria-haspopup": "true", html: `${SVG(P.plus, 14)}<span>Add question</span>`, onclick: (e) => addsOpen($("adds").hidden, e.currentTarget) }));
  }
  /** A question's answer box (or block), and the questions of a page, once each. */
  const controlOf = (q) => (q.matches(CONTROLS) ? q : q.querySelector(CONTROLS));
  const questionsIn = (scope) => [...new Set([...scope.querySelectorAll(CONTROLS)].map(qOf).filter((q) => q && q !== src && !q.matches(SCREENS)))];
  /** The words a question asks with, as the pages list and the marks show them. */
  function fieldWords(q) {
    const c = controlOf(q);
    let asked = "";
    try { asked = (c && questionLabel(c, q)?.get()) || ""; } catch {}
    // Runs of spaces become one, and a required star at the end goes: "Your  name *" reads "Your name"; a star inside,
    // "5 * 3", stays. Try it at https://regex101.com/
    return String(asked || c?.getAttribute("data-cl-label") || c?.getAttribute("placeholder") || "").replace(/\s+/g, " ").replace(/\s*\*$/, "").trim();
  }
  const isRequired = (q) => { const c = controlOf(q); if (!c) return false; if (c.hasAttribute("data-cl-required")) return true; const n = nameIn(c); return [...src.querySelectorAll(`[name="${CSS.escape(n)}"]`)].some((x) => x.hasAttribute("required")); };
  /** A question's type as the Add list names its icon. */
  function iconOf(q) {
    const c = controlOf(q);
    if (!c) return "short";
    if (c.hasAttribute("data-cl-field")) { const t = c.getAttribute("data-cl-field"); return BLOCK_ICON[t] || t; }
    if (c.tagName === "SELECT") return "dropdown";
    if (c.tagName === "TEXTAREA") return "long";
    const many = q.querySelectorAll(`[name="${CSS.escape(nameIn(c))}"]`).length > 1;
    if (c.type === "checkbox") return many ? "checks" : "agree";
    return INPUT_ICON[c.type] || (c.getAttribute("data-cl-save") === "name" ? "name" : "short");
  }
  const endKindName = () => { const k = body().after?.kind; return k === "page" ? "Redirect" : k === "meeting" ? "Booking page" : "Thank-you page"; };
  let dragPage = null, renaming = null;
  /**
   * Add page: the Welcome screen (until there is one), a plain page, a payment page, the scheduling page (the Ending
   * books a meeting), or a page copied before.
   */
  function pageTools() {
    const box = $("pageTools");
    box.innerHTML = "";
    if (S.mode !== "edit") return;
    const item = (ic, text, fn) => { const b = h("button", { class: "mi small", role: "menuitem", html: `${SVG(ic, 15)}<span class="nm"></span>`, onclick: () => { closeMenu(); fn(); } }); b.querySelector(".nm").textContent = text; return b; };
    const b = h("button", { class: "ib tipleft", "data-add-page": "", "aria-label": "Add page", "data-tip": "Add page", "aria-haspopup": "menu", html: SVG(P.plus, 15) });
    b.onclick = () => { const copied = store.get("clr-studio-page", ""); openMenu(b, [
      ...(src.querySelector("[data-cl-cover]") ? [] : [item(P.rating, "Welcome screen", addCover)]),
      item(P.section, "Page", addPage),
      item(P.payment, "Payment page", addPaymentPage),
      item(P.cal, "Scheduling page", addSchedulingPage),
      ...(copied ? [h("div", { class: "msep" }), item(P.dup, "Paste the copied page", () => pastePage(copied))] : []),
    ], 220); };
    box.append(b);
  }
  /** A page's name: the one given (data-cl-page), else Page N. */
  function renameStep(i, name) {
    const st = stepsIn(src)[i]; if (!st) return;
    const v = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
    snap();
    if (v && v !== `Page ${i + 1}`) st.setAttribute("data-cl-page", v); else st.removeAttribute("data-cl-page");
    commit();
  }
  /** Copy: the page kept on this computer, to paste into this form or another one with Add page. */
  function copyPage(i) {
    const st = stepsIn(src)[i]; if (!st) return;
    const c = st.cloneNode(true);
    [c, ...c.querySelectorAll("[data-k]")].forEach((x) => x.removeAttribute("data-k"));
    store.set("clr-studio-page", c.outerHTML);
    toast("Page copied. Paste it from Add page.");
    pageTools();
  }
  function pastePage(html) {
    const steps = stepsIn(src);
    if (!steps.length) { addPage(); return pastePage(html); }
    const frag = clean(html);
    const st = frag.querySelector("[data-cl-step]");
    if (!st) return toast("The copied page can't be pasted");
    snap();
    const page = copyStep(st);
    const taken = allNames();
    page.querySelectorAll("[name]").forEach((x) => { const n = x.getAttribute("name"); if (taken.has(n)) { const m = uniqueName(n, taken); taken.add(m); page.querySelectorAll(`[name="${CSS.escape(n)}"]`).forEach((y) => y.setAttribute("name", m)); } });
    const i = typeof S.view === "number" && S.view < steps.length ? S.view : steps.length - 1;
    steps[i].after(page);
    normalizeSteps(); ensureIds();
    S.view = i + 1; commit();
    toast("Page pasted");
  }
  /** Payment page: a new page with the payment block on it. */
  function addPaymentPage() {
    addPage();
    if (typeof S.view !== "number") return;
    const st = stepsIn(src)[S.view]; if (!st) return;
    const head = st.querySelector("h1,h2,h3,.heading");
    if (head) head.textContent = "Payment";
    st.setAttribute("data-cl-page", "Payment");
    addQuestion("payment");
  }
  /** Scheduling page: the Ending books a meeting, and it opens. */
  function addSchedulingPage() {
    if (!MEETINGS.length && !body().after?.tool) { toast("Add a meeting type first"); return api.openMeetings(); }
    snap();
    bookSpot();
    body().after = { ...body().after, kind: "meeting", ...(body().after?.meeting ? {} : { meeting: MEETINGS[0]?.id || "" }) };
    changed();
    S.view = "thanks"; S.sel = null;
    draw(); panel(); stepUi(); endUi(); runCheck();
  }
  function delCover() { const c = src.querySelector("[data-cl-cover]"); if (!c) return; snap(); c.remove(); S.view = 0; commit(); }
  // Next on every step but the last, the send button on the last, no Back on the first.
  function normalizeSteps() {
    const steps = stepsIn(src);
    if (!steps.length) return;
    const sendBtn = [...src.querySelectorAll("[type=submit]")].find((b) => !b.closest("[data-cl-thanks]"));
    const sendText = (sendBtn?.textContent || "Send").trim();
    const nextText = (src.querySelector("[data-cl-next]")?.textContent || "Next").trim();
    const btnClass = (sendBtn || src.querySelector("[data-cl-next]"))?.getAttribute("class") || "btn";
    steps.forEach((st, i) => {
      const last = i === steps.length - 1;
      if (!last) st.querySelectorAll("[type=submit]").forEach((b) => { b.setAttribute("type", "button"); b.setAttribute("data-cl-next", ""); b.textContent = nextText; });
      if (!last && !st.querySelector("[data-cl-next]")) { const b = document.createElement("button"); b.type = "button"; b.className = btnClass; b.textContent = nextText; b.setAttribute("data-cl-next", ""); st.append(b); }
      if (last && !st.querySelector("[type=submit]")) {
        const n = st.querySelector("[data-cl-next]");
        if (n) { n.removeAttribute("data-cl-next"); n.setAttribute("type", "submit"); n.textContent = sendText; }
        else { const b = document.createElement("button"); b.type = "submit"; b.className = btnClass; b.textContent = sendText; st.append(b); }
      }
      if (last) st.querySelectorAll("[data-cl-next]").forEach((b) => b.remove());
      if (i === 0) st.querySelectorAll("[data-cl-back]").forEach((b) => b.remove());
    });
    src.querySelectorAll("*:not([data-k])").forEach((el) => el.setAttribute("data-k", String(++kSeq)));
  }
  const copyStep = (st) => { const c = st.cloneNode(true); const n = Date.now().toString(36).slice(-4); [c, ...c.querySelectorAll("[id]")].forEach((x) => x.id && (x.id = `${x.id}-${n}`)); c.querySelectorAll("[for]").forEach((x) => x.setAttribute("for", `${x.getAttribute("for")}-${n}`)); c.querySelectorAll("[name]").forEach((x) => x.setAttribute("name", `${x.getAttribute("name")}_${n}`)); c.querySelectorAll("[data-cl-error-for]").forEach((x) => x.setAttribute("data-cl-error-for", `${x.getAttribute("data-cl-error-for")}_${n}`)); c.querySelectorAll("[data-cl-id]").forEach((x) => x.removeAttribute("data-cl-id")); [c, ...c.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq))); return c; };
  /**
   * Add page: a page after the one in view (or the last). A one-page form becomes pages first: what it asks is page 1,
   * and the send button moves to the new last page.
   */
  function addPage() {
    if (!built()) return;
    const steps = stepsIn(src);
    if (steps.length) return addStep(typeof S.view === "number" && S.view < steps.length ? S.view : steps.length - 1);
    const form = src.querySelector("form");
    if (!form) return toast("This form has no fields to split into pages");
    snap();
    const st = document.createElement("section"); st.setAttribute("data-cl-step", ""); st.id = "s1";
    const thanks = [...form.children].find((x) => x.matches("[data-cl-thanks]"));
    for (const ch of [...form.childNodes]) if (!(ch.nodeType === 1 && ch.matches('[data-cl-thanks],[data-cl-field="hidden"]'))) st.append(ch);
    if (thanks) thanks.before(st); else form.append(st);
    if (!/\[data-cl-step\]\s*\{/.test(body().css || "")) body().css = `${body().css || ""}\n[data-cl-step]{display:flex;flex-direction:column;gap:22px}`;
    normalizeSteps(); ensureIds();
    addStep(0, true);
  }
  function addStep(i, snapped) {
    const st = stepsIn(src)[i]; if (!st) return;
    if (!snapped) snap();
    const c = st.cloneNode(false); c.removeAttribute("data-cl-show-if"); c.removeAttribute("data-k"); c.removeAttribute("data-cl-own"); c.id = `step${Date.now().toString(36).slice(-4)}`;
    const head = st.querySelector("h1,h2,h3,.heading");
    c.append(head ? Object.assign(head.cloneNode(false), { textContent: NEW_PAGE }) : Object.assign(document.createElement("h2"), { textContent: NEW_PAGE }));
    const nav = [...st.querySelectorAll("[data-cl-back],[data-cl-next],[type=submit]")].at(-1)?.parentElement;
    if (nav && nav !== st) { const row = nav.cloneNode(true); row.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); c.append(row); }
    else { const back = st.querySelector("[data-cl-back]"); if (back) c.append(back.cloneNode(true)); }
    st.after(c);
    normalizeSteps(); ensureIds();
    S.view = i + 1; commit();
  }
  /** A page's timer: it moves on by itself when the time is up. */
  function timerMenu(anchor, i) {
    const st = stepsIn(src)[i];
    const secs = Number(st?.getAttribute("data-cl-timer")) || 0;
    openMenu(anchor, [[0, "No timer"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"], [600, "10 minutes"]].map(([n, t]) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(n === secs), text: t, onclick: () => { closeMenu(); snap(); if (n) st.setAttribute("data-cl-timer", String(n)); else st.removeAttribute("data-cl-timer"); commit(); } })), 180);
  }
  /** Drag a page onto another: it takes that page's place. */
  function moveStepTo(i, j) {
    const steps = stepsIn(src), st = steps[i], other = steps[j];
    if (!st || !other || i === j) return;
    snap();
    if (i < j) other.after(st); else other.before(st);
    normalizeSteps();
    S.view = j; commit();
  }
  function dupStep(i) { const st = stepsIn(src)[i]; if (!st) return; snap(); st.after(copyStep(st)); normalizeSteps(); ensureIds(); S.view = i + 1; commit(); }
  function moveStep(i, dir) { const steps = stepsIn(src), st = steps[i], other = steps[i + dir]; if (!st || !other) return; snap(); dir < 0 ? other.before(st) : other.after(st); normalizeSteps(); S.view = i + dir; commit(); }
  function delStep(i) { const steps = stepsIn(src); if (steps.length < 2) return; snap(); steps[i].remove(); normalizeSteps(); S.view = Math.max(0, i - 1); commit(); toast("Step deleted. Undo with Cmd+Z."); }

  // ── Layers ────────────────────────────────────────────────────────────────────────────────────────────
  // No Layers: the form is edited on the canvas itself. The pages list marks the picked question.
  function tree() {
    const sel = S.sel ? byK(S.sel) : null;
    $("stepBar").querySelectorAll(".fq[data-q]").forEach((b) => { const q = byK(b.getAttribute("data-q")); b.setAttribute("aria-current", String(!!sel && !!q && (q === sel || q.contains(sel)))); });
  }


  // ── Styles: one rule per class or element, in the form CSS's editor block ──────────────────────────────
  const EDIT = "/* editor */";
  function rules() { const css = body().css; const i = css.indexOf(EDIT); const out = {}; if (i < 0) return out; for (const m of css.slice(i + EDIT.length).matchAll(/([^{}]+)\{([^{}]*)\}/g)) { const p = {}; for (const d of m[2].split(";")) { const j = d.indexOf(":"); if (j > 0) p[d.slice(0, j).trim()] = d.slice(j + 1).trim(); } out[m[1].trim()] = p; } return out; }
  function writeRules(r) { const css = body().css; const i = css.indexOf(EDIT); const head = (i >= 0 ? css.slice(0, i) : css).trimEnd(); const out = Object.entries(r).filter(([, p]) => Object.keys(p).length).map(([s, p]) => `${s}{${Object.entries(p).map(([k, v]) => `${k}:${v}`).join(";")}}`).join("\n"); body().css = out ? `${head}\n${EDIT}\n${out}\n` : `${head}\n`; }
  function target() { const el = byK(S.sel); if (!el) return null; const cls = el.classList[0]; const st = S.state || ""; if (S.scope === "class" && cls) return `.${cls}${st}`; if (!el.id) el.id = `el${S.sel}`; return `#${el.id}${st}`; }
  const getP = (p) => { const t = target(); return (t && rules()[t]?.[p]) || ""; };
  function setP(p, v) { const t = target(); if (!t) return; snap(); const r = rules(); r[t] = r[t] || {}; if (v === "" || v == null) delete r[t][p]; else r[t][p] = v; writeRules(r); commit(); }
  function setMany(pairs) { const t = target(); if (!t) return; snap(); const r = rules(); r[t] = r[t] || {}; for (const [p, v] of pairs) { if (v === "" || v == null) delete r[t][p]; else r[t][p] = v; } writeRules(r); commit(); }
  const comp = (p) => { const el = live(S.sel); return el ? getComputedStyle(el).getPropertyValue(p).trim() : ""; };
  const short = (v) => (v || "").replace(/rgba?\((\d+), (\d+), (\d+)(?:, [\d.]+)?\)/g, (_m, r, g, b) => `#${[r, g, b].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}`).slice(0, 26);
  const unit = (v) => { v = String(v).trim(); return /^-?\d*\.?\d+$/.test(v) ? `${v}px` : v; };

  // ── The panel: Style and Settings ─────────────────────────────────────────────────────────────────────
  // The panel is drawn again after every change: it keeps its place while the same thing is picked on the same tab,
  // so a setting low in a long panel doesn't send it back to the top.
  let panelKey = "";
  function panel() {
    const p = $("pscroll");
    const key = `${S.sel}|${isPhoto() ? "photo" : ""}|${S.ptab}|${S.mode}|${S.design ? 1 : 0}|${S.view}`;
    const keep = key === panelKey ? p.scrollTop : 0;
    panelKey = key;
    panelDraw(p);
    if (keep) p.scrollTop = keep;
  }
  function panelDraw(p) {
    p.innerHTML = "";
    const el = S.sel ? byK(S.sel) : null;
    const ending = !el && S.mode === "edit" && S.view === "thanks";
    // Two tabs (docs/forms-redesign-plan.md B6): the first names what's picked (Question, Heading, Ending, Form), the
    // second is the form's Design; Chat sits at the right.
    $("selName").textContent = el && isPhoto() ? "Photo" : el ? (pickedField(el) ? "Question" : nameOf(el)) : ending ? "Ending" : "Form";
    $("questionTab").setAttribute("aria-selected", String(!S.design));
    $("designBtn").setAttribute("aria-selected", String(!!S.design));
    $("designBtn").setAttribute("aria-pressed", String(!!S.design));
    if (S.design) return designPanel(p);
    if (el && isPhoto()) return photoSec(p, el);
    if (ending) return renderAfter(p);
    if (!el) return formSettings(p);
    // A question keeps its style in a folded row of its own; words, buttons and boxes show Style as before.
    if (settings(p, el) !== "question") quickStyle(p, el);
  }
  /**
   * Style, kept to what people change: the text (size, weight, align, color), the fill, the corners and the width.
   * A change reaches this one, or every one like it when there are several.
   */
  function quickStyle(p, el) {
    const cls = el.classList[0];
    const alike = cls ? src.querySelectorAll(`.${CSS.escape(cls)}`).length : 0;
    if (!cls || alike <= 1) S.scope = "el";
    S.state = "";
    const sec = h("div", { class: "sec qs" }, h("h4", { text: "Style" }));
    // On: the change styles every part like this one (all 6 choices); off: only the one clicked.
    if (cls && alike > 1) { const all = `Style all ${alike} ${plural(nameOf(el))}`; sec.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: all }), h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(S.scope === "class"), "aria-label": all, onclick: () => { S.scope = S.scope === "class" ? "el" : "class"; panel(); } })))); }
    const w0 = getP("font-weight") || comp("font-weight");
    const wt = choice("Weight", [["400", "Regular"], ["500", "Medium"], ["600", "Bold"]], Number(w0) >= 600 ? "600" : w0 === "500" ? "500" : "400", (w) => setP("font-weight", w));
    const al = h("div", { class: "icons", role: "group", "aria-label": "Align" });
    for (const [v, ic, tip] of [["left", P.al, "Left"], ["center", P.ac, "Center"], ["right", P.ar, "Right"]]) al.append(h("button", { class: "ib", "data-tip": tip, "aria-label": tip, "aria-pressed": String((getP("text-align") || comp("text-align")).replace("start", "left").replace("end", "right") === v), html: SVG(ic, 15), onclick: () => setP("text-align", v) }));
    const width = getP("width");
    const wMode = width === "100%" ? "fill" : !width || width === "auto" ? "auto" : "fixed";
    const row = (label, ctl) => h("div", { class: "row3" }, h("span", { class: "lbl2", text: label }), ctl);
    sec.append(
      row("Text size", num("Text size", "font-size", "px")),
      row("Weight", wt),
      row("Align", al),
      row("Text color", color("Text color", "color")),
      row("Fill", color("Background", "background-color")),
      row("Corners", num("Corners", "border-radius", "px")),
      h("div", { class: "row3" }, h("span", { class: "lbl2", text: "Width" }), pick(wMode === "fill" ? "Fill" : wMode === "auto" ? "Auto" : width, [["Auto", () => setMany([["width", ""], ["align-self", ""]]), wMode === "auto"], ["Fill", () => setMany([["width", "100%"], ["align-self", "stretch"]]), wMode === "fill"]], "Width")),
    );
    p.append(sec);
  }
  function num(label, prop, key) {
    const raw = prop === "opacity" || prop === "line-height";
    const i = h("input", { "aria-label": label, value: getP(prop).replace(/px$/, ""), placeholder: short(comp(prop)).replace(/px$/, "") });
    i.addEventListener("change", () => setP(prop, raw ? i.value.trim() : unit(i.value)));
    const k = h("span", { class: "k", title: label, text: key, draggable: "false" });
    // Drag the letter to change the number.
    k.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const start = e.clientX, base = parseFloat(i.value || i.placeholder) || 0, step = raw ? 0.05 : 0.5;
      const mv = (ev) => { const n = base + (ev.clientX - start) * step; i.value = String(raw ? Math.round(n * 100) / 100 : Math.round(n)); };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (i.value !== "") i.dispatchEvent(new Event("change")); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    });
    return h("label", { class: "num" }, k, i);
  }
  function brandColors() { const out = []; for (const m of String(brandOf(cur)?.css || "").matchAll(/--([\w-]+)\s*:\s*(#[0-9a-f]{3,8}\b|rgba?\([^)]*\))/gi)) if (out.length < 12 && !out.some((x) => x[1] === m[2])) out.push([`var(--${m[1]})`, m[2], m[1].replace(/^brand-/, "")]); return out; }
  function color(label, prop) {
    const v = getP(prop), c = comp(prop);
    const b = h("button", { class: "colorrow", "aria-label": label }, h("span", { class: "dot" }, h("i", { style: `background:${v || c}` })), h("span", { class: `v${v ? "" : " ph"}`, text: v ? v.replace(/var\(--(?:brand-)?([\w-]+)\)/, "Brand $1") : short(c) || "None" }));
    b.onclick = () => {
      const pal = h("div", { class: "pal" });
      for (const [val, hex, nm] of [...brandColors(), ["#ffffff", "#ffffff", "white"], ["#000000", "#000000", "black"], ["transparent", "transparent", "none"]]) pal.append(h("button", { "aria-label": nm, title: nm, style: `background:${hex}`, onclick: () => { closeMenu(); setP(prop, val); } }));
      const hx = h("input", { class: "in", placeholder: "#hex", value: v, "aria-label": "Color value" });
      hx.addEventListener("keydown", (e) => { if (e.key === "Enter") { closeMenu(); setP(prop, hx.value.trim()); } });
      openMenu(b, [h("div", { style: "padding:8px 8px 0;font-size:11px;color:var(--muted)", text: `${brandOf(cur)?.name || "Brand"} colors` }), pal, h("div", { style: "padding:0 8px 8px;display:flex;gap:6px" }, hx, h("button", { class: "pill", text: "Clear", onclick: () => { closeMenu(); setP(prop, ""); } }))]);
    };
    return b;
  }
  function questions() { const out = []; src.querySelectorAll("input[name],textarea[name],select[name]").forEach((el) => { let q = out.find((x) => x.name === el.name); if (!q) { q = { name: el.name, options: [] }; out.push(q); } if (el.type === "radio" || el.type === "checkbox") { if (!q.options.some((o) => o.value === el.value)) q.options.push({ value: el.value, label: (el.closest("label")?.textContent || el.value).trim() }); } else if (el.tagName === "SELECT") for (const o of el.options) if (o.value) q.options.push({ value: o.value, label: o.textContent.trim() }); }); return out; }
  const pick = (text, items, label) => { const b = h("button", { class: "dd", "aria-label": label || null, "aria-haspopup": "menu" }, h("span", { text }), h("span", { html: SVG(P.chev, 12) })); b.onclick = () => openMenu(b, items.map(([t, fn, on]) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(!!on), text: t, onclick: () => { closeMenu(); fn(); } }))); return b; };
  /** A choice: a switch for two short options, a dropdown for more (or longer) ones, so nothing wraps in the panel. */
  const choice = (label, opts, now, fn) => {
    if (opts.length <= 2 && opts.every(([, t]) => t.length <= 12)) return h("div", { class: "seg", role: "group", "aria-label": label }, ...opts.map(([v, t]) => h("button", { "aria-pressed": String(v === now), text: t, onclick: () => fn(v) })));
    return pick(opts.find(([v]) => v === now)?.[1] || opts[0][1], opts.map(([v, t]) => [t, () => fn(v), v === now]), label);
  };
  /** A dropdown whose options carry a logo or icon (html), shown in the button too; `st` is a short state on the right. */
  const logoPick = (label, opts, now, fn) => {
    const o = opts.find((x) => x.v === now) || opts[0];
    const b = h("button", { class: "dd", "aria-label": label, "aria-haspopup": "menu" }, h("span", { class: "ddl", html: `${o.icon}<span></span>` }), h("span", { html: SVG(P.chev, 12) }));
    b.firstChild.lastChild.textContent = o.t;
    b.onclick = () => {
      const m = openMenu(b, opts.map((x) => {
        const it = h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(x.v === now), html: `${x.icon.replace(' loading="lazy"', "")}<span></span>${x.st ? '<span class="mst"></span>' : ""}`, onclick: () => { closeMenu(); fn(x.v); } });
        it.children[it.children.length - (x.st ? 2 : 1)].textContent = x.t;
        if (x.st) it.lastChild.textContent = x.st;
        return it;
      }), Math.max(220, Math.round(b.getBoundingClientRect().width)));
      return m;
    };
    return b;
  };
  function blockSettings(p, bl) {
    const type = bl.getAttribute("data-cl-field"), name = bl.getAttribute("data-cl-name") || "";
    const B = h("div", { class: "sec" }, h("h4", { text: BLOCK_NAMES[type] || "Block" }));
    const txt = (label, attr, ph) => { const i = h("input", { class: "in", value: bl.getAttribute(attr) || "", placeholder: ph || "", "aria-label": label }); i.addEventListener("change", () => { const v = i.value.trim(); if (attr === "data-cl-name" && !/^[A-Za-z][\w-]{0,60}$/.test(v)) return; snap(); if (attr === "data-cl-name" && body().ids?.[name]) { body().ids[v] = body().ids[name]; delete body().ids[name]; } v ? bl.setAttribute(attr, v) : bl.removeAttribute(attr); commit(); }); return h("div", { class: "row2" }, h("span", { class: "lbl", text: label }), i); };
    B.append(txt("Label", "data-cl-label"), txt("Field key", "data-cl-name"));
    const req = bl.hasAttribute("data-cl-required");
    // Pictures, videos and worked-out numbers take no answer, so nothing is required of them.
    if (!["image", "video", "calc", "payment", "result", "hidden"].includes(type)) B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Required" }), h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(req), "aria-label": "Required", onclick: () => { snap(); req ? bl.removeAttribute("data-cl-required") : bl.setAttribute("data-cl-required", ""); commit(); } }))));
    if (type === "phone" || type === "country") {
      const sv = bl.getAttribute("data-cl-save") || "";
      const opts = [["", "None"], [type, type === "phone" ? "Phone" : "Country"]];
      B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Contact field" }), pick((opts.find((o) => o[0] === sv) || opts[0])[1], opts.map(([v, t]) => [t, () => { snap(); v ? bl.setAttribute("data-cl-save", v) : bl.removeAttribute("data-cl-save"); commit(); }, v === sv]))));
    }
    if (type === "file") {
      const kinds = (bl.getAttribute("data-cl-kinds") || "pdf image office").split(/\s+/);
      const k = h("div", { class: "icons", role: "group", "aria-label": "File kinds" });
      for (const [v, t] of [["pdf", "PDF"], ["image", "Images"], ["office", "Office"]]) k.append(h("button", { class: "ib", "aria-pressed": String(kinds.includes(v)), text: t, style: "font-size:12px", onclick: () => { const next = kinds.includes(v) ? kinds.filter((x) => x !== v) : [...kinds, v]; if (!next.length) return; snap(); bl.setAttribute("data-cl-kinds", next.join(" ")); commit(); } }));
      const mb = h("input", { class: "in", value: bl.getAttribute("data-cl-max") || "", placeholder: "10", "aria-label": "Largest file in MB" });
      mb.addEventListener("change", () => { const n = Math.round(Number(mb.value)); snap(); n > 0 ? bl.setAttribute("data-cl-max", String(Math.min(n, 20))) : bl.removeAttribute("data-cl-max"); commit(); });
      B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "File types" }), k), h("div", { class: "row2" }, h("span", { class: "lbl", text: "Max size (MB)" }), mb));
    }
    if (type === "rating") {
      const sc = h("input", { class: "in", value: bl.getAttribute("data-cl-scale") || "", placeholder: "5", "aria-label": "Scale" });
      sc.addEventListener("change", () => { const n = Math.round(Number(sc.value)); snap(); n >= 3 ? bl.setAttribute("data-cl-scale", String(Math.min(n, 10))) : bl.removeAttribute("data-cl-scale"); commit(); });
      const sty = bl.getAttribute("data-cl-style") || "stars";
      const STY = [["stars", "Stars"], ["numbers", "Numbers"], ["faces", "Smileys"], ["thumbs", "Thumbs up or down"]];
      if (sty !== "faces" && sty !== "thumbs") B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Scale" }), sc));
      B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Display" }), pick(STY.find(([v]) => v === sty)?.[1] || "Stars", STY.map(([v, t]) => [t, () => { snap(); v === "stars" ? bl.removeAttribute("data-cl-style") : bl.setAttribute("data-cl-style", v); if (v !== "numbers") bl.removeAttribute("data-cl-zero"); commit(); }, v === sty]))));
      if (sty === "numbers") {
        B.append(swRow("Start at 0", bl.hasAttribute("data-cl-zero"), (on) => (on ? bl.setAttribute("data-cl-zero", "") : bl.removeAttribute("data-cl-zero"))));
        B.append(textRow("Low label", bl.getAttribute("data-cl-low"), (v) => (v ? bl.setAttribute("data-cl-low", v) : bl.removeAttribute("data-cl-low")), "Not likely"), textRow("High label", bl.getAttribute("data-cl-high"), (v) => (v ? bl.setAttribute("data-cl-high", v) : bl.removeAttribute("data-cl-high")), "Very likely"));
      }
    }
    if (type === "file") B.append(swRow("Open the camera on phones", bl.hasAttribute("data-cl-capture"), (on) => (on ? bl.setAttribute("data-cl-capture", "") : bl.removeAttribute("data-cl-capture"))));
    if (type === "phone") B.append(swRow("Verify with a code", bl.hasAttribute("data-cl-verify"), (on) => (on ? bl.setAttribute("data-cl-verify", "") : bl.removeAttribute("data-cl-verify"))));
    if (type === "address") B.append(swRow("Suggest addresses", bl.hasAttribute("data-cl-auto"), (on) => (on ? bl.setAttribute("data-cl-auto", "") : bl.removeAttribute("data-cl-auto"))));
    p.append(B);
    blockMore(p, bl, type);
  }
  /** The question a pick opens in the Question tab: a block, or an answer box with its name; null for words and boxes. */
  function pickedField(el) {
    if (!el || el.matches(SCREENS)) return null;
    const inner = el.querySelectorAll?.("[data-cl-field]");
    const bl = el.closest?.("[data-cl-field]") || (inner?.length === 1 && namesIn(el).size <= 1 ? inner[0] : null);
    if (bl) return { bl };
    const FIELD = "input[name],textarea[name],select[name]";
    const input = el.matches("input,textarea,select") ? el : (namesIn(el).size === 1 ? el.querySelector(FIELD) : null) || el.closest("label")?.querySelector(FIELD);
    return input?.name ? { input } : null;
  }
  function settings(p, el) {
    // A whole screen, or the page and card around the screens, is never one question: its settings never borrow a
    // field from inside it (a click on the Welcome screen's free space once showed Page 1's first field).
    const screen = el.matches(SCREENS);
    // A block picked by its box (the box Add writes around it) opens the block's settings.
    const inner = el.querySelectorAll?.("[data-cl-field]");
    const bl = el.closest?.("[data-cl-field]") || (!screen && inner?.length === 1 && namesIn(el).size <= 1 ? inner[0] : null);
    if (bl) return blockSettings(p, bl);
    const FIELD = "input[name],textarea[name],select[name]";
    const input = el.matches("input,textarea,select") ? el : (!screen && namesIn(el).size === 1 ? el.querySelector(FIELD) : null) || el.closest("label")?.querySelector(FIELD);
    if (input?.name) return questionSettings(p, input, el);
    if (!input?.name && leaf(el) && !el.matches("button,a,option")) textSettings(p, el);
    if (!input?.name && el.matches("button") && leaf(el)) buttonSettings(p, el);
    // The Welcome screen is always first, so it has no display condition; its photo is set here as on any page.
    if (el.hasAttribute("data-cl-cover")) return photoSec(p, el);
    // The page and card around the screens are shown with the form, never on a condition of their own.
    if (el.matches(".page,.form-card") && !el.matches("form,[data-cl-step],[data-cl-thanks]")) return;
    widthSec(p, input, el);
    p.append(condSec(el));
  }
  /** Width in the form's two-column grid: the whole row, or half of it beside the next field. */
  function widthSec(p, input, el) {
    const q = (input || el).closest?.(".q");
    if (q?.parentElement?.matches(".fields")) {
      const half = q.classList.contains("half");
      p.append(h("div", { class: "sec" }, h("div", { class: "row2" }, h("span", { class: "lbl", text: "Width" }), h("div", { class: "seg" },
        h("button", { "aria-pressed": String(!half), text: "Full", onclick: () => { if (!half) return; snap(); q.classList.remove("half"); commit(); } }),
        h("button", { "aria-pressed": String(half), text: "Half", onclick: () => { if (half) return; snap(); q.classList.add("half"); commit(); } })))));
    }
  }
  /** Show if, with pickers. A page that a jump skips keeps its own condition apart (data-cl-own). */
  function condSec(el, title = "Display condition") {
    const C = h("div", { class: "sec" }, ...(title ? [h("h4", { text: title })] : []));
    const IF = el.hasAttribute("data-cl-own") ? "data-cl-own" : "data-cl-show-if";
    const raw = el.getAttribute(IF) || "";
    const qs = questions().filter((q) => !el.contains(src.querySelector(`[name="${CSS.escape(q.name)}"]`)));
    if (!raw) {
      C.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add display condition`, disabled: !qs.length || null, onclick: () => { const q = qs[0]; snap(); el.setAttribute(IF, q.options[0] ? `${q.name} == '${q.options[0].value}'` : `${q.name} filled`); commit(); } })));
    } else {
      const m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*'([^']*)'$/.exec(raw) || /^([\w-]+)\s+(filled)$/.exec(raw) || /^([\w-]+)\s+(within)\s+(\d+)\s+days$/.exec(raw);
      if (!m) C.append(h("p", { class: "hint0", text: raw }));
      const [q0, op0, v0] = m ? [m[1], m[2], m[3] ?? ""] : ["", "==", ""];
      const write = (q, op, v) => { snap(); el.setAttribute(IF, op === "filled" ? `${q} filled` : op === "within" ? `${q} within ${Math.max(1, Math.round(Number(v)) || 30)} days` : `${q} ${op} '${v}'`); commit(); };
      const q = qs.find((x) => x.name === q0);
      // What the question holds decides the rules: a choice, a date, a number, or words.
      const kindOf = (n) => { const x = src.querySelector(`[name="${CSS.escape(n)}"]`); const t = x?.getAttribute("type") || ""; return qs.find((y) => y.name === n)?.options.length ? "choice" : /^(date|datetime-local|month)$/.test(t) ? "date" : /^(number|range)$/.test(t) ? "number" : "text"; };
      const kind = q0 ? kindOf(q0) : "choice";
      const today = new Date().toISOString().slice(0, 10);
      const OPS = kind === "date" ? [["<", "is before"], [">", "is after"], ["within", "is within the next"], ["filled", "is answered"]] : kind === "number" ? [["==", "is"], [">", "is over"], ["<", "is under"], ["filled", "is answered"]] : [["==", "is"], ["!=", "is not"], ["filled", "is answered"]];
      const first = (k) => (k === "date" ? today : k === "number" ? "10" : "");
      const valueBox = () => {
        if (op0 === "filled") return h("span");
        if (kind === "choice") return pick(q?.options.find((o) => o.value === v0)?.label || v0 || "Pick", (q?.options || []).map((o) => [o.label, () => write(q0, op0, o.value), o.value === v0]));
        const i = h("input", { class: "in", type: op0 === "within" ? "number" : kind === "date" ? "date" : kind === "number" ? "number" : "text", value: v0, "aria-label": "Value", style: "width:auto;min-width:0;flex:1" });
        i.addEventListener("change", () => write(q0, op0, i.value.trim()));
        return op0 === "within" ? h("span", { style: "display:flex;gap:6px;align-items:center;min-width:0;flex:1" }, i, h("span", { text: "days" })) : i;
      };
      C.append(h("div", { class: "cond" },
        pick(q0 || "Pick", qs.map((x) => [x.name, () => { const k = kindOf(x.name); write(x.name, k === "choice" ? "==" : k === "date" ? "<" : "filled", k === "choice" ? x.options[0]?.value || "" : first(k)); }, x.name === q0])),
        pick(OPS.find(([o]) => o === op0)?.[1] || op0, OPS.map(([o, t]) => [t, () => write(q0, o, o === "within" ? "30" : o === "filled" ? "" : kind === "choice" ? v0 || q?.options[0]?.value || "" : v0 && op0 !== "within" ? v0 : first(kind)), o === op0])),
        valueBox(),
        h("button", { class: "ib", "aria-label": "Remove the condition", html: SVG(P.x, 14), onclick: () => { snap(); el.removeAttribute(IF); commit(); } })));
    }
    return C;
  }

  // ── The no-code builder (docs/studio-v2-plan.md, Part 9): Add, "/", drag onto the form, change type, jumps, answers
  // in text and the Form tab. Questions are written in the page's own classes (src/lib/studio/builder.ts).
  const TI = (t) => P[{ phone: "qphone", text: "qtext", name: "qname", social: "link", language: "globe", timezone: "time", pattern: "short", rich: "long", multiselect: "checks", longlist: "search", dependent: "dropdown", pictures: "image", faces: "face", thumbs: "thumb", semantic: "scale", sum: "pie", unit: "number", range: "slider", amount: "currency", products: "cart", duration: "time", availability: "cal", record: "mic", draw: "brush", location: "pin", map: "mapi", quiz: "quizi", score: "nps", group: "dup", table: "grid", meeting: "cal", member: "qname", picture: "image", video: "play" }[t] || t] || P.plus;
  const CONTROLS = "input[name]:not([type=hidden]):not([type=submit]),textarea[name],select[name],[data-cl-field][data-cl-name]";
  const nameIn = (el) => el.getAttribute("name") || el.getAttribute("data-cl-name") || "";
  const namesIn = (el) => new Set([...(el.matches?.(CONTROLS) ? [el] : []), ...el.querySelectorAll(CONTROLS)].map(nameIn).filter(Boolean));
  const allNames = () => namesIn(src);
  const isList = (el) => !el || el === src || el.matches?.("form,[data-cl-step],[data-cl-thanks]");
  /** A whole screen (a page, the Welcome screen, the Ending) or the page and card the screens sit in. */
  const SCREENS = "form,[data-cl-step],[data-cl-cover],[data-cl-thanks],.page,.form-card";
  /**
   * The question around an element: the smallest box that holds its answer and its label (or its legend), so a page
   * with one question still finds the question, not the list it's in. A picked heading or text is itself.
   */
  function qOf(el) {
    if (!el || el === src) return null;
    if (namesIn(el).size > 1) return el;
    let ctl = el.matches?.(CONTROLS) ? el : el.querySelector?.(CONTROLS);
    if (!ctl) { let a = el; while (a.parentElement && !isList(a.parentElement) && namesIn(a).size === 0) a = a.parentElement; if (namesIn(a).size === 1) ctl = a.matches(CONTROLS) ? a : a.querySelector(CONTROLS); }
    if (!ctl) return el;
    const need = [];
    if (ctl.id) { const l = src.querySelector(`label[for="${CSS.escape(ctl.id)}"]`); if (l) need.push(l); }
    const fs = ctl.closest("fieldset"); if (fs && namesIn(fs).size === 1) need.push(fs);
    const wrapL = ctl.closest("label"); if (wrapL) need.push(wrapL);
    let p = ctl;
    while (p.parentElement && !isList(p.parentElement) && !need.every((x) => p.contains(x))) p = p.parentElement;
    // A choice's own label holds only one option: the question is the box with all of them.
    if (ctl.type === "radio" || ctl.type === "checkbox") while (p.parentElement && !isList(p.parentElement) && namesIn(p.parentElement).size === 1 && [...src.querySelectorAll(`[name="${CSS.escape(nameIn(ctl))}"]`)].some((x) => !p.contains(x))) p = p.parentElement;
    // A box with no label of its own (a block, a placeholder-only input) takes its small wrapper.
    if (p === ctl && p.parentElement && !isList(p.parentElement) && namesIn(p.parentElement).size === 1 && p.parentElement.children.length <= 3) p = p.parentElement;
    if (!el.contains(p) && !p.contains(el)) return el;
    return p.contains(el) ? p : el;
  }
  /** The last part of a question that sits loose in its list (its label, its box, then its error line): the error line. */
  function endOf(q) {
    const c = q.matches?.(CONTROLS) ? q : q.querySelector?.(CONTROLS);
    const er = c && src.querySelector(`[data-cl-error-for="${CSS.escape(nameIn(c))}"]`);
    return er && er.parentElement === q.parentElement && q.compareDocumentPosition(er) & Node.DOCUMENT_POSITION_FOLLOWING ? er : q;
  }
  /** The first part of a loose question: its label, when the label sits just before it. */
  function startOf(q) {
    const c = q.matches?.(CONTROLS) ? q : q.querySelector?.(CONTROLS);
    const l = c?.id && src.querySelector(`label[for="${CSS.escape(c.id)}"]`);
    return l && l.parentElement === q.parentElement && !q.contains(l) && l.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING ? l : q;
  }
  /** A picked question's kind in the words of the Add list: Dropdown, Choice, Short answer. */
  function questionKind(el) {
    if (!el || el === src || el.matches?.(CONTROLS) || namesIn(el).size !== 1) return "";
    const c = el.querySelector(CONTROLS);
    if (!c || qOf(c) !== el) return "";
    if (c.hasAttribute("data-cl-field")) return BLOCK_NAMES[c.getAttribute("data-cl-field")] || "Block";
    if (c.tagName === "SELECT") return "Dropdown";
    if (c.tagName === "TEXTAREA") return "Long answer";
    const n = el.querySelectorAll(`[name="${CSS.escape(nameIn(c))}"]`).length;
    return { radio: "Choice", checkbox: n > 1 ? "Checkboxes" : "Agreement", email: "Email", tel: "Phone", number: "Number", date: "Date", time: "Time", url: "Website", range: "Slider", month: "Month", "datetime-local": "Date and time", color: "Color picker" }[c.type] || "Short answer";
  }
  /** Where a new question goes: after the picked question, else after the last question of the page in view. */
  function spot() {
    const picked = S.sel ? byK(S.sel) : null;
    // A picked section takes the new field inside it.
    const section = picked?.closest?.("[data-cl-section]");
    if (section && section === picked) return { into: section };
    const pq = picked && !isList(picked) ? qOf(picked) : null;
    if (pq && pq !== src.firstElementChild && pq.closest("form,[data-cl-step]")) return { after: endOf(pq) };
    const steps = stepsIn(src);
    const scope = (typeof S.view === "number" && steps[S.view]) || src.querySelector("form") || src.firstElementChild || src;
    const qs = [...scope.querySelectorAll(CONTROLS)].map(qOf).filter(Boolean);
    if (qs.length) return { after: endOf(qs.at(-1)) };
    const btn = scope.querySelector("[type=submit],[data-cl-next]");
    if (btn) { let b = btn; while (b.parentElement && b.parentElement !== scope && !isList(b.parentElement)) b = b.parentElement; return { before: b }; }
    return { into: scope };
  }
  /** The page's own class names for a question's parts, read from a question it already has. */
  function classMap() {
    const map = {};
    const text = src.querySelector("input[type=text][name],input[type=email][name],textarea[name]");
    const tq = text && qOf(text);
    // A page whose questions sit loose (label, box, error line) gets a plain box around a new one.
    map.q = "";
    if (tq && tq !== text && tq.querySelector("label,legend")) {
      map.q = tq.className;
        const lab = tq.querySelector("label,legend"); if (lab?.className) map.label = lab.className;
    }
    if (text?.className) map.field = text.className;
    const fl = text?.id && src.querySelector(`label[for="${CSS.escape(text.id)}"]`); if (fl?.className && !map.label) map.label = fl.className;
    const ch = src.querySelector("label > input[type=radio], label > input[type=checkbox]")?.parentElement;
    if (ch?.classList[0]) map.choice = ch.classList[0];
    if (ch?.parentElement?.className && ch.parentElement.tagName !== "FIELDSET") map.choices = ch.parentElement.className;
    const er = src.querySelector("[data-cl-error-for]"); if (er?.className) map.error = er.className;
    const hd = src.querySelector("h2,h3"); if (hd?.className) map.heading = hd.className;
    const tx = src.querySelector("p.text,p"); if (tx?.className && !tx.hasAttribute("data-cl-error-for")) map.text = tx.className;
    return map;
  }
  function addQuestion(type, where) {
    // A field on a higher plan: the line, and nothing added (publishing holds it too).
    if (LOCKED[type]) return void toast(LOCKED[type].line);
    if (!built() && !startBlank(true)) return;
    if (S.mode !== "edit") setMode("edit");
    const taken = allNames();
    const name = isLayout(type) ? "" : uniqueName(baseName(type), taken);
    const save = SAVES[type] && !src.querySelector(`[data-cl-save="${SAVES[type]}"]`) ? SAVES[type] : undefined;
    // Workspace lists: the meeting types and the people who take meetings, as they are now.
    const options = type === "meeting" ? MEETINGS.map((m) => m.name) : type === "member" ? PEOPLE : undefined;
    const parent = type === "dependent" ? uniqueName("category", taken) : undefined;
    const frag = clean(questionHtml(type, name, { save, options, parent }));
    const map = classMap();
    frag.querySelectorAll("[class]").forEach((el) => { const next = el.className.split(/\s+/).map((c) => (c in map ? map[c] : c)).filter(Boolean).join(" "); next ? (el.className = next) : el.removeAttribute("class"); });
    const nodes = [...frag.children];
    const node = nodes.at(-1);
    if (!node) return;
    snap();
    for (const n of nodes) [n, ...n.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
    // On the Welcome screen: words, headings, dividers and pictures go on it, above Start; a question goes on Page 1,
    // since the Welcome screen sends nothing.
    const cov = !where && S.view === "cover" ? src.querySelector("[data-cl-cover]") : null;
    if (cov && !isLayout(type)) { S.view = 0; S.sel = null; }
    const start = cov && isLayout(type) ? cov.querySelector("[data-cl-start]") : null;
    const at = where || (cov && isLayout(type) ? (start ? { before: start } : { into: cov }) : spot());
    if (at.after) at.after.after(...nodes); else if (at.before) at.before.before(...nodes); else at.into.append(...nodes);
    ensureIds();
    // A new page is named after its first question (docs/forms-redesign-plan.md B2), and its "New page" heading with it.
    const page = !isLayout(type) && stepsIn(src).find((st) => st.contains(node));
    if (page && !page.hasAttribute("data-cl-page") && questionsIn(page).length === 1) {
      const head = page.querySelector("h1,h2,h3,.heading");
      const words = fieldWords(qOf(controlOf(node) || node) || node).slice(0, PAGE_NAME_MAX);
      if (words && (!head || head.textContent.trim() === NEW_PAGE)) { page.setAttribute("data-cl-page", words); if (head) head.textContent = words; }
    }
    // A group of choices on a page whose style never mentions one: no browser frame around it.
    if (node.matches("fieldset") && !/fieldset/i.test(`${body().css}\n${brandOf(cur)?.css || ""}`)) { const r = rules(); r.fieldset = { border: "0", margin: "0", padding: "0", "min-width": "0" }; r.legend = { padding: "0" }; writeRules(r); }
    S.sel = node.getAttribute("data-k");
    S.ptab = "settings"; S.design = false;
    addsOpen(false);
    commit();
    toast(`${QNAME[type]} added`);
    requestAnimationFrame(() => live(S.sel)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  /**
   * Add a question (docs/forms-redesign-plan.md B5): one menu with a search, Describe it (Tia writes the question and
   * its choices), then the common types as tiles in five groups. A search, or the count at the bottom, reaches every
   * type. Arrow keys move, Enter adds; a type still drags onto the form.
   */
  function addsUi() {
    const list = $("addList"); list.innerHTML = "";
    const f = $("addQ").value.trim().toLowerCase();
    const groups = f || S.addAll ? QGROUPS.map(([g, xs]) => [g, xs.filter(([, n]) => !f || n.toLowerCase().includes(f))]) : FEATURED.map(([g, ts]) => [g, ts.map((t) => [t, QNAME[t]])]);
    for (const [g, shown] of groups) {
      if (!shown.length) continue;
      list.append(h("div", { class: "ag", text: g }));
      for (const [t, n] of shown) {
        const lk = LOCKED[t];
        const b = h("button", { type: "button", role: "option", draggable: lk ? "false" : "true", "data-add": t, title: lk ? lk.line : null, html: `<i>${SVG(TI(t), 14)}</i><span class="nm"></span>${lk ? '<span class="lk"></span>' : ""}`, onclick: () => addQuestion(t, S.addAt || undefined) });
        b.querySelector(".nm").textContent = n;
        if (lk) b.querySelector(".lk").textContent = lk.plan;
        // While a field is dragged, the list steps out of the way (still there, so the drag carries on).
        b.addEventListener("dragstart", (e) => { dragType = t; e.dataTransfer.effectAllowed = "copy"; try { e.dataTransfer.setData("text/plain", t); } catch {} setTimeout(() => $("adds").classList.add("dragging"), 0); });
        b.addEventListener("dragend", () => { dragType = null; $("dropl").hidden = true; $("adds").classList.remove("dragging"); addsOpen(false); });
        b.addEventListener("mousemove", () => addsAct(b));
        list.append(b);
      }
    }
    if (!list.querySelector("[data-add]")) list.append(h("p", { class: "anone", text: "No question type matches" }));
    $("addAll").textContent = S.addAll || f ? "Common types" : `${ALL_TYPES} question types`;
    $("addAll").hidden = !!f;
    addsAct(list.querySelector("[data-add]"));
  }
  /** The tile the arrow keys are on, and Enter adds. */
  function addsAct(b) { $("addList").querySelectorAll(".act").forEach((x) => x.classList.remove("act")); if (b) { b.classList.add("act"); $("addQ").setAttribute("aria-activedescendant", ""); } }
  $("addAll").onclick = () => { S.addAll = !S.addAll; addsUi(); $("addQ").focus(); };
  $("addQ").addEventListener("keydown", (e) => {
    const tiles = [...$("addList").querySelectorAll("[data-add]")];
    const at = tiles.findIndex((x) => x.classList.contains("act"));
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: ADD_COLS, ArrowUp: -ADD_COLS }[e.key];
    if (step && tiles.length) {
      e.preventDefault();
      const next = tiles[Math.min(tiles.length - 1, Math.max(0, at + step))];
      addsAct(next); next.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") { e.preventDefault(); (tiles[at] || tiles[0])?.click(); }
  });
  // Describe it: Tia writes the question (and its choices) where the menu was opened, from the words typed or asked.
  $("addDescribe").onclick = () => {
    const words = $("addQ").value.trim();
    const at = S.addAt?.after || (S.sel ? byK(S.sel) : null);
    const near = at ? qOf(at) : null;
    const nearWords = near ? (fieldWords(near) || nameOf(near)) : "";
    addsOpen(false);
    const ask = `Add a question${nearWords ? ` after "${nearWords}"` : ""}: `;
    if (words) return void send(`${ask}${words}. Write its choices if it has any.`);
    $("askIn").value = ask; $("askIn").focus();
  };
  $("addQ").addEventListener("input", addsUi);
  addsUi();
  listen(document, "keydown", (e) => {
    if (!alive || S.mode !== "edit" || e.key !== "/" || editingK || e.metaKey || e.ctrlKey) return;
    const t = e.composedPath()[0];
    // A box on the form in Edit only holds focus from the click that picked it: "/" still opens the list there.
    if ((t?.closest?.("input,textarea,[contenteditable]") && !(root.contains(t) && !t.isContentEditable)) || menuEl) return;
    e.preventDefault();
    addsOpen(true, S.sel && live(S.sel) && !$("fbar").hidden ? live(S.sel) : null);
  });
  // Drag a type from Add onto the form: a line shows where it lands.
  let dragType = null, dropAt = null;
  const dropTarget = (e) => {
    const el = kOf(e); const sk = el && byK(el.getAttribute("data-k"));
    const q = sk && !isList(sk) ? qOf(sk) : null;
    if (!q || q === src.firstElementChild) return null;
    const lv = live(q.getAttribute("data-k")); if (!lv) return null;
    const r = lv.getBoundingClientRect();
    return { q, lv, before: e.clientY < r.top + r.height / 2, first: startOf(q), last: endOf(q) };
  };
  root.addEventListener("dragover", (e) => {
    if (!dragType || S.mode !== "edit") return;
    e.preventDefault();
    dropAt = dropTarget(e);
    const line = $("dropl");
    if (!dropAt) { line.hidden = true; return; }
    const f = $("frame").getBoundingClientRect(), r = dropAt.lv.getBoundingClientRect();
    Object.assign(line.style, { left: `${r.left - f.left}px`, width: `${r.width}px`, top: `${(dropAt.before ? r.top : r.bottom) - f.top - 2}px` });
    line.hidden = false;
  });
  root.addEventListener("drop", (e) => {
    if (!dragType) return;
    e.preventDefault();
    const t = dragType, at = dropAt; dragType = null; dropAt = null; $("dropl").hidden = true;
    addQuestion(t, at ? (at.before ? { before: at.first } : { after: at.last }) : undefined);
  });
  root.addEventListener("dragleave", (e) => { if (!e.relatedTarget) $("dropl").hidden = true; });

  // Change type: a text box into another kind of text box, a pick into another kind of pick; the answer's name stays.
  function kindsOf(el) {
    const q = el && !isList(el) ? qOf(el) : null;
    if (!q) return null;
    const c = q.matches(CONTROLS) ? q : q.querySelector("input[name]:not([type=hidden]),textarea[name],select[name]");
    if (!c || c.closest("[data-cl-field]")) return null;
    if (c.type === "checkbox" && q.querySelectorAll(`input[name="${CSS.escape(c.name)}"]`).length < 2) return null;
    if (c.tagName === "SELECT" || c.type === "radio" || c.type === "checkbox") return { q, c, now: c.tagName === "SELECT" ? "select" : c.type, list: PICK_KINDS };
    if (c.tagName === "TEXTAREA" || ["text", "email", "tel", "number", "url"].includes(c.type)) return { q, c, now: c.tagName === "TEXTAREA" ? "textarea" : c.type, list: TEXT_KINDS };
    return null;
  }
  function typeChangeMenu(anchor) {
    const k = kindsOf(byK(S.sel)); if (!k) return;
    openMenu(anchor, k.list.map(([v, t]) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(v === k.now), text: t, onclick: () => { closeMenu(); if (v !== k.now) changeType(k, v); } })), 200);
  }
  function changeType(k, to) {
    snap();
    const { q, c } = k;
    const copy = (from, toEl) => { for (const a of [...from.attributes]) if (!["type", "rows", "inputmode", "autocomplete"].includes(a.name)) toEl.setAttribute(a.name, a.value); };
    if (k.list === TEXT_KINDS) {
      let el = c;
      if ((to === "textarea") !== (c.tagName === "TEXTAREA")) { el = document.createElement(to === "textarea" ? "textarea" : "input"); copy(c, el); if (to === "textarea") el.setAttribute("rows", "4"); c.replaceWith(el); }
      if (to !== "textarea") { el.setAttribute("type", to); el.removeAttribute("inputmode"); if (to === "number") el.setAttribute("inputmode", "numeric"); if (to === "email") el.setAttribute("autocomplete", "email"); if (to === "tel") el.setAttribute("autocomplete", "tel"); }
      if (to !== "email" && el.getAttribute("data-cl-save") === "email") el.removeAttribute("data-cl-save");
    } else {
      const name = nameIn(c);
      const opts = c.tagName === "SELECT" ? [...c.options].filter((o) => o.value).map((o) => [o.value, o.textContent.trim()]) : [...q.querySelectorAll(`input[name="${CSS.escape(name)}"]`)].map((i) => [i.value, (i.closest("label")?.textContent || i.value).trim()]);
      const first = c.tagName === "SELECT" ? c : q.querySelector(`input[name="${CSS.escape(name)}"]`);
      const keep = ["data-cl-id", "data-cl-key", "data-cl-save", "required"].map((a) => [a, first.getAttribute(a)]).filter(([, v]) => v !== null);
      const label = (q.querySelector("legend,label.label,label:not(:has(input))")?.textContent || first.getAttribute("data-cl-label") || "").trim();
      const map = classMap();
      if (to === "select") {
        const sel = document.createElement("select"); sel.name = name; sel.id = `q_${name}`; sel.className = map.field || "field";
        sel.append(new Option("Choose one", ""), ...opts.map(([v, t]) => new Option(t, v)));
        keep.forEach(([a, v]) => sel.setAttribute(a, v)); if (label) sel.setAttribute("data-cl-label", label);
        const box = c.tagName === "SELECT" ? c : first.closest("label")?.parentElement;
        box.replaceWith(sel);
      } else if (c.tagName === "SELECT") {
        const box = document.createElement("div"); box.className = map.choices || "choices";
        opts.forEach(([v, t], i) => { const l = document.createElement("label"); l.className = map.choice || "choice"; const inp = document.createElement("input"); inp.type = to; inp.name = name; inp.value = v; if (i === 0) { keep.forEach(([a, x]) => inp.setAttribute(a, x)); if (label) inp.setAttribute("data-cl-label", label); } l.append(inp, ` ${t}`); box.append(l); });
        c.replaceWith(box);
      } else q.querySelectorAll(`input[name="${CSS.escape(name)}"]`).forEach((i) => i.setAttribute("type", to));
      q.querySelectorAll("*").forEach((x) => x.hasAttribute("data-k") || x.setAttribute("data-k", String(++kSeq)));
      if (to !== "checkbox") q.removeAttribute("data-cl-limit");
    }
    [...q.querySelectorAll("*")].forEach((x) => x.hasAttribute("data-k") || x.setAttribute("data-k", String(++kSeq)));
    S.sel = q.getAttribute("data-k");
    commit();
    toast(`Changed to ${[...TEXT_KINDS, ...PICK_KINDS].find(([v]) => v === to)?.[1]}. Responses keep the field key ${nameIn(q.matches(CONTROLS) ? q : q.querySelector(CONTROLS))}.`);
  }

  // Jumps: kept on the question as data-cl-jump (value=>page id); written as show-ifs on the pages they skip.
  const stepId = (st, i) => { if (!st.id) { let id = `page-${i + 1}`; for (let n = 2; src.querySelector(`#${CSS.escape(id)}`); n++) id = `page-${i + 1}-${n}`; st.id = id; } return st.id; };
  function compileJumps() {
    const steps = stepsIn(src);
    if (!steps.length && !src.querySelector("[data-cl-own]")) return;
    steps.forEach(stepId);
    const jumps = [];
    src.querySelectorAll("[data-cl-jump]").forEach((q) => {
      const from = steps.findIndex((st) => st.contains(q));
      const c = q.matches(CONTROLS) ? q : q.querySelector(CONTROLS);
      if (from < 0 || !c) return;
      for (const j of readJumps(q.getAttribute("data-cl-jump"))) { const to = steps.findIndex((st) => st.id === j.to); if (to > from + 1) jumps.push({ name: nameIn(c), value: j.value, from, to }); }
    });
    const own = steps.map((st) => ({ own: st.hasAttribute("data-cl-own") ? st.getAttribute("data-cl-own") : st.getAttribute("data-cl-show-if") || "" }));
    stepShowIfs(own, jumps).forEach((v, i) => {
      const st = steps[i], o = own[i].own;
      if (v !== o) { st.setAttribute("data-cl-own", o); st.setAttribute("data-cl-show-if", v); }
      else { st.removeAttribute("data-cl-own"); o ? st.setAttribute("data-cl-show-if", o) : st.removeAttribute("data-cl-show-if"); }
    });
  }
  // Answers in text: a {name} of one of the form's questions makes the text follow that answer (data-cl-pipe).
  function syncPipes() {
    const names = allNames();
    src.querySelectorAll("h1,h2,h3,h4,h5,h6,p,span,label,legend,b,strong,em,li,div,small").forEach((el) => {
      if (el.children.length) return;
      const t = el.textContent || "";
      const uses = [...t.matchAll(/\{([A-Za-z][\w-]{0,60})\}/g)].some((m) => names.has(m[1]));
      if (uses) el.setAttribute("data-cl-pipe", t); else el.removeAttribute("data-cl-pipe");
    });
  }
  function jumpsSec(p, q, c, title) {
    const steps = stepsIn(src), from = steps.findIndex((st) => st.contains(q));
    if (from < 0 || from >= steps.length - 2) return;
    steps.forEach(stepId);
    const vals = c.tagName === "SELECT" ? [...c.options].filter((o) => o.value).map((o) => [o.value, o.textContent.trim()]) : [...q.querySelectorAll(`input[name="${CSS.escape(nameIn(c))}"]`)].map((i) => [i.value, (i.closest("label")?.textContent || i.value).trim()]);
    if (!vals.length) return;
    const later = steps.map((st, i) => [st.id, `${i + 1}. ${stepName(st, i)}`, i]).filter(([, , i]) => i > from + 1);
    const js = readJumps(q.getAttribute("data-cl-jump"));
    const write = (next) => { snap(); next.length ? q.setAttribute("data-cl-jump", writeJumps(next)) : q.removeAttribute("data-cl-jump"); commit(); };
    const J = h("div", { class: "sec" }, h("h4", { text: title || "Page skip rules" }));
    js.forEach((j, i) => {
      const lbl = vals.find(([v]) => v === j.value)?.[1] || j.value;
      const to = later.find(([id]) => id === j.to)?.[1] || "Pick";
      J.append(h("div", { class: "jrow" }, pick(lbl, vals.map(([v, t]) => [t, () => write(js.map((x, k) => (k === i ? { ...x, value: v } : x))), v === j.value])), h("span", { text: "skips to" }), pick(to, later.map(([id, t]) => [t, () => write(js.map((x, k) => (k === i ? { ...x, to: id } : x))), id === j.to])), h("button", { class: "ib", "aria-label": "Remove the rule", html: SVG(P.x, 13), onclick: () => write(js.filter((_, k) => k !== i)) })));
    });
    if (later.length) J.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add skip rule`, onclick: () => write([...js, { value: vals[0][0], to: later.at(-1)[0] }]) })));
    J.append(h("p", { class: "hint0", text: "Other answers continue to the next page." }));
    p.append(J);
  }
  // ── Question settings (Settings tab): the question's words, its options and its rules, all with pickers ──────
  const sec = (title) => h("div", { class: "sec" }, h("h4", { text: title }));
  const row = (label, ctl) => h("div", { class: "row2" }, h("span", { class: "lbl", text: label }), ctl);
  const swRow = (label, on, flip) => row(label, h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: () => { snap(); flip(!on); commit(); } })));
  const textRow = (label, value, set, ph) => { const i = h("input", { class: "in", placeholder: ph || "", "aria-label": label }); i.value = value || ""; i.addEventListener("change", () => { snap(); set(i.value.trim()); commit(); }); return row(label, i); };
  /** The words of a label that may hold its input (a tick box) or an inner span: only the words change. */
  function wordsOf(lab) {
    if (!lab) return { get: () => "", set: () => {} };
    const inner = [...lab.children].find((c) => !c.matches("input,select,textarea") && c.textContent.trim());
    const tn = () => [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    return {
      get: () => (inner ? inner.textContent : lab.textContent).trim(),
      set: (t) => { if (inner) inner.textContent = t; else if (tn()) tn().textContent = lab.querySelector("input") ? ` ${t}` : t; else lab.append(lab.querySelector("input") ? ` ${t}` : t); },
    };
  }
  /** The words a question is asked with: its label, its group's legend, or a lone tick box's own words. */
  function questionLabel(input, q) {
    const fs = input.closest("fieldset");
    const legend = fs && q.contains(fs) ? fs.querySelector("legend") : q.querySelector?.("legend");
    const forL = input.id && src.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    const own = !legend && !forL && (input.type === "checkbox" || input.type === "radio") && [...src.querySelectorAll(`input[name="${CSS.escape(input.name)}"]`)].length === 1 ? input.closest("label") : null;
    // A loose page asks with the line just before the question: a heading or text with no answer box in it.
    const start = startOf(q), prev = start.previousElementSibling;
    const before = !legend && !forL && !own && prev && !prev.matches("button,[data-cl-error-for]") && !namesIn(prev).size && leaf(prev) ? prev : null;
    const el = legend || forL || own || before || null;
    if (!el) return null;
    const w = wordsOf(el);
    return { get: w.get, set: (t) => { if (!t) return; w.set(t); src.querySelectorAll(`[name="${CSS.escape(input.name)}"][data-cl-label]`).forEach((x) => x.setAttribute("data-cl-label", t)); } };
  }
  /** A question's options, from its dropdown's list or its choices' boxes, each with its words and saved value. */
  function optionsOf(input) {
    const name = input.name;
    if (input.tagName === "SELECT") return [...input.options].filter((o) => o.value !== "").map((o) => ({ value: o.value, node: o, words: { get: () => o.textContent.trim(), set: (t) => (o.textContent = t) }, setValue: (v) => o.setAttribute("value", v) }));
    return [...src.querySelectorAll(`input[name="${CSS.escape(name)}"]`)].filter((i) => !(i.value === "Other" && src.querySelector(`[name="${CSS.escape(`${name}_other`)}"]`))).map((i) => ({ value: i.value, node: i.closest("label") || i, input: i, words: wordsOf(i.closest("label")), setValue: (v) => { i.value = v; i.setAttribute("value", v); } }));
  }
  /** A renamed value everywhere it's named: show-ifs, pages a jump skips, jumps, and the meeting routes. */
  function renameValue(name, from, to) {
    for (const a of ["data-cl-show-if", "data-cl-own"]) src.querySelectorAll(`[${a}]`).forEach((e) => e.setAttribute(a, renameValueIn(e.getAttribute(a), name, from, to)));
    src.querySelectorAll("[data-cl-jump]").forEach((q) => { if (namesIn(q).has(name)) q.setAttribute("data-cl-jump", writeJumps(readJumps(q.getAttribute("data-cl-jump")).map((j) => (j.value === from ? { ...j, value: to } : j)))); });
    const swap = (c) => (c.field !== name ? c : Array.isArray(c.value) ? { ...c, value: c.value.map((v) => (v === from ? to : v)) } : c.value === from ? { ...c, value: to } : c);
    body().after.routes = (body().after.routes || []).map((r) => ({ ...swap(r), ...(r.more ? { more: r.more.map(swap) } : {}) }));
  }
  /**
   * A question's choices (docs/forms-redesign-plan.md B6): each with a grip to drag it (or move it with the arrow keys),
   * its words and remove; Paste a list and Add choice. The rest of the choice settings are in More settings.
   */
  function optionsSec(p, input, q) {
    const name = input.name, kind = input.tagName === "SELECT" ? "select" : input.type;
    const opts = optionsOf(input);
    const O = h("div", { class: "sec chs" });
    const list = h("div", { class: "opts" });
    let dragFrom = -1, gripDown = false;
    const moveOpt = (from, to) => { const a = opts[from], b = opts[to]; if (!a || !b || from === to) return; snap(); from < to ? b.node.after(a.node) : b.node.before(a.node); commit(); };
    listen(document, "pointerup", () => { gripDown = false; });
    opts.forEach((o, i) => {
      const t = h("input", { class: "in", "aria-label": `Option ${i + 1}` }); t.value = o.words.get();
      t.addEventListener("change", () => {
        const next = t.value.trim(); const was = o.words.get();
        if (!next || next === was) return (t.value = was);
        snap();
        o.words.set(next);
        // The saved value follows the words when it was made from them; what names the old value follows too.
        if (valueFollows(o.value, was)) { const v = uniqueValue(next, opts.filter((x) => x !== o).map((x) => x.value)); o.setValue(v); renameValue(name, o.value, v); }
        commit();
      });
      t.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); t.blur(); } });
      const grip = h("button", { type: "button", class: "grip", "aria-label": `Move option ${i + 1}`, "data-tip": "Drag, or use the arrow keys", html: SVG(P.grip, 13) });
      grip.addEventListener("pointerdown", () => { gripDown = true; });
      grip.addEventListener("keydown", (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); moveOpt(i, i + d); requestAnimationFrame(() => $("pscroll").querySelectorAll(".chs .grip")[i + d]?.focus()); });
      const rowEl = h("div", { class: "opt", draggable: "true" }, grip, t,
        h("button", { type: "button", class: "ib", "aria-label": "Remove the option", html: SVG(P.x, 13), disabled: opts.length < 2 || null, onclick: () => {
          snap();
          const first = o.input && src.querySelector(`input[name="${CSS.escape(name)}"]`) === o.input;
          const keep = first ? ["required", "data-cl-label", "data-cl-id", "data-cl-key", "data-cl-save"].map((a) => [a, o.input.getAttribute(a)]).filter(([, v]) => v !== null) : [];
          o.node.remove();
          const nf = src.querySelector(`input[name="${CSS.escape(name)}"]`); if (nf) keep.forEach(([a, v]) => nf.setAttribute(a, v));
          commit();
        } }));
      // Only a drag that starts on the grip moves the choice, so its words can still be selected with the mouse.
      rowEl.addEventListener("dragstart", (e) => { if (!gripDown) { e.preventDefault(); return; } dragFrom = i; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", `option:${i}`); } catch {} });
      rowEl.addEventListener("dragover", (e) => { if (dragFrom < 0 || dragFrom === i) return; e.preventDefault(); rowEl.classList.add("drop"); });
      rowEl.addEventListener("dragleave", () => rowEl.classList.remove("drop"));
      rowEl.addEventListener("drop", (e) => { e.preventDefault(); const from = dragFrom; dragFrom = -1; moveOpt(from, i); });
      rowEl.addEventListener("dragend", () => { dragFrom = -1; list.querySelectorAll(".drop").forEach((x) => x.classList.remove("drop")); });
      list.append(rowEl);
    });
    // One option at the end of the list, with its words; the saved value is the words (made unique).
    const addOne = (words) => {
      const now = optionsOf(input);
      const v = uniqueValue(words, now.map((x) => x.value).concat(["Other"]));
      if (kind === "select") { const op = document.createElement("option"); op.setAttribute("value", v); op.textContent = v; op.setAttribute("data-k", String(++kSeq)); input.append(op); return; }
      const last = now.at(-1)?.node; if (!last) return;
      const c = last.cloneNode(true);
      [c, ...c.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
      [c, ...c.querySelectorAll("[id]")].forEach((x) => x.id && (x.id = `${x.id}-${kSeq}`));
      const inp = c.matches("input") ? c : c.querySelector("input");
      inp.value = v; inp.setAttribute("value", v); ["checked", "required", "data-cl-label", "data-cl-save", "data-cl-score"].forEach((a) => inp.removeAttribute(a));
      if (c !== inp) wordsOf(c).set(v);
      last.after(c);
    };
    const pasteBtn = h("button", { type: "button", class: "lnk", text: "Paste a list" });
    pasteBtn.onclick = () => {
      const box = h("textarea", { class: "in", rows: "6", placeholder: "One choice per line", "aria-label": "Choices, one per line", style: "height:auto;padding:6px 8px" });
      const go = h("button", { class: "pill primary", text: "Add choices", onclick: () => {
        const lines = box.value.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, PASTE_MAX);
        closeMenu(); if (!lines.length) return;
        snap(); lines.forEach(addOne); commit();
        toast(lines.length === 1 ? "Added 1 choice" : `Added ${lines.length} choices`);
      } });
      openMenu(pasteBtn, [h("div", { style: "padding:8px;display:flex;flex-direction:column;gap:8px" }, box, h("div", {}, go))], 260);
      setTimeout(() => box.focus(), 0);
    };
    O.append(h("div", { class: "chead" }, h("span", { class: "slbl", text: "Choices" }), pasteBtn), list, h("div", {}, h("button", { type: "button", class: "addch", html: `${SVG(P.plus, 14)}<span>Add choice</span>`, onclick: () => { snap(); addOne(`Option ${optionsOf(input).length + 1}`); commit(); } })));
    p.append(O);
  }
  /** The rest of a choice question's settings, in More settings: a dropdown's empty choice, Other, shuffle and the most picks. */
  function choiceMore(O, input, q) {
    const name = input.name, kind = input.tagName === "SELECT" ? "select" : input.type;
    const opts = optionsOf(input);
    if (kind === "select") {
      const empty = [...input.options].find((o) => o.value === "");
      O.append(textRow("Placeholder", empty?.textContent.trim() || "", (t) => { if (empty) empty.textContent = t || "Choose one"; else { const o = document.createElement("option"); o.value = ""; o.textContent = t || "Choose one"; o.setAttribute("data-k", String(++kSeq)); input.prepend(o); } }, "Choose one"));
    }
    if (kind === "radio" || kind === "checkbox") {
      const other = src.querySelector(`[name="${CSS.escape(`${name}_other`)}"]`);
      O.append(swRow("Allow Other", !!other, (on) => {
        if (!on) { src.querySelector(`input[name="${CSS.escape(name)}"][value="Other"]`)?.closest("label")?.remove(); other?.closest("[data-cl-show-if]")?.remove(); return; }
        const last = opts.at(-1)?.node; if (!last) return;
        const c = last.cloneNode(true); [c, ...c.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
        const inp = c.matches("input") ? c : c.querySelector("input"); inp.value = "Other"; inp.setAttribute("value", "Other"); ["checked", "required", "data-cl-label", "data-cl-save", "id"].forEach((a) => inp.removeAttribute(a));
        if (c !== inp) wordsOf(c).set("Other");
        last.after(c);
        const map = classMap();
        const box = clean(`<div${map.q ? ` class="${map.q}"` : ""} data-cl-show-if="${name} == 'Other'"><label class="${map.label || "label"}" for="q_${name}_other">Tell us more</label><input class="${map.field || "field"}" id="q_${name}_other" name="${name}_other" type="text"></div>`).firstElementChild;
        [box, ...box.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
        endOf(q).after(box);
        ensureIds();
      }));
      const box = input.closest("label")?.parentElement;
      if (box && box !== q.parentElement) O.append(swRow("Randomize order", box.hasAttribute("data-cl-shuffle"), (on) => (on ? box.setAttribute("data-cl-shuffle", "") : box.removeAttribute("data-cl-shuffle"))));
    }
    if (kind === "checkbox") O.append(textRow("Max selections", q.getAttribute("data-cl-limit"), (v) => (/^\d+$/.test(v) && Number(v) > 0 ? q.setAttribute("data-cl-limit", v) : q.removeAttribute("data-cl-limit")), "Any"));
  }
  /**
   * The Question tab for a question (docs/forms-redesign-plan.md B6): its words, Type and Required, then its choices,
   * then rows that show their value and open in place: Saves to, Show only if, Books a meeting, More settings, Style.
   */
  function questionSettings(p, input, pickEl) {
    const name = input.name;
    const q = qOf(input) || input;
    const group = [...src.querySelectorAll(`[name="${CSS.escape(name)}"]`)].filter((x) => x.matches("input,select,textarea"));
    const kind = input.tagName === "SELECT" ? "select" : input.tagName === "TEXTAREA" ? "textarea" : input.type;
    const lone = (kind === "checkbox" || kind === "radio") && group.length === 1;
    const pickTarget = pickEl || q;
    const Q = h("div", { class: "sec qsec" });
    const L = questionLabel(input, q);
    if (L) Q.append(stackRow(lone ? "Text" : "Question", textBox(lone ? "Text" : "Label", L.get(), L.set)));
    const kinds = kindsOf(q);
    const kindName = kinds ? [...TEXT_KINDS, ...PICK_KINDS].find(([v]) => v === kinds.now)?.[1] : questionKind(q) || nameOf(q);
    const typeBox = kinds
      ? h("button", { type: "button", class: "dd tdd", "aria-label": "Type", "aria-haspopup": "menu", html: `<span class="ddl">${SVG(TI(KIND_ICON[kinds.now] || "short"), 14)}<span></span></span>${SVG(P.chev, 12)}`, onclick: (e) => typeChangeMenu(e.currentTarget) })
      : h("div", { class: "tstatic", html: `${SVG(TI(iconOf(q)), 14)}<span></span>` });
    typeBox.querySelector("span span, span:last-child").textContent = kindName || "Question";
    Q.append(stackRow("Type", typeBox));
    const req = group.some((g) => g.hasAttribute("required"));
    Q.append(swRow("Required", req, (on) => { group.forEach((g) => g.removeAttribute("required")); if (on) group[0].setAttribute("required", ""); }));
    p.append(Q);
    if (!lone && ["radio", "checkbox", "select"].includes(kind)) optionsSec(p, input, q);
    // Saves to: the contact field, and the answer's own key in the submissions, the CRM and the rules that read it.
    const sv = input.getAttribute("data-cl-save") || "";
    const SAVE_TO = [["", "None"], ["email", "Email"], ["first_name", "First name"], ["last_name", "Last name"], ["name", "Full name"], ["phone", "Phone"], ["company", "Company"], ["title", "Job title"], ["website", "Website"], ["country", "Country"]];
    const saveRow = () => row("Contact field", pick((SAVE_TO.find((s) => s[0] === sv) || SAVE_TO[0])[1], SAVE_TO.map(([v, t]) => [t, () => { snap(); group.forEach((g) => (v ? g.setAttribute("data-cl-save", v) : g.removeAttribute("data-cl-save"))); commit(); }, v === sv])));
    fold(p, "saves", P.layers, "Saves to", (sv && SAVE_TO.find((x) => x[0] === sv)?.[1]) || name, (b) => {
      if (!lone) b.append(saveRow());
    const nm = h("input", { class: "in", "aria-label": "Field key" }); nm.value = name;
    nm.addEventListener("change", () => {
      const v = nm.value.trim().replace(/[^\w-]/g, "_");
      if (!v || v === name) return (nm.value = name);
      if (allNames().has(v)) { nm.value = name; return toast("Another field already uses that key"); }
      snap();
      group.forEach((g) => g.setAttribute("name", v));
      src.querySelectorAll(`[name="${CSS.escape(`${name}_other`)}"]`).forEach((g) => g.setAttribute("name", `${v}_other`));
      src.querySelectorAll(`[data-cl-error-for="${CSS.escape(name)}"]`).forEach((e) => e.setAttribute("data-cl-error-for", v));
      for (const a of ["data-cl-show-if", "data-cl-own"]) src.querySelectorAll(`[${a}]`).forEach((e) => e.setAttribute(a, e.getAttribute(a).replace(new RegExp(`\\b${name}\\b`, "g"), v)));
      src.querySelectorAll("[data-cl-pipe]").forEach((e) => { const t = e.textContent.replace(new RegExp(`\\{${name}\\}`, "g"), `{${v}}`); e.textContent = t; });
      const ren = (c) => (c.field === name ? { ...c, field: v } : c);
      body().after.routes = (body().after.routes || []).map((r) => ({ ...ren(r), ...(r.more ? { more: r.more.map(ren) } : {}) }));
      if (body().ids?.[name]) { body().ids[v] = body().ids[name]; delete body().ids[name]; }
      commit();
    });
      b.append(row("Field key", nm));
    });
    // Show only if: the pick's display condition, in words.
    const own = pickTarget.getAttribute(pickTarget.hasAttribute("data-cl-own") ? "data-cl-own" : "data-cl-show-if") || "";
    // The condition's words without their start: "Shown if Mood is Tender" reads "Mood is Tender"; "Hidden" stays.
    // Try it at https://regex101.com/
    fold(p, "showif", P.branch, "Show only if", own ? ifWords(own).replace(/^Shown if /, "") : "Always", (b) => b.append(condSec(pickTarget, "")));
    // Books a meeting: the Ending's rules that read this answer; they're edited in Logic.
    const a = body().after;
    if (a?.kind === "meeting" && (!a.tool || a.tool === "claritia") && isRouting(a) && MEETINGS.length) {
      const routes = (a.routes || []).map(cleanRoute).filter(Boolean);
      const mine = routes.filter((r) => condsOf(r).some((c) => c.field === name));
      const qs = cleanPage(sourceHtml()).questions;
      const qOf2 = (n) => qs.find((x) => x.name === n);
      const fl = (f) => PAST_ROUTES.find((x) => x.field === f)?.label || qOf2(f)?.label || f;
      const mName = (id) => MEETINGS.find((m) => m.id === id)?.name || "A meeting";
      fold(p, "books", P.cal, "Books a meeting", mine.length ? `${mine.length} ${mine.length === 1 ? "rule" : "rules"}` : "No rules", (b) => {
        mine.forEach((r) => b.append(h("p", { class: "rulew", text: `${ruleWords(r, qOf2, fl)} → ${mName(r.meeting)}` })));
        b.append(h("div", {}, h("button", { type: "button", class: "pill", html: `${SVG(P.branch, 14)}<span>Edit rules in Logic</span>`, onclick: () => { S.logic = true; S.lsel = "thanks"; S.sel = null; setMode("edit"); endUi(); } })));
      });
    }
    // More settings: help words, limits, formats, the choice extras, skips and the width.
    fold(p, "more", P.set, "More settings", "", (b) => {
      const p = b;
      const Q2 = h("div", { class: "sec" });
      const Q = Q2;
    const helpEl = q.querySelector(".help");
      Q.append(textRow("Description", helpEl?.textContent.trim(), (v) => {
        let e = q.querySelector(".help");
        if (!v) return e?.remove();
        if (!e) { e = document.createElement("p"); e.className = `${classMap().text || "text"} help`.trim(); e.setAttribute("data-k", String(++kSeq)); const anchor = q.querySelector("legend,label") || q; anchor === q ? q.before(e) : anchor.after(e); }
        e.textContent = v;
      }));
    if (!["radio", "checkbox", "select"].includes(kind)) Q.append(textRow("Placeholder", input.getAttribute("placeholder"), (v) => (v ? input.setAttribute("placeholder", v) : input.removeAttribute("placeholder"))));
    if (kind === "email") Q.append(swRow("Verify with a code", input.hasAttribute("data-cl-verify"), (on) => (on ? input.setAttribute("data-cl-verify", "") : input.removeAttribute("data-cl-verify"))));
      // Formatted text: a format to match, with its own words for a miss.
      if (kind === "text" && input.hasAttribute("pattern")) {
        const FMT = [["[0-9]{5}", "ZIP code (5 digits)", "Enter 5 digits."], ["[A-Za-z0-9 -]{3,10}", "Postal code", "Enter a postal code."], ["[0-9]+", "Digits only", "Use digits only."], ["[A-Za-z ]+", "Letters only", "Use letters only."], ["[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}", "IBAN", "Enter a valid IBAN."]];
        const pat = input.getAttribute("pattern");
        const F = sec("Format");
        F.append(row("Format", pick(FMT.find(([v]) => v === pat)?.[1] || "Custom", FMT.map(([v, t, m]) => [t, () => { snap(); input.setAttribute("pattern", v); input.setAttribute("title", m); commit(); }, v === pat]))));
        F.append(textRow("Pattern", pat, (v) => { try { new RegExp(v); v && input.setAttribute("pattern", v); } catch { toast("That pattern can't be read"); } }), textRow("Error message", input.getAttribute("title"), (v) => (v ? input.setAttribute("title", v) : input.removeAttribute("title")), "Check the format."));
        p.append(F);
      }
      const unitEl = q.querySelector(".cl-unit-tx");
      if (unitEl) Q.append(textRow("Unit", unitEl.textContent, (v) => (unitEl.textContent = v || "kg"), "kg"));
      const link = lone && kind === "checkbox" ? q.querySelector("label a[href]") : null;
      if (link) Q.append(textRow("Terms link", link.getAttribute("href"), (v) => (/^https:\/\/\S+$/.test(v) ? link.setAttribute("href", v) : toast("Use an address that starts with https://")), "https://"));
      b.append(Q2);
      if (!lone && ["radio", "checkbox", "select"].includes(kind)) { const O = h("div", { class: "sec" }); choiceMore(O, input, q); if (O.children.length) b.append(O); }
    // A quiz question: which answer is right (it scores 1, the rest 0).
      if (kind === "radio" && q.closest("[data-cl-quiz]")) {
        const Z = sec("Quiz");
        const right = group.find((g) => g.getAttribute("data-cl-score") === "1");
        Z.append(row("Correct answer", pick(right ? right.value : "Pick", group.map((g) => [g.value, () => { snap(); group.forEach((x) => x.setAttribute("data-cl-score", x === g ? "1" : "0")); commit(); }, g === right]))));
        p.append(Z);
      }
      // Limits on a typed answer.
      const attr = (el, a) => (v) => (v && /^-?\d+(\.\d+)?$/.test(v) ? el.setAttribute(a, v) : el.removeAttribute(a));
      if (["text", "textarea", "email", "tel", "url"].includes(kind)) { const A = sec("Validation"); A.append(textRow("Min characters", input.getAttribute("minlength"), attr(input, "minlength"), "None"), textRow("Max characters", input.getAttribute("maxlength"), attr(input, "maxlength"), "None")); p.append(A); }
      if (kind === "number") { const A = sec("Validation"); A.append(textRow("Min value", input.getAttribute("min"), attr(input, "min"), "None"), textRow("Max value", input.getAttribute("max"), attr(input, "max"), "None")); p.append(A); }
      if (kind === "radio" || kind === "select") jumpsSec(p, q, input);
      widthSec(b, input, pickTarget);
    });
    // The whole question keeps its style in a row of its own; a part of it (a choice, its label) shows Style open.
    if (pickTarget !== q) return "";
    fold(p, "style", P.style, "Style", "", (b) => quickStyle(b, pickTarget));
    return "question";
  }
  /**
   * A row that shows its value and opens in place (docs/forms-redesign-plan.md B6). Open rows stay open as the panel
   * draws again after each change.
   */
  function fold(p, id, icon, label, value, build) {
    const open = S.folds.has(id);
    const head = h("button", { type: "button", class: "frow", "aria-expanded": String(open), "data-fold": id, onclick: () => { if (open) S.folds.delete(id); else S.folds.add(id); panel(); } }, h("i", { html: SVG(icon, 14) }), h("span", { class: "fl", text: label }), h("span", { class: "fv", text: value || "" }), h("span", { class: "fc", html: SVG(P.chev, 12) }));
    const box = h("div", { class: `fx${open ? " open" : ""}` }, head);
    if (open) { const b = h("div", { class: "fbody" }); build(b); box.append(b); }
    p.append(box);
  }
  /** A setting with its name over it, full width (the question's words, its type). */
  const stackRow = (label, ctl) => h("div", { class: "stack" }, h("span", { class: "slbl", text: label }), ctl);
  const textBox = (label, value, set) => { const i = h("input", { class: "in", "aria-label": label }); i.value = value || ""; i.addEventListener("change", () => { snap(); set(i.value.trim()); commit(); }); i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); i.blur(); } }); return i; };
  /** A list kept in one setting ("Value::Words|Other"): a ranking's options, a grid's rows and columns. */
  function listSec(p, bl, attr, title) {
    const read = () => String(bl.getAttribute(attr) || "").split("|").map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf("::"); return i > 0 ? { value: x.slice(0, i), label: x.slice(i + 2) } : { value: x, label: x }; });
    const write = (items) => bl.setAttribute(attr, items.map((o) => (o.value === o.label ? o.label : `${o.value}::${o.label}`).replace(/\|/g, "/")).join("|"));
    const items = read();
    const S2 = sec(title);
    const list = h("div", { class: "opts" });
    items.forEach((o, i) => {
      const t = h("input", { class: "in", "aria-label": `${title} ${i + 1}` }); t.value = o.label;
      t.addEventListener("change", () => { const v = t.value.trim(); if (!v || v === o.label) return; snap(); const next = read(); next[i] = valueFollows(o.value, o.label) ? { value: uniqueValue(v, next.filter((_, k) => k !== i).map((x) => x.value)), label: v } : { ...o, label: v }; write(next); commit(); });
      t.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); t.blur(); } });
      const mv = (d) => { const next = read(); if (!next[i + d]) return; snap(); [next[i], next[i + d]] = [next[i + d], next[i]]; write(next); commit(); };
      list.append(h("div", { class: "opt" }, t, h("button", { class: "ib", "aria-label": "Move up", html: SVG(P.up, 13), disabled: i === 0 || null, onclick: () => mv(-1) }), h("button", { class: "ib", "aria-label": "Move down", html: SVG(P.down, 13), disabled: i === items.length - 1 || null, onclick: () => mv(1) }), h("button", { class: "ib", "aria-label": "Remove", html: SVG(P.x, 13), disabled: items.length < 2 || null, onclick: () => { snap(); write(read().filter((_, k) => k !== i)); commit(); } })));
    });
    S2.append(list, h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add`, onclick: () => { snap(); const next = read(); const v = uniqueValue(`${title.replace(/s$/, "")} ${next.length + 1}`, next.map((x) => x.value)); write([...next, { value: v, label: v }]); commit(); } })));
    p.append(S2);
  }
  /** A long list (a searchable list, time zones, languages): one option per line, edited as text. */
  function bulkSec(p, bl, attr, title) {
    const items = String(bl.getAttribute(attr) || "").split("|").map((x) => x.trim()).filter(Boolean);
    const S2 = sec(`${title} (${items.length})`);
    const t = h("textarea", { class: "in", rows: "8", "aria-label": title, style: "font-family:var(--mono);font-size:12px" });
    t.value = items.map((x) => (x.includes("::") ? x.slice(x.indexOf("::") + 2) : x)).join("\n");
    t.addEventListener("change", () => { const next = [...new Set(t.value.split("\n").map((x) => x.trim().replace(/\|/g, "/")).filter(Boolean))].slice(0, 10000); if (!next.length) return; snap(); bl.setAttribute(attr, next.join("|")); commit(); });
    S2.append(t, h("p", { class: "hint0", text: "One per line, up to 10,000." }));
    p.append(S2);
  }
  /** A dependent dropdown: the list it follows, and its options for each of that list's answers. */
  function mapSec(p, bl) {
    const by = bl.getAttribute("data-cl-by") || "";
    const parents = questions().filter((q) => q.options.length && q.name !== bl.getAttribute("data-cl-name"));
    const parent = parents.find((q) => q.name === by);
    const S2 = sec("Options for each answer");
    S2.append(row("Follows", pick(by || "Pick", parents.map((q) => [q.name, () => { snap(); bl.setAttribute("data-cl-by", q.name); commit(); }, q.name === by]))));
    const map = {};
    for (const line of String(bl.getAttribute("data-cl-map") || "").split("\n")) { const at = line.indexOf("=>"); if (at > 0) map[line.slice(0, at).trim()] = line.slice(at + 2).split("|").map((x) => x.trim()).filter(Boolean); }
    const write = () => bl.setAttribute("data-cl-map", Object.entries(map).filter(([, xs]) => xs.length).map(([k, xs]) => `${k}=>${xs.join("|")}`).join("\n"));
    for (const o of parent?.options || []) {
      const t = h("input", { class: "in", "aria-label": `Options for ${o.label}`, placeholder: "Option 1, Option 2" });
      t.value = (map[o.value] || []).join(", ");
      t.addEventListener("change", () => { snap(); map[o.value] = t.value.split(",").map((x) => x.trim().replace(/\|/g, "/")).filter(Boolean); write(); commit(); });
      S2.append(row(o.label, t));
    }
    p.append(S2);
  }
  /** Picture choice: each option's picture address. */
  function imagesSec(p, bl) {
    const opts = String(bl.getAttribute("data-cl-options") || "").split("|").filter(Boolean).map((x) => (x.includes("::") ? x.slice(x.indexOf("::") + 2) : x));
    const imgs = String(bl.getAttribute("data-cl-images") || "").split("|");
    const S2 = sec("Pictures");
    const setImg = (i, v) => { snap(); bl.setAttribute("data-cl-images", opts.map((_, k) => (k === i ? v : imgs[k] || "")).join("|")); commit(); panel(); };
    opts.forEach((o, i) => {
      const img = imgs[i] || "";
      // A library photo: its 640 wide copy, since a card is small.
      const pickBtn = h("button", { class: "pill", "aria-expanded": String(S.photoFor === i), text: img ? "Change" : "Add photo", onclick: () => { S.photoFor = S.photoFor === i ? null : i; panel(); } });
      S2.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: o }), h("div", { class: "phacts" }, img ? h("img", { src: img, alt: "", style: "width:40px;height:30px;object-fit:cover;border-radius:4px" }) : null, pickBtn, img ? h("button", { class: "ib", "aria-label": `Remove the photo for ${o}`, "data-tip": "Remove photo", html: SVG(P.del, 13), onclick: () => setImg(i, "") }) : null)));
      if (S.photoFor === i && api.pictures) S2.append(photoGrid(img, (pic) => { S.photoFor = null; setImg(i, (pic.sizes || []).includes(640) ? sizedUrl(pic.url, 640) : pic.url); }));
    });
    p.append(S2);
  }
  /** Product picker: each product's name and price. */
  function productsSec(p, bl) {
    const read = () => { const names = String(bl.getAttribute("data-cl-options") || "").split("|").filter(Boolean); const prices = String(bl.getAttribute("data-cl-prices") || "").split("|"); return names.map((n, i) => ({ n, price: prices[i] || "0" })); };
    const write = (xs) => { bl.setAttribute("data-cl-options", xs.map((x) => x.n.replace(/\|/g, "/")).join("|")); bl.setAttribute("data-cl-prices", xs.map((x) => x.price).join("|")); };
    const S2 = sec("Products");
    read().forEach((x, i) => {
      const n = h("input", { class: "in", "aria-label": `Product ${i + 1}` }); n.value = x.n;
      const pr = h("input", { class: "in", "aria-label": `Price of ${x.n}`, style: "max-width:84px" }); pr.value = x.price;
      n.addEventListener("change", () => { const v = n.value.trim(); if (!v) return; snap(); const xs = read(); xs[i].n = v; write(xs); commit(); });
      pr.addEventListener("change", () => { if (!/^\d+(\.\d{1,2})?$/.test(pr.value.trim())) return; snap(); const xs = read(); xs[i].price = pr.value.trim(); write(xs); commit(); });
      S2.append(h("div", { class: "opt" }, n, pr, h("button", { class: "ib", "aria-label": "Remove", html: SVG(P.x, 13), disabled: read().length < 2 || null, onclick: () => { snap(); write(read().filter((_, k) => k !== i)); commit(); } })));
    });
    S2.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add product`, onclick: () => { snap(); const xs = read(); write([...xs, { n: `Product ${xs.length + 1}`, price: "10" }]); commit(); } })));
    p.append(S2);
  }
  /** Repeating group: the small questions in each row, and how many rows. */
  function groupSec(p, bl) {
    const TYPES = [["text", "Short answer"], ["email", "Email"], ["phone", "Phone"], ["number", "Number"], ["date", "Date"]];
    const read = () => String(bl.getAttribute("data-cl-fields") || "").split("|").filter(Boolean).map((x) => { const at = x.lastIndexOf("::"); return { label: at > 0 ? x.slice(0, at) : x, type: at > 0 ? x.slice(at + 2) : "text" }; });
    const write = (xs) => bl.setAttribute("data-cl-fields", xs.map((x) => `${x.label.replace(/\|/g, "/")}::${x.type}`).join("|"));
    const S2 = sec("Questions in each row");
    read().forEach((x, i) => {
      const t = h("input", { class: "in", "aria-label": `Question ${i + 1}` }); t.value = x.label;
      t.addEventListener("change", () => { const v = t.value.trim(); if (!v) return; snap(); const xs = read(); xs[i].label = v; write(xs); commit(); });
      S2.append(h("div", { class: "opt" }, t, pick(TYPES.find(([v]) => v === x.type)?.[1] || "Short answer", TYPES.map(([v, tt]) => [tt, () => { snap(); const xs = read(); xs[i].type = v; write(xs); commit(); }, v === x.type])), h("button", { class: "ib", "aria-label": "Remove", html: SVG(P.x, 13), disabled: read().length < 2 || null, onclick: () => { snap(); write(read().filter((_, k) => k !== i)); commit(); } })));
    });
    S2.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add question`, disabled: read().length >= 6 || null, onclick: () => { snap(); write([...read(), { label: `Question ${read().length + 1}`, type: "text" }]); commit(); } })));
    S2.append(textRow("Max rows", bl.getAttribute("data-cl-max"), (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 20 ? bl.setAttribute("data-cl-max", v) : null), "5"), textRow("Button text", bl.getAttribute("data-cl-add"), (v) => (v ? bl.setAttribute("data-cl-add", v) : bl.removeAttribute("data-cl-add")), "Add another"));
    p.append(S2);
  }
  /** The rest of each block's settings: lists, the amount, the formula, a hidden value's source. */
  function blockMore(p, bl, type) {
    const set = (a) => (v) => (v ? bl.setAttribute(a, v) : bl.removeAttribute(a));
    if (type === "ranking") listSec(p, bl, "data-cl-options", "Options");
    if (type === "grid") { listSec(p, bl, "data-cl-rows", "Rows"); listSec(p, bl, "data-cl-cols", "Columns"); }
    const CUR = [["USD", "US dollar"], ["EUR", "Euro"], ["GBP", "Pound"], ["CAD", "Canadian dollar"], ["AUD", "Australian dollar"]];
    const curRow = () => { const c = bl.getAttribute("data-cl-currency") || "USD"; return row("Currency", pick(CUR.find(([v]) => v === c)?.[1] || c, CUR.map(([v, t]) => [t, () => { snap(); bl.setAttribute("data-cl-currency", v); commit(); }, v === c]))); };
    if (type === "payment") {
      const M = sec("Charge");
      const calcs = [...src.querySelectorAll('[data-cl-field="calc"],[data-cl-field="products"]')].map((c) => c.getAttribute("data-cl-name")).filter(Boolean);
      const from = bl.getAttribute("data-cl-from") || "";
      M.append(row("Amount", pick(from ? `The total: ${from}` : "A set amount", [["A set amount", () => { snap(); bl.removeAttribute("data-cl-from"); if (!bl.getAttribute("data-cl-amount")) bl.setAttribute("data-cl-amount", "49"); commit(); }, !from], ...calcs.map((c) => [`The total: ${c}`, () => { snap(); bl.setAttribute("data-cl-from", c); bl.removeAttribute("data-cl-amount"); commit(); }, from === c])])));
      if (!from) M.append(textRow("Price", bl.getAttribute("data-cl-amount"), (v) => (/^\d+(\.\d{1,2})?$/.test(v) ? bl.setAttribute("data-cl-amount", v) : null), "49"));
      M.append(curRow());
      M.append(swRow("Allow coupon codes", bl.hasAttribute("data-cl-coupons"), (on) => (on ? bl.setAttribute("data-cl-coupons", "") : bl.removeAttribute("data-cl-coupons"))));
      // Who takes the payment (docs/integrations-plan.md, Next step 12): Stripe, or the team's PayPal or Square.
      const via = bl.getAttribute("data-cl-pay-with") || "";
      const VIA = [["", "Stripe"], ["paypal", "PayPal"], ["square", "Square"]];
      M.append(row("Paid with", pick(VIA.find(([v]) => v === via)?.[1] || "Stripe", VIA.map(([v, t]) => [t, () => { snap(); v ? bl.setAttribute("data-cl-pay-with", v) : bl.removeAttribute("data-cl-pay-with"); commit(); }, v === via]))));
      p.append(M);
    }
    if (type === "list" && !bl.hasAttribute("data-cl-by")) { bulkSec(p, bl, "data-cl-options", "Options"); const M2 = sec("Picks"); M2.append(swRow("Allow several", bl.hasAttribute("data-cl-multi"), (on) => (on ? bl.setAttribute("data-cl-multi", "") : bl.removeAttribute("data-cl-multi")))); p.append(M2); }
    if (type === "list" && bl.hasAttribute("data-cl-by")) mapSec(p, bl);
    if (type === "pictures") { listSec(p, bl, "data-cl-options", "Options"); imagesSec(p, bl); const M2 = sec("Picks"); M2.append(swRow("Allow several", bl.hasAttribute("data-cl-multi"), (on) => (on ? bl.setAttribute("data-cl-multi", "") : bl.removeAttribute("data-cl-multi")))); p.append(M2); }
    if (type === "sum") { listSec(p, bl, "data-cl-options", "Options"); const M2 = sec("Points"); M2.append(textRow("Total", bl.getAttribute("data-cl-total"), (v) => (/^\d+$/.test(v) && Number(v) > 0 ? bl.setAttribute("data-cl-total", v) : null), "100")); p.append(M2); }
    if (type === "range") { const M2 = sec("Range"); for (const [a, t, ph] of [["data-cl-min", "Min value", "0"], ["data-cl-max", "Max value", "100"], ["data-cl-step", "Step", "1"]]) M2.append(textRow(t, bl.getAttribute(a), (v) => (/^-?\d+(\.\d+)?$/.test(v) ? bl.setAttribute(a, v) : null), ph)); p.append(M2); }
    if (type === "table" || type === "slots") { listSec(p, bl, "data-cl-rows", "Rows"); listSec(p, bl, "data-cl-cols", "Columns"); }
    if (type === "products") { productsSec(p, bl); const M2 = sec("Price"); M2.append(curRow()); p.append(M2); }
    if (type === "amount") { const M2 = sec("Amounts"); M2.append(textRow("Amounts", String(bl.getAttribute("data-cl-amounts") || "").split("|").join(", "), (v) => { const xs = v.split(/[\s,|]+/).map(Number).filter((n) => n > 0); if (xs.length) bl.setAttribute("data-cl-amounts", xs.slice(0, 8).join("|")); }, "10, 25, 50"), curRow()); p.append(M2); }
    if (type === "group") groupSec(p, bl);
    if (type === "record") { const M2 = sec("Recording"); const kinds = (bl.getAttribute("data-cl-kinds") || "audio").split(/\s+/); M2.append(swRow("Allow video", kinds.includes("video"), (on) => bl.setAttribute("data-cl-kinds", on ? "audio video" : "audio"))); p.append(M2); }
    if (type === "image") { const M2 = sec("Image"); M2.append(textRow("Image address", bl.getAttribute("data-cl-src"), (v) => (!v || /^https:\/\/\S+$/.test(v) ? bl.setAttribute("data-cl-src", v) : toast("Use an address that starts with https://")), "https://"), textRow("Alt text", bl.getAttribute("data-cl-alt"), (v) => bl.setAttribute("data-cl-alt", v))); p.append(M2); }
    if (type === "video") { const M2 = sec("Video"); M2.append(textRow("Video link", bl.getAttribute("data-cl-src"), (v) => bl.setAttribute("data-cl-src", v), "https://youtube.com/watch?v=")); M2.append(h("p", { class: "hint0", text: "YouTube, Vimeo or Loom." })); p.append(M2); }
    if (type === "calc" && bl.hasAttribute("data-cl-quiz")) {
      const C = sec("Score");
      C.append(h("p", { class: "hint0", text: "Adds up the quiz questions: 1 point for each correct answer." }));
      p.append(C);
      return;
    }
    if (type === "calc") {
      const C = sec("Calculation");
      C.append(textRow("Formula", bl.getAttribute("data-cl-formula"), set("data-cl-formula"), "{guests} * 38"));
      const f = bl.getAttribute("data-cl-format") || "number";
      C.append(row("Shows as", pick({ number: "Number", money: "Money", percent: "Percent" }[f] || f, [["Number", () => { snap(); bl.removeAttribute("data-cl-format"); commit(); }, f === "number"], ["Money", () => { snap(); bl.setAttribute("data-cl-format", "money"); commit(); }, f === "money"], ["Percent", () => { snap(); bl.setAttribute("data-cl-format", "percent"); commit(); }, f === "percent"]])));
      if (f === "money") C.append(curRow());
      C.append(textRow("Decimals", bl.getAttribute("data-cl-decimals"), (v) => (/^[0-4]$/.test(v) ? bl.setAttribute("data-cl-decimals", v) : bl.removeAttribute("data-cl-decimals")), "0"));
      C.append(swRow("Hide on the form", bl.hasAttribute("data-cl-hide"), (on) => (on ? bl.setAttribute("data-cl-hide", "") : bl.removeAttribute("data-cl-hide"))));
      const names = [...allNames()].filter((n) => n !== bl.getAttribute("data-cl-name"));
      if (names.length) C.append(h("p", { class: "hint0", text: `Use answers in braces: ${names.slice(0, 6).map((n) => `{${n}}`).join(", ")}` }));
      p.append(C);
    }
    if (type === "hidden") {
      const Hh = sec("Value");
      const from = bl.getAttribute("data-cl-from") || "param";
      const FROM = [["param", "A value in the link"], ["page", "The page address"], ["referrer", "Where they came from"], ["static", "A set value"]];
      Hh.append(row("Comes from", pick(FROM.find(([v]) => v === from)?.[1] || from, FROM.map(([v, t]) => [t, () => { snap(); bl.setAttribute("data-cl-from", v); commit(); }, v === from]))));
      if (from === "param") Hh.append(textRow("Link value", bl.getAttribute("data-cl-param"), set("data-cl-param"), "ref"));
      if (from === "static") Hh.append(textRow("Value", bl.getAttribute("data-cl-value"), set("data-cl-value")));
      p.append(Hh);
    }
  }
  // A button's words (Start, Next, Send): typed here or right on the button.
  function buttonSettings(p, el) {
    const B = h("div", { class: "sec" }, h("h4", { text: "Button" }));
    B.append(textRow("Text", el.textContent.trim(), (v) => { if (v) el.textContent = v.slice(0, 80); }, el.hasAttribute("data-cl-start") ? "Start" : "Send"));
    p.append(B);
  }
  // Text: put an earlier answer in it.
  function textSettings(p, el) {
    // Earlier answers first; a later one works too (a heading that fills in as they type).
    const all = [...src.querySelectorAll(CONTROLS)].filter((c) => c.getAttribute("data-cl-field") !== "hidden");
    const earlier = all.filter((c) => el.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_PRECEDING);
    const names = [...new Set([...earlier, ...all].map(nameIn))].filter(Boolean);
    const T = h("div", { class: "sec" }, h("h4", { text: "Text" }));
    const b = h("button", { class: "pill", html: `${SVG(P.plus, 14)}Insert field value`, disabled: !names.length || null });
    b.onclick = () => openMenu(b, names.map((n) => h("button", { class: "mi small", role: "menuitem", text: `{${n}}`, onclick: () => { closeMenu(); snap(); el.textContent = `${(el.textContent || "").trimEnd()} {${n}}`; commit(); toast("Inserted. It shows the respondent's answer."); } })), 220);
    T.append(h("div", {}, b));
    if (el.hasAttribute("data-cl-pipe")) T.append(h("p", { class: "hint0", text: "Values in braces show the respondent's answers." }));
    p.append(T);
  }

  // The Form tab: the look for the whole form (written into the form's CSS, over the brand's) and hidden values.
  const ruleSet = (sel, pairs) => { snap(); const r = rules(); r[sel] = r[sel] || {}; for (const [k, v] of pairs) { if (v === "" || v == null) delete r[sel][k]; else r[sel][k] = v; } writeRules(r); commit(); };
  const ruleGet = (sel, k) => rules()[sel]?.[k] || "";
  const FONTS = [["", "Theme default"], ["Inter", "Inter"], ["DM Sans", "DM Sans"], ["Manrope", "Manrope"], ["Fraunces", "Fraunces"], ["Playfair Display", "Playfair Display"], ["Space Grotesk", "Space Grotesk"]];
  function setFont(f) {
    let css = body().css.replace(/@import url\("https:\/\/fonts\.googleapis\.com\/css2\?family=[^"]*"\);\s*\/\* form font \*\/\n?/g, "");
    if (f) css = `@import url("https://fonts.googleapis.com/css2?family=${f.replace(/ /g, "+")}:wght@400;500;600;700&display=swap"); /* form font */\n${css}`;
    body().css = css;
    ruleSet(":root", [["--brand-font", f ? `"${f}", system-ui, sans-serif` : ""], ["--brand-head", f ? `"${f}", system-ui, sans-serif` : ""]]);
  }
  /** A theme to pick: the workspace's brands, then the gallery's styles. A style switches at once (undo puts it back). */
  function useStyle(id) {
    if (!cur) return;
    snap();
    cur.brandId = ""; body().style = id; body().styleCss = styleCssById(id);
    changed(); brandUi(); draw(); refresh(); renderLog();
    toast(`${styleName(id)} applied. Undo with Cmd+Z.`);
  }
  // The styles grid: the look menu under the brand button shows it (the Theme tab keeps the changes on top of it).
  function stylesGrid(after) {
    const grid = h("div", { class: "themes", role: "group", "aria-label": "Styles" });
    for (const th of THEMES) grid.append(h("button", { class: "th", "aria-pressed": String(body().style === th.id), "aria-label": `${th.name} style`, onclick: () => { after?.(); useStyle(th.id); } }, h("span", { class: "sw2", style: `background:${th.bg}` }, h("i", { style: `background:${th.card}` }, h("u", { style: `background:${th.accent}` }))), h("span", { class: "nm", text: th.name })));
    return grid;
  }
  function screenEl() {
    const v = S.view;
    if (v === "cover") return src.querySelector("[data-cl-cover]");
    if (v === "thanks") return src.querySelector("[data-cl-thanks]");
    if (typeof v !== "number") return null;
    const st = stepsIn(src);
    return st.length ? st[v] || null : src.querySelector("form");
  }
  /** Welcome screen (Add page's first item): a first screen with the title, a line and Start, before the questions. */
  function addCover() {
    if (src.querySelector("[data-cl-cover]")) return;
    snap();
    const title = (src.querySelector("h1")?.textContent || cur?.name || "Welcome").trim().slice(0, 120);
    const el = clean('<section data-cl-cover><h1 class="heading"></h1><p class="text"></p><button type="button" class="btn" data-cl-start>Start</button></section>').firstElementChild;
    el.querySelector("h1").textContent = title;
    el.querySelector("p").textContent = (src.querySelector("header .text")?.textContent || "").trim().slice(0, 300) || "It takes about a minute.";
    [el, ...el.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
    (src.querySelector(".page") || src).prepend(el);
    S.view = "cover"; S.sel = null; S.design = false;
    commit(); panel();
  }
  /** The library's photos to pick from, an upload first. */
  function photoGrid(current, choose) {
    const grid = h("div", { class: "phgrid", role: "group", "aria-label": "Photos" });
    const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", hidden: true });
    const up = h("button", { class: "phup", "aria-label": "Upload a photo", html: `${SVG(P.imgUp, 20)}<span>Upload</span>`, onclick: () => file.click() });
    file.addEventListener("change", async () => {
      const f = file.files?.[0]; if (!f) return;
      up.disabled = true;
      try { const pic = await api.uploadPicture(f); if (alive) choose(pic); } catch (e) { toast(userMessage(e) || "Couldn't upload this photo. Try again."); up.disabled = false; }
    });
    grid.append(up, file);
    const small = (pic) => ((pic.sizes || []).includes(640) ? sizedUrl(pic.url, 640) : pic.url);
    api.pictures().then((list) => { if (!alive) return; for (const pic of list) grid.append(h("button", { "aria-label": pic.name || "Photo", "aria-pressed": String(pic.url === current || small(pic) === current), onclick: () => choose(pic) }, h("img", { src: small(pic), alt: "", loading: "lazy" }))); }, () => toast("Couldn't load your photos. Try again."));
    return grid;
  }
  /** Photo: the screen in view's photo from the library or an upload, where it goes, the spot kept in view, its words. */
  function photoSec(p, screen) {
    const el = screen || screenEl();
    if (!el || !api.pictures) return;
    const page = el.hasAttribute("data-cl-step") || el.tagName === "FORM";
    const url = el.getAttribute("data-cl-media") || "";
    const set = (pairs) => { snap(); for (const [k, v] of pairs) v ? el.setAttribute(k, v) : el.removeAttribute(k); commit(); panel(); };
    const Ph = h("div", { class: "sec" }, h("h4", { text: "Photo" }));
    if (url) Ph.append(h("img", { class: "phthumb", src: widthsOf(url, el.getAttribute("data-cl-sizes")).includes(640) ? sizedUrl(url, 640) : url, alt: "" }));
    const acts = h("div", { class: "phacts" }, h("button", { class: "pill", "aria-expanded": String(!!S.photoLib), html: `${SVG(P.image, 14)}<span>${url ? "Change photo" : "Add photo"}</span>`, onclick: () => { S.photoLib = !S.photoLib; panel(); } }));
    if (url) acts.append(h("button", { class: "ib", "data-tip": "Remove photo", "aria-label": "Remove photo", html: SVG(P.del, 14), onclick: () => set([["data-cl-media", ""], ["data-cl-sizes", ""], ["data-cl-layout", ""], ["data-cl-focus", ""], ["data-cl-alt", ""]]) }));
    Ph.append(acts);
    if (S.photoLib) Ph.append(photoGrid(url, (pic) => {
      const side = S.photoSide; S.photoLib = false; S.photoSide = false;
      let lay = el.getAttribute("data-cl-layout") || (page ? "top" : el.hasAttribute("data-cl-cover") ? "left" : "behind");
      if (side) lay = "left";
      set([["data-cl-media", pic.url], ["data-cl-sizes", (pic.sizes || []).join(",")], ["data-cl-layout", lay]]);
    }));
    if (url) {
      const lay = el.getAttribute("data-cl-layout") || "";
      const opts = [["left", "Left"], ["right", "Right"], ["top", "Top"], ...(page ? [] : [["behind", "Behind"]])];
      Ph.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Place" }), choice("Place", opts, lay, (v) => set([["data-cl-layout", v]]))));
      const fo = el.getAttribute("data-cl-focus") || "50,50";
      const f3 = h("div", { class: "focus3", role: "group", "aria-label": "Keep in view" });
      for (const y of [15, 50, 85]) for (const x of [15, 50, 85]) { const v = `${x},${y}`; f3.append(h("button", { "aria-label": `${y === 15 ? "Top" : y === 50 ? "Middle" : "Bottom"} ${x === 15 ? "left" : x === 50 ? "center" : "right"}`, "aria-pressed": String(fo === v), onclick: () => set([["data-cl-focus", v === "50,50" ? "" : v]]) })); }
      Ph.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Keep in view" }), f3));
      const alt = h("input", { class: "in", "aria-label": "Words for screen readers", placeholder: "What the photo shows" });
      alt.value = el.getAttribute("data-cl-alt") || "";
      alt.addEventListener("change", () => set([["data-cl-alt", alt.value.trim().slice(0, 200)]]));
      Ph.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Words for screen readers" }), alt));
    }
    p.append(Ph);
  }
  /**
   * Design, with nothing picked (Youform's design panel): the theme (from the gallery), then Basic (colors, alignment,
   * font, size, logo, corners, progress bar) or Advanced (Form, Typography, Inputs, Choices, Buttons, each opening on
   * its own). Every change goes into the form's own CSS, over the theme, and Reset takes Advanced's back out.
   */
  /** A color as the form shows it now: the first of `probe`'s elements, read for `css`. */
  const shown = (probe, css) => { for (const q of probe.split("|")) { const el = root.querySelector(q); if (el) { const c = getComputedStyle(el)[css]; if (c && c !== "rgba(0, 0, 0, 0)") return c; } } return ""; };
  const hexOf = (c) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}` : c; };
  function varColor(label, sel, prop, probe, css) {
    const v = ruleGet(sel, prop), c = v || shown(probe, css);
    const b = h("button", { class: "colorrow", "aria-label": label }, h("span", { class: "dot" }, h("i", { style: `background:${c}` })), h("span", { class: `v${v ? "" : " ph"}`, text: v || hexOf(c) || "Theme default" }));
    b.onclick = () => {
      const pal = h("div", { class: "pal" });
      for (const [val, hex, nm] of [...brandColors(), ["#ffffff", "#ffffff", "white"], ["#111111", "#111111", "black"], ["#0c8c5e", "#0c8c5e", "green"], ["#1e6bf0", "#1e6bf0", "blue"], ["#5429d6", "#5429d6", "violet"], ["#d9480f", "#d9480f", "orange"]]) pal.append(h("button", { "aria-label": nm, title: nm, style: `background:${hex}`, onclick: () => { closeMenu(); ruleSet(sel, [[prop, val]]); } }));
      const hx = h("input", { class: "in", placeholder: "#hex", value: v, "aria-label": `${label} value` });
      hx.addEventListener("keydown", (e) => { if (e.key === "Enter") { closeMenu(); ruleSet(sel, [[prop, hx.value.trim()]]); } });
      openMenu(b, [pal, h("div", { style: "padding:0 8px 8px;display:flex;gap:6px" }, hx, h("button", { class: "pill", text: "Reset", onclick: () => { closeMenu(); ruleSet(sel, [[prop, ""]]); } }))]);
    };
    return b;
  }
  /** Rule changes made by Advanced, so Reset can take them all out at once. */
  const ADV = [[".page .form-card", ["max-width", "background", "box-shadow", "border", "padding"]], [":root", ["--brand-card-radius", "--brand-radius", "--brand-btn-radius", "--brand-field", "--brand-bw"]], ["h1.heading", ["font-size"]], [".label", ["font-weight", "font-size"]], [".field", ["border-color", "border-width", "border-radius", "padding-inline"]], [".choice", ["border-color", "background", "min-height"]], [".page .choices", ["gap"]], [".btn", ["min-height", "padding", "width", "font-size"]]];
  /** Picture sizes on the Design tab (docs/forms-redesign-plan.md B7): looks shown, and swatches offered. */
  const LOOKS_SHOWN = 5;
  const SWATCHES_SHOWN = 8;
  const BRAND_SWATCHES = 3;
  /** Corners for the whole form: fields, buttons and the card, as Square, Soft (the theme's own) or Round. */
  const CORNERS = [["square", "Square", [["--brand-radius", "2px"], ["--brand-btn-radius", "2px"], ["--brand-card-radius", "4px"]]], ["soft", "Soft", [["--brand-radius", ""], ["--brand-btn-radius", ""], ["--brand-card-radius", ""]]], ["round", "Round", [["--brand-radius", "14px"], ["--brand-btn-radius", "999px"], ["--brand-card-radius", "24px"]]]];
  const SWATCH_COLORS = [["#111111", "black"], ["#1e6bf0", "blue"], ["#0c8c5e", "green"], ["#5429d6", "violet"], ["#d9480f", "orange"], ["#c2255c", "pink"]];
  /**
   * The Design tab (docs/forms-redesign-plan.md B7): Look as small pictures (your brand first, five styles, All 18
   * opens the gallery), Layout as three pictures, the button and accent color, Font, Corners, Progress bar and Logo;
   * Background, Custom CSS and More styling fold away. Every change goes into the form's own CSS, over the theme.
   */
  function designSec(p) {
    if (!cur) return;
    const D = h("div", { class: "sec dsec" });
    const row = (label, ctl) => h("div", { class: "row2" }, h("span", { class: "lbl", text: label }), ctl);
    const segOf = choice;
    const sw = (label, on, fn) => h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: fn }));
    const head = (t) => h("span", { class: "slbl", text: t });
    // Button and accent: the brand's own colors first, then a few that read on white.
    const now = ruleGet(":root", "--brand-primary");
    const shownNow = hexOf(shown(".btn", "backgroundColor"));
    const sws = h("div", { class: "swatches", role: "group", "aria-label": "Button and accent" });
    const offered = [...brandColors().filter(([, hex]) => hex.startsWith("#")).slice(0, BRAND_SWATCHES).map(([, hex, nm]) => [hex, nm]), ...SWATCH_COLORS].filter(([hex], i, all) => all.findIndex(([x]) => x.toLowerCase() === hex.toLowerCase()) === i).slice(0, SWATCHES_SHOWN);
    // Reads "#1e6bf0" and "#fff" (as "#ffffff") for their brightness; rejects "blue". Try it at https://regex101.com/
    const lum = (raw) => { const hex = /^#[0-9a-f]{3}$/i.test(raw) ? `#${[...raw.slice(1)].map((c) => c + c).join("")}` : raw; const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex); return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 0; };
    const setAccent = (hex) => ruleSet(":root", [["--brand-primary", hex], ["--brand-on-primary", hex ? (lum(hex) > 0.6 ? "#111111" : "#ffffff") : ""]]);
    offered.forEach(([hex, nm]) => sws.append(h("button", { type: "button", class: "swc", "aria-label": nm, "data-tip": nm, "aria-pressed": String((now || shownNow).toLowerCase() === hex.toLowerCase()), style: `background:${hex}`, onclick: () => setAccent(hex) })));
    const more = h("button", { type: "button", class: "swc add", "aria-label": "Another color", "data-tip": "Another color", html: SVG(P.plus, 13) });
    more.onclick = () => {
      const hx = h("input", { class: "in", placeholder: "#hex", value: now, "aria-label": "Button and accent value" });
      hx.addEventListener("keydown", (e) => { if (e.key === "Enter") { closeMenu(); setAccent(hx.value.trim()); } });
      openMenu(more, [h("div", { style: "padding:8px;display:flex;gap:6px" }, hx, h("button", { class: "pill", text: "Reset", onclick: () => { closeMenu(); setAccent(""); } }))]);
      setTimeout(() => hx.focus(), 0);
    };
    sws.append(more);
    D.append(h("div", { class: "stack" }, head("Button and accent"), sws));
    const font = (/^"([^"]+)"/.exec(ruleGet(":root", "--brand-font")) || [])[1] || "";
    D.append(row("Font", pick(FONTS.find(([v]) => v === font)?.[1] || font, FONTS.map(([v, t]) => [t, () => setFont(v), v === font]), "Font")));
    const r0 = ruleGet(":root", "--brand-radius");
    const corner = (CORNERS.find(([, , vals]) => vals[0][1] === r0) || CORNERS[1])[0];
    D.append(row("Corners", h("div", { class: "seg", role: "group", "aria-label": "Corners" }, ...CORNERS.map(([v, t, vals]) => h("button", { "aria-pressed": String(v === corner), text: t, onclick: () => ruleSet(":root", vals) })))));
    const steps = stepsIn(src);
    if (steps.length > 1) {
      const bar = src.querySelector("[data-cl-progress]");
      const on = !!bar && !bar.hasAttribute("hidden");
      D.append(row("Progress bar", sw("Progress bar", on, () => {
        snap();
        if (bar) on ? bar.setAttribute("hidden", "") : bar.removeAttribute("hidden");
        else { const b2 = clean('<div class="bar" data-cl-progress><i></i></div>').firstElementChild; [b2, ...b2.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq))); steps[0].before(b2); }
        commit();
      })));
    }
    const logoOff = ruleGet(".page .logo", "display") === "none";
    D.append(row("Logo", sw("Logo", !logoOff, () => ruleSet(".page .logo", [["display", logoOff ? "" : "none"]]))));
    p.append(D);
    const bgNow = ruleGet(":root", "--brand-bg");
    const shot = screenEl()?.getAttribute("data-cl-media");
    let bgWords = "Theme";
    if (shot) bgWords = "Photo";
    else if (bgNow) bgWords = bgNow;
    fold(p, "dbg", P.image, "Background", bgWords, (b) => {
      b.append(row("Color", varColor("Background", ":root", "--brand-bg", ".page .form-card|.page|.cl-root", "backgroundColor")));
      photoSec(b);
    });
    fold(p, "dcss", P.code, "Custom CSS", "", (b) => {
      const box = h("textarea", { class: "in code", rows: "10", spellcheck: "false", "aria-label": "Custom CSS" });
      box.value = body().css || "";
      b.append(box, h("div", {}, h("button", { class: "pill", text: "Apply", onclick: () => { if (box.value === body().css) return; snap(); body().css = box.value; changed(); draw(); refresh(); } })));
    });
    fold(p, "dmore", P.style, "More styling", "", (b) => {
      const M = h("div", { class: "sec" });
      M.append(
        row("Questions", varColor("Questions", ":root", "--brand-text", ".label|.heading", "color")),
        row("Answers", varColor("Answers", ".field", "color", ".field|.choice", "color")),
        row("Button text", varColor("Button text", ":root", "--brand-on-primary", ".btn", "color")),
      );
      const D = M;
      const al = ruleGet(".page .form-card", "text-align") || "left";
      D.append(row("Alignment", segOf("Alignment", [["left", "Left"], ["center", "Center"]], al, (v) => { snap(); const r = rules(); const put = (sel, pairs) => { r[sel] = r[sel] || {}; for (const [k, x] of pairs) { if (!x) delete r[sel][k]; else r[sel][k] = x; } if (!Object.keys(r[sel]).length) delete r[sel]; }; const c = v === "center"; put(".page .form-card", [["text-align", c ? "center" : ""]]); put(".page .nav", [["justify-content", c ? "center" : ""]]); put(".page .choices", [["justify-items", c ? "center" : ""]]); writeRules(r); commit(); })));
      const fs = ruleGet(".page.page", "font-size");
      D.append(row("Font size", segOf("Font size", [["14px", "Small"], ["", "Medium"], ["17px", "Large"]], fs, (v) => ruleSet(".page.page", [["font-size", v]]))));
      const group = (id, title, build) => {
        const open = S.dopen === id;
        const g = h("div", { class: "agroup" }, h("button", { class: "ahead", "aria-expanded": String(open), onclick: () => { S.dopen = open ? "" : id; panel(); } }, h("span", { text: title }), h("span", { html: SVG(open ? P.up : P.down, 13) })));
        if (open) g.append(h("div", { class: "abody" }, ...build()));
        return g;
      };
      const LINE = "color-mix(in srgb, var(--brand-text) 24%, transparent)";
      D.append(
        group("form", "Form", () => {
          const wd = ruleGet(".page .form-card", "max-width");
          const card = ruleGet(".page .form-card", "background") !== "transparent";
          const cr = ruleGet(":root", "--brand-card-radius");
          return [
            row("Width", segOf("Width", [["520px", "Narrow"], ["", "Default"], ["760px", "Wide"]], wd, (v) => ruleSet(".page .form-card", [["max-width", v]]))),
            row("Card", sw("Show questions in a card", card, () => ruleSet(".page .form-card", card ? [["background", "transparent"], ["box-shadow", "none"], ["border", "0"], ["padding", "0"]] : [["background", ""], ["box-shadow", ""], ["border", ""], ["padding", ""]]))),
            row("Card corners", segOf("Card corners", [["4px", "None"], ["", "Default"], ["28px", "Large"]], cr, (v) => ruleSet(":root", [["--brand-card-radius", v]]))),
          ];
        }),
        group("type", "Typography", () => [
          row("Title size", segOf("Title size", [["24px", "Small"], ["", "Default"], ["40px", "Large"]], ruleGet("h1.heading", "font-size"), (v) => ruleSet("h1.heading", [["font-size", v]]))),
          row("Questions", segOf("Question weight", [["400", "Regular"], ["", "Default"], ["700", "Bold"]], ruleGet(".label", "font-weight"), (v) => ruleSet(".label", [["font-weight", v]]))),
        ]),
        group("inputs", "Inputs", () => {
          const fv = ruleGet(":root", "--brand-field"), fu = ruleGet(".field", "border-width");
          const now = fu ? "line" : fv === "transparent" ? "outline" : fv ? "fill" : "";
          const LOOKS = { "": [[["--brand-field", ""], ["--brand-bw", ""]], []], fill: [[["--brand-field", "color-mix(in srgb, var(--brand-primary) 7%, var(--brand-surface))"], ["--brand-bw", "0px"]], []], outline: [[["--brand-field", "transparent"], ["--brand-bw", "1px"]], [["border-color", LINE]]], line: [[["--brand-field", "transparent"], ["--brand-bw", "1px"]], [["border-color", LINE], ["border-width", "0 0 1px 0"], ["border-radius", "0"], ["padding-inline", "0"]]] };
          const look = (k) => { snap(); const r = rules(); const put = (sel, pairs) => { r[sel] = r[sel] || {}; for (const [a, x] of pairs) { if (x === "") delete r[sel][a]; else r[sel][a] = x; } if (!Object.keys(r[sel]).length) delete r[sel]; }; const [rv, f] = LOOKS[k]; put(":root", rv); put(".field", [["border-color", ""], ["border-width", ""], ["border-radius", ""], ["padding-inline", ""], ...f]); put(".choice", [["border-color", f.length ? LINE : ""]]); writeRules(r); commit(); };
          return [
            row("Style", segOf("Field style", [["", "Theme"], ["fill", "Filled"], ["outline", "Outlined"], ["line", "Line"]], now, look)),
            row("Corners", segOf("Field corners", [["2px", "None"], ["", "Default"], ["14px", "Large"]], ruleGet(":root", "--brand-radius"), (v) => ruleSet(":root", [["--brand-radius", v]]))),
          ];
        }),
        group("choices", "Choices", () => [
          row("Boxes", sw("Choices in boxes", ruleGet(".choice", "background") !== "transparent", () => { const off = ruleGet(".choice", "background") === "transparent"; ruleSet(".choice", off ? [["background", ""], ["border-color", ""], ["min-height", ""]] : [["background", "transparent"], ["border-color", "transparent"], ["min-height", "32px"]]); })),
          row("Spacing", segOf("Choice spacing", [["4px", "Tight"], ["", "Default"], ["14px", "Roomy"]], ruleGet(".page .choices", "gap"), (v) => ruleSet(".page .choices", [["gap", v]]))),
        ]),
        group("buttons", "Buttons", () => {
          const br = ruleGet(":root", "--brand-btn-radius");
          return [
            row("Shape", segOf("Button shape", [["4px", "Square"], ["", "Theme"], ["999px", "Pill"]], br, (v) => ruleSet(":root", [["--brand-btn-radius", v]]))),
            row("Size", segOf("Button size", [["36px", "Small"], ["", "Medium"], ["54px", "Large"]], ruleGet(".btn", "min-height"), (v) => ruleSet(".btn", [["min-height", v], ["padding", v === "54px" ? "0 30px" : v ? "0 16px" : ""], ["font-size", v === "54px" ? "16px" : ""]]))),
            row("Full width", sw("Full width buttons", ruleGet(".btn", "width") === "100%", () => ruleSet(".btn", [["width", ruleGet(".btn", "width") === "100%" ? "" : "100%"]]))),
          ];
        }),
        h("button", { class: "pill resetadv", text: "Reset advanced settings", onclick: () => { snap(); const r = rules(); for (const [sel, props] of ADV) { if (!r[sel]) continue; for (const k of props) delete r[sel][k]; if (!Object.keys(r[sel]).length) delete r[sel]; } writeRules(r); commit(); toast("Advanced settings reset"); } }),
      );
      b.append(M);
    });
  }
  /** Layout as three pictures: all the questions at once, one at a time, or a picture beside the questions. */
  function layoutSec(p) {
    const f = src.querySelector("form");
    if (!f) return;
    const one = f.hasAttribute("data-cl-one");
    const scr = screenEl();
    const lay = scr?.getAttribute("data-cl-media") ? scr.getAttribute("data-cl-layout") || "" : "";
    const side = !one && (lay === "left" || lay === "right");
    let nowIs = "all";
    if (one) nowIs = "one";
    else if (side) nowIs = "side";
    const set = (v) => {
      if (v === nowIs) return;
      if (v === "side" && !scr?.getAttribute("data-cl-media")) { S.photoSide = true; S.photoLib = true; S.folds.add("dbg"); panel(); return; }
      snap();
      if (v === "one") f.setAttribute("data-cl-one", ""); else f.removeAttribute("data-cl-one");
      if (v === "side") scr.setAttribute("data-cl-layout", "left");
      else if (side) scr.setAttribute("data-cl-layout", "top");
      commit(); panel();
    };
    const pic = (v, label, aria, parts) => h("button", { type: "button", class: "lay", "aria-pressed": String(v === nowIs), "aria-label": aria, onclick: () => set(v) }, h("span", { class: `lp ${v}`, "aria-hidden": "true", html: parts }), h("span", { class: "lt", text: label }));
    const bars = (n) => Array.from({ length: n }, () => "<i></i>").join("");
    p.append(h("div", { class: "sec" }, h("span", { class: "slbl", text: "Layout" }), h("div", { class: "lays" },
      pic("all", "All at once", "All questions at once", bars(3)),
      pic("one", "One at a time", "One question at a time", "<i></i><u></u>"),
      pic("side", "Picture side", "Picture beside the questions", `<b></b><span>${bars(2)}</span>`))));
  }
  /** A look's colors for its preview: a style's own, or what a brand's CSS sets. */
  const varOf = (css, k) => (new RegExp(`--brand-${k}\\s*:\\s*([^;}]+)`).exec(css || "") || [])[1]?.trim();
  function lookOf(b) {
    if (b?.style) { const th = THEMES.find((t) => t.id === b.style) || THEMES[0]; return { bg: th.card, page: th.bg, text: th.text, accent: th.accent, ink: th.accentInk, r: Math.min(th.btnRadius, 18) }; }
    return { bg: varOf(b?.css, "bg") || "#ffffff", page: varOf(b?.css, "bg") || "#ffffff", text: varOf(b?.css, "text") || "#111111", accent: varOf(b?.css, "primary") || "#111111", ink: varOf(b?.css, "on-primary") || "#ffffff", r: 8 };
  }
  /**
   * Design's one place for the look: a card with the theme's colors, its name, whether it's your brand or a style,
   * and Change, which opens the gallery. Under it, the industry the site told Tia, and the state of reading a look.
   */
  function themeCard(p) {
    if (!cur) return;
    const b = brandOf(cur);
    const pic = (lk) => h("span", { class: "lkp", "aria-hidden": "true", style: `background:${lk.page}` }, h("span", { class: "lkc", style: `background:${lk.bg}` }, h("i", { style: `background:${lk.text}` }), h("i", { style: `background:${lk.text};opacity:.35` }), h("u", { style: `background:${lk.accent};border-radius:${Math.min(lk.r, 6)}px` })));
    const tile = (name, on, lk, fn) => h("button", { type: "button", class: "lkt", "aria-pressed": String(on), "aria-label": `${name} theme`, onclick: fn }, pic(lk), h("span", { class: "lkn", text: name }));
    const grid = h("div", { class: "lks", id: "themeCard" });
    // Your brand first (the one in use, else the workspace's first), then five styles, the one in use among them.
    const mine = (b && !b.style && b) || brands[0];
    if (mine) grid.append(tile(mine.name, !body().style && cur.brandId === mine.id, lookOf(mine), () => useBrand(mine.id)));
    const using = THEMES.find((t) => t.id === body().style);
    const five = THEMES.slice(0, LOOKS_SHOWN);
    if (using && !five.includes(using)) five[LOOKS_SHOWN - 1] = using;
    five.forEach((th) => grid.append(tile(th.name, body().style === th.id, lookOf({ style: th.id }), () => useStyle(th.id))));
    const sec = h("div", { class: "sec themesec" }, h("div", { class: "shead" }, h("span", { class: "slbl", text: "Look" }), h("button", { type: "button", class: "lnk", id: "themeChange", text: `All ${THEMES.length}`, onclick: themeGallery })), grid);
    if (b?.profile) {
      const pb = h("button", { class: "profile", id: "themeProfile", "aria-haspopup": "menu", "aria-label": "Industry, country and language" }, h("span", { text: profileWords(b.profile) }), h("span", { html: SVG(P.chev, 12), style: "display:inline-flex;color:var(--muted)" }));
      pb.onclick = () => profileMenu(pb);
      sec.append(pb);
    }
    if (b && looking.has(b.id)) { const st = h("div", { class: "bstatus", id: "brandStatus", html: tiaSvg(16, true) }); st.append(h("span", { text: `Reading ${b.name}'s look` })); sec.append(st); }
    else if (b?.lookErr) sec.append(h("div", { class: "bstatus err", id: "brandStatus" }, h("span", { text: b.lookErr }), h("button", { class: "pill", text: "Try again", onclick: () => void readLook(b, true) })));
    p.append(sec);
  }
  /**
   * The theme gallery: your brands first (learn one from your site, pick one, delete one), then every style, each as
   * a card in its own colors. A pick applies at once (undo puts it back).
   */
  let galleryDel = "";
  function themeGallery() {
    closeMenu();
    $("themeDlg")?.remove();
    const grids = h("div", { class: "tbody2" });
    const dlg = h("div", { class: "dlg", id: "themeDlg" });
    const close = () => { galleryDel = ""; dlg.remove(); };
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    const card = (name, on, look, fn) => h("button", { class: "tcard", "aria-pressed": String(on), "aria-label": `${name} theme`, onclick: () => { fn(); close(); } }, h("span", { class: "tsw", style: `background:${look.bg};color:${look.text}` }, h("b", { text: "Question" }), h("i", { style: `background:${look.accent};color:${look.ink};border-radius:${look.r}px`, text: "Button" })), h("span", { class: "nm", text: name }));
    const fill = () => {
      grids.replaceChildren();
      // Your own brand: type the website and Tia learns its look.
      const site = h("input", { class: "in", id: "ownSite", placeholder: "yourwebsite.com", "aria-label": "Your website", autocomplete: "off", inputmode: "url" });
      const go = h("button", { class: "pill primary", type: "submit", text: "Learn", disabled: true });
      site.addEventListener("input", () => { go.disabled = !hostOf(site.value).includes("."); });
      grids.append(h("h3", { class: "tsec", text: "Your brands" }), h("form", { class: "ownsite2", onsubmit: (e) => { e.preventDefault(); if (!hostOf(site.value).includes(".")) return; const u = site.value; close(); learnSite(u); } }, site, go));
      if (brands.length) {
        const g = h("div", { class: "tgrid" });
        for (const x of brands) {
          if (galleryDel === x.id) {
            g.append(h("div", { class: "tcell" }, h("div", { class: "mdel" }, h("span", { class: "q", text: `Delete ${x.name}?` }), h("div", {}, h("button", { class: "pill primary", text: "Delete", onclick: async () => {
              try { await api.deleteBrand(x.id); } catch (e) { galleryDel = ""; toast(userMessage(e) || "Couldn't delete the brand."); return fill(); }
              brands = brands.filter((y) => y.id !== x.id); galleryDel = "";
              brandUi(); draw(); renderLog(); fill();
            } }), h("button", { class: "pill", text: "Keep", onclick: () => { galleryDel = ""; fill(); } })))));
            continue;
          }
          g.append(h("div", { class: "tcell" }, card(x.name, !body().style && cur?.brandId === x.id, lookOf(x), () => useBrand(x.id)), h("button", { class: "ib", "aria-label": `Delete ${x.name}`, html: SVG(P.del, 14), onclick: (e) => { e.stopPropagation(); galleryDel = x.id; fill(); } })));
        }
        grids.append(g);
      }
      grids.append(h("h3", { class: "tsec", text: "Styles" }));
      const sg = h("div", { class: "tgrid" });
      for (const th of THEMES) sg.append(card(th.name, body().style === th.id, { bg: th.card, text: th.text, accent: th.accent, ink: th.accentInk, r: Math.min(th.btnRadius, 18) }, () => useStyle(th.id)));
      grids.append(sg);
    };
    dlg.append(h("div", { class: "dlgbox tbox", role: "dialog", "aria-modal": "true", "aria-label": "Themes" }, h("div", { class: "thead" }, h("h2", { text: "Themes" }), h("button", { class: "ib", "aria-label": "Close", html: SVG(P.x, 16), onclick: close })), grids));
    if (!cur) return;
    fill();
    $("layer").append(dlg);
    (dlg.querySelector(".tcard[aria-pressed='true']") || (brands.length ? dlg.querySelector(".tcard") : dlg.querySelector("#ownSite")))?.focus();
  }
  /** Settings with nothing picked: the whole form's settings, starting with hidden values from the link. */
  /** Design: the brand or theme, Basic or Advanced, the background picture and one question at a time. */
  function designPanel(p) {
    themeCard(p);
    layoutSec(p);
    designSec(p);
  }
  function formSettings(p) {
    // Hidden values from the link: ?utm_source=… or ?ref=… kept with each fill.
    const Hd = h("div", { class: "sec" }, h("h4", { text: "Hidden fields" }));
    const hidden = [...src.querySelectorAll('[data-cl-field="hidden"][data-cl-from="param"]')];
    const chips = h("div", { class: "hchips" });
    for (const el of hidden) { const n = el.getAttribute("data-cl-param") || el.getAttribute("data-cl-name"); chips.append(h("span", { class: "hchip" }, h("span", { text: n }), h("button", { class: "ib", style: "width:20px;height:20px", "aria-label": `Remove ${n}`, html: SVG(P.x, 11), onclick: () => { snap(); el.remove(); commit(); } }))); }
    const add = h("input", { class: "in", placeholder: "Add a URL parameter, e.g. ref", "aria-label": "Add a hidden field" });
    add.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const v = add.value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
      if (!v || hidden.some((x) => (x.getAttribute("data-cl-param") || x.getAttribute("data-cl-name")) === v)) return;
      snap();
      const name = uniqueName(v, allNames());
      const el = clean(`<div data-cl-field="hidden" data-cl-name="${name}" data-cl-from="param" data-cl-param="${v}"></div>`).firstElementChild;
      el.setAttribute("data-k", String(++kSeq));
      (src.querySelector("form") || src.firstElementChild).prepend(el);
      ensureIds();
      commit();
    });
    Hd.append(hidden.length ? chips : h("p", { class: "hint0", text: "None" }), add);
    p.append(Hd);
  }
  // Start blank: an email question and a send button in the brand's look, with no AI, and the Add list open on it.
  // With no brand or style picked yet, it starts in the first style, so it can publish and Tia can change it.
  function startBlank(quiet) {
    const f = checkForm({ ...emptyForm(), title: "New form" });
    if ("errors" in f) return false;
    const conv = formToPage(f.form);
    snap();
    if (!brandOf(cur)) { cur.brandId = ""; body().style = THEMES[0].id; body().styleCss = styleCssById(THEMES[0].id); }
    setSource(conv.html);
    body().css = conv.css;
    body().html = sourceHtml();
    changed();
    setSide("build");
    S.sub = "add"; sideUi();
    setMode("edit");
    renderLog();
    if (!quiet) addsOpen(true);
    return true;
  }
  $("blankBtn").onclick = () => startBlank();

  // ── Templates on the empty canvas: the whole gallery, by family and search. Picking one makes the form from it
  // (the same as Forms › Templates) in this chat's brand or style, or the template's own style. ─────────────
  async function tplLoad() {
    if (TG.list) return;
    TG.list = [];
    try { const r = await api.templates(); TG.list = r.list; TG.fams = r.families; } catch { TG.list = null; }
    emptyUi();
  }
  function tplShown() {
    const words = TG.q.toLowerCase().split(/\s+/).filter(Boolean);
    return (TG.list || []).filter((t) => (TG.fam === "all" || t.fams.includes(TG.fam)) && words.every((w) => t.words.includes(w)));
  }
  /** A card's picture: the form itself, its title, first questions and button, filling the card in its own colors. */
  function tplCard(t) {
    const f = t.form, r = `border-radius:${f.radius}px`;
    const box = (cls, ...kids) => h("span", { class: cls, style: r }, ...kids);
    const answer = (q) => {
      if (q.kind === "agree") return null;
      if (q.kind === "dropdown") return box("t-in", h("span", { text: "Choose one" }), h("span", { text: "\u25be" }));
      if (q.opts && (q.kind === "single" || q.kind === "multi" || q.kind === "yes_no" || q.kind === "ranking")) return h("span", { class: "t-ops" }, ...q.opts.map((o) => box("t-op", h("i", { class: q.kind === "multi" ? "sq" : "" }), h("span", { text: o }))));
      if (q.kind === "rating") return h("span", { class: "t-stars", text: "\u2605".repeat(Math.min(q.hi || 5, 10)) });
      if ((q.kind === "nps" || q.kind === "scale") && q.hi !== undefined) {
        const lo = q.lo ?? 0, nums = [];
        for (let i = lo; i <= q.hi && nums.length < 11; i++) nums.push(h("span", { style: r, text: String(i) }));
        return h("span", { class: "t-sc" }, ...nums);
      }
      return box(`t-in${q.kind === "long_text" || q.kind === "address" || q.kind === "file" || q.kind === "signature" || q.kind === "matrix" ? " tall" : ""}`);
    };
    const vars = `font-family:${f.font};--f-card:${f.card};--f-text:${f.text};--f-muted:${f.muted};--f-field:${f.field};--f-line:${f.border}`;
    // A welcome photo: the welcome screen as it opens, the photo on its side.
    if (f.photo) return h("div", { class: `t-cov${f.photo.layout === "right" ? " right" : ""}`, "aria-hidden": "true", style: vars },
      h("img", { src: f.photo.src, alt: "", loading: "lazy", style: `object-position:${f.photo.focus}` }),
      h("div", { class: "t-form" }, h("span", { class: "t-h", style: `font-family:${f.head};font-weight:${f.headWeight}`, text: f.title }), h("span", { class: "t-btn", style: `background:${f.accent};color:${f.accentInk};border-radius:${f.btnRadius}px`, text: f.button })));
    return h("div", { class: "t-form", "aria-hidden": "true", style: vars },
      h("span", { class: "t-h", style: `font-family:${f.head};font-weight:${f.headWeight}`, text: f.title }),
      ...f.qs.map((q) => q.kind === "agree"
        ? h("span", { class: "t-q t-chk" }, h("i"), h("span", { class: "t-l", text: q.label }))
        : h("span", { class: "t-q" }, h("span", { class: "t-l", text: q.label }), answer(q))),
      h("span", { class: "t-btn", style: `background:${f.accent};color:${f.accentInk};border-radius:${f.btnRadius}px`, text: f.button }));
  }
  function tplUi() {
    if (!TG.list) return;
    const all = TG.list;
    $("tplQ").placeholder = all.length ? `Search ${all.length} templates` : "Search templates";
    const fam = $("tplFam"); fam.innerHTML = "";
    const count = (id) => all.filter((t) => id === "all" || t.fams.includes(id)).length;
    for (const f of [{ id: "all", label: "All" }, ...TG.fams]) {
      const n = count(f.id);
      if (!n) continue;
      fam.append(h("button", { "aria-pressed": String(TG.fam === f.id), onclick: () => { TG.fam = f.id; TG.n = 48; tplUi(); } }, document.createTextNode(f.label), h("span", { text: String(n) })));
    }
    const shown = tplShown();
    const grid = $("tplGrid"); grid.innerHTML = "";
    if (!all.length) grid.append(h("div", { class: "tplnone", text: "Loading templates" }));
    else if (!shown.length) grid.append(h("div", { class: "tplnone", text: "No templates match" }));
    for (const t of shown.slice(0, TG.n)) {
      grid.append(h("button", { class: `tpl${TG.making === t.id ? " making" : ""}`, "data-tpl": t.id, disabled: TG.making ? "" : null, onclick: () => peek(t) },
        tplCard(t),
        h("div", { class: "t-tx" }, h("span", { class: "t-nm", text: t.name }), h("span", { class: "t-bl", text: t.blurb }), h("span", { class: "t-mt", text: TG.making === t.id ? "Opening" : `${t.n} ${t.n === 1 ? "question" : "questions"}` }))));
    }
    $("tplMore").hidden = shown.length <= TG.n;
  }
  $("tplQ").addEventListener("input", (e) => { TG.q = e.target.value; TG.n = 48; tplUi(); });
  $("tplMore").onclick = () => { TG.n += 96; tplUi(); };
  /** Open a template for a look: the whole form, page by page, in the look it will be made in. */
  async function peek(t) {
    if (TG.making || !cur || S.busy) return;
    const b = brandOf(cur);
    TG.making = t.id; tplUi();
    let pg = null;
    try { pg = await api.templatePage(t.id, b?.css || undefined); } catch (e) { toast(userMessage(e) || "Couldn't open this template. Try again."); }
    TG.making = ""; tplUi();
    if (!pg || !alive || built()) return;
    PK = { t, ...pg, logo: b?.css ? b.logo : null };
    setSource(pg.html);
    stepAt = 0; done = false; coverOn = true; S.view = 0;
    setMode("preview");
    peekUi();
  }
  function peekUi() {
    $("peekBar").hidden = !PK;
    $("peekName").textContent = PK ? PK.t.name : "";
    $("peekUse").disabled = !!TG.making;
    $("peekUse").textContent = TG.making ? "Creating form" : "Use this template";
    if (PK) $("restartBtn").hidden = true;
    $("bar").hidden = !PK && !built();
  }
  $("peekBack").onclick = () => setMode("edit");
  $("peekUse").onclick = () => { if (PK) void useTpl(PK.t); };
  async function useTpl(t) {
    if (TG.making || !cur) return;
    const c = cur, b = brandOf(c);
    const look = b?.style ? { theme: b.style } : b?.id && b.css ? { kitId: b.id } : {};
    TG.making = t.id; peekUi();
    try {
      const r = await api.useTemplate(t.id, look);
      // The empty chat this started from goes; the new form opens in its own.
      if (!c.body.html && !(cur === c && TH.list.some((t) => t.messages.length))) { dropped.add(c.id); chats = chats.filter((x) => x !== c); api.deleteChat(c.id).catch(() => {}); }
      if (r.workflowError) toast(r.workflowError);
      api.openForm(r.id);
    } catch (e) {
      toast(userMessage(e) || "Couldn't use this template. Try again.");
    } finally { TG.making = ""; if (alive) { peekUi(); tplUi(); } }
  }
  /** The empty canvas: the templates, or the skeleton while Tia builds. */
  function emptyUi() {
    const gal = !S.busy && !!TG.list;
    $("empty").classList.toggle("gal", gal);
    $("tpls").hidden = !gal;
    $("tplWait").hidden = gal;
    if (gal) tplUi();
  }

  // ── Floating menus (never the browser's) and the toast ───────────────────────────────────────────────
  let menuEl = null, menuFor = null;
  function openMenu(anchor, items, width, cls = "") {
    closeMenu();
    const m = h("div", { class: `menu${cls ? ` ${cls}` : ""}`, role: "menu" }, ...items);
    if (width) m.style.width = `${width}px`;
    $("layer").append(m);
    const r = anchor.getBoundingClientRect();
    const w = m.offsetWidth, ht = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    m.style.top = `${r.bottom + 6 + ht > innerHeight ? Math.max(8, r.top - ht - 6) : r.bottom + 6}px`;
    menuEl = m; menuFor = anchor;
    anchor.setAttribute?.("aria-expanded", "true");
    return m;
  }
  function closeMenu() { menuEl?.remove(); menuFor?.setAttribute?.("aria-expanded", "false"); menuEl = menuFor = null; }
  listen(document, "pointerdown", (e) => { if (!menuEl) return; const path = e.composedPath(); if (!path.includes(menuEl) && !path.includes(menuFor)) closeMenu(); });
  listen(document, "keydown", (e) => { if (e.key === "Escape") { if (menuEl) closeMenu(); else if ($("brandDlg") && !draft.busy) closeDialog(); } });
  let toastT = 0;
  function toast(t) { $("layer").querySelector(".toast")?.remove(); const e = h("div", { class: "toast", role: "status", text: t }); $("layer").append(e); clearTimeout(toastT); toastT = setTimeout(() => e.remove(), 2400); }

  // ── Undo, redo, commit ────────────────────────────────────────────────────────────────────────────────
  const state = () => ({ html: sourceHtml(), css: body().css, after: JSON.stringify(body().after), langs: JSON.stringify({ langs: body().langs || {}, from: body().langFrom || {} }), look: JSON.stringify({ b: cur?.brandId || "", s: body().style || "", c: body().styleCss || "" }) });
  function snap() { const s = H(); s.past.push(state()); if (s.past.length > 80) s.past.shift(); s.future.length = 0; buttons(); }
  function restore(x) { if (x.look) { const l = JSON.parse(x.look); cur.brandId = l.b; if (l.s) { body().style = l.s; body().styleCss = l.c; } else { delete body().style; delete body().styleCss; } brandUi(); renderLog(); } body().css = x.css; body().after = JSON.parse(x.after); if (x.langs) { const l = JSON.parse(x.langs); body().langs = l.langs; body().langFrom = l.from; if (S.lang && !l.langs[S.lang]) S.lang = ""; } setSource(x.html); body().html = x.html; S.sel = null; changed(); draw(); refresh(); }
  // What Undo or Redo brings back stays as it was: the form check doesn't tune it again (runCheck).
  function undo() { const s = H(); if (!s.past.length) return; clearMarks(); tuneOff = true; s.future.push(state()); restore(s.past.pop()); }
  function redo() { const s = H(); if (!s.future.length) return; clearMarks(); tuneOff = true; s.past.push(state()); restore(s.future.pop()); }
  /** Undo and redo live in the page's header: it reads canUndo and canRedo from the state. */
  function buttons() { emit(); }
  function changed() { langUi(); if (cur.state === "live") cur.state = "changed"; if (cur.state === "new" && built()) cur.state = "draft"; S.pubMsg = ""; pubUi(); buttons(); save(); }
  function commit() { clearMarks(); compileJumps(); syncPipes(); syncQuiz(); body().html = sourceHtml(); changed(); draw(); refresh(); }
  /** A quiz's score adds up every quiz question on the form. */
  function syncQuiz() {
    const scores = src.querySelectorAll('[data-cl-field="calc"][data-cl-quiz]');
    if (!scores.length) return;
    const names = [...new Set([...src.querySelectorAll("[data-cl-quiz] input[name]")].map((x) => x.name))];
    const f = names.length ? names.map((n) => `{${n}}`).join(" + ") : "0";
    scores.forEach((c) => c.getAttribute("data-cl-formula") !== f && c.setAttribute("data-cl-formula", f));
  }
  function refresh() { if (S.mode === "edit") { panel(); tree(); } if (S.mode === "code") showCode(); endUi(); }

  // ── Views and devices ─────────────────────────────────────────────────────────────────────────────────
  // The views: Edit (always, with the editor sidebar and the panel), Preview (the whole screen, from the page's
  // header, with Back to editor) and On submission (the last step).
  function setMode(m) {
    if (PK && m !== "preview") { PK = null; setSource(""); peekUi(); }
    const was = S.mode;
    S.mode = m;
    // Preview shows the form alone: the chat closes, and opens again from the bar.
    if (m === "preview") S.side = "build";
    $("canvas").hidden = m === "code";
    // On submission shows the end page as it runs (the thank-you, the redirect or the booking page) beside its settings.
    if (m === "after") { S.view = "thanks"; m = "edit"; S.mode = "edit"; }
    $("codeView").hidden = m !== "code";

    $("panel").hidden = m !== "edit" || !!S.logic || S.side === "ai" || !built();
    $("chat").classList.toggle("prev", m === "preview");
    $("restartBtn").hidden = m !== "preview" || !!PK;
    if (m !== "edit") { S.sel = null; $("hov").hidden = true; }
    if (m === "edit" && was === "preview") S.view = done ? (src.querySelector("[data-cl-thanks]") ? "thanks" : 0) : coverOn && src.querySelector("[data-cl-cover]") ? "cover" : oneMap.length ? (oneMap[stepAt] ?? 0) : stepAt;
    if (m === "preview" && was !== "preview") { stepAt = typeof S.view === "number" ? S.view : 0; previewFrom = typeof S.view === "number" ? S.view : null; done = S.view === "thanks"; coverOn = S.view === "cover"; }
    if ((m === "edit" || m === "code") && S.lang) { S.lang = ""; langUi(); toast(`${m === "edit" ? "Edit" : "Code"} works on the form's own language`); }
    sideUi();
    draw();
    refresh();
    emit();
  }
  // Preview's Restart: the form from its first screen again, with nothing typed (Back to editor is in the page's header).
  $("restartBtn").onclick = () => { stepAt = 0; done = false; coverOn = true; draw(); };
  // Tia's chat ("ai") is a column beside the form, in the panel's place; closed ("build"), the panel is back. While
  // it's closed, Tia's last reply shows as one line above the bar, with Open chat.
  S.side = "build";
  S.sub = "add";
  S.last = "";
  function sideUi() {
    const build = S.side === "build";
    $("thread").hidden = build || S.mode !== "edit";
    if (!build) { $("aiDot").hidden = true; S.last = ""; } else S.thList = false;
    listUi();
    lastUi();
    S.nav = false;
    chromeUi();
    if (build) endUi();
  }
  function lastUi() { $("lastLine").hidden = !S.last || S.side === "ai"; $("lastText").textContent = S.last; }
  function setSide(v) { S.side = v; sideUi(); setTimeout(overlay, 0); }
  $("thFold").onclick = () => setSide("build");
  $("chatTab").onclick = () => setSide("ai");
  $("lastOpen").onclick = () => setSide("ai");
  // Add field: the fields list opens over the form, and closes once one is added or dragged out.
  // Add a question opens where it was asked for (a + on the form, Add question in the pages, "/" on a pick), and closes
  // once one is added or dragged out. `where` is the spot the question goes.
  function addsOpen(on, anchor, where) {
    const box = $("adds");
    box.hidden = !on;
    $("addFieldBtn").setAttribute("aria-expanded", String(on));
    if (!on) { S.addAt = null; return; }
    S.addAt = where || null;
    $("addQ").value = "";
    S.addAll = false;
    addsUi();
    const mid = $("mid").getBoundingClientRect();
    const a = anchor?.getBoundingClientRect?.();
    const inside = a && a.left >= mid.left && a.right <= mid.right;
    const w = Math.min(ADD_WIDTH, mid.width - ADD_EDGE * 2);
    const left = inside ? Math.min(Math.max(ADD_EDGE, a.left + a.width / 2 - mid.left - w / 2), mid.width - w - ADD_EDGE) : ADD_EDGE;
    const below = inside ? a.bottom - mid.top + ADD_EDGE / 2 : $("bar").offsetHeight + ADD_EDGE / 2;
    const roomBelow = mid.height - below - ADD_EDGE;
    const roomAbove = inside ? a.top - mid.top - ADD_EDGE * 2 : 0;
    box.style.width = `${w}px`;
    box.style.left = `${left}px`;
    box.style.maxHeight = "";
    // Under the spot when it fits (or has the more room), else above it, never over the spot, always inside the column.
    const tall = Math.min(box.scrollHeight, mid.height - ADD_EDGE * 2);
    if (!inside) box.style.top = `${Math.max(ADD_EDGE, Math.min(below, mid.height - tall - ADD_EDGE))}px`;
    else if (roomBelow >= tall || roomBelow >= roomAbove) { box.style.top = `${below}px`; box.style.maxHeight = `${Math.max(ADD_MIN, roomBelow)}px`; }
    else { const h2 = Math.min(tall, roomAbove); box.style.top = `${Math.max(ADD_EDGE, a.top - mid.top - h2 - ADD_EDGE / 2)}px`; box.style.maxHeight = `${Math.max(ADD_MIN, h2)}px`; }
    requestAnimationFrame(() => $("addQ").focus());
  }
  $("addFieldBtn").onclick = () => addsOpen($("adds").hidden);
  listen(document, "pointerdown", (e) => { if ($("adds").hidden) return; const path = e.composedPath(); if (!path.includes($("adds")) && !path.includes($("addFieldBtn")) && !path.some((x) => x?.hasAttribute?.("data-adds"))) addsOpen(false); });
  listen(document, "keydown", (e) => { if (e.key === "Escape" && !$("adds").hidden) addsOpen(false); });
  // Design: the right panel shows the form's look (theme, Basic, Advanced) until something is picked.
  // Design is the panel's second tab: the form's look, with the pick kept on the form. The first tab goes back to it.
  $("designBtn").onclick = () => { S.design = true; panel(); stepUi(); };
  $("questionTab").onclick = () => { S.design = false; panel(); stepUi(); };
  // Logic: the form's flow in place of the form, and the step picked on the right (jumps, or the Ending's routing).
  $("logicBtn").onclick = () => { S.logic = !S.logic; S.design = false; if (S.logic && S.lsel === undefined) S.lsel = S.view === "all" ? 0 : S.view; S.sel = null; overlay(); setMode("edit"); };
  function leaveLogic() { S.logic = false; S.sel = null; overlay(); setMode("edit"); }
  $("logicBack").onclick = leaveLogic;
  listen(document, "keydown", (e) => { if (e.key === "Escape" && S.logic && S.mode === "edit" && !menuEl && $("adds").hidden) leaveLogic(); });
  /** Room around the Logic map's wires: how far a skip bends out beside the pages, and the curve of a wire. */
  const WIRE_OUT = 36;
  const WIRE_BEND = 0.5;
  /**
   * Logic as a map (docs/forms-redesign-plan.md B8): pages as cards with their rules inside, wires to the next page,
   * to the page a rule skips to, to the Ending and from its rules to meetings; a page or meeting no path reaches says
   * so. The side reads the picked rule as a sentence, and Test it shows where an answer ends up.
   */
  function logicUi() {
    const on = !!S.logic && S.mode === "edit" && built();
    $("logicView").hidden = !on;
    $("mid").classList.toggle("inlogic", on);
    $("logicBtn").setAttribute("aria-pressed", String(on));
    $("addFieldBtn").hidden = on;
    // In Logic, one way back: Back to form in Logic's place (Esc does the same).
    $("logicBtn").hidden = on; $("logicBack").hidden = !on;
    if (S.mode === "edit") { $("canvas").hidden = on; $("panel").hidden = on || S.side === "ai" || !built(); }
    if (!on) return;
    const steps = stepsIn(src), cover = src.querySelector("[data-cl-cover]"), thanks = src.querySelector("[data-cl-thanks]");
    if (S.lsel === "cover" && !cover) S.lsel = 0;
    if (typeof S.lsel === "number" && S.lsel >= Math.max(1, steps.length)) S.lsel = 0;
    const flowMap = logicMap(steps);
    const g = $("lgraph"); g.innerHTML = "";
    const a = body().after;
    const routes = a?.kind === "meeting" && (!a.tool || a.tool === "claritia") && isRouting(a) ? (a.routes || []).map(cleanRoute).filter(Boolean) : null;
    const qs = cleanPage(sourceHtml()).questions;
    const qOf2 = (n) => qs.find((x) => x.name === n);
    const fl = (f) => PAST_ROUTES.find((x) => x.field === f)?.label || qOf2(f)?.label || f;
    const mName = (id) => MEETINGS.find((m) => m.id === id)?.name || "A meeting";
    // The meetings the Ending books: each rule's, and Otherwise's; a rule an earlier one always catches never runs.
    const never = routes ? new Set(neverRuns(routes, qs)) : new Set();
    const meetIds = a?.kind === "meeting" && (!a.tool || a.tool === "claritia") ? [...new Set([...(routes || []).map((r) => r.meeting), a.meeting].filter(Boolean))] : [];
    const meetLive = (id) => id === a.meeting || (routes || []).some((r, i) => r.meeting === id && !never.has(i));
    const pageCount = Math.max(1, steps.length);
    g.append(h("div", { class: "lhead" }, h("b", { text: "Paths" }), h("span", { class: "lmeta", text: `${pageCount} ${pageCount === 1 ? "page" : "pages"}${meetIds.length ? `, ${meetIds.length} ${meetIds.length === 1 ? "meeting" : "meetings"}` : ""}` }), h("span", { class: "spacer" }),
      h("button", { type: "button", class: "pill", id: "logicAddRule", html: `${SVG(P.plus, 14)}<span>Add rule</span>`, onclick: () => addRule(typeof S.lsel === "number" ? S.lsel : 0) }),
      h("button", { type: "button", class: "pill ghost", id: "logicAsk", html: `${SPARK(14)}<span>Ask Tia</span>`, onclick: () => { leaveLogic(); setSide("ai"); $("askIn").value = "Add a rule: "; $("askIn").focus(); } })));
    const canvas = h("div", { class: "lcanvas", id: "lcanvas" });
    const pagesCol = h("div", { class: "lcolm pages" }), endCol = h("div", { class: "lcolm ends" }), meetCol = h("div", { class: "lcolm meets" });
    const wires = [];
    const card = (v, icon, name, sub, extra) => {
      const c = h("div", { class: `lcard${S.lsel === v ? " on" : ""}`, "data-node": String(v) }, h("button", { type: "button", class: `lnode${v === "thanks" ? " end" : ""}`, "aria-pressed": String(S.lsel === v), onclick: () => { S.lsel = v; S.lrule = null; if (v !== "meet") S.view = v; endUi(); stepUi(); } }, h("i", { html: SVG(icon, 14) }), h("span", { class: "lnm" }, h("b", { text: name }), sub ? h("small", { text: sub }) : null)));
      extra?.(c);
      return c;
    };
    const dead = (c) => c.append(h("p", { class: "ldead", html: `${SVG(P.warn, 13)}<span>No path leads here</span>` }));
    if (cover) pagesCol.append(card("cover", P.play, "Welcome", "Everyone starts here"));
    const pageList = steps.length ? steps : [null];
    pageList.forEach((st, i) => {
      const n = st ? questionsIn(st).length : questionsIn(src).length;
      const rs = flowMap.rules[i] || [];
      pagesCol.append(card(i, P.qtext, st ? stepName(st, i) : "Page 1", `${n} ${n === 1 ? "question" : "questions"}`, (c) => {
        rs.forEach((r) => {
          const row = h("button", { type: "button", class: `lrule${S.lrule?.key === r.key && S.lsel === i ? " on" : ""}`, "data-rule": r.key, onclick: () => { S.lsel = i; S.lrule = { key: r.key }; S.view = i; endUi(); stepUi(); } }, h("span", { class: "lw", text: `${r.label} is ${r.words.join(", ")}` }), h("span", { class: "lto", html: `${SVG(P.arrow, 11)}<span></span>` }));
          row.querySelector(".lto span").textContent = r.toName;
          c.append(row);
          wires.push({ from: row, to: () => pagesCol.querySelector(`[data-node="${r.to}"]`), skip: true, on: S.lrule?.key === r.key });
        });
        if (rs.length && !flowMap.blocks.has(i)) c.append(h("div", { class: "lrule other" }, h("span", { class: "lw", text: "Otherwise" }), h("span", { class: "lto", text: i < steps.length - 1 ? stepName(steps[i + 1], i + 1) : "Ending" })));
        if (!flowMap.reach.has(i)) dead(c);
      }));
      if (i < pageList.length - 1 && !flowMap.blocks.has(i)) wires.push({ from: () => pagesCol.querySelector(`[data-node="${i}"]`), to: () => pagesCol.querySelector(`[data-node="${i + 1}"]`), down: true });
    });
    // The Ending, with a Team meeting's rules in order and Otherwise.
    const endSub = { thanks: "Thank-you page", page: "Redirect", meeting: routes ? "Team meeting" : "Booking page" }[a?.kind] || "";
    endCol.append(card("thanks", P.check, thanks ? endKindName() : "Ending", endSub === endKindName() ? "" : endSub, (c) => {
      (routes || []).forEach((r, i) => {
        const row = h("div", { class: `lrule${never.has(i) ? " never" : ""}` }, h("span", { class: "lw", text: `${i + 1}. ${r.name || `Rule ${i + 1}`}: ${ruleWords(r, qOf2, fl)}` }), h("span", { class: "lto", text: mName(r.meeting) }));
        c.append(row);
        wires.push({ from: row, to: () => meetCol.querySelector(`[data-meet="${CSS.escape(r.meeting)}"]`), dashed: never.has(i) });
      });
      if (routes) {
        const row = h("div", { class: "lrule other" }, h("span", { class: "lw", text: "Otherwise" }), h("span", { class: "lto", text: a.meeting ? mName(a.meeting) : "Anyone on the team" }));
        c.append(row);
        if (a.meeting) wires.push({ from: row, to: () => meetCol.querySelector(`[data-meet="${CSS.escape(a.meeting)}"]`) });
      } else if (a?.kind === "meeting" && a.meeting) wires.push({ from: () => endCol.querySelector('[data-node="thanks"]'), to: () => meetCol.querySelector(`[data-meet="${CSS.escape(a.meeting)}"]`) });
    }));
    wires.push({ from: () => pagesCol.querySelector(`[data-node="${pageList.length - 1}"]`), to: () => endCol.querySelector('[data-node="thanks"]') });
    meetIds.forEach((id) => {
      const m = MEETINGS.find((x) => x.id === id);
      const c = h("div", { class: "lcard meet", "data-meet": id }, h("div", { class: "lnode static" }, h("i", { html: SVG(P.cal, 14) }), h("span", { class: "lnm" }, h("b", { text: mName(id) }), m?.length ? h("small", { text: `${m.length} min` }) : null)));
      if (!meetLive(id)) dead(c);
      meetCol.append(c);
    });
    canvas.append(pagesCol, endCol);
    if (meetIds.length) canvas.append(meetCol);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lwires"); svg.setAttribute("aria-hidden", "true");
    canvas.append(svg);
    g.append(canvas);
    S.wires = { svg, canvas, list: wires };
    requestAnimationFrame(drawWires);
    logicSide(steps, flowMap, routes, qs);
  }
  /** The map's wires, drawn once its cards are laid out (and again when the window changes size). */
  function drawWires() {
    const w = S.wires;
    if (!w || !w.canvas.isConnected) return;
    const base = w.canvas.getBoundingClientRect();
    w.svg.setAttribute("width", String(w.canvas.scrollWidth)); w.svg.setAttribute("height", String(w.canvas.scrollHeight));
    const get = (x) => (typeof x === "function" ? x() : x);
    w.svg.innerHTML = w.list.map((e) => {
      const f = get(e.from)?.getBoundingClientRect(), t = get(e.to)?.getBoundingClientRect();
      if (!f || !t) return "";
      const fx = f.left - base.left, fy = f.top - base.top, tx = t.left - base.left, ty = t.top - base.top;
      let d;
      if (e.down) d = `M${fx + f.width / 2} ${fy + f.height}L${tx + t.width / 2} ${ty}`;
      else if (e.skip) { const x1 = fx + f.width, y1 = fy + f.height / 2, x2 = tx + t.width, y2 = ty + t.height / 2, out = Math.max(x1, x2) + WIRE_OUT; d = `M${x1} ${y1}C${out} ${y1} ${out} ${y2} ${x2} ${y2}`; }
      else { const x1 = fx + f.width, y1 = fy + f.height / 2, x2 = tx, y2 = ty + Math.min(t.height / 2, 24), mid = x1 + (x2 - x1) * WIRE_BEND; d = `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`; }
      return `<path d="${d}" class="${e.on ? "on" : ""}${e.dashed ? " dash" : ""}"/>`;
    }).join("");
  }
  listen(window, "resize", () => { if (S.logic) drawWires(); });
  /**
   * The skip rules of every page, grouped as the map and the side read them (one rule per question and page it goes
   * to, with all its answers), which pages a path reaches, and which pages never go on to the next one.
   */
  function logicMap(steps) {
    const rules = steps.map((st, i) => {
      const out = new Map();
      st.querySelectorAll("[data-cl-jump]").forEach((q) => {
        const c = q.matches(CONTROLS) ? q : q.querySelector(CONTROLS);
        if (!c) return;
        const name = nameIn(c), vals = answersOf(q, c);
        for (const j of readJumps(q.getAttribute("data-cl-jump"))) {
          const to = steps.findIndex((x) => x.id === j.to);
          if (to <= i) continue;
          const key = `${name}|${j.to}`;
          if (!out.has(key)) out.set(key, { key, name, q, c, to, toId: j.to, toName: stepName(steps[to], to), label: questionText(q, c), values: [], words: [] });
          const r = out.get(key);
          r.values.push(j.value); r.words.push(vals.find(([v]) => v === j.value)?.[1] || j.value);
        }
      });
      return [...out.values()];
    });
    // A page doesn't go on to the next one when every answer of a required question on it skips somewhere.
    const blocks = new Set(steps.map((st, i) => {
      const all = [...st.querySelectorAll("[data-cl-jump]")].some((q) => {
        const c = q.matches(CONTROLS) ? q : q.querySelector(CONTROLS);
        if (!c) return false;
        const required = [...q.querySelectorAll(`[name="${CSS.escape(nameIn(c))}"]`), c].some((x) => x.hasAttribute("required"));
        const jumped = new Set(readJumps(q.getAttribute("data-cl-jump")).filter((j) => steps.findIndex((x) => x.id === j.to) > i).map((j) => j.value));
        return required && answersOf(q, c).every(([v]) => jumped.has(v));
      });
      return all ? i : -1;
    }).filter((i) => i >= 0));
    const reach = new Set([0]);
    steps.forEach((st, i) => {
      if (!reach.has(i)) return;
      (rules[i] || []).forEach((r) => reach.add(r.to));
      if (!blocks.has(i)) reach.add(i + 1);
    });
    return { rules, blocks, reach };
  }
  /** A choice question's answers, as [value, words]. */
  const answersOf = (q, c) => (c.tagName === "SELECT" ? [...c.options].filter((o) => o.value).map((o) => [o.value, o.textContent.trim()]) : [...q.querySelectorAll(`input[name="${CSS.escape(nameIn(c))}"]`)].map((x) => [x.value, (x.closest("label")?.textContent || x.value).trim()]));
  const questionText = (q, c) => fieldWords(q) || (q.querySelector("legend,label,.label")?.textContent || nameIn(c) || "").replace(/\s+/g, " ").replace(/\*$/, "").trim();
  /** The choice questions on a page that a rule can read. */
  const choiceQs = (st) => { const seen = new Set(); return [...st.querySelectorAll('input[type="radio"],select')].filter((c) => { const n = c.name; if (!n || seen.has(n)) return false; seen.add(n); return true; }).map((c) => ({ c, q: qOf(c) || c })); };
  /**
   * A rule changed in the sentence: the answers it had go back to the next page, and the answers it has now skip to
   * its page. Each answer is one jump on its question (data-cl-jump), as the question's skip rules have always saved.
   */
  function writeRule(old, next) {
    snap();
    if (old) { const js = readJumps(old.q.getAttribute("data-cl-jump")).filter((j) => !(j.to === old.toId && old.values.includes(j.value))); js.length ? old.q.setAttribute("data-cl-jump", writeJumps(js)) : old.q.removeAttribute("data-cl-jump"); }
    if (next && next.values.length) {
      const js = readJumps(next.q.getAttribute("data-cl-jump")).filter((j) => !next.values.includes(j.value));
      next.q.setAttribute("data-cl-jump", writeJumps([...js, ...next.values.map((value) => ({ value, to: next.toId }))]));
      S.lrule = { key: `${nameIn(next.c)}|${next.toId}` };
    } else S.lrule = null;
    commit();
  }
  /** A new rule on a page: its first choice question's first answer with no rule yet skips to the last page. */
  function addRule(i) {
    const steps = stepsIn(src);
    const st = steps[i];
    const q0 = st && i < steps.length - 2 ? choiceQs(st)[0] : null;
    if (!q0) return toast(steps.length < 3 ? "Rules need three pages or more" : "Add a choice question to this page first");
    steps.forEach(stepId);
    const used = new Set(readJumps(q0.q.getAttribute("data-cl-jump")).map((j) => j.value));
    const free = answersOf(q0.q, q0.c).find(([v]) => !used.has(v));
    if (!free) return toast("Every answer already has a rule");
    S.lsel = i;
    writeRule(null, { q: q0.q, c: q0.c, values: [free[0]], toId: steps.at(-1).id });
  }
  /** The side of the map: the picked page's rules as sentences, the rule picked, and Test it. */
  function logicSide(steps, flowMap, routes, qs) {
    const box = $("lbody"); box.innerHTML = "";
    const a = body().after;
    if (S.lsel === "thanks") {
      $("ltitle").textContent = routes ? "Team meeting" : endKindName();
      if (!routes) box.append(h("p", { class: "hint0", text: a?.kind === "meeting" ? "Everyone books the same meeting." : "Everyone sees the Ending." }), h("div", {}, h("button", { class: "pill", text: "Open the Ending", onclick: () => { S.logic = false; S.view = "thanks"; setMode("edit"); } })));
      return;
    }
    if (S.lsel === "cover") { $("ltitle").textContent = "Welcome"; box.append(h("p", { class: "hint0", text: "Everyone starts here." })); return; }
    const i = typeof S.lsel === "number" ? S.lsel : 0, st = steps[i];
    $("ltitle").textContent = `After ${st ? stepName(st, i) : "Page 1"}`;
    // One page: nothing to skip yet, so one line and the way to a second page (Logic stays open on the new flow).
    if (!st) return void box.append(h("p", { class: "hint0", text: "Skip rules need two pages or more." }), h("div", {}, h("button", { class: "pill", id: "logicAddPage", html: `${SVG(P.plus, 13)}<span>Add page</span>`, onclick: () => addPage() })));
    steps.forEach(stepId);
    const rs = flowMap.rules[i] || [];
    const later = steps.map((x, k) => [x.id, stepName(x, k), k]).filter(([, , k]) => k > i + 1);
    const nextName = i < steps.length - 1 ? stepName(steps[i + 1], i + 1) : "the Ending";
    const picked = rs.find((r) => r.key === S.lrule?.key);
    const qsHere = choiceQs(st);
    if (picked) {
      // The rule as a sentence: If [question] is [answers] go to [page]; Otherwise go to the next page.
      const vals = answersOf(picked.q, picked.c);
      const qBtn = pick(picked.label, qsHere.map(({ q, c }) => [questionText(q, c), () => { if (c === picked.c) return; const v0 = answersOf(q, c)[0]; writeRule(picked, { q, c, values: v0 ? [v0[0]] : [], toId: picked.toId }); }, c === picked.c]), "Question");
      const ansBtn = h("button", { type: "button", class: "dd", "aria-label": "Answers", "aria-haspopup": "menu" }, h("span", { text: picked.words.join(", ") }), h("span", { html: SVG(P.chev, 12) }));
      ansBtn.onclick = () => openMenu(ansBtn, vals.map(([v, t]) => {
        const has = picked.values.includes(v);
        return h("button", { class: "mi small", role: "menuitemcheckbox", "aria-checked": String(has), text: t, onclick: () => { closeMenu(); writeRule(picked, { q: picked.q, c: picked.c, values: has ? picked.values.filter((x) => x !== v) : [...picked.values, v], toId: picked.toId }); } });
      }));
      const toBtn = pick(picked.toName, later.map(([id, t]) => [t, () => writeRule(picked, { q: picked.q, c: picked.c, values: picked.values, toId: id }), id === picked.toId]), "Go to");
      box.append(h("div", { class: "sec sent" },
        h("div", { class: "shead" }, h("span", { class: "slbl", text: "Rule" }), h("button", { type: "button", class: "ib", "aria-label": "Delete rule", "data-tip": "Delete rule", html: SVG(P.del, 14), onclick: () => writeRule(picked, null) })),
        h("div", { class: "srow" }, h("span", { class: "sw0", text: "If" }), qBtn, h("span", { class: "sw0", text: "is" })),
        h("div", { class: "srow" }, ansBtn),
        h("div", { class: "srow" }, h("span", { class: "sw0", text: "go to" }), toBtn)),
        h("div", { class: "sec sent" }, h("span", { class: "slbl", text: "Otherwise" }), h("div", { class: "srow" }, h("span", { class: "sw0", text: "go to" }), h("span", { class: "sfix", text: nextName }))),
        h("div", {}, h("button", { type: "button", class: "lnk", text: "All rules on this page", onclick: () => { S.lrule = null; logicUi(); } })));
    } else {
      const R = h("div", { class: "sec" }, h("span", { class: "slbl", text: "Rules" }));
      rs.forEach((r) => R.append(h("button", { type: "button", class: "lsent", "data-rule": r.key, onclick: () => { S.lrule = { key: r.key }; logicUi(); } }, h("span", { text: `If ${r.label} is ${r.words.join(", ")}, go to ${r.toName}` }), h("span", { html: SVG(P.chev, 12) }))));
      if (!rs.length) R.append(h("p", { class: "hint0", text: i >= steps.length - 2 ? "This page goes on to the next one." : qsHere.length ? "Everyone goes on to the next page." : "Add a choice question to this page to skip pages by answer." }));
      if (i < steps.length - 2 && qsHere.length) R.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}<span>Add rule</span>`, onclick: () => addRule(i) })));
      R.append(h("p", { class: "hint0", text: `Otherwise go to ${nextName}` }));
      box.append(R);
    }
    // Test it: an answer, and the path it takes from here to the Ending (and the meeting it books).
    if (qsHere.length) {
      const T = h("div", { class: "sec ltest" }, h("span", { class: "slbl", text: "Test it" }));
      const t0 = S.ltest && qsHere.find(({ c }) => nameIn(c) === S.ltest.name) ? S.ltest : { name: nameIn((picked || qsHere[0]).c), value: picked?.values[0] ?? answersOf(qsHere[0].q, qsHere[0].c)[0]?.[0] ?? "" };
      const tq = qsHere.find(({ c }) => nameIn(c) === t0.name) || qsHere[0];
      const tv = answersOf(tq.q, tq.c);
      const words = tv.find(([v]) => v === t0.value)?.[1] || tv[0]?.[1] || "";
      T.append(h("div", { class: "srow" }, pick(questionText(tq.q, tq.c), qsHere.map(({ q, c }) => [questionText(q, c), () => { S.ltest = { name: nameIn(c), value: answersOf(q, c)[0]?.[0] ?? "" }; logicUi(); }, c === tq.c]), "Test question"), pick(words, tv.map(([v, t]) => [t, () => { S.ltest = { name: t0.name, value: v }; logicUi(); }, v === t0.value]), "Test answer")));
      T.append(h("p", { class: "lpath", id: "ltest", html: `${SVG(P.arrow, 12)}<span></span>` }));
      T.querySelector("#ltest span").textContent = pathWords(steps, flowMap, i, t0, routes, qs);
      box.append(T);
    }
    const own = st.hasAttribute("data-cl-own") ? st.getAttribute("data-cl-own") : st.getAttribute("data-cl-show-if");
    box.append(h("div", { class: "sec" }, h("span", { class: "slbl", text: "Display condition" }), h("p", { class: "hint0", text: own ? ifWords(own) : "Always shown" }), h("div", {}, h("button", { class: "pill", text: "Edit display condition", onclick: () => { S.logic = false; S.view = i; setMode("edit"); select(st.getAttribute("data-k")); } }))));
  }
  /** Where an answer on a page ends up: the pages it goes through, then the Ending, and the meeting it books. */
  function pathWords(steps, flowMap, from, ans, routes, qs) {
    const seen = [];
    let at = from;
    const jumped = (flowMap.rules[from] || []).find((r) => r.name === ans.name && r.values.includes(ans.value));
    at = jumped ? jumped.to : from + 1;
    while (at < steps.length) { seen.push(stepName(steps[at], at)); at += 1; }
    const a = body().after;
    let end = endKindName();
    if (a?.kind === "meeting" && (!a.tool || a.tool === "claritia")) {
      const id = routes ? routeMeeting(routes, a.meeting || "", { [ans.name]: ans.value }, qs) : a.meeting;
      const m = MEETINGS.find((x) => x.id === id);
      if (m) end = `${end} with ${m.name}`;
    }
    return [...seen, end].join(", then ");
  }

  // Ask Tia: the chat opens with the question sent; while Tia works the button stops it. With no brand or style yet,
  // the bar opens the theme gallery: Tia builds in a look.
  const noLook = () => loaded && !!cur && !brandOf(cur);
  $("askBox").addEventListener("submit", (e) => {
    e.preventDefault();
    if (S.busy) return ctl?.abort();
    if (noLook()) return themeGallery();
    const t = $("askIn").value.trim();
    setSide("ai");
    if (t || pending.length) void send(t);
    else $("askIn").focus();
  });
  $("askIn").addEventListener("focus", () => { if (!noLook() && (TH.open?.messages.length || !built())) setSide("ai"); });
  $("askIn").addEventListener("click", () => { if (noLook()) themeGallery(); });
  // Desktop and phone (docs/forms-redesign-plan.md B3); the frame keeps its tablet width for a device set before.
  function setDevice(d) { S.device = d; $("frame").classList.toggle("tablet", d === "tab"); $("frame").classList.toggle("phone", d === "phone"); for (const [id, v] of [["d-desk", "desk"], ["d-phone", "phone"]]) $(id).setAttribute("aria-pressed", String(d === v)); setTimeout(overlay, 340); }
  $("d-desk").onclick = () => setDevice("desk"); $("d-phone").onclick = () => setDevice("phone");

  function showCode() { for (const [id, f] of [["c-html", "html"], ["c-css", "css"], ["c-brand", "brand"]]) $(id).setAttribute("aria-pressed", String(S.file === f)); $("codeText").value = S.file === "html" ? sourceHtml() : S.file === "css" ? body().css : brandOf(cur)?.css || ""; }
  for (const [id, f] of [["c-html", "html"], ["c-css", "css"], ["c-brand", "brand"]]) $(id).onclick = () => { S.file = f; showCode(); };
  $("codeApply").onclick = () => {
    snap();
    const v = $("codeText").value;
    if (S.file === "html") setSource(v);
    else if (S.file === "css") body().css = v;
    else { const b = brandOf(cur); if (b?.style) { b.css = v; cur.body.styleCss = v; } else if (b) { b.css = v; api.keepCss(b.id, v); } }
    commit(); toast("Applied");
  };

  // The Ending (docs/on-submission.md): what happens after the send, set beside the ending page itself. Ending type
  // and its settings sit in the left sidebar, like Add fields; a Team meeting's rules are edited in the center, beside
  // the booking page they lead to.
  let openRule = 0;
  let newTeamAt = -1;
  const onEnding = () => S.mode === "edit" && S.view === "thanks" && !!cur && built();
  function endUi() {
    const flow = $("flow");
    const a = cur ? body().after : null;
    const routing = a?.kind === "meeting" && (!a.tool || a.tool === "claritia") && isRouting(a) && MEETINGS.length > 0;
    // A Team meeting's rules are edited in Logic, with the Ending picked.
    const team = routing && !!S.logic && S.mode === "edit" && S.lsel === "thanks";
    flow.hidden = !team;
    if (!team) flow.replaceChildren();
    // The Ending's settings are the right panel while nothing on it is picked.
    if (onEnding() && !S.sel && !S.design && !S.logic) panel();
    if (team) renderAfter(h("div"));
  }
  function renderAfter(box) {
    box = box || $("pscroll");
    const flow = $("flow"); flow.innerHTML = "";
    const a = body().after;
    const set = (p) => { snap(); if (p.kind === "meeting") bookSpot(); body().after = { ...a, ...p }; changed(); stepUi(); runCheck(); draw(); endUi(); };
    const seg = choice;
    const c1 = h("div", { class: "sec" }, h("h4", { text: "Ending type" }), seg("Ending type", [["thanks", "Thank-you page"], ["page", "Redirect"], ["meeting", "Booking page"]], a.kind, (k) => set({ kind: k, ...(k === "meeting" && !a.meeting && MEETINGS[0] ? { meeting: MEETINGS[0].id } : {}) })));
    if (a.kind === "page") { const i = h("input", { class: "in", placeholder: "https://yourcompany.com/thanks", value: a.url || "", "aria-label": "Page address", style: "height:34px" }); i.addEventListener("change", () => set({ url: i.value.trim() })); c1.append(i); }
    // Confetti over the thank-you once it's sent (data-cl-confetti on the thank-you, run by the form script).
    const tk = src.querySelector("[data-cl-thanks]");
    if (a.kind !== "page" && tk) {
      const on = tk.hasAttribute("data-cl-confetti");
      c1.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Confetti" }), h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": "Show confetti", onclick: () => {
        snap();
        if (on) tk.removeAttribute("data-cl-confetti"); else tk.setAttribute("data-cl-confetti", "");
        commit(); endUi();
        if (!on) requestAnimationFrame(() => { const w = root.querySelector(".cl-root"); if (w) confetti(pageBox(w)); });
      } }))));
    }
    box.append(c1);
    if (a.kind === "meeting") meetingCards(box, a, set);
    box.append(alwaysCard(a, set));
  }
  // Book a meeting: the calendar sits under the thank-you's message, so the message stays the team's to edit.
  function bookSpot() {
    const t = src.querySelector("[data-cl-thanks]");
    if (!t || t.querySelector("[data-cl-book]")) return;
    const d = document.createElement("div");
    d.setAttribute("data-cl-book", "");
    d.id = "book";
    d.setAttribute("data-k", String(++kSeq));
    t.append(d);
    body().html = sourceHtml();
  }

  const pills = (opts, val, fn) => h("div", { class: "chips" }, ...opts.map(([v, t]) => h("button", { class: `pill${v === val ? " on" : ""}`, text: t, onclick: () => fn(v) })));
  // A pill that opens a menu. Items: [label, run, checked?] or "sep".
  const menuPill = (text, items, label) => {
    const b = h("button", { class: "pill", html: `<span></span>${SVG(P.chev, 12)}`, "aria-label": label || null });
    b.firstChild.textContent = text;
    b.onclick = () => openMenu(b, items.map((x) => (x === "sep" ? h("div", { class: "msep" }) : h("button", { class: "mi small", role: "menuitemcheckbox", "aria-checked": x[2] ? "true" : null, text: x[0], onclick: () => { closeMenu(); x[1](); } }))));
    return b;
  };
  const logoImg = (domain) => (domain ? `<img class="logo" alt="" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64" loading="lazy">` : SVG(P.link, 14));

  function meetingCards(box, a, set) {
    // Where they book: Claritia's own calendar, or an outside scheduler opened in the form.
    const tool = a.tool || "claritia";
    // Each scheduler shows its logo beside its name; Claritia its own mark, Other link a link icon.
    const logo = (x) => (x === "claritia" ? markSvg(16, 'class="logo mark"') : logoImg(x.domain));
    const tools = [{ v: "claritia", t: "Claritia calendar", icon: logo("claritia") }, ...SCHEDULERS.map((x) => ({ v: x.value, t: x.label, icon: logo(x) }))];
    const cS = h("div", { class: "sec" }, h("h4", { text: "Book with" }), logoPick("Book with", tools, tool, (v) => set({ tool: v === "claritia" ? "" : v })));
    if (tool !== "claritia") {
      const i = h("input", { class: "in", placeholder: SCHEDULERS.find((x) => x.value === tool)?.domain ? `https://${SCHEDULERS.find((x) => x.value === tool).domain}/your-team/demo` : "https://", value: a.link || "", "aria-label": "Scheduler link", style: "height:34px;margin-top:8px" });
      i.addEventListener("change", () => set({ link: i.value.trim() }));
      cS.append(i);
      const problem = a.link ? linkProblem(tool, a.link) : null;
      if (problem) cS.append(h("p", { class: "err", text: problem }));
      box.append(cS);
      return;
    }
    box.append(cS);
    if (!MEETINGS.length) { box.append(h("div", { class: "sec" }, h("h4", { text: "No meeting types yet" }), h("div", {}, h("button", { class: "pill", text: "Open Meetings", onclick: () => api.openMeetings() })))); return; }
    const mName = (id) => MEETINGS.find((m) => m.id === id)?.name || "Pick";
    const routing = isRouting(a);
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Who they book with" }, ...[["one", "Individual"], ["routing", "Team meeting"]].map(([v, t]) => h("button", { "aria-pressed": String((v === "routing") === routing), text: t, onclick: () => set({ mode: v }) })));
    const cB = h("div", { class: "sec" }, seg);
    box.append(cB);
    if (!routing) {
      // Individual: everyone books this meeting, with the people the meeting names.
      cB.append(pills(MEETINGS.map((m) => [m.id, `${m.name}, ${m.length} min`]), a.meeting, (id) => set({ meeting: id })));
      const m = MEETINGS.find((x) => x.id === a.meeting);
      if (m) cB.append(h("div", { class: "who" }, h("p", { text: m.dynamic ? m.who || "Dynamic" : "" }), h("button", { class: "pill", text: "Edit meeting", onclick: () => api.openMeeting(m.id) })));
    } else {
      // Team meeting: its rules are edited in Logic, beside the form's flow. Below Pro they go live without their rules.
      routingCards($("flow"), a, set, mName);
      if (LOCKED.routing) cB.append(h("p", { class: "hint0", text: LOCKED.routing.line }));
      const n = (a.routes || []).length;
      cB.append(h("p", { class: "hint0", text: `${n} ${n === 1 ? "rule" : "rules"}, then Otherwise` }), h("div", {}, h("button", { class: "pill", html: `${SVG('<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7M8.3 7l7.4 3.8M8.3 17l7.4-3.8"/>', 14)}<span>Edit rules in Logic</span>`, onclick: () => { S.logic = true; S.lsel = "thanks"; S.sel = null; setMode("edit"); endUi(); } })));
    }
    if (routing || MEETINGS.find((x) => x.id === a.meeting)?.dynamic) {
      const none = a.none === "later" ? "later" : "message";
      box.append(h("div", { class: "sec" }, h("h4", { text: "If no one is free" }), choice("If no one is free", [["message", "Show the thank-you"], ["later", "Email times later"]], none, (v) => set({ none: v === "later" ? "later" : undefined }))));
    }
  }

  // Routing's teams and people, for who takes a rule's meeting. Read once, when Routing is first open.
  let FACTS = null, factsAsked = false;
  function needFacts() {
    if (factsAsked || !api.routingFacts) return;
    factsAsked = true;
    api.routingFacts().then((f) => { FACTS = f; if (alive) endUi(); }).catch(() => {});
  }

  // Routing: Before any rule, the rules in run order (first match wins), Otherwise, and Add a rule.
  function routingCards(box, a, set, mName) {
    needFacts();
    const qs = cleanPage(sourceHtml()).questions;
    const qOf = (name) => qs.find((x) => x.name === name);
    const fieldLabel = (f) => PAST_ROUTES.find((p) => p.field === f)?.label || qOf(f)?.label || f;
    const routes = (a.routes || []).map((r) => cleanRoute(r) || r);
    const setRoutes = (list) => set({ routes: list, mode: "routing" });

    // Spam is screened and existing owners keep their leads before any rule, as Routing always does (a.before).
    const teamOf = (id) => FACTS?.teams?.find((t) => t.key === id);
    const teamName = (id) => teamOf(id)?.name || "A team";
    const personName = (id) => FACTS?.people?.find((p) => p.id === id)?.name || "A teammate";
    const teamWords = (t, all) => `${t?.name || "A team"} (${all ? "Collective" : METHOD_LABEL[t?.method] || "Round robin"})`;
    const withWords = (r) => (r.with ? (r.with.kind === "team" ? teamWords(teamOf(r.with.id), r.with.all) : personName(r.with.id)) : "Meeting hosts");
    const never = routes.every((r) => r && r.field) ? neverRuns(routes, qs) : routes.map(() => -1);
    if (openRule >= routes.length) openRule = routes.length - 1;

    routes.forEach((r, i) => {
      const open = openRule === i;
      const upd = (p2) => setRoutes(routes.map((x, j) => (j === i ? { ...x, ...p2 } : x)));
      const conds = condsOf(r);
      const setConds = (list) => { const next = withConds(r, list); if (next) setRoutes(routes.map((x, j) => (j === i ? next : x))); };
      const move = (d) => { const j = i + d; if (j < 0 || j >= routes.length) return; const list = routes.slice(); [list[i], list[j]] = [list[j], list[i]]; openRule = j; if (S.as === i) S.as = j; setRoutes(list); };
      const card = h("div", { class: `card2 rcard${open ? " on" : ""}` });
      const head = h("div", { class: "rhead" }, h("span", { class: "rnum", text: String(i + 1) }));
      if (open) { const n = h("input", { class: "in", value: r.name || "", placeholder: `Rule ${i + 1}`, "aria-label": "Rule name" }); n.addEventListener("change", () => upd({ name: n.value.trim().slice(0, 60) || undefined })); head.append(n); }
      else head.append(h("button", { class: "rname", text: r.name || `Rule ${i + 1}`, onclick: () => { openRule = i; S.as = i; endUi(); draw(); } }));
      head.append(
        h("button", { class: "ib", "aria-label": "Move up", "data-tip": "Move up", html: SVG(P.up, 14), disabled: i === 0 ? "" : null, onclick: () => move(-1) }),
        h("button", { class: "ib", "aria-label": "Move down", "data-tip": "Move down", html: SVG(P.down, 14), disabled: i === routes.length - 1 ? "" : null, onclick: () => move(1) }),
        h("button", { class: "ib", "aria-label": "Delete the rule", "data-tip": "Delete", html: SVG(P.x, 14), onclick: () => { openRule = Math.max(0, i - 1); S.as = 0; setRoutes(routes.filter((_, j) => j !== i)); } }),
      );
      card.append(head);
      if (!open) {
        card.append(h("button", { class: "rsum", onclick: () => { openRule = i; S.as = i; endUi(); draw(); } }, h("span", { text: ruleWords(r, qOf, fieldLabel) }), h("b", { text: `${mName(r.meeting)}, ${withWords(r)}` })));
      } else {
        conds.forEach((c, j) => card.append(condRow(c, j ? (r.match === "any" ? "or" : "and") : "When", qs, qOf, fieldLabel, (p2) => setConds(conds.map((x, k) => (k === j ? { ...x, ...p2 } : x))), conds.length > 1 ? () => setConds(conds.filter((_, k) => k !== j)) : null)));
        const addC = (match) => { if (conds.length >= 10) return; const f = qs.find((x) => x.options.length) || qs[0]; const field = f ? f.name : PAST_ROUTES[0].field; const next = withConds(r, [...conds, { field, ...routeStart(field, f) }]); setRoutes(routes.map((x, j) => (j === i ? { ...next, ...(match === "any" ? { match: "any" } : { match: undefined }) } : x))); };
        card.append(h("div", { class: "chips" }, h("button", { class: "pill", text: "+ and", onclick: () => addC("all") }), h("button", { class: "pill", text: "+ or", onclick: () => addC("any") })));
        card.append(h("div", { class: "rule" }, h("span", { class: "w", text: "Book" }), menuPill(mName(r.meeting), MEETINGS.map((m) => [`${m.name}, ${m.length} min`, () => upd({ meeting: m.id }), m.id === r.meeting]), "Meeting")));
        // Each team twice: its distribution (one host, chosen in turn) and Collective (everyone on the team attends).
        const onTeam = (t, all) => r.with?.kind === "team" && r.with.id === t.key && !!r.with.all === all;
        const teamItems = (FACTS?.teams || []).flatMap((t) => [[teamWords(t, false), () => upd({ with: { kind: "team", id: t.key } }), onTeam(t, false)], [teamWords(t, true), () => upd({ with: { kind: "team", id: t.key, all: true } }), onTeam(t, true)]]);
        const withItems = [["Meeting hosts", () => upd({ with: undefined }), !r.with], ...(teamItems.length ? ["sep"] : []), ...teamItems, ...((FACTS?.people || []).length ? ["sep"] : []), ...(FACTS?.people || []).map((p) => [p.name, () => upd({ with: { kind: "user", id: p.id } }), r.with?.kind === "user" && r.with.id === p.id]), ...(api.createTeam ? ["sep", ["New team", () => { newTeamAt = i; endUi(); draw(); }]] : [])];
        card.append(h("div", { class: "rule" }, h("span", { class: "w", text: "With" }), menuPill(withWords(r), withItems, "With")));
        if (newTeamAt === i) card.append(newTeamRow((key) => upd({ with: { kind: "team", id: key } })));
        else if (r.with?.kind === "team") { const tb = teamBox(r.with.id, !!r.with.all); if (tb) card.append(tb); }
      }
      if (never[i] >= 0) card.append(h("p", { class: "rwarn", text: `Can never run: rule ${never[i] + 1} catches every lead it would.` }));
      box.append(card);
    });

    box.append(h("div", { class: `card2 rcard${S.as === -1 ? " on" : ""}` }, h("div", { class: "rhead" }, h("span", { class: "rname", text: routes.length ? "Otherwise" : "Everyone" })), h("div", { class: "rule" }, h("span", { class: "w", text: "Book" }), menuPill(mName(a.meeting), MEETINGS.map((m) => [`${m.name}, ${m.length} min`, () => set({ meeting: m.id }), m.id === a.meeting]), "Otherwise"))));
    if (routes.length < 30) box.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add a rule`, onclick: () => { const f = qs.find((x) => x.options.length) || qs[0]; const field = f ? f.name : PAST_ROUTES[0].field; openRule = routes.length; S.as = routes.length; setRoutes([...routes, { field, ...routeStart(field, f), meeting: MEETINGS.find((m) => m.id !== a.meeting)?.id || MEETINGS[0].id }]); } })));
  }

  /**
   * The picked team, in place: how it distributes meetings (Round robin, Weighted round robin, Load balanced) and its
   * members in round-robin order, each with a weight under Weighted round robin. Changes save to the team itself (the
   * same team as Routing › Teams and Meetings), so every form and meeting using it follows.
   */
  function teamBox(key, all) {
    const t = FACTS?.teams?.find((x) => x.key === key);
    if (!t || !t.id || !Array.isArray(t.members)) return null;
    const pname = (id) => FACTS?.people?.find((p) => p.id === id)?.name || "Former teammate";
    const method = t.method || "rr";
    const save = async (p) => {
      if (!api.saveTeam) return;
      try {
        await api.saveTeam({ id: t.id, name: t.name, revision: t.revision ?? 0, method: p.method ?? method, members: p.members ?? t.members });
        toast("Team saved");
      } catch (e) {
        toast(userMessage(e) || "Couldn't save the team. Try again.");
      }
      // Read the team again (its new revision, or what someone else saved meanwhile).
      try { FACTS = await api.routingFacts(); } catch {}
      if (alive) endUi();
    };
    const box = h("div", { class: "tbox" });
    // Leads who already have an account owner book with that owner before any rule (Routing's keep step).
    box.append(h("div", { class: "rule" }, h("span", { class: "w", text: "First" }), h("span", { class: "tfix", text: "Account owner" })));
    if (all) box.append(h("div", { class: "rule" }, h("span", { class: "w", text: "Attendees" }), h("span", { class: "tfix", text: "Everyone on the team" })));
    else box.append(h("div", { class: "rule" }, h("span", { class: "w", text: "Distribution" }), menuPill(METHOD_LABEL[method] || "Round robin", Object.entries(METHOD_LABEL).map(([v, label]) => [label, () => void save({ method: v }), v === method]), "Distribution")));
    const list = h("div", { class: "tmems" });
    t.members.forEach((m, i) => {
      const row = h("div", { class: "tmem" }, h("span", { class: "tav", text: (pname(m.user)[0] || "?").toUpperCase(), "aria-hidden": "true" }), h("span", { class: "tname", text: pname(m.user) }));
      if (method === "weighted" && !all) {
        const w = h("input", { class: "in tw", type: "number", min: "1", max: "10", value: String(m.weight || 1), "aria-label": `Weight for ${pname(m.user)}` });
        w.addEventListener("change", () => { const v = Math.max(1, Math.min(10, Math.round(Number(w.value) || 1))); void save({ members: t.members.map((x, j) => (j === i ? { ...x, weight: v } : x)) }); });
        row.append(w);
      }
      row.append(h("button", { class: "ib sm", "aria-label": `Remove ${pname(m.user)}`, "data-tip": "Remove", html: SVG(P.x, 12), disabled: t.members.length < 2 ? "" : null, onclick: () => void save({ members: t.members.filter((_, j) => j !== i) }) }));
      list.append(row);
    });
    box.append(list);
    const addable = (FACTS?.people || []).filter((p) => !t.members.some((m) => m.user === p.id));
    if (addable.length) box.append(h("div", {}, menuPill("Add member", addable.map((p) => [p.name, () => void save({ members: [...t.members, { user: p.id, weight: 1 }] })]), "Add member")));
    return box;
  }

  /** A new team from the With menu: its name, then Create. It starts with no members; they're added in the team box. */
  function newTeamRow(pick) {
    const name = h("input", { class: "in", placeholder: "Team name", maxlength: "80", "aria-label": "Team name" });
    const go = h("button", { class: "pill primary", type: "submit", text: "Create", disabled: "" });
    name.addEventListener("input", () => { go.disabled = !name.value.trim(); });
    const create = async () => {
      const n = name.value.trim();
      if (!n || !api.createTeam) return;
      go.disabled = true;
      try {
        const { key } = await api.createTeam(n);
        try { FACTS = await api.routingFacts(); } catch {}
        newTeamAt = -1;
        pick(key);
        toast("Team created");
      } catch (e) {
        go.disabled = false;
        toast(userMessage(e) || "Couldn't create the team. Try again.");
      }
    };
    setTimeout(() => name.focus(), 0);
    return h("form", { class: "tbox tnew", onsubmit: (e) => { e.preventDefault(); void create(); } }, name, h("div", { class: "chips" }, go, h("button", { class: "pill", type: "button", text: "Cancel", onclick: () => { newTeamAt = -1; endUi(); draw(); } })));
  }

  /** One condition: the question or past fill, its test and its value, with a lead word (When, and, or). */
  function condRow(r, lead, qs, qOf, fieldLabel, upd, remove) {
    const q = qOf(r.field);
    const kind = routeKind(r.field, q);
    const row = h("div", { class: "rule" }, h("span", { class: "w", text: lead }));
    row.append(menuPill(fieldLabel(r.field), [...qs.map((x) => [x.label, () => upd({ field: x.name, ...routeStart(x.name, x) }), x.name === r.field]), "sep", ...PAST_ROUTES.map((p) => [p.label, () => upd({ field: p.field, ...routeStart(p.field) }), p.field === r.field])], "Question"));
    const ops = ROUTE_OPS[kind];
    if (ops.length > 1) row.append(menuPill(OP_LABEL[r.op] || "is", ops.map((op) => [OP_LABEL[op], () => upd({ op, value: op === "between" ? ["", ""] : op === "filled" || op === "empty" ? undefined : Array.isArray(r.value) && kind !== "choice" ? r.value[0] : r.value === undefined ? (kind === "choice" ? [] : "") : r.value }), op === r.op]), "Test"));
    const num = (v, label, fn) => { const i2 = h("input", { class: "in num", type: "number", inputmode: "decimal", value: v ?? "", "aria-label": label }); i2.addEventListener("change", () => fn(i2.value.trim())); return i2; };
    if (r.op !== "filled" && r.op !== "empty") {
      if (kind === "choice") {
        const vals = Array.isArray(r.value) ? r.value : r.value ? [r.value] : [];
        row.append(menuPill(vals.map((v) => q?.options.find((o) => o.value === v)?.label || v).join(" or ") || "Pick", (q?.options || []).map((o) => [o.label || o.value, () => upd({ value: vals.includes(o.value) ? vals.filter((v) => v !== o.value) : [...vals, o.value] }), vals.includes(o.value)]), "Answer"));
      } else if (kind === "yesno") row.append(menuPill(r.value === "false" ? "No" : "Yes", [["Yes", () => upd({ value: "true" }), r.value !== "false"], ["No", () => upd({ value: "false" }), r.value === "false"]], "Yes or no"));
      else if (kind === "days") row.append(num(r.value, "Days", (v) => upd({ value: v === "" ? "" : Number(v) })), h("span", { class: "w", text: "days" }));
      else if (r.op === "between") { const v2 = Array.isArray(r.value) ? r.value : ["", ""]; row.append(num(v2[0], "From", (v) => upd({ value: [v, v2[1]] })), h("span", { class: "w", text: "and" }), num(v2[1], "To", (v) => upd({ value: [v2[0], v] }))); }
      else if (kind === "number") row.append(num(Array.isArray(r.value) ? r.value[0] : r.value, "Number", (v) => upd({ value: v })));
      else { const t = h("input", { class: "in txt", value: Array.isArray(r.value) ? r.value[0] || "" : r.value ?? "", "aria-label": "Answer" }); t.addEventListener("change", () => upd({ value: t.value.trim() })); row.append(t); }
    }
    if (remove) row.append(h("button", { class: "ib", "aria-label": "Remove the condition", html: SVG(P.x, 14), onclick: remove }));
    return row;
  }

  // Always do: what every send does, whatever it books. Email and Slack ride on the form; Send to and Follow-ups are
  // the form's destinations and workflows, so they need the form saved once.
  let extra = { form: "", sends: null, tools: null, flows: null, lists: null, allLists: null, crm: null, crmList: null, busy: false };
  async function loadExtra(force) {
    const id = cur?.formId || "";
    if (!force && extra.form === id && extra.sends) return;
    extra = { form: id, sends: id ? null : [], tools: extra.tools, flows: id ? null : [], lists: id ? null : [], allLists: null, crm: null, crmList: null, busy: true };
    const [sends, tools, flows, lists, allLists, crm] = await Promise.all([id ? api.sends(id).catch(() => []) : [], extra.tools || api.tools().catch(() => []), id ? api.followUps(id).catch(() => []) : [], id ? api.formLists(id).catch(() => []) : [], api.allLists().catch(() => []), id && api.crmLink ? api.crmLink(id).catch(() => null) : null]);
    if (!alive || extra.form !== id) return;
    extra = { ...extra, sends, tools, flows, lists, allLists, crm, busy: false };
    endUi();
  }
  async function ensureForm() {
    const c = cur;
    if (c.formId) return c.formId;
    if (!built() || !brandOf(c)) { toast("Build the form first"); return ""; }
    try {
      if (c.name === "New form") c.name = formName();
      const r = await api.saveDraft({ formId: null, name: c.name, html: sourceHtml(), css: c.body.css, brand: brandOf(c)?.css || "", after: c.body.after, kitId: c.brandId, lang: mainLang(), langs: c.body.langs || {} });
      c.formId = r.formId;
      if (c.state === "new") c.state = "draft";
      save(true); pubUi();
      return r.formId;
    } catch (e) {
      toast(userMessage(e) || "Couldn't save the form. Try again.");
      return "";
    }
  }
  function alwaysCard(a, set) {
    const al = a.always || {};
    const setA = (p) => set({ always: { email: !!al.email, to: al.to || [], slack: !!al.slack, ...p } });
    if (!extra.busy && ((cur?.formId || "") !== extra.form || !extra.sends)) void loadExtra(true);
    // One dropdown picks which notification to set; its settings sit under it.
    const sends = extra.sends || [], flows = extra.flows || [], lists = extra.lists || [];
    const count = (n) => (n ? String(n) : "");
    const kinds = [
      { v: "email", t: "Email the team", icon: SVG('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', 16), st: al.email ? "On" : "" },
      { v: "slack", t: "Post to Slack", icon: logoImg("slack.com"), st: al.slack ? "On" : "" },
      { v: "send", t: "Send to a tool", icon: SVG('<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', 16), st: count(sends.length) },
      { v: "follow", t: "Follow-up", icon: SVG('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v3a3 3 0 0 0 3 3h6.5"/><path d="M13 12l2.5 2.5L13 17"/>', 16), st: count(flows.length) },
      { v: "list", t: "Add to a list", icon: SVG('<path d="M4 6h11M4 12h11M4 18h7"/><path d="M18 15v6M15 18h6"/>', 16), st: count(lists.length) },
      // A Salesforce Campaign (222): only with a Salesforce sync on.
      ...(extra.crm?.source_id ? [{ v: "crm", t: "Salesforce Campaign", icon: logoImg("salesforce.com"), st: extra.crm.link ? "On" : "" }] : []),
    ];
    const now = kinds.some((k) => k.v === S.notif) ? S.notif : "email";
    const card = h("div", { class: "sec" }, h("h4", { text: "Notification" }), logoPick("Notification", kinds, now, (v) => { S.notif = v; endUi(); }));
    const body0 = h("div", { class: "nset" });
    const sw = (label, on, flip) => h("div", { class: "row2" }, h("span", { class: "lbl", text: label }), h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: flip })));
    if (now === "email") {
      body0.append(sw("On", !!al.email, () => setA({ email: !al.email })));
      if (al.email) { const i = h("input", { class: "in", placeholder: "name@company.com, name@company.com", value: (al.to || []).join(", "), "aria-label": "Team emails", style: "height:34px" }); i.addEventListener("change", () => setA({ to: i.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean) })); body0.append(i); }
    } else if (now === "slack") {
      body0.append(sw("On", !!al.slack, () => setA({ slack: !al.slack })));
    } else if (now === "send") {
      // Send to: CRMs and webhooks.
      const list = h("div", { class: "arow" });
      for (const d of sends) list.append(h("span", { class: "pill" }, h("span", { html: logoImg(d.domain) }), h("span", { text: d.name }), h("button", { class: "ib sm", "aria-label": `Stop sending to ${d.name}`, html: SVG(P.x, 12), onclick: async () => { if (await api.removeSend(d)) void loadExtra(true); } })));
      const addSend = async (to) => { const id = await ensureForm(); if (!id) return; try { if (await api.addSend(id, to)) void loadExtra(true); } catch (e) { toast(userMessage(e) || "Couldn't add it. Try again."); } };
      const have = new Set(sends.map((d) => d.name));
      list.append(menuPill("Add", [...(extra.tools || []).filter((t) => !have.has(t.name)).map((t) => [t.name, () => addSend(t)]), ...((extra.tools || []).length ? ["sep"] : []), ["Webhook", () => addSend("webhook")]], "Send to"));
      body0.append(list);
    } else if (now === "list") {
      // Add to a list: each fill joins these lists in Emails › Audiences (list_forms, 157).
      const row = h("div", { class: "arow" });
      const setList = async (l, on) => { const id = await ensureForm(); if (!id) return; try { await api.setFormList(l.id, id, on); void loadExtra(true); } catch (e) { toast(userMessage(e) || "Couldn't change it. Try again."); } };
      for (const l of lists) row.append(h("span", { class: "pill" }, h("span", { text: l.name }), h("button", { class: "ib sm", "aria-label": `Stop adding fills to ${l.name}`, html: SVG(P.x, 12), onclick: () => setList(l, false) })));
      const have = new Set(lists.map((l) => l.id));
      const newList = async () => { const l = await api.newList(); if (l) await setList(l, true); };
      row.append(menuPill("Add", [...(extra.allLists || []).filter((l) => !have.has(l.id)).map((l) => [l.name, () => setList(l, true)]), ...((extra.allLists || []).some((l) => !have.has(l.id)) ? ["sep"] : []), ["New list", newList]], "Add to a list"));
      body0.append(row);
    } else if (now === "crm") {
      // Salesforce Campaign: each fill joins the Campaign as Submitted.
      const crm = extra.crm, row = h("div", { class: "arow" });
      const setCamp = async (c) => { const id = await ensureForm(); if (!id) return; try { if (await api.setCrmCampaign(crm.source_id, id, c)) void loadExtra(true); } catch (e) { toast(userMessage(e) || "Couldn't change it. Try again."); } };
      if (crm.link) row.append(h("span", { class: "pill" }, h("span", { html: logoImg("salesforce.com") }), h("span", { text: crm.link.campaign_name }), h("button", { class: "ib sm", "aria-label": `Stop adding fills to ${crm.link.campaign_name}`, html: SVG(P.x, 12), onclick: () => setCamp(null) })));
      if (!extra.crmList) {
        extra.crmList = [];
        void (async () => { try { extra.crmList = await api.crmCampaigns(crm.source_id); endUi(); } catch (e) { toast(userMessage(e) || "Couldn't read Salesforce's Campaigns."); } })();
      }
      row.append(menuPill(crm.link ? "Change" : "Pick a Campaign", (extra.crmList || []).map((c) => [c.name, () => setCamp(c)]), "Salesforce Campaign"));
      body0.append(row);
    } else {
      // Follow-ups: workflows that start on this form.
      const list = h("div", { class: "arow" });
      for (const f of flows) list.append(h("button", { class: "pill", text: f.name, onclick: () => api.openWorkflow(f.id) }));
      const follow = async (when) => { const id = await ensureForm(); if (id) { save(true); api.newFollowUp(id, when); } };
      list.append(menuPill("New follow-up", [["When they send it", () => follow("sent")], ...(a.kind === "meeting" ? [["When they don't book", () => follow("not_booked")]] : [])], "New follow-up"));
      body0.append(list);
    }
    card.append(body0);
    return card;
  }

  // ── The form check (docs/studio-v2-plan.md 6.5 and Part 16): only what the owner decides (the page's own rules,
  // On submission, languages), each with a way to the spot. Errors stop Publish. What code can make right it makes
  // right as a change lands (tune): the brand's fonts and readable colors go into the form's CSS, one undo step, and
  // the guard (src/lib/studio/guard.ts) keeps layout, taps, choices, dropdowns and focus right wherever the form shows.
  // The measure at phone, tablet and desktop widths feeds the tune; what it still finds (`measured`, never shown and
  // never a stop) is what scripts/studio-check.ts and scripts/studio-templates-check.ts hold at zero. ──────────
  let issues = [], layoutFound = [], checkT = 0, checkRun = 0, checkKey = "", tunedKey = "", tuneOff = false;
  function runCheck() {
    clearTimeout(checkT);
    checkT = setTimeout(async () => {
      if (!alive || !cur || PK) return;
      if (!built()) { issues = []; layoutFound = []; return checkUi(); }
      const key = `${sourceHtml()}\n${body().css}\n${brandOf(cur)?.css || ""}\n${JSON.stringify(body().after)}\n${MEETINGS.length}\n${brandOf(cur)?.profile?.industry || ""}\n${JSON.stringify(body().langs)}`;
      // Each change once, never while Tia writes or the owner types CSS, and never one Undo or Redo brought back.
      let looks = false;
      if (!S.busy && S.mode !== "code" && key !== tunedKey) {
        tunedKey = key;
        if (tuneOff) tuneOff = false;
        else if (tuneCss()) return;
        else looks = true;
      }
      if (key === checkKey && !looks) return;
      checkKey = key;
      const base = [...checkStudioPage({ html: sourceHtml(), after: body().after, meetings: loaded ? MEETINGS : null, industry: brandOf(cur)?.profile?.industry ?? null, langs: body().langs }), ...staleLangs()];
      issues = base; checkUi();
      const run = ++checkRun;
      const lay = await layoutIssues().catch(() => ({ found: [], rules: new Map() }));
      if (run !== checkRun || !alive) return;
      if (looks && tuneLooks(lay.rules)) return;
      layoutFound = lay.found; issues = base; checkUi();
    }, 400);
  }
  /** One tune of the form's CSS, as its own undo step. */
  function tuneTo(css) {
    if (css === body().css) return false;
    snap(); body().css = css; changed(); draw(); refresh();
    return true;
  }
  /** The brand's fonts, and colors that read on their own backgrounds, in the form's CSS. */
  const tuneCss = () => { const brand = brandOf(cur)?.css || ""; return tuneTo(readableCssText(brandFonts(body().css || "", brand), brand)); };
  /** What the measure found hard to read, made readable in the form's CSS (its readable block). */
  function tuneLooks(rules) {
    if (!rules.size) return false;
    const had = readBlock(body().css);
    const next = new Map([...had, ...rules]);
    if (next.size === had.size && [...next].every(([k, v]) => had.get(k) === v)) return false;
    return tuneTo(writeBlock(body().css, next));
  }
  async function layoutIssues() {
    const main = await layoutFor(sourceHtml(), mainLang(), "");
    const out = [...main.found];
    for (const [code, html] of Object.entries(body().langs || {})) for (const i of (await layoutFor(html, code, languageName(code))).found) if (i.code === "sideways" || i.code === "clipped") out.push(i);
    return { found: out, rules: main.rules };
  }
  async function layoutFor(html, lang, label) {
    const out = [];
    let rules = new Map();
    const css = pageCss(brandOf(cur)?.css, body().css);
    const fonts = brandOf(cur)?.css ? allowedFonts(brandOf(cur)?.css || "", body().css || "") : null;
    for (const w of [390, 768, 1100]) {
      // Off screen, not hidden: hidden text and choices would read as removed.
      const box = h("div", { style: `position:fixed;left:-30000px;top:0;width:${w}px;height:1000px;overflow:auto;pointer-events:none`, "aria-hidden": "true", inert: true });
      $("layer").append(box);
      const r = box.attachShadow({ mode: "open" });
      // Measured at rest: a page sliding in would read as wider than it is.
      r.innerHTML = `<style>${css}</style><style>${AT_REST}</style><div class="cl-root"${lang ? ` lang="${lang}" dir="${isRtl(lang) ? "rtl" : "ltr"}"` : ""}>${html}</div>`;
      // Every step, condition and the thank-you at once, so each is measured.
      r.querySelectorAll("[hidden]").forEach((e) => e.removeAttribute("hidden"));
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      if (!alive) return { found: out, rules };
      // The same measure as the template check (src/lib/studio/measure.ts); what's hard to read becomes the tune's rules.
      rules = measureWidth(box, r.querySelector(".cl-root"), w, { label, fonts, out, rules });
      box.remove();
    }
    return { found: out, rules };
  }
  /** The spot where an issue is fixed (StudioControl.go): never Tia, only the place in the Studio. */
  function goTo(where) {
    if (!cur || PK) return;
    const w = String(where || "");
    if (w === "after") { S.view = "thanks"; setMode("edit"); return; }
    if (!built()) return;
    if (w === "langs") { if (S.mode !== "preview") setMode("preview"); langUi(); if (!(menuEl && menuFor === $("langBtn"))) langMenu(); return; }
    if (S.mode !== "edit") setMode("edit");
    if (w === "add") { setSide("build"); addsOpen(true); return; }
    const m = /^(page|q):(.*)$/.exec(w);
    if (!m) return;
    const steps = stepsIn(src);
    let el = null;
    if (m[1] === "q") el = [...src.querySelectorAll("[name],[data-cl-name]")].find((x) => (x.getAttribute("name") || x.getAttribute("data-cl-name")) === m[2]) || null;
    const at = m[1] === "page" ? (m[2] === "cover" || m[2] === "thanks" ? m[2] : Math.min(Math.max(0, Number(m[2]) || 0), Math.max(0, steps.length - 1))) : el?.closest("[data-cl-thanks]") ? "thanks" : el?.closest("[data-cl-cover]") ? "cover" : Math.max(0, steps.findIndex((st) => st.contains(el)));
    S.view = at; S.design = false;
    S.sel = el?.closest("[data-k]")?.getAttribute("data-k") || null;
    draw(); panel(); tree(); endUi(); overlay();
  }
  function checkUi() {
    const errs = issues.filter((i) => i.level === "error").length;
    if (!errs && /first$/.test(S.pubMsg)) S.pubMsg = "";
    emit();
  }
  /** The state for the page's header. */
  function emit() {
    if (!alive) return;
    api.onState?.({
      ready: loaded && !!cur,
      chatId: cur?.id || "",
      formId: cur?.formId || "",
      name: cur?.name || "",
      state: cur?.state || "new",
      canPublish: !S.publishing && !!cur && built() && !!brandOf(cur) && !S.busy && !PK,
      publishing: S.publishing,
      issues: built() ? issues.map((i) => ({ level: i.level === "error" ? "error" : "warning", text: i.text, ...(i.go ? { go: i.go } : /On submission/.test(i.text) ? { go: "after" } : {}) })) : [],
      measured: built() ? layoutFound.map((i) => i.text) : [],
      msg: S.pubMsg,
      previewing: S.mode === "preview" && !PK,
      canPreview: !!cur && built() && !PK,
      canUndo: S.mode !== "preview" && !!cur && !!H().past.length,
      canRedo: S.mode !== "preview" && !!cur && !!H().future.length,
      logic: !!S.logic && S.mode === "edit" && built() && !PK,
      canLogic: !!cur && built() && !PK,
    });
  }

  // ── Languages (docs/studio-v2-plan.md 6.4): the form in the site's language, and in others Tia translates. Visitors
  // get their own language with a switch on the form; right-to-left languages flip it. ──────────────────────────
  const COMMON = ["en", "es", "fr", "de", "pt", "it", "nl", "ar", "he", "ja", "zh", "ko", "hi", "pl", "sv", "tr"];
  const mainLang = () => body()?.lang || brandOf(cur)?.profile?.language || "en";
  const sig = (html) => { let x = 0; for (let i = 0; i < html.length; i++) x = (x * 31 + html.charCodeAt(i)) | 0; return String(x); };
  function staleLangs() { const now = sig(sourceHtml()); return Object.keys(body().langs || {}).filter((c) => body().langFrom?.[c] && body().langFrom[c] !== now).map((c) => ({ level: "warning", code: "lang-old", text: `The ${languageName(c)} version is older than the form. Update it in Languages.`, go: "langs" })); }
  function langUi() {
    const b = $("langBtn");
    b.hidden = !cur || !built();
    b.classList.toggle("on", !!S.lang);
    // Languages is an icon (docs/forms-redesign-plan.md B3): the language in view is in its name and tooltip.
    b.innerHTML = S.translating ? tiaSvg(14, true) : SVG(P.globe, 15);
    const code = (S.lang || mainLang()).toUpperCase();
    b.setAttribute("data-lang", code);
    b.setAttribute("aria-label", `Languages, ${code}`);
    b.setAttribute("data-tip", `Languages (${code})`);
  }
  function langMenu() {
    const langs = Object.keys(body().langs || {});
    const now = sig(sourceHtml());
    const row = (code, main) => h("div", { class: "mrow" },
      h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String((S.lang || mainLang()) === code), onclick: () => { closeMenu(); if (S.mode !== "preview") setMode("preview"); S.lang = main ? "" : code; langUi(); draw(); } }, h("span", { class: "nm", text: `${languageName(code)}${main ? " (the form's own)" : ""}` })),
      !main && body().langFrom?.[code] !== now ? h("button", { class: "pill", text: "Update", onclick: () => { closeMenu(); void translate(code); } }) : null,
      !main ? h("button", { class: "ib", "aria-label": `Remove ${languageName(code)}`, html: SVG(P.del, 14), onclick: () => { snap(); delete body().langs[code]; delete body().langFrom[code]; if (S.lang === code) S.lang = ""; changed(); langUi(); draw(); closeMenu(); } }) : null);
    const suggest = [...new Set([...(brandOf(cur)?.profile?.languages || []), ...COMMON])].filter((c) => c !== mainLang() && !langs.includes(c)).slice(0, 10);
    const add = suggest.map((c) => { const b = h("button", { class: "mi small", html: `${SVG(P.plus, 14)}<span class="nm"></span>`, onclick: () => { closeMenu(); void translate(c); } }); b.querySelector(".nm").textContent = languageName(c); return b; });
    openMenu($("langBtn"), [row(mainLang(), true), ...langs.map((c) => row(c, false)), h("div", { class: "msep" }), h("div", { class: "ihead" }, h("span", { text: "Add a language" })), ...add], 280);
  }
  $("langBtn").onclick = () => (menuEl && menuFor === $("langBtn") ? closeMenu() : langMenu());
  async function translate(code) {
    if (S.translating || S.busy || !built()) return;
    const c = cur, html = sourceHtml();
    S.translating = code; langUi(); toast(`Tia is writing the form in ${languageName(code)}`);
    try {
      // Only the words go to Tia and come back, put back in the same places, so the page can't change shape.
      const copy = clean(html);
      const slots = [];
      const walk = (n) => { for (const x of n.childNodes) { if (x.nodeType === 3 && x.textContent.trim()) slots.push({ node: x }); else if (x.nodeType === 1) { for (const a of ["placeholder", "alt", "title", "aria-label", "data-cl-label"]) if (x.getAttribute(a)?.trim()) slots.push({ el: x, attr: a }); if (!["SCRIPT", "STYLE"].includes(x.tagName)) walk(x); } } };
      walk(copy);
      const words = slots.map((t) => (t.node ? t.node.textContent : t.el.getAttribute(t.attr)));
      const done2 = await api.translate(words, `${languageName(code)} (${code})`);
      if (done2.length !== slots.length) throw new UserError(`Tia couldn't write the ${languageName(code)} version. Try again.`);
      slots.forEach((t, i) => { if (t.node) t.node.textContent = done2[i]; else t.el.setAttribute(t.attr, done2[i]); });
      c.body.langs[code] = copy.innerHTML.trim();
      c.body.langFrom[code] = sig(html);
      if (cur === c) { S.lang = code; if (S.mode !== "preview") setMode("preview"); }
      changed();
      toast(`${languageName(code)} added`);
    } catch (e) {
      toast(userMessage(e) || "Couldn't translate the form.");
    } finally {
      S.translating = "";
      if (alive) { langUi(); draw(); }
    }
  }

  // ── Publish ───────────────────────────────────────────────────────────────────────────────────────────
  const formName = () => (src.querySelector("h1,h2,h3,legend")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) || `${brandOf(cur)?.name || "New"} form`;
  function pubUi() {
    emit();
  }
  /** Publish from the header: the form check first, then the form goes live. */
  async function publishNow() {
    // The page's own rules run here, on the page as it is now; the measure never stops it (the guard makes it right).
    if (S.publishing || !cur || !built() || !brandOf(cur) || S.busy) return "failed";
    const now = [...checkStudioPage({ html: sourceHtml(), after: body().after, meetings: loaded ? MEETINGS : null, industry: brandOf(cur)?.profile?.industry ?? null, langs: body().langs }), ...staleLangs()];
    const errs = now.filter((i) => i.level === "error");
    if (errs.length) { issues = now; S.pubMsg = `Fix ${errs.length === 1 ? "1 problem" : `${errs.length} problems`} first`; emit(); return "blocked"; }
    const c = cur;
    S.publishing = true; S.pubMsg = ""; pubUi();
    let ok = "failed";
    try {
      if (c.name === "New form") c.name = formName();
      const r = await api.publish({ formId: c.formId || null, name: c.name, html: sourceHtml(), css: c.body.css, brand: brandOf(c)?.css || "", after: c.body.after, kitId: c.brandId, lang: mainLang(), langs: c.body.langs || {} });
      c.formId = r.formId; c.state = "live"; ok = "live";
      if (r.problem) S.pubMsg = r.problem;
      toast(`${c.name} is live`);
    } catch (e) {
      S.pubMsg = userMessage(e) || "Couldn't publish. Try again.";
    } finally {
      S.publishing = false;
      if (alive) { pubUi(); save(true); }
    }
    return ok;
  }

  function newChat(silent) {
    const c = blank(cur?.brandId && brandOf(cur) ? cur.brandId : brands[0]?.id || "");
    chats.unshift(c);
    if (!silent) { open(c); if (!brands.length && !c.body.style) setTimeout(themeGallery, 0); }
    return c;
  }
  async function open(c) {
    if (cur && cur !== c) save(true);
    if (!c.body) { const full = await api.chat(c.id).catch(() => null); c.body = full?.body || blank(c.brandId).body; if (full?.name) c.name = full.name; }
    c.body.after ||= { kind: "thanks", url: "", meeting: "", routes: [] };
    c.body.turns ||= []; c.body.log ||= []; c.body.ids ||= {}; c.body.langs ||= {}; c.body.langFrom ||= {};
    await loadThreads(c);
    cur = c;
    PK = null; peekUi();
    setSource(c.body.html || "");
    stepAt = 0; done = false; coverOn = true; S.sel = null; S.about = null; S.pubMsg = ""; S.hello = "";
    S.lang = "";
    if (!c.body.lang && brandOf(c)?.profile?.language) c.body.lang = brandOf(c).profile.language;
    // The chat starts folded, so the form (or the templates on an empty one) shows whole; the bar opens it.
    S.side = "build";
    if (S.mode !== "edit") S.mode = "edit";
    S.view = 0;
    aboutUi(); brandUi(); renderLog(); sideUi(); setMode("edit"); pubUi(); buttons(); langUi();
    const b = brandOf(c);
    if (b && !b.css) void readLook(b);
  }

  // ── Brands: the workspace's own, each with its real logo and the CSS Tia read from its site ─────────────
  // Shown in Design's theme card (with the industry and the reading state), picked in the theme gallery.
  function brandUi() { if (S.design && !S.sel && S.mode === "edit") panel(); }
  /** The industry, country and languages the site told Tia about, as a menu of industries. */
  function profileMenu(anchor) {
    const b = brandOf(cur);
    if (!b?.profile) return;
    if (menuEl && menuFor === anchor) return closeMenu();
    openMenu(anchor, INDUSTRIES.map((i) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(i.key === b.profile.industry), text: i.name, onclick: () => { closeMenu(); b.profile = { ...b.profile, industry: i.key }; api.keepProfile(b.id, b.profile); brandUi(); renderLog(); runCheck(); } })), 260);
  }
  function useBrand(id) {
    const b = brands.find((x) => x.id === id); if (!b || !cur) return;
    const old = brandOf(cur);
    // A built form asks first, keeps its look until the new one is ready, then Tia moves it over in one change.
    if (built() && old && old.id !== id) return switchDialog(old, b);
    if (cur.brandId !== id || cur.body.style) { snap(); cur.brandId = id; delete cur.body.style; delete cur.body.styleCss; changed(); }
    brandUi(); draw(); renderLog();
    return b.css ? Promise.resolve() : readLook(b);
  }
  function switchDialog(old, b) {
    closeDialog();
    const box = h("div", { class: "dlgbox" }, h("h2", { text: `Switch this form to ${b.name}?` }), h("p", { class: "hint0", text: `Tia changes its look and ${old.name}'s name in its words.` }),
      h("div", { class: "acts" }, h("button", { class: "pill", text: `Keep ${old.name}`, onclick: closeDialog }), h("button", { class: "pill primary", text: "Switch", onclick: () => { closeDialog(); void switchBrand(old, b); } })));
    $("layer").append(h("div", { class: "dlg", id: "brandDlg", role: "dialog", "aria-modal": "true", "aria-label": "Switch brand", onmousedown: (e) => { if (e.target.id === "brandDlg") closeDialog(); } }, box));
  }
  async function switchBrand(old, b) {
    const c = cur;
    S.hold = old.css || "";
    snap(); c.brandId = b.id; delete c.body.style; delete c.body.styleCss; changed();
    brandUi(); draw(); renderLog();
    if (!b.css) await readLook(b);
    S.hold = "";
    if (!alive || cur !== c) return;
    if (!b.css) { draw(); return; }
    draw();
    void send(`Switch this form to ${b.name}`, { from: old.name });
  }
  async function readLook(b, fresh = false) {
    if (looking.has(b.id)) return;
    looking.add(b.id); b.lookErr = "";
    brandUi(); renderLog();
    try {
      const r = await api.look(b.id, fresh);
      b.css = readableCssText(r.css); api.keepCss(b.id, b.css);
      if (r.profile && !b.profile) { b.profile = r.profile; api.keepProfile(b.id, r.profile); }
      if (r.say && cur?.brandId === b.id && !TH.open?.messages.length) S.hello = r.say;
      if (cur?.brandId === b.id) { draw(); if (S.mode === "code") showCode(); }
    } catch (e) {
      b.lookErr = userMessage(e) || `Couldn't read ${b.name}'s look.`;
    } finally {
      looking.delete(b.id);
      if (alive) { brandUi(); renderLog(); }
    }
  }
  const hostOf = (u) => { try { return new URL(/^https?:\/\//i.test(String(u).trim()) ? String(u).trim() : `https://${String(u).trim()}`).hostname.replace(/^www\./, ""); } catch { return ""; } };

  // Your own brand: the website, then a screen where Tia learns it. The site is read for its name and logo ("Is this the
  // brand?"), then for its look, while Tia's corners move over a sketch of the site; the sketch ends in the brand's colors.
  let draft = { step: 1, url: "", look: null, busy: "", err: "", browser: false, stage: 0, kit: null, el: null, vars: null };
  let stageT = 0;
  const STAGES = (host) => [`Opening ${host}`, "Finding your logo and name", "Reading your colors", "Reading your fonts", "Reading buttons and fields", "Building your form theme"];
  // What the corners frame at each stage.
  const STAGE_AT = ["lpage", "llogo", "lhero", "lh1", "lform", "lpage"];
  function openDialog(url = "") {
    closeDialog();
    draft = { step: 1, url, look: null, busy: "", err: "", browser: false, stage: 0, kit: null, el: null, vars: null };
    $("layer").append(h("div", { class: "dlg", id: "brandDlg", role: "dialog", "aria-modal": "true", "aria-label": "Use your own brand", onmousedown: (e) => { if (e.target.id === "brandDlg" && !draft.busy) closeDialog(); } }, h("div", { class: "dlgbox", id: "dlgBody" })));
    dialog();
  }
  function closeDialog() { clearInterval(stageT); stageT = 0; $("brandDlg")?.remove(); }
  /** From the look menu: the website typed there, learned at once. */
  function learnSite(url) { openDialog(url); void readSiteNow(); }
  /** Move through the stages on a clock while a read runs, never past the last one of the read (it ends with the read). */
  function runStages(from, to, ms) {
    clearInterval(stageT);
    draft.stage = from; dialog();
    stageT = setInterval(() => { if (draft.stage >= to || !$("brandDlg")) { clearInterval(stageT); return; } draft.stage++; dialog(); }, ms);
  }
  function dialog() {
    const box = $("dlgBody"); if (!box) return;
    const learning = draft.busy === "site" || draft.busy === "browser" || draft.step >= 2;
    box.classList.toggle("learnbox", learning);
    if (learning) return learnUi(box);
    box.innerHTML = "";
    const acts = h("div", { class: "acts" });
    box.append(h("h2", { text: "Use your own brand" }));
    const site = h("input", { class: "in", placeholder: "yourwebsite.com", value: draft.url, id: "dlgSite", "aria-label": "Website", autocomplete: "off" });
    const go = h("button", { class: "pill primary", type: "submit", text: "Learn", disabled: !hostOf(draft.url).includes(".") || null });
    site.addEventListener("input", () => { draft.url = site.value; draft.err = ""; go.disabled = !hostOf(draft.url).includes("."); });
    box.append(h("form", { class: "siteform", onsubmit: (e) => { e.preventDefault(); void readSiteNow(); } }, site, go));
    if (draft.err) box.append(h("div", { class: "err", text: draft.err }));
    if (draft.browser) acts.append(h("button", { class: "pill", text: "Read it in a browser", onclick: () => void scanNow() }));
    acts.append(h("button", { class: "pill", text: "Cancel", onclick: closeDialog }));
    box.append(acts);
    setTimeout(() => site.focus(), 0);
  }
  function realPage(el) {
    const html = draft.look?.preview, shot = draft.look?.shot;
    const sk = el.querySelector(".lsite"), sketch = el.querySelector(".lpage");
    const has = el.querySelector(".lreal");
    if (draft.step < 2 || (!html && !shot)) { if (has) { has.remove(); sketch.hidden = false; el.classList.remove("real"); } return; }
    if (has) return;
    const box = h("div", { class: "lreal" });
    if (html) {
      // No scripts, no same origin, no forms or popups: the page is only drawn.
      const f = h("iframe", { sandbox: "", referrerpolicy: "no-referrer", title: `${hostOf(draft.look.site || draft.url)} home page`, tabindex: "-1", "aria-hidden": "true" });
      f.srcdoc = html;
      box.append(f);
      const fit = () => { if (box.isConnected && box.clientWidth) f.style.transform = `scale(${box.clientWidth / 1280})`; };
      new ResizeObserver(fit).observe(box);
      requestAnimationFrame(fit);
    } else {
      const img = h("img", { src: shot, alt: "", referrerpolicy: "no-referrer" });
      img.addEventListener("error", () => { box.remove(); sketch.hidden = false; el.classList.remove("real"); });
      box.append(img);
    }
    sketch.hidden = true;
    sk.querySelector(".lpage").after(box);
    el.classList.add("real");
  }
  /** The learning screen: built once, then kept in step so the corners and colors move instead of jumping. */
  function learnUi(box) {
    const host = hostOf(draft.look?.site || draft.url);
    if (!draft.el) {
      const ln = (...w) => h("div", { class: "ln" }, ...w.map((x) => h("i", { style: `width:${x}%` })));
      draft.el = h("div", { class: "learn" },
        h("div", { class: "lsite", "aria-hidden": "true" },
          h("div", { class: "lbar" }, h("span", { class: "fav" }), h("span", { class: "host" })),
          h("div", { class: "lpage" },
            h("div", { class: "lnav" }, h("div", { class: "llogo" }, h("span", { class: "ph" })), h("div", { class: "links" }, h("i"), h("i"), h("i"))),
            h("div", { class: "lbody" },
              h("div", { class: "lhero" }, h("p", { class: "lh1" }), ln(92, 70, 40), h("span", { class: "lbtn", text: "Get started" })),
              h("div", { class: "lform" }, h("span", { class: "fl" }), h("span", { class: "fl" }), h("span", { class: "lbtn", text: "Send" })))),
          h("div", { class: "lscan" }),
          h("div", { class: "lcatch" }, h("i"), h("i"), h("i"), h("i"))),
        h("div", { class: "llower" }));
    }
    const el = draft.el;
    if (el.parentElement !== box) { box.innerHTML = ""; box.append(el); }
    // The sketch: the site's address, its real logo once found, its name as the headline.
    el.querySelector(".host").textContent = host;
    const name = draft.look?.name || draft.kit?.name || "";
    el.querySelector(".lh1").textContent = name || host;
    const logo = draft.look?.logo || draft.kit?.logo || "";
    const slot = el.querySelector(".llogo"), fav = el.querySelector(".fav");
    if (logo && slot.querySelector("img")?.getAttribute("src") !== logo) { slot.replaceChildren(h("img", { src: logo, alt: "" })); fav.replaceChildren(h("img", { src: logo, alt: "" })); }
    const done = draft.step === 4;
    el.classList.toggle("done", done);
    // Once read: the site's own home page in place of the sketch (its share picture when the page draws nothing
    // without its scripts), so the owner sees the site they know.
    realPage(el);
    // The brand's own variables on the screen, so the sketch paints in them.
    if (draft.kit?.css && !draft.vars) {
      loadFonts(draft.kit.css);
      draft.vars = measureBrand(draft.kit.css);
      for (const [k, v] of draft.vars) el.style.setProperty(k, v);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("painted")));
    }
    // The corners: over what's being read now.
    const sk = el.querySelector(".lsite");
    const target = el.querySelector(`.${STAGE_AT[Math.min(draft.stage, STAGE_AT.length - 1)]}`);
    requestAnimationFrame(() => {
      if (!target || !sk.isConnected) return;
      const a = sk.getBoundingClientRect(), r = target.getBoundingClientRect(), pad = 6;
      const c = el.querySelector(".lcatch");
      c.style.width = `${r.width + pad * 2}px`; c.style.height = `${r.height + pad * 2}px`;
      c.style.transform = `translate(${r.left - a.left - pad}px, ${r.top - a.top - pad}px)`;
      sk.style.setProperty("--lscan-to", `${Math.max(60, a.height - 8)}px`);
    });
    // Under the sketch: the steps, then what's asked or found.
    const low = el.querySelector(".llower"); low.innerHTML = "";
    const st = STAGES(host);
    const ok = draft.step === 2 ? 2 : done ? st.length : draft.stage;
    low.append(h("h2", { text: done ? `${name || host}'s look` : draft.step === 2 ? "Is this the brand?" : `Learning ${host}` }));
    if (draft.step !== 2 && !done) {
      const list = h("ol", { class: "lsteps", "aria-live": "polite" });
      st.forEach((t, i) => { if (i > ok) return; const now = i === ok && !draft.err; list.append(h("li", { class: i < ok ? "ok" : now ? "now" : "" }, h("span", { class: "dot", html: i < ok ? SVG(P.check, 14) : now ? tiaSvg(16, true) : "" }), h("span", { text: t }))); });
      low.append(list);
    }
    if (draft.step === 2) {
      const nm = h("input", { class: "in nameedit", value: draft.look.name, id: "dlgName", "aria-label": "Brand name" });
      const yes = h("button", { class: "pill primary", text: draft.busy === "confirm" ? "Saving" : "Yes, use this brand", disabled: !!draft.busy || !draft.look.name.trim() || null, onclick: () => void confirmNow() });
      nm.addEventListener("input", () => { draft.look.name = nm.value; yes.disabled = !nm.value.trim(); el.querySelector(".lh1").textContent = nm.value || host; });
      low.append(h("div", { class: "confirm" }, draft.look.logo ? (() => { const img = h("img", { alt: "" }); tryLogo(img, [draft.look.logo], () => img.replaceWith(h("span", { class: "bempty", text: draft.look.name.charAt(0) }))); return img; })() : h("span", { class: "bempty", text: draft.look.name.charAt(0) }), h("div", { class: "t" }, nm, h("span", { text: draft.look.site }))));
      if (!draft.look.logo) low.append(h("p", { class: "hint0", text: "No logo found on the site. Forms show the name until one is added in Settings, Brand." }));
      if (draft.err) low.append(h("div", { class: "err", text: draft.err }));
      low.append(h("div", { class: "acts" }, h("button", { class: "pill", text: "Back", disabled: !!draft.busy || null, onclick: () => { draft.step = 1; draft.err = ""; draft.el = null; dialog(); } }), yes));
      return;
    }
    if (done) {
      const found = h("div", { class: "lfound" });
      for (const [v, t] of [["--brand-primary", "Main"], ["--brand-text", "Text"], ["--brand-bg", "Background"]]) if (draft.vars?.get(v)) found.append(h("span", { class: "chip" }, h("b", { style: `background:var(${v})` }), h("span", { text: t })));
      const font = fontName(draft.vars?.get("--brand-head") || draft.vars?.get("--brand-font"));
      if (font) found.append(h("span", { class: "chip" }, h("span", { class: "aa", style: "font-family:var(--brand-head, var(--brand-font))", text: "Aa" }), h("span", { text: font })));
      low.append(found);
      low.append(h("div", { class: "acts" }, h("button", { class: "pill primary", id: "learnDone", text: "Start building", onclick: closeDialog })));
      setTimeout(() => $("learnDone")?.focus(), 0);
      return;
    }
    if (draft.err) {
      low.append(h("div", { class: "err", text: draft.err }));
      const b = brands.find((x) => x.id === draft.kit?.id);
      low.append(h("div", { class: "acts" }, h("button", { class: "pill", text: "Close", onclick: closeDialog }), b ? h("button", { class: "pill primary", text: "Try again", onclick: () => void learnLook(b, true) }) : null));
      return;
    }
    if (draft.step === 3) low.append(h("div", { class: "acts" }, h("button", { class: "pill", text: "Hide", onclick: closeDialog })));
  }
  /**
   * The brand's look as the form will wear it: a hidden sample page (heading, line, field, button) in the brand's CSS,
   * read back from the browser, so any brand stylesheet works, with or without --brand-* variables.
   */
  function measureBrand(css) {
    const host = h("div", { style: "position:fixed;left:-9999px;top:0;width:480px;visibility:hidden;pointer-events:none", "aria-hidden": "true" });
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${String(css).replace(/:root\b/g, ":host")}</style><div class="page"><h1 class="heading">Aa</h1><p class="text">Aa</p><input class="field"><button class="btn" type="button">Aa</button></div>`;
    const cs = (sel) => getComputedStyle(root.querySelector(sel));
    const clear = (c) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
    const pg = cs(".page"), hd = cs(".heading"), tx = cs(".text"), fd = cs(".field"), bt = cs(".btn");
    const primary = !clear(bt.backgroundColor) ? bt.backgroundColor : !clear(bt.borderTopColor) && bt.borderTopWidth !== "0px" ? bt.borderTopColor : hd.color;
    const out = new Map([
      ["--brand-bg", clear(pg.backgroundColor) ? "" : pg.backgroundColor],
      ["--brand-text", hd.color],
      ["--brand-muted", tx.color],
      ["--brand-font", pg.fontFamily],
      ["--brand-head", hd.fontFamily],
      ["--brand-primary", primary],
      ["--brand-on-primary", clear(bt.backgroundColor) ? primary : bt.color],
      ["--brand-btn-radius", bt.borderTopLeftRadius],
      ["--brand-field", clear(fd.backgroundColor) ? "" : fd.backgroundColor],
      ["--brand-line", fd.borderTopColor],
      ["--brand-bw", fd.borderTopWidth],
      ["--brand-radius", fd.borderTopLeftRadius],
    ].filter(([, v]) => v));
    host.remove();
    return out;
  }
  /** The first font family's name. */
  const fontName = (family) => (/^\s*["']?([^"',]+)/.exec(family || "") || [])[1]?.trim() || "";
  /** The Google fonts a brand's CSS imports, loaded on the page so the sketch can show them. */
  function loadFonts(css) {
    for (const m of String(css).matchAll(/@import url\(\s*["']?(https:\/\/fonts\.googleapis\.com\/css2\?[^"')]+)["']?\s*\)/g)) {
      if ([...document.head.querySelectorAll("link[data-cl-font]")].some((l) => l.getAttribute("href") === m[1])) continue;
      document.head.append(h("link", { rel: "stylesheet", href: m[1], "data-cl-font": "" }));
    }
  }
  async function readSiteNow() {
    const host = hostOf(draft.url);
    if (!host.includes(".") || draft.busy) return;
    const had = brands.find((b) => hostOf(b.site) === host);
    if (had) { closeDialog(); useBrand(had.id); return; }
    draft.busy = "site"; draft.err = ""; draft.browser = false; draft.el = null;
    runStages(0, 1, 1200);
    try { draft.look = await api.readSite(host); draft.step = 2; }
    catch (e) { draft.err = userMessage(e) || `Couldn't open ${host}.`; draft.browser = !!e?.browser; }
    finally { draft.busy = ""; clearInterval(stageT); if (alive) dialog(); }
  }
  async function scanNow() {
    const host = hostOf(draft.url);
    draft.busy = "browser"; draft.err = ""; draft.el = null;
    runStages(0, 1, 2400);
    try {
      const { kitId } = await api.scan(host);
      let kit = null;
      for (let i = 0; i < 40 && alive && $("brandDlg"); i++) {
        await new Promise((r) => setTimeout(r, 3000));
        kit = await api.kit(kitId).catch(() => null);
        if (kit && (kit.logo || kit.scanStatus === "done" || kit.scanStatus === "failed")) break;
      }
      if (!kit || kit.scanStatus === "failed") throw new UserError(`Couldn't read ${host} in a browser either.`);
      draft.look = { site: host, url: `https://${host}`, name: kit.name, logo: kit.logo, logoUrl: kit.logoUrl, logoSvg: kit.logoSvg };
      draft.step = 2;
    } catch (e) { draft.err = userMessage(e) || `Couldn't read ${host} in a browser.`; draft.browser = false; }
    finally { draft.busy = ""; clearInterval(stageT); if (alive) dialog(); }
  }
  async function confirmNow() {
    if (draft.busy) return;
    draft.busy = "confirm"; draft.err = ""; dialog();
    try {
      const { kitId } = await api.confirm({ url: draft.look.url || `https://${draft.look.site}`, name: draft.look.name.trim(), logoUrl: draft.look.logoUrl || null, logoSvg: draft.look.logoSvg || null });
      const had = brands.find((x) => x.id === kitId);
      const b = had || { id: kitId, name: draft.look.name.trim(), site: draft.look.site, logo: draft.look.logo, css: "" };
      if (!had) brands = [...brands, b];
      draft.busy = "";
      if (!cur) await open(newChat(true));
      // A built form on another brand asks first (the switch dialog takes the screen); otherwise learn the look here.
      const old = brandOf(cur);
      if (built() && old && old.id !== kitId) { closeDialog(); useBrand(kitId); return; }
      await learnLook(b, false);
    } catch (e) { draft.busy = ""; draft.err = userMessage(e) || "Couldn't save the brand."; dialog(); }
  }
  /** The look, read with the steps showing; ends painted in the brand, or with the error and Try again. */
  async function learnLook(b, fresh) {
    draft.kit = b; draft.step = 3; draft.err = "";
    runStages(2, 5, 2400);
    if (fresh) await readLook(b, true);
    else await useBrand(b.id);
    while (looking.has(b.id) && alive) await new Promise((r) => setTimeout(r, 200));
    clearInterval(stageT);
    if (!alive || !$("brandDlg") || draft.kit !== b) return;
    if (b.css) { draft.step = 4; draft.stage = 5; }
    else draft.err = b.lookErr || `Couldn't read ${b.name}'s look.`;
    dialog();
  }

  // ── The chats with Tia on this form (Part 13): each one a row in studio_threads (166), or kept with the form
  // until 166 is in. One is open in the bar's chat; sending with none open starts one. ──────────────────────────────
  let TH = { list: [], open: null, local: false };
  async function loadThreads(c) {
    let list = api.threads ? await api.threads(c.id).catch(() => null) : null;
    const local = list === null;
    if (local) list = Array.isArray(c.body.threads) ? c.body.threads.map((t) => ({ ...t, messages: cleanMessages(t.messages) })) : [];
    TH = { list, open: null, local };
    // A form from before chats were kept one by one: its conversation so far is its "Earlier chat".
    if (!list.length) {
      const msgs = earlierMessages(c.body);
      if (msgs.length) { const t = { id: uuid(), title: "Earlier chat", mine: true, byName: "You", updatedAt: c.updatedAt || new Date().toISOString(), messages: msgs }; list.push(t); void keepThread(t, c); }
    }
    list.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
    TH.open = list[0] || null;
  }
  /** Saves a chat: on the server once the form's row is there, or with the form before 166. */
  async function keepThread(t, c) {
    if (!t || !c || dropped.has(c.id)) return;
    t.messages = cleanMessages(t.messages);
    if (!TH.local && api.saveThread) {
      try { await save(true); await api.saveThread(c.id, { id: t.id, title: t.title, messages: t.messages }); return; }
      catch (e) { if (!e?.missing) { toast(userMessage(e) || "Couldn't save the chat."); return; } TH.local = true; }
    }
    if (cur === c) { c.body.threads = TH.list.map(({ id, title, mine, byName, updatedAt, messages }) => ({ id, title, mine, byName, updatedAt, messages })); save(true); }
  }
  function newThread() { TH.open = null; S.about = null; S.thList = false; aboutUi(); setSide("ai"); renderLog(); $("askIn").focus(); }
  async function dropThread(t) {
    if (S.busy && TH.open === t) return toast("Wait for Tia to finish");
    if (api.confirmDeleteThread && !(await api.confirmDeleteThread(t.title))) return;
    TH.list = TH.list.filter((x) => x !== t);
    if (TH.open === t) TH.open = null;
    renderLog();
    if (TH.local || !api.deleteThread) { const c = cur; if (c) { c.body.threads = TH.list.map(({ id, title, mine, byName, updatedAt, messages }) => ({ id, title, mine, byName, updatedAt, messages })); save(true); } }
    else api.deleteThread(t.id).catch((e) => toast(userMessage(e) || "Couldn't delete the chat."));
    toast("Chat deleted");
  }
  /** Chats on this form, in the chat column in place of the messages: newest first, who started each, when, and delete. */
  function listUi() {
    const on = !!S.thList && S.side === "ai";
    $("thList").hidden = !on; $("msgs").hidden = on;
    $("thHist").setAttribute("aria-pressed", String(on));
    if (!on) return;
    const box = $("thList"); box.innerHTML = "";
    if (!TH.list.length) return void box.append(h("p", { class: "hint0", text: "No chats yet" }));
    for (const t of TH.list) box.append(h("div", { class: `throw${TH.open === t ? " on" : ""}`, role: "listitem" },
      h("button", { class: "thpick", "aria-current": TH.open === t ? "true" : null, onclick: () => { TH.open = t; S.thList = false; renderLog(); listUi(); } }, h("span", { text: t.title }), h("small", { text: [t.mine ? "You" : t.byName, whenWords(t.updatedAt)].filter(Boolean).join(", ") })),
      h("button", { class: "ib", "aria-label": `Delete ${t.title}`, html: SVG(P.del, 14), onclick: () => void dropThread(t).then(listUi) })));
  }
  $("thHist").onclick = () => { S.thList = !S.thList; listUi(); };
  $("thNew").onclick = () => newThread();

  const STARTS = ["A demo request that asks team size", "A new patient booking form", "An event sign-up with a plus-one", "A quote request with a file upload"];
  function renderLog() {
    const boxEl = $("msgs"); boxEl.innerHTML = "";
    if (!cur) return;
    const b = brandOf(cur);
    const ready = !!b && !!b.css && !looking.has(b.id);
    const t = TH.open;
    const log = t?.messages || [];
    $("thTitle").textContent = t ? t.title : "New chat";
    $("thWho").textContent = t ? (t.mine ? "Started by you" : `Started by ${t.byName}`) : "";
    if (!log.some((m) => m.who === "me")) {
      const g = h("div", { class: "msg ai" }, h("div", { class: "who", html: `${tiaSvg(18)}<span>Tia</span>` }));
      if (S.hello) g.append(h("div", { class: "text", text: S.hello }));
      for (const m of log) if (m.who === "ai" && m.text) g.append(h("div", { class: "text", text: m.text }));
      g.append(h("div", { class: "text", text: !b ? "Pick your brand or a style to start." : built() ? `What should we change on ${cur.name}?` : b.style ? "What do you want to build?" : `What do you want to build for ${b.name}?` }));
      // Before anything is built (no Design panel yet): the look is picked here, and the industry fixed in one click.
      if (!b && loaded) g.append(h("div", {}, h("button", { class: "pill", id: "pickTheme", text: "Pick your brand or a style", onclick: themeGallery })));
      if (b?.profile && !built()) { const pb = h("button", { class: "profile", id: "profileBtn", "aria-haspopup": "menu", "aria-label": "Industry, country and language" }, h("span", { text: profileWords(b.profile) }), h("span", { html: SVG(P.chev, 12), style: "display:inline-flex;color:var(--muted)" })); pb.onclick = () => profileMenu(pb); g.append(pb); }
      if (b && !built() && ready) g.append(h("div", { class: "starts" }, ...(b.profile ? industryOf(b.profile.industry).forms : STARTS).map((s) => h("button", { text: s, onclick: () => send(s) }))));
      boxEl.append(g);
    }
    if (log.some((m) => m.who === "me")) log.forEach((m, i) => {
      const d = h("div", { class: `msg ${m.who}` });
      if (m.who === "ai") d.append(h("div", { class: "who", html: `${tiaSvg(18, !!m.live)}<span>Tia</span>` }));
      if (m.files?.length) d.append(h("div", { class: "chips" }, ...m.files.map((n) => h("span", { class: "fchip", html: SVG(P.clip, 12) }, h("span", { text: n })))));
      if (m.text) d.append(h("div", { class: "text", text: m.text }));
      if (m.status) d.append(h("div", { class: "status", text: m.status }));
      if (m.did) { const x = h("div", { class: "did", html: SVG(P.check, 13) }); x.append(h("span", { text: m.did })); d.append(x); }
      if (m.changes?.length) d.append(h("div", { class: "chg" }, ...m.changes.map((x) => h("div", { class: `chr ${x.kind}` }, h("i", { html: SVG(x.kind === "new" ? P.plus : P.pen, 13) }), h("span", { class: "cw", text: x.was ? `${x.was} → ${x.words}` : x.words }), h("span", { class: "ck", text: x.kind === "new" ? "New" : "Changed" })))));
      if (m.ask && i === log.length - 1 && !S.busy) d.append(h("div", { class: "ask" }, h("strong", { text: m.ask.question }), h("div", { class: "chips" }, ...m.ask.options.map((o) => h("button", { class: "pill", text: o, onclick: () => send(o) })))));
      if (m.err) d.append(h("div", { class: "err", text: m.err }));
      boxEl.append(d);
    });
    boxEl.scrollTop = boxEl.scrollHeight;
    const input = $("askIn");
    // The bar stays open to a click with no brand yet: it opens the chat, where the look is picked.
    input.disabled = false;
    input.placeholder = !b ? (loaded ? "Pick your brand or a style to start" : "Loading brands") : !ready && b.lookErr ? "Try reading the brand again" : !ready ? `Reading ${b.name}'s look` : built() ? "Ask Tia to change anything" : "Describe the form";
    if (!S.busy) $("send").disabled = !ready;
  }
  function aboutUi() { $("about").hidden = !S.about; $("aboutText").textContent = S.about ? `About: ${S.about.label}` : ""; }
  $("aboutX").onclick = () => { S.about = null; aboutUi(); };

  function tagOf(t, n) { const o = t.lastIndexOf(`<${n}>`); if (o < 0) return null; const s = o + n.length + 2, c = t.indexOf(`</${n}>`, s); return { body: c < 0 ? t.slice(s) : t.slice(s, c), closed: c >= 0 }; }
  const patches = (t) => [...t.matchAll(/<patch id="([^"]+)">([\s\S]*?)<\/patch>/g)].map((m) => ({ id: m[1], html: m[2] }));
  let ctl = null, lastPaint = 0;
  async function send(text, extra) {
    text = String(text || "").trim();
    const c = cur, b = brandOf(c);
    const files = extra?.files ?? (extra?.from ? [] : takeFiles());
    if ((!text && !files.length) || S.busy || !b || !b.css || looking.has(b.id)) return;
    if (!text) text = files.length === 1 ? `Use ${files[0].name}` : "Use these files";
    $("askIn").value = "";
    // The chat open in the bar, or a new one named after this message.
    let th = TH.open;
    if (!th) { th = { id: uuid(), title: cleanTitle(text) || "New chat", mine: true, byName: "You", updatedAt: new Date().toISOString(), messages: [] }; TH.list.unshift(th); TH.open = th; }
    else if (!th.messages.some((m) => m.who === "me")) th.title = cleanTitle(text) || th.title;
    const before = turnsOf(th.messages);
    th.messages.push({ who: "me", text, ...(files.length ? { files: files.map((f) => f.name) } : {}) });
    const reply = { who: "ai", text: "", status: "Thinking", live: true };
    th.messages.push(reply);
    const about = S.about; S.about = null; aboutUi();
    S.busy = true; busyUi(true); renderLog();
    const wasBuilt = built();
    snap();
    // The brand block is the same for every message in this chat, so the server caches it; each message carries only
    // the form as it is now (whitespace between tags dropped) and the new words.
    const brandBlock = `BRAND\n${b.style ? `[Style: ${b.name}, one of Claritia's form styles, picked by the owner. Build only with its CSS and keep the page's classes.]` : `[Brand: ${b.name} (${b.site}), confirmed. Build only with its brand CSS.]`}${b.profile ? `\n${recipeText(b.profile)}` : ""}\n<brand_css>${b.css}</brand_css>\n[Meeting types (id: name)] ${MEETINGS.length ? MEETINGS.map((m) => `${m.id}: ${m.name}, ${m.length} min`).join("; ") : "none yet"}${b.logo ? "\n[The brand's logo is set; the form shows it in img[data-cl-logo].]" : "\n[No logo yet. Use img[data-cl-logo] anyway; it hides until one is added.]"}`;
    const ctx = `\n\n[${wasBuilt ? "THE FORM IS BUILT" : "NOTHING BUILT YET"}]${files.length ? `\n[Attached: ${files.map((f) => f.name).join(", ")}]` : ""}\n[The form now]\n<form_html>${sourceHtml().replace(/>\s+</g, "><")}</form_html>\n<form_css>${c.body.css}</form_css>\n<after>${JSON.stringify(c.body.after)}</after>${about ? `\n[This message is about the element with id="${about.id}" (${about.label}). Change only that element unless the owner asks for more.]` : ""}${extra?.from ? `\n[The brand just changed from ${extra.from} to ${b.name}. Put ${b.name} in place of ${extra.from} everywhere in the words, change any form CSS that used ${extra.from}'s own colors, fonts or variables to the brand CSS, and keep every question, name, value and id.]` : ""}`;
    const textFiles = files.filter((f) => f.text !== undefined);
    // Tia reads this chat's last turns and the form as it is now, so a new chat still knows the form.
    const turns = [...before, { role: "user", content: text + textFiles.map((f) => `\n\n[File ${f.name}]\n${f.text}`).join("") + ctx }];
    ctl = new AbortController();
    try {
      const r = await api.tia(turns, (t) => {
        const say = tagOf(t, "say");
        reply.text = say ? say.body.trim() : "";
        const open = (n) => { const x = tagOf(t, n); return x && !x.closed; };
        reply.status = open("form_html") ? "Building the form" : open("form_css") ? "Styling it" : patches(t).length || open("patch") ? "Changing it" : say ? "" : "Thinking";
        // A first build paints as it streams; changes to a built form land whole.
        const now = performance.now();
        if (!wasBuilt && cur === c && now - lastPaint > 250) { lastPaint = now; const fh = tagOf(t, "form_html"), fc = tagOf(t, "form_css"); if (fc) c.body.css = fc.body; if (fh) { setSource(fh.body); stepAt = 0; done = false; } if (fh || fc) draw(); }
        if (cur === c) renderLog();
      }, ctl.signal, { brand: brandBlock, built: wasBuilt && !extra?.from, files: files.filter((f) => f.data).map(({ name, type, data }) => ({ name, type, data })) });
      finish(c, r.text, reply, wasBuilt);
      if (r.cut) reply.err = "The answer was cut short. Ask for a smaller change.";
    } catch (e) {
      if (e?.text) finish(c, e.text, reply, wasBuilt);
      reply.err = e?.name === "AbortError" ? "" : userMessage(e) || "Tia didn't finish. Try again.";
    } finally {
      ctl = null;
      reply.live = false; reply.status = "";
      S.busy = false;
      // The chat goes to the top of the list and is kept (the chat's messages are its last 100).
      th.updatedAt = new Date().toISOString();
      TH.list = [th, ...TH.list.filter((x) => x !== th)];
      if (alive) { busyUi(false); if (cur === c) renderLog(); }
      void keepThread(th, c);
    }
  }
  function finish(c, t, reply, wasBuilt) {
    if (S.side !== "ai") $("aiDot").hidden = false;
    queueMicrotask(() => { if (!alive || S.side === "ai" || cur !== c) return; S.last = reply.did || String(reply.text || "").split(/(?<=[.!?])\s/)[0] || ""; lastUi(); });
    const say = tagOf(t, "say"), ask = tagOf(t, "ask"), fh = tagOf(t, "form_html"), fc = tagOf(t, "form_css"), add = tagOf(t, "css_add"), did = tagOf(t, "did"), af = tagOf(t, "after");
    reply.text = say ? say.body.trim() : reply.text;
    const here = cur === c;
    const beforeHtml = here && wasBuilt ? sourceHtml() : "";
    const tree0 = here ? src : clean(c.body.html);
    let changedSomething = false;
    if (fc?.closed) { c.body.css = fc.body.trim(); changedSomething = true; }
    let next = tree0;
    if (fh?.closed) { next = clean(fh.body.trim()); changedSomething = true; }
    for (const p of patches(t)) {
      const tg = next.querySelector(`[id="${CSS.escape(p.id)}"]`);
      if (!tg) continue;
      const fresh = clean(p.html);
      tg.replaceWith(...fresh.childNodes);
      changedSomething = true;
    }
    if (add?.closed && add.body.trim()) { const css = c.body.css; const i = css.indexOf(EDIT); c.body.css = i >= 0 ? `${css.slice(0, i).trimEnd()}\n${add.body.trim()}\n${css.slice(i)}` : `${css.trimEnd()}\n${add.body.trim()}`; changedSomething = true; }
    if (af?.closed) { try { const a = JSON.parse(af.body); if (["thanks", "page", "meeting"].includes(a.kind)) { c.body.after = { kind: a.kind, url: String(a.url || ""), ...(a.tool && a.tool !== "claritia" && SCHEDULERS.some((x) => x.value === a.tool) ? { tool: a.tool, link: String(a.link || "") } : {}), meeting: MEETINGS.some((m) => m.id === a.meeting) ? a.meeting : c.body.after.meeting || MEETINGS[0]?.id || "", routes: Array.isArray(a.routes) ? a.routes.map(cleanRoute).filter((r) => r && MEETINGS.some((m) => m.id === r.meeting)) : [], ...(a.mode === "one" || a.mode === "routing" ? { mode: a.mode } : c.body.after.mode ? { mode: c.body.after.mode } : {}), ...(c.body.after.none ? { none: c.body.after.none } : {}), ...(c.body.after.before ? { before: c.body.after.before } : {}), ...(c.body.after.always ? { always: c.body.after.always } : {}) }; changedSomething = true; } } catch {} }
    // Built is built: a question only stands when nothing changed.
    if (ask?.closed && !(wasBuilt && changedSomething)) { try { const a = JSON.parse(ask.body); if (a.question) reply.ask = { question: String(a.question), options: (a.options || []).map(String).slice(0, 5) }; } catch {} }
    if (changedSomething) reply.did = (did?.closed && did.body.trim().slice(0, 60)) || (wasBuilt ? "Changed the form" : "Built the form");
    const html = (() => { const x = next.cloneNode(true); x.querySelectorAll("[data-k]").forEach((e) => e.removeAttribute("data-k")); return x.innerHTML.trim(); })();
    c.body.html = html;
    if (changedSomething) {
      if (!wasBuilt && c.name === "New form" && html) { const hd = next.querySelector("h1,h2,h3,legend"); c.name = (hd?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) || c.name; }
      if (c.state === "live") c.state = "changed";
      if (c.state === "new" && html) c.state = "draft";
    }
    if (here) {
      if (fh?.closed) { stepAt = 0; done = false; }
      setSource(html);
      S.sel = null;
      // What Tia added or changed is marked on the form and listed in the chat until it's kept.
      const list = changedSomething && beforeHtml ? tiaChanges(beforeHtml, html) : [];
      if (list.length) reply.changes = list.map(({ kind, words, was }) => ({ kind, words, ...(was ? { was } : {}) }));
      S.marks = list.length ? { list, from: H().past.length } : null;
      draw(); refresh(); pubUi(); buttons(); marksUi();
    }
  }
  function busyUi(b) {
    $("send").disabled = false;
    $("send").innerHTML = b ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>Stop` : `${SVG(P.send, 14)}Ask`;
    $("send").setAttribute("aria-label", b ? "Stop" : "Ask Tia");
    $("empty").classList.toggle("live", b);
    emptyUi();
    $("emptyText").textContent = b ? "Tia is building your form" : "Your form shows here as Tia builds it";
    pubUi();
  }
  $("attachBtn").disabled = false;
  // Files for Tia: pictures (5 MB) and PDFs (10 MB) go as they are; text files (200 KB) go inside the words. Up to 5.
  let pending = [];
  const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  function attachedUi() {
    const box = $("attached"); box.innerHTML = ""; box.hidden = !pending.length;
    pending.forEach((f, i) => box.append(h("span", { class: "fchip", html: SVG(P.clip, 12) }, h("span", { text: f.name }), h("button", { "aria-label": `Remove ${f.name}`, html: SVG(P.x, 10), onclick: () => { pending.splice(i, 1); attachedUi(); } }))));
    if (!S.busy && brandOf(cur)?.css) $("send").disabled = false;
  }
  async function addFiles(list) {
    for (const file of [...list]) {
      if (pending.length >= 5) { toast("Up to 5 files a message"); break; }
      const isText = /^text\//.test(file.type) || /\.(txt|csv|md|json)$/i.test(file.name);
      if (IMG.includes(file.type) && file.size > 5 * 1024 * 1024) { toast(`${file.name} is over 5 MB`); continue; }
      if (file.type === "application/pdf" && file.size > 10 * 1024 * 1024) { toast(`${file.name} is over 10 MB`); continue; }
      if (isText && file.size > 200 * 1024) { toast(`${file.name} is over 200 KB`); continue; }
      if (!IMG.includes(file.type) && file.type !== "application/pdf" && !isText) { toast(`${file.name} isn't a picture, PDF or text file`); continue; }
      if (isText) pending.push({ name: file.name, type: "text/plain", text: (await file.text()).slice(0, 200_000) });
      else { const buf = new Uint8Array(await file.arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); pending.push({ name: file.name, type: file.type, data: btoa(bin) }); }
    }
    attachedUi();
  }
  function takeFiles() { const f = pending; pending = []; attachedUi(); return f; }
  $("attachBtn").onclick = () => $("fileIn").click();
  $("fileIn").addEventListener("change", () => { void addFiles($("fileIn").files || []); $("fileIn").value = ""; });
  $("askIn").addEventListener("paste", (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); void addFiles(fs); } });
  // Files dropped on the bar or the chat go with the next message.
  const boxEl = $("askBox"), dock = $("tDock");
  dock.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); boxEl.classList.add("drop"); } });
  dock.addEventListener("dragleave", (e) => { if (!dock.contains(e.relatedTarget)) boxEl.classList.remove("drop"); });
  dock.addEventListener("drop", (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); boxEl.classList.remove("drop"); void addFiles(e.dataTransfer.files); });
  listen(window, "pagehide", () => save(true));

  // ── Start ─────────────────────────────────────────────────────────────────────────────────────────────
  setMode("edit");
  setDevice("desk");
  brandUi();
  (async () => {
    const [bs, ms, cs] = await Promise.all([api.brands().catch(() => []), api.meetings().catch(() => []), api.chats().catch(() => [])]);
    void api.people?.().then((ps) => { if (ps?.length) PEOPLE = ["Anyone", ...ps]; }).catch(() => {});
    if (!alive) return;
    // Each brand's text colors read on its backgrounds, brands read before this rule too (readable.ts).
    brands = bs.map((b) => ({ ...b, css: b.css ? readableCssText(b.css) : b.css, lookErr: "" }));
    MEETINGS = ms;
    void api.calendarBrand?.().then((v) => { if (alive && v !== CAL_BRAND) { CAL_BRAND = v; if (built()) draw(); } }).catch(() => {});
    void api.planLocks?.().then((v) => { if (alive) { LOCKED = v || {}; addsUi(); } }).catch(() => {});
    chats = cs;
    loaded = true;
    let first = null;
    if (api.start.formId) {
      first = chats.find((c) => c.formId === api.start.formId) || null;
      if (!first) {
        first = await api.fromForm(api.start.formId).catch(() => null);
        if (first) {
          chats.unshift(first);
          const b = brands.find((x) => x.id === first.brandId);
          if (b && !b.css && first.brandCss) b.css = first.brandCss;
          delete first.brandCss;
          save(true);
        }
      }
    }
    if (!first && api.start.chatId) first = chats.find((c) => c.id === api.start.chatId) || null;
    if (!first && !api.start.fresh) first = chats[0] || null;
    if (!first) first = newChat(true);
    await open(first);
    if (api.start.fresh && api.start.text) {
      $("askIn").value = api.start.text.slice(0, 2000);
      setSide("ai");
    }
    emit();
    if (!brandOf(cur) && built()) themeGallery();
  })();

  return {
    stop() {
      save(true);
      alive = false;
      ctl?.abort();
      clearTimeout(saveT); clearTimeout(toastT);
      for (const f of off) f();
    },
    publish: publishNow,
    go: goTo,
    preview() { if (PK) return; setMode(S.mode === "preview" ? "edit" : "preview"); },
    undo() { if (S.mode !== "preview") undo(); },
    redo() { if (S.mode !== "preview") redo(); },
    rename(name) {
      const n = String(name || "").trim().slice(0, 120);
      if (!cur || !n || n === cur.name) return;
      cur.name = n; save(); emit();
    },
    logic(on) {
      if (PK || !cur || !built()) return;
      if (on === (!!S.logic && S.mode === "edit")) return;
      if (!on) return leaveLogic();
      S.logic = true; S.design = false; addsOpen(false);
      if (S.lsel === undefined) S.lsel = S.view === "all" ? 0 : S.view;
      S.sel = null; overlay(); setMode("edit");
    },
  };
}
