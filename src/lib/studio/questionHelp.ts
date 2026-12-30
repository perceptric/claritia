// What each question type is for, in one short line, and the other words people search it by (docs/forms-guided.md).
// Add a question shows the line under every type's name, and Kind of answer in the panel does too.

import { QGROUPS, type QType } from "./builder.ts";

export const QHELP: Record<QType, string> = {
  short: "Single-line text, such as a city or job title",
  long: "Multi-line text for longer responses",
  email: "Validates the address and flags typos",
  phone: "Phone number with country code",
  name: "First and last name in one field",
  company: "Company name",
  jobtitle: "Useful for lead routing",
  website: "Validates the URL format",
  social: "LinkedIn, Instagram or X profile URL",
  address: "Street, city and postcode in one field",
  country: "Selection from a complete country list",
  language: "Preferred language for communication",
  timezone: "Useful for scheduling calls",
  birthday: "Useful for age verification",
  pattern: "Text in a required format, such as a ZIP code",
  rich: "Long text with bold, italic and list formatting",
  choice: "Single selection with all options visible",
  checks: "Multiple selections with all options visible",
  dropdown: "Single selection from a longer list",
  multiselect: "Multiple selections from a longer list",
  tools: "The software respondents use, by logo",
  need: "A long answer Tia sorts into contact fields",
  longlist: "Single selection from a large, searchable list",
  dependent: "Options depend on an earlier answer, such as state then city",
  yesno: "A two-option question",
  toggle: "An on/off switch",
  ranking: "Respondents order the options by preference",
  matrix: "The same options across several rows",
  likert: "Agreement level for each statement",
  agree: "Checkbox for terms and conditions",
  smsconsent: "SMS consent with the required legal text",
  rating: "One to five stars",
  scale: "A score from 1 to 10",
  nps: "Likelihood to recommend, from 0 to 10",
  faces: "Satisfaction, from very unhappy to very happy",
  thumbs: "Positive or negative feedback",
  semantic: "A scale between two opposites, such as slow and fast",
  sum: "Respondents distribute 100 points across options",
  number: "A quantity, such as guests or seats",
  unit: "A number with a unit, such as kg, km or hours",
  slider: "Selects a number on a scale",
  range: "A minimum and maximum, such as a budget range",
  currency: "A monetary amount",
  percent: "A percentage from 0 to 100",
  amount: "Preset amounts, suitable for donations",
  products: "Priced products with an automatic total",
  payment: "Card payment on submission",
  date: "Date selection from a calendar",
  time: "Time selection",
  datetime: "Combined date and time selection",
  month: "Month and year selection",
  daterange: "Start and end dates",
  duration: "A length of time",
  availability: "Respondents select their available times",
  file: "Documents, images or other files",
  image: "Image with a thumbnail preview",
  camera: "Photo taken with the device camera",
  crop: "Image with cropping, such as a profile photo",
  record: "Recorded audio or video response",
  signature: "Handwritten electronic signature",
  draw: "Freehand drawing on a canvas",
  location: "Device location, with permission",
  map: "Location selected on a map",
  quiz: "A question with one correct answer",
  score: "Displays the number of correct answers",
  calc: "Calculates a value from other answers",
  hidden: "Stores a hidden value, such as a campaign name",
  color: "Color selection",
  section: "Groups related questions",
  group: "Repeats a set of questions for each person or item",
  table: "Data entry in rows and columns",
  review: "Summary of answers before submission",
  progress: "Displays completion progress",
  heading: "A title for the following questions",
  text: "Supporting text",
  divider: "A line between sections",
  video: "A YouTube, Vimeo or Loom video",
};

/** Other words for a type, so a search for "radio" or "budget" still finds it. */
const ALSO: Partial<Record<QType, string>> = {
  short: "text input single line",
  long: "paragraph message comment textarea",
  email: "mail contact",
  phone: "telephone mobile call",
  name: "first last",
  choice: "multiple choice radio single select options",
  checks: "checkboxes multiple select tick all that apply",
  dropdown: "select menu list",
  tools: "software stack apps logos crm",
  need: "long answer paragraph message ai sort use case urgency",
  yesno: "boolean yes no",
  agree: "terms privacy consent checkbox gdpr",
  rating: "stars review feedback",
  number: "quantity amount count",
  currency: "budget price money",
  range: "budget price",
  file: "upload attachment document pdf",
  image: "photo upload",
  date: "calendar day date picker",
  time: "clock time picker",
  payment: "stripe card checkout",
  text: "paragraph description words",
  heading: "title",
  hidden: "utm url",
};

const GROUP = new Map<QType, string>(QGROUPS.flatMap(([g, xs]) => xs.map(([t]) => [t, g] as [QType, string])));

/** Whether a type answers a search: every word typed is in its name, its line, its group or its other words. */
export function typeMatches(type: QType, name: string, words: string): boolean {
  const all = `${name} ${QHELP[type] ?? ""} ${GROUP.get(type) ?? ""} ${ALSO[type] ?? ""}`.toLowerCase();
  return words.toLowerCase().split(/\s+/).filter(Boolean).every((w) => all.includes(w));
}

const GROUP_HUE: Record<string, string> = {
  Contact: "sky", Text: "gray", Choices: "lilac", Ratings: "amber", "Numbers and payments": "teal", "Date and time": "orange",
  "Files and media": "cyan", Location: "rose", "Quiz and logic": "indigo", Structure: "gray", Display: "gray",
};

/** The color of a type's icon: one per group, so the same kind of question looks alike in every list. */
export const typeHue = (type: string): string => (type === "short" || type === "long" ? "gray" : (GROUP_HUE[GROUP.get(type as QType) ?? ""] ?? "gray"));
