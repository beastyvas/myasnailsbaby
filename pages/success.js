import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import Link from "next/link";
import Seo from "@/components/Seo";
import Site, { InstagramLink, Rows, h2, textLink } from "@/components/Site";
import { studioAddressFor, studioFor } from "@/utils/location";
import { serviceLabel } from "@/utils/pricing";
import { to12h } from "@/utils/time";
import { trackEvent } from "@/utils/analytics";

const longDate = (iso) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "";

export default function SuccessPage() {
  const router = useRouter();
  const { session_id, free } = router.query;

  const [loading, setLoading] = useState(true);
  const [wasConfirmed, setWasConfirmed] = useState(false);
  const [bookingDetails, setBookingDetails] = useState(null);

  // Booked with a giveaway code: already saved, and there's no Stripe session.
  useEffect(() => {
    if (!free) return;
    try {
      setBookingDetails(JSON.parse(sessionStorage.getItem("free_booking")));
    } catch {
      // The page still says they're booked, just without the details.
    }
    setLoading(false);
  }, [free]);

  useEffect(() => {
    if (!router.isReady) return;
    if (!session_id) {
      if (!free) setLoading(false); // opened directly, nothing to confirm
      return;
    }

    const alreadyConfirmed = localStorage.getItem(`confirmed_${session_id}`);
    const savedDetails = localStorage.getItem(`booking_details_${session_id}`);

    if (alreadyConfirmed && savedDetails) {
      setWasConfirmed(true);
      setBookingDetails(JSON.parse(savedDetails));
      setLoading(false);
      setTimeout(() => router.replace("/"), 8000);
      return;
    }

    const confirmPayment = async () => {
      try {
        const res = await fetch("/api/confirm-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id }),
        });
        const data = await res.json();

        if (res.ok && data.success) {
          localStorage.setItem(`confirmed_${session_id}`, "true");
          const stripeRes = await fetch(`/api/get-session-details?session_id=${session_id}`);
          const stripeData = await stripeRes.json();
          // Counted once: a refresh takes the alreadyConfirmed branch above.
          trackEvent("booking_paid", { service: stripeData.metadata?.service || "unknown" });
          if (stripeData.metadata) {
            const md = stripeData.metadata;
            const details = {
              service: md.service || "",
              date: md.date,
              start_time: md.start_time,
              booking_nails: md.booking_nails || "no",
              artLevel: md.artLevel || "",
              length: md.length || "",
              soakoff: md.soakoff || "",
              pedicure: md.pedicure || "no",
              pedicure_type: md.pedicure_type || "",
              pedi_french: md.pedi_french || "no",
              notes: md.notes || "",
              duration: md.duration || "",
            };
            setBookingDetails(details);
            localStorage.setItem(`booking_details_${session_id}`, JSON.stringify(details));
          }
          setLoading(false);
        } else {
          setLoading(false);
        }
      } catch (err) {
        console.error("Confirm-payment error:", err.message);
        setLoading(false);
      }
    };

    confirmPayment();
  }, [session_id, free, router]);

  const b = bookingDetails;
  const has = (v) => v && v !== "N/A" && v !== "none";
  const nails = b?.booking_nails === "yes";
  const rows = b ? [
    nails && has(b.service) && ["Service", serviceLabel(b.service)],
    nails && has(b.length) && ["Length", b.length === "Small/Xtra Small" ? "XS / S" : b.length],
    nails && has(b.artLevel) && ["Nail art", b.artLevel],
    nails && has(b.soakoff) && ["Removal", b.soakoff === "foreign" ? "Foreign soak off" : "Soak off"],
    b.pedicure === "yes" && has(b.pedicure_type) && ["Pedicure", b.pedicure_type + (b.pedi_french === "yes" ? " + French tips" : "")],
    ["Deposit", free ? "Covered by your code" : "$20 paid"],
  ].filter(Boolean) : [];

  // No details and no code means the payment check didn't come back clean, so
  // don't tell them they're booked. If the card did go through, Stripe tells
  // the server directly and the confirmation text still goes out.
  const unsure = !loading && !b && !free;

  return (
    <Site
      heading={<h1>{loading ? "One moment…" : unsure ? "Your booking didn’t load" : "You’re booked"}</h1>}
      intro={loading ? "Confirming your booking." : b ? `${longDate(b.date)} at ${to12h(b.start_time)}` : null}
      link={["/", "Home"]}
    >
      <Seo path="/success" noindex title="Booking Confirmed" description="Your appointment with Mya is confirmed." />
      {unsure && (
        <p className="text-[17px] leading-[26px]">
          If your payment went through, you’ll get a confirmation text. If you don’t get one, message me <InstagramLink from="success" /> before you book again.
        </p>
      )}
      {!loading && !unsure && (
        <div className="space-y-10">
          {b && (
            <section>
              <Rows rows={rows} />
              {b.notes && <p className="mt-3 text-[16px] leading-6 break-words text-muted">Notes: {b.notes}</p>}
              <p className="mt-5 rounded-[14px] bg-tint px-4 py-3 text-center text-[16px] font-medium">Screenshot this page for your records</p>
            </section>
          )}

          {b && (
            <section>
              <h2 className={h2}>Location</h2>
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(studioFor(b.date).mapQuery)}`}
                target="_blank" rel="noopener noreferrer" className="mt-3 block text-[18px] leading-7 underline underline-offset-4">
                {studioAddressFor(b.date)}
              </a>
              <p className="mt-2 text-[15px] leading-[22px] text-muted">Your suite number is in your confirmation text.</p>
            </section>
          )}

          <section>
            <h2 className={h2}>Before you come</h2>
            <div className="mt-3 space-y-3 text-[17px] leading-[26px]">
              {!free && <p>Your $20 deposit is non-refundable and comes off the total.</p>}
              <p><Link href="/reschedule" className={textLink}>Reschedule online</Link> up to 48 hours before. To cancel, message me <InstagramLink from="success" /> at least 48 hours before.</p>
              {!free && <p>No-shows are charged 50% of the remaining balance.</p>}
              <p>More than 5 minutes late is a $10 fee, and your service may be shortened.</p>
              <p>Repairs are free within 5 days, then $10 per nail.</p>
              <p>Please come alone. Only clients getting a service can be in the studio.</p>
              <p><Link href="/policies" className={textLink}>See all policies</Link></p>
            </div>
          </section>

          {wasConfirmed && <p className="text-center text-[15px] text-muted">Taking you to the homepage in a few seconds…</p>}
        </div>
      )}
    </Site>
  );
}
