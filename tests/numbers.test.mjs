// The Numbers tab. The traps: a missing price or missing hours must never be
// counted as zero, and a regular rebooked without a phone number must not be
// reported as a client Mya has lost.
import { buildNumbers, buildClientRhythm, visitsToCloseOut, trackingTodos, clientKey, cleanName } from "../utils/numbers.js";
import { bookingRevenue } from "../utils/money.js";
import { summarizeClient } from "../utils/clientSummary.js";
import { suite } from "./helpers/harness.mjs";

const { eq, ok, done } = suite("numbers");
const TODAY = "2027-03-31"; // a Wednesday; the window opens 2026-12-31
const A = "7025550101", B = "7025550102", C = "7025550103";
const v = (date, phone, o = {}) => ({ name: "Test", phone, date, start_time: "10:00", end_time: "12:00", duration: 2, ...o });

// ── collected beats the estimate, everywhere ──
eq("collected replaces the quote", bookingRevenue(v("2027-03-01", A, { quoted_cents: 9000, collected_cents: 11000, tip_cents: 2000 })), 11000);
eq("collected $0 (a trade) is a real answer", bookingRevenue(v("2027-03-01", A, { quoted_cents: 9000, collected_cents: 0 })), 0);
eq("client total uses it too", summarizeClient([v("2027-03-01", A, { quoted_cents: 9000, collected_cents: 11000 })], TODAY).lifetimeCents, 11000);

// ── ticket and per hour ──
const base = [
  v("2027-03-01", A, { quoted_cents: 8000 }),
  v("2027-03-15", A, { quoted_cents: 8000, collected_cents: 10000, tip_cents: 1500 }),
  v("2027-03-16", "0", { name: "Bianca" }), // no price
  v("2026-12-01", A, { quoted_cents: 50000 }), // outside the window
  v("2027-03-20", B, { quoted_cents: 9000, no_show: true }),
];
let n = buildNumbers({ bookings: base, today: TODAY });
eq("average ticket", n.ticket.average, 9000);
eq("per hour leaves unpriced hours out", n.ticket.perHour, 4500);
eq("unpriced visit is still reported", n.ticket.visits - n.ticket.priced, 1);
eq("under $50 -> price", n.ticket.verdict, "price");
eq("tips are separate", n.costs.tips, 1500);
eq("no data -> null, not 0", buildNumbers({ today: TODAY }).ticket.perHour, null);
eq("$50 is not under $50", buildNumbers({ bookings: [v("2027-03-01", A, { quoted_cents: 10000 })], today: TODAY }).ticket.verdict, "between");
eq("$70 -> hours", buildNumbers({ bookings: [v("2027-03-01", A, { quoted_cents: 14000 })], today: TODAY }).ticket.verdict, "hours");

// ── who is who ──
eq("same number typed two ways", clientKey(v("x", "(702) 555-0101")), clientKey(v("x", "+17025550101")));
eq("notes come out of names", cleanName("Bianca  No Deposit "), "bianca");
eq("phone 0 is not a number", clientKey({ name: "Megan", phone: "0" }), "name:megan");

// ── rhythm and lapsed ──
const people = [
  v("2026-12-10", A), v("2027-01-07", A), v("2027-02-04", A), // 28 days apart; last 55 days ago
  v("2026-12-01", B), v("2027-02-03", B),                     // last exactly 56 days ago
  v("2026-12-01", C, { name: "Megan Smith" }),
  v("2027-03-20", "0", { name: "megan no deposit" }),
  v("2026-06-01", "7025550104"), v("2027-04-05", "7025550104"), // old but booked
  v("2026-06-01", "0", { name: "wax" }),
];
const r = Object.fromEntries(buildClientRhythm(people, TODAY).map((c) => [c.key, c]));
eq("average gap", r["+17025550101"].avgGap, 28);
eq("55 days is not lapsed", r["+17025550101"].lapsed, false);
eq("56 days is lapsed", r["+17025550102"].lapsed, true);
eq("a regular rebooked with no number isn't called lost", r["+17025550103"].maybeActive, true);
eq("booked ahead is not lapsed", r["+17025550104"].lapsed, false);
ok("calendar holds aren't clients", !r["name:wax"]);
n = buildNumbers({ bookings: people, today: TODAY });
eq("only the real lapse is listed", n.retention.lapsed.length, 1);
eq("one visit has no gap", r["+17025550103"].avgGap, null);

