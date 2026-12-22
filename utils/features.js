/**
 * Feature switches.
 *
 * Browser-safe and dependency-free, so the dashboard, the API routes and the
 * cron engine can all read the same value.
 */

/**
 * The automatic rebooking nudge, a few weeks after a visit.
 *
 * ON. Reaches clients whose booking agreed to it (bookings.marketing_ok; the
 * text-message box names these since December 2026), and only while STOP
 * replies can be honored. Earlier clients are in the "due for a fill" list on
 * the dashboard. Mya can turn this off in Settings.
 */
export const REBOOK_NUDGE_ENABLED = true;

/**
 * The review ask a couple of hours after a visit.
 *
 * OFF until Mya's Google review link is in.
 */
export const REVIEW_ASK_ENABLED = false;

/**
 * The reactivation campaign: a discount texted to clients who drifted away.
 *
 * OFF. Turned off deliberately, not because anything is broken. Flip this to
 * `true` and the Reactivate tab, the endpoint and its settings come back.
 * Before doing that: it texts people who never agreed to marketing texts.
 */
export const GROWTH_ENABLED = false;

/**
 * The "see you today" text a few hours before, and the abandoned-checkout
 * nudge. OFF: Mya doesn't want them. The booking confirmation and the
 * day-before reminder always run.
 */
export const EXTRA_TEXTS_ENABLED = false;

/**
 * The client-facing "cancel my appointment" flow.
 *
 * OFF. Mya would rather people text her to cancel, so she can handle the
 * deposit case by case instead of the site deciding by policy. Rescheduling
 * is untouched — she likes it, it works, and it's the path she wants clients
 * using anyway.
 *
 * This also parks the deposit-credit system: a client cancellation is its
 * only trigger, so nothing writes to client_credits and applyClientCredit()
 * in the webhook finds an empty ledger. utils/credits.js and its tests stay
 * put — she said she'd think about the credit idea, and a flag is a one-line
 * flip where a rebuild is not.
 *
 * The /cancel-appointment page stays in the repo, unlinked and inert.
 */
export const CLIENT_CANCEL_ENABLED = false;

/**
 * Mya's portfolio on the public homepage.
 *
 * OFF. She doesn't want it, and it's her work and her site.
 *
 * Worth recording what this costs so the decision can be revisited with the
 * facts rather than re-argued from memory: "Myas nails baby photos" is one of
 * the searches Google itself suggests for her name, and with this off the
 * answer is nowhere on the site — a visitor has to leave for Instagram to see
 * any of her sets. Her nail photos were also the only image content the site
 * had for image search.
 *
 * The Gallery tab in her dashboard is untouched. She can keep uploading, and
 * those photos stay visible to her; they just don't render publicly. So
 * flipping this to `true` brings the section back with whatever she's posted
 * in the meantime already in it.
 */
export const PUBLIC_GALLERY_ENABLED = false;
