// The Money tab's numbers. The trap this guards: `paid` means the deposit was
// paid, not the visit, so revenue must come from visits that happened.
import {
  buildMoneyReport, bookingRevenue, formatMoney, dollarsToCents,
} from "../utils/money.js";
import { suite } from "./helpers/harness.mjs";

const h = suite("money");
const eq = (g, w, what) => h.eq(what, g, w);

const TODAY = "2026-12-09";

// ── single bookings ──
eq(bookingRevenue({ quoted_cents: 9500, paid: true }), 9500, "visit counts at its full estimate; the deposit is part of it");
eq(bookingRevenue({ quoted_cents: 9500, paid: false }), 9500, "unpaid-deposit visit still earned its price");
eq(bookingRevenue({ quoted_cents: 10000, discount_percent: 20 }), 8000, "reactivation discount comes off");
eq(bookingRevenue({ quoted_cents: null, paid: true }), null, "no saved price -> null, never $0");
eq(bookingRevenue({ quoted_cents: 9500, no_show: true, paid: true }), 2000, "no-show without fee: kept the $20 deposit");
eq(bookingRevenue({ quoted_cents: 9500, no_show: true, paid: true, no_show_charged: true, no_show_fee_amount: 3750 }), 5750, "no-show with fee: deposit + fee");
eq(bookingRevenue({ quoted_cents: 9500, refunded: true }), 0, "refunded earns nothing");
eq(bookingRevenue({ quoted_cents: 9500, referral: "MANUAL BLOCK" }), 0, "calendar block earns nothing");

// ── formatting / parsing ──
eq(formatMoney(123450), "$1,234.50", "cents kept");
eq(formatMoney(5000), "$50", "round dollars have no .00");
eq(formatMoney(-1999), "-$19.99", "negative profit");
eq(dollarsToCents("12.5"), 1250, "12.5 -> 1250");
eq(dollarsToCents("$1,020.99"), 102099, "strips $ and commas");
h.ok("rejects 0", Number.isNaN(dollarsToCents("0")));
h.ok("rejects text", Number.isNaN(dollarsToCents("abc")));
h.ok("rejects 3 decimals", Number.isNaN(dollarsToCents("1.234")));

// ── the report ──
const bookings = [
  { date: "2026-12-02", quoted_cents: 9500, paid: true },                     // Dec visit
  { date: "2026-12-03", quoted_cents: null, paid: true },                     // Dec, unpriced
  { date: "2026-12-04", quoted_cents: 8000, no_show: true, paid: true, no_show_charged: true, no_show_fee_amount: 3000 },
  { date: "2026-12-09", quoted_cents: 7000, paid: true },                     // today -> booked ahead
  { date: "2026-12-20", quoted_cents: 6000, paid: true },                     // future
  { date: "2026-12-21", referral: "MANUAL BLOCK" },                            // ignored
  { date: "2026-11-15", quoted_cents: 10000, paid: true },                    // Nov
  { date: "2025-12-15", quoted_cents: 99900, paid: true },                    // last year: not YTD
];
const expenses = [
  { expense_date: "2026-12-01", category: "supplies", amount_cents: 4250 },
  { expense_date: "2026-12-05", category: "booth rent", amount_cents: 20000 },
  { expense_date: "2026-11-02", category: "supplies", amount_cents: 1000 },
];
const r = buildMoneyReport({ bookings, expenses, today: TODAY, taxPercent: 25 });

eq(r.month.revenue, 9500 + 5000, "Dec revenue: one visit + no-show deposit and fee");
eq(r.month.unpriced, 1, "Dec unpriced visit is counted, not guessed");
eq(r.month.visits, 2, "Dec visits exclude the no-show");
eq(r.month.expenses, 24250, "Dec expenses");
eq(r.month.profit, 14500 - 24250, "Dec profit can go negative");
eq(r.month.taxSetAside, 0, "no tax set-aside on a loss");
eq(r.lastMonth.revenue, 10000, "Nov revenue");
eq(r.lastMonth.profit, 9000, "Nov profit");
eq(r.pipeline.count, 2, "today + future are booked ahead; the block is not");
eq(r.pipeline.value, 13000, "booked-ahead value");
eq(r.yearToDate.revenue, 24500, "YTD skips last year");
eq(r.yearToDate.expenses, 25250, "YTD expenses");
eq(r.yearToDate.taxSetAside, 0, "YTD loss -> nothing to set aside");
eq(r.monthly.length, 6, "six months on the chart");
eq(r.monthly[5].month, "2026-12", "chart ends this month");
eq(r.monthly[0].month, "2026-07", "chart starts five months back");
eq(r.byCategory[0].category, "booth rent", "biggest category first");
eq(r.byCategory.find((c) => c.category === "supplies").cents, 5250, "supplies this year");

const profitable = buildMoneyReport({
  bookings: [{ date: "2026-12-01", quoted_cents: 100000 }],
  expenses: [{ expense_date: "2026-12-01", category: "supplies", amount_cents: 20000 }],
  today: TODAY,
  taxPercent: 25,
});
eq(profitable.month.taxSetAside, 20000, "25% of $800 profit = $200");

const january = buildMoneyReport({ bookings: [], expenses: [], today: "2027-01-03" });
eq(january.lastMonth.revenue, 0, "empty data is fine");
eq(january.monthly[0].month, "2026-08", "chart crosses the year boundary");

h.done();
