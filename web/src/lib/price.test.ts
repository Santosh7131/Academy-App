// The reading price shown before AI reads pages: what it costs, what is left after it, and how far a short credit goes.
import { describe, expect, it } from 'vitest';
import { creditWords, leftWords, moreAi, readingPrice } from './price';
import type { HomeCredit, PlanPage } from './teacher';

const credit = (free: number, page = 240): HomeCredit => ({ balance_paise: free, free_paise: free, page_paise: page, question_paise: 60, solution_paise: 40, plan: 'free' });
// count() keeps a number and its word together with a no-break space.
const plain = (s: string) => s.replace(/ /g, ' ');

describe('readingPrice', () => {
  it('prices every page against the credit free now', () => {
    const p = readingPrice(4, credit(2000))!;
    expect(p).toMatchObject({ pages: 4, price: 960, free: 2000, short: false, affordable: 8 });
    expect(creditWords(p)).toBe('You have ₹10.40 left after it.');
  });

  it('says how far a short credit goes', () => {
    const p = readingPrice(10, credit(2000))!;
    expect(p.short).toBe(true);
    expect(plain(creditWords(p))).toBe('Your AI credit is ₹20, which pays for 8 pages.');
    expect(plain(creditWords(readingPrice(1, credit(100))!))).toBe('Your AI credit is ₹1, not enough for a page.');
  });

  it('counts exactly enough as enough', () => {
    const p = readingPrice(2, credit(480))!;
    expect(p.short).toBe(false);
    expect(creditWords(p)).toBe('You have ₹0 left after it.');
  });

  it('shows nothing without credit, pages or a page price', () => {
    expect(readingPrice(3, undefined)).toBeNull();
    expect(readingPrice(0, credit(2000))).toBeNull();
    expect(readingPrice(3, credit(2000, 0))).toBeNull();
  });

  it('names the pages left', () => {
    expect(leftWords(readingPrice(1, credit(2000))!)).toBe('The page left costs ₹2.40.');
    expect(plain(leftWords(readingPrice(3, credit(2000))!))).toBe('The 3 pages left cost ₹7.20.');
  });
});

const planPage = (name: 'free' | 'basic' | 'pro', forSale: ('basic' | 'pro')[], nextMonthOn: string | null = null) =>
  ({ plan: { name, last_day: null, lapsed: false, next_month_on: nextMonthOn }, plans: [], owner: true, pay: { open: true, here: true, where: 'both', for_sale: forSale } }) as PlanPage;

describe('moreAi', () => {
  it('on Free, names the plans on sale, or says they come soon', () => {
    expect(moreAi(planPage('free', ['basic', 'pro']))).toEqual({ words: 'Move to Basic or Pro for AI every month.', plans: true });
    expect(moreAi(planPage('free', []))).toEqual({ words: 'Plans with AI every month go on sale soon.', plans: false });
  });

  it("on a plan, says when its AI comes again, and offers Pro to Basic when it is on sale", () => {
    const basic = moreAi(planPage('basic', ['pro'], '2026-12-01'))!;
    expect(plain(basic.words)).toMatch(/^Your plan's AI comes again on .*1.*Dec.*\. Or move to Pro for more\.$/);
    expect(basic.plans).toBe(true);
    expect(moreAi(planPage('pro', ['basic', 'pro'], '2026-12-01'))!.plans).toBe(false);
    expect(moreAi(planPage('pro', [], null))).toBeNull();
  });

  it('says nothing without the plan', () => {
    expect(moreAi(undefined)).toBeNull();
  });
});
