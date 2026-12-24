/* eslint-disable */
// @ts-nocheck
import { checkForm, DEFAULT_CONSENT, emptyForm } from "../../../../lib/forms/schema";
import { userMessage } from "../../../../lib/errors";
import { LIVE_CSS } from "../../../../lib/forms/element";
import { EXTRAS_CSS } from "../../../../lib/forms/extras";
import { formToPage } from "../../../../lib/studio/fromForm";
import { checkStudioPage } from "../../../../lib/studio/check";
import { cleanPage, pageForm } from "../../../../lib/studio/page";
import { guardSheet } from "../../../../lib/studio/guard";
import { guardCss } from "../../../../lib/studio/guardCss";
import { allowedFonts, brandFonts, readableCssText, readBlock, writeBlock } from "../../../../lib/studio/readable";
import { AT_REST, measureWidth } from "../../../../lib/studio/measure";
import { pageNumbers } from "../../../../lib/studio/numbers";
import { freshStyle, styleCssById, styleCssThen, styleName } from "../../../../lib/studio/styleCss";
import { CARD_FONTS, cardCss, styleSample } from "../../../../lib/forms/gallery/cardLook";
import { fontsUrl, THEMES } from "../../../../lib/forms/gallery/themes";
import { INDUSTRIES, industryOf, isRtl, languageName, profileWords, recipeText } from "../../../../lib/studio/industries";
import { ACCESS_CSS, around, confetti, consentSpot, endsHere, holds, limitMsg, linkErrors, oneNone, pageBox, pageCounts, pipes, showCover, shownValues, shuffle } from "../../../../lib/studio/runtime";
import { AGE_IF, splitIf } from "../../../../lib/studio/showIf";
import { ONE_CSS, oneKeys, PICK_CSS, pickers, splitOne } from "../../../../lib/studio/pageParts";
import { baseName, isLayout, PICK_KINDS, SAVES, QGROUPS, QNAME, questionHtml, readJumps, renameValueIn, stepShowIfs, TEXT_KINDS, uniqueName, uniqueValue, valueFollows, writeJumps } from "../../../../lib/studio/builder";
import { QHELP, typeHue, typeMatches } from "../../../../lib/studio/questionHelp";
import { movesFocus } from "../../pointer";
import { TIPS_EVENT, tipsOn } from "../tipsStore";
import { TIA_STYLE, tiaSvg } from "../../../../lib/studio/tia";
import { cleanMessages, cleanTitle, earlierMessages, turnsOf, whenWords } from "../../../../lib/studio/threads";
import type { StudioTemplates } from "../../../../lib/forms/gallery/studioList";
import { pickedPages, pickPages } from "../../../../lib/forms/gallery/pagesPick";
import type { PagesMode } from "../../../../lib/forms/gallery/pages";
import { UserError } from "@/lib/errors";
import { panelBox } from "../../wizardStack";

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
.pill, .ib, .swc, .lkt, .lay { transition: transform .16s var(--ease); }
.pill:active:not(:disabled), .ib:active:not(:disabled), .swc:active, .lkt:active, .lay:active { transform: scale(.97); }
@media (prefers-reduced-motion: reduce) { .pill, .ib, .swc, .lkt, .lay { transition: none; } .pill:active:not(:disabled), .ib:active:not(:disabled), .swc:active, .lkt:active, .lay:active { transform: none; } }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
/* The ring is for the keyboard: after a click it stays away until Tab or an arrow key moves on (pointer.ts). */
:host([data-pointer]) :focus-visible { outline: none; }
input:focus-visible, textarea:focus-visible, select:focus-visible { outline: none; }
.app, .bar, .panel { user-select: none; -webkit-user-select: none; }
input, textarea { user-select: text; -webkit-user-select: text; }
.tia { --tia-ink: var(--ink); --tia-face: var(--bg); --tia-signal: var(--signal); }
.app { height: 100%; min-height: 0; display: flex; position: relative; }

