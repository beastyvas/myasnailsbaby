import { buildClientRhythm, cleanName } from "./numbers.js";
import { normalizePhone } from "./sms.js";
import { textable } from "./reminders.js";

const SITE = "https://www.myasnailsbaby.com";
/** Online bookings from this day agreed to a privacy policy that mentions
 *  "come back" texts. Before it, the policy didn't, and one version promised
 *  promos "only with separate opt-in consent", so those clients are for Mya to
 *  text herself. */
export const PROMO_POLICY_FROM = "2026-08-05";

/** "@name", "name" or a profile link as a bare handle, or null if it can't be one. */
export function instagramHandle(raw) {
  const h = String(raw ?? "").trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/[/?].*$/, "")
    .replace(/^@+\s*/, "");
  return /^[\w.]{2,30}$/.test(h) && !/^(n\.?a\.?|none|no|null)$/i.test(h) ? h : null;
}

const firstOf = (name) => cleanName(name).split(" ")[0];

/**
 * Everyone past their fill date with nothing booked, most recent visit first.
 *
 * Used by both halves of the rebooking nudge: the automatic text, and the
 * list Mya works through on her dashboard. Hand-added appointments count, so nobody
 * who is already coming back gets asked to.
 *
 * `consented`: ticked the marketing-texts box at booking. Only they get
 * the automatic nudge.
 * `canBulk`: may be texted from the site when Mya presses the button.
 * `instagram`: their handle, for the ones who can only be messaged by hand.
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
  const handles = new Map(); // phone -> the newest usable one
  for (const b of bookings) {
    const phone = normalizePhone(b.phone);
    const handle = instagramHandle(b.instagram);
    if (phone && handle && !(String(b.created_at) <= handles.get(phone)?.at)) {
      handles.set(phone, { handle, at: String(b.created_at) });
    }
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
      instagram: handles.get(c.phone)?.handle ?? null,
      maybeActive: comingByName.has(firstOf(c.name)),
      consented: c.online?.marketing_ok === true,
      canBulk:
        c.online?.marketing_ok !== false && String(c.online?.created_at ?? "") >= PROMO_POLICY_FROM,
    }))
    .sort((a, b) => a.daysSince - b.daysSince);
}

/** What Mya sends by hand. */
export function messageFromMya({ name }) {
  const first = String(name ?? "").trim().split(/\s+/)[0] || "love";
  return (
    `Hey ${first}! It's Mya 💅 You're due for a fresh set. Want me to save you a spot? ` +
    `You can grab a time here: ${SITE}`
  );
}

/** Opens the phone's own Messages app with the text written. The "?&body="
 *  form is the one both iPhone and Android accept. */
export function textFromMya(client) {
  return `sms:${client.phone}?&body=${encodeURIComponent(messageFromMya(client))}`;
}

/** Opens a DM with them. Instagram can't be handed the message, so the
 *  dashboard copies it first. */
export function dmLink(handle) {
  return `https://ig.me/m/${handle}`;
}
