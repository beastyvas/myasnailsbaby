import Link from "next/link";
import Seo from "@/components/Seo";
import Site, { InstagramLink, cta, h2, textLink } from "@/components/Site";
import { CONTACT } from "@/utils/seo";
import { DEPOSIT_CENTS, formatPrice } from "@/utils/pricing";

const deposit = formatPrice(DEPOSIT_CENTS);

/** Mya's rules in plain words. /terms is the legal version: a rule changed
 *  here has to change there too, and the homepage has the short list. */
const POLICIES = [
  ["Booking", <>
    <p>Appointment only. Book at least 24 hours ahead.</p>
    <p>Prices depend on the service, length and art. Final price will be confirmed at appointment.</p>
    <p>Need a time outside my regular hours? Message me. Squeeze-ins are 50% extra.</p>
  </>],
  ["Deposit", <>
    <p>A {deposit} deposit holds your spot and comes off your total. It’s non-refundable.</p>
    <p>You pay the rest at your appointment.</p>
  </>],
  ["Rescheduling", <>
    <p><Link href="/reschedule" className={textLink}>Reschedule online</Link> up to 48 hours before, up to 2 times per booking.</p>
    <p>Less than 48 hours away? Message me <InstagramLink from="policies" />.</p>
  </>],
  ["Canceling", <>
    <p>Message me at least 48 hours before so I can give someone else the spot. Your deposit is still non-refundable.</p>
    <p>If you cancel with less than 48 hours’ notice, you may be charged up to 50% of your service.</p>
  </>],
  ["No-shows", <>
    <p>If you don’t show up or let me know, you lose your deposit and the card you booked with is charged 50% of your remaining balance.</p>
    <p>You may have to pay in full to book again.</p>
  </>],
  ["Running late", <>
    <p>You have a 5 minute grace period. Please text me your ETA at <a href={`tel:${CONTACT.phone}`} className={`${textLink} whitespace-nowrap`}>{CONTACT.phoneDisplay}</a>.</p>
    <p>After 5 minutes it’s a $10 late fee, and your service may be shortened or moved.</p>
    <p>After 15 minutes your appointment may be canceled, and fees may apply.</p>
  </>],
  ["Guests", <p>Please come alone. Only clients getting a service can be in the studio, so no kids, friends or family.</p>],
  ["Before you come", <ul className="list-disc space-y-2 pl-5">
    <li>Skip lotion, oil and hand cream.</li>
    <li>Don’t soak your nails in water for 2 hours before.</li>
    <li>Don’t pick or cut your cuticles.</li>
    <li>Don’t pick at or take off old product.</li>
  </ul>],
  ["Repairs", <>
    <p>Free within 5 days if it’s from my work. After 5 days it’s $10 per nail.</p>
    <p>This doesn’t cover accidents, normal wear or not taking care of them.</p>
  </>],
  ["Health", <>
    <p>Tell me about any allergies, sensitive skin or medical conditions before we start.</p>
    <p>If you’re sick with something contagious, please reschedule.</p>
  </>],
  ["Photos", <p>I may post photos of your nails. If you don’t want me to, just tell me.</p>],
];

export default function Policies() {
  return (
    <Site heading={<h1>Policies</h1>} intro="Please read these before you book.">
      <Seo path="/policies" title="Policies" description="Booking policies at Mya's Nails Baby in Henderson: deposits, rescheduling, canceling, late arrivals, no-shows, guests and nail repairs." />
      <div className="space-y-10">
        {POLICIES.map(([title, body]) => (
          <section key={title}>
            <h2 className={`${h2} mb-3`}>{title}</h2>
            <div className="space-y-3 text-[17px] leading-[26px]">{body}</div>
          </section>
        ))}
        <p className="text-[15px] leading-[22px] text-muted">The full legal version is in the <Link href="/terms" className={textLink}>Terms</Link>.</p>
        <Link href="/book" className={cta}>Book an appointment</Link>
      </div>
    </Site>
  );
}
