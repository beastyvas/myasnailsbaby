/** Every text this site sends, in one place.
 *
 *  These were previously inline in nine route files, and the booking
 *  confirmation existed as two separate copies that had to be kept in sync by
 *  hand. Wording is the part Mya actually cares about and the part most likely
 *  to change, so it belongs somewhere she can be shown all of it at once and
 *  where a change lands everywhere it should.
 *
 *  Mya wrote most of the client texts herself. Keep her words as they are,
 *  including "MyasNailsBaby" as one word.
 *
 *  Rules that apply to all of them:
 *   · Links only to myasnailsbaby.com. That's what Textbelt approved, and
 *     utils/sms.js removes any other. If Textbelt still refuses one, the text
 *     is resent without it, so the wording has to make sense either way.
 *   · Promotional messages carry an opt-out line. Transactional ones don't
 *     need it and shouldn't waste characters on it.
 *   · Keep them under ~480 characters. Textbelt bills per 160-character
 *     segment, so a stray sentence costs real money on every send.
 */

import { DEPOSIT_CENTS } from "./pricing.js";
import { hoursUntil, prettyDate, to12h } from "./time.js";
import { studioAddressFor } from "./location.js";
import { serviceLabel } from "./pricing.js";
import { feeLabel } from "./noShow.js";
export const BRAND = "Mya's Nails Baby";
export const IG = "@myasnailsbaby";
const BOOKING_URL = "https://www.myasnailsbaby.com";
const RESCHEDULE_URL = "https://www.myasnailsbaby.com/reschedule";
const REVIEW_URL = "https://www.myasnailsbaby.com/review";
/** Matches the check in pages/api/reschedule-booking.js. */
const RESCHEDULE_CUTOFF_HOURS = 48;

export function firstName(full) {
  return String(full ?? "").trim().split(/\s+/)[0] || "love";
}

/* ─────────────────────────── to the client ─────────────────────────── */

/** Sent the moment Stripe reports payment.
 *
 *  The reschedule link goes here and not in the day-before reminder: the page
 *  refuses changes inside 48 hours, so by reminder time it's a dead end. Same
 *  reason it's left off when the appointment is already that close. */
export function bookingConfirmation({ name, date, startTime }) {
  const canMove = hoursUntil(date, startTime) > RESCHEDULE_CUTOFF_HOURS;
  return (
    `Hi beautiful! Your appointment with Mya is confirmed for ${prettyDate(date)} ` +
    `at ${to12h(startTime)} 💅\n` +
    `📍 ${studioAddressFor(date, { withUnit: true })}\n` +
    (canMove ? `Reschedule online up to 48 hours before: ${RESCHEDULE_URL}\n` : "") +
    `DM ${IG} if you need anything!\n` +
    `Reply STOP to unsubscribe.`
  );
}

/** The day before. Carries the policies so nobody is surprised at the chair —
 *  minus the deposit line for someone Mya booked without taking one. */
export function reminder24h({ name, date, startTime, deposit = true }) {
  return (
    `Hi ${firstName(name)}! Reminder from MyasNailsBaby that your appointment is tomorrow, ` +
    `${prettyDate(date)} at ${to12h(startTime)}.\n` +
    `📍 ${studioAddressFor(date, { withUnit: true })}\n\n` +
    `Please arrive on time.\n${deposit ? "Deposits are non-refundable and no extra guests please." : "No extra guests please."}\n` +
    `The front door to GlamourGainsStudioSuites is locked, so please text 702-981-8428 or ${IG} when you arrive!\n\n` +
    `DM ${IG} if anything changes!`
  );
}

/** 2–4 hours out. Short on purpose — they already know the details. */
export function reminderDayOf({ name, date, startTime }) {
  return (
    `See you today at ${to12h(startTime)}, ${firstName(name)}! 💅\n` +
    `📍 ${studioAddressFor(date, { withUnit: true })}\n` +
    `— ${BRAND}`
  );
}

/** A couple of hours after a first visit. /review forwards to Mya's Google
 *  review form: texts may only link to her own site (see utils/sms.js). Reads
 *  fine without the link too, in case Textbelt ever refuses it. */
