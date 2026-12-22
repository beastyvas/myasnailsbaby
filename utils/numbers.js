/**
 * The five numbers that decide what to work on next: revenue per hour, how
 * often clients come back, how full the calendar is, who has lapsed, and what
 * supplies really cost.
 *
 * Pure, so the Numbers tab and the tests compute exactly the same figures.
 *
 * Each figure carries how much data is behind it. A number worked out from
 * two thirds of her visits, or from hours that had to be estimated, says so;
 * a missing input gives `null`, never 0.
 */

import { bookingRevenue } from "./money.js";
import { daysBetweenDates } from "./clientSummary.js";
import { normalizePhone } from "./sms.js";

export const WINDOW_DAYS = 90;
/** No visit in this long with nothing booked = lapsed. */
export const LAPSED_DAYS = 56;
/** The cancellation policy in the terms: 48 hours. */
export const LATE_CANCEL_HOURS = 48;
/** The first day visits are asked to be closed out. Earlier ones are left
 *  alone: nobody remembers what they charged in October. */
export const CLOSE_OUT_FROM = "2026-12-21";
/** Cancellations left no trace before this day, so the miss rate isn't judged
 *  until there's a month of them. */
export const CANCELS_FROM = "2026-12-22";
/** Supplies need this many days of logging before the % means anything. */
export const MIN_EXPENSE_DAYS = 28;

