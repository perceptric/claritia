// The template gallery's own small format (docs/form-templates.md): pages of fields with show-if logic and an end
// screen. convert.ts turns a template into the app's saved form (../schema.ts), which is what gets stored and run.
import type { TemplateKind } from "./kinds.ts";

export type FieldKind =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "url"
  | "number"
  | "money"
  | "single"
  | "multi"
  | "dropdown"
  | "yes_no"
  | "agree"
  | "rating"
  | "nps"
  | "scale"
  | "ranking"
  | "matrix"
  | "date"
  | "time"
  | "date_range"
  | "name"
  | "address"
  | "file"
  | "signature"
  | "statement"
  | "hidden"
  | "calc"
  | "payment"
  // docs/diverse-forms-plan.md Part 3: products with how many of each; a table to fill in; rows people add; the times
  // that work; smileys; thumbs; a slider; a lowest and highest number; points to spread; amounts to pick; and the words
  // of an agreement.
  | "products"
  | "table"
  | "rows"
  | "times"
  | "smileys"
  | "thumbs"
  | "slider"
  | "range"
  | "points"
  | "amount"
  | "terms";

export const KINDS: { value: FieldKind; label: string; group: string }[] = [
  { value: "short_text", label: "Short text", group: "Text" },
  { value: "long_text", label: "Long text", group: "Text" },
  { value: "email", label: "Email", group: "Text" },
  { value: "phone", label: "Phone", group: "Text" },
  { value: "url", label: "Website", group: "Text" },
  { value: "number", label: "Number", group: "Text" },
  { value: "money", label: "Money", group: "Text" },
  { value: "single", label: "Single choice", group: "Choice" },
  { value: "multi", label: "Multiple choice", group: "Choice" },
  { value: "dropdown", label: "Dropdown", group: "Choice" },
  { value: "yes_no", label: "Yes or no", group: "Choice" },
  { value: "agree", label: "Checkbox", group: "Choice" },
  { value: "rating", label: "Rating", group: "Scale" },
  { value: "nps", label: "Net Promoter Score", group: "Scale" },
  { value: "scale", label: "Opinion scale", group: "Scale" },
  { value: "ranking", label: "Ranking", group: "Scale" },
  { value: "matrix", label: "Matrix", group: "Scale" },
  { value: "date", label: "Date", group: "Date" },
  { value: "time", label: "Time", group: "Date" },
  { value: "date_range", label: "Date range", group: "Date" },
  { value: "name", label: "Full name", group: "People" },
  { value: "address", label: "Address", group: "People" },
  { value: "file", label: "File upload", group: "Files" },
  { value: "signature", label: "Signature", group: "Files" },
  { value: "statement", label: "Statement", group: "Layout" },
  { value: "hidden", label: "Hidden field", group: "Layout" },
  { value: "calc", label: "Calculation", group: "Money" },
  { value: "payment", label: "Payment", group: "Money" },
  { value: "products", label: "Products", group: "Money" },
  { value: "amount", label: "Preset amounts", group: "Money" },
  { value: "table", label: "Table", group: "Rows" },
  { value: "rows", label: "Repeating rows", group: "Rows" },
  { value: "times", label: "Availability grid", group: "Date" },
  { value: "smileys", label: "Emoji scale", group: "Scale" },
  { value: "thumbs", label: "Thumbs up or down", group: "Scale" },
  { value: "slider", label: "Slider", group: "Scale" },
  { value: "range", label: "Range slider", group: "Scale" },
  { value: "points", label: "Point allocation", group: "Scale" },
  { value: "terms", label: "Agreement", group: "Layout" },
];

export const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label])) as Record<FieldKind, string>;

/** Kinds that take a list of options. */
export const CHOICE_KINDS = new Set<FieldKind>(["single", "multi", "dropdown", "ranking", "matrix", "products", "table", "times", "points"]);
/** Kinds small enough to sit two to a row; the rest always take the full width. */
export const HALF_KINDS = new Set<FieldKind>(["short_text", "email", "phone", "url", "number", "money", "date", "time", "dropdown"]);
/** Kinds that show something but take no answer. */
export const NO_ANSWER = new Set<FieldKind>(["statement", "terms", "calc", "payment"]);

/** When a field shows: compared with an earlier field's answer. */
export type Cond = {
  key: string;
  /** under and from read an age from a date of birth: `when("Date of birth", "under", 18)`. */
  op: "is" | "not" | "any" | "answered" | "empty" | "gte" | "lte" | "under" | "from";
  value?: string | number | boolean | string[];
};

/** One small question in a row people add; "choice" is answered with one of its options. */
export type RowCol = { label: string; type?: "text" | "email" | "phone" | "number" | "date" | "choice"; options?: string[] };

