import { act, band, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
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
          top("SOC 2 inquiry"),
          title("The path to your report", `${HI} thank you for the details. We are preparing a monthly plan that works back from your report date. These are its four stages.`),
          framed(PHOTO, "wide"),
          items("Stages", [
            ["list", "Scope", "The systems and people the report covers", "Stage 1"],
            ["target", "Gap review", "Your controls today, against the criteria", "Stage 2"],
            ["shield", "Controls", "Policies, access and monitoring in place", "Stage 3"],
            ["page", "Audit", "Evidence collected for an independent auditor", "Stage 4"],
          ]),
          act("Schedule a scoping call"),
          foot(WHY),
        ),
    },
    {
      key: "gaps",
      subject: "Four SOC 2 gaps to check this week",
      preheader: "Each one takes time to close, so it helps to start early.",
      make: () =>
        parts(
          band("Four gaps to check first", { left: true, lead: "Each one takes time to close, so it helps to start early." }),
          say(`${HI} your team can check these before we speak, with no new software.`),
          steps(null, [
            ["Access reviews", "A record of who has access to each system, checked on a schedule."],
            ["Leavers", "Accounts closed on the last working day, with proof."],
            ["Suppliers", "A list of every vendor that handles customer data."],
            ["Incident plan", "A written plan, with names, tested at least once."],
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
          top("Readiness review"),
          title("Your gaps, before the auditor sees them", `${HI} a readiness review shows what is missing while there is still time to fix it.`),
          details("The review", [
            ["Length", "60 minutes"],
            ["Who attends", "Engineering and operations leads"],
            ["What you receive", "[Readiness deliverable]"],
          ]),
          act("Schedule the readiness review", "Bring the contract or customer request that asks for the report."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New SOC 2 inquiry" }, { mail: "path" }, { days: 3 }, { mail: "gaps" }, { days: 5 }, { mail: "readiness" }],
  blanks: { "Readiness deliverable": "A gap list with owners and dates" },
};