const addDays = (ymd, n) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const toMin = (t) => {
  const [h, m = 0] = String(t ?? "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) && String(t ?? "") !== "" ? h * 60 + m : null;
};

export function bookedMinutes(b = {}) {
  const s = toMin(b.start_time);
  const e = toMin(b.end_time);
  if (s != null && e != null && e > s) return e - s;
  return (Number(b.duration) || 0) * 60;
}

/** Calendar holds rather than people. */
const isBlock = (b) =>
  b.referral === "MANUAL BLOCK" || /^(wax|block(ed)?( off)?|off|lunch|break|closed)$/i.test(String(b.name ?? "").trim());

/** "Bianca no deposit " → "bianca". Mya puts notes in the name field. */
export function cleanName(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(no deposit|paid in full|trade|redo|pedi|x\d+)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** One key per person: their number, or their name when there isn't one. */
export function clientKey(b = {}) {
  const phone = normalizePhone(b.phone);
  if (phone) return phone;
  const name = cleanName(b.name);
  return name ? `name:${name}` : null;
}

const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Merge overlapping ranges, so two people in one slot isn't double time. */
function mergeRanges(ranges) {
  const out = [];
  for (const [s, e] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}
const sumRanges = (r) => r.reduce((n, [s, e]) => n + e - s, 0);

const rangesOn = (bookings) => {
  const byDate = {};
  for (const b of bookings) {
    const s = toMin(b.start_time);
    if (s == null) continue;
    (byDate[b.date] ??= []).push([s, s + bookedMinutes(b)]);
  }
  return byDate;
};

/** Visits that are over but have no final amount entered. Newest first. */
export function visitsToCloseOut(bookings, today, nowTime = "00:00") {
  return bookings
    .filter((b) => b.date && b.date >= CLOSE_OUT_FROM && !b.no_show && !b.refunded && !isBlock(b) && b.collected_cents == null)
    .filter((b) => {
      if (b.date < today) return true;
      const end = toMin(b.end_time) ?? toMin(b.start_time);
      return b.date === today && end != null && end <= toMin(nowTime);
    })
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.start_time).localeCompare(String(a.start_time)));
}

/** Per-person visit rhythm, most overdue logic included. */
export function buildClientRhythm(bookings, today) {
  // Once a regular's number is added to one visit, her earlier visits under
  // the same name join it, as long as only one number uses that name.
  const numbersByName = new Map();
  for (const b of bookings) {
    const phone = normalizePhone(b?.phone);
    const name = cleanName(b?.name);
    if (phone && name) numbersByName.set(name, (numbersByName.get(name) ?? new Set()).add(phone));
  }
  const personKey = (b) => {
    const same = normalizePhone(b.phone) ? null : numbersByName.get(cleanName(b.name));
    return same?.size === 1 ? [...same][0] : clientKey(b);
  };

  const people = new Map();
  for (const b of bookings) {
    if (!b?.date || b.refunded || isBlock(b)) continue;
    const key = personKey(b);
    if (!key) continue;
    const c = people.get(key) ?? { key, name: b.name, phone: key.startsWith("name:") ? null : key, dates: new Set(), ids: {}, next: null };
    if (b.date >= today) {
      if (!b.no_show && (!c.next || b.date < c.next)) c.next = b.date;
    } else if (!b.no_show) {
      c.dates.add(b.date);
      c.ids[b.date] = b.id;
    }
    people.set(key, c);
  }

  const list = [...people.values()].map(({ dates, ids, ...c }) => {
    const d = [...dates].sort();
    const last = d[d.length - 1] ?? null;
    return {
      ...c,
      visits: d.length,
      lastVisit: last,
      lastId: last ? ids[last] ?? null : null,
      daysSince: last ? daysBetweenDates(last, today) : null,
      avgGap: d.length > 1 ? Math.round(daysBetweenDates(d[0], last) / (d.length - 1)) : null,
    };
  });

  // Regulars get rebooked at the chair under just a first name and no number,
  // which makes their numbered self look lapsed. Flag those rather than
  // telling Mya she's lost someone she saw last week.
  const active = (c) => !!c.next || (c.daysSince != null && c.daysSince < LAPSED_DAYS);
  const activeFirstNames = new Set(
    list.filter((c) => !c.phone && active(c)).map((c) => cleanName(c.name).split(" ")[0])
  );
  for (const c of list) {
    c.lapsed = c.visits > 0 && !active(c);
    c.maybeActive = c.lapsed && !!c.phone && activeFirstNames.has(cleanName(c.name).split(" ")[0]);
  }
  return list;
}

export function buildNumbers({
  bookings = [], expenses = [], cancellations = [], openHours = [], schedule = [], availability = [], today,
}) {
  const from = addDays(today, -WINDOW_DAYS);
  const inWindow = (d) => d >= from && d < today;
  const real = bookings.filter((b) => b?.date && !b.refunded && !isBlock(b));
  const visits = real.filter((b) => inWindow(b.date) && !b.no_show);

  // ── 1. ticket and revenue per hour ── only visits with a price count, in
  // both the money and the hours, so a missing price can't drag it down.
  const priced = visits.filter((b) => bookingRevenue(b) != null);
  const revenue = priced.reduce((n, b) => n + bookingRevenue(b), 0);
  const pricedMin = priced.reduce((n, b) => n + bookedMinutes(b), 0);
  const perHour = pricedMin > 0 ? Math.round(revenue / (pricedMin / 60)) : null;

  // ── 2. days between visits ──
  const clients = buildClientRhythm(bookings, today);
  const gaps = clients
    .filter((c) => c.avgGap != null && c.lastVisit >= from)
    .map((c) => c.avgGap);
  const typicalGap = median(gaps);

  // ── 3. how full ──
  const logged = new Map(openHours.map((o) => [o.date, Number(o.minutes) || 0]));
  const logStart = [...logged.keys()].sort()[0] ?? null;
  const weekly = new Map(
    schedule.map((s) => [s.day_of_week, s.is_open ? Math.max(0, (toMin(s.end_time) ?? 0) - (toMin(s.start_time) ?? 0)) : 0])
  );
  const slots = {};
  for (const a of availability) {
    const s = toMin(a.start_time);
    const e = toMin(a.end_time);
    if (a.date && s != null && e > s) (slots[a.date] ??= []).push([s, e]);
  }
  const taken = rangesOn(real.filter((b) => !b.no_show || b.date < today));

  const fill = (start, days, openFor) => {
    let open = 0;
    let booked = 0;
    let estimatedDays = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(start, i);
      const b = sumRanges(mergeRanges(taken[d] ?? []));
      const { minutes, estimated } = openFor(d);
      if (estimated) estimatedDays++;
      booked += b;
      // Mya works outside her posted hours. Those hours were open by definition.
      open += Math.max(minutes, b);
    }
    return { percent: open > 0 ? Math.round((booked / open) * 100) : null, bookedHours: booked / 60, openHours: open / 60, estimatedDays };
  };
  const hoursOpen = (d) => {
    if (logged.has(d)) return { minutes: logged.get(d), estimated: false };
    if (logStart && d >= logStart) return { minutes: 0, estimated: false };
    return { minutes: weekly.get(new Date(`${d}T12:00:00Z`).getUTCDay()) ?? 0, estimated: true };
  };
  const past = weekly.size || logged.size ? fill(from, WINDOW_DAYS, hoursOpen) : null;

  // First day with two free hours in a row: what a new client would be offered.
  let firstOpening = null;
  for (const d of Object.keys(slots).filter((x) => x > today).sort()) {
    const busy = mergeRanges(taken[d] ?? []);
    const free = mergeRanges(slots[d]).some(([s, e]) => {
      let at = s;
      for (const [bs, be] of busy) {
        if (bs - at >= 120 && bs <= e) return true;
        at = Math.max(at, be);
      }
      return e - at >= 120;
    });
    if (free) { firstOpening = d; break; }
  }

  // ── 4. lapsed, no-shows, late cancels ──
  const lapsed = clients
    .filter((c) => c.lapsed && !c.maybeActive)
    .sort((a, b) => b.visits - a.visits || a.daysSince - b.daysSince);
  const maybeActive = clients.filter((c) => c.maybeActive);
  const noShows = real.filter((b) => inWindow(b.date) && b.no_show).length;
  const lateCancels = cancellations.filter(
    (c) => c.cancelled_by === "client" && c.appointment_date >= from && c.hours_notice != null &&
      Number(c.hours_notice) < LATE_CANCEL_HOURS
  ).length;
  const slotsHeld = visits.length + noShows + lateCancels;

  // ── 5. supplies and tips ──
  // Measured from the first expense logged, so the months before she started
  // logging don't make supplies look cheap.
  const firstExpense = expenses.map((e) => e.expense_date).filter(Boolean).sort()[0] ?? null;
  const supFrom = firstExpense && firstExpense > from ? firstExpense : from;
  const supplies = expenses
    .filter((e) => e.category === "supplies" && e.expense_date >= supFrom && e.expense_date <= today)
    .reduce((n, e) => n + (Number(e.amount_cents) || 0), 0);
  const supRevenue = visits.filter((b) => b.date >= supFrom).reduce((n, b) => n + (bookingRevenue(b) ?? 0), 0);
  const tipped = visits.filter((b) => b.tip_cents != null);
  const closedOut = visits.filter((b) => b.collected_cents != null);

  return {
    from,
    ticket: {
      average: priced.length ? Math.round(revenue / priced.length) : null,
      perHour,
      revenue,
      hours: pricedMin / 60,
      visits: visits.length,
      priced: priced.length,
      closedOut: closedOut.length,
      verdict: perHour == null ? null : perHour < 5000 ? "price" : perHour >= 7000 ? "hours" : "between",
    },
    rhythm: { typicalGap, people: gaps.length, clients },
    fill: {
      ...(past ?? { percent: null, bookedHours: 0, openHours: 0, estimatedDays: 0 }),
      firstOpening,
      daysOut: firstOpening ? daysBetweenDates(today, firstOpening) : null,
    },
    retention: {
      lapsed,
      lapsedRepeat: lapsed.filter((c) => c.visits > 1).length,
      maybeActive,
      noShows,
      lateCancels,
      enoughData: daysBetweenDates(CANCELS_FROM, today) >= 30,
      missRate: slotsHeld ? (noShows + lateCancels) / slotsHeld : null,
    },
    costs: {
      firstExpense,
      daysLogged: firstExpense ? daysBetweenDates(supFrom, today) : 0,
      supplies,
      suppliesPercent: firstExpense && supRevenue > 0 ? Math.round((supplies / supRevenue) * 100) : null,
      enoughData: !!firstExpense && daysBetweenDates(supFrom, today) >= MIN_EXPENSE_DAYS,
      tips: tipped.reduce((n, b) => n + Number(b.tip_cents), 0),
      tippedVisits: tipped.length,
    },
  };
}

/** What Mya still needs to write down. Empty when she's caught up. */
export function trackingTodos({ bookings = [], expenses = [], today, nowTime }) {
  const close = visitsToCloseOut(bookings, today, nowTime);
  const noNumber = new Map();
  for (const b of bookings) {
    if (!b?.date || b.date < today || b.no_show || b.refunded || isBlock(b) || normalizePhone(b.phone)) continue;
    noNumber.set(clientKey(b) ?? b.id, b.name);
  }
  const lastExpense = expenses.map((e) => e.expense_date).filter(Boolean).sort().pop() ?? null;
  const expenseAge = lastExpense ? daysBetweenDates(lastExpense, today) : null;
  return {
    closeOut: close,
    missingNumbers: [...noNumber.values()],
    expensesDue: expenseAge == null || expenseAge > 14,
    lastExpense,
  };
}