export function reviewRequest({ name }) {
  return (
    `Hi ${firstName(name)}! It's Mya 💅 It was so nice seeing you! ` +
    `If you have a sec, I would appreciate if you left me a Google review!😉🤍 ${REVIEW_URL}\n` +
    `(Reply STOP if you'd rather not get these.)`
  );
}

/** At the fill interval. Promotional, so it carries the opt-out. */
export function rebookNudge({ name }) {
  return (
    `Hi ${firstName(name)}! It's Mya 💅 You're right about due for a fill!\n` +
    `Want me to save you a spot? DM ${IG} or book here: ${BOOKING_URL}\n` +
    `(Reply STOP if you'd rather not get these.)`
  );
}

/** Mya pressing "Text all" on the due list. They could be 4 weeks out or 20,
 *  so it doesn't say how long it's been. */
export function dueForSet({ name }) {
  return (
    `Hi ${firstName(name)}! It's Mya from MyasNailsBaby 💅 You're due for a fresh set. ` +
    `Grab your spot here: ${BOOKING_URL}\n` +
    `(Reply STOP if you'd rather not get these.)`
  );
}

/** 30 minutes after an unpaid checkout. Promotional. */
export function checkoutRecovery({ name, date, startTime }) {
  const when = date
    ? `${prettyDate(date)}${startTime ? ` at ${to12h(startTime)}` : ""}`
    : "your spot";
  return (
    `Hi ${firstName(name)}! It's Mya 💅 You picked ${when} but didn't quite finish ` +
    `checking out — that time is still open right now.\n` +
    `Finish up on the site whenever you're ready, or just DM ${IG} and I'll hold it for you.\n` +
    `(Reply STOP if you'd rather not get these.)`
  );
}

/** Two people paid for the same slot and this one lost. The most important
 *  message here: without it they believe they have an appointment. */
export function conflictRefund({ name, date, startTime }) {
  return (
    `Hi ${firstName(name)}, it's Mya — I'm so sorry. Someone booked ` +
    `${prettyDate(date)} at ${to12h(startTime)} moments before you did, and the ` +
    `payment went through before the system caught it.\n` +
    `Your $20 deposit has been refunded and should be back on your card in 5-10 ` +
    `business days. Nothing is booked for you.\n` +
    `Please grab another time on the site, or DM ${IG} and I'll sort you out personally.`
  );
}

/** A saved card was charged. States the policy they agreed to, without
 *  apology and without accusation, and leaves a door open. */
export function noShowFee({ name, date, startTime, feeCents }) {
  return (
    `Hi ${firstName(name)}, this is ${BRAND}. We missed you at your ` +
    `${prettyDate(date)} appointment at ${to12h(startTime)}, so the ` +
    `${feeLabel(feeCents)} no-show fee you agreed to at booking has been charged to your card.\n` +
    `If something came up, please DM ${IG}.`
  );
}

/** The client cancelled on themselves. refundNote explains the deposit. */
export function cancelledByClient({ name, date, startTime, refundNote = "" }) {
  return (
    `Hey ${firstName(name)}! Your nail appointment with Mya on ${prettyDate(date)} @ ` +
    `${to12h(startTime)} has been cancelled.${refundNote} DM ${IG} with any questions.`
  );
}

/** Mya cancelled from the dashboard. They must hear this or they turn up. */
export function cancelledByMya({ name, date, startTime }) {
  return (
    `Hey ${firstName(name)}! Your nail appointment with Mya on ${prettyDate(date)} @ ` +
    `${startTime} was cancelled. Please DM ${IG} if you believe this was an error!`
  );
}

/** The client moved it themselves. */
export function rescheduledByClient({ name, oldDate, oldTime, newDate, newTime }) {
  return (
    `Hi ${firstName(name)}! Your appointment with Mya has been rescheduled:\n\n` +
    `Old: ${prettyDate(oldDate)} at ${to12h(oldTime)}\n` +
    `New: ${prettyDate(newDate)} at ${to12h(newTime)}\n\n` +
    `📍 ${studioAddressFor(newDate)}\n\n` +
    `DM ${IG} with questions! 💖\n\n` +
    `Reply STOP to unsubscribe.`
  );
}

