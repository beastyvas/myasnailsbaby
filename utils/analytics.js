import { track } from "@vercel/analytics";

/**
 * Custom events for Vercel Web Analytics — the booking funnel and the
 * contact links, so Mya can see where visitors turn into bookings.
 *
 * Never pass anything that identifies a client (name, phone, email, IG
 * handle). Service type and similar choices only.
 *
 * Wrapped so a failure here can never interrupt a booking. Custom events
 * show in the dashboard on Vercel Pro; on Hobby they're simply dropped.
 */
export function trackEvent(name, props) {
  try {
    track(name, props);
  } catch {
    /* analytics must never break the page */
  }
}

/** Pages whose visits aren't counted: Mya's own admin and sign-in pages. */
const UNTRACKED = ["/dashboard", "/login", "/logout"];

export function isUntrackedPath(pathname) {
  return UNTRACKED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** beforeSend for <Analytics>: drop events from untracked pages. */
export function beforeSend(event) {
  try {
    return isUntrackedPath(new URL(event.url).pathname) ? null : event;
  } catch {
    return event;
  }
}