/* Buttons, brands and messages */
.bempty { width: 20px; height: 20px; border-radius: 999px; border: 1px dashed var(--line-strong); color: var(--muted); display: inline-flex; align-items: center; justify-content: center; flex: none; font-size: 10.5px; font-weight: 600; }
.ib { width: 30px; height: 30px; border-radius: 999px; border: 0; background: transparent; color: var(--muted); display: inline-flex; align-items: center; justify-content: center; flex: none; position: relative; }
.ib:hover:not(:disabled) { background: var(--hover); color: var(--ink); }
.brandrow { flex: none; padding: 10px 12px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; }
.brandbtn { width: 100%; height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); text-align: left; }
.brandbtn:hover { border-color: var(--line-strong); }
.brandbtn .nm { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; text-align: start; }
.bstatus { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.profile { align-self: flex-start; max-width: 100%; min-height: 24px; padding: 3px 10px; border-radius: 12px; border: 0; background: var(--paper-deep); color: var(--body); font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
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
.bar { flex: none; display: flex; align-items: center; gap: 6px; padding: 12px 16px 0; background: var(--paper); }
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
.dlgbox.tbox { max-width: 960px; margin-top: 16px; padding: 0; background: transparent; }
.tbox .seg { align-self: center; }
.tgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
.tcard { border: 0; background: transparent; padding: 0; display: flex; flex-direction: column; gap: 6px; text-align: center; min-width: 0; }
.tcard .tsw { height: 104px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 10px; padding: 0 20px; transition: transform .15s var(--ease); }
.tcard:hover .tsw { transform: translateY(-2px); }
.tcard[aria-pressed="true"] .tsw { box-shadow: 0 0 0 1px var(--signal); }
.tcard .tsw > b { font-size: 15px; font-weight: 600; }
.tcard .tsw > i { font-style: normal; font-size: 13px; font-weight: 500; padding: 7px 14px; }
/* A style is shown by a small form that wears it (gallery/cardLook.ts). */
.tcard .tsw.tsf { display: block; height: auto; padding: 0; overflow: hidden; --fc-height: 184px; }
.tsf .fc-in { zoom: .52; gap: 14px; padding: 22px 24px; }
.tcard .nm { font-size: 13px; color: var(--body); overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .tcard .tsw { transition: none; } }
.mdot { width: 6px; height: 6px; border-radius: 999px; background: var(--signal); }
.lk { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 6px; background: var(--color-lilac-wash); color: var(--color-lilac); font-size: 10.5px; font-weight: 500; }
.ptools { display: flex; align-items: center; gap: 2px; min-width: 0; }
.stepdock { flex: none; display: flex; justify-content: center; padding: 10px 16px 14px; background: var(--paper); }
.stepdock { position: relative; }
.tdock { width: min(720px, 100%); position: relative; display: flex; flex-direction: column; gap: 6px; }
.tdock > .about, .tdock > .chips { align-self: flex-start; }
.askbox { width: 100%; display: flex; align-items: center; gap: 4px; padding: 5px 5px 5px 12px; }
.askcard { width: 100%; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 8px 24px -12px rgb(0 0 0 / .2); }
.askbox .ib { width: 32px; height: 32px; }
/* Tia's chat: a column beside the form, in the panel's place, so it never covers the form. */
.thread { border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; background: var(--bg); animation: thin .2s var(--ease) both; }
@keyframes thin { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: none; } }
.thhead { flex: none; min-height: 44px; display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--line); }
/* Tia's last reply, one line above the bar while the chat is closed. */
.lastline { align-self: center; max-width: 100%; display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 12px; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); font-size: 12.5px; color: var(--body); }
.lastline .llic { display: inline-flex; color: var(--signal); flex: none; }
.lastline .lltx { min-width: 0; overflow-wrap: anywhere; }
.lastline .llopen { flex: none; height: 26px; padding: 0 10px; border: 0; border-radius: 999px; background: var(--paper-deep); color: var(--ink); font: inherit; font-weight: 500; cursor: pointer; }
.lastline .llopen:hover { background: var(--hover, var(--paper-deep)); }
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
.ownsite2 .sitebox { flex: 1 1 200px; }
.askbox .tia { position: relative; display: inline-flex; flex: none; }
.askbox .tia .mdot { position: absolute; top: -2px; right: -3px; }
.askbox input { flex: 1; min-width: 0; height: 34px; border: 0; outline: none; background: transparent; font: inherit; font-size: 13.5px; color: var(--ink); }
.askbox .pill { height: 32px; padding: 0 12px; }
.tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mid { position: relative; }
.tipup[data-tip]::after { top: auto; bottom: calc(100% + 6px); transform: translateX(-50%) translateY(2px); }
.tipup.tipleft[data-tip]::after { transform: translateY(2px); }
.tipup[data-tip]:hover::after, .tipup[data-tip]:focus-visible::after { transform: translateX(-50%); }
.tipup.tipleft[data-tip]:hover::after, .tipup.tipleft[data-tip]:focus-visible::after { transform: none; }
.peekbar { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.peeknm { font-weight: 600; color: var(--ink); min-width: 0; overflow-wrap: anywhere; }
.peekbar .primary { margin-inline-start: auto; }
.peekbar:not([hidden]) ~ .spacer { display: none; }
.dropl { position: absolute; height: 3px; border-radius: 2px; background: var(--pick); pointer-events: none; z-index: 4; }
.mh { font-size: 11px; color: var(--faint); padding: 6px 10px 2px; }
.jrow { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.swatches button { width: 24px; height: 24px; border-radius: 999px; border: 0; box-shadow: 0 0 0 1px rgb(0 0 0 / .12); }
.swatches button svg { display: none; }
.swatches button[aria-pressed="true"] svg, .swatches .swc.add svg { display: block; }
.hchips { display: flex; flex-wrap: wrap; gap: 6px; }
.hchip { height: 24px; display: inline-flex; align-items: center; gap: 2px; padding: 0 2px 0 9px; border-radius: 999px; background: var(--paper-deep); font: 11.5px var(--mono); }
.ptitle { height: 38px; flex: none; display: flex; align-items: center; padding: 0 12px; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.canvas { flex: 1; min-width: 0; overflow: auto; background: var(--paper); padding: 20px; display: flex; justify-content: center; position: relative; }
.frame { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 1100px; align-self: center; min-height: 100%; height: max-content; border-radius: 12px; box-shadow: 0 0 0 1px var(--line), 0 8px 28px -12px rgb(0 0 0 / .18); transition: max-width .32s var(--ease); background: var(--bg); }
.frame.tablet { max-width: 768px; }
.frame.phone { max-width: 390px; }
#host { flex: 1 0 auto; display: flex; flex-direction: column; border-radius: 12px; overflow: clip; background: #fff; color: #0a0a0a; }
.ov { position: absolute; pointer-events: none; }
#hov { border: 1px dashed var(--pick); border-radius: 2px; }
#hovtag, #seltag { position: absolute; top: -20px; left: -1px; height: 18px; padding: 0 6px; border-radius: 4px 4px 4px 0; font: 500 11px/18px var(--sans); white-space: nowrap; }
#hovtag { background: color-mix(in srgb, var(--pick) 14%, var(--bg)); color: var(--pick); }
.empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--muted); padding: 80px 24px; text-align: center; flex: 1; }
.empty.gal { justify-content: flex-start; align-items: stretch; text-align: start; padding: 28px clamp(16px, 4vw, 36px) 36px; color: var(--body); }
.wait { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.tpls { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 1040px; margin: 0 auto; }
.tplhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
.tplhead h2 { margin: 0; font: 600 18px/1.3 var(--sans); color: var(--ink); min-width: 0; }
.tplact { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; flex: 0 1 auto; }
.tplq { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--faint); width: 240px; flex: 0 1 240px; min-width: 160px; box-sizing: border-box; }
.tplq input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: 13px var(--sans); }
.tplact .seg button { height: 26px; white-space: nowrap; }
.dd.tplfam { width: auto; min-height: 30px; padding: 3px 10px; gap: 8px; }
.menu.tplfams .mst { font-variant-numeric: tabular-nums; }
.tplgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr)); gap: 12px; }
.tpl { content-visibility: auto; contain-intrinsic-size: auto 380px; display: flex; flex-direction: column; min-width: 0; padding: 0; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); text-align: start; overflow: hidden; transition: border-color .12s var(--ease), box-shadow .12s var(--ease), transform .12s var(--ease); }
.tpl:hover:not(:disabled) { border-color: var(--line-strong); box-shadow: 0 8px 20px -12px rgb(0 0 0 / .25); transform: translateY(-1px); }
.tpl:disabled { opacity: .55; }
.tpl.making { opacity: 1; border-color: var(--brand); }
.tpl .fc { border-bottom: 1px solid var(--line); }
.tpl .t-tx { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; min-width: 0; }
.tpl .t-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; min-width: 0; }
.tpl .t-nm { font: 500 13px/1.35 var(--sans); color: var(--ink); overflow-wrap: anywhere; }
.tpl .t-bl { font-size: 12px; line-height: 1.45; color: var(--muted); overflow-wrap: anywhere; }
.tpl .t-mt { flex: none; font-size: 11.5px; color: var(--faint); font-variant-numeric: tabular-nums; }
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
.seg button[aria-pressed="true"] { background: var(--color-tile); color: var(--ink); font-weight: 600; box-shadow: var(--shadow-tile); }
.pill { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: var(--body); font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.pill:hover:not(:disabled) { border-color: var(--line-strong); color: var(--ink); }
.pill.primary { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
.pill.primary:hover:not(:disabled) { color: var(--on-brand); border-color: var(--brand); opacity: .9; }
.pill.on { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
.pill.on:hover:not(:disabled) { color: var(--on-brand); border-color: var(--brand); }
.pill .logo { width: 16px; height: 16px; border-radius: 4px; flex: none; object-fit: contain; }
.pill .logo.mark { border-radius: 0; }
.cstage { flex: 1; min-width: 0; max-width: 1100px; display: flex; flex-direction: column; gap: 12px; }
.cstage > .frame { flex: none; }
.logic { flex: 1; min-height: 0; display: flex; background: var(--paper); }
.lmain { flex: 1; min-width: 0; overflow: auto; padding: 32px 24px; background-image: radial-gradient(var(--line) 1px, transparent 1px); background-size: 18px 18px; }
.lside { overflow-y: auto; background: var(--bg); border-left: 1px solid var(--line); }
.lside h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.endbox { flex: none; display: flex; flex-direction: column; gap: 10px; padding: 0 10px 12px; margin-bottom: 10px; border-bottom: 1px solid var(--line); }
.endbox .card2 { padding: 12px; gap: 10px; }
.endbox .lbl { color: var(--muted); font-size: 12px; }
.endbox .seg { display: flex; flex-wrap: wrap; }
.endbox .seg button { flex: 1 1 auto; }
.redir { margin: auto; padding: 48px 24px; text-align: center; color: var(--body); font-size: 14px; overflow-wrap: anywhere; }
.card2 { border: 1px solid var(--line); border-radius: 10px; background: var(--bg); padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.card2 h3 { margin: 0; font-size: 14px; font-weight: 600; }
.who { display: flex; align-items: center; gap: 10px; }
.who p { flex: 1; min-width: 0; margin: 0; font-size: 12.5px; font-weight: 400; line-height: 1.5; color: var(--body); }
.arow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.tbox { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 10px; background: var(--paper-deep); }
.arow .w { color: var(--muted); font-size: 12px; min-width: 64px; }
.arow .in.wide { flex: 1; min-width: 180px; height: 30px; }
.arow .pill > span:first-child { display: inline-flex; }
.ib.sm { width: 18px; height: 18px; margin-right: -6px; }

/* Element panel */
.panel { border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; background: var(--bg); }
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
.in:focus { outline: 0; box-shadow: 0 0 0 1px var(--muted); }
.dd { height: 28px; width: 100%; min-width: 0; border: 0; border-radius: 6px; background: var(--paper-deep); color: var(--ink); display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 0 8px; font-size: 12px; text-align: left; }
.dd > span:last-child:not(:first-child) { display: inline-flex; flex: none; }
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
/* A question from the editor: a page over the page panel, laid out like Wizard.tsx (CLAUDE.md, Rule: no pop-ups) */
.dlg { position: fixed; z-index: 75; background: var(--bg); overflow: hidden auto; padding: 10px 20px 64px; outline: none; animation: dlgin var(--duration-calm) var(--ease); }
.dlg.inpanel { border-radius: 12px; box-shadow: var(--shadow-rest); }
@keyframes dlgin { from { opacity: 0; } }
.dlgin { width: 100%; }
.dlgback { position: sticky; top: 0; z-index: 1; width: 36px; height: 36px; border-radius: 999px; background: var(--bg); }
.dlgbox { width: 100%; max-width: 480px; margin: clamp(16px, 7vh, 72px) auto 0; display: flex; flex-direction: column; gap: 20px; }
.dlgbox h2, .llower h2 { margin: 0; font-size: clamp(28px, 3vw, 34px); line-height: 1.18; font-weight: 500; letter-spacing: -.03em; text-wrap: balance; overflow-wrap: anywhere; }
.dlgbox .acts, .dlgbox .siteask .acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
.dlgbox .acts .pill { height: 40px; padding: 0 18px; font-size: 14px; border-radius: 8px; }
.dlgbox .in { height: 36px; font-size: 13.5px; padding: 0 10px; }
.dlgbox .in.big { width: 100%; height: 48px; padding: 0 14px; font-size: 14px; border-radius: 10px; }
.siteask { display: flex; flex-direction: column; gap: 12px; }
.sitebox { position: relative; display: flex; align-items: center; min-width: 0; }
.sitebox svg { position: absolute; left: 13px; color: var(--faint); pointer-events: none; }
.sitebox .in, .dlgbox .sitebox .in.big { width: 100%; padding-left: 38px; }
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

/* Learning a website's look: a sketch of the site that Tia's corners move over, then paint in the brand's colors */
.dlgbox.learnbox { max-width: 560px; gap: 0; }
/* With room, the question is on the left and the site is on a stage beside it, as in Wizard.tsx. */
.lstage { min-width: 0; }
.lstage .lsite { width: 100%; }
.dlg.wide .dlgbox.learnbox { max-width: none; margin-top: 0; }
.dlg.wide .lstage { position: absolute; top: 56px; right: 12px; bottom: 12px; width: calc(50% - 16px); display: flex; align-items: center; justify-content: center; padding: 40px; overflow: hidden; border-radius: 12px; background: color-mix(in oklab, var(--color-sage-wash, var(--paper-deep)) var(--stage-tint, 52%), var(--bg)); }
.dlg.wide .lstage .lsite { max-width: 640px; }
.dlg.wide .llower { width: calc(50% - 16px); padding: clamp(16px, 7vh, 88px) 24px 0; align-items: center; }
.dlg.wide .llower > * { width: 100%; max-width: 480px; }
.learn.ask .lscan, .learn.ask .lcatch { display: none; }
.learn { display: flex; flex-direction: column; }
.lsite { position: relative; border-radius: 12px; overflow: hidden; background: var(--paper); box-shadow: 0 0 0 1px var(--line); font-family: var(--sans); }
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
.llower { display: flex; flex-direction: column; gap: 14px; padding: 24px 0 0; }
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
/* Above the form: the pages as steps, then the devices and Languages. */
.tools { flex: 1 1 auto; min-width: 0; }
/* One line however many pages there are: the row scrolls, and the page that is open stays in view. */
.tsteps { display: flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; margin: -8px -4px; padding: 8px 4px; overflow-x: auto; scrollbar-width: none; }
.tsteps::-webkit-scrollbar { display: none; }
.tsteps .ts { flex: none; height: 34px; display: inline-flex; align-items: center; gap: 8px; padding: 0 12px 0 6px; border: 0; border-radius: 8px; background: transparent; color: var(--body); font-size: 13px; }
.tsteps .ts:hover { color: var(--ink); background: var(--hover); }
.tsteps .ts .tw { white-space: nowrap; }
.tsteps .ts.on { background: var(--color-tile); color: var(--ink); font-weight: 500; box-shadow: var(--shadow-tile); }
.langbtn { width: 30px; padding: 0; justify-content: center; }
.mid.inlogic > .bar, .mid.inlogic > .stepdock { display: none; }

/* The + between questions opens Add a question at that spot. */
#gaps { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
.gapline { position: absolute; height: 0; display: flex; justify-content: center; }
.gapline::before { content: ""; position: absolute; left: 0; right: 0; top: 0; border-top: 1px solid var(--line); opacity: 0; transition: opacity .15s var(--ease); }
.gapline:hover::before, .gapline:focus-within::before { opacity: 1; }
.gap { pointer-events: auto; position: relative; top: -11px; width: 22px; height: 22px; border-radius: 999px; border: 0; padding: 0; background: var(--bg); color: var(--muted); box-shadow: 0 0 0 1px var(--line-strong); display: inline-flex; align-items: center; justify-content: center; opacity: .55; transition: opacity .15s var(--ease); }
.gap:hover, .gap:focus-visible { opacity: 1; color: var(--ink); }

/* What's picked on the form: a pale fill over the whole question, and its tools beside it, never over the form. */
#sel::before { content: ""; position: absolute; inset: -9px -11px; border-radius: 10px; background: color-mix(in srgb, var(--pick) 9%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--pick) 26%, transparent); }
#seltag { visibility: hidden; }
#fbar { position: absolute; z-index: 5; display: flex; flex-direction: column; gap: 2px; padding: 4px; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line), 0 10px 24px -10px rgb(0 0 0 / .3); }
#fbar .ib { width: 28px; height: 28px; border-radius: 6px; color: var(--body); }
#fbar .ib:hover { background: var(--hover); color: var(--ink); }
#fbar .fsep { height: 1px; margin: 2px 4px; background: var(--line); }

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

/* Add a question: a search, then the common types, each with the line that says when to use it. */
.adds { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.addwhere { padding: 12px 16px 0; }
.addsq { flex: none; display: flex; align-items: center; gap: 8px; height: 36px; margin: 12px 16px 4px; padding: 0 10px; border-radius: 8px; box-shadow: 0 0 0 1px var(--line-strong); color: var(--faint); }
.addsq:focus-within { box-shadow: 0 0 0 1px var(--muted); }
.addsq input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--ink); font: 13px var(--sans); }
.addsq input::placeholder { color: var(--faint); }
.addlist { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 20px; display: flex; flex-direction: column; }
.addlist .ag { padding: 14px 8px 4px; font-size: 13px; font-weight: 600; color: var(--ink); }
.addt { flex: none; display: flex; align-items: center; gap: 12px; width: 100%; padding: 7px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--ink); text-align: start; }
.addt[draggable="true"] { cursor: grab; }
.addt:hover, .addt.act, .addt[aria-pressed="true"] { background: var(--hover); }
.addt.top { align-items: flex-start; }
.addt .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.addt .nm { font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.addt small { font-size: 12px; line-height: 1.45; color: var(--muted); overflow-wrap: anywhere; }
.addt small.eg { margin-top: 2px; color: var(--body); }
.addt > svg { flex: none; color: var(--signal); }
.addlist .anone { margin: 0; padding: 16px 8px; color: var(--muted); font-size: 13px; }
.addmore { align-self: flex-start; margin: 14px 8px 0; }

/* The one panel (docs/forms-guided.md): Questions and Look, or what's picked with a way back. */
.panel, .thread, .lside { flex: 0 0 372px; min-width: 0; }
.ptabs { height: 56px; gap: 8px; padding: 0 12px 0 16px; }
.pseg { flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; padding: 2px; border-radius: 8px; background: var(--paper-deep); }
.ptabs .pseg .pt { height: 32px; justify-content: center; gap: 7px; border-radius: 6px; font-size: 13px; }
.ptabs .pseg .pt:hover { color: var(--ink); }
.ptabs .pseg .pt[aria-selected="true"] { background: var(--color-tile); color: var(--ink); font-weight: 500; box-shadow: var(--shadow-tile); }
.phead { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; margin-left: -8px; }
.phead h2 { margin: 0; min-width: 0; font-size: 16px; line-height: 1.3; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.ptabs .spark { display: inline-flex; }
.sec { padding: 16px; gap: 12px; }
.sec h4, .slbl { font-size: 13px; }

/* An icon on its color's tile, and the plain line under a feature's name. */
.tk { width: 28px; height: 28px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 7px; background: var(--paper-deep); color: var(--body); font-style: normal; }
.tk.s { width: 24px; height: 24px; border-radius: 6px; }
.tk[data-h="lilac"] { background: var(--color-lilac-wash); color: var(--color-lilac); }
.tk[data-h="pink"] { background: var(--color-pink-wash); color: var(--color-pink); }
.tk[data-h="sky"] { background: var(--color-sky-wash); color: var(--color-sky); }
.tk[data-h="teal"] { background: var(--color-teal-wash); color: var(--color-teal); }
.tk[data-h="amber"] { background: var(--color-amber-wash); color: var(--color-amber); }
.tk[data-h="indigo"] { background: var(--color-indigo-wash); color: var(--color-indigo); }
.tk[data-h="sage"] { background: var(--color-sage-wash); color: var(--color-sage); }
.tk[data-h="rose"] { background: var(--color-rose-wash); color: var(--color-rose); }
.tk[data-h="orange"] { background: var(--color-orange-wash); color: var(--color-orange); }
.tk[data-h="cyan"] { background: var(--color-cyan-wash); color: var(--color-cyan); }
.ekinds { display: flex; flex-direction: column; gap: 4px; margin-inline: -8px; }
.in.area { height: auto; padding: 8px 10px; line-height: 1.5; resize: vertical; }
.why { display: block; margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); text-wrap: pretty; overflow-wrap: anywhere; }
:host([data-notips]) .why, :host([data-notips]) .asks { display: none; }
.lrow { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: start; gap: 12px; }
.lrow.plain { grid-template-columns: minmax(0, 1fr) auto; }
.lrow b { display: block; font-size: 13px; font-weight: 500; color: var(--ink); overflow-wrap: anywhere; }
.lrow .sw { margin-top: 2px; }
.lrow .pill { margin-top: 8px; }

/* The guide: five steps that tick themselves off. */
.guide { margin: 16px 16px 4px; border-radius: 12px; background: var(--paper); box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.ghead { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 12px 8px 10px 14px; }
.ghead h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--ink); }
.ghead small { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.gst { width: 100%; display: flex; align-items: center; gap: 12px; padding: 8px 12px 8px 14px; border: 0; border-top: 1px solid var(--line); background: transparent; text-align: start; color: var(--ink); }
.gst:hover { background: var(--hover); }
.gst .ck { width: 20px; height: 20px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; box-shadow: inset 0 0 0 1.5px var(--line-strong); color: transparent; }
.gst.done .ck { background: var(--signal); box-shadow: none; color: var(--on-brand); }
.gst .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.gst b { font-size: 13px; font-weight: 500; }
.gst.done b { color: var(--muted); font-weight: 400; }
.gst small { font-size: 12px; color: var(--muted); }
.gst > svg { flex: none; color: var(--faint); }

/* The questions, page by page. */
.steps { display: flex; flex-direction: column; padding: 4px 8px 12px; min-width: 0; }
.steps .pg { display: flex; align-items: center; min-width: 0; margin-top: 12px; padding-inline: 8px 4px; border-radius: 8px; }
.steps .pg:hover { background: var(--hover); }
.steps .pg.drop { box-shadow: 0 -2px 0 var(--pick); }
.steps .pg[draggable="true"] { cursor: grab; }
.steps .sp { flex: 1; min-width: 0; min-height: 32px; padding: 0; border: 0; background: transparent; color: var(--muted); font-size: 13px; text-align: start; display: flex; align-items: center; gap: 8px; }
.steps .pg.on .sp { color: var(--ink); font-weight: 500; }
.steps .sp > svg { flex: none; }
.steps .pw { min-width: 0; overflow-wrap: anywhere; }
.steps .pg .ib { width: 28px; height: 28px; }
.steps .pg .ren, .steps .pg .ren:focus { height: 32px; box-shadow: none; padding: 0; background: transparent; }
.steps .fq { min-height: 36px; padding: 5px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--ink); font-size: 13px; line-height: 1.35; text-align: start; display: flex; align-items: center; gap: 12px; min-width: 0; }
.steps .fq:hover { background: var(--hover); }
.steps .fq .qw { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.steps .fq .meta { flex: none; display: inline-flex; gap: 6px; color: var(--muted); }
.steps .fq.add { color: var(--muted); }
.steps .fq.add:hover { color: var(--ink); }

/* Preview, said in words over the form. */
.pvbar { flex: 1 1 auto; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pvtext { flex: 1 1 220px; min-width: 0; font-size: 13px; line-height: 1.45; color: var(--body); overflow-wrap: anywhere; }
.pvtext b { font-weight: 600; color: var(--ink); }
.pvbar:not([hidden]) ~ .spacer { display: none; }

/* Ideas for Tia, over the box they'd be typed in. */
.asks { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 10px 2px; }
.asks:empty { display: none; }
.asks .pill { height: 28px; font-size: 13px; }

/* A menu row that says what it does. */
.mi.two { height: auto; min-height: 40px; padding: 7px 10px; align-items: flex-start; }
.mi.two .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; font-size: 13px; }
.mi.two small { font-size: 12px; line-height: 1.4; color: var(--muted); }
.mi.two > svg { margin-top: 1px; }

/* Rows that open in place. */
.slbl { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; color: var(--body); }
.slbl svg { flex: none; color: var(--muted); }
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
.frow { width: 100%; display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: start; gap: 12px; padding: 14px 16px; border: 0; background: transparent; color: var(--ink); text-align: start; font-size: 13px; }
.frow:hover { background: var(--hover); }
.frow .tx { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.frow .fl { font-weight: 500; }
.frow .fv { color: var(--body); overflow-wrap: anywhere; }
.frow .fchev { display: inline-flex; margin-top: 6px; color: var(--faint); transition: transform .16s var(--ease); }
.frow[aria-expanded="true"] .fchev { transform: rotate(180deg); }
.fbody { display: flex; flex-direction: column; }
.fbody > .sec:last-child, .fbody > .sec.qs:last-child { border-bottom: 0; }
.fbody > .row2, .fbody > .rulew, .fbody > div:not(.sec) { margin: 0 14px 10px; }
.rulew { margin: 0; font-size: 12.5px; color: var(--body); overflow-wrap: anywhere; }

/* The Design tab: Look and Layout as pictures, swatches, Corners. */
.lks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.lkt { min-width: 0; display: flex; flex-direction: column; border: 0; padding: 0; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); overflow: hidden; text-align: start; }
.lkt:hover { box-shadow: 0 0 0 1px var(--line-strong); }
.lkt, .lay, .tcard { position: relative; }
/* The one in use wears a small green check: no ring, so it never looks like the keyboard's focus. */
.lkt[aria-pressed="true"]::after, .lay[aria-pressed="true"]::after, .tcard[aria-pressed="true"]::after { content: "✓"; position: absolute; top: 6px; inset-inline-end: 6px; width: 18px; height: 18px; border-radius: 999px; background: var(--signal); color: var(--on-brand); font: 600 11px/18px var(--sans); text-align: center; }
.lkt[aria-pressed="true"], .lay[aria-pressed="true"] { box-shadow: 0 0 0 1px var(--signal); }
.lkp { height: 84px; display: flex; align-items: center; justify-content: center; padding: 6px; }
.lkc { width: 100%; height: 48px; border-radius: 4px; display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 8px; }
.lkc i { display: block; height: 3px; width: 60%; border-radius: 2px; }
.lkc u { display: block; height: 7px; width: 46%; margin-top: 2px; }
.lkf { --fc-height: 84px; }
.lkf .fc-in { zoom: .3; gap: 16px; padding: 20px; }
.lkn { padding: 5px 8px 6px; font-size: 12px; color: var(--body); overflow-wrap: anywhere; }
.lays { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.lay { min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px 8px; border: 0; border-radius: 10px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--muted); font-size: 12px; }
.lay:hover { box-shadow: 0 0 0 1px var(--line-strong); color: var(--ink); }
.lay[aria-pressed="true"] { color: var(--ink); }
.lay .lt { overflow-wrap: anywhere; text-align: center; }
.lp { width: 34px; height: 28px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px var(--line-strong); display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 6px; }
.lp i { display: block; height: 2px; border-radius: 1px; background: var(--line-strong); }
.lp.one u { display: block; height: 4px; width: 40%; border-radius: 1px; background: currentColor; }
.swatches .swc { width: 24px; height: 24px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
.swatches .swc.add { background: var(--bg); color: var(--muted); display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 0 0 1px var(--line-strong); }
.in.code { height: auto; padding: 8px 10px; font: 12px/1.5 var(--mono); resize: vertical; }

/* Logic as a map. */
/* Logic: the pages down the left with an arrow between them, and each rule as a line out on the right. */
.lmain { padding: 24px 28px 48px; background-image: none; }
.lmap { position: relative; width: 332px; margin-inline: 24px 260px; }
.lcard { position: relative; z-index: 1; width: 100%; min-height: 64px; display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 0; border-radius: 12px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--ink); text-align: start; }
.lcard:hover { box-shadow: 0 0 0 1px var(--line-strong); }
.lnm { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.lnm b { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.ltys { display: flex; flex-wrap: wrap; gap: 6px; color: var(--muted); font-size: 13px; }
.ltys span { display: inline-flex; }
.lnm small { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.4; color: var(--body); overflow-wrap: anywhere; }
.lnm small svg { flex: none; margin-top: 2px; }
.lnm small.ldead { color: var(--color-amber); }
.lgap { display: flex; align-items: center; gap: 12px; height: 56px; padding-inline-start: 21px; color: var(--muted); font-size: 13px; }
.lgap i { position: relative; width: 14px; height: 100%; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px; color: var(--line-strong); }
.lgap i::before { content: ""; position: absolute; top: 4px; bottom: 8px; left: 50%; width: 1.5px; margin-left: -.75px; background: currentColor; }
.lcard, .lgap, .lpill { transition: opacity .16s var(--ease); }
.lcard.dim, .lgap.dim { opacity: .45; }
.lcard.lit { background: var(--color-sage-wash); box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-sage) 24%, transparent); }
.lcard.lit .ltys { color: var(--color-sage); }
.lgap.lit { color: var(--ink); }
.lgap.lit i { color: var(--signal); }
.lwires { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; }
.lwires path { fill: none; stroke: var(--line-strong); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.lwires path.lit { stroke: var(--signal); stroke-width: 2.5; }
.lpill { position: absolute; z-index: 1; width: max-content; max-width: 210px; padding: 5px 9px; border-radius: 8px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); font-size: 13px; line-height: 1.4; color: var(--ink); overflow-wrap: anywhere; }
.lpill.lit { background: var(--color-sage-wash); color: var(--color-sage); box-shadow: none; }
.rule { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); }
.rsay { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: var(--body); }
.rsay .dd { width: auto; max-width: 100%; min-height: 32px; height: auto; color: var(--ink); font-weight: 500; }
.rfoot { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.rthen { margin: 4px 0 0; font-size: 13px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
.chipsr, .trail { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0; }
.ch { min-height: 30px; padding: 4px 10px; border: 0; border-radius: 7px; background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--ink); font-size: 13px; text-align: start; overflow-wrap: anywhere; }
.ch:hover { background: var(--hover); }
.ch.on, .trail span { background: var(--color-sage-wash); color: var(--color-sage); box-shadow: none; font-weight: 500; }
.trail span { padding: 3px 8px; border-radius: 6px; font-size: 13px; overflow-wrap: anywhere; }
.trail i { display: inline-flex; color: var(--faint); transform: rotate(-90deg); }
.lstarts { display: flex; flex-direction: column; gap: 4px; margin-inline: -8px; }
.addt:disabled { opacity: 1; }
.addt:disabled .nm { color: var(--muted); }
.addt:disabled:hover { background: transparent; }
@media (prefers-reduced-motion: reduce) { .frow .fchev, .gap, .gapline::before { transition: none; } }

@container studio (max-width: 1080px) { .panel, .thread, .lside { flex-basis: 328px; } }
@container studio (max-width: 900px) {
  /* One column that scrolls: the form in a box of its own height with Tia's bar under it, then the panel. */
  .app { flex-direction: column; height: 100%; overflow-y: auto; }
  .stage, .work, .mid { flex: none; }
  .bar { flex-wrap: wrap; height: auto; padding: 8px 12px; row-gap: 8px; }
  .work { flex-direction: column; }
  .canvas { flex: none; height: 70vh; min-height: 0; padding: 12px; flex-direction: column; justify-content: flex-start; }
  .panel, .thread { width: auto; flex: none; min-height: 50vh; border-left: 0; border-top: 1px solid var(--line); }
  .pscroll, .addlist { overflow: visible; }
  .logic { flex-direction: column; }
  .lmap { width: 240px; margin-inline: 0 200px; }
  .lside { width: auto; flex: none; border-left: 0; border-top: 1px solid var(--line); }
}
@media (prefers-reduced-motion: reduce) { .frame { transition: none; } .live .sk span, .thread { animation: none; } }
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
  back: '<path d="m15 18-6-6 6-6"/>', arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>', link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', cursor: '<path d="m4 4 7 17 2.5-7.5L21 11z"/>',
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
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>', arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  page: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', party: '<path d="M4 20 8.5 8l7.5 7.5z"/><path d="M14 5.5c1.3-.6 1.7-1.6 1.4-2.8M16.5 10.5c1.6-1 3-.8 4.2.3M12.8 8.2 15 6M18.5 5.5h.01M20.5 15h.01"/>',
  star: '<path d="M12 6v12M6.8 9l10.4 6M17.2 9 6.8 15"/>', bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>', skip: '<path d="m5 5 9 7-9 7z"/><path d="M19 5v14"/>', flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.5"/>', msg: '<path d="M21 12a8 8 0 0 1-8 8H4l2.2-2.8A8 8 0 1 1 21 12z"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  warn: '<path d="M12 4 2.5 20h19L12 4zM12 10v4M12 17v.5"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-6 3-11 6"/>',
  grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  check: '<path d="m5 12 5 5 9-10"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>', stop: "", clip: '<path d="m21 11-8.6 8.6a5 5 0 0 1-7-7l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

/** The picked question's tools: their width before they're drawn, and their gap to the question. */
const FBAR_GUESS = 36;
const FBAR_GAP = 18;
const FBAR_EDGE = 6;
/** Where the + under the last question of a page sits, below it. */
const GAP_BELOW = 12;
/** A text box's or a pick's kind (builder.ts TEXT_KINDS, PICK_KINDS) as the Add list's type, for its icon. */
const KIND_ICON = { text: "short", textarea: "long", email: "email", tel: "phone", url: "website", number: "number", radio: "choice", checkbox: "checks", select: "dropdown" };
/** The common types Add a question opens on (docs/forms-guided.md); a search or the button under them reaches all. */
const FEATURED = [
  ["Words", ["short", "long"]],
  ["Contact", ["name", "email", "phone"]],
  ["Choices", ["dropdown", "choice", "checks", "yesno"]],
  ["Numbers and dates", ["number", "date", "rating"]],
  ["Files", ["file"]],
];
/** The five steps from a new form to one that's shared, in order: its key, its name and what it's for. */
const GUIDE = [
  ["q", "Check your questions", "Click one to change its words"],
  ["look", "Pick a look", "Color, font and corners"],
  ["end", "Write the thank-you page", "What people see after they send"],
  ["pv", "Fill it in yourself", "Nothing is sent"],
  ["pub", "Publish and share", "Get the link, or put it on your site"],
];
/** Ideas for Tia: the words on the button, what Tia is asked, and what's already on a form that has it. */
const ASKS = [
  ["Ask how they found us", "Add a dropdown that asks how they found us, with four or five common choices.", /find us|found us|hear about|heard about|source/i],
  ["Ask for a phone number", "Add a phone number question that isn't required.", /phone|mobile|tel\b/i],
  ["Ask when they need it", "Add a date question that asks when they need it.", /\bdate\b|when|deadline/i],
  ["Ask about their budget", "Add a question about their budget, with four ranges to pick from.", /budget|price|spend/i],
  ["Make the words friendlier", "Make the words on the form friendlier, and keep every question.", null],
  ["Make it shorter", "Make the form shorter. Drop the questions we can live without.", null],
];
const ASKS_SHOWN = 2;
/** Under this width the panel sits below the form (the studio's container query). */
const NARROW = 900;
const ALL_TYPES = QGROUPS.reduce((n, [, xs]) => n + xs.length, 0);
/** A block's type, and a box's input type, as the Add list names its icon. */
const BLOCK_ICON = { list: "longlist", slots: "availability", grid: "matrix", result: "score", group: "group", birth: "birthday" };
const INPUT_ICON = { radio: "choice", email: "email", tel: "phone", number: "number", date: "date", time: "time", url: "website", range: "slider", month: "month", "datetime-local": "datetime", color: "color", file: "file" };
/** A new page's heading until its first question names it, and the longest page name. */
const NEW_PAGE = "New page";
/** The most choices one pasted list adds. */
const PASTE_MAX = 100;
const PAGE_NAME_MAX = 40;

export const STUDIO_HTML = `
<div class="app" id="app">
  <section class="stage" aria-label="Form">
    <div class="work" id="work">
      <div class="mid" id="mid">
        <div class="bar" id="bar">
          <div class="pvbar" id="pvBar" hidden><i class="tk" data-h="sky">${SVG(P.eye, 15)}</i><span class="pvtext" id="pvText" role="status"></span><button type="button" class="pill" id="restartBtn">${SVG(P.restart, 14)}Start over</button></div>
          <div class="peekbar" id="peekBar" hidden><button class="pill" id="peekBack">${SVG(P.back, 14)}All templates</button><span class="peeknm" id="peekName"></span><button class="pill primary" id="peekUse">Use this template</button></div>
          <div class="tools" id="tools"><div class="tsteps" id="topSteps" role="list" aria-label="Pages"></div><div class="ptools" id="pageTools"></div></div>
          <span class="spacer"></span>
          <div class="grp" id="devGrp" role="group" aria-label="Device">
            <button class="ib" id="d-desk" data-tip="Desktop" aria-label="Desktop" aria-pressed="true">${SVG(P.desk)}</button>
            <button class="ib" id="d-phone" data-tip="Phone" aria-label="Phone" aria-pressed="false">${SVG(P.phone)}</button>
          </div>
          <button class="langbtn" id="langBtn" data-tip="Languages" aria-label="Languages" aria-haspopup="menu"></button>
        </div>
      <div class="canvas" id="canvas">
        <div class="cstage" id="stage">
        <div class="frame" id="frame">
          <div id="host"></div>
          <div class="empty" id="empty" hidden><div class="wait" id="tplWait"><div class="sk" aria-hidden="true"><span style="width:55%;height:16px"></span><span style="width:80%"></span><span class="b2"></span><span style="width:30%"></span><span class="b2"></span><span class="bt2"></span></div><span id="emptyText">Your form shows here as Tia builds it</span></div><div class="tpls" id="tpls" hidden><div class="tplhead"><h2 id="tplTitle">Start from a template</h2><div class="tplact"><label class="tplq">${SVG(P.search, 14)}<input id="tplQ" type="search" placeholder="Search templates" aria-label="Search templates" autocomplete="off"></label><button class="dd tplfam" id="tplFam" aria-label="Category" aria-haspopup="menu" aria-expanded="false" hidden><span></span>${SVG(P.chev, 12)}</button><button class="dd tplfam" id="tplKind" aria-label="Kind" aria-haspopup="menu" aria-expanded="false" hidden><span></span>${SVG(P.chev, 12)}</button><div class="seg" id="tplPages" role="group" aria-label="Pages"><button type="button" data-v="one">One page</button><button type="button" data-v="multi">Multi-page</button></div><button class="pill" id="blankBtn">${SVG(P.plus, 13)}Start blank</button></div></div><style id="tplCss"></style><div class="tplgrid" id="tplGrid"></div><div class="tplfoot"><button class="pill" id="tplMore" hidden>Show more</button></div></div></div>
          <div class="ov" id="hov" hidden><span id="hovtag"></span></div>
          <div class="ov" id="sel" hidden><span id="seltag"></span></div>
          <div class="dropl" id="dropl" hidden></div>
          <div id="gaps"></div>
          <div id="marks"></div>
          <div id="fbar" hidden></div>
        </div>
        </div>
      </div>
      <div class="logic" id="logicView" hidden><div class="lmain"><div class="lgraph" id="lgraph" role="list" aria-label="The form's flow"></div></div><aside class="lside" aria-label="Rules"><div id="lbody"></div></aside></div>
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
        <div class="askcard"><div class="asks" id="asks" role="group" aria-label="Ideas for Tia"></div>
        <form class="askbox" id="askBox"><span class="tia" aria-hidden="true">${tiaSvg(18)}<span class="mdot" id="aiDot" hidden></span></span><input id="askIn" autocomplete="off" placeholder="Tell Tia what to change, in your own words" aria-label="Ask Tia"><button class="ib tipup" type="button" id="attachBtn" data-tip="Attach a picture, PDF or text file" aria-label="Attach a file">${SVG(P.clip, 16)}</button><input type="file" id="fileIn" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.csv,.md,.json,text/plain,text/csv,text/markdown" hidden><button class="pill" type="submit" id="send">${SVG(P.send, 14)}Ask</button></form></div>
      </div></div>
      </div>
      <section class="thread" id="thread" aria-label="Chat with Tia" hidden><div class="thhead"><span class="thtitle"><b id="thTitle"></b><small id="thWho"></small></span><button class="ib tipleft" type="button" id="thNew" data-tip="New chat" aria-label="New chat">${SVG(P.plus, 15)}</button><button class="ib tipleft" type="button" id="thHist" data-tip="Chats on this form" aria-label="Chats on this form" aria-pressed="false">${SVG(P.time, 15)}</button><button class="ib tipleft" type="button" id="thFold" data-tip="Close the chat" aria-label="Close the chat">${SVG(P.x, 14)}</button></div><div class="thlist" id="thList" role="list" aria-label="Chats on this form" hidden></div><div class="msgs" id="msgs" aria-live="polite"></div></section>
      <aside class="panel" id="panel" aria-label="Questions and look" hidden>
        <div class="ptabs">
          <div class="pseg" id="pseg" role="tablist" aria-label="Panel"><button class="pt" type="button" role="tab" id="questionTab" aria-selected="true">${SVG(P.review, 15)}Questions</button><button class="pt" type="button" role="tab" id="designBtn" aria-selected="false">${SVG(P.style, 15)}Look</button></div>
          <div class="phead" id="phead" hidden><button class="ib tipright" type="button" id="panelBack" data-tip="Back" aria-label="Back to the questions">${SVG(P.back, 16)}</button><h2 id="selName"></h2></div>
          <button class="ib tipleft" type="button" id="chatTab" data-tip="Chat with Tia" aria-label="Chat with Tia"><span class="spark" aria-hidden="true">${SPARK(16)}</span></button>
        </div>
        <div class="pscroll" id="plist"><section class="guide" id="guide" aria-label="Get your form ready" hidden></section><div class="steps" id="stepBar" role="list" aria-label="Questions" hidden></div><div id="plinks"></div></div>
        <section class="adds" id="adds" aria-label="Add a question" hidden><p class="why addwhere" id="addWhere"></p><label class="addsq">${SVG(P.search, 15)}<input id="addQ" placeholder="Search, like budget or photo" aria-label="Search questions" autocomplete="off"></label><div class="addlist" id="addList" role="listbox" aria-label="Question types"></div></section>
        <div class="pscroll" id="pscroll" hidden></div>
      </aside>
    </div>
  </section>
</div>
<div id="layer"></div>`;

export type StudioBrand = { id: string; name: string; site: string; logo: string | null; logos?: string[]; css: string; profile?: { industry: string; language: string; country: string; languages: string[] } | null };
export type StudioChat = { id: string; name: string; state: "new" | "draft" | "live" | "changed"; brandId: string; formId: string; updatedAt?: string; brandCss?: string; body?: { html: string; css: string; after: unknown; turns: unknown[]; log: unknown[] } };
export type StudioSend = { id: string; kind: string; name: string; domain: string | null };
/** One chat about a form: who started it (by name, or You), when it last changed, its messages. */
export type StudioThread = { id: string; title: string; mine: boolean; byName: string; updatedAt?: string; messages: unknown[] };

export type StudioApi = {
  /** The company the workspace is for. */
  company?: string;
  brands(): Promise<StudioBrand[]>;
  /** What the plan doesn't have (docs/pricing.md): Add field's types ("signature", "payment") → its plan's name and line. */
  planLocks?(): Promise<Record<string, { plan: string; line: string }>>;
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
  /** The form's words in another language, in the same order. */
  translate(texts: string[], lang: string): Promise<string[]>;
  publish(p: { formId: string | null; name: string; html: string; css: string; brand: string; after: unknown; kitId: string; lang?: string; langs?: Record<string, string> }): Promise<{ formId: string; problem?: string }>;
  formUrl(id: string): string;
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
  newFollowUp(formId: string, when: "sent"): void;
  /** Add to a list (list_forms, 157): the lists this form's fills join, every list, and changing one. */
  formLists(formId: string): Promise<{ id: string; name: string }[]>;
  allLists(): Promise<{ id: string; name: string }[]>;
  setFormList(listId: string, formId: string, on: boolean): Promise<void>;
  newList(): Promise<{ id: string; name: string } | null>;
  openWorkflow(id: string): void;
  /** Settings, at one of its parts ("after": the thank-you email). */
  openSettings?(part: string): void;
  /** The header's own next step: Publish, or Share once the form is live. */
  publishOrShare?(): void;
  /** The form's Salesforce Campaign (222): its link, the org's Campaigns, and linking one (null unlinks). */
  crmLink?(formId: string): Promise<{ source_id: string | null; link: { campaign_id: string; campaign_name: string } | null }>;
  crmCampaigns?(sourceId: string): Promise<{ id: string; name: string }[]>;
  setCrmCampaign?(sourceId: string, formId: string, c: { id: string; name: string } | null): Promise<boolean>;
  /** The gallery's templates, most used first, its families and kinds with labels, and the cards' stylesheet and fonts. */
  templates(): Promise<StudioTemplates>;
  /** A template's page, on one page or in pages, as it will look in `css` (the chat's brand or style; else its own style), before it's made. */
  templatePage(id: string, css?: string, pages?: PagesMode): Promise<{ html: string; css: string; brand: string }>;
  /** Make a form from a template, on one page or in pages, in a brand, a style, or the template's own style; its id. */
  useTemplate(id: string, look: { kitId?: string; theme?: string; pages?: PagesMode }): Promise<{ id: string; workflowError?: string }>;
  /** Open a form in the Studio. */
  openForm(id: string): void;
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
  /** The page as Publish would send it now, or null while there's none. */
  draft(): Parameters<typeof pageForm>[0] | null;
};

/** What every page wears in the Studio before its brand: Claritia's own parts, as the form script draws them. */
export const PAGE_BASE = `${LIVE_CSS}${ACCESS_CSS}${PICK_CSS}${ONE_CSS}.cl-edit [data-cl-step],.cl-edit [data-cl-thanks]{animation:none!important}.cl-edit select{cursor:pointer}.cl-rdr{display:flex;flex-direction:column;min-height:560px;background:#fff;color:#171717;font:14px system-ui,sans-serif}.cl-rdr-bar{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(0,0,0,.08);background:#fafafa}.cl-rdr-url{flex:1;min-width:0;overflow-wrap:anywhere;color:#525252;font-size:13px}.cl-rdr-bar a{color:#086444;font-weight:500;text-decoration:none}.cl-rdr-win{position:relative;overflow:hidden;flex:1;min-height:360px}.cl-rdr-win iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;background:#fff}.cl-rdr-shot{display:block;width:100%;height:auto}.cl-rdr-msg{margin:auto;padding:48px 24px;text-align:center;color:#525252}.cl-divider{font:600 11px/1 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#7a7a7a;border-top:1px dashed rgba(127,127,127,.55);padding:10px 0 0;margin:20px 0 10px}.cl-edit [data-cl-if]{outline:1px dashed rgba(109,40,217,.55);outline-offset:3px}.cl-edit [data-cl-if]::before{content:attr(data-cl-if);display:block;width:max-content;max-width:100%;font:500 11px/1.7 system-ui,sans-serif;color:#6d28d9;background:rgba(109,40,217,.08);border-radius:4px;padding:0 6px;margin-bottom:6px;white-space:normal}.cl-res b{font-size:1.4em;font-variant-numeric:tabular-nums}.cl-res{display:flex;flex-direction:column;gap:4px}.cl-hid{font:500 11px/1.8 system-ui,sans-serif;opacity:.6;border:1px dashed currentColor;border-radius:6px;padding:0 8px;width:max-content}
.cl-consent{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.4;opacity:.85}.cl-consent input{margin:2px 0 0}
.cl-pick{display:flex;justify-content:space-between;align-items:center;gap:8px;opacity:.75}.cl-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.cl-row>input{flex:1 1 120px;min-width:0}.cl-btn2{display:inline-flex;width:max-content;font:500 12px/1 system-ui,sans-serif;border:1px solid currentColor;border-radius:999px;padding:7px 12px;opacity:.7}.cl-map{height:160px;position:relative;background:repeating-linear-gradient(45deg,rgba(127,127,127,.08) 0 12px,rgba(127,127,127,.14) 12px 24px)}.cl-pin{position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-16px 0 0 -8px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#d93025}.cl-crop{width:160px;aspect-ratio:1;height:auto}.cl-media{border:1px dashed rgba(127,127,127,.6);border-radius:10px;padding:22px;text-align:center;font:500 12px system-ui,sans-serif;opacity:.7;overflow-wrap:anywhere}.cl-edit [data-cl-review]:empty::before{content:"Answer review: the answers show here before sending";display:block;font:500 12px system-ui,sans-serif;opacity:.6;border:1px dashed rgba(127,127,127,.6);border-radius:8px;padding:14px}.cl-edit .cl-section{outline:1px dashed rgba(127,127,127,.45);outline-offset:6px;border-radius:4px}
:host{all:initial;display:flex;flex-direction:column;flex:1 0 auto}*,*::before,*::after{box-sizing:border-box}[hidden]{display:none!important}.cl-root{flex:1 0 auto;min-height:560px;display:flex;flex-direction:column}.cl-root>*{flex:1 0 auto}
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
  /** A website box with a globe inside. */
  const siteBox = (input) => { const b = h("span", { class: "sitebox" }, input); b.insertAdjacentHTML("beforeend", SVG(P.globe, 16)); return b; };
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
  // Add field's types the plan doesn't have (signature, payment), with the plan's name and the line.
  let LOCKED = {};
  let chats = [];
  let cur = null;
  let loaded = false;
  const looking = new Set();
  const S = { state: "", open: new Set(), view: 0, hold: "", lang: "", translating: "", mode: "preview", device: "desk", sel: null, about: null, busy: false, scope: "class", adding: false, skipped: "", file: "html", publishing: false, pubMsg: "", folds: new Set(), marks: null, addAt: null, addAll: false };
  // The focus ring is for the keyboard (pointer.ts), and the explanations follow the more menu's Hide explanations.
  const el0 = shell.host;
  listen(document, "pointerdown", () => el0.toggleAttribute("data-pointer", true), true);
  listen(document, "keydown", (e) => { if (movesFocus(e.key)) el0.removeAttribute("data-pointer"); }, true);
  const tipsUi = () => el0.toggleAttribute("data-notips", !tipsOn());
  listen(window, TIPS_EVENT, tipsUi);
  tipsUi();
  const hist = {};
  const TG = { list: null, fams: [], fam: "all", kinds: [], kind: "all", q: "", n: 48, making: "", pages: pickedPages() };
  // A template open for a look before it's used: its page in the canvas, in Preview, with nothing saved.
  let PK = null;
  const H = () => (hist[cur?.id || "-"] ||= { past: [], future: [] });
  // A form in one of the website's styles (src/lib/studio/styleCss.ts) has the style as its look, kept on its chat
  // (body.style, and its stylesheet as it was picked in body.styleCss), until a brand is picked.
  const styled = new WeakMap();
  const styleBrand = (c) => {
    const id = c?.body?.style;
    if (!id) return null;
    let b = styled.get(c);
    if (!b || b.style !== id) { b = { id: "", style: id, name: styleName(id), site: "", logo: null, css: c.body.styleCss ? readableCssText(freshStyle(c.body.styleCss)) : styleCssThen(id), profile: null, lookErr: "" }; styled.set(c, b); }
    return b;
  };
  const brandOf = (c) => brands.find((b) => b.id === c?.brandId) || styleBrand(c) || null;
  const blank = (brandId) => ({ id: uuid(), name: "New form", state: "new", brandId: brandId || "", formId: "", body: { html: "", css: "", after: { kind: "thanks", url: "" }, turns: [], log: [], ids: {}, langs: {}, langFrom: {}, lang: "" } });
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
      // A slider's step was once data-cl-step, the name a page of the form has.
      if (el.hasAttribute("data-cl-field") && el.hasAttribute("data-cl-step")) { el.setAttribute("data-cl-every", el.getAttribute("data-cl-every") || el.getAttribute("data-cl-step")); el.removeAttribute("data-cl-step"); }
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
  const pageCss = (brand, form) => `${BASE}\n/* brand */\n${cssFor(guardCss(brand || ""))}\n/* form */\n${cssFor(guardCss(form || ""))}\n/* questions */\n${EXTRAS_CSS}\n/* guard */\n${guardSheet(brand || "", form || "")}`;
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
    wrap.querySelectorAll("[data-cl-field]").forEach((hd) => fillBlock(hd, wrap));
    // The consent line every form shows where the law asks for it, as the live form draws it.
    const sendBtn = [...wrap.querySelectorAll("[type=submit]")].find((b) => !b.closest("[data-cl-thanks]"));
    if (sendBtn) consentSpot(sendBtn, wrap).before(h("label", { class: "check cl-consent" }, h("input", { type: "checkbox", tabindex: "-1" }), h("span", { text: DEFAULT_CONSENT })));
    if (S.mode === "edit") {
      // Each part shown only if an answer says so wears its condition in words.
      wrap.querySelectorAll("[data-cl-show-if]").forEach((el) => { if (!el.hasAttribute("data-cl-step")) el.setAttribute("data-cl-if", ifWords(el.getAttribute("data-cl-show-if"))); });
      // A booking spot left from before scheduling was removed shows nothing.
      wrap.querySelectorAll("[data-cl-book]").forEach((x) => x.replaceChildren());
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
    requestAnimationFrame(overlay);
    runCheck();
  }
  const live = (k) => root.querySelector(`[data-k="${k}"]`);
  const BLOCK_NAMES = { file: "File upload", phone: "Phone", address: "Address", date: "Date", time: "Time", daterange: "Date range", rating: "Rating", signature: "Signature", country: "Country", calc: "Calculation", payment: "Payment", result: "Result", grid: "Grid", ranking: "Ranking", hidden: "Hidden value", list: "Searchable list", group: "Repeating group", sum: "Points to spread", range: "Range slider", table: "Table input", slots: "Availability grid", products: "Product picker", amount: "Amount picker", duration: "Duration", rich: "Rich text", draw: "Drawing", location: "Current location", map: "Map pin", record: "Audio or video answer", crop: "Image with crop", video: "Video", birth: "Date of birth" };
  // The live form draws its own questions here (ClaritiaForm.still), so Edit and Preview show what visitors get: Edit
  // only picks them, Preview answers them. A few are drawn below: what's worked out or shown, and what needs the
  // visitor's device.
  const DRAWN_HERE = new Set(["hidden", "calc", "payment", "result", "video", "location", "map", "record", "crop"]);
  const asField = new Map();
  function fieldOf(hd) {
    const html = hd.outerHTML.replace(/ data-k="\d+"/g, "");
    if (!asField.has(html)) {
      if (asField.size > 400) asField.clear();
      let f = null;
      try {
        const raw = pageForm({ html, css: "", brand: "", after: { kind: "thanks" } }).form;
        const r = checkForm(raw);
        f = ("form" in r ? r.form : raw).steps[0].fields[0] || null;
      } catch { f = null; }
      asField.set(html, f);
    }
    return asField.get(html);
  }
  function fillBlock(hd, wrap) {
    const f = DRAWN_HERE.has(hd.getAttribute("data-cl-field")) || hd.hasAttribute("data-cl-by") ? null : fieldOf(hd);
    const form = f ? document.createElement("claritia-form") : null;
    if (!form?.still) return hd.replaceChildren(blockPreview(hd));
    const name = hd.getAttribute("data-cl-name") || "";
    form.still(f, hd, (v) => { (wrap.given ||= {})[name] = v; hd.dispatchEvent(new Event("change", { bubbles: true })); });
    if (S.mode === "edit") for (const x of hd.children) x.inert = true;
  }
  function blockPreview(hd) {
    const type = hd.getAttribute("data-cl-field");
    const label = hd.getAttribute("data-cl-label") || hd.getAttribute("data-cl-name") || BLOCK_NAMES[type] || "";
    const num = hd.getAttribute("data-cl-name") || "";
    if (type === "hidden") return S.mode === "edit" ? h("span", { class: "cl-hid", text: `Hidden value: ${hd.getAttribute("data-cl-param") || num}` }) : h("span");
    if (type === "calc" && hd.hasAttribute("data-cl-hide")) return S.mode === "edit" ? h("span", { class: "cl-hid", text: `${label} (worked out, not shown)` }) : h("span");
    if (type === "video") { const src = hd.getAttribute("data-cl-src") || ""; return h("div", { class: "cl-media", text: src ? `Video: ${src}` : "Video: add a YouTube, Vimeo or Loom link in Settings" }); }
    if (type === "result") return h("div", { class: "card cl-res" }, h("span", { class: "label", text: hd.getAttribute("data-cl-label") || "Your result" }), h("b", { "data-cl-num": num, text: "—" }));
    // The parts the live form draws, with the number the Studio works out (nums, below).
    if (type === "payment") return h("div", { class: "fl w6" }, h("div", { class: "py text" }, h("span", { text: hd.getAttribute("data-cl-label") || "Total" }), h("b", { "data-cl-num": num, text: "—" })));
    const star = hd.hasAttribute("data-cl-required") ? h("span", { class: "rq", "aria-hidden": "true", text: "*" }) : "";
    const box = h("div", { class: "fl w6" }, h("label", { class: "lb label" }, label, star));
    const inp = (a) => h("input", { class: "in field", tabindex: "-1", ...a });
    if (type === "calc") box.append(h("output", { class: "in field", "data-cl-num": num, text: "—" }));
    else if (type === "list") box.append(h("div", { class: "field cl-pick" }, h("span", { text: `Options follow ${hd.getAttribute("data-cl-by") || ""}` }), h("span", { text: "\u25be" })));
    else if (type === "location") box.append(h("div", { class: "cl-row" }, inp({ placeholder: "City, address or coordinates" }), h("span", { class: "cl-btn2", text: "Use my location" })));
    else if (type === "map") box.append(h("div", { class: "field cl-map" }, h("span", { class: "cl-pin" })), h("span", { class: "cl-btn2", text: "Use my location" }));
    else if (type === "record") box.append(h("span", { class: "cl-btn2", text: "Start recording" }));
    else if (type === "crop") box.append(inp({ type: "file" }), h("div", { class: "field cl-crop" }));
    else box.append(inp({}));
    return box;
  }

  // The form's own rules, the same contract the form script runs (src/lib/studio/runtime.ts).
  function values(w) { const v = {}; w.querySelectorAll("input[name],textarea[name],select[name]").forEach((el) => { const n = el.name; if (el.type === "radio") { if (el.checked) v[n] = el.value; else if (!(n in v)) v[n] = ""; } else if (el.type === "checkbox") { v[n] = v[n] || []; if (el.checked) v[n].push(el.value === "on" ? "yes" : el.value); } else v[n] = el.value.trim(); }); return v; }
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
    // The welcome screen: Edit shows the screen picked, Preview runs them.
    const cover = w.querySelector("[data-cl-cover]"), page = pageBox(w);
    // Totals, payments and scores, worked out the way the live form and the server do; calcs join the answers by name.
    const nums = () => {
      if (!w.querySelector("[data-cl-num]")) return {};
      let n = {};
      try { n = pageNumbers(PK ? PK.html : body().html, { ...values(w), ...w.given }); } catch { n = {}; }
      w.querySelectorAll("[data-cl-num]").forEach((x) => { const k = x.getAttribute("data-cl-num"); if (n[k]) x.textContent = n[k].text; });
      return Object.fromEntries(Object.entries(n).map(([k, x]) => [k, x.value === null ? "" : String(x.value)]));
    };
    // The page in view is the last one for these answers: its Next sends (runtime.ts).
    let ends = false;
    const apply = () => {
      // The blocks' own answers too (a date of birth), and none a show-if hides, as the live form reads them.
      const n = nums(), v = shownValues(w, { ...values(w), ...w.given, ...n });
      Object.assign(v, w.given, n);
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
      // Edit shows the bar at the page being edited; all pages at once show it half way.
      const viewed = typeof view === "number" ? shown.indexOf(steps[view]) : -1;
      const editP = viewed < 0 ? 0.5 : (viewed + 1) / shown.length;
      const p = steps.length ? (done ? 1 : (Math.max(0, pos) + 1) / Math.max(1, shown.length)) : done ? 1 : 0;
      w.querySelectorAll("[data-cl-progress]").forEach((el) => el.style.setProperty("--cl-progress", String(editing ? editP : p)));
      pageCounts(w, shown, Math.max(0, editing ? viewed : pos));
      // Answers in text show as typed in Preview; Edit keeps {first_name} so it can be changed.
      if (!editing) { ends = endsHere(w, steps, shown, stepAt); pipes(w, v); }
      const onC = !!cover && (editing ? view === "cover" : coverOn && !done);
      if (cover && editing && view === "all") { cover.hidden = false; for (const x of page.children) x.removeAttribute("data-cl-behind-cover"); }
      else if (cover) showCover(page, cover, onC);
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
    const pageOfStep = (i) => (oneMap.length ? (oneMap[i] ?? i) : i);
    const move = (dir) => { const shown = apply(); let i = stepAt + dir; while (i >= 0 && i < steps.length && !shown.includes(steps[i])) i += dir; if (i >= 0 && i < steps.length) { S.skipped = dir > 0 && pageOfStep(i) - pageOfStep(stepAt) > 1 ? `A rule skipped ahead to ${stepName(stepsIn(src)[pageOfStep(i)] || steps[i], pageOfStep(i))}.` : ""; stepAt = i; pvUi(); } w.setAttribute("data-cl-dir", dir < 0 ? "b" : "f"); apply(); };
    w.addEventListener("change", (e) => oneNone(e, w), true); w.addEventListener("input", apply); w.addEventListener("change", apply);
    w.addEventListener("click", (e) => {
      if (editing) return;
      const t = e.target.closest?.("[data-cl-next],[data-cl-back],[data-cl-start],[type=submit]");
      if (!t) return;
      e.preventDefault();
      if (t.hasAttribute("data-cl-start")) { coverOn = false; apply(); stepUi(); return; }
      if (t.hasAttribute("data-cl-back")) return move(-1);
      if (t.hasAttribute("data-cl-next")) { if (!check(steps[stepAt] || w)) return; if (!ends) return move(1); }
      if (check(w)) { if (steps.length > 1 && stepAt < steps.length - 1) S.skipped = "A rule finished the form here."; done = true; pvUi(); apply(); afterSend(w); if (thanks?.hasAttribute("data-cl-confetti")) confetti(pageBox(w)); }
    });
    w.addEventListener("submit", (e) => e.preventDefault());
    apply();
    if (done && !editing) afterSend(w);
  }
  // After the send to a page: the preview says where it goes.
  function afterSend(w) {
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
  root.addEventListener("mousemove", (e) => {
    if (S.mode !== "edit") return;
    const el = kOf(e);
    place($("hov"), el && el.getAttribute("data-k") !== S.sel ? el : null, $("hovtag"));
  });
  root.addEventListener("mouseleave", () => ($("hov").hidden = true));
  // In Edit a dropdown on the form is picked like anything else, so the browser's own list never opens.
  root.addEventListener("mousedown", (e) => { if (S.mode === "edit" && e.composedPath()[0]?.closest?.("select")) e.preventDefault(); }, true);
  root.addEventListener("click", (e) => {
    if (S.mode !== "edit") return;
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
    const el = S.mode === "edit" && S.sel ? live(S.sel) : null;
    const box = place($("sel"), el, $("seltag"));
    const fb = $("fbar");
    marksUi();
    if (!box) { fb.hidden = true; gapsUi(); return; }
    fb.hidden = false;
    fb.innerHTML = "";
    const b = (tip, ic, fn) => h("button", { class: "ib tipleft", "data-tip": tip, "aria-label": tip, html: SVG(ic, 15), onclick: (e) => { e.stopPropagation(); fn(); } });
    // The question's tools stand beside it, so nothing covers the form; its kind and settings are in the panel.
    const el2 = byK(S.sel);
    const up = b("Move up", P.arrowUp, () => move(-1)), down = b("Move down", P.arrowDown, () => move(1));
    up.disabled = !el2?.previousElementSibling; down.disabled = !el2?.nextElementSibling;
    fb.append(up, down, b("Copy", P.dup, dup), b("Delete", P.del, del), h("i", { class: "fsep" }), h("button", { class: "ib tipleft", "data-tip": "Ask Tia about this", "aria-label": "Ask Tia about this", html: SPARK(15), onclick: (e) => { e.stopPropagation(); askAbout(); } }));
    const f = $("frame").getBoundingClientRect(), room = $("canvas").getBoundingClientRect().left + $("canvas").clientWidth - f.left;
    const w = fb.offsetWidth || FBAR_GUESS;
    fb.style.left = `${Math.min(box.left + box.width + FBAR_GAP, room - w - FBAR_EDGE)}px`;
    fb.style.top = `${Math.max(0, box.top - FBAR_EDGE)}px`;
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
      const btn = h("button", { type: "button", class: "gap", "data-gap": String(i), "aria-label": "Add a question here", "data-tip": "Add a question", html: SVG(P.plus, 12), onclick: (e) => { e.stopPropagation(); addsOpen(true, { after: endOf(q) }); } });
      const line = h("div", { class: "gapline" }, btn);
      Object.assign(line.style, { left: `${r.left - f.left}px`, width: `${r.width}px`, top: `${y - f.top}px` });
      box.append(line);
    });
  }
  function select(k) {
    S.sel = k;
    if (k) { S.design = false; S.adding = false; S.addAt = null; did("q"); }
    // Picked in the list on another page: show that page.
    const el = byK(k);
    if (S.mode === "edit" && el && S.view !== "all") {
      const steps = stepsIn(src), st = steps.findIndex((x) => x.contains(el));
      const v = el.closest("[data-cl-cover]") ? "cover" : el.closest("[data-cl-thanks]") ? "thanks" : st >= 0 ? st : S.view;
      if (v !== S.view && (st >= 0 || v === "thanks" || v === "cover")) { S.view = v; draw(); }
    }
    if (S.mode === "edit") { panel(); overlay(); }
    $("hov").hidden = true;
  }
  function move(dir) { const el = byK(S.sel); if (!el) return; const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling; if (!sib) return toast(dir < 0 ? "Already first" : "Already last"); snap(); dir < 0 ? sib.before(el) : sib.after(el); commit(); }
  function dup() { const el = byK(S.sel); if (!el || el === src.firstElementChild) return; snap(); const c = el.cloneNode(true); [c, ...c.querySelectorAll("[data-k]")].forEach((x) => x.setAttribute("data-k", String(++kSeq))); if (c.id) c.id = `${c.id}-2`; c.querySelectorAll("[id]").forEach((x) => (x.id = `${x.id}-2`)); el.after(c); S.sel = c.getAttribute("data-k"); commit(); }
  function del() {
    const el = byK(S.sel); if (!el || el === src.firstElementChild) return; snap(); const p = el.parentElement; el.remove(); S.sel = p && p !== src ? p.getAttribute("data-k") : null; commit(); toast("Deleted. Undo puts it back."); }
  function parent() { const el = byK(S.sel); const p = el?.parentElement; if (p && p !== src) select(p.getAttribute("data-k")); else toList(); }
  function askAbout() {
    const el = byK(S.sel); if (!el) return;
    if (!el.id) { el.id = `el${S.sel}`; body().html = sourceHtml(); }
    S.about = { id: el.id, label: `${nameOf(el)}${leaf(el) ? `: ${el.textContent.trim().slice(0, 40)}` : ` #${el.id}`}` };
    setSide("ai"); aboutUi(); $("askIn").focus();
  }
  listen(document, "keydown", (e) => {
    if (!alive || S.mode !== "edit" || !S.sel || editingK) return;
    const t = e.composedPath()[0];
    if (t?.closest?.("input,textarea,[contenteditable]")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); del(); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); dup(); }
    else if (e.key === "Escape") { if (menuEl || S.adding || $("brandDlg")) return; parent(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const el = byK(S.sel); const n = e.key === "ArrowDown" ? el?.nextElementSibling : el?.previousElementSibling; if (n) select(n.getAttribute("data-k")); }
    else if (e.key === "Enter" && leaf(byK(S.sel))) { e.preventDefault(); typeIn(live(S.sel)); }
  });
  listen(document, "keydown", (e) => { const mod = e.metaKey || e.ctrlKey; if (!alive || !mod || e.key.toLowerCase() !== "z") return; const t = e.composedPath()[0]; if (t?.closest?.("input,textarea,[contenteditable]")) return; if (!shell.host.isConnected) return; e.preventDefault(); e.shiftKey ? redo() : undo(); });
  $("canvas").addEventListener("scroll", () => { overlay(); $("hov").hidden = true; });
  // A click beside the form picks nothing: the panel shows the whole form's settings.
  $("canvas").addEventListener("click", (e) => { if (S.mode !== "edit" || !S.sel || e.target.closest?.("#host,#fbar,#sel")) return; S.sel = null; panel(); overlay(); });
  listen(window, "resize", () => overlay());

  // ── Steps (multi-page forms): pills to see one step at a time, the thank-you and all of them; tools to add,
  // copy, move and remove steps. Next and send buttons follow the order. ──────────────────────────────────────
  const stepsIn = (r) => [...r.querySelectorAll("[data-cl-step]")].filter((x) => !x.parentElement?.closest("[data-cl-thanks]"));
  const stepName = (st, i) => st.getAttribute("data-cl-page") || `Page ${i + 1}`;
  function ifWords(expr) {
    const qs = questions();
    const label = (n) => { const el = src.querySelector(`[name="${CSS.escape(n)}"]`); const lab = el?.id ? src.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null; return (lab?.textContent || src.querySelector(`[data-cl-name="${CSS.escape(n)}"]`)?.getAttribute("data-cl-label") || n.replace(/[_-]+/g, " ")).trim(); };
    const opt = (n, v) => qs.find((q) => q.name === n)?.options.find((o) => o.value === v)?.label || v;
    const words = (c) => {
      let m = /^([\w-]+)\s+(filled|empty)$/i.exec(c.trim());
      if (m) return `${label(m[1])} is ${m[2].toLowerCase() === "filled" ? "answered" : "empty"}`;
      m = /^([\w-]+)\s+within\s+(\d+)\s+days$/i.exec(c.trim());
      if (m) return `${label(m[1])} is within the next ${m[2]} days`;
      m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c.trim());
      if (m) return `${label(m[1])} is ${[...m[2].matchAll(/'([^']*)'|"([^"]*)"/g)].map((y) => opt(m[1], y[1] ?? y[2])).join(" or ")}`;
      m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(\S+))$/.exec(c.trim());
      if (!m) {
        m = AGE_IF.exec(c.trim());
        return m ? `${label(m[1])} makes them ${{ "<": "under", "<=": "at most", ">": "over", ">=": "at least" }[m[2]]} ${m[3]}` : c;
      }
      const v = m[3] ?? m[4] ?? m[5];
      const day = /^\d{4}-\d{2}-\d{2}$/.test(v);
      return `${label(m[1])} ${(day ? { ">": "is after", "<": "is before", ">=": "is on or after", "<=": "is on or before" } : {})[m[2]] || { "==": "is", "!=": "is not", ">": "is over", "<": "is under", ">=": "is at least", "<=": "is at most" }[m[2]]} ${opt(m[1], v)}`;
    };
    return `Shown if ${splitIf(String(expr), "or").map((p) => splitIf(p, "and").map(words).join(" and ")).join(" or ")}`;
  }
  function stepUi() {
    const bar = $("stepBar");
    const steps = stepsIn(src), thanks = src.querySelector("[data-cl-thanks]");
    bar.hidden = !cur || !built() || S.mode === "code";
    // The Tia box sits under the form in every view but Code; the editing tools over it only while editing.
    $("stepDock").hidden = !cur || S.mode === "code";
    $("stepDock").hidden = $("stepDock").hidden || S.mode === "preview";
    chromeUi();
    pvUi();
    if (bar.hidden) { $("pageTools").innerHTML = ""; return; }
    const editing = S.mode === "edit";
    const cover = src.querySelector("[data-cl-cover]");
    if (editing && ((typeof S.view === "number" && S.view >= Math.max(1, steps.length)) || (S.view === "cover" && !cover))) S.view = 0;
    bar.innerHTML = "";
    // The questions, page by page: the Welcome screen, each page, then the Thank-you page. A page drags to a new place,
    // and its more menu renames, moves, copies, times or deletes it.
    const go = (v) => {
      if (editing && S.logic) { S.view = v; logicUi(); endUi(); stepUi(); }
      else if (editing) { S.view = v; S.sel = null; S.adding = false; S.addAt = null; if (v === "thanks") { S.design = false; did("end"); } draw(); panel(); endUi(); }
      else { if (v === "thanks") done = true; else if (v === "cover") { done = false; coverOn = true; } else { done = false; coverOn = false; stepAt = oneMap.length ? Math.max(0, oneMap.indexOf(v)) : v; } draw(); }
    };
    const at = editing ? S.view : done ? "thanks" : coverOn && cover ? "cover" : oneMap.length ? (oneMap[stepAt] ?? 0) : stepAt;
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
      wrap.append(h("button", { type: "button", class: "sp", onclick: () => go(v), ondblclick: () => { if (editing && typeof v === "number") { renaming = v; stepUi(); } }, html: `${SVG(mark, 15)}<span class="pw"></span>` }));
      wrap.querySelector(".pw").textContent = text;
      if (editing && menu) wrap.append(h("button", { class: "ib pm tipleft", "aria-label": `${text} options`, "data-tip": "Page options", "aria-haspopup": "menu", html: SVG(P.more, 14), onclick: (e) => openMenu(e.currentTarget, menu(), 220) }));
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
      ...(i > 0 ? [item(P.arrowUp, "Move up", () => moveStep(i, -1))] : []),
      ...(i < steps.length - 1 ? [item(P.arrowDown, "Move down", () => moveStep(i, 1))] : []),
      item(P.dup, "Duplicate", () => dupStep(i)),
      item(P.clip2, "Copy to another form", () => copyPage(i)),
      item(P.time, "Timer", () => requestAnimationFrame(() => { const b = bar.querySelectorAll(".pg .pm")[i + (cover ? 1 : 0)]; if (b) timerMenu(b, i); })),
      item(P.branch, "Show only to some people", () => select(steps[i].getAttribute("data-k"))),
      h("div", { class: "msep" }),
      item(P.del, "Delete page", () => delStep(i), steps.length < 2, true),
    ];
    if (cover) { bar.append(tab(P.play, "Welcome screen", "cover", editing ? () => [item(P.del, "Delete", () => delCover(), false, true)] : null)); fieldRows(bar, cover, "cover"); }
    if (steps.length) steps.forEach((st, i) => { bar.append(tab(P.page, stepName(st, i), i, pageMenu(i), steps.length > 1 ? i : undefined)); fieldRows(bar, st, i); });
    else { bar.append(tab(P.page, "Page 1", 0, null)); fieldRows(bar, null, 0); }
    if (thanks) bar.append(tab(P.party, endKindName(), "thanks", null, undefined, "end"));
    topSteps(cover, steps, thanks, at, go);
    pageTools();
    guideUi();
    asksUi();
    logicUi();
  }
  /** The pages as chips above the form, the Thank-you page last: a click opens that page. */
  function topSteps(cover, steps, thanks, at, go) {
    const box = $("topSteps");
    const all = [...(cover ? [["cover", "Welcome screen", P.play]] : []), ...(steps.length ? steps.map((st, i) => [i, stepName(st, i), P.page]) : [[0, "Page 1", P.page]]), ...(thanks ? [["thanks", endKindName(), P.party]] : [])];
    box.replaceChildren(...all.map(([v, name, ic]) => {
      const on = v === at;
      const b = h("button", { type: "button", class: `ts${on ? " on" : ""}`, role: "listitem", "aria-current": on ? "step" : null, onclick: () => go(v), html: `<i class="tk s"${on ? ' data-h="sage"' : ""}>${SVG(ic, 14)}</i><span class="tw"></span>` });
      b.querySelector(".tw").textContent = name;
      return b;
    }));
    const on = box.querySelector(".on");
    if (on) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }
  // ── The guide, and the ideas for Tia (docs/forms-guided.md) ─────────────────────────────────────────────
  const guideKey = () => `clr-studio-guide:${cur?.id || ""}`;
  const guideNow = () => { const g = store.get(guideKey(), {}); return { done: Array.isArray(g.done) ? g.done : [], off: !!g.off }; };
  const isDone = (g, k) => (k === "pub" ? cur?.state === "live" || cur?.state === "changed" : g.done.includes(k));
  /** A step of the guide that the person has just done, kept on this device for this form. */
  function did(k) {
    if (!cur || PK) return;
    const g = guideNow();
    if (g.done.includes(k)) return;
    store.set(guideKey(), { ...g, done: [...g.done, k] });
    guideUi();
  }
  const guideGo = {
    q: () => { const q = src.querySelector(CONTROLS); const k = q && (qOf(q) || q).getAttribute("data-k"); if (k) select(k); },
    look: () => { S.design = true; S.sel = null; did("look"); panel(); },
    end: () => goTo("after"),
    pv: () => setMode("preview"),
    pub: () => api.publishOrShare?.(),
  };
  function guideUi() {
    const box = $("guide"), g = guideNow();
    const n = GUIDE.filter(([k]) => isDone(g, k)).length;
    box.hidden = g.off || n === GUIDE.length || S.mode !== "edit" || !built();
    if (box.hidden) return;
    box.replaceChildren(
      h("div", { class: "ghead" }, h("div", {}, h("h3", { text: "Get your form ready" }), h("small", { text: `${n} of ${GUIDE.length} done` })), h("button", { type: "button", class: "ib tipleft", "data-tip": "Hide the guide", "aria-label": "Hide the guide", html: SVG(P.x, 14), onclick: () => { store.set(guideKey(), { ...guideNow(), off: true }); guideUi(); } })),
      ...GUIDE.map(([k, name, line]) => h("button", { type: "button", class: `gst${isDone(g, k) ? " done" : ""}`, "data-guide": k, onclick: guideGo[k], html: `<span class="ck">${SVG(P.check, 12)}</span><span class="tx"><b>${name}</b><small>${line}</small></span>${SVG(P.arrow, 14)}` })),
    );
  }
  /** Two ideas the form doesn't have yet; a click asks Tia for it, and her change can be undone. */
  function asksUi() {
    const box = $("asks");
    const show = S.mode === "edit" && built() && !S.busy && S.side === "build" && !S.logic && !!brandOf(cur);
    const words = show ? `${src.textContent} ${[...allNames()].join(" ")}` : "";
    box.replaceChildren(...(show ? ASKS.filter(([, , has]) => !has || !has.test(words)).slice(0, ASKS_SHOWN) : []).map(([text, ask]) => h("button", { type: "button", class: "pill", html: `<span class="spark" aria-hidden="true">${SPARK(14)}</span><span>${text}</span>`, onclick: () => { setSide("ai"); void send(ask); } })));
  }
  /** Over the preview: that nothing is sent, and when a rule left a page out. */
  function pvUi() {
    const on = S.mode === "preview" && !PK;
    $("pvBar").hidden = !on;
    if (!on) return;
    const t = $("pvText");
    t.textContent = "You're filling this in as a visitor. Nothing is sent.";
    if (S.skipped) t.append(" ", h("b", { text: S.skipped }));
  }
  /**
   * What shows around the canvas. The pages, Logic, the panel and the devices wait for a form: the
   * templates get the whole width, with Start blank as their one way to begin without a template, and no bar over
   * them. Undo and redo are in the page's header (the state's canUndo and canRedo), so undoing back to the templates
   * can be redone.
   */
  function chromeUi() {
    const has = built();
    $("tools").hidden = !has || (S.mode !== "edit" && !PK);
    $("panel").hidden = S.mode !== "edit" || !!S.logic || !has || S.side === "ai";
    $("devGrp").hidden = !has;
    $("bar").hidden = !has && !PK;
    if (has) return;
    // Logic or Design left on when the form went empty never comes back over the templates or a new form.
    S.logic = false; S.design = false;
    $("logicView").hidden = true;
    if (S.mode !== "code") $("canvas").hidden = false;
  }
  /** A page's questions as rows, each with its kind's icon: a click picks it on the form. Then Add a question. */
  function fieldRows(bar, st, view) {
    const scope = st || src.querySelector("form") || src.firstElementChild || src;
    for (const q of questionsIn(scope)) {
      const k = q.getAttribute("data-k");
      if (!k) continue;
      const words = fieldWords(q) || questionKind(q) || nameIn(controlOf(q) || q) || "Question";
      const type = iconOf(q);
      const b = h("button", { class: "fq", type: "button", role: "listitem", "data-q": k, html: `<i class="tk s" data-h="${typeHue(type)}">${SVG(TI(type), 14)}</i><span class="qw"></span><span class="meta"></span>`, onclick: () => { select(k); requestAnimationFrame(() => { live(k)?.scrollIntoView?.({ block: "nearest" }); overlay(); }); } });
      b.querySelector(".qw").textContent = words;
      const meta = b.querySelector(".meta");
      if (q.hasAttribute("data-cl-show-if")) meta.append(h("span", { class: "tipleft", role: "img", "aria-label": "Asked of some people", title: "Asked of some people", html: SVG(P.branch, 14) }));
      if (isRequired(q)) meta.append(h("span", { class: "req", role: "img", "aria-label": "Must be answered", title: "Must be answered", html: SVG(P.star, 14) }));
      bar.append(b);
    }
    bar.append(h("button", { class: "fq add", type: "button", role: "listitem", "data-adds": String(view), html: `<i class="tk s">${SVG(P.plus, 14)}</i><span class="qw">Add a question</span>`, onclick: () => { S.sel = null; if (S.view !== view) { S.view = view; draw(); } addsOpen(true); } }));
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
  const endKindName = () => { const k = body().after?.kind; return k === "page" ? "Your page" : "Thank-you page"; };
  let dragPage = null, renaming = null;
  /**
   * Add page: the Welcome screen (until there is one), a plain page, a payment page, or a page copied before.
   */
  function pageTools() {
    const box = $("pageTools");
    box.innerHTML = "";
    if (S.mode !== "edit") return;
    const b = h("button", { class: "ib tipleft", "data-add-page": "", "aria-label": "Add a page", "data-tip": "Add a page", "aria-haspopup": "menu", html: SVG(P.plus, 16) });
    // A new page is empty: Add a question opens on it.
    const thenAdd = (fn) => () => { fn(); addsOpen(true); };
    b.onclick = () => { const copied = store.get("clr-studio-page", ""); openMenu(b, [
      noteItem(P.page, "Page", "A few more questions, on a page of their own", thenAdd(addPage)),
      ...(src.querySelector("[data-cl-cover]") ? [] : [noteItem(P.play, "Welcome screen", "A title and a start button before the first question", addCover)]),
      noteItem(P.payment, "Payment page", "They pay by card before they send", addPaymentPage),
      ...(copied ? [h("div", { class: "msep" }), noteItem(P.dup, "Paste the copied page", "The one you copied from a form", () => pastePage(copied))] : []),
    ], 280); };
    box.append(b);
  }
  /** A page's name: the one given (data-cl-page), else Page N. */
  function renameStep(i, name) {
    const st = stepsIn(src)[i]; if (!st) return;
    const v = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
    snap();
    // The page's own heading says its name: it follows.
    const head = st.querySelector("h2.heading");
    if (v && head && head.textContent.trim() === st.getAttribute("data-cl-page")) head.textContent = v;
    if (v && v !== `Page ${i + 1}`) st.setAttribute("data-cl-page", v); else st.removeAttribute("data-cl-page");
    commit();
  }
  /** Copy: the page kept on this computer, to paste into this form or another one with Add page. */
  function copyPage(i) {
    const st = stepsIn(src)[i]; if (!st) return;
    const c = st.cloneNode(true);
    [c, ...c.querySelectorAll("[data-k]")].forEach((x) => x.removeAttribute("data-k"));
    store.set("clr-studio-page", c.outerHTML);
    toast("Page copied. Paste it with Add a page.");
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
  function delStep(i) { const steps = stepsIn(src); if (steps.length < 2) return; snap(); steps[i].remove(); normalizeSteps(); S.view = Math.max(0, i - 1); commit(); toast("Page deleted. Undo puts it back."); }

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

  // ── The panel (docs/forms-guided.md): the questions or the look, or what's picked with a way back ────────
  /** What the panel shows: Add a question, the look, what's picked, the Thank-you page, or the questions. */
  const panelView = () => (S.adding ? "add" : S.design ? "look" : S.sel ? "edit" : S.view === "thanks" ? "end" : "list");
  // The panel is drawn again after every change: it keeps its place while the same thing is picked, so a setting low in
  // a long panel doesn't send it back to the top.
  let panelKey = "";
  function panel() {
    if (!cur) return;
    // What was picked can be gone after an Undo or a delete: the panel goes back to the questions.
    if (S.sel && !byK(S.sel)) S.sel = null;
    const v = panelView(), el = S.sel ? byK(S.sel) : null;
    $("plist").hidden = v !== "list"; $("adds").hidden = v !== "add"; $("pscroll").hidden = v !== "look" && v !== "edit" && v !== "end";
    const tabs = v === "list" || v === "look";
    $("pseg").hidden = !tabs; $("phead").hidden = tabs;
    $("questionTab").setAttribute("aria-selected", String(v === "list"));
    $("designBtn").setAttribute("aria-selected", String(v === "look"));
    $("selName").textContent = v === "add" ? "Add a question" : v === "end" ? "Thank-you page" : el ? `Edit ${pickedField(el) ? "question" : nameOf(el).toLowerCase()}` : "";
    if (v === "list") { guideUi(); const box = $("plinks"); box.innerHTML = ""; formSettings(box); return; }
    if (v === "add") return whereUi();
    const p = $("pscroll");
    const key = `${v}|${S.sel}|${S.mode}|${S.view}`;
    const keep = key === panelKey ? p.scrollTop : 0;
    panelKey = key;
    p.innerHTML = "";
    if (v === "look") designPanel(p);
    else if (v === "end") renderAfter(p);
    // A question keeps its style in a folded row of its own; words, buttons and boxes show Style open.
    else if (settings(p, el) !== "question") quickStyle(p, el);
    p.scrollTop = keep;
  }
  /** Back to the questions: nothing picked, and from the Thank-you page to the first page. */
  function toList() {
    const v = panelView();
    S.adding = false; S.addAt = null; S.sel = null; S.design = false;
    if (v === "end") { S.view = 0; draw(); }
    panel(); overlay();
  }
  $("panelBack").onclick = () => (S.adding ? addsOpen(false) : toList());
  $("panelBack").addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  /** A plain line under a feature's name; the more menu's Hide explanations puts them away. */
  const why = (text) => h("p", { class: "why", text });
  /** A setting with its icon, its name, its line and a switch or a button at the end. */
  const lineRow = (ic, hue, name, line, ctl) => h("div", { class: `lrow${ic ? "" : " plain"}` }, ...(ic ? [h("i", { class: "tk", "data-h": hue, html: SVG(ic, 15) })] : []), h("div", {}, h("b", { text: name }), line ? why(line) : ""), ctl || "");
  const swLine = (ic, hue, name, line, on, flip) => lineRow(ic, hue, name, line, h("button", { type: "button", class: "sw", role: "switch", "aria-checked": String(on), "aria-label": name, onclick: () => { snap(); flip(!on); commit(); } }));
  /** A menu row with a line under its name. */
  const noteItem = (ic, name, line, fn, on) => { const b = h("button", { class: "mi two", role: on === undefined ? "menuitem" : "menuitemradio", ...(on === undefined ? {} : { "aria-checked": String(on) }), html: `${SVG(ic, 15)}<span class="tx"><span class="nm"></span><small></small></span>${on ? SVG(P.check, 14) : ""}`, onclick: () => { closeMenu(); fn(); } }); b.querySelector(".nm").textContent = name; b.querySelector("small").textContent = line || ""; return b; };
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
    // Videos and worked-out numbers take no answer, so nothing is required of them.
    if (!["video", "calc", "payment", "result", "hidden"].includes(type)) B.append(h("div", { class: "row2" }, h("span", { class: "lbl", text: "Required" }), h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(req), "aria-label": "Required", onclick: () => { snap(); req ? bl.removeAttribute("data-cl-required") : bl.setAttribute("data-cl-required", ""); commit(); } }))));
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
    // The Welcome screen is always first, so it has no display condition.
    if (el.hasAttribute("data-cl-cover")) return;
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
    const qs = [...questions(), ...[...src.querySelectorAll('[data-cl-field="birth"][data-cl-name],[data-cl-field="date"][data-cl-name]')].map((x) => ({ name: x.getAttribute("data-cl-name"), options: [] }))]
      .filter((q) => !el.contains(src.querySelector(`[name="${CSS.escape(q.name)}"],[data-cl-name="${CSS.escape(q.name)}"]`)));
    if (!raw) {
      C.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Pick the answer it follows`, disabled: !qs.length || null, onclick: () => { const q = qs[0]; snap(); el.setAttribute(IF, q.options[0] ? `${q.name} == '${q.options[0].value}'` : `${q.name} filled`); commit(); } })));
    } else {
      const m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*'([^']*)'$/.exec(raw) || /^([\w-]+)\s+(filled)$/.exec(raw) || /^([\w-]+)\s+(within)\s+(\d+)\s+days$/.exec(raw) || /^([\w-]+)\s+(age (?:<|>=))\s+(\d+)$/.exec(raw);
      if (!m) C.append(h("p", { class: "hint0", text: raw }));
      const [q0, op0, v0] = m ? [m[1], m[2], m[3] ?? ""] : ["", "==", ""];
      const write = (q, op, v) => { snap(); el.setAttribute(IF, op === "filled" ? `${q} filled` : op === "within" ? `${q} within ${Math.max(1, Math.round(Number(v)) || 30)} days` : op.startsWith("age") ? `${q} ${op} ${Math.min(120, Math.max(1, Math.round(Number(v)) || 18))}` : `${q} ${op} '${v}'`); commit(); };
      const q = qs.find((x) => x.name === q0);
      // What the question holds decides the rules: a choice, a date, a number, or words.
      const kindOf = (n) => { const b = src.querySelector(`[data-cl-field][data-cl-name="${CSS.escape(n)}"]`)?.getAttribute("data-cl-field"); if (b === "birth" || b === "date") return b; const x = src.querySelector(`[name="${CSS.escape(n)}"]`); const t = x?.getAttribute("type") || ""; return qs.find((y) => y.name === n)?.options.length ? "choice" : /^(date|datetime-local|month)$/.test(t) ? "date" : /^(number|range)$/.test(t) ? "number" : "text"; };
      const kind = q0 ? kindOf(q0) : "choice";
      const today = new Date().toISOString().slice(0, 10);
      const OPS = kind === "birth" ? [["age <", "is under"], ["age >=", "is at least"], ["filled", "is answered"]] : kind === "date" ? [["<", "is before"], [">", "is after"], ["within", "is within the next"], ["filled", "is answered"]] : kind === "number" ? [["==", "is"], [">", "is over"], ["<", "is under"], ["filled", "is answered"]] : [["==", "is"], ["!=", "is not"], ["filled", "is answered"]];
      const first = (k) => (k === "date" ? today : k === "number" ? "10" : k === "birth" ? "18" : "");
      const valueBox = () => {
        if (op0 === "filled") return h("span");
        if (kind === "choice") return pick(q?.options.find((o) => o.value === v0)?.label || v0 || "Pick", (q?.options || []).map((o) => [o.label, () => write(q0, op0, o.value), o.value === v0]));
        const i = h("input", { class: "in", type: op0 === "within" || kind === "birth" ? "number" : kind === "date" ? "date" : kind === "number" ? "number" : "text", value: v0, "aria-label": "Value", style: "width:auto;min-width:0;flex:1" });
        i.addEventListener("change", () => write(q0, op0, i.value.trim()));
        return op0 === "within" || kind === "birth" ? h("span", { style: "display:flex;gap:6px;align-items:center;min-width:0;flex:1" }, i, h("span", { text: kind === "birth" ? "years old" : "days" })) : i;
      };
      C.append(h("div", { class: "cond" },
        pick(q0 || "Pick", qs.map((x) => [x.name, () => { const k = kindOf(x.name); write(x.name, k === "choice" ? "==" : k === "date" ? "<" : k === "birth" ? "age <" : "filled", k === "choice" ? x.options[0]?.value || "" : first(k)); }, x.name === q0])),
        pick(OPS.find(([o]) => o === op0)?.[1] || op0, OPS.map(([o, t]) => [t, () => write(q0, o, o === "within" ? "30" : o === "filled" ? "" : kind === "choice" ? v0 || q?.options[0]?.value || "" : v0 && op0 !== "within" ? v0 : first(kind)), o === op0])),
        valueBox(),
        h("button", { class: "ib", "aria-label": "Remove the condition", html: SVG(P.x, 14), onclick: () => { snap(); el.removeAttribute(IF); commit(); } })));
    }
    return C;
  }

  // ── The no-code builder (docs/studio-v2-plan.md, Part 9): Add, "/", drag onto the form, change type, jumps, answers
  // in text and the Form tab. Questions are written in the page's own classes (src/lib/studio/builder.ts).
  const TI = (t) => P[{ phone: "qphone", text: "qtext", name: "qname", social: "link", language: "globe", timezone: "time", pattern: "short", rich: "long", multiselect: "checks", longlist: "search", dependent: "dropdown", faces: "face", thumbs: "thumb", semantic: "scale", sum: "pie", unit: "number", range: "slider", amount: "currency", products: "cart", duration: "time", availability: "cal", record: "mic", draw: "brush", location: "pin", map: "mapi", quiz: "quizi", score: "nps", group: "dup", table: "grid", meeting: "cal", member: "qname", video: "play" }[t] || t] || P.plus;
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
    const parent = type === "dependent" ? uniqueName("category", taken) : undefined;
    const frag = clean(questionHtml(type, name, { save, parent }));
    const map = classMap();
    frag.querySelectorAll("[class]").forEach((el) => { const next = el.className.split(/\s+/).map((c) => (c in map ? map[c] : c)).filter(Boolean).join(" "); next ? (el.className = next) : el.removeAttribute("class"); });
    const nodes = [...frag.children];
    const node = nodes.at(-1);
    if (!node) return;
    snap();
    for (const n of nodes) [n, ...n.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
    // On the Welcome screen: words, headings and dividers go on it, above Start; a question goes on Page 1,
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
    S.design = false; S.adding = false; S.addAt = null;
    commit();
    toast(`${QNAME[type]} added`);
    requestAnimationFrame(() => live(S.sel)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  /** Where the new question goes, in words: after the one it was asked for beside, or on the page in view. */
  function whereUi() {
    const at = S.addAt || spot();
    const q = at.after && qOf(at.after.matches?.("[data-cl-error-for]") ? src.querySelector(`[name="${CSS.escape(at.after.getAttribute("data-cl-error-for"))}"]`) : at.after);
    const words = q && namesIn(q).size === 1 ? fieldWords(q) : "";
    const steps = stepsIn(src);
    const page = S.view === "cover" ? "the Welcome screen" : typeof S.view === "number" && steps[S.view] ? stepName(steps[S.view], S.view) : "";
    $("addWhere").textContent = words ? `It goes after \u201c${words}\u201d.` : page ? `It goes on ${page}.` : "It goes at the end of the form.";
  }
  /**
   * Add a question (docs/forms-guided.md): the common types, each with when to use it. A search, or the button under
   * them, reaches every type, and the last row has Tia write the question. Arrow keys move, Enter adds; a type still
   * drags onto the form.
   */
  function addsUi() {
    const list = $("addList"); list.innerHTML = "";
    const f = $("addQ").value.trim();
    const groups = f || S.addAll ? QGROUPS.map(([g, xs]) => [g, xs.filter(([t, n]) => !f || typeMatches(t, n, f))]) : FEATURED.map(([g, ts]) => [g, ts.map((t) => [t, QNAME[t]])]);
    const rowOf = (icon, hue, name, line, attrs) => { const b = h("button", { type: "button", class: "addt", role: "option", html: `<i class="tk" data-h="${hue}">${icon}</i><span class="tx"><span class="nm"></span><small></small></span>`, ...attrs }); b.querySelector(".nm").textContent = name; b.querySelector("small").textContent = line; b.addEventListener("mousemove", () => addsAct(b)); return b; };
    for (const [g, shown] of groups) {
      if (!shown.length) continue;
      list.append(h("div", { class: "ag", text: g }));
      for (const [t, n] of shown) {
        const lk = LOCKED[t];
        const b = rowOf(SVG(TI(t), 15), typeHue(t), n, lk ? lk.line : QHELP[t], { draggable: lk ? "false" : "true", "data-add": t, onclick: () => addQuestion(t, S.addAt || undefined) });
        if (lk) b.append(h("span", { class: "lk", text: lk.plan }));
        b.addEventListener("dragstart", (e) => { dragType = t; e.dataTransfer.effectAllowed = "copy"; try { e.dataTransfer.setData("text/plain", t); } catch {} });
        b.addEventListener("dragend", () => { dragType = null; $("dropl").hidden = true; });
        list.append(b);
      }
    }
    if (!list.querySelector("[data-add]")) list.append(h("p", { class: "anone", text: "No question type matches. Tia can write it for you." }));
    if (!f) list.append(h("button", { type: "button", class: "pill addmore", id: "addAll", text: S.addAll ? "Show the common types" : `Show all ${ALL_TYPES} types`, onclick: () => { S.addAll = !S.addAll; addsUi(); $("addQ").focus(); } }));
    list.append(h("div", { class: "ag", text: "Or describe it" }), rowOf(SPARK(15), "sage", "Have Tia write it", f ? `A question about ${f}, with its choices` : "Say what you want to know. Tia writes the question and its choices", { id: "addDescribe", onclick: describeIt }));
    addsAct(list.querySelector("[data-add]") || $("addDescribe"));
  }
  /** The tile the arrow keys are on, and Enter adds. */
  function addsAct(b) { $("addList").querySelectorAll(".act").forEach((x) => x.classList.remove("act")); if (b) { b.classList.add("act"); $("addQ").setAttribute("aria-activedescendant", ""); } }
  $("addQ").addEventListener("keydown", (e) => {
    const tiles = [...$("addList").querySelectorAll(".addt")];
    const at = tiles.findIndex((x) => x.classList.contains("act"));
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && tiles.length) {
      e.preventDefault();
      const next = tiles[Math.min(tiles.length - 1, Math.max(0, at + step))];
      addsAct(next); next.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") { e.preventDefault(); (tiles[at] || tiles[0])?.click(); }
  });
  // Describe it: Tia writes the question (and its choices) where the menu was opened, from the words typed or asked.
  function describeIt() {
    const words = $("addQ").value.trim();
    const at = S.addAt?.after || (S.sel ? byK(S.sel) : null);
    const near = at ? qOf(at) : null;
    const nearWords = near ? (fieldWords(near) || nameOf(near)) : "";
    addsOpen(false);
    const ask = `Add a question${nearWords ? ` after "${nearWords}"` : ""}: `;
    if (words) return void send(`${ask}${words}. Write its choices if it has any.`);
    $("askIn").value = ask; $("askIn").focus();
  }
  $("addQ").addEventListener("input", addsUi);
  listen(document, "keydown", (e) => {
    if (!alive || S.mode !== "edit" || e.key !== "/" || editingK || e.metaKey || e.ctrlKey) return;
    const t = e.composedPath()[0];
    // A box on the form in Edit only holds focus from the click that picked it: "/" still opens the list there.
    if ((t?.closest?.("input,textarea,[contenteditable]") && !(root.contains(t) && !t.isContentEditable)) || menuEl) return;
    e.preventDefault();
    addsOpen(true);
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
    openMenu(anchor, k.list.map(([v, t]) => noteItem(TI(KIND_ICON[v] || "short"), t, QHELP[KIND_ICON[v]] || "", () => { if (v !== k.now) changeType(k, v); }, v === k.now)), 300);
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
  /** Where a rule can send people besides a page: straight to the Thank-you page. It reads as the page after the last. */
  const TO_END = "end";
  const pageAt = (steps, id) => (id === TO_END ? steps.length : steps.findIndex((st) => st.id === id));
  function compileJumps() {
    const steps = stepsIn(src);
    if (!steps.length && !src.querySelector("[data-cl-own]")) return;
    steps.forEach(stepId);
    const jumps = [];
    src.querySelectorAll("[data-cl-jump]").forEach((q) => {
      const from = steps.findIndex((st) => st.contains(q));
      const c = q.matches(CONTROLS) ? q : q.querySelector(CONTROLS);
      if (from < 0 || !c) return;
      for (const j of readJumps(q.getAttribute("data-cl-jump"))) { const to = pageAt(steps, j.to); if (to > from + 1) jumps.push({ name: nameIn(c), value: j.value, from, to }); }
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
    if (from < 0 || from >= steps.length - 1) return;
    steps.forEach(stepId);
    const vals = c.tagName === "SELECT" ? [...c.options].filter((o) => o.value).map((o) => [o.value, o.textContent.trim()]) : [...q.querySelectorAll(`input[name="${CSS.escape(nameIn(c))}"]`)].map((i) => [i.value, (i.closest("label")?.textContent || i.value).trim()]);
    if (!vals.length) return;
    const later = [...steps.map((st, i) => [st.id, stepName(st, i), i]).filter(([, , i]) => i > from + 1), [TO_END, endKindName(), steps.length]];
    const js = readJumps(q.getAttribute("data-cl-jump"));
    const write = (next) => { snap(); next.length ? q.setAttribute("data-cl-jump", writeJumps(next)) : q.removeAttribute("data-cl-jump"); commit(); };
    const J = h("div", { class: "sec" }, h("h4", { text: title || "Page skip rules" }));
    js.forEach((j, i) => {
      const lbl = vals.find(([v]) => v === j.value)?.[1] || j.value;
      const to = later.find(([id]) => id === j.to)?.[1] || "Pick";
      J.append(h("div", { class: "jrow" }, pick(lbl, vals.map(([v, t]) => [t, () => write(js.map((x, k) => (k === i ? { ...x, value: v } : x))), v === j.value])), h("span", { text: "skips to" }), pick(to, later.map(([id, t]) => [t, () => write(js.map((x, k) => (k === i ? { ...x, to: id } : x))), id === j.to])), h("button", { class: "ib", "aria-label": "Remove the rule", html: SVG(P.x, 13), onclick: () => write(js.filter((_, k) => k !== i)) })));
    });
    if (later.length) J.append(h("div", {}, h("button", { class: "pill", html: `${SVG(P.plus, 14)}Add skip rule`, onclick: () => write([...js, { value: vals[0][0], to: (later.at(-2) ?? later[0])[0] }]) })));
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
  /** A renamed value everywhere it's named: show-ifs, pages a jump skips, and jumps. */
  function renameValue(name, from, to) {
    for (const a of ["data-cl-show-if", "data-cl-own"]) src.querySelectorAll(`[${a}]`).forEach((e) => e.setAttribute(a, renameValueIn(e.getAttribute(a), name, from, to)));
    src.querySelectorAll("[data-cl-jump]").forEach((q) => { if (namesIn(q).has(name)) q.setAttribute("data-cl-jump", writeJumps(readJumps(q.getAttribute("data-cl-jump")).map((j) => (j.value === from ? { ...j, value: to } : j)))); });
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
    const addOne = (words) => addChoice(input, words);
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
    O.append(h("div", { class: "chead" }, h("span", { class: "slbl", text: "Choices" }), pasteBtn), list, h("div", {}, h("button", { type: "button", class: "addch", html: `${SVG(P.plus, 14)}<span>Add a choice</span>`, onclick: () => { snap(); addOne(`Option ${optionsOf(input).length + 1}`); commit(); } })));
    p.append(O);
  }
  /** One option at the end of a question's list, with its words; the saved value is the words (made unique). */
  function addChoice(input, words) {
    const now = optionsOf(input);
    const v = uniqueValue(words, now.map((x) => x.value).concat(["Other"]));
    if (input.tagName === "SELECT") { const op = document.createElement("option"); op.setAttribute("value", v); op.textContent = v; op.setAttribute("data-k", String(++kSeq)); input.append(op); return; }
    const last = now.at(-1)?.node; if (!last) return;
    const c = last.cloneNode(true);
    [c, ...c.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
    [c, ...c.querySelectorAll("[id]")].forEach((x) => x.id && (x.id = `${x.id}-${kSeq}`));
    const inp = c.matches("input") ? c : c.querySelector("input");
    inp.value = v; inp.setAttribute("value", v); ["checked", "required", "data-cl-label", "data-cl-save", "data-cl-score", "data-cl-none"].forEach((a) => inp.removeAttribute(a));
    if (c !== inp) wordsOf(c).set(v);
    last.after(c);
  }
  /** The rest of a choice question's settings, in More settings: a dropdown's empty choice, Other, shuffle and the most picks. */
  function choiceMore(O, input, q) {
    const name = input.name, kind = input.tagName === "SELECT" ? "select" : input.type;
    const opts = optionsOf(input);
    if (kind === "select") {
      const empty = [...input.options].find((o) => o.value === "");
      O.append(textRow("Example text", empty?.textContent.trim() || "", (t) => { if (empty) empty.textContent = t || "Choose one"; else { const o = document.createElement("option"); o.value = ""; o.textContent = t || "Choose one"; o.setAttribute("data-k", String(++kSeq)); input.prepend(o); } }, "Choose one"));
    }
    if (kind === "radio" || kind === "checkbox") {
      const other = src.querySelector(`[name="${CSS.escape(`${name}_other`)}"]`);
      O.append(swRow("Allow Other", !!other, (on) => {
        if (!on) { src.querySelector(`input[name="${CSS.escape(name)}"][value="Other"]`)?.closest("label")?.remove(); other?.closest("[data-cl-show-if]")?.remove(); return; }
        const last = opts.at(-1)?.node; if (!last) return;
        const c = last.cloneNode(true); [c, ...c.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq)));
        const inp = c.matches("input") ? c : c.querySelector("input"); inp.value = "Other"; inp.setAttribute("value", "Other"); ["checked", "required", "data-cl-label", "data-cl-save", "data-cl-none", "id"].forEach((a) => inp.removeAttribute(a));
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
    if (kind === "checkbox" && opts.length > 1) {
      // The one that clears the others, and that any other clears: at the end of the list when it's added here.
      const inputOf = (o) => (o.node.matches("input") ? o.node : o.node.querySelector("input"));
      const none = opts.map(inputOf).find((x) => x?.hasAttribute("data-cl-none"));
      O.append(swRow("Allow None of these", !!none, (on) => {
        if (!on) return none.value === "None of these" && opts.length > 2 ? opts.find((o) => inputOf(o) === none).node.remove() : none.removeAttribute("data-cl-none");
        const had = opts.map(inputOf).find((x) => x?.value === "None of these");
        if (!had) addChoice(input, "None of these");
        (had || optionsOf(input).map(inputOf).find((x) => x?.value === "None of these"))?.setAttribute("data-cl-none", "");
      }));
    }
    if (kind === "checkbox") O.append(textRow("Max selections", q.getAttribute("data-cl-limit"), (v) => (/^\d+$/.test(v) && Number(v) > 0 ? q.setAttribute("data-cl-limit", v) : q.removeAttribute("data-cl-limit")), "Any"));
  }
  /**
   * Edit question (docs/forms-guided.md): its words, its kind of answer and Must be answered, then its choices, then
   * the features that open in place, each with the line that says what it's for.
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
      ? h("button", { type: "button", class: "dd tdd", "aria-label": "Kind of answer", "aria-haspopup": "menu", html: `<span class="ddl"><i class="tk s" data-h="${typeHue(KIND_ICON[kinds.now] || "short")}">${SVG(TI(KIND_ICON[kinds.now] || "short"), 14)}</i><span></span></span>${SVG(P.chev, 12)}`, onclick: (e) => typeChangeMenu(e.currentTarget) })
      : h("div", { class: "tstatic", html: `<i class="tk s" data-h="${typeHue(iconOf(q))}">${SVG(TI(iconOf(q)), 14)}</i><span></span>` });
    typeBox.querySelector("span span, span:last-child").textContent = kindName || "Question";
    Q.append(stackRow("Kind of answer", typeBox));
    const req = group.some((g) => g.hasAttribute("required"));
    Q.append(swLine(P.star, "rose", "Must be answered", "People can't go on until they fill it in. Keep these few, since each one costs you some answers.", req, (on) => { group.forEach((g) => g.removeAttribute("required")); if (on) group[0].setAttribute("required", ""); }));
    p.append(Q);
    if (!lone && ["radio", "checkbox", "select"].includes(kind)) optionsSec(p, input, q);
    // Show only if: the pick's display condition, in words.
    const own = pickTarget.getAttribute(pickTarget.hasAttribute("data-cl-own") ? "data-cl-own" : "data-cl-show-if") || "";
    // The condition's words without their start: "Shown if Mood is Tender" reads "Mood is Tender"; "Hidden" stays.
    // Try it at https://regex101.com/
    const helpEl = q.querySelector(".help");
    const helpNow = helpEl?.textContent.trim() || "";
    const setHelp = (v) => {
      let e = q.querySelector(".help");
      if (!v) return e?.remove();
      if (!e) { e = document.createElement("p"); e.className = `${classMap().text || "text"} help`.trim(); e.setAttribute("data-k", String(++kSeq)); const anchor = q.querySelector("legend,label") || q; anchor === q ? q.before(e) : anchor.after(e); }
      e.textContent = v;
    };
    fold(p, "help", [P.bulb, "amber"], "Help text", "A small line under the question, for anything people might wonder about.", helpNow || "None", (b) => b.append(textBox("Help text", helpNow, setHelp)));
    fold(p, "showif", [P.branch, "lilac"], "Ask only some people", "Shows this question only when an earlier answer matches. Everyone else never sees it.", own ? `Only when ${ifWords(own).replace(/^Shown if /, "")}` : "Asked of everyone", (b) => b.append(condSec(pickTarget, "")));
    // Saves to: the contact field, and the answer's own key in the submissions, the CRM and the rules that read it.
    const sv = input.getAttribute("data-cl-save") || "";
    const SAVE_TO = [["", "Only with the answers"], ["email", "Email"], ["first_name", "First name"], ["last_name", "Last name"], ["name", "Full name"], ["phone", "Phone"], ["company", "Company"], ["title", "Job title"], ["website", "Website"], ["country", "Country"]];
    const saveRow = () => row("Save on the contact", pick((SAVE_TO.find((s) => s[0] === sv) || SAVE_TO[0])[1], SAVE_TO.map(([v, t]) => [t, () => { snap(); group.forEach((g) => (v ? g.setAttribute("data-cl-save", v) : g.removeAttribute("data-cl-save"))); commit(); }, v === sv])));
    fold(p, "saves", [P.layers, "teal"], "Name in your answers", "The column title in Results and in tools you connect. It stays the same when you reword the question.", (sv && SAVE_TO.find((x) => x[0] === sv)?.[1]) || name, (b) => {
      if (!lone) b.append(saveRow());
    const nm = h("input", { class: "in", "aria-label": "Name in your answers" }); nm.value = name;
    nm.addEventListener("change", () => {
      const v = nm.value.trim().replace(/[^\w-]/g, "_");
      if (!v || v === name) return (nm.value = name);
      if (allNames().has(v)) { nm.value = name; return toast("Another question already uses that name"); }
      snap();
      group.forEach((g) => g.setAttribute("name", v));
      src.querySelectorAll(`[name="${CSS.escape(`${name}_other`)}"]`).forEach((g) => g.setAttribute("name", `${v}_other`));
      src.querySelectorAll(`[data-cl-error-for="${CSS.escape(name)}"]`).forEach((e) => e.setAttribute("data-cl-error-for", v));
      for (const a of ["data-cl-show-if", "data-cl-own"]) src.querySelectorAll(`[${a}]`).forEach((e) => e.setAttribute(a, e.getAttribute(a).replace(new RegExp(`\\b${name}\\b`, "g"), v)));
      src.querySelectorAll("[data-cl-pipe]").forEach((e) => { const t = e.textContent.replace(new RegExp(`\\{${name}\\}`, "g"), `{${v}}`); e.textContent = t; });
      src.querySelectorAll("output[data-cl-pipe]").forEach((e) => e.setAttribute("data-cl-pipe", e.getAttribute("data-cl-pipe").replace(new RegExp(`\\{${name}(?=:n\\}|\\})`, "g"), `{${v}`)));
      if (body().ids?.[name]) { body().ids[v] = body().ids[name]; delete body().ids[name]; }
      commit();
    });
      b.append(row("Name", nm));
    });
    // More settings: help words, limits, formats, the choice extras, skips and the width.
    fold(p, "more", [P.set, "gray"], "More settings", kind === "radio" || kind === "checkbox" || kind === "select" ? "An Other choice, the order of the choices, page skips and the question's width." : "Example text inside the box, limits on the answer and the question's width.", "", (b) => {
      const p = b;
      const Q2 = h("div", { class: "sec" });
      const Q = Q2;
    if (!["radio", "checkbox", "select"].includes(kind)) Q.append(textRow("Example text", input.getAttribute("placeholder"), (v) => (v ? input.setAttribute("placeholder", v) : input.removeAttribute("placeholder"))));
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
    fold(p, "style", [P.style, "pink"], "Style", "Colors and sizes for this question alone. Look changes the whole form.", "", (b) => quickStyle(b, pickTarget));
    return "question";
  }
  /**
   * A feature that opens in place (docs/forms-guided.md): its icon, its name, the line that says what it's for and
   * its value now. Open ones stay open as the panel draws again after each change.
   */
  function fold(p, id, [icon, hue], label, line, value, build) {
    const open = S.folds.has(id);
    const head = h("button", { type: "button", class: "frow", "aria-expanded": String(open), "data-fold": id, onclick: () => { if (open) S.folds.delete(id); else S.folds.add(id); panel(); } }, h("i", { class: "tk", "data-h": hue, html: SVG(icon, 15) }), h("span", { class: "tx" }, h("span", { class: "fl", text: label }), h("span", { class: "why", text: line }), value ? h("span", { class: "fv", text: value }) : ""), h("span", { class: "fchev", html: SVG(P.chev, 12) }));
    const box = h("div", { class: `fx${open ? " open" : ""}` }, head);
    if (open) { const b = h("div", { class: "fbody" }); build(b); box.append(b); }
    p.append(box);
  }
  /** A setting with its name over it, full width (the question's words, its type). */
  /** The icon beside each stacked heading. */
  const STACK_ICON = { Question: P.qtext, Text: P.qtext, "Kind of answer": P.grid, "Button color": P.style, Font: P.caseU, Corners: P.block, "Words on the last button": P.send, Layout: P.layers, Heading: P.qtext, Message: P.al, "Page address": P.link, Button: P.block, "Button link": P.link };
  const stackRow = (label, ctl, line) => h("div", { class: "stack" }, h("span", { class: "slbl", html: SVG(STACK_ICON[label] || P.al, 14) }, label), ...(line ? [why(line)] : []), ctl);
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
    const TYPES = [["text", "Short answer"], ["email", "Email"], ["phone", "Phone"], ["number", "Number"], ["date", "Date"], ["choice", "One choice"]];
    const read = () => String(bl.getAttribute("data-cl-fields") || "").split("|").filter(Boolean).map((x) => { const c = /^(.*?)::choice::(.*)$/.exec(x); if (c) return { label: c[1], type: "choice", options: c[2].split(";").map((o) => o.trim()).filter(Boolean) }; const at = x.lastIndexOf("::"); return { label: at > 0 ? x.slice(0, at) : x, type: at > 0 ? x.slice(at + 2) : "text" }; });
    const write = (xs) => bl.setAttribute("data-cl-fields", xs.map((x) => `${x.label.replace(/\|/g, "/")}::${x.type}${x.type === "choice" ? `::${(x.options?.length ? x.options : ["Yes", "No"]).map((o) => o.replace(/[|;]/g, "/")).join(";")}` : ""}`).join("|"));
    const S2 = sec("Questions in each row");
    read().forEach((x, i) => {
      const t = h("input", { class: "in", "aria-label": `Question ${i + 1}` }); t.value = x.label;
      t.addEventListener("change", () => { const v = t.value.trim(); if (!v) return; snap(); const xs = read(); xs[i].label = v; write(xs); commit(); });
      S2.append(h("div", { class: "opt" }, t, pick(TYPES.find(([v]) => v === x.type)?.[1] || "Short answer", TYPES.map(([v, tt]) => [tt, () => { snap(); const xs = read(); xs[i].type = v; write(xs); commit(); }, v === x.type])), h("button", { class: "ib", "aria-label": "Remove", html: SVG(P.x, 13), disabled: read().length < 2 || null, onclick: () => { snap(); write(read().filter((_, k) => k !== i)); commit(); } })));
      if (x.type === "choice") {
        const o = h("textarea", { class: "in", rows: "3", placeholder: "One choice per line", "aria-label": `Choices for ${x.label}`, style: "height:auto;padding:6px 8px" }); o.value = x.options.join("\n");
        o.addEventListener("change", () => { const list = o.value.split(/\n+/).map((y) => y.trim()).filter(Boolean).slice(0, 20); if (!list.length) return; snap(); const xs = read(); xs[i].options = list; write(xs); commit(); });
        S2.append(o);
      }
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
    if (type === "sum") { listSec(p, bl, "data-cl-options", "Options"); const M2 = sec("Points"); M2.append(textRow("Total", bl.getAttribute("data-cl-total"), (v) => (/^\d+$/.test(v) && Number(v) > 0 ? bl.setAttribute("data-cl-total", v) : null), "100")); p.append(M2); }
    if (type === "range") { const M2 = sec("Range"); for (const [a, t, ph] of [["data-cl-min", "Min value", "0"], ["data-cl-max", "Max value", "100"], ["data-cl-every", "Step", "1"]]) M2.append(textRow(t, bl.getAttribute(a), (v) => (/^-?\d+(\.\d+)?$/.test(v) ? bl.setAttribute(a, v) : null), ph)); p.append(M2); }
    if (type === "table" || type === "slots") { listSec(p, bl, "data-cl-rows", "Rows"); listSec(p, bl, "data-cl-cols", "Columns"); }
    if (type === "products") { productsSec(p, bl); const M2 = sec("Price"); M2.append(curRow()); p.append(M2); }
    if (type === "amount") { const M2 = sec("Amounts"); M2.append(textRow("Amounts", String(bl.getAttribute("data-cl-amounts") || "").split("|").join(", "), (v) => { const xs = v.split(/[\s,|]+/).map(Number).filter((n) => n > 0); if (xs.length) bl.setAttribute("data-cl-amounts", xs.slice(0, 8).join("|")); }, "10, 25, 50"), curRow()); p.append(M2); }
    if (type === "group") groupSec(p, bl);
    if (type === "record") { const M2 = sec("Recording"); const kinds = (bl.getAttribute("data-cl-kinds") || "audio").split(/\s+/); M2.append(swRow("Allow video", kinds.includes("video"), (on) => bl.setAttribute("data-cl-kinds", on ? "audio video" : "audio"))); p.append(M2); }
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
   * opens the gallery), Layout as two pictures, the button and accent color, Font, Corners, Progress bar and Logo;
   * Background, Custom CSS and More styling fold away. Every change goes into the form's own CSS, over the theme.
   */
  function designSec(p) {
    if (!cur) return;
    const D = h("div", { class: "sec dsec" });
    const row = (label, ctl) => h("div", { class: "row2" }, h("span", { class: "lbl", text: label }), ctl);
    const segOf = choice;
    const sw = (label, on, fn) => h("div", {}, h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: fn }));
    // Button and accent: the brand's own colors first, then a few that read on white.
    const now = ruleGet(":root", "--brand-primary");
    const shownNow = hexOf(shown(".btn", "backgroundColor"));
    const sws = h("div", { class: "swatches", role: "group", "aria-label": "Button and accent" });
    const offered = [...brandColors().filter(([, hex]) => hex.startsWith("#")).slice(0, BRAND_SWATCHES).map(([, hex, nm]) => [hex, nm]), ...SWATCH_COLORS].filter(([hex], i, all) => all.findIndex(([x]) => x.toLowerCase() === hex.toLowerCase()) === i).slice(0, SWATCHES_SHOWN);
    // Reads "#1e6bf0" and "#fff" (as "#ffffff") for their brightness; rejects "blue". Try it at https://regex101.com/
    const lum = (raw) => { const hex = /^#[0-9a-f]{3}$/i.test(raw) ? `#${[...raw.slice(1)].map((c) => c + c).join("")}` : raw; const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex); return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 0; };
    const setAccent = (hex) => ruleSet(":root", [["--brand-primary", hex], ["--brand-on-primary", hex ? (lum(hex) > 0.6 ? "#111111" : "#ffffff") : ""]]);
    offered.forEach(([hex, nm]) => sws.append(h("button", { type: "button", class: "swc", "aria-label": nm, "data-tip": nm, "aria-pressed": String((now || shownNow).toLowerCase() === hex.toLowerCase()), style: `background:${hex};color:${lum(hex) > 0.6 ? "#111111" : "#ffffff"}`, html: SVG(P.check, 14), onclick: () => setAccent(hex) })));
    const more = h("button", { type: "button", class: "swc add", "aria-label": "Another color", "data-tip": "Another color", html: SVG(P.plus, 13) });
    more.onclick = () => {
      const hx = h("input", { class: "in", placeholder: "#hex", value: now, "aria-label": "Button and accent value" });
      hx.addEventListener("keydown", (e) => { if (e.key === "Enter") { closeMenu(); setAccent(hx.value.trim()); } });
      openMenu(more, [h("div", { style: "padding:8px;display:flex;gap:6px" }, hx, h("button", { class: "pill", text: "Reset", onclick: () => { closeMenu(); setAccent(""); } }))]);
      setTimeout(() => hx.focus(), 0);
    };
    sws.append(more);
    D.append(stackRow("Button color", sws, "Use the color of the main button on your website, so the form feels like part of it."));
    const font = (/^"([^"]+)"/.exec(ruleGet(":root", "--brand-font")) || [])[1] || "";
    D.append(stackRow("Font", pick(FONTS.find(([v]) => v === font)?.[1] || font, FONTS.map(([v, t]) => [t, () => setFont(v), v === font]), "Font")));
    const r0 = ruleGet(":root", "--brand-radius");
    const corner = (CORNERS.find(([, , vals]) => vals[0][1] === r0) || CORNERS[1])[0];
    D.append(stackRow("Corners", h("div", { class: "seg", role: "group", "aria-label": "Corners" }, ...CORNERS.map(([v, t, vals]) => h("button", { "aria-pressed": String(v === corner), text: t, onclick: () => ruleSet(":root", vals) })))));
    const last = [...src.querySelectorAll("[type=submit]")].find((x) => !x.closest("[data-cl-thanks]"));
    if (last) { const w = wordsOf(last); D.append(stackRow("Words on the last button", textBox("Words on the last button", w.get(), (v) => v && w.set(v)), "Say what people get, like Send inquiry or Get my quote. It works better than Submit.")); }
    const steps = stepsIn(src);
    if (steps.length > 1) {
      const bar = src.querySelector("[data-cl-progress]");
      const on = !!bar && !bar.hasAttribute("hidden");
      D.append(lineRow(P.progress, "teal", "Progress line", "Shows how far along people are. Helpful from three pages up.", sw("Progress line", on, () => {
        snap();
        if (bar) on ? bar.setAttribute("hidden", "") : bar.removeAttribute("hidden");
        else { const b2 = clean('<div class="bar" data-cl-progress><i></i></div>').firstElementChild; [b2, ...b2.querySelectorAll("*")].forEach((x) => x.setAttribute("data-k", String(++kSeq))); steps[0].before(b2); }
        commit();
      })));
    }
    const logoOff = ruleGet(".page .logo", "display") === "none";
    D.append(lineRow(P.image, "sky", "Your logo", "At the top of the form, so people know it's you.", sw("Your logo", !logoOff, () => ruleSet(".page .logo", [["display", logoOff ? "" : "none"]]))));
    p.append(D);
    const bgNow = ruleGet(":root", "--brand-bg");
    fold(p, "dbg", [P.style, "orange"], "Background", "The color behind the form.", bgNow || "From the look", (b) => {
      b.append(row("Color", varColor("Background", ":root", "--brand-bg", ".page .form-card|.page|.cl-root", "backgroundColor")));
    });
    fold(p, "dcss", [P.code, "gray"], "Custom CSS", "For someone who writes CSS. It's added on top of the look.", "", (b) => {
      const box = h("textarea", { class: "in code", rows: "10", spellcheck: "false", "aria-label": "Custom CSS" });
      box.value = body().css || "";
      b.append(box, h("div", {}, h("button", { class: "pill", text: "Apply", onclick: () => { if (box.value === body().css) return; snap(); body().css = box.value; changed(); draw(); refresh(); } })));
    });
    fold(p, "dmore", [P.set, "gray"], "More styling", "Text colors, sizes, spacing, and how boxes and buttons are drawn.", "", (b) => {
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
  /** Layout as two pictures: all the questions at once, or one at a time. */
  function layoutSec(p) {
    const f = src.querySelector("form");
    if (!f) return;
    const one = f.hasAttribute("data-cl-one");
    const nowIs = one ? "one" : "all";
    const set = (v) => {
      if (v === nowIs) return;
      snap();
      if (v === "one") f.setAttribute("data-cl-one", ""); else f.removeAttribute("data-cl-one");
      commit(); panel();
    };
    const pic = (v, label, aria, parts) => h("button", { type: "button", class: "lay", "aria-pressed": String(v === nowIs), "aria-label": aria, onclick: () => set(v) }, h("span", { class: `lp ${v}`, "aria-hidden": "true", html: parts }), h("span", { class: "lt", text: label }));
    const bars = (n) => Array.from({ length: n }, () => "<i></i>").join("");
    p.append(h("div", { class: "sec" }, h("span", { class: "slbl", html: SVG(P.layers, 14) }, "Layout"), why("One at a time feels like a chat and suits phones. All at once is quicker for a short form."), h("div", { class: "lays" },
      pic("all", "All at once", "All questions at once", bars(3)),
      pic("one", "One at a time", "One question at a time", "<i></i><u></u>"))));
  }
  /** Fonts load for the whole page, so their link goes in its head, once. */
  function fontsLink(href) {
    if (![...document.head.querySelectorAll("link")].some((l) => l.href === href)) document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href }));
  }
  /** The styles' small forms (gallery/cardLook.ts): their rules, the cards' own, and their fonts, put on the page once. */
  function stylesOn() {
    if (!$("tplCss").textContent) $("tplCss").textContent = cardCss();
    fontsLink(fontsUrl(CARD_FONTS));
  }
  /** A brand's colors for its preview, from what its CSS sets. */
  const varOf = (css, k) => (new RegExp(`--brand-${k}\\s*:\\s*([^;}]+)`).exec(css || "") || [])[1]?.trim();
  function lookOf(b) {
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
    const tile = (name, on, look, fn) => h("button", { type: "button", class: "lkt", "aria-pressed": String(on), "aria-label": `${name} theme`, onclick: fn }, look, h("span", { class: "lkn", text: name }));
    const formPic = (id) => h("span", { class: "lkf", "aria-hidden": "true", html: styleSample(id) });
    stylesOn();
    const grid = h("div", { class: "lks", id: "themeCard" });
    // Your brand first (the one in use, else the workspace's first), then five styles, the one in use among them.
    const mine = (b && !b.style && b) || brands[0];
    if (mine) grid.append(tile(mine.name, !body().style && cur.brandId === mine.id, pic(lookOf(mine)), () => useBrand(mine.id)));
    const using = THEMES.find((t) => t.id === body().style);
    const five = THEMES.slice(0, LOOKS_SHOWN);
    if (using && !five.includes(using)) five[LOOKS_SHOWN - 1] = using;
    five.forEach((th) => grid.append(tile(th.name, body().style === th.id, formPic(th.id), () => useStyle(th.id))));
    const sec = h("div", { class: "sec themesec" }, h("div", { class: "shead" }, h("span", { class: "slbl", html: SVG(P.grid, 14) }, "Ready looks"), h("button", { type: "button", class: "lnk", id: "themeChange", text: `All ${THEMES.length}`, onclick: themeGallery })), grid);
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
    closePage("themeDlg");
    const grids = h("div", { class: "tbody2" });
    const close = () => { galleryDel = ""; closePage("themeDlg"); };
    const card = (name, on, pic, fn) => h("button", { class: "tcard", "aria-pressed": String(on), "aria-label": `${name} theme`, onclick: () => { fn(); close(); } }, pic, h("span", { class: "nm", text: name }));
    const brandPic = (look) => h("span", { class: "tsw", style: `background:${look.bg};color:${look.text}` }, h("b", { text: "Question" }), h("i", { style: `background:${look.accent};color:${look.ink};border-radius:${look.r}px`, text: "Button" }));
    stylesOn();
    const fill = () => {
      grids.replaceChildren();
      // Your own brand: type the website and Tia learns its look.
      const site = h("input", { class: "in", id: "ownSite", placeholder: "yourwebsite.com", "aria-label": "Your website", autocomplete: "off", inputmode: "url" });
      const go = h("button", { class: "pill primary", type: "submit", text: "Learn", disabled: true });
      site.addEventListener("input", () => { go.disabled = !hostOf(site.value).includes("."); });
      grids.append(h("h3", { class: "tsec", text: "Your brands" }), h("form", { class: "ownsite2", onsubmit: (e) => { e.preventDefault(); if (!hostOf(site.value).includes(".")) return; const u = site.value; close(); learnSite(u); } }, siteBox(site), go));
      if (brands.length) {
        const g = h("div", { class: "tgrid" });
        for (const x of brands) {
          if (galleryDel === x.id) {
            g.append(h("div", { class: "tcell" }, h("div", { class: "mdel" }, h("span", { class: "q", text: `Delete ${x.name}` }), h("div", {}, h("button", { class: "pill primary", text: "Delete", onclick: async () => {
              try { await api.deleteBrand(x.id); } catch (e) { galleryDel = ""; toast(userMessage(e) || "Couldn't delete the brand."); return fill(); }
              brands = brands.filter((y) => y.id !== x.id); galleryDel = "";
              brandUi(); draw(); renderLog(); fill();
            } }), h("button", { class: "pill", text: "Keep", onclick: () => { galleryDel = ""; fill(); } })))));
            continue;
          }
          g.append(h("div", { class: "tcell" }, card(x.name, !body().style && cur?.brandId === x.id, brandPic(lookOf(x)), () => useBrand(x.id)), h("button", { class: "ib", "aria-label": `Delete ${x.name}`, html: SVG(P.del, 14), onclick: (e) => { e.stopPropagation(); galleryDel = x.id; fill(); } })));
        }
        grids.append(g);
      }
      grids.append(h("h3", { class: "tsec", text: "Styles" }));
      const sg = h("div", { class: "tgrid" });
      for (const th of THEMES) sg.append(card(th.name, body().style === th.id, h("span", { class: "tsw tsf", html: styleSample(th.id) }), () => useStyle(th.id)));
      grids.append(sg);
    };
    if (!cur) return;
    fill();
    const dlg = openPage("themeDlg", "Themes", close, h("div", { class: "dlgbox tbox" }, h("h2", { text: "Themes" }), grids));
    dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    (dlg.querySelector(".tcard[aria-pressed='true']") || (brands.length ? dlg.querySelector(".tcard") : dlg.querySelector("#ownSite")))?.focus();
  }
  /** Look: a ready look, then its parts, each with when it helps. */
  function designPanel(p) {
    p.append(h("div", { class: "sec" }, why("Start from a ready look, then change the parts you like. The form updates as you go.")));
    themeCard(p);
    layoutSec(p);
    designSec(p);
  }
  function formSettings(p) {
    // Hidden values from the link: ?utm_source=… or ?ref=… kept with each fill.
    const Hd = h("div", {});
    const hidden = [...src.querySelectorAll('[data-cl-field="hidden"][data-cl-from="param"]')];
    const chips = h("div", { class: "hchips" });
    for (const el of hidden) { const n = el.getAttribute("data-cl-param") || el.getAttribute("data-cl-name"); chips.append(h("span", { class: "hchip" }, h("span", { text: n }), h("button", { class: "ib", style: "width:20px;height:20px", "aria-label": `Remove ${n}`, html: SVG(P.x, 11), onclick: () => { snap(); el.remove(); commit(); } }))); }
    const add = h("input", { class: "in", placeholder: "Add a name, like ref or utm_source", "aria-label": "Add a hidden field" });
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
    if (hidden.length) Hd.append(chips);
    Hd.append(add);
    fold(p, "hidden", [P.link, "indigo"], "Values from the link", "Keeps part of the link with each answer, like which ad or email people came from. Visitors don't see it.", hidden.length ? hidden.map((x) => x.getAttribute("data-cl-param") || x.getAttribute("data-cl-name")).join(", ") : "None", (b) => b.append(Hd));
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
    sideUi();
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
    try {
      const r = await api.templates();
      TG.fams = r.families;
      TG.kinds = r.kinds;
      $("tplCss").textContent = r.css;
      fontsLink(r.fonts);
      TG.list = r.list;
    } catch { TG.list = null; }
    emptyUi();
  }
  const inFam = (t, id) => id === "all" || t.fams.includes(id);
  const inKind = (t, id) => id === "all" || t.kind === id;
  function tplShown() {
    const words = TG.q.toLowerCase().split(/\s+/).filter(Boolean);
    return (TG.list || []).filter((t) => inFam(t, TG.fam) && inKind(t, TG.kind) && words.every((w) => t.words.includes(w)));
  }
  /** The dropdowns beside the search: category and kind, each value with how many templates it shows given the other pick. */
  const TPL_MENUS = [
    { btn: "tplFam", pick: "fam", label: "Category", all: "All categories", list: () => TG.fams, has: (t, id) => inKind(t, TG.kind) && inFam(t, id) },
    { btn: "tplKind", pick: "kind", label: "Kind", all: "All kinds", list: () => TG.kinds, has: (t, id) => inFam(t, TG.fam) && inKind(t, id) },
  ];
  const tplPicks = (m) => [{ id: "all", label: m.all }, ...m.list()].map((x) => ({ ...x, n: TG.list.filter((t) => m.has(t, x.id)).length })).filter((x) => x.n || x.id === TG[m.pick]);
  for (const m of TPL_MENUS)
    $(m.btn).onclick = (e) => {
      if (menuFor === e.currentTarget) return closeMenu();
      openMenu(e.currentTarget, tplPicks(m).map((x) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(x.id === TG[m.pick]), onclick: () => { closeMenu(); TG[m.pick] = x.id; TG.n = 48; tplUi(); $(m.btn).focus(); } }, h("span", { text: x.label }), h("span", { class: "mst", text: String(x.n) }))), 260, "tplfams");
    };
  // One page or multi-page: every card holds both, so a pick changes them all at once, and opening one keeps it.
  $("tplPages").querySelectorAll("button").forEach((b) => (b.onclick = () => { TG.pages = b.getAttribute("data-v"); pickPages(TG.pages); tplPagesUi(); }));
  function tplPagesUi() {
    $("tplGrid").setAttribute("data-pages", TG.pages);
    $("tplPages").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === TG.pages)));
  }
  /** "4 pages" on a card, or "1 page": the card's own two versions (gallery/card.ts) show one of them. */
  const tplCount = (t) => h("span", { class: "t-mt" }, h("span", { class: "fc-o", text: "1 page" }), h("span", { class: "fc-m", text: `${t.pages} pages` }));
  function tplUi() {
    if (!TG.list) return;
    const all = TG.list;
    $("tplQ").placeholder = all.length ? `Search ${all.length} templates` : "Search templates";
    for (const m of TPL_MENUS) {
      const btn = $(m.btn), now = m.list().find((x) => x.id === TG[m.pick])?.label || m.all;
      btn.hidden = !all.length;
      btn.firstElementChild.textContent = now;
      btn.setAttribute("aria-label", `${m.label}: ${now}`);
    }
    tplPagesUi();
    const shown = tplShown();
    const grid = $("tplGrid"); grid.innerHTML = "";
    if (!all.length) grid.append(h("div", { class: "tplnone", text: "Loading templates" }));
    else if (!shown.length) grid.append(h("div", { class: "tplnone", text: "No templates match" }));
    for (const t of shown.slice(0, TG.n)) {
      grid.append(h("button", { class: `tpl${TG.making === t.id ? " making" : ""}`, "data-tpl": t.id, disabled: TG.making ? "" : null, onclick: () => peek(t) },
        h("div", { class: "t-tx" }, h("span", { class: "t-top" }, h("span", { class: "t-nm", text: t.name }), TG.making === t.id ? h("span", { class: "t-mt", text: "Opening" }) : tplCount(t)), h("span", { class: "t-bl", text: t.blurb }))));
      grid.lastElementChild.insertAdjacentHTML("afterbegin", t.card);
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
    const pages = TG.pages;
    try { pg = await api.templatePage(t.id, b?.css || undefined, pages); } catch (e) { toast(userMessage(e) || "Couldn't open this template. Try again."); }
    TG.making = ""; tplUi();
    if (!pg || !alive || built()) return;
    PK = { t, pages, ...pg, logo: b?.css ? b.logo : null };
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
    $("restartBtn").hidden = !!PK;
    $("bar").hidden = !PK && !built();
  }
  $("peekBack").onclick = () => setMode("edit");
  $("peekUse").onclick = () => { if (PK) void useTpl(PK.t, PK.pages); };
  async function useTpl(t, pages) {
    if (TG.making || !cur) return;
    const c = cur, b = brandOf(c);
    const look = b?.style ? { theme: b.style } : b?.id && b.css ? { kitId: b.id } : {};
    TG.making = t.id; peekUi();
    try {
      const r = await api.useTemplate(t.id, { ...look, pages });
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
  /**
   * A question from the editor as a page over the page panel (Wizard.tsx's layout): Back, then `body`. What's under it
   * can't be clicked or tabbed into until closePage.
   */
  function openPage(id, label, back, body) {
    const el = h("div", { class: "dlg", id, role: "dialog", "aria-modal": "true", "aria-label": label, tabindex: "-1" },
      h("div", { class: "dlgin" }, h("button", { class: "ib dlgback", type: "button", "aria-label": "Back", html: SVG(P.arrowLeft, 16), onclick: back }), body));
    fitPage(el);
    $("layer").append(el);
    under(true);
    el.focus({ preventScroll: true });
    return el;
  }
  function closePage(id) { const el = $(id); if (!el) return; el.remove(); under(false); }
  function fitPage(el) { const b = panelBox(); Object.assign(el.style, { left: `${b.left}px`, top: `${b.top}px`, right: `${b.right}px`, bottom: `${b.bottom}px` }); el.classList.toggle("inpanel", !b.full); el.classList.toggle("wide", window.innerWidth - b.left - b.right >= 880); }
  function under(on) { for (const x of [...$("layer").parentNode.children, ...document.querySelectorAll("main[data-page] header")]) if (x.id !== "layer") x.toggleAttribute("inert", on); }
  listen(window, "resize", () => shell.querySelectorAll(".dlg").forEach(fitPage));
  off.push(() => document.querySelectorAll("main[data-page] header[inert]").forEach((x) => x.removeAttribute("inert")));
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
  function refresh() { if (S.mode === "edit") { panel(); } if (S.mode === "code") showCode(); endUi(); }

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
    // On submission shows the end page as it runs (the thank-you or the redirect) beside its settings.
    if (m === "after") { S.view = "thanks"; m = "edit"; S.mode = "edit"; }
    $("codeView").hidden = m !== "code";

    $("panel").hidden = m !== "edit" || !!S.logic || S.side === "ai" || !built();
    S.skipped = "";
    if (m === "preview") { S.adding = false; did("pv"); }
    if (m !== "edit") { S.sel = null; $("hov").hidden = true; }
    if (m === "edit" && was === "preview") S.view = done ? (src.querySelector("[data-cl-thanks]") ? "thanks" : 0) : coverOn && src.querySelector("[data-cl-cover]") ? "cover" : oneMap.length ? (oneMap[stepAt] ?? 0) : stepAt;
    if (m === "preview" && was !== "preview") { stepAt = typeof S.view === "number" ? S.view : 0; previewFrom = typeof S.view === "number" ? S.view : null; done = false; coverOn = S.view === "cover" || S.view === "thanks"; }
    if ((m === "edit" || m === "code") && S.lang) { S.lang = ""; langUi(); toast(`${m === "edit" ? "Edit" : "Code"} works on the form's own language`); }
    sideUi();
    if (cur) langUi();
    draw();
    refresh();
    emit();
  }
  // Preview's Restart: the form from its first screen again, with nothing typed (Back to editor is in the page's header).
  $("restartBtn").onclick = () => { stepAt = 0; done = false; coverOn = true; S.skipped = ""; draw(); };
  // Tia's chat ("ai") is a column beside the form, in the panel's place; closed ("build"), the panel is back. While
  // it's closed, Tia's last reply shows as one line above the bar, with Open chat.
  S.side = "build";
  S.last = "";
  function sideUi() {
    const build = S.side === "build";
    $("thread").hidden = build || S.mode !== "edit";
    if (!build) { $("aiDot").hidden = true; S.last = ""; } else S.thList = false;
    listUi();
    lastUi();
    chromeUi();
    asksUi();
    if (build) endUi();
  }
  function lastUi() { $("lastLine").hidden = !S.last || S.side === "ai"; $("lastText").textContent = S.last; }
  function setSide(v) { S.side = v; sideUi(); setTimeout(overlay, 0); }
  $("thFold").onclick = () => setSide("build");
  $("chatTab").onclick = () => setSide("ai");
  $("lastOpen").onclick = () => setSide("ai");
  /**
   * Add a question opens in the panel, where it was asked for: a + on the form (`where` is the spot), Add a question
   * under a page, or "/". It closes once one is added, with Back, or when a question on the form is picked.
   */
  function addsOpen(on, where) {
    if (on && S.side === "ai") setSide("build");
    S.adding = on;
    S.addAt = (on && where) || null;
    if (!on) return panel();
    S.design = false; S.addAll = false;
    $("addQ").value = "";
    addsUi(); panel();
    $("addList").scrollTop = 0;
    // On a phone the panel is under the form: it comes into view, and the keyboard waits for a tap.
    if ($("work").clientWidth < NARROW) $("panel").scrollIntoView({ block: "start" });
    if (window.matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => $("addQ").focus({ preventScroll: true }));
  }
  listen(document, "keydown", (e) => { if (e.key === "Escape" && S.adding && !menuEl) addsOpen(false); });
  $("designBtn").onclick = () => guideGo.look();
  $("questionTab").onclick = () => toList();
  // Logic: the form's flow in place of the form, and the step picked on the right (its jumps).
  function leaveLogic() { S.logic = false; S.sel = null; overlay(); setMode("edit"); }
  listen(document, "keydown", (e) => { if (e.key === "Escape" && S.logic && S.mode === "edit" && !menuEl) leaveLogic(); });
  /** The Logic map: how far the first skip bends out beside the pages, how much further each next one goes, and a corner. */
  const SKIP_OUT = 34;
  const SKIP_STEP = 26;
  const SKIP_ROUND = 10;
  /**
   * Logic as a map (docs/forms-guided.md): the pages in order down the left, each with its questions' icons, an arrow
   * to the next one, and a line out on the right for every rule, with its words on it. Try it lights the path one
   * answer takes. A page opens in Build; the rules are on the right, as sentences.
   */
  function logicUi() {
    const on = !!S.logic && S.mode === "edit" && built();
    $("logicView").hidden = !on;
    $("mid").classList.toggle("inlogic", on);
    if (S.mode === "edit") { $("canvas").hidden = on; $("panel").hidden = on || S.side === "ai" || !built(); }
    if (!on) return;
    const steps = stepsIn(src), cover = src.querySelector("[data-cl-cover]");
    steps.forEach(stepId);
    const flowMap = logicMap(steps);
    const lit = tryPath(steps, flowMap);
    const map = h("div", { class: "lmap", id: "lmap" }), wires = [];
    const open = (v) => { S.logic = false; S.view = v; S.sel = null; S.design = false; setMode("edit"); };
    const card = (v, icon, name, inside, note) => {
      const n = typeof v === "number" ? v : v === "thanks" ? steps.length : -1;
      const b = h("button", { type: "button", class: `lcard${lit ? (lit.includes(n) || v === "cover" ? " lit" : " dim") : ""}`, "data-node": String(v), "aria-label": `Open ${name} in Build`, onclick: () => open(v), html: `<i class="tk" data-h="${v === "thanks" ? "sage" : ""}">${SVG(icon, 15)}</i><span class="lnm"><b></b><span class="ltys"></span></span>` });
      b.querySelector("b").textContent = name;
      const box = b.querySelector(".ltys");
      if (typeof inside === "string") box.textContent = inside; else inside.forEach((t) => box.append(h("span", { html: SVG(TI(t), 15) })));
      if (note) b.querySelector(".lnm").append(h("small", { class: note[0], html: `${SVG(note[0] === "ldead" ? P.warn : P.branch, 13)}<span></span>` })), (b.querySelector("small span").textContent = note[1]);
      map.append(b);
    };
    const gap = (words, isLit) => map.append(h("div", { class: `lgap${isLit ? " lit" : lit ? " dim" : ""}` }, h("i", { html: SVG(P.arrowDown, 14) }), h("span", { text: words })));
    if (cover) { card("cover", P.play, "Welcome screen", "Everyone starts here"); gap("Everyone", !!lit); }
    const pages = steps.length ? steps : [null];
    pages.forEach((st, i) => {
      const types = questionsIn(st || src).map(iconOf);
      const own = st && ownIf(st);
      card(i, P.page, st ? stepName(st, i) : "Page 1", types.length ? types : "No questions yet", steps.length && !flowMap.reach.has(i) ? ["ldead", "Nobody gets here"] : own ? ["lown", ifWords(own)] : null);
      const rs = flowMap.rules[i] || [];
      const next = lit && lit.indexOf(i) >= 0 && lit[lit.indexOf(i) + 1] === i + 1;
      gap(flowMap.blocks.has(i) ? "Nobody goes this way" : rs.length ? "Everyone else" : "Everyone", next);
      rs.forEach((x) => wires.push({ from: i, to: x.to, words: `${x.label} ${sayRule(x)}`, lit: !!lit && lit.indexOf(i) >= 0 && lit[lit.indexOf(i) + 1] === x.to && x.name === S.ltest?.name && x.values.includes(S.ltest.value) }));
    });
    card("thanks", P.party, endKindName(), "What people see last");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lwires"); svg.setAttribute("aria-hidden", "true");
    map.append(svg);
    $("lgraph").replaceChildren(map);
    S.wires = { svg, map, list: wires, end: steps.length };
    requestAnimationFrame(drawWires);
    logicSide(steps, flowMap);
  }
  /** The rules' lines beside the pages, drawn once the cards are laid out and again when the window changes size. */
  function drawWires() {
    const w = S.wires;
    if (!w || !w.map.isConnected) return;
    w.map.querySelectorAll(".lpill").forEach((x) => x.remove());
    const at = (i) => w.map.querySelector(`[data-node="${i === w.end ? "thanks" : i}"]`);
    let floor = 0;
    const side = w.map.querySelector(".lcard").offsetWidth + SKIP_OUT + (w.list.length - 1) * SKIP_STEP + 10;
    w.svg.innerHTML = w.list.map((e, n) => {
      const f = at(e.from), t = at(e.to);
      if (!f || !t) return "";
      const x = f.offsetLeft + f.offsetWidth, y1 = f.offsetTop + f.offsetHeight / 2, y2 = t.offsetTop + t.offsetHeight / 2, out = x + SKIP_OUT + n * SKIP_STEP, q = SKIP_ROUND;
      const pill = h("span", { class: `lpill${e.lit ? " lit" : ""}`, text: e.words });
      w.map.append(pill);
      pill.style.left = `${side}px`;
      const top = Math.max(floor, (y1 + y2) / 2 - pill.offsetHeight / 2);
      pill.style.top = `${top}px`;
      floor = top + pill.offsetHeight + 8;
      return `<path class="${e.lit ? "lit" : ""}" d="M${x} ${y1}H${out - q}Q${out} ${y1} ${out} ${y1 + q}V${y2 - q}Q${out} ${y2} ${out - q} ${y2}H${x + 4}m6 -5l-6 5l6 5"/>`;
    }).join("");
  }
  listen(window, "resize", () => { if (S.logic) drawWires(); });
  /** A page's own condition, apart from the skips that rules write on it. */
  const ownIf = (st) => (st.hasAttribute("data-cl-own") ? st.getAttribute("data-cl-own") : st.getAttribute("data-cl-show-if")) || "";
  /**
   * The rules of every page (one per question and place it goes to, with all its answers), which pages a path reaches,
   * and which pages never go on to the next one. A rule to the next page is kept: the side says it changes nothing.
   */
  function logicMap(steps) {
    const rules = steps.map((st, i) => {
      const out = new Map();
      st.querySelectorAll("[data-cl-jump]").forEach((q) => {
        const c = q.matches(CONTROLS) ? q : q.querySelector(CONTROLS);
        if (!c) return;
        const name = nameIn(c), vals = answersOf(q, c);
        for (const j of readJumps(q.getAttribute("data-cl-jump"))) {
          const to = pageAt(steps, j.to);
          if (to <= i) continue;
          const key = `${name}|${j.to}`;
          if (!out.has(key)) out.set(key, { key, name, q, c, from: i, to, toId: j.to, toName: placeName(steps, to), label: questionText(q, c), values: [], all: vals });
          out.get(key).values.push(j.value);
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
        const jumped = new Set(readJumps(q.getAttribute("data-cl-jump")).filter((j) => pageAt(steps, j.to) > i + 1).map((j) => j.value));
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
  const placeName = (steps, i) => (i >= steps.length ? endKindName() : stepName(steps[i], i));
  /**
   * How a rule's answers read: "is not Wedding" when they're every answer but one, else "is Wedding or Birthday". The
   * answers are what's kept, so the two ways of saying it do the same.
   */
  const saysNot = (x) => { const kept = S.lnot?.[x.key]; return x.all.length > 1 && x.values.length === x.all.length - 1 && (kept === undefined ? x.all.length > 2 : kept); };
  const wordOf = (x, v) => x.all.find(([a]) => a === v)?.[1] || v;
  const leftOut = (x) => x.all.find(([a]) => !x.values.includes(a))?.[0] || "";
  const sayRule = (x) => (saysNot(x) ? `is not ${wordOf(x, leftOut(x))}` : `is ${x.values.map((v) => wordOf(x, v)).join(" or ")}`);
  /** The pages one tried answer goes through, by number, ending at the Thank-you page; null until one is picked. */
  function tryPath(steps, flowMap) {
    const t = S.ltest;
    if (!t || !steps.length) return null;
    const skips = flowMap.rules.flat().filter((x) => x.name === t.name && x.values.includes(t.value));
    const shown = steps.map((st, i) => i).filter((i) => {
      if (skips.some((x) => x.from < i && i < x.to)) return false;
      const own = ownIf(steps[i]);
      return !own || !new RegExp(`\\b${t.name}\\b`).test(own) || holds(own, { [t.name]: t.value });
    });
    return [...shown, steps.length];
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
    }
    commit();
  }
  /** Every choice question with a page or more after its next one, so an answer to it can skip something. */
  const ruleQs = (steps) => steps.flatMap((st, i) => (i < steps.length - 1 ? choiceQs(st).map(({ q, c }) => ({ q, c, i })) : []));
  /** The first answer with no rule yet, from the last question that could skip to `to` (a page's number). */
  function freeAnswer(steps, far) {
    for (const x of ruleQs(steps)) {
      if (far && x.i > steps.length - 3) continue;
      const used = new Set(readJumps(x.q.getAttribute("data-cl-jump")).map((j) => j.value));
      const v = answersOf(x.q, x.c).filter(([a]) => !used.has(a));
      if (v.length) return { ...x, value: v.at(-1)[0], words: v.at(-1)[1] };
    }
    return null;
  }
  /** The side of the map: every rule as a sentence, Try it, and the ready-made starts. */
  function logicSide(steps, flowMap) {
    const box = $("lbody"), side = box.parentElement, keep = side.scrollTop;
    const all = flowMap.rules.flat();
    const out = [];
    const head = h("div", { class: "sec" }, h("h3", { text: "Rules" }), why(all.length ? "A rule sends people to a different page based on an answer. When two rules fit the same person, the one that goes furthest wins." : "A rule sends people to a different page based on an answer. With no rules, everyone sees every page in order."));
    // Few pages: nothing to skip yet, so one line and the way to another page (Logic stays open on the new flow).
    if (steps.length < 2) head.append(why("This form has one page, so there's nothing to skip yet. Add a page to get started."), h("div", {}, h("button", { type: "button", class: "pill", id: "logicAddPage", html: `${SVG(P.plus, 14)}<span>Add a page</span>`, onclick: () => addPage() })));
    all.forEach((x) => head.append(ruleCard(steps, x)));
    out.push(head);
    const asked = steps.flatMap((st) => choiceQs(st));
    if (steps.length > 1 && asked.length) out.push(tryCard(steps, flowMap, asked, all));
    if (steps.length > 1) out.push(starts(steps, all));
    const some = [...steps.map((st, i) => [st, stepName(st, i), P.page, "gray", ownIf(st)]), ...questionsIn(src).map((q) => [q, fieldWords(q), TI(iconOf(q)), typeHue(iconOf(q)), q.getAttribute("data-cl-show-if")])].filter((x) => x[4]);
    if (some.length) out.push(h("div", { class: "sec" }, h("h3", { text: "Shown to some people" }), why("These have a condition of their own. Everyone else never sees them."), ...some.map(([el, name, ic, hue, cond]) => {
      const b = h("button", { type: "button", class: "addt", html: `<i class="tk" data-h="${hue}">${SVG(ic, 15)}</i><span class="tx"><span class="nm"></span><small></small></span>${SVG(P.arrow, 14)}`, onclick: () => openCond(el) });
      b.querySelector(".nm").textContent = name; b.querySelector("small").textContent = ifWords(cond);
      return b;
    })));
    box.replaceChildren(...out);
    side.scrollTop = keep;
  }
  /** A question or a page picked in Build with its condition open. */
  function openCond(el) { S.logic = false; S.folds.add("showif"); setMode("edit"); select(el.getAttribute("data-k")); }
  /** One rule: When [question] [is or is not] [answers] go to [page], then what everyone else gets. */
  function ruleCard(steps, x) {
    const put = (o) => writeRule(x, { q: x.q, c: x.c, values: x.values, toId: x.toId, ...o });
    const not = saysNot(x);
    const mark = (toId, c, v) => { const key = `${nameIn(c)}|${toId}`; S.lnot = { ...S.lnot, [key]: v }; };
    const qs = ruleQs(steps);
    const qBtn = pick(x.label, qs.map(({ q, c, i }) => [questionText(q, c), () => {
      if (c === x.c) return;
      const v0 = answersOf(q, c)[0], to = pageAt(steps, x.toId) > i ? x.toId : TO_END;
      mark(to, c, false); put({ q, c, values: v0 ? [v0[0]] : [], toId: to });
    }, c === x.c]), "Question");
    const opBtn = pick(not ? "is not" : "is", [["is", () => { if (!not) return; const v = leftOut(x); mark(x.toId, x.c, false); put({ values: v ? [v] : x.values }); }, !not], ["is not", () => { if (not) return; const v = x.values[0]; mark(x.toId, x.c, true); put({ values: x.all.map(([a]) => a).filter((a) => a !== v) }); }, not]], "Is or is not");
    const ansBtn = h("button", { type: "button", class: "dd", "aria-label": "Answers", "aria-haspopup": "menu" }, h("span", { text: not ? wordOf(x, leftOut(x)) : x.values.map((v) => wordOf(x, v)).join(" or ") }), h("span", { html: SVG(P.chev, 12) }));
    ansBtn.onclick = () => openMenu(ansBtn, x.all.map(([v, t]) => {
      const has = not ? leftOut(x) === v : x.values.includes(v);
      return h("button", { class: "mi small", role: not ? "menuitemradio" : "menuitemcheckbox", "aria-checked": String(has), text: t, onclick: () => {
        closeMenu();
        if (not) return put({ values: x.all.map(([a]) => a).filter((a) => a !== v) });
        const values = has ? x.values.filter((a) => a !== v) : [...x.values, v];
        // The last answer stays: a rule with none would be gone. Delete does that.
        if (values.length) { mark(x.toId, x.c, false); put({ values }); }
      } });
    }));
    const later = [...steps.map((st, k) => [st.id, stepName(st, k), k]).filter(([, , k]) => k > x.from), [TO_END, endKindName(), steps.length]];
    const toBtn = pick(x.toName, later.map(([id, t]) => [t, () => { mark(id, x.c, not); put({ toId: id }); }, id === x.toId]), "Go to");
    const next = placeName(steps, x.from + 1);
    const whole = x.values.length === x.all.length;
    const then = x.to === x.from + 1 ? `This changes nothing yet, since ${x.toName} is already next.` : whole ? `Every answer goes to ${x.toName}, so nobody sees ${next}.` : `Everyone else goes on to ${next}.`;
    return h("div", { class: "rule", "data-rule": x.key }, h("div", { class: "rsay" }, h("span", { text: "When" }), qBtn, opBtn, ansBtn, h("span", { text: "go to" }), toBtn),
      h("div", { class: "rfoot" }, h("p", { class: "rthen", text: then }), h("button", { type: "button", class: "ib tipleft", "aria-label": "Delete rule", "data-tip": "Delete rule", html: SVG(P.del, 15), onclick: () => writeRule(x, null) })));
  }
  /** Try it: one question's answers as buttons, and the pages the picked one goes through. */
  function tryCard(steps, flowMap, asked, all) {
    const now = asked.find(({ c }) => nameIn(c) === S.ltest?.name) || asked.find(({ c }) => nameIn(c) === all[0]?.name) || asked[0];
    if (S.ltest && nameIn(now.c) !== S.ltest.name) S.ltest = null;
    const name = nameIn(now.c), text = questionText(now.q, now.c);
    const T = h("div", { class: "sec ltest" }, lineRow(P.route, "sage", "Try it", `Pick an answer to ${text} and watch the path light up.`));
    if (asked.length > 1) T.append(pick(text, asked.map(({ q, c }) => [questionText(q, c), () => { S.ltest = { name: nameIn(c), value: answersOf(q, c)[0]?.[0] ?? "" }; logicUi(); }, c === now.c]), "Question to try"));
    T.append(h("div", { class: "chipsr", role: "group", "aria-label": text }, ...answersOf(now.q, now.c).map(([v, t]) => { const on = S.ltest?.value === v; return h("button", { type: "button", class: `ch${on ? " on" : ""}`, "aria-pressed": String(on), text: t, onclick: () => { S.ltest = on ? null : { name, value: v }; logicUi(); } }); })));
    const path = tryPath(steps, flowMap);
    if (path) T.append(h("p", { class: "trail", id: "ltest" }, ...path.flatMap((i, n) => [...(n ? [h("i", { "aria-hidden": "true", html: SVG(P.chev, 11) })] : []), h("span", { text: placeName(steps, i) })])));
    return T;
  }
  /** The three rules people want most: a click makes one with real answers, ready to change. */
  function starts(steps, all) {
    const far = freeAnswer(steps, true), near = freeAnswer(steps, false);
    const rowOf = (id, ic, hue, name, line, eg, fn) => { const b = h("button", { type: "button", class: "addt top", id, disabled: fn ? null : true, html: `<i class="tk" data-h="${hue}">${SVG(ic, 15)}</i><span class="tx"><span class="nm"></span><small></small><small class="eg"></small></span>`, onclick: fn }); b.querySelector(".nm").textContent = name; b.querySelector("small").textContent = line; b.querySelector(".eg").textContent = eg; return b; };
    const add = (x, toId) => () => { S.ltest = { name: nameIn(x.c), value: x.value }; writeRule(null, { q: x.q, c: x.c, values: [x.value], toId }); toast("Rule added. Change any part of it."); };
    const conds = questionsIn(src).filter((q) => { const st = stepsIn(src).findIndex((x) => x.contains(q)); return st >= 0 && choiceQs(src).some(({ q: other }) => other !== q && other.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING); });
    const ask = rowOf("startAsk", P.branch, "lilac", "Ask only some people a question", "Hide one question and keep the rest of the page.", conds.length ? `Example: ask ${fieldWords(conds.at(-1))} only when an earlier answer fits.` : "Add a question with choices before it first.", conds.length ? () => openMenu(ask, conds.map((q) => { const b = h("button", { class: "mi small", role: "menuitem", html: `${SVG(TI(iconOf(q)), 14)}<span class="nm"></span>`, onclick: () => { closeMenu(); openCond(q); } }); b.querySelector(".nm").textContent = fieldWords(q); return b; }), 300) : null);
    return h("div", { class: "sec" }, h("h3", { text: all.length ? "Add another rule" : "Start with one of these" }), h("div", { class: "lstarts" },
      rowOf("startSkip", P.skip, "sky", "Skip a page", "Leave out pages that don't fit someone's answer.", far ? `Example: when ${questionText(far.q, far.c)} is ${far.words}, leave out ${stepName(steps[far.i + 1], far.i + 1)}.` : steps.length < 3 ? "Add a third page first, so there's one to skip." : "Add a question with choices to an earlier page first.", far && add(far, steps[far.i + 2].id)),
      rowOf("startEnd", P.flag, "amber", "Finish early", "Send people straight to the thank-you page when the rest isn't for them.", near ? `Example: when ${questionText(near.q, near.c)} is ${near.words}, thank them and follow up yourself.` : "Add a question with choices to an earlier page first.", near && add(near, TO_END)),
      ask));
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
  // and its settings sit in the panel, like Add fields.
  const onEnding = () => S.mode === "edit" && S.view === "thanks" && !!cur && built();
  function endUi() {
    // The Thank-you page's settings are the panel while nothing on it is picked.
    if (onEnding() && panelView() === "end" && !S.logic) panel();
  }
  function renderAfter(box) {
    box = box || $("pscroll");
    const a = body().after;
    const set = (p) => { snap(); body().after = { ...a, ...p }; changed(); stepUi(); runCheck(); draw(); endUi(); };
    const seg = choice;
    const kindRow = (k, ic, hue, name, line) => { const b = h("button", { type: "button", class: "addt top", role: "radio", "aria-checked": String(a.kind === k), "aria-pressed": String(a.kind === k), onclick: () => { if (a.kind !== k) set({ kind: k }); }, html: `<i class="tk" data-h="${hue}">${SVG(ic, 15)}</i><span class="tx"><span class="nm"></span><small></small></span>${a.kind === k ? SVG(P.check, 15) : ""}` }); b.querySelector(".nm").textContent = name; b.querySelector("small").textContent = line; return b; };
    box.append(h("div", { class: "sec" }, why("People see this right after they send. It's the best moment to say what happens next, so they don't wonder if it worked."), h("div", { class: "ekinds", role: "radiogroup", "aria-label": "After they send" }, kindRow("thanks", P.msg, "sage", "Show a message", "Best for most forms"), kindRow("page", P.link, "sky", "Open a page on your site", "A price list, a video or a booking page"))));
    const c1 = h("div", { class: "sec" });
    if (a.kind === "page") { const i = h("input", { class: "in", placeholder: "https://yourcompany.com/thanks", value: a.url || "", "aria-label": "Page address", style: "height:34px" }); i.addEventListener("change", () => set({ url: i.value.trim() })); c1.append(stackRow("Page address", i)); }
    // Confetti over the thank-you once it's sent (data-cl-confetti on the thank-you, run by the form script).
    const tk = src.querySelector("[data-cl-thanks]");
    if (a.kind !== "page" && tk) {
      const said = (sel) => [...tk.querySelectorAll(sel)].find((x) => !x.closest("button,a") && leaf(x));
      // A page of its own CSS may write its heading as a plain line: with two lines or more, the first is the heading.
      const says = [...tk.querySelectorAll("p")].filter((x) => !x.closest("button,a") && leaf(x) && x.textContent.trim());
      const head = said("h1,h2,h3,h4") || (says.length > 1 ? says[0] : null), msg = says.find((x) => x !== head);
      if (head) c1.append(stackRow("Heading", textBox("Heading", head.textContent.trim(), (v) => v && (head.textContent = v))));
      if (msg) { const m = h("textarea", { class: "in area", rows: "3", "aria-label": "Message" }); m.value = msg.textContent.trim(); m.addEventListener("change", () => { const v = m.value.replace(/\s+/g, " ").trim(); if (!v) return; snap(); msg.textContent = v; commit(); }); c1.append(stackRow("Message", m)); }
      // The next step: a button on the thank-you (data-cl-cta). The live form shows it once it has a link.
      const cta = tk.querySelector("[data-cl-cta]");
      const ctaBox = (label, value, hint, write) => { const i = h("input", { class: "in", "aria-label": label, placeholder: hint, style: "height:34px" }); i.value = value; i.addEventListener("change", () => { if (write(i.value.trim()) === false) i.value = value; else { commit(); endUi(); } }); return i; };
      const newCta = (words) => { const b = document.createElement("a"); b.className = "btn"; b.setAttribute("data-cl-cta", ""); b.textContent = words; (msg || head || tk.lastElementChild)?.after(b); if (!b.parentNode) tk.append(b); return b; };
      c1.append(stackRow("Button", ctaBox("Button", cta ? cta.textContent.trim() : "", "Book a time", (v) => { if (!v && !cta) return false; snap(); if (!v) cta.remove(); else if (cta) cta.textContent = v; else newCta(v); }), "Gives people something to do next, like picking a time on your booking page. Leave it empty for no button."));
      c1.append(stackRow("Button link", ctaBox("Button link", cta?.getAttribute("href") || "", "https://yourcompany.com/book", (v) => {
        if (!v) { if (!cta) return false; snap(); cta.removeAttribute("href"); return; }
        const u = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
        if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(u)) { toast("Use a full address, like https://yourcompany.com/book"); return false; }
        snap(); (cta || newCta("Book a time")).setAttribute("href", u);
      }), "The button shows on your live form once it has a link."));
      const on = tk.hasAttribute("data-cl-confetti");
      c1.append(lineRow(P.party, "pink", "Confetti", "Falls over the message once it's sent.", h("button", { class: "sw", role: "switch", "aria-checked": String(on), "aria-label": "Show confetti", onclick: () => {
        snap();
        if (on) tk.removeAttribute("data-cl-confetti"); else tk.setAttribute("data-cl-confetti", "");
        commit(); endUi();
        if (!on) requestAnimationFrame(() => { const w = root.querySelector(".cl-root"); if (w) confetti(pageBox(w)); });
      } })));
    }
    box.append(c1);
    if (api.openSettings) box.append(h("div", { class: "sec" }, lineRow(P.email || P.msg, "sky", "Send an email too", "A copy in their inbox with your name on it. You write it once in Settings.", h("button", { type: "button", class: "pill", text: "Thank-you email", onclick: () => api.openSettings("after") }))));
    fold(box, "always", [P.route, "lilac"], "What else happens", "Tell your team, post to Slack, send the answers to a tool, start a follow-up or add people to a list.", "", (b) => b.append(alwaysCard(a, set)));
  }
  // A pill that opens a menu. Items: [label, run, checked?] or "sep".
  const menuPill = (text, items, label) => {
    const b = h("button", { class: "pill", html: `<span></span>${SVG(P.chev, 12)}`, "aria-label": label || null });
    b.firstChild.textContent = text;
    b.onclick = () => openMenu(b, items.map((x) => (x === "sep" ? h("div", { class: "msep" }) : h("button", { class: "mi small", role: "menuitemcheckbox", "aria-checked": x[2] ? "true" : null, text: x[0], onclick: () => { closeMenu(); x[1](); } }))));
    return b;
  };
  const logoImg = (domain) => (domain ? `<img class="logo" alt="" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64" loading="lazy">` : SVG(P.link, 14));

  // Always do: what every send does. Email and Slack ride on the form; Send to and Follow-ups are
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
    const card = h("div", { class: "sec" }, h("h4", { text: "What happens" }), logoPick("Notification", kinds, now, (v) => { S.notif = v; endUi(); }));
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
      list.append(menuPill("New follow-up", [["When they send it", () => follow("sent")]], "New follow-up"));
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
      const key = `${sourceHtml()}\n${body().css}\n${brandOf(cur)?.css || ""}\n${JSON.stringify(body().after)}\n${brandOf(cur)?.profile?.industry || ""}\n${JSON.stringify(body().langs)}`;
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
      const base = [...checkStudioPage({ html: sourceHtml(), after: body().after, industry: brandOf(cur)?.profile?.industry ?? null, langs: body().langs }), ...staleLangs()];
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
    snap(); body().css = css; changed();
    // In Preview only the styles change: a redraw would empty what someone is typing in.
    const st = S.mode === "preview" ? root.querySelector("style") : null;
    if (st) { st.textContent = pageCss(brandOf(cur)?.css || S.hold, css); runCheck(); } else draw();
    refresh();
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
    if (w === "after") { S.view = "thanks"; S.sel = null; S.design = false; S.adding = false; did("end"); setMode("edit"); return; }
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
    S.view = at; S.design = false; S.adding = false;
    S.sel = el?.closest("[data-k]")?.getAttribute("data-k") || null;
    draw(); panel(); endUi(); overlay();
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
    b.hidden = !cur || !built() || S.mode !== "preview";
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
    const now = [...checkStudioPage({ html: sourceHtml(), after: body().after, industry: brandOf(cur)?.profile?.industry ?? null, langs: body().langs }), ...staleLangs()];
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
    c.body.after ||= { kind: "thanks", url: "" };
    // A booking ending saved before scheduling was removed is the thank-you now.
    if (c.body.after.kind !== "page") c.body.after = { kind: "thanks", url: "", ...(c.body.after.always ? { always: c.body.after.always } : {}) };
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
    openMenu(anchor, INDUSTRIES.map((i) => h("button", { class: "mi small", role: "menuitemradio", "aria-checked": String(i.key === b.profile.industry), text: i.name, onclick: () => { closeMenu(); b.profile = { ...b.profile, industry: i.key, sector: undefined }; api.keepProfile(b.id, b.profile); brandUi(); renderLog(); runCheck(); } })), 260);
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
    openPage("brandDlg", "Switch brand", closeDialog, h("div", { class: "dlgbox" }, h("h2", { text: `Switch this form to ${b.name}` }), h("p", { class: "hint0", text: `Tia changes its look and ${old.name}'s name in its words.` }),
      h("div", { class: "acts" }, h("button", { class: "pill primary", text: "Switch", onclick: () => { closeDialog(); void switchBrand(old, b); } }), h("button", { class: "pill", text: `Keep ${old.name}`, onclick: closeDialog }))));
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
    openPage("brandDlg", "Use your own brand", brandBack, h("div", { class: "dlgbox", id: "dlgBody" }));
    dialog();
  }
  function closeDialog() { clearInterval(stageT); stageT = 0; closePage("brandDlg"); }
  /** Back from the brand's screens: to the website from "Confirm your brand", else out. A read under way finishes first. */
  function brandBack() {
    if (draft.busy && draft.step < 3) return;
    if (draft.step !== 2) return closeDialog();
    draft.step = 1; draft.err = ""; draft.el = null; dialog();
  }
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
    box.classList.add("learnbox");
    $("brandDlg").querySelector(".dlgback").disabled = !!draft.busy && draft.step < 3;
    if (learning) return learnUi(box);
    // The site they type shows beside the question, then the reading happens on it.
    const el = learnEl(box), low = el.querySelector(".llower");
    el.classList.add("ask");
    const sketch = () => { const x = hostOf(draft.url); el.querySelector(".host").textContent = x; el.querySelector(".lh1").textContent = x || api.company || ""; };
    sketch();
    low.innerHTML = "";
    const acts = h("div", { class: "acts" });
    low.append(h("h2", { text: "Enter your website" }));
    const site = h("input", { class: "in big", placeholder: "yourwebsite.com", value: draft.url, id: "dlgSite", "aria-label": "Website", autocomplete: "off" });
    const go = h("button", { class: "pill primary", type: "submit", text: "Learn", disabled: !hostOf(draft.url).includes(".") || null });
    site.addEventListener("input", () => { draft.url = site.value; draft.err = ""; go.disabled = !hostOf(draft.url).includes("."); sketch(); });
    acts.append(go);
    if (draft.browser) acts.append(h("button", { class: "pill", type: "button", text: "Read it in a browser", onclick: () => void scanNow() }));
    low.append(h("form", { class: "siteask", onsubmit: (e) => { e.preventDefault(); void readSiteNow(); } }, siteBox(site), draft.err ? h("div", { class: "err", text: draft.err }) : null, acts));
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
  function learnEl(box) {
    if (!draft.el) {
      const ln = (...w) => h("div", { class: "ln" }, ...w.map((x) => h("i", { style: `width:${x}%` })));
      draft.el = h("div", { class: "learn" },
        h("div", { class: "lstage" }, h("div", { class: "lsite", "aria-hidden": "true" },
          h("div", { class: "lbar" }, h("span", { class: "fav" }), h("span", { class: "host" })),
          h("div", { class: "lpage" },
            h("div", { class: "lnav" }, h("div", { class: "llogo" }, h("span", { class: "ph" })), h("div", { class: "links" }, h("i"), h("i"), h("i"))),
            h("div", { class: "lbody" },
              h("div", { class: "lhero" }, h("p", { class: "lh1" }), ln(92, 70, 40), h("span", { class: "lbtn", text: "Get started" })),
              h("div", { class: "lform" }, h("span", { class: "fl" }), h("span", { class: "fl" }), h("span", { class: "lbtn", text: "Send" })))),
          h("div", { class: "lscan" }),
          h("div", { class: "lcatch" }, h("i"), h("i"), h("i"), h("i")))),
        h("div", { class: "llower" }));
    }
    const el = draft.el;
    if (el.parentElement !== box) { box.innerHTML = ""; box.append(el); }
    return el;
  }
  function learnUi(box) {
    const host = hostOf(draft.look?.site || draft.url);
    const el = learnEl(box);
    el.classList.remove("ask");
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
    low.append(h("h2", { text: done ? `${name || host}'s look` : draft.step === 2 ? "Confirm your brand" : `Learning ${host}` }));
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
      low.append(h("div", { class: "acts" }, yes));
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
      low.append(h("div", { class: "acts" }, b ? h("button", { class: "pill primary", text: "Try again", onclick: () => void learnLook(b, true) }) : null, h("button", { class: "pill", text: "Close", onclick: closeDialog })));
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
      g.append(h("div", { class: "text", text: !b ? "Pick your brand or a style to start." : built() ? `Describe what to change on ${cur.name}.` : b.style ? "Describe what you want to build." : `Describe what you want to build for ${b.name}.` }));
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
    input.placeholder = !b ? (loaded ? "Pick your brand or a style to start" : "Loading brands") : !ready && b.lookErr ? "Try reading the brand again" : !ready ? `Reading ${b.name}'s look` : built() ? "Tell Tia what to change, in your own words" : "Describe the form";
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
    const brandBlock = `BRAND\n${b.style ? `[Style: ${b.name}, one of Claritia's form styles, picked by the owner. Build only with its CSS and keep the page's classes.]` : `[Brand: ${b.name} (${b.site}), confirmed. Build only with its brand CSS.]`}${b.profile ? `\n${recipeText(b.profile)}` : ""}\n<brand_css>${b.css}</brand_css>${b.logo ? "\n[The brand's logo is set; the form shows it in img[data-cl-logo].]" : "\n[No logo yet. Use img[data-cl-logo] anyway; it hides until one is added.]"}`;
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
    if (af?.closed) { try { const a = JSON.parse(af.body); if (["thanks", "page"].includes(a.kind)) { c.body.after = { kind: a.kind, url: String(a.url || ""), ...(c.body.after.always ? { always: c.body.after.always } : {}) }; changedSomething = true; } } catch {} }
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
    const [bs, cs] = await Promise.all([api.brands().catch(() => []), api.chats().catch(() => [])]);
    if (!alive) return;
    // Each brand's text colors read on its backgrounds, brands read before this rule too (readable.ts).
    brands = bs.map((b) => ({ ...b, css: b.css ? readableCssText(b.css) : b.css, lookErr: "" }));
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
    draft() { return cur && built() ? { html: sourceHtml(), css: body().css, brand: brandOf(cur)?.css || "", after: body().after, prevIds: body().ids, lang: mainLang(), langs: body().langs || {} } : null; },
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
      S.logic = true; S.design = false; S.adding = false;
      S.sel = null; overlay(); setMode("edit");
    },
  };
}