/**
 * Mya edited the booking from her dashboard. Sends the whole appointment as
 * it now stands rather than a diff, so the client has one text with
 * everything right in it — date, time, what they're getting, where.
 */
export function updatedByMya({
  name, date, startTime, service, length, artLevel, soakoff, pedicure, pedicureType, pediFrench,
}) {
  const nails = [
    service && service !== "N/A" && serviceLabel(service),
    length && length !== "N/A" && length,
    artLevel && artLevel !== "N/A" && (artLevel === "French Tips" ? "French tips" : `Art ${artLevel.toLowerCase()}`),
    soakoff && soakoff !== "none" && soakoff !== "N/A" && (soakoff === "foreign" ? "Foreign soak-off" : "Soak-off"),
  ].filter(Boolean).join(", ");
  const pedi = pedicure === "yes"
    ? `${(pedicureType || "Pedicure").replace("pedciure", "pedicure")}${pediFrench ? " + French tips" : ""}`
    : "";

  let msg = `Hi ${firstName(name)}! Mya updated your appointment. Here's what you're booked for:\n\n`;
  msg += `📅 ${prettyDate(date)} at ${to12h(startTime)}\n`;
  if (nails) msg += `💅 ${nails}\n`;
  if (pedi) msg += `🦶 ${pedi}\n`;
  msg += `📍 ${studioAddressFor(date)}\n\nDM ${IG} if anything looks off! 💖`;
  return msg;
}

/** Confirms an opt-out, and makes clear what still comes through. */
export function optOutConfirmed() {
  return (
    `${BRAND}: You're unsubscribed from offers and won't get them again. ` +
    `Appointment confirmations and reminders will still come through.`
  );
}

/* ──────────────────────────── to Mya ───────────────────────────────── */

export function ownerNewBooking({
  name, service, pedicure, pediFrench, date, startTime, quotedCents, creditAppliedCents = 0,
  depositCents = DEPOSIT_CENTS,
}) {
  // What she's owed at the chair: the estimate, less the deposit already
  // taken, less any credit from an appointment they cancelled before.
  //
  // The finished number matters more than the workings. A client with credit
  // has given her $40 — the deposit today plus the one she kept — and both
  // come off. Doing that subtraction in her head with someone in the chair is
  // exactly where a credit quietly doesn't get honoured.
  let money = "";
  if (quotedCents != null && quotedCents > 0) {
    const dollars = (c) => `$${Math.round(c / 100)}`;
    const afterDeposit = Math.max(0, quotedCents - depositCents);
    const due = Math.max(0, afterDeposit - creditAppliedCents);
    money = `\n~${dollars(quotedCents)} · ${dollars(due)} due at the visit`;
    if (creditAppliedCents > 0) {
      money += `\n(incl. ${dollars(creditAppliedCents)} credit from a cancelled appt)`;
    }
  }
  return (
    `📅 New booking — ${name || "someone"}\n` +
    `${service || "Nails"}${pedicure === "yes" ? ` + pedicure${pediFrench ? " w/ french tips" : ""}` : ""}\n` +
    `${prettyDate(date)} at ${to12h(startTime)}` + money
  );
}

export function ownerCancelled({ name, date, startTime, creditIssued }) {
  return (
    `❌ Cancelled — ${name}\n` +
    `${prettyDate(date)} at ${to12h(startTime)}\n` +
    // She keeps the $20 either way; the second half is the bit she has to
    // remember, so it says what she owes them rather than just "kept".
    (creditIssued
      ? "You keep the $20 — they have it as credit next time."
      : "Deposit kept.") +
    "\nThat slot is open again."
  );
}

export function ownerRescheduled({ name, oldDate, oldTime, newDate, newTime }) {
  return (
    `🔄 Moved — ${name}\n` +
    `Was: ${prettyDate(oldDate)} at ${to12h(oldTime)}\n` +
    `Now: ${prettyDate(newDate)} at ${to12h(newTime)}`
  );
}

export function ownerForwardedReply({ phone, text }) {
  return `Reply from ${phone}:\n"${String(text).slice(0, 200)}"`;
}
