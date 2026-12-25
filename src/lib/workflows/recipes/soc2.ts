import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, stages, tiles } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about SOC 2.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("team-meeting-around");

/** For IT and security providers: from a SOC 2 inquiry to a readiness review before the report is due. */
export const SOC2: Recipe = {
  key: "soc2-readiness",
  name: "SOC 2 preparation",
  who: "IT and security providers",
  line: "The path to a report, the first gaps to check and a readiness review",
  form: "it.soc-2-preparation-inquiry",
  stops: ["booked"],
  style: "cobalt",
  photo: PHOTO,
  emails: [
    {
      key: "path",
      subject: "SOC 2 preparation: the path to your report",
      preheader: "Four stages, and what your team does in each.",
      make: () =>
        parts(
          cover("The path to your report", { tag: "SOC 2 inquiry", lead: "Four stages, planned back from your report date.", go: "Schedule a scoping call", photo: PHOTO }),
          stages(["Scope", "Gap review", "Controls", "Audit"], 0),
          say(`${HI} thank you for the details. We are preparing a monthly plan, and scope is where it begins.`),
          items("Stages", [
            ["list", "Scope", "The systems and people the report covers", "Stage 1"],
            ["target", "Gap review", "Your controls today, against the criteria", "Stage 2"],
            ["shield", "Controls", "Policies, access and monitoring in place", "Stage 3"],
            ["page", "Audit", "Evidence collected for an independent auditor", "Stage 4"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "gaps",
      subject: "Four SOC 2 gaps to check this week",
      preheader: "Each one takes time to close, so it helps to start early.",
      make: () =>
        parts(
          mast("Gap review"),
          stages(["Scope", "Gap review", "Controls", "Audit"], 1),
          open("Four gaps", "to check first", { lead: `${HI} each one takes time to close, so it helps to start early. Your team can check them before we speak, with no new software.` }),
          tiles("This week", [
            ["key", "Access reviews", "A record of who has access to each system, checked on a schedule"],
            ["users", "Leavers", "Accounts closed on the last working day, with proof"],
            ["globe", "Suppliers", "Every vendor that handles customer data"],
            ["flag", "Incident plan", "Written, with names, and tested at least once"],
          ]),
          act("Schedule a scoping call"),
          foot(WHY),
        ),
    },
    {
      key: "readiness",
      subject: "A readiness review before your report date",
      preheader: "One session, a list of gaps and an owner for each.",
      make: () =>
        parts(
          half("Your gaps, before the auditor sees them", tallPhoto("colleagues-working-laptops"), { tag: "Readiness review", lead: "What is missing, while there is still time to fix it." }),
          say(`${HI} bring the contract or customer request that asks for the report, and we will plan around its date.`),
          card({
            bar: "Readiness review",
            status: "Open for booking",
            big: "60 minutes",
            sub: "One session",
            rows: [
              ["Who attends", "Engineering and operations leads"],
              ["What you receive", "[Readiness deliverable]"],
            ],
            go: "Schedule the readiness review",
          }),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New SOC 2 inquiry" }, { mail: "path" }, { days: 3 }, { mail: "gaps" }, { days: 5 }, { mail: "readiness" }],
  blanks: { "Readiness deliverable": "A gap list with owners and dates" },
};
