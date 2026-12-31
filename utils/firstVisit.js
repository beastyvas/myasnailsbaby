import { normalizePhone } from "./sms.js";

const happened = (b) => !b.refunded && !b.no_show && (b.confirmed || !b.session_id);
const at = (b) => `${b.date} ${b.start_time ?? ""}`;

/** Whether this was the client's first time in. `history` is every booking
 *  that could be theirs, matched here by phone. Appointments Mya added by hand
 *  count, and so does the client telling us they've been before. */
export function isFirstVisit(booking, history) {
  if (booking.returning === "yes") return false;
  const phone = normalizePhone(booking.phone);
  if (!phone) return false;
  return !history.some(
    (h) => h.id !== booking.id && happened(h) && normalizePhone(h.phone) === phone && at(h) < at(booking)
  );
}
