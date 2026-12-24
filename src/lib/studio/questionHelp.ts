// What each question type is for, in one short line, and the other words people search it by (docs/forms-guided.md).
// Add a question shows the line under every type's name, and Kind of answer in the panel does too.

import { QGROUPS, type QType } from "./builder.ts";

export const QHELP: Record<QType, string> = {
  short: "A few words, like a city or a job title",
  long: "A few sentences in their own words",
  email: "Checked for typos, so you can reply",
  phone: "For the people you'd rather call",
  name: "First and last name in one box",
  company: "Where they work",
  jobtitle: "Helps you send them to the right person",
  website: "Checked to be a real address",
  social: "A LinkedIn, Instagram or X profile",
  address: "Street, city and postcode in one question",
  country: "Picked from the full list of countries",
  language: "So you can write back in the right one",
  timezone: "Handy before you suggest a call",
  birthday: "For age checks and birthday treats",
  pattern: "Text that follows a set shape, like a ZIP code",
  rich: "Long text they can make bold or put in a list",
  choice: "One pick, with every choice in view",
  checks: "As many choices as they like",
  dropdown: "One pick from a longer list",
  multiselect: "Several picks from a longer list",
  longlist: "One pick from hundreds, found by typing",
  dependent: "Its choices follow an earlier answer, like state then city",
  yesno: "The fastest question to answer",
  toggle: "One switch, on or off",
  ranking: "They put your list in order",
  matrix: "The same choices for several rows",
  likert: "How much they agree with each line",
  agree: "A box to tick for your terms",
  smsconsent: "Permission to text them, with the legal words",
  rating: "One to five stars, for feedback",
  scale: "A number from 1 to 10",
  nps: "How likely they are to recommend you, from 0 to 10",
  faces: "From a sad face to a happy one",
  thumbs: "A quick yes or no on how it went",
  semantic: "A pick between two opposites, like slow and fast",
  sum: "They share 100 points between your choices",
  number: "Guests, seats or a quantity",
  unit: "A number with kg, km or hours beside it",
  slider: "They drag to a number",
  range: "A lowest and a highest number, like a budget",
  currency: "An amount of money",
  percent: "A share out of 100",
  amount: "Ready amounts to pick from, good for donations",
  products: "A list with prices that adds up",
  payment: "They pay by card as they send the form",
  date: "Opens a calendar",
  time: "An hour and a minute",
  datetime: "A day and a time together",
  month: "A month and a year",
  daterange: "A first and a last day, for stays and trips",
  duration: "How long something takes",
  availability: "They mark the times that suit them",
  file: "A brief, a CV or a floor plan",
  image: "A picture, shown small once it's added",
  camera: "Opens the camera on a phone",
  crop: "A picture they cut to shape, like a profile photo",
  record: "They answer by voice or on video",
  signature: "They sign with a finger or the mouse",
  draw: "A sketch or a mark on a blank space",
  location: "Finds where they are, if they allow it",
  map: "They drop a pin on a map",
  quiz: "A question with one right answer",
  score: "Shows how many they got right",
  calc: "Works out a number from other answers",
  hidden: "Keeps a value nobody sees, like a campaign name",
  color: "They pick any color",
  section: "Puts a few questions in one box",
  group: "The same questions again for each person or item",
  table: "Rows and columns to fill in",
  review: "Shows their answers before they send",
  progress: "Shows how far along they are",
  heading: "A title over the next questions",
  text: "A line or two to explain something",
  divider: "A thin line between two parts",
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
