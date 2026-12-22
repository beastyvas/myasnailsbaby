import { buildClientRhythm, cleanName } from "./numbers.js";
import { normalizePhone } from "./sms.js";
import { textable } from "./reminders.js";

const SITE = "https://www.myasnailsbaby.com";
const firstOf = (name) => cleanName(name).split(" ")[0];

/**
 * Everyone past their fill date with nothing booked, most recent visit first.
 *
 * Used by both halves of the rebooking nudge: the automatic text, and the
 * list Mya texts from her own phone. Hand-added appointments count, so nobody
 * who is already coming back gets asked to.
 *
 * `consented`: they ticked the marketing box the last time they booked
 * online. Only those may get the automatic text. The other booking box covers
 * appointment texts alone, and US law wants written consent for automated
 * marketing texts.
 */
export function clientsDue({ bookings, optedOut = new Set(), dueDays, today }) {
  const people = buildClientRhythm(bookings, today);

  // Regulars get rebooked at the chair under a first name and no number.
  const comingByName = new Set(
    people
      .filter((c) => !c.phone && (c.next || (c.daysSince != null && c.daysSince < dueDays)))
      .map((c) => firstOf(c.name))
  );

  const lastOnline = new Map();
  for (const b of bookings) {
    const phone = normalizePhone(b.phone);
    if (!phone || !b.session_id || !b.confirmed) continue;
    const prev = lastOnline.get(phone);
    if (!prev || String(b.created_at) > String(prev.created_at)) lastOnline.set(phone, b);
  }

  return people
    .filter((c) => c.phone && textable(c.phone) && !c.next && c.daysSince >= dueDays && c.lastId && !optedOut.has(c.phone))
    .map((c) => ({
      bookingId: c.lastId,
      name: c.name,
      phone: c.phone,
      visits: c.visits,
      daysSince: c.daysSince,
      maybeActive: comingByName.has(firstOf(c.name)),
      consented: lastOnline.get(c.phone)?.marketing_ok === true,
    }))
    .sort((a, b) => a.daysSince - b.daysSince);
}

/** Opens the phone's own Messages app with the text written. The "?&body="
 *  form is the one both iPhone and Android accept. */
export function textFromMya({ name, phone }) {
  const first = String(name ?? "").trim().split(/\s+/)[0] || "love";
  const body =
    `Hey ${first}! It's Mya 💅 You're due for a fresh set. Want me to save you a spot? ` +
    `You can grab a time here: ${SITE}`;
  return `sms:${phone}?&body=${encodeURIComponent(body)}`;
}
