import { normalizePhone } from "./sms.js";

/** A US number that could actually ring. Mya types "0" (or a row of them)
 *  when she doesn't have one, and texting that would fail on every run. */
export function textable(phone) {
  return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(normalizePhone(phone) ?? "");
}

/**
 * Should this booking get the day-before reminder, once it's in the window?
 *
 * Online bookings must be confirmed, i.e. the deposit cleared. Ones Mya adds
 * herself never are, so for those a real phone number is enough. They also
 * have to be on a later day: she can add someone for this afternoon, and the
 * text says "tomorrow".
 */
export function canRemind(b, today) {
  if (!b.date || b.refunded || b.no_show) return false;
  if (b.confirmed) return !!b.phone;
  return !b.session_id && b.date > today && textable(b.phone);
}
