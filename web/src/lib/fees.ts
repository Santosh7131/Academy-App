// Fees (api/src/routes/fees.ts): a monthly fee per student and the payments against it, each for one month. Money is whole
// paise. What the pages and messages say about a month is worked out here, the same for the tutor and the student, in the
// phone app's words (app/lib/core/fees.dart).
import { dayOf, inr, LONG_MONTHS, MONTHS, shortDate } from './format';

export type FeeStatus = 'none' | 'paid' | 'claimed' | 'unpaid';

/** One month for one student: the fee owed, what is paid and claimed, and where it stands. */
export type MonthRow = {
  month: string;
  fee: number | null;
  due_day: number | null;
  due_on: string | null;
  paid: number;
  claimed: number;
  status: FeeStatus;
  left: number;
  late: boolean;
};

/** A month still owed, oldest first, on a student's page. */
export type Owing = { month: string; left: number; status: FeeStatus; late: boolean; due_on: string | null };

/** A student's fee on their page (the owner only): the fee now, this month, and what is still owed. */
export type FeeSummary = { fee: number | null; due_day: number | null; set: boolean; month: MonthRow | null; owing: Owing[]; left: number };

const monthOf = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1);
};

/** "November 2026" from "2026-11". */
export const monthName = (ym: string) => {
  const d = monthOf(ym);
  return `${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** "Nov 2026", for a payment note. */
export const monthShort = (ym: string) => {
  const d = monthOf(ym);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** "2026-12" from "2026-11" and 1. */
export function shiftMonth(ym: string, by: number): string {
  const d = monthOf(ym);
  const m = new Date(d.getFullYear(), d.getMonth() + by, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}

/** This month on this computer, "2026-11". */
export const thisMonth = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

/** "November 2026", "October and November 2026", "December 2026 and January 2027": months oldest first. */
export function monthsList(months: string[]): string {
  if (!months.length) return '';
  if (months.length === 1) return monthName(months[0]);
  const sameYear = months.every((m) => m.slice(0, 4) === months[0].slice(0, 4));
  const names = months.map((m) => (sameYear ? LONG_MONTHS[monthOf(m).getMonth()] : monthName(m)));
  const listed = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return sameYear ? `${listed} ${months[0].slice(0, 4)}` : listed;
}

/** "Thu 5 Nov" from "2026-11-05". */
export const dueDay = (ymd: string) => shortDate(dayOf(ymd));

/** "the 5th", for "due on the 5th of each month". */
export function ordinalDay(d: number): string {
  const tens = Math.floor((d % 100) / 10);
  const s = tens === 1 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[d % 10] ?? 'th';
  return `the ${d}${s}`;
}

export type MonthTone = 'paid' | 'waiting' | 'owed' | 'late';

/**
 * What a month row says, and how it looks: "Paid ₹1,500", "₹1,000 left of ₹1,500 · was due Thu 5 Nov". `forStudent` words a
 * payment waiting to be confirmed for the student, who said they paid, rather than for the tutor, who has to confirm it.
 */
export function monthLine(m: MonthRow, forStudent = false): { text: string; tone: MonthTone } {
  const due = m.due_on ? dueDay(m.due_on) : null;
  switch (m.status) {
    case 'paid':
      return { text: `Paid ${inr(m.paid)}`, tone: 'paid' };
    case 'none':
      return { text: `Paid ${inr(m.paid)}, with no fee set`, tone: 'paid' };
    case 'claimed':
      return { text: forStudent ? `You said you paid ${inr(m.claimed)}. Waiting for your tutor` : `${inr(m.claimed)} to confirm`, tone: 'waiting' };
  }
  const fee = m.fee ?? 0;
  const owed = m.paid > 0 ? `${inr(m.left)} left of ${inr(fee)}` : `${inr(fee)} to pay`;
  if (!due) return { text: owed, tone: 'owed' };
  return m.late ? { text: `${owed} · was due ${due}`, tone: 'late' } : { text: `${owed} · due ${due}`, tone: 'owed' };
}

/** How a payment was made, as a word: "Cash", "UPI", "Other". */
export const methodName = (m: string) => ({ cash: 'Cash', upi: 'UPI' })[m as 'cash' | 'upi'] ?? 'Other';

export type Upi = { id: string; name?: string | null };

const named = (upi: Upi) => (upi.name?.trim() ? ` (${upi.name.trim()})` : '');

/** The note a UPI payment carries, so the tutor knows it in their bank's list: "Harini Venkatesh fee Nov 2026". */
export const payNote = (student: string, month: string) => `${student} fee ${monthShort(month)}`;

/** The message a tutor sends a parent about fees owed: how much, for which months, and where to pay. `owing` oldest first. */
export function feeReminder({ student, owing, upi, tuition }: { student: string; owing: Owing[]; upi: Upi | null; tuition: string }): string {
  const total = owing.reduce((n, m) => n + m.left, 0);
  let what: string;
  if (owing.length === 1) {
    const m = owing[0];
    const due = !m.due_on ? '' : m.late ? `, was due on ${dueDay(m.due_on)}` : `, is due on ${dueDay(m.due_on)}`;
    what = `${student}'s tuition fee for ${monthName(m.month)}, ${inr(total)}${due}.`;
  } else {
    what = `${student}'s tuition fees for ${monthsList(owing.map((m) => m.month))} come to ${inr(total)}.`;
  }
  const how = upi ? `You can pay by UPI to ${upi.id}${named(upi)}, or in cash at the class.` : 'You can pay at the class.';
  return `Dear parent, ${what} ${how}\n\n${tuition}`;
}

