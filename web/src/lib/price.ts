// The price of AI reading pages, shown before the tutor starts it: Make tests' last step, and a paper with pages still to read.
// The server charges each page as it saves what AI found on it (api/src/lib/credit.ts); finding the answers costs nothing more.
import { count, dayOf, inr, shortDate } from './format';
import { planTitle, type HomeCredit, type PlanPage } from './teacher';

/** What reading [pages] costs against the credit free now (the balance less what work under way has set aside). */
export type ReadingPrice = { pages: number; pagePaise: number; price: number; free: number; short: boolean; affordable: number };

/** Null when there is nothing to show: no credit known (an older server), no pages, or pages that cost nothing. */
export function readingPrice(pages: number, c: HomeCredit | null | undefined): ReadingPrice | null {
  if (!c || pages <= 0 || !(c.page_paise > 0)) return null;
  const price = pages * c.page_paise;
  const free = Math.max(0, c.free_paise);
  return { pages, pagePaise: c.page_paise, price, free, short: free < price, affordable: Math.floor(free / c.page_paise) };
}

/** What the credit says to the price: what is left after it, or how far the credit goes when it is short. */
export function creditWords(p: ReadingPrice): string {
  if (!p.short) return `You have ${inr(p.free - p.price)} left after it.`;
  return p.affordable > 0
    ? `Your AI credit is ${inr(p.free)}, which pays for ${count(p.affordable, 'page')}.`
    : `Your AI credit is ${inr(p.free)}, not enough for a page.`;
}

/** "The page left costs ₹2.40." or "The 3 pages left cost ₹7.20.", for pages AI has still to read. */
export const leftWords = (p: ReadingPrice) =>
  p.pages === 1 ? `The page left costs ${inr(p.price)}.` : `The ${count(p.pages, 'page')} left cost ${inr(p.price)}.`;

/**
 * Where more AI comes from, in the words the server uses when it refuses work for want of it (noCreditFor in api/src/lib/plans.ts):
 * on Free, the plans on sale, or that they go on sale soon; on a plan, the day its AI comes again, and Pro when Basic can move to it.
 * [plans] says whether the plans page has something to buy. Null without the plan's facts, or with nothing to say.
 */
export function moreAi(p: PlanPage | null | undefined): { words: string; plans: boolean } | null {
  if (!p) return null;
  const sale = p.pay?.for_sale ?? [];
  if (p.plan.name === 'free') {
    return sale.length
      ? { words: `Move to ${sale.map(planTitle).join(' or ')} for AI every month.`, plans: true }
      : { words: 'Plans with AI every month go on sale soon.', plans: false };
  }
  const next = p.plan.next_month_on ? `Your plan's AI comes again on ${shortDate(dayOf(p.plan.next_month_on))}.` : null;
  const pro = p.plan.name === 'basic' && sale.includes('pro');
  const words = [next, pro ? (next ? 'Or move to Pro for more.' : 'Move to Pro for more.') : null].filter(Boolean).join(' ');
  return words ? { words, plans: pro } : null;
}
