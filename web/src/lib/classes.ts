// A class is a group (a class and a subject) or a course. Registers (attendance) and the timetable are kept per class; this file
// says which class as the server's query and body and as the web app's own links, and words the timetable the way the phone app
// does (app/lib/core/timetable.dart, app/lib/features/teacher/attendance_screens.dart).
import { nearDay, shortDate, time } from './format';

export type ClassRef = { kind: 'group'; cls: number; subjectId: string } | { kind: 'course'; id: string };

/** The server's query for a class: course_id, or class_level and subject_id. */
export const classQuery = (r: ClassRef) => (r.kind === 'course' ? `course_id=${r.id}` : `class_level=${r.cls}&subject_id=${r.subjectId}`);

/** The server's body for a class. */
export const classBody = (r: ClassRef) => (r.kind === 'course' ? { course_id: r.id } : { class_level: r.cls, subject_id: r.subjectId });

/** The class in the web app's own links, with its name for the page's title. */
export const classParams = (r: ClassRef, name: string) =>
  `${r.kind === 'course' ? `course=${r.id}` : `class=${r.cls}&subject=${r.subjectId}`}&name=${encodeURIComponent(name)}`;

/** The class a page's address names (?class=&subject= or ?course=), or null. */
export function classFromParams(p: URLSearchParams): ClassRef | null {
  const course = p.get('course');
  if (course) return { kind: 'course', id: course };
  const cls = Number(p.get('class'));
  const subject = p.get('subject');
  return Number.isInteger(cls) && cls > 0 && subject ? { kind: 'group', cls, subjectId: subject } : null;
}

export const attendancePath = (r: ClassRef, name: string, o: { day?: string; month?: string } = {}) =>
  `/t/attendance${o.month ? '/month' : ''}?${classParams(r, name)}${o.day ? `&day=${o.day}` : ''}${o.month ? `&month=${o.month}` : ''}`;

export const timetablePath = (r: ClassRef, name: string) => `/t/timetable?${classParams(r, name)}`;

/** YYYY-MM-DD of a day on this computer. */
export const dayKey = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

/** "Today · Tue 24 Nov", or "Mon 16 Nov" for a day further away. */
export function dayTitle(t: Date): string {
  const near = nearDay(t);
  return near ? `${near[0].toUpperCase()}${near.slice(1)} · ${shortDate(t)}` : shortDate(t);
}

/** How a register stands today, on a group's or course's page. */
export type AttendanceToday = { taken: boolean; present: number; absent: number };

/** The message a parent is sent about a child who was away: the child, the class, the day and the tuition, signed by the tuition. */
export function awayMessage({ student, className, day, today, tuition }: { student: string; className: string; day: string; today: string; tuition: string }) {
  const [y, m, d] = day.split('-').map(Number);
  const date = shortDate(new Date(y, m - 1, d));
  const when = day === today ? `today, ${date}` : `on ${date}`;
  return `Dear parent, ${student} was not at ${className} ${when}. Please let us know if anything is wrong.\n\n${tuition}`;
}

// ---------------------------------------------------------------- the timetable

/** One time of a class. `weekdays` run from 1 (Monday) to 7 (Sunday); `starts_at` is "16:30". */
export type ClassTime = {
  id: string;
  weekdays: number[];
  starts_at: string;
  minutes: number;
  join_url: string | null;
  note: string | null;
};

/** As the server allows (api/src/lib/timetable.ts). */
export const MAX_TIMES_PER_CLASS = 10;

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "Every day", "Mon to Fri", "Mon to Sat", "Sat and Sun" or "Mon, Wed, Fri". */
export function daysLabel(days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return 'Every day';
  if (d.join(',') === '1,2,3,4,5') return 'Mon to Fri';
  if (d.join(',') === '1,2,3,4,5,6') return 'Mon to Sat';
  const names = d.filter((x) => x >= 1 && x <= 7).map((x) => WEEKDAY_SHORT[x - 1]);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : names.join(', ');
}

/** "4:30 pm" from "16:30" (or "16:30:00"). */
export function startLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map((x) => Number(x) || 0);
  return time(new Date(2026, 0, 1, h, m));
}

/** "45 min", "1 hr", "1 hr 30 min". */
export function lengthLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** "Mon, Wed, Fri · 4:30 pm · 1 hr". */
export const timeLine = (t: Pick<ClassTime, 'weekdays' | 'starts_at' | 'minutes'>) => `${daysLabel(t.weekdays)} · ${startLabel(t.starts_at)} · ${lengthLabel(t.minutes)}`;

/** A link a class can be joined on: https, to a real host, with no login inside it. */
export function isOpenableLink(url: string | null | undefined): boolean {
  try {
    const u = new URL(url ?? '');
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** The website a link goes to, as the Join button names it: "meet.google.com". */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/** What a group's or course's page says about its timetable. */
export function timetableLabel(times: ClassTime[]): string {
  if (!times.length) return 'Add class times';
  if (times.length === 1) return `${daysLabel(times[0].weekdays)} · ${startLabel(times[0].starts_at)}`;
  return `${times.length} class times`;
}
