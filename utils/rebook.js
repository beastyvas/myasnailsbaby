import { buildClientRhythm, cleanName } from "./numbers.js";
import { normalizePhone } from "./sms.js";
import { textable } from "./reminders.js";

const SITE = "https://www.myasnailsbaby.com";
/** Online bookings from this day agreed to a privacy policy that mentions
 *  "come back" texts. Before it, the policy didn't, and one version promised
 *  promos "only with separate opt-in consent", so those clients are for Mya to
 *  text herself. */
export const PROMO_POLICY_FROM = "2026-08-05";

const firstOf = (name) => cleanName(name).split(" ")[0];

/**
 * Everyone past their fill date with nothing booked, most recent visit first.
 *
 * Used by both halves of the rebooking nudge: the automatic text, and the
 * list Mya texts from her own phone. Hand-added appointments count, so nobody
 * who is already coming back gets asked to.
 *
 * `consented`: ticked the box at booking that names these texts. Only they get
 * the automatic nudge.
 * `canBulk`: may be texted from the site when Mya presses the button.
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
    .map((c) => ({ ...c, online: lastOnline.get(c.phone) }))
    .map((c) => ({
      bookingId: c.lastId,
      name: c.name,
      phone: c.phone,
      visits: c.visits,
      daysSince: c.daysSince,
      maybeActive: comingByName.has(firstOf(c.name)),
      consented: c.online?.marketing_ok === true,
      canBulk:
        c.online?.marketing_ok !== false && String(c.online?.created_at ?? "") >= PROMO_POLICY_FROM,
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
