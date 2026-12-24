// Days many teams post about, for Social's Calendar. Only days that fall on the same date everywhere, and Black Friday
// and Cyber Monday, which follow the fourth Thursday of November.

const FIXED: Record<string, string> = {
  "01-01": "New Year's Day",
  "02-14": "Valentine's Day",
  "03-08": "Women's Day",
  "04-22": "Earth Day",
  "05-01": "Workers' Day",
  "06-05": "Environment Day",
  "10-31": "Halloween",
  "12-24": "Christmas Eve",
  "12-25": "Christmas Day",
  "12-31": "New Year's Eve",
};
const NOVEMBER = 10;
const THURSDAY = 4;
const WEEK = 7;
const FOURTH = 3;
/** Black Friday is the day after the fourth Thursday, Cyber Monday four days after it. */
const TO_FRIDAY = 1;
const TO_MONDAY = 4;

/** The name of a "YYYY-MM-DD" day, or "" on an ordinary one. */
export function keyDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return "";
  if (m === NOVEMBER + 1 || m === NOVEMBER + 2) {
    const first = new Date(Date.UTC(y, NOVEMBER, 1)).getUTCDay();
    const thanksgiving = 1 + ((THURSDAY - first + WEEK) % WEEK) + FOURTH * WEEK;
    const at = Date.UTC(y, m - 1, d);
    if (at === Date.UTC(y, NOVEMBER, thanksgiving + TO_FRIDAY)) return "Black Friday";
    if (at === Date.UTC(y, NOVEMBER, thanksgiving + TO_MONDAY)) return "Cyber Monday";
  }
  return FIXED[day.slice("YYYY-".length)] ?? "";
}
