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

export default function PrivacyPolicy({ today = "" }) {
  const studio = studioFor(today);
  return (
    <Site heading={<h1>Privacy Policy</h1>} intro="Last updated December 25, 2026" link={["/", "Home"]}>
      <Seo path="/privacy" title="Privacy Policy" description="How Mya's Nails Baby collects, uses and protects your information, including SMS consent and how to opt out of promotional texts." />

      <div className="space-y-10 text-[16px] leading-[26px] text-[#44403c]">
          <section>
            <h2 className={heading}>1. Introduction</h2>
            <p className="mb-2">MyasNailsBaby is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit our website and use our booking services.</p>
            <p>By using our services, you consent to the data practices described in this policy.</p>
          </section>

          <section>
            <h2 className={heading}>2. Information We Collect</h2>
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-ink mb-1">2.1 Personal Information</h3>
                <p className="mb-2">When you book an appointment, we collect:</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>Full name</li>
                  <li>Phone number</li>
                  <li>Email address</li>
                  <li>Instagram handle</li>
                  <li>Service preferences and requirements</li>
                  <li>Appointment date and time selections</li>
                  <li>Special requests or notes</li>
                  <li>Referral source (for new clients)</li>
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">2.2 Payment Information</h3>
                <p>Payment processing is handled by Stripe, Inc. We do not store your complete credit card information on our servers. Stripe collects and processes your payment details in accordance with their privacy policy and PCI-DSS compliance standards.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">2.3 Communication Data</h3>
                <p>We collect information about your communications with us, including SMS messages sent through Textbelt for appointment confirmations, reminders, updates, and occasional offers.</p>
              </div>
            </div>
          </section>

          <section>
            <h2 className={heading}>3. How We Use Your Information</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>Process and manage your appointment bookings</li>
              <li>Send appointment confirmations and reminders via SMS and email</li>
              <li>Process payments and deposits through Stripe</li>
              <li>Communicate with you about appointments, services, and policy changes</li>
              <li>Improve our services and customer experience</li>
              <li>Maintain records of your service history</li>
              <li>Comply with legal obligations and resolve disputes</li>
              <li>Prevent fraud and ensure security</li>
            </ul>
          </section>

          <section>
            <h2 className={heading}>4. SMS Text Messaging</h2>
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-ink mb-1">4.1 Consent</h3>
                <p>By providing your mobile phone number during booking, you expressly consent to receive automated SMS text messages from MyasNailsBaby related to your appointment. Marketing texts are separate: we send them only if you agreed to them, and agreeing is not required to book. Messages are sent through Textbelt.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">4.2 Types of SMS Messages</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li><strong>Transactional:</strong> Booking confirmations, reminders, cancellation and rescheduling notifications</li>
                  <li><strong>Service Updates:</strong> Changes to appointment times, policy updates</li>
                  <li><strong>Feedback:</strong> After your first visit, one text asking for a review. If you have replied STOP, we do not send it.</li>
                  <li><strong>Promotional:</strong> If you agreed to them, a note when you are due for your next set. Reply STOP and they stop, while confirmations and reminders for appointments you booked keep coming.</li>
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">4.3 Message Frequency</h3>
                <p>Message frequency varies depending on your appointment schedule. You can expect approximately 2-4 messages per appointment (confirmation, reminder, and any updates).</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">4.4 Message and Data Rates</h3>
                <p>Message and data rates may apply based on your mobile carrier plan. We do not charge for messages.</p>
              </div>
              <div>
                <h3 className="font-semibold text-ink mb-1">4.5 Opting Out</h3>
                <p>You can opt out of promotional and feedback messages at any time by replying STOP to any message, calling (702) 981-8428, or emailing myasnailsbaby@gmail.com. Opting out is honored immediately and permanently. Appointment confirmations, reminders, and cancellation notices for appointments you booked are transactional and continue to be sent. For help, reply HELP to any message.</p>
              </div>
            </div>
          </section>

          <section>
            <h2 className={heading}>5. Third-Party Service Providers</h2>
            <div className="space-y-3">
              <div><h3 className="font-semibold text-ink mb-1">5.1 Stripe</h3><p>Payment processing. See stripe.com/privacy.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">5.2 Textbelt</h3><p>SMS messaging. See textbelt.com/privacy.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">5.3 Resend</h3><p>Email delivery for booking confirmations and notifications.</p></div>
              <div><h3 className="font-semibold text-ink mb-1">5.4 Supabase</h3><p>Secure database storage for booking information and appointment history.</p></div>
            </div>
          </section>

          <section>
            <h2 className={heading}>6. How We Share Your Information</h2>
            <p className="mb-3">We do not sell, rent, or trade your personal information. We share information only with our service providers (Stripe, Textbelt, Resend, Supabase) as necessary to deliver our services, when required by law, or with your explicit consent.</p>
          </section>

          <section>
            <h2 className={heading}>7. Data Security</h2>
            <p>We implement SSL/TLS encryption, secure access controls, and use PCI-DSS compliant payment processors. No method of internet transmission is 100% secure, but we take all reasonable precautions.</p>
          </section>

          <section>
            <h2 className={heading}>8. Data Retention</h2>
            <p>We retain your personal information for as long as necessary to fulfill the purposes in this policy. Appointment records are typically retained for 3 years. Payment records are retained per financial record-keeping requirements.</p>
          </section>

          <section>
            <h2 className={heading}>9. Your Privacy Rights</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>Access:</strong> Request access to your personal information</li>
              <li><strong>Correction:</strong> Request correction of inaccurate information</li>
              <li><strong>Deletion:</strong> Request deletion of your personal information</li>
              <li><strong>Opt-Out:</strong> Opt out of SMS or promotional communications</li>
              <li><strong>Portability:</strong> Request a copy of your information</li>
            </ul>
            <p className="mt-3">To exercise these rights, contact us at (702) 981-8428 or myasnailsbaby@gmail.com. We will respond within 30 days.</p>
          </section>

          <section>
            <h2 className={heading}>10. Children&apos;s Privacy</h2>
            <p>Our services are not directed to individuals under 18. We do not knowingly collect personal information from children.</p>
          </section>

          <section>
            <h2 className={heading}>11. Changes to This Policy</h2>
            <p>We may update this Privacy Policy from time to time. We will notify you of significant changes by posting the updated policy with a new date. Continued use of our services constitutes acceptance.</p>
          </section>

          <section>
            <h2 className={heading}>12. Contact Us</h2>
            <div className="space-y-1">
              <p><span className="font-semibold text-ink">Business:</span> MyasNailsBaby</p>
              <p><span className="font-semibold text-ink">Address:</span> {studioPostal(studio)}</p>
              <p><span className="font-semibold text-ink">Phone:</span> (702) 981-8428</p>
              <p><span className="font-semibold text-ink">Email:</span> myasnailsbaby@gmail.com</p>
              <p><span className="font-semibold text-ink">Instagram:</span> @myasnailsbaby</p>
            </div>
          </section>

          <section className="border-t border-line pt-8">
            <div className="rounded-[14px] bg-tint p-5">
              <h3 className="font-semibold text-ink mb-2">TCPA Compliance Statement</h3>
              <p className="text-sm">
                By providing your mobile phone number and completing the booking process, you expressly consent to receive automated SMS text messages from MyasNailsBaby at the phone number provided. These messages may include appointment confirmations, reminders, and service-related notifications, sent via Textbelt. If you also tick the optional marketing box, they may include marketing texts such as a note when you are due for your next set. That is not a condition of booking. You may opt out at any time by replying STOP. Message frequency varies. Message and data rates may apply. For help, reply HELP or contact us at (702) 981-8428.
              </p>
            </div>
          </section>
      </div>
    </Site>
  );
}