const joined = buildClientRhythm([v("2027-03-01", "0", { name: "Bea" }), v("2027-03-15", A, { name: "Bea" })], TODAY);
eq("adding a number keeps the earlier visits", joined.length === 1 && joined[0].visits, 2);
const two = buildClientRhythm([v("2027-03-01", "0", { name: "Bea" }), v("2027-03-15", A, { name: "Bea" }), v("2027-03-16", B, { name: "Bea" })], TODAY);
eq("two people with that name: don't guess", two.length, 3);

// ── how full ──
const schedule = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, is_open: d === 1, start_time: "10:00:00", end_time: "14:00:00" }));
n = buildNumbers({ bookings: [v("2027-03-29", A), v("2027-03-29", B)], schedule, today: TODAY });
eq("overlapping clients are one block of time", n.fill.bookedHours, 2);
eq("13 Mondays x 4h", n.fill.openHours, 52);
ok("estimated hours are flagged", n.fill.estimatedDays === 90);
n = buildNumbers({ bookings: [v("2027-03-29", A)], schedule, openHours: [{ date: "2026-12-31", minutes: 0 }, { date: "2027-03-29", minutes: 240 }], today: TODAY });
eq("logged hours beat the weekly guess", n.fill.percent, 50);
eq("nothing estimated once logging covers it", n.fill.estimatedDays, 0);
n = buildNumbers({ bookings: [v("2027-03-30", A)], openHours: [{ date: "2026-12-31", minutes: 0 }], today: TODAY });
eq("working on a closed day is 100%, never over", n.fill.percent, 100);
const slot = (date) => ({ date, start_time: "10:00:00", end_time: "14:00:00" });
n = buildNumbers({ bookings: [v("2027-04-01", A, { start_time: "11:00", end_time: "13:00" })], availability: [slot("2027-04-01"), slot("2027-04-08")], today: TODAY });
eq("two one-hour scraps aren't an opening", n.fill.firstOpening, "2027-04-08");
eq("days out", n.fill.daysOut, 8);
eq("no calendar posted -> unknown", buildNumbers({ today: TODAY }).fill.daysOut, null);

// ── no-shows and late cancels ──
const cx = (o) => ({ appointment_date: "2027-03-10", cancelled_by: "client", hours_notice: 5, ...o });
n = buildNumbers({
  bookings: [...Array(17)].map(() => v("2027-03-01", A)).concat(v("2027-03-02", B, { no_show: true })),
  cancellations: [cx(), cx({ hours_notice: 47.9 }), cx({ hours_notice: 48 }), cx({ cancelled_by: "mya" })],
  today: TODAY,
});
eq("late = client, under 48h", n.retention.lateCancels, 2);
eq("miss rate counts every slot held", n.retention.missRate, 3 / 20);
eq("no verdict in the first month", buildNumbers({ today: "2027-01-10" }).retention.enoughData, false);

// ── supplies ──
const ex = (expense_date, amount_cents, category = "supplies") => ({ expense_date, amount_cents, category });
n = buildNumbers({ bookings: [v("2027-01-10", A, { quoted_cents: 90000 }), v("2027-03-25", A, { quoted_cents: 10000 })], expenses: [ex("2027-03-20", 2000), ex("2027-03-21", 9900, "tools")], today: TODAY });
eq("measured from when logging began", n.costs.suppliesPercent, 20);
eq("11 days isn't enough to judge", n.costs.enoughData, false);
eq("nothing logged is unknown, not 0%", buildNumbers({ bookings: base, today: TODAY }).costs.suppliesPercent, null);

// ── Mya's to-do ──
const day = "2026-12-22";
const list = [
  v("2026-12-20", A), // before tracking began
  v("2026-12-21", A), v("2026-12-21", B, { collected_cents: 0 }), v("2026-12-21", C, { no_show: true }),
  v(day, B), v(day, C, { start_time: "14:00", end_time: "16:00" }),
  v("2026-12-28", "0", { name: "Vero" }),
];
eq("only finished, unanswered visits", visitsToCloseOut(list, day, "12:30").length, 2);
const t = trackingTodos({ bookings: list, expenses: [ex("2026-12-08", 100)], today: day, nowTime: "12:30" });
eq("upcoming client with no number", t.missingNumbers.join(), "Vero");
eq("14 days is still fine", t.expensesDue, false);
eq("never logged -> due", trackingTodos({ today: day }).expensesDue, true);

done();