/** The message a student sends a parent so the parent can pay from their own phone. */
export const payRequest = ({ student, month, paise, upi, tuition }: { student: string; month: string; paise: number; upi: Upi; tuition: string }) =>
  `Please pay ${inr(paise)} by UPI to ${upi.id}${named(upi)}. It is ${student}'s fee for ${monthName(month)} at ${tuition}. ` +
  `Add the note "${payNote(student, month)}". Tell me once it is paid, and I will mark it in the app.`;

// ---------------------------------------------------------------- what the pages read

/** A payment: confirmed by the tutor (with a receipt number), or claimed by the student and waiting. */
export type Payment = {
  id: string;
  student_id: string | null;
  student_name: string;
  month: string;
  amount_paise: number;
  method: 'cash' | 'upi' | 'other' | string;
  paid_on: string;
  reference: string | null;
  status: 'confirmed' | 'claimed' | string;
  receipt_no: number | null;
  created_at: string;
  confirmed_at: string | null;
  confirmed_by: string | null;
};

/** A month's row for one student on the tutor's Fees page. */
export type FeeRow = MonthRow & { id: string; display_name: string; username: string; class_level: number | null; active: boolean };

/** GET /teacher/fees: one month for the whole tuition. */
export type FeeMonth = {
  month: string;
  this_month: string;
  today: string;
  upi: Upi | null;
  totals: { expected: number; collected: number; waiting: number; left: number; students: number; paid: number; unpaid: number; late: number };
  students: FeeRow[];
  others: Payment[];
  no_fee: { id: string; display_name: string; username: string; class_level: number | null }[];
  claims: Payment[];
};

/** GET /teacher/fees/students/:id: one student's fees. */
export type FeeStudent = FeeSummary & {
  student: { id: string; display_name: string; username: string; class_level: number | null; active: boolean; joined: string };
  this_month: string;
  today: string;
  upi: Upi | null;
  rates: { from_month: string; fee_paise: number; due_day: number }[];
  months: MonthRow[];
  payments: Payment[];
};

/** GET /student/fees: the student's own fees. */
export type MyFees = FeeSummary & {
  tuition: { id: string; name: string };
  this_month: string;
  today: string;
  upi: Upi | null;
  months: MonthRow[];
  payments: Payment[];
};

/** The amount as a UPI link writes it, rupees with two decimals, from whole paise: 150000 is "1500.00". */
export const upiAmount = (paise: number) => `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;

/**
 * A UPI pay link, as NPCI's UPI linking specification writes one: pa the UPI id, pn the payee's name, am the amount, cu the
 * currency and tn a note of at most 50 characters (UPI apps cut longer ones short).
 */
export const upiLink = ({ id, name, paise, note }: { id: string; name: string; paise: number; note: string }) =>
  `upi://pay?pa=${id}&pn=${encodeURIComponent(name)}&am=${upiAmount(paise)}&cu=INR&tn=${encodeURIComponent(note.slice(0, 50))}`;

/** Android's browsers hand a upi:// link to the phone's UPI apps; a computer has none. */
export const canPayHere = () => /Android/i.test(navigator.userAgent);

/** Copies text, true when the browser let it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