export type FormField = {
  key: string;
  kind: FieldKind;
  /** statement: a section's title, shown as a heading over its questions (a page's title, on one page). */
  title?: true;
  label: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  /** single, multi, dropdown, ranking, products, points; the columns of a matrix, a table or a time grid. */
  options?: string[];
  /** The rows of a matrix, a table or a time grid (its days). */
  rows?: string[];
  /** products: each one's price, in order. amount: the amounts offered. */
  prices?: number[];
  /** rows: the small questions in each row. `max` is the most rows, `add` the words on the button that adds one. */
  cols?: RowCol[];
  add?: string;
  /** terms: the agreement's clauses, numbered under its label. */
  lines?: string[];
  /** points: what the points add up to (100). */
  total?: number;
  /** slider and range: how far one step goes, and the word after the number ("hours"). */
  step?: number;
  unit?: string;
  /** Points per option, for quizzes. Same length as options. */
  points?: number[];
  /** Adds an "Other" choice with a text box. */
  other?: boolean;
  /** number, money and scale bounds; rating's star count. */
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  /** money: currency code. */
  currency?: string;
  /** file: how many files; `photo` takes a picture or a PDF only (an insurance card). */
  maxFiles?: number;
  photo?: true;
  /** Where the answer lands on the contact: a built-in (email, first_name…) or a custom field as f.<key>. */
  map?: string;
  show?: Cond;
  /** Hidden when any of these holds: a page skip, once the form is on one page (pages.ts). */
  hide?: Cond[];
  half?: boolean;
  /** calc: other answers as {key}, with + - * / ( ) min max round if; how the result shows; false keeps it out of sight. */
  formula?: string;
  format?: "number" | "money" | "percent";
  /** calc: money shown with no cents. */
  whole?: boolean;
  visible?: boolean;
  /** payment: a fixed amount, or the key of the calc to charge. */
  amount?: number;
  from?: string;
};

/**
 * Where a page goes next (docs/multipage-forms-plan.md, Step 1), on an answer from this page or one before it.
 * `to` is a page's place (0-based) past the next one; in `jumps`, the number of pages ends the form there (send now).
 */
export type PageJump = { when: Cond; to: number };

/** A page. `skip`: past pages that don't apply. `jumps`: paths by answer, checked in order before `skip`. */
export type FormPage = { title?: string; fields: FormField[]; skip?: PageJump; jumps?: PageJump[] };

export type ScoreBand = { min: number; title: string; text: string };

export type FormEnd = {
  title: string;
  text: string;
  /** Send people to this address after submitting. */
  redirect?: string;
  /** Quizzes: the score's bands, highest min first or any order. */
  score?: ScoreBand[];
};

export type FormSchema = {
  v: 1;
  title: string;
  intro?: string;
  pages: FormPage[];
  submit: string;
  end: FormEnd;
  /** A first screen with a title, a line and a Start button. */
  cover?: { title: string; text?: string; button?: string };
  /**
   * Fill in the sentence: the form's words, one sentence each, with a question's key where its answer goes:
   * "Hi, I'm {name} from {company}." A question no sentence names sits under them as usual.
   */
  say?: string[];
  /** One question at a time. */
  one?: true;
  /** "Save and finish later": a link by email that opens the form where they stopped. */
  resume?: true;
  /** After the send, a link to download a PDF copy of the answers. */
  copy?: true;
};

/** Per-form settings that aren't part of a template. */
export type FormSettings = {
  /** A style from src/lib/forms/themes.ts. */
  theme?: string;
  /** Overrides the style's button color. */
  accent?: string;
  booking_url?: string;
  /** The opt-in box's words in strict regions, and the notice elsewhere. */
  consent_text?: string;
  notice_text?: string;
  /** Turn off the consent block (forms that never lead to marketing email, like internal surveys). */
  consent_off?: boolean;
  /** What Tailor was told about the business, kept for the next run. */
  about?: string;
};

export type Industry =
  | "general"
  | "saas"
  | "agency"
  | "consulting"
  | "legal"
  | "accounting"
  | "finance"
  | "insurance"
  | "real_estate"
  | "construction"
  | "solar"
  | "healthcare"
  | "wellness"
  | "fitness"
  | "education"
  | "ecommerce"
  | "manufacturing"
  | "logistics"
  | "automotive"
  | "hospitality"
  | "events"
  | "nonprofit"
  | "hr"
  | "it"
  | "beauty"
  | "food"
  | "creative"
  | "coaching"
  | "pets"
  | "faith"
  | "sports"
  | "government"
  | "media"
  | "retail"
  | "architecture"
  | "security"
  | "agriculture"
  | "personal";

