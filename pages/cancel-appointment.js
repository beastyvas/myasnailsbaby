"use client";

import { useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import Link from "next/link";
import Seo from "@/components/Seo";
import { CLIENT_CANCEL_ENABLED } from "@/utils/features";
import Logo from "@/components/Logo";

export default function CancelAppointmentPage() {
  // Cancelling online is off. The API returns 403, so without this the page
  // would render a form that silently fails — worse than saying plainly what
  // to do instead. Reschedule is offered first because that's the path Mya
  // wants people using.
  if (!CLIENT_CANCEL_ENABLED) {
    return (
      <main className="min-h-screen bg-stone-50 flex items-center justify-center px-6 py-16">
        <Seo
          path="/cancel-appointment"
          title="Cancel an Appointment"
          description="To cancel an appointment with Mya's Nails Baby, message Mya directly. Rescheduling is available online."
          noindex
        />
        <div className="bg-white border border-stone-200 p-8 sm:p-10 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-stone-900 mb-3" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            Need to change your appointment?
          </h1>
          <p className="text-stone-600 leading-relaxed mb-6">
            You can reschedule online any time. To cancel, please message Mya
            directly &mdash; she&rsquo;ll sort you out.
          </p>
          <div className="space-y-3">
            <Link
              href="/reschedule"
              className="block bg-rose-800 hover:bg-rose-900 text-white px-6 py-3 font-medium text-sm tracking-wide transition"
            >
              Reschedule instead
            </Link>
            <a
              href="https://instagram.com/myasnailsbaby"
              className="block border border-stone-300 hover:border-stone-900 text-stone-700 hover:text-stone-900 px-6 py-3 font-medium text-sm transition"
            >
              Message @myasnailsbaby
            </a>
          </div>
          <p className="text-stone-400 text-xs mt-6">
            <Link href="/" className="hover:text-stone-600 transition">&larr; Back to home</Link>
          </p>
        </div>
      </main>
    );
  }

  const [step, setStep] = useState(1); // 1=phone, 2=confirm, 3=done
  const [phone, setPhone] = useState("");
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(false);

  const to12h = (time24) => {
    if (!time24) return "";
    const [hourStr, minuteStr = "00"] = time24.split(":");
    const hour = parseInt(hourStr, 10);
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour12}:${minuteStr}${suffix}`;
  };

  const formatDateShort = (dateStr) => {
    const date = new Date(dateStr + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      month: "numeric",
      day: "numeric",
      year: "2-digit",
    });
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    setLoading(true);

    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length !== 10) {
      toast.error("Please enter a valid 10-digit phone number");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/lookup-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Booking not found");
        setLoading(false);
        return;
      }

      setBooking(data.booking);
      setStep(2);
      toast.success("Booking found!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to lookup booking");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    setLoading(true);

    try {
      const res = await fetch("/api/cancel-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.replace(/\D/g, ""),
          booking_id: booking.id,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Failed to cancel appointment");
        setLoading(false);
        return;
      }

      setStep(3);
    } catch (err) {
      console.error(err);
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };


  const inputCls =
    "w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 placeholder-stone-400 bg-white";

  return (
    <main className="min-h-screen bg-stone-50">
      <Seo path="/cancel-appointment" noindex title="Cancel Your Appointment" description="Cancel your nail appointment with Mya." />
      <Toaster position="top-center" />

      <header className="bg-white border-b border-stone-200">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" aria-label="Home"><Logo className="h-14 w-auto" /></Link>
          <Link href="/" className="text-sm text-stone-500 hover:text-stone-900 transition">
            ← Back to Home
          </Link>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-6 py-12">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-stone-900 mb-1" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            Cancel Appointment
          </h1>
          <p className="text-stone-500 text-sm">Cancel your upcoming appointment</p>
        </div>

        {/* STEP 1: Phone Lookup */}
        {step === 1 && (
          <div className="bg-white border border-stone-200 p-8">
            <h2 className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-6">
              Find Your Booking
            </h2>
            <p className="text-stone-700 text-sm mb-6">
              Enter the phone number you used when booking:
            </p>
            <form onSubmit={handleLookup} className="space-y-4">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="7021234567"
                className={inputCls}
                required
              />
              <button
                type="submit"
                disabled={loading}
                className={`w-full py-3 font-medium text-sm tracking-wide transition ${
                  loading
                    ? "bg-stone-300 text-stone-500 cursor-not-allowed"
                    : "bg-rose-800 hover:bg-rose-900 text-white"
                }`}
              >
                {loading ? "Searching..." : "FIND MY BOOKING"}
              </button>
            </form>
          </div>
        )}

        {/* STEP 2: Confirm Cancellation */}
        {step === 2 && booking && (
          <div className="bg-white border border-stone-200 p-8 space-y-6">
            <h2 className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
              Your Appointment
            </h2>

            <div className="space-y-3">
              {[
                ["Name", booking.name],
                [
                  "Service",
                  `${booking.service}${
                    booking.pedicure_type && booking.pedicure_type !== "N/A"
                      ? ` + ${booking.pedicure_type}`
                      : ""
                  }`,
                ],
                ["Date", formatDateShort(booking.date)],
                ["Time", to12h(booking.start_time)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between items-center py-2 border-b border-stone-100"
                >
                  <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                    {label}
                  </span>
                  <span className="font-medium text-stone-900 text-sm">{value}</span>
                </div>
              ))}
            </div>

            {/* Deposit notice.
                No 48-hour branch any more: the deposit is non-refundable
                whenever you cancel, which is what the booking page and the
                terms have always said. This page used to promise a refund
                past 48 hours and the API used to honour it — a client
                cancelled and got their $20 back.
                Both halves are said together, because "non-refundable" on
                its own reads as "gone" and it isn't. */}
            {booking?.paid ? (
              <div className="bg-amber-50 border border-amber-200 p-4">
                <p className="text-amber-800 text-sm font-medium">
                  Your $20 deposit is non-refundable.
                </p>
                <p className="text-amber-700 text-xs mt-1">
                  If you&rsquo;d rather move your appointment than cancel it, you can
                  reschedule instead and keep your deposit against it.
                </p>
              </div>
            ) : null}

            <div className="bg-stone-50 border border-stone-200 p-4">
              <p className="text-stone-700 text-sm">
                This action cannot be undone. Your time slot will be released and you will
                receive a confirmation text.
              </p>
            </div>

            <button
              onClick={handleCancel}
              disabled={loading}
              className={`w-full py-3 font-medium text-sm tracking-wide transition ${
                loading
                  ? "bg-stone-300 text-stone-500 cursor-not-allowed"
                  : "bg-stone-900 hover:bg-stone-800 text-white"
              }`}
            >
              {loading ? "Cancelling..." : "CONFIRM CANCELLATION"}
            </button>

            <div className="text-center">
              <button
                onClick={() => {
                  setStep(1);
                  setBooking(null);
                  setPhone("");
                }}
                className="text-sm text-stone-500 hover:text-stone-900 transition"
              >
                ← Search different number
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Done */}
        {step === 3 && (
          <div className="bg-white border border-stone-200 p-8 space-y-6">
            <div className="text-center">
              <div className="w-14 h-14 bg-stone-900 flex items-center justify-center mx-auto mb-4">
                <svg
                  className="w-7 h-7 text-white"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h2
                className="text-2xl font-bold text-stone-900 mb-1"
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
              >
                Appointment Cancelled
              </h2>
              <p className="text-stone-500 text-sm">
                Your appointment has been successfully cancelled
              </p>
            </div>

            {booking?.paid ? (
              <div className="bg-stone-50 border border-stone-200 p-4 text-sm text-stone-700">
                <p className="font-medium text-stone-900">Your $20 deposit was non-refundable.</p>
                <p className="text-stone-600 text-xs mt-1">
                  Message @myasnailsbaby if you have any questions about it.
                </p>
              </div>
            ) : null}

            <div className="bg-stone-50 border border-stone-200 p-4 text-sm text-stone-700">
              <p>A confirmation text has been sent to your phone.</p>
            </div>

            <Link
              href="/"
              className="block w-full bg-rose-800 hover:bg-rose-900 text-white py-3 font-medium text-sm tracking-wide transition text-center"
            >
              BACK TO HOME
            </Link>

            <div className="text-center">
              <a
                href="https://instagram.com/myasnailsbaby"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-stone-500 hover:text-stone-900 transition"
              >
                DM @myasnailsbaby with questions
              </a>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
