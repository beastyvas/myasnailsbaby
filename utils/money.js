/**
 * The Money tab's numbers: revenue, expenses, profit, tax set-aside.
 *
 * Pure, so the tab and the tests compute exactly the same figures.
 *
 * WHAT COUNTS AS REVENUE
 *
 * `paid` on a booking means the $20 DEPOSIT went through Stripe, not that the
 * visit was paid for (nearly every booking has it). So revenue is not "paid
 * bookings". It's every visit that has already happened, at its booked
 * estimate (`quoted_cents`, less any reactivation discount). The deposit is
 * part of that price, so it isn't added on top.
 *
 * - Once Mya closes a visit out, what she actually charged (`collected_cents`)
 *   replaces the estimate. Tips are kept separately and are never revenue here.
 * - A no-show earns the deposit she kept, plus the no-show fee if she charged it.
 * - Refunded bookings and manual calendar blocks earn nothing.
 * - Today's appointments and later ones are "booked ahead", not revenue yet.
 * - Old bookings with no saved price can't be guessed. They're counted and
 *   shown as "N visits with no price" instead of being treated as $0 sales.
 */

import { DEPOSIT_CENTS } from "./pricing.js";
import { chairTotal } from "./credits.js";

export const EXPENSE_CATEGORIES = [
  "supplies",
  "tools",
  "booth rent",
  "education",
  "marketing",
  "software",
  "other",
];

export const DEFAULT_TAX_PERCENT = 25;

/** "$1,234.50", or "$1,234" when there are no cents. Expenses aren't round. */
export function formatMoney(cents) {
  const n = Number(cents) || 0;
  const neg = n < 0;
  const abs = Math.abs(Math.round(n));
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  const rest = abs % 100;
  return `${neg ? "-" : ""}$${dollars}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

/** "12.50" → 1250. Returns NaN for anything that isn't a positive amount. */
export function dollarsToCents(input) {
  const s = String(input ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 ? cents : NaN;
}

/**
 * What one booking earned, or `null` when it has no saved price.
 * Only call this for bookings that have already happened.
 */
export function bookingRevenue(b = {}) {
  if (b.refunded || b.referral === "MANUAL BLOCK") return 0;
  if (b.no_show) {
    const kept = b.paid ? DEPOSIT_CENTS : 0;
    const fee = b.no_show_charged ? Number(b.no_show_fee_amount) || 0 : 0;
    return kept + fee;
  }
  if (b.collected_cents != null) return Number(b.collected_cents) || 0;
  const quoted = Number(b.quoted_cents);
  if (!Number.isFinite(quoted) || quoted <= 0) return null;
  return chairTotal({
    quotedCents: quoted,
    discountPercent: Number(b.discount_percent) || 0,
  }).afterDiscount;
}

/** "2026-12" → "Dec". */
function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
}

/** The `count` month keys ending at `key`, oldest first. */
function lastMonths(key, count) {
  const [y, m] = key.split("-").map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

const mk = (date) => String(date ?? "").slice(0, 7);

/**
 * @param {object}   args
 * @param {Array}    args.bookings     every booking row
 * @param {Array}    args.expenses     every expense row
 * @param {string}   args.today        YYYY-MM-DD, Vegas
 * @param {number}  [args.taxPercent]
 */
export function buildMoneyReport({ bookings = [], expenses = [], today, taxPercent = DEFAULT_TAX_PERCENT }) {
  const thisMonth = mk(today);
  const lastMonth = lastMonths(thisMonth, 2)[0];
  const year = thisMonth.slice(0, 4);
  const pct = Math.min(60, Math.max(0, Number(taxPercent) || 0));

  const months = {}; // key -> { revenue, expenses, visits, unpriced }
  const bucket = (key) =>
    (months[key] ??= { revenue: 0, expenses: 0, visits: 0, unpriced: 0 });

  let pipelineValue = 0;
  let pipelineCount = 0;
  let pipelineUnpriced = 0;

  for (const b of bookings) {
    if (!b?.date || b.referral === "MANUAL BLOCK") continue;
    if (b.date >= today) {
      if (b.refunded || b.no_show) continue;
      pipelineCount++;
      const v = bookingRevenue(b);
      if (v == null) pipelineUnpriced++;
      else pipelineValue += v;
      continue;
    }
    const m = bucket(mk(b.date));
    const v = bookingRevenue(b);
    if (!b.no_show && !b.refunded) m.visits++;
    if (v == null) m.unpriced++;
    else m.revenue += v;
  }

  const byCategory = {};
  for (const e of expenses) {
    const cents = Number(e?.amount_cents) || 0;
    if (!e?.expense_date || cents <= 0) continue;
    bucket(mk(e.expense_date)).expenses += cents;
    if (mk(e.expense_date).startsWith(year)) {
      byCategory[e.category] = (byCategory[e.category] || 0) + cents;
    }
  }

  const summarize = (key) => {
    const m = months[key] ?? { revenue: 0, expenses: 0, visits: 0, unpriced: 0 };
    const profit = m.revenue - m.expenses;
    return { ...m, profit, taxSetAside: Math.max(0, Math.round((profit * pct) / 100)) };
  };

  let ytdRevenue = 0;
  let ytdExpenses = 0;
  for (const [key, m] of Object.entries(months)) {
    if (key.startsWith(year) && key <= thisMonth) {
      ytdRevenue += m.revenue;
      ytdExpenses += m.expenses;
    }
  }
  const ytdProfit = ytdRevenue - ytdExpenses;

  return {
    taxPercent: pct,
    month: summarize(thisMonth),
    lastMonth: summarize(lastMonth),
    yearToDate: {
      revenue: ytdRevenue,
      expenses: ytdExpenses,
      profit: ytdProfit,
      taxSetAside: Math.max(0, Math.round((ytdProfit * pct) / 100)),
    },
    pipeline: { value: pipelineValue, count: pipelineCount, unpriced: pipelineUnpriced },
    monthly: lastMonths(thisMonth, 6).map((key) => {
      const m = summarize(key);
      return { month: key, label: monthLabel(key), revenue: m.revenue, expenses: m.expenses, profit: m.profit };
    }),
    byCategory: Object.entries(byCategory)
      .map(([category, cents]) => ({ category, cents }))
      .sort((a, b) => b.cents - a.cents),
  };
}