export const INDUSTRIES: { value: Industry; label: string }[] = [
  { value: "general", label: "All industries" },
  { value: "saas", label: "SaaS and software" },
  { value: "agency", label: "Agencies" },
  { value: "consulting", label: "Consulting" },
  { value: "legal", label: "Legal" },
  { value: "accounting", label: "Accounting and tax" },
  { value: "finance", label: "Financial services" },
  { value: "insurance", label: "Insurance" },
  { value: "real_estate", label: "Real estate" },
  { value: "construction", label: "Construction and home services" },
  { value: "solar", label: "Solar and energy" },
  { value: "healthcare", label: "Healthcare" },
  { value: "wellness", label: "Dental, wellness and therapy" },
  { value: "fitness", label: "Fitness" },
  { value: "beauty", label: "Beauty and salons" },
  { value: "education", label: "Education and training" },
  { value: "ecommerce", label: "Ecommerce and retail" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "logistics", label: "Logistics and transport" },
  { value: "automotive", label: "Automotive" },
  { value: "hospitality", label: "Hospitality and travel" },
  { value: "events", label: "Events" },
  { value: "nonprofit", label: "Nonprofits" },
  { value: "hr", label: "HR and recruiting" },
  { value: "it", label: "IT services" },
  { value: "food", label: "Restaurants and food" },
  { value: "creative", label: "Photography and creative" },
  { value: "coaching", label: "Coaching" },
  { value: "pets", label: "Veterinary and pets" },
  { value: "faith", label: "Faith communities" },
  { value: "sports", label: "Sports clubs" },
  { value: "government", label: "Government and public" },
  { value: "media", label: "Media and publishing" },
  { value: "retail", label: "Retail stores" },
  { value: "architecture", label: "Architecture and design" },
  { value: "security", label: "Security" },
  { value: "agriculture", label: "Agriculture" },
  { value: "personal", label: "Personal" },
];

export type UseCase = "lead" | "booking" | "survey" | "application" | "order" | "registration" | "feedback" | "quiz" | "intake" | "request";

export const USE_CASES: { value: UseCase; label: string }[] = [
  { value: "lead", label: "Lead capture" },
  { value: "booking", label: "Booking" },
  { value: "request", label: "Quote and request" },
  { value: "intake", label: "Intake" },
  { value: "application", label: "Application" },
  { value: "registration", label: "Registration" },
  { value: "survey", label: "Survey" },
  { value: "feedback", label: "Feedback" },
  { value: "quiz", label: "Quiz" },
  { value: "order", label: "Order" },
];

/** A page's name, then the key of the question it starts on (the first page starts the form). */
export type PageBreak = [name: string, from?: string];

export type FormTemplate = {
  id: string;
  version: number;
  industry: Industry;
  tags: UseCase[];
  name: string;
  /** One line for the gallery card and the public page. */
  blurb: string;
  /** Ships first (docs/form-templates.md Part 5). */
  featured?: boolean;
  /** Collects health information: stays a draft until the workspace confirms a BAA. */
  phi?: boolean;
  /** Consent block off by default (internal forms). */
  internal?: boolean;
  /** A simple form (docs/template-wave3-plan.md Part 2): one page, 3 to 6 questions, no logic, payment or welcome screen. */
  simple?: boolean;
  /** The menus set by hand (taxonomy.ts): 1 to 3 categories and teams, sub-industries, other industries it fits. */
  categories?: string[];
  teams?: string[];
  subs?: string[];
  also?: Industry[];
  /** What Use template sets up beside the form (docs/form-templates-plan.md 5.1). */
  kit?: TemplateKit;
  /** Months it's featured in (1 to 12), for the seasonal rows. */
  seasons?: number[];
  /** When it joined the catalog, yyyy-mm-dd. */
  added?: string;
  /** Made for one very specific job (docs/specific-forms.md): wears its trade's own styles. */
  job?: true;
  /** The style a form made for one job wears, when one suits it better than its industry's next in turn (themes.ts). */
  theme?: string;
  /** The kind of form, for a template that could be two (kinds.ts works out the rest). */
  kind?: TemplateKind;
  /** A one-page template's pages when it's used multi-page: each one's name, then the key of the question it starts on. */
  breaks?: PageBreak[];
  schema: FormSchema;
};

export type TemplateKit = {
  /** Workflows templates (src/lib/workflows/templates.ts) made as draft follow-ups on the new form; [] for none. */
  workflows?: string[];
};

/** Answer values, by kind. */
export type FileRef = {
  name: string;
  path: string;
  size: number;
  type: string;
};
export type Answer = string | number | boolean | string[] | Record<string, string> | FileRef[];
export type Answers = Record<string, Answer>;

export const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
