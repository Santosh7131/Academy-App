// Dates, times, counts and class names written the way the Android app writes them (app/lib/core/format.dart and levels.dart), so a
// tutor reads the same words on the web and on a phone.
import type { Level } from './session';

/** A space that never lets a line break (U+00A0), inside "9:58 am" and "Sat 31 Oct". Written as its code, so no editor turns it into a plain space. */
export const GLUE = String.fromCharCode(160);

export const parseTime = (v: unknown): Date | null => (v ? new Date(String(v)) : null);

/** A day written YYYY-MM-DD (a register's day, a fee's due day), at midnight on this computer. */
export function dayOf(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function time(t: Date): string {
  const h = t.getHours();
  const m = String(t.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m}${GLUE}${h < 12 ? 'am' : 'pm'}`;
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** "today", "tomorrow", "yesterday", or null for any other day. */
export function nearDay(t: Date, now = new Date()): string | null {
  if (sameDay(t, now)) return 'today';
  if (sameDay(t, addDays(now, 1))) return 'tomorrow';
  if (sameDay(t, addDays(now, -1))) return 'yesterday';
  return null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Tue 6 Oct". */
export const shortDate = (t: Date) => `${WEEKDAYS[t.getDay()]}${GLUE}${t.getDate()}${GLUE}${MONTHS[t.getMonth()]}`;

/** "Tue 6 Oct 2026". */
export const longDate = (t: Date) => `${shortDate(t)}${GLUE}${t.getFullYear()}`;

/** "Tuesday 24 November": a page's date line. */
export const fullDay = (t: Date) => `${LONG_WEEKDAYS[t.getDay()]} ${t.getDate()} ${LONG_MONTHS[t.getMonth()]}`;

/** "today", "tomorrow", "yesterday" or "Tue 6 Oct". */
export const day = (t: Date) => nearDay(t) ?? shortDate(t);

/** "today 9:00 pm", "Tue 6 Oct, 9:00 pm". */
export function when(t: Date): string {
  const near = nearDay(t);
  return near === null ? `${shortDate(t)}, ${time(t)}` : `${near} ${time(t)}`;
}

/** A start or end inside a sentence, the day always spelled out: "today, Thu 29 Oct, 6:00 pm" or "Sat 31 Oct, 6:00 pm". */
export function whenDate(t: Date): string {
  const near = nearDay(t);
  return `${near === null ? shortDate(t) : `${near}, ${shortDate(t)}`}, ${time(t)}`;
}

/** The same at the start of a line or a cell: "Today, 9:30 pm", "Thu 26 Nov, 8:00 pm". */
export function whenShort(t: Date): string {
  const near = nearDay(t);
  return near === null ? `${shortDate(t)}, ${time(t)}` : `${near[0].toUpperCase()}${near.slice(1)}, ${time(t)}`;
}

/** "45 s", "18 min", "1 h 5 min". */
export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 === 0 ? '' : ` ${m % 60} min`}`;
}

/** A countdown: "18:42" or "1:05:12". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

/** 14 -> "14", 13.5 -> "13.5". */
export const marks = (v: number | null | undefined) => (v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(1));

/** "1 paper", "7 papers". A no-break space keeps the number with its word where a line wraps (never "7" at the end of one line and "papers" on the next). */
export const count = (n: number, one: string, many = `${one}s`) => `${n}\u00a0${n === 1 ? one : many}`;

/** 0.5 -> "50%". */
export const percent = (fraction: number | null | undefined) => (fraction == null ? '–' : `${Math.round(fraction * 100)}%`);

/** How long until [t]: "3 h 10 min", "45 min", "2 days". */
export function left(t: Date, now = new Date()): string {
  const min = Math.floor((t.getTime() - now.getTime()) / 60000);
  if (min < 1) return 'under a minute';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h${min % 60 === 0 ? '' : ` ${min % 60} min`}`;
  const d = Math.floor(min / 1440);
  return `${d} day${d === 1 ? '' : 's'}`;
}

/** "just now", "12 min ago", "4:30 pm", "yesterday", "Tue 6 Oct". */
export function relative(t: Date, now = new Date()): string {
  const min = Math.floor((now.getTime() - t.getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440 && sameDay(t, now)) return time(t);
  return day(t);
}

/** Class 1 to 12 are 1 to 12; a level a tuition named itself ("NEET 2027") is 101 or more. */
export const FIRST_NAMED_LEVEL = 101;

/** 1st, 2nd, 3rd, 4th ... 11th, 12th. */
export function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** What a tuition calls a class: "Class 9", or the name it gave a level of its own. */
export function className(code: number | null | undefined, levels: Level[] = []): string {
  if (code == null) return '';
  if (code < FIRST_NAMED_LEVEL) return `Class ${code}`;
  return levels.find((l) => l.code === code)?.label ?? `Level ${code}`;
}

/** A group is a class and a subject: "10th Science", "NEET 2027 Physics". */
export const groupName = (level: number, subject: string, levels: Level[] = []) =>
  level < FIRST_NAMED_LEVEL ? `${ordinal(level)} ${subject}` : `${className(level, levels)} ${subject}`;

/** "₹500.00" from paise. */
/** "₹300" for whole rupees, "₹2.40" otherwise: prices and plan amounts. */
export const inr = (paise: number) => (paise % 100 === 0 ? `₹${(paise / 100).toLocaleString('en-IN')}` : rupees(paise));

export const rupees = (paise: number) =>`₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The first letters of a name, for an avatar: "Priya Sharma" -> "PS". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/** A date as a datetime-local field holds it, in this computer's time: "2026-11-26T21:00". */
export function toLocalInput(t: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`;
}

/** When a test closes unless the tutor says otherwise: 9 pm today, or tomorrow when that is less than 3 hours away (the server's rule). */
export function defaultClosing(now = new Date()): Date {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0);
  if (t.getTime() - now.getTime() < 3 * 3_600_000) t.setDate(t.getDate() + 1);
  return t;
}

/** A time limit to suggest for a test of [questions] questions: about 1.5 minutes each, rounded up to a usual length. */
export const suggestedLimit = (questions: number) => [20, 30, 45, 60, 90, 120, 180].find((m) => m >= Math.ceil(questions * 1.5)) ?? 180;
