import Seo from "@/components/Seo";
import { studioFor, studioPostal } from "@/utils/location";
import { vegasParts } from "@/utils/time";
import Site from "@/components/Site";

const heading = "mb-3 font-gabarito text-[22px] leading-7 font-semibold";

/** Today's Vegas date, so the address switches to the new studio on move
 *  day. Regenerated hourly — the page stays static and fast, and the switch
 *  needs no deploy. */
export async function getStaticProps() {
  return { props: { today: vegasParts().date }, revalidate: 3600 };
}

export default function TermsOfService({ today = "" }) {
  const studio = studioFor(today);
  return (
    <Site heading={<h1>Terms of Service</h1>} intro="Last updated December 25, 2026" link={["/", "Home"]}>
      <Seo path="/terms" title="Terms of Service" description="Booking terms for Mya's Nails Baby — deposits, cancellation and rescheduling windows, late arrivals, and no-show fees." />

      <div className="space-y-10 text-[16px] leading-[26px] text-[#44403c]">
          {[
            {
              title: "1. Agreement to Terms",
              content: 'By accessing and booking services through MyasNailsBaby ("we," "us," or "our"), you agree to be bound by these Terms of Service. If you do not agree with any part of these terms, please do not use our services.',
            },
          ].map(({ title, content }) => (
            <section key={title}>
              <h2 className={heading}>{title}</h2>
              <p>{content}</p>
            </section>
          ))}

          <section>
            <h2 className={heading}>2. Services</h2>
            <p className="mb-3">MyasNailsBaby provides professional nail care services including but not limited to:</p>
            <ul className="list-disc space-y-1 pl-5 mb-3">
              <li>Gel-X applications</li>
              <li>Acrylic nail services</li>
              <li>Gel manicures and pedicures</li>
              <li>Hard gel applications</li>
              <li>Builder gel manicures</li>
              <li>Nail art and custom designs</li>
            </ul>
            <p>All services are provided at our studio: {studio.name ? `${studio.name}, ` : ""}{studioPostal(studio)}.</p>
          </section>

          <section>
            <h2 className={heading}>3. Booking and Appointments</h2>
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-ink mb-1">3.1 Online Booking</h3>
                <p>Appointments may be booked through our website. By submitting a booking request, you agree to provide accurate and complete information, including your full name, phone number, and Instagram handle.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">3.2 Deposit Requirement</h3>
                <p>A non-refundable $20 deposit is required to confirm your appointment. This deposit is processed through Stripe and applied toward your total service cost.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">3.3 Confirmation</h3>
                <p>You will receive appointment confirmation and reminder messages via SMS to the phone number provided during booking. Messages are sent through Textbelt.</p>
              </div>
            </div>
          </section>

          <section>
            <h2 className={heading}>4. Cancellation and Rescheduling Policy</h2>
            <div className="space-y-4">
              <div><h3 className="font-semibold text-ink mb-1">4.1 Deposits Are Non-Refundable</h3><p>Your $20 deposit is non-refundable. Appointments can be rescheduled online. To cancel, please contact us directly; any goodwill applied to a future appointment is at our discretion.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">4.2 Late Cancellations</h3><p>Please cancel at least 48 hours in advance so the slot can be offered to someone else. Cancellations made less than 48 hours before your appointment may additionally incur a charge of up to 50% of the anticipated service cost.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">4.3 No-Shows</h3><p>Failure to appear without prior notice results in forfeiture of your deposit and a charge of 50% of the remaining service cost (the service price minus your deposit), charged to the card saved at booking. Future bookings may require full prepayment.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">4.4 Rescheduling</h3><p>You may reschedule up to 48 hours in advance without penalty. Contact us via phone at (702) 981-8428 or Instagram @myasnailsbaby. Online rescheduling is limited to 2 times per booking.</p></div>
            </div>
          </section>

          <section>
            <h2 className={heading}>5. Late Arrival Policy</h2>
            <p className="mb-2">You have a 5-minute grace period. Please text your ETA to (702) 981-8428. Arrivals more than 5 minutes late incur a $10 late fee and your service may be shortened. Arrivals more than 15 minutes late may result in automatic cancellation with applicable fees.</p>
          </section>

          <section>
            <h2 className={heading}>6. Payment Terms</h2>
            <div className="space-y-4">
              <div><h3 className="font-semibold text-ink mb-1">6.1 Payment Methods</h3><p>We accept credit card, debit card, and other methods supported by Stripe. Deposits are processed at booking; remaining balances are due at time of service.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">6.2 Pricing</h3><p>Service prices vary by type, length, art level, and add-ons. Final pricing is confirmed during your appointment.</p></div>
              <div>
                <h3 className="font-semibold text-ink mb-1">6.3 Additional Fees</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li>Soak-off services</li>
                  <li>Foreign soak-off services</li>
                  <li>Squeeze-in appointments (50% surcharge)</li>
                  <li>Late arrival fees ($10 after 5-minute grace)</li>
                  <li>Nail repairs after 5 days ($10 per nail)</li>
                </ul>
              </div>
            </div>
          </section>

          <section>
            <h2 className={heading}>7. Repair Policy</h2>
            <p>Free repairs within 5 days for application or workmanship issues. After 5 days: $10 per nail. Repairs do not cover damage from improper care, accidents, or normal wear.</p>
          </section>

          <section>
            <h2 className={heading}>8. Guest Policy</h2>
            <p>Only individuals receiving services may be present during appointments. Children, friends, and family not receiving services are not permitted in the service area.</p>
          </section>

          <section>
            <h2 className={heading}>9. Health and Safety</h2>
            <p className="mb-2">We maintain high sanitation standards and follow all local health regulations. Please inform us of any allergies, skin sensitivities, or medical conditions. If you have a contagious condition, please reschedule.</p>
          </section>

          <section>
            <h2 className={heading}>10. SMS Notifications</h2>
            <p className="mb-3">By providing your phone number, you consent to receive appointment confirmations, reminders, and updates via automated SMS through Textbelt. If you tick the optional box when you book, you also agree to automated marketing texts, such as a note when you are due for your next set. You do not have to agree to these to book. Reply STOP to any of those and they stop; your appointment texts keep coming. Message and data rates may apply. Reply STOP to opt out, HELP for support. Message frequency varies.</p>
          </section>

          <section>
            <h2 className={heading}>11. Liability</h2>
            <p>MyasNailsBaby is not liable for allergic reactions to products, damage from improper home removal, or injuries from failure to follow aftercare instructions. You assume all risks associated with nail services.</p>
          </section>

          <section>
            <h2 className={heading}>12. Intellectual Property</h2>
            <p>Photos of nail art created at MyasNailsBaby may be used for promotional purposes unless you explicitly request otherwise. All custom designs remain the intellectual property of MyasNailsBaby.</p>
          </section>

          <section>
            <h2 className={heading}>13. Modification of Terms</h2>
            <p>We reserve the right to modify these Terms at any time. Changes are effective immediately upon posting. Continued use of our services constitutes acceptance.</p>
          </section>

          <section>
            <h2 className={heading}>14. Governing Law</h2>
            <p>These Terms are governed by the laws of the State of Nevada. Disputes shall be resolved in the courts of Clark County, Nevada.</p>
          </section>

          <section>
            <h2 className={heading}>15. Contact Information</h2>
            <div className="space-y-1">
              <p><span className="font-semibold text-ink">Business:</span> MyasNailsBaby</p>
              <p><span className="font-semibold text-ink">Address:</span> {studioPostal(studio)}</p>
              <p><span className="font-semibold text-ink">Phone:</span> (702) 981-8428</p>
              <p><span className="font-semibold text-ink">Email:</span> myasnailsbaby@gmail.com</p>
              <p><span className="font-semibold text-ink">Instagram:</span> @myasnailsbaby</p>
            </div>
          </section>

          <section className="border-t border-line pt-8">
            <p className="text-[15px] text-muted">By booking an appointment through our website, you acknowledge that you have read, understood, and agree to these Terms of Service.</p>
          </section>
      </div>
    </Site>
  );
}
