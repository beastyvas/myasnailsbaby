"use client";

import confetti from "canvas-confetti";
import toast, { Toaster } from "react-hot-toast";
import { useRef, useEffect, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import { loadStripe } from "@stripe/stripe-js";
import { v4 as uuidv4 } from "uuid";
import "react-calendar/dist/Calendar.css";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import Seo from "@/components/Seo";
import NailGallery from "@/components/NailGallery";
import { InspoUploader } from "@/components/InspoPhotos";
import { encodeInspoPaths } from "@/utils/inspo";
import { faqJsonLd, salonJsonLd } from "@/utils/seo";
import { prettyDate, vegasParts } from "@/utils/time";
import { BOOKABLE_SERVICES, PEDI_FRENCH_CENTS, formatPrice, hasQuote, isLengthPriced, quote, serviceMenuLabel } from "@/utils/pricing";
import { CLIENT_CANCEL_ENABLED, PUBLIC_GALLERY_ENABLED } from "@/utils/features";
import { MOVE_DATE, NEW_STUDIO, OLD_STUDIO, mapEmbedUrl, studioFor } from "@/utils/location";
import Logo from "@/components/Logo";
import { trackEvent } from "@/utils/analytics";

const Calendar = dynamic(() => import("react-calendar"), { ssr: false });
const getStripe = () => loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);

/**
 * Mya's portfolio, fetched on the server.
 *
 * It has to be server-rendered to be worth anything: the photos are the only
 * image content on the site, and a useEffect fetch would leave a crawler
 * looking at an empty div. This is also the page's first server-side data
 * fetch — everything else loads in the browser, which is fine for a booking
 * form and wrong for a portfolio.
 *
 * Service role, created here rather than imported: getServerSideProps is
 * stripped from the browser bundle, so the key never leaves the server. Using
 * the anon client would have made this depend on the gallery table's RLS
 * policy, and an empty portfolio would have looked like "she has no photos"
 * rather than "the read was refused".
 *
 * Never throws. A portfolio that fails to load costs a section; a
 * getServerSideProps that throws costs the entire homepage, booking form
 * included.
 */
export async function getServerSideProps() {
  // Today in Vegas, decided on the server so the Location section flips to
  // the new studio on move day by itself, and server and browser agree.
  const today = vegasParts().date;

  // Off by Mya's choice — don't pay for a query whose result nothing renders.
  if (!PUBLIC_GALLERY_ENABLED) return { props: { gallery: [], today } };

  try {
    const { createClient } = await import("@supabase/supabase-js");
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
    const { data, error } = await admin
      .from("gallery")
      .select("image_url, caption")
      .order("created_at", { ascending: false })
      .limit(12);

    if (error) {
      console.error("Homepage: couldn't load the gallery:", error.message);
      return { props: { gallery: [], today } };
    }
    return { props: { gallery: data || [], today } };
  } catch (err) {
    console.error("Homepage: gallery fetch threw:", err?.message || err);
    return { props: { gallery: [], today } };
  }
}

export default function Home({ gallery = [], today = "" }) {
  const formRef = useRef();
  const [selectedDate, setSelectedDate] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [service, setService] = useState("");
  const [pedicure, setPedicure] = useState("");
  const [duration, setDuration] = useState(0);
  const [soakoff, setSoakoff] = useState("");
  const [bioText, setBioText] = useState("");
  const [profilePicUrl, setProfilePicUrl] = useState(null);
  const [promoText, setPromoText] = useState("");
  const [promoEnabled, setPromoEnabled] = useState(false);
  const [timeOptions, setTimeOptions] = useState([]);
  const [availableDates, setAvailableDates] = useState([]);
  const [time, setTime] = useState("");
  const [isReturning, setIsReturning] = useState(false);
  const [bookingNails, setBookingNails] = useState("");
  const [pedicureType, setPedicureType] = useState("");
  const [pediFrench, setPediFrench] = useState(false);
  const [step, setStep] = useState(1);
  // Giveaway code: `freeCode` is one the server said is good.
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeText, setCodeText] = useState("");
  const [freeCode, setFreeCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);
  // Funnel analytics: count each step the first time a visitor reaches it,
  // so going back and forth doesn't inflate the numbers.
  const maxStepRef = useRef(1);
  useEffect(() => {
    if (step > maxStepRef.current) {
      maxStepRef.current = step;
      trackEvent("booking_step", { step: ["Service", "Date", "Details"][step - 1] });
    }
  }, [step]);
  const [artLevel, setArtLevel] = useState("");
  const [nailLength, setNailLength] = useState("");
  const [inspoPaths, setInspoPaths] = useState([]);

  /**
   * The booking's id, minted on first use.
   *
   * Inspo photos are uploaded before checkout — the row doesn't exist yet, so
   * their storage paths have to be keyed to something, and this is the only
   * identifier available that early. It used to be created inside
   * handleSubmit, which is too late for an upload that happens while someone
   * is still filling in the form.
   *
   * A ref rather than state, and lazy rather than an initializer, so no uuid
   * is generated during server rendering — the server and the browser would
   * produce different ones.
   */
  const bookingIdRef = useRef(null);
  const bookingIdOnce = () => {
    if (!bookingIdRef.current) bookingIdRef.current = uuidv4();
    return bookingIdRef.current;
  };

  useEffect(() => {
    let d = 0;
    if (bookingNails === "yes") d += 2;
    if (pedicure === "yes") d += 1;
    setDuration(d);
  }, [bookingNails, pedicure]);

  useEffect(() => {
    const fetchSettings = async () => {
      const { data, error } = await supabase
        .from("settings")
        .select("bio, profile_picture_url, promo_text, promo_enabled")
        .single();
      if (!error && data) {
        setBioText(data.bio || "");
        setProfilePicUrl(data.profile_picture_url || null);
        setPromoText(data.promo_text || "");
        setPromoEnabled(data.promo_enabled || false);
      }
    };
    fetchSettings();
  }, []);

  useEffect(() => {
    const loadAvailableTimes = async () => {
      if (!selectedDate || !duration) return setTimeOptions([]);

      const { data: availabilityData, error: availErr } = await supabase
        .from("availability")
        .select("start_time, end_time")
        .eq("date", selectedDate)
        .single();

      if (availErr || !availabilityData) {
        console.error("No availability:", availErr);
        setTimeOptions([]);
        return;
      }

      const startHour = parseInt(availabilityData.start_time.split(":")[0]);
      const endHour = parseInt(availabilityData.end_time.split(":")[0]);

      const { data: booked, error: bookedErr } = await supabase
        .rpc("get_booked_slots", { p_date: selectedDate });

      if (bookedErr) {
        console.error("Booking RPC error:", bookedErr);
        return;
      }

      const bookedRanges = booked.map(({ start_time, end_time }) => {
        const [sh] = String(start_time).split(":");
        const [eh] = String(end_time).split(":");
        return { start: parseInt(sh, 10), end: parseInt(eh, 10) };
      });

      const now = new Date();
      const vegasNow = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
      const twentyFourHoursLater = new Date(vegasNow);
      twentyFourHoursLater.setHours(twentyFourHoursLater.getHours() + 24);
      const selectedDateTime = new Date(selectedDate + "T00:00:00");
      let minimumHour = startHour;
      const hoursDiff = (selectedDateTime - vegasNow) / (1000 * 60 * 60);
      if (hoursDiff < 24 && hoursDiff >= 0) {
        const requiredHour = twentyFourHoursLater.getHours();
        minimumHour = Math.max(requiredHour, startHour);
      }

      const available = [];
      for (let hour = minimumHour; hour <= endHour - duration; hour++) {
        const overlaps = bookedRanges.some(r => hour < r.end && (hour + duration) > r.start);
        if (!overlaps) available.push(`${String(hour).padStart(2, "0")}:00`);
      }
      setTimeOptions(available);
    };
    loadAvailableTimes();
  }, [selectedDate, duration]);

  useEffect(() => {
    const fetchAvailableDates = async () => {
      const { data, error } = await supabase.from("availability").select("date");
      if (error) { console.error("Failed to fetch available dates:", error.message); return; }

      // The Vegas date 24 hours from now. Derived straight from the instant
      // rather than by building a fake local Date and calling toISOString()
      // on it — that mixed a Vegas wall clock with a UTC conversion, and in
      // the evening it rolled the date forward and hid a bookable day.
      const minDateStr = vegasParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

      const validDates = data.map((d) => d.date).filter((date) => date >= minDateStr);
      setAvailableDates([...new Set(validDates)]);

      // Only a nudge: the server works out for itself which days have passed.
      if (data.some((d) => d.date < minDateStr)) {
        fetch("/api/cleanup-old-availability", { method: "POST" })
          .catch(err => console.error("Cleanup error:", err));
      }
    };
    fetchAvailableDates();
  }, []);

  function formatTo12Hour(timeStr) {
    const [hourStr] = timeStr.split(":");
    const hour = parseInt(hourStr);
    const suffix = hour >= 12 ? "PM" : "AM";
    const h = hour % 12 === 0 ? 12 : hour % 12;
    return `${h}${suffix}`;
  }

  const applyCode = async () => {
    if (checkingCode || !codeText.trim()) return;
    setCheckingCode(true);
    setCodeError("");
    try {
      const res = await fetch("/api/redeem-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: codeText }) });
      const json = await res.json();
      if (res.ok) setFreeCode(codeText);
      else setCodeError(json.error);
    } catch {
      setCodeError("Couldn't check that code. Please try again.");
    }
    setCheckingCode(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    // Typed a code but never applied it: don't send them to pay by surprise.
    if (codeText.trim() && !freeCode) {
      setCodeError("Tap Apply to use your code, or clear it to pay the deposit.");
      document.getElementById("giveaway-code")?.focus();
      return;
    }
    setIsSubmitting(true);

    const form = formRef.current;
    const data = new FormData(form);
    const name = data.get("name");
    const instagram = data.get("instagram");
    const phone = data.get("phone");
    const email = data.get("email");
    const service = data.get("service");
    const artLevel = data.get("artLevel");
    const date = data.get("date");
    const start_time = data.get("start_time");
    const length = data.get("Length");
    const notes = data.get("notes");
    const returning = data.get("returning");
    const referral = data.get("referral");
    const soakoff = data.get("soakoff");
    const pedicure = data.get("pedicure");
    const pedicureType = data.get("pedicureType") || "";
    // Only counts when a pedicure is actually being booked.
    const pedi_french = pedicure === "yes" && data.get("pediFrench") ? "yes" : "no";
    const marketing_ok = data.get("confirmSMS") ? "yes" : "no";
    const bookingNails = data.get("bookingNails") || "no";
    // Same id the inspo photos were uploaded under, so their paths resolve.
    const bookingId = bookingIdOnce();
    const durationHours = duration;

    const payload = { id: bookingId, name, instagram, phone, service, artLevel, date, start_time, length, notes, returning, duration: durationHours, soakoff, referral, pedicure, pedicure_type: pedicureType, booking_nails: bookingNails, pedi_french, email };

    try {
      const res = await fetch("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error("Booking failed");

      const bookingMetadata = { booking_id: bookingId, name, instagram, phone, service, artLevel, date, start_time, length, notes, returning, pedicure_type: pedicureType, booking_nails: bookingNails, pedi_french, duration: durationHours, soakoff, referral, pedicure, email, marketing_ok, inspo_urls: encodeInspoPaths(inspoPaths) };

      if (freeCode) {
        const freeRes = await fetch("/api/redeem-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: freeCode, bookingMetadata }) });
        const freeJson = await freeRes.json();
        if (!freeRes.ok) {
          toast.error(freeJson.error || "Something went wrong. Please try again.");
          return;
        }
        trackEvent("booking_submitted", { service, pedicure: pedicure === "yes" ? "yes" : "no" });
        sessionStorage.setItem("free_booking", JSON.stringify(bookingMetadata));
        window.location.href = "/success?free=1";
        return;
      }

      const stripeRes = await fetch("/api/create-checkout-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingMetadata }) });
      const stripeJson = await stripeRes.json();
      if (!stripeRes.ok) throw new Error(stripeJson.error || "Stripe checkout failed");

      trackEvent("booking_submitted", { service, pedicure: pedicure === "yes" ? "yes" : "no" });
      toast.success("Booking confirmed! Redirecting to payment...", { duration: 2000, position: "bottom-center" });
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      window.location.href = stripeJson.url;
    } catch (err) {
      console.error("Error during booking:", err.message);
      trackEvent("booking_error");
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputCls = "w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 placeholder-stone-400 bg-white";
  const selectCls = "w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 bg-white";
  const sectionHeading = { fontFamily: "Georgia, serif" };
  const scriptHeading = { fontFamily: "'Great Vibes', cursive", color: "#1c1917" };

  // ── stepped booking form ───────────────────────────────────────────
  const STEPS = ["Service", "Date", "Details"];

  const nailsChosen = bookingNails === "yes";
  const pedChosen = pedicure === "yes";

  // A step can only be left once everything it owns is filled, which is what
  // keeps the hidden steps' required fields valid at submit time — the
  // browser refuses to submit a form with an empty required field it can't
  // scroll to, and every field stays mounted so FormData still sees it.
  const step1Valid =
    (nailsChosen || pedChosen) &&
    bookingNails !== "" &&
    pedicure !== "" &&
    (!nailsChosen || (service !== "" && soakoff !== "")) &&
    (!pedChosen || pedicureType !== "");
  const step2Valid = !!selectedDate && !!time;
  const canAdvance = step === 1 ? step1Valid : step === 2 ? step2Valid : true;

  // One shared pricing function for the form, the server and the stored
  // quote, so what the client is shown can never drift from what's recorded.
  const priceQuote = quote({
    bookingNails, service, length: nailLength, artLevel, soakoff,
    pedicure, pedicureType, pediFrench,
  });
  const showPrice = hasQuote(priceQuote);

  const summaryService = [
    nailsChosen ? service : null,
    pedChosen ? `${pedicureType || "Pedicure"}${pediFrench ? " w/ french tips" : ""}` : null,
  ].filter(Boolean).join(" + ");
  const summaryDetails = [
    artLevel && artLevel !== "N/A" ? artLevel : null,
    nailLength && nailLength !== "N/A" ? nailLength : null,
    soakoff && soakoff !== "none" ? (soakoff === "foreign" ? "Foreign soak-off" : "Soak-off") : null,
  ].filter(Boolean).join(" · ");

  return (
    <main className={`min-h-screen bg-stone-50${promoEnabled && promoText ? " pb-12" : ""}`}>
      <Seo
        path="/"
        bareTitle
        title="Nail Artist in Henderson & Las Vegas | Mya's Nails Baby"
        description="Nail artist in Henderson, NV, serving the Las Vegas valley. Gel-X, acrylic, structure gel and hand-painted nail art, plus gel pedicures. Book online."
        jsonLd={[salonJsonLd(today), faqJsonLd(today)]}
      />
      <Toaster position="bottom-center" />

      {/* Promo Banner — fixed to bottom */}
      {promoEnabled && promoText && (
        <div
          className="fixed bottom-0 left-0 right-0 z-50 bg-rose-800 text-white text-center text-sm font-medium px-4"
          style={{ padding: "12px 16px", paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
        >
          {promoText}
        </div>
      )}

      {/* Sticky Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          {/* A wordmark, not a heading. This used to be the page's <h1>,
              which spent the single strongest on-page signal there is on a
              word nobody searches for — and left the real heading below it
              as an <h2> under a logo. */}
          <span className="block">
            <Logo className="h-14 w-auto" />
          </span>
          <nav className="hidden sm:flex items-center space-x-6 text-sm">
            {/* A real <Link> to /services, not an anchor. Without an internal
                link the page is reachable only via the sitemap, which is a
                far weaker signal — and people want the prices before they
                decide to book anyway. */}
            <Link href="/services" className="text-stone-600 hover:text-stone-900 transition nav-slide">Prices</Link>
            <a href="#contact" className="text-stone-600 hover:text-stone-900 transition nav-slide">Contact</a>
            <a href="#policies" className="text-stone-600 hover:text-stone-900 transition nav-slide">Policies</a>
            <a href="#booking" className="text-stone-600 hover:text-stone-900 transition nav-slide">Book</a>
          </nav>
          <a href="#booking" className="bg-rose-800 hover:bg-rose-900 text-white px-5 py-2 text-sm font-medium transition btn-shimmer active:scale-95">
            BOOK NOW
          </a>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6">

        {/* ── HERO ── */}
        <section className="py-16 text-center border-b border-stone-200">
          <div className="max-w-2xl mx-auto">
            {/* Rose-gold gradient ring frame */}
            <div
              className="mx-auto mb-8"
              style={{
                width: "fit-content",
                background: "linear-gradient(135deg, #9f1239 0%, #c9848c 35%, #e8b4b8 50%, #c9848c 65%, #9f1239 100%)",
                padding: "3px",
                borderRadius: "50%",
                boxShadow: "0 8px 32px rgba(159,18,57,0.20), 0 2px 8px rgba(201,132,140,0.30)",
              }}
            >
              <div style={{ background: "#fff", borderRadius: "50%", padding: "3px" }}>
                {/* next/image: the fallback PNG is 1.1 MB and uploads can be
                    larger; this serves a ~208px WebP/AVIF instead. priority
                    because it's the first thing on screen. */}
                <Image
                  src={profilePicUrl
                    ? `https://ywpyfrothdaademzkpnl.supabase.co/storage/v1/object/public/gallery/${profilePicUrl}`
                    : "/images/mya.png"}
                  alt="Mya - Las Vegas Nail Artist"
                  width={208}
                  height={208}
                  sizes="(min-width: 640px) 208px, 176px"
                  priority
                  className="w-44 h-44 sm:w-52 sm:h-52 object-cover block"
                  style={{ borderRadius: "50%" }}
                />
              </div>
            </div>
            {/* The page's one <h1>. "Your Nail Artist" said nothing about
                what she does or where — the two things somebody searching
                "las vegas nail tech" is actually typing. Same script face and
                placement, so it reads as it always did; slightly smaller at
                the mobile breakpoint because the line is longer now. */}
            <h1 className="text-5xl sm:text-7xl text-stone-900 mb-4" style={scriptHeading}>
              Your Las Vegas Nail Artist
            </h1>
            <p className="text-lg text-stone-600 mb-8 leading-relaxed">
              {bioText || "Las Vegas based nail artist specializing in custom designs"}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a href="#booking" className="bg-rose-800 hover:bg-rose-900 text-white px-10 py-3 font-medium transition text-sm tracking-wide btn-shimmer active:scale-95">
                BOOK AN APPOINTMENT
              </a>
              <a
                href="https://instagram.com/myasnailsbaby" onClick={() => trackEvent("instagram_click", { location: "hero" })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center border border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900 px-8 py-3 font-medium text-sm tracking-wide transition"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-2" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M7.75 2C4.574 2 2 4.574 2 7.75v8.5C2 19.426 4.574 22 7.75 22h8.5C19.426 22 22 19.426 22 16.25v-8.5C22 4.574 19.426 2 16.25 2h-8.5zm0 1.5h8.5A5.25 5.25 0 0 1 21.5 8.75v6.5A5.25 5.25 0 0 1 16.25 20.5h-8.5A5.25 5.25 0 0 1 2.5 15.25v-6.5A5.25 5.25 0 0 1 7.75 3.5zM12 7.25A4.75 4.75 0 1 0 16.75 12 4.75 4.75 0 0 0 12 7.25zM12 8.75a3.25 3.25 0 1 1-3.25 3.25A3.25 3.25 0 0 1 12 8.75zm5.75-.5a1.25 1.25 0 1 1-1.25-1.25 1.25 1.25 0 0 1 1.25 1.25z"/>
                </svg>
                @myasnailsbaby
              </a>
            </div>
          </div>
        </section>

        {/* ── HER WORK ──
            Off: she doesn't want a gallery on the site. See
            PUBLIC_GALLERY_ENABLED in utils/features.js for what that costs
            and how to bring it back. Her dashboard Gallery tab still works,
            so anything she uploads meanwhile appears here if it's flipped on. */}
        {PUBLIC_GALLERY_ENABLED && <NailGallery items={gallery} />}

        {/* ── BOOKING POLICIES ── */}
        <section id="policies" className="py-14 border-b border-stone-200">
          <h3 className="text-5xl text-stone-900 text-center mb-12 section-title-accent" style={scriptHeading}>Booking Policies</h3>
          <div className="grid sm:grid-cols-2 gap-6 mb-10">
            {[
              {
                icon: (
                  <svg className="w-5 h-5 text-stone-700" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>
                  </svg>
                ),
                title: "Appointments",
                body: "All appointments require a deposit to secure your spot and must be booked at least 24 hours in advance.",
              },
              {
                icon: (
                  <svg className="w-5 h-5 text-stone-700" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                  </svg>
                ),
                title: "Deposit",
                body: "A non-refundable $20 deposit is required at the time of booking to secure your appointment.",
              },
              {
                icon: (
                  <svg className="w-5 h-5 text-stone-700" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
                  </svg>
                ),
                title: "Late Arrivals",
                body: "Arriving more than 5 minutes late may result in a shortened service or need to reschedule. $10 late fee applies.",
              },
              {
                icon: (
                  <svg className="w-5 h-5 text-stone-700" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>
                  </svg>
                ),
                title: "Cancellation",
                // "avoid a cancellation fee" was vague and implied a refund
                // existed at 48 hours. It doesn't — the deposit is never
                // refunded. Saying it plainly, together with the part that
                // makes it fair, avoids the conversation happening at the
                // chair instead.
                body: "Your $20 deposit is non-refundable. You can reschedule online any time; to cancel, message Mya directly — at least 48 hours ahead so the slot can be filled.",
              },
            ].map(({ icon, title, body }) => (
              <div key={title} className="bg-white border border-stone-200 p-6 policy-card card-lift">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-9 h-9 bg-stone-100 flex items-center justify-center flex-shrink-0">
                    {icon}
                  </div>
                  <h4 className="font-semibold text-stone-900 text-sm uppercase tracking-wide">{title}</h4>
                </div>
                <p className="text-sm text-stone-700 leading-relaxed">{body}</p>
              </div>
            ))}
          </div>

          {/* Before Your Appointment */}
          <div className="bg-white border-l-4 border-rose-800 shadow-lg p-8" style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.10), 0 1.5px 6px rgba(159,18,57,0.08)" }}>
            <p className="text-xs font-semibold uppercase tracking-widest text-rose-800 mb-1">Please Read</p>
            <h4 className="text-2xl font-bold text-stone-900 mb-6" style={{ fontFamily: "Georgia, serif" }}>Before Your Appointment</h4>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                "Avoid picking or cutting cuticles",
                "Avoid removing or picking at old product",
                "Avoid lotions, oils, and hand creams",
                "Avoid soaking nails in water at least 2 hrs before",
              ].map((tip) => (
                <div key={tip} className="flex items-start gap-3 text-sm text-stone-700">
                  <span className="w-5 h-5 rounded-full bg-rose-800 text-white flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-bold">✕</span>
                  <span>{tip}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── BOOKING FORM ── */}
        <section id="booking" className="py-14 border-b border-stone-200">
          <div className="max-w-2xl mx-auto">
            <h3 className="text-5xl text-stone-900 text-center mb-12 section-title-accent" style={scriptHeading}>Book an Appointment</h3>

            {/* Three steps rather than one long scroll. Every field stays
                mounted — hidden steps are display:none, not unmounted — so
                FormData still sees the whole form on submit and handleSubmit
                needs no changes at all. */}
            <form
              ref={formRef}
              onSubmit={handleSubmit}
              onKeyDown={(e) => {
                // Enter on step 1 or 2 would submit a form whose later
                // required fields are still empty, which the browser rejects
                // with an unhelpful "not focusable" error. Advance instead.
                if (e.key === "Enter" && step < 3 && e.target.tagName !== "TEXTAREA") {
                  e.preventDefault();
                  if (canAdvance) setStep(step + 1);
                }
              }}
              className="bg-white border border-stone-200 p-8 space-y-8"
            >

              {/* ── progress ─────────────────────────────────────────── */}
              <ol className="flex items-center gap-2" aria-label="Booking progress">
                {STEPS.map((label, i) => {
                  const n = i + 1;
                  const done = step > n;
                  const current = step === n;
                  return (
                    <li key={label} className="flex items-center gap-2 flex-1 last:flex-none">
                      <button
                        type="button"
                        onClick={() => { if (n < step) setStep(n); }}
                        disabled={n >= step}
                        aria-current={current ? "step" : undefined}
                        className={`flex items-center gap-2 text-left ${n < step ? "cursor-pointer" : "cursor-default"}`}
                      >
                        <span
                          className={`w-7 h-7 flex items-center justify-center text-xs font-semibold flex-shrink-0 transition ${
                            current
                              ? "bg-rose-800 text-white"
                              : done
                                ? "bg-rose-100 text-rose-800 border border-rose-200"
                                : "bg-stone-100 text-stone-400 border border-stone-200"
                          }`}
                        >
                          {done ? "✓" : n}
                        </span>
                        <span className={`text-xs uppercase tracking-wider hidden sm:inline ${current ? "text-stone-900 font-semibold" : "text-stone-400"}`}>
                          {label}
                        </span>
                      </button>
                      {n < STEPS.length && <span className="flex-1 h-px bg-stone-200" />}
                    </li>
                  );
                })}
              </ol>

              {/* ── step 1 · services ────────────────────────────────── */}
              <div className={step === 1 ? "space-y-4" : "hidden"}>
                <h4 className="text-xs font-semibold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-2">Services</h4>

                <label htmlFor="bookingNails" className="sr-only">Booking nails?</label>
                <select id="bookingNails" name="bookingNails" required value={bookingNails}
                  onChange={(e) => { const v = e.target.value; setBookingNails(v); if (v === "no") { setService(""); setSoakoff(""); } }}
                  className={selectCls}>
                  <option value="">Booking nails?</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>

                {bookingNails === "yes" && (
                  <div className="space-y-4 bg-stone-50 p-5 border border-stone-200">
                    <label htmlFor="service" className="sr-only">Service</label>
                    <select id="service" name="service" required value={service}
                      onChange={(e) => { const v = e.target.value; setService(v); if (!isLengthPriced(v)) setNailLength(""); setDuration(v ? 2 + (pedicure === "yes" ? 1 : 0) : pedicure === "yes" ? 1 : 0); }}
                      className={selectCls}>
                      <option value="">Select Service</option>
                      {/* Order and prices both come from utils/pricing.js, so
                          the menu can't drift from the price list. */}
                      {BOOKABLE_SERVICES.map((s) => (
                        <option key={s.value} value={s.value}>{serviceMenuLabel(s.value)}</option>
                      ))}
                    </select>
                    <label htmlFor="soakoff" className="sr-only">Soak-off</label>
                    <select id="soakoff" name="soakoff" value={soakoff} onChange={(e) => setSoakoff(e.target.value)} required className={selectCls}>
                      {/* "Soak-Off" as the placeholder read as an answer,
                          not a prompt — it's word-for-word one of the real
                          choices below, so the field looked pre-set to a $10
                          removal nobody had picked. */}
                      <option value="">Select removal</option>
                      <option value="none">No Soak-Off</option>
                      <option value="soak-off">Soak-Off — $10</option>
                      <option value="foreign">Foreign Soak-Off — $20</option>
                    </select>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="artLevel" className="sr-only">Art level</label>
                        <select id="artLevel" name="artLevel" value={artLevel} onChange={(e) => setArtLevel(e.target.value)} className={selectCls}>
                          <option value="">Art Level</option>
                          <option value="N/A">N/A</option>
                          <option value="Level 1">Level 1 — +$20</option>
                          <option value="Level 2">Level 2 — +$30</option>
                          <option value="Level 3">Level 3 — +$40</option>
                          <option value="Level 4">Level 4 — +$50</option>
                          <option value="French Tips">French Tips — +$15</option>
                        </select>
                      </div>
                      {/* A manicure has no length and isn't priced by one —
                          showing the field there only invites a wrong answer. */}
                      <div className={isLengthPriced(service) ? "" : "hidden"}>
                        <label htmlFor="Length" className="sr-only">Nail length</label>
                        <select id="Length" name="Length" value={nailLength} onChange={(e) => setNailLength(e.target.value)}
                          required={isLengthPriced(service)} className={selectCls}>
                          <option value="">Nail Length</option>
                          <option value="Small/Xtra Small">Short / Xtra Short</option>
                          <option value="Medium">Medium</option>
                          <option value="Large">Large</option>
                          <option value="XL">XL</option>
                          <option value="XXL">XXL</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                <label htmlFor="pedicure" className="sr-only">Booking a pedicure?</label>
                <select id="pedicure" name="pedicure" required value={pedicure} onChange={(e) => setPedicure(e.target.value)} className={selectCls}>
                  <option value="">Booking a pedicure?</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>

                {pedicure === "yes" && (
                  <div className="bg-stone-50 p-5 border border-stone-200">
                    <label htmlFor="pedicureType" className="sr-only">Pedicure type</label>
                    <select id="pedicureType" name="pedicureType" value={pedicureType} onChange={(e) => setPedicureType(e.target.value)} className={selectCls}>
                      <option value="">Select Pedicure Type</option>
                      <option value="Gel pedicure">Gel Pedicure — $50</option>
                      <option value="Gel pedicure + Acrylic big toes">Gel Pedicure + Acrylic Big Toes — $55</option>
                      <option value="Acrylic Pedicure">Acrylic Pedicure — $65</option>
                    </select>
                    {/* Saved on the booking as pedi_french and shown on Mya's
                        dashboard, so she knows before they sit down. */}
                    <label className="flex items-start gap-3 cursor-pointer mt-4">
                      <input type="checkbox" name="pediFrench" checked={pediFrench}
                        onChange={(e) => setPediFrench(e.target.checked)}
                        className="mt-0.5 w-4 h-4 border-stone-300 accent-rose-800 flex-shrink-0" />
                      <span className="text-sm text-stone-700 leading-relaxed">
                        Add <strong>french tips</strong> <span className="text-stone-500">(+{formatPrice(PEDI_FRENCH_CENTS)})</span>
                      </span>
                    </label>
                  </div>
                )}

                {bookingNails === "no" && pedicure === "no" && (
                  <p className="text-sm text-rose-800">Pick nails, a pedicure, or both to carry on.</p>
                )}

                {showPrice && (
                  <div className="border border-stone-200 bg-stone-50 px-5 py-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                        Estimated total
                      </span>
                      <span className="text-2xl font-bold text-rose-800">
                        {priceQuote.isFrom ? "from " : ""}{formatPrice(priceQuote.total)}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 mt-1.5 leading-relaxed">
                      $20 due now to book · {formatPrice(priceQuote.balanceCents)} at your appointment
                    </p>
                  </div>
                )}
              </div>

              {/* ── step 2 · date & time ─────────────────────────────── */}
              <div className={step === 2 ? "space-y-4" : "hidden"}>
                <h4 className="text-xs font-semibold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-2">Date &amp; Time</h4>
                <div className="calendar-wrapper bg-white border border-stone-200 p-4">
                  <Calendar
                    value={selectedDate ? new Date(selectedDate + "T00:00:00") : null}
                    onChange={(date) => {
                      const y = date.getFullYear();
                      const m = String(date.getMonth() + 1).padStart(2, "0");
                      const d = String(date.getDate()).padStart(2, "0");
                      setSelectedDate(`${y}-${m}-${d}`);
                    }}
                    tileDisabled={({ date }) => {
                      const iso = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
                      return !availableDates.includes(iso);
                    }}
                    tileClassName={({ date }) => {
                      const iso = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
                      return selectedDate === iso ? "selected-date-clean" : availableDates.includes(iso) ? "available-date-clean" : null;
                    }}
                    calendarType="US"
                    className="w-full"
                  />
                </div>
                <input type="hidden" name="date" value={selectedDate || ""} />
                <label htmlFor="start_time" className="sr-only">Appointment time</label>
                <select id="start_time" name="start_time" value={time} onChange={(e) => setTime(e.target.value)} required className={selectCls}>
                  <option value="">Select Time</option>
                  {timeOptions.map((t) => (<option key={t} value={t}>{formatTo12Hour(t)}</option>))}
                </select>
                {selectedDate && timeOptions.length === 0 && (
                  <p className="text-sm text-stone-500">No openings left that day — try another date.</p>
                )}
              </div>

              {/* ── step 3 · your details ────────────────────────────── */}
              <div className={step === 3 ? "space-y-8" : "hidden"}>

                {/* What they're about to pay for. Last chance to catch a
                    wrong date before Stripe takes the deposit. */}
                <div className="bg-stone-50 border border-stone-200 p-5">
                  <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">Your Appointment</p>
                  <dl className="space-y-1.5 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-stone-500">Service</dt>
                      <dd className="text-stone-900 font-medium text-right">{summaryService || "—"}</dd>
                    </div>
                    {bookingNails === "yes" && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-stone-500">Details</dt>
                        <dd className="text-stone-900 text-right">{summaryDetails || "—"}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-4">
                      <dt className="text-stone-500">When</dt>
                      <dd className="text-stone-900 font-medium text-right">
                        {selectedDate ? `${prettyDate(selectedDate)} at ${formatTo12Hour(time)}` : "—"}
                      </dd>
                    </div>
                  </dl>

                  {showPrice && (
                    <div className="mt-4 pt-4 border-t border-stone-200">
                      <dl className="space-y-1.5 text-sm">
                        {priceQuote.lines.map((line, i) => (
                          <div key={i} className="flex justify-between gap-4">
                            <dt className="text-stone-500">{line.label}</dt>
                            <dd className="text-stone-900">{formatPrice(line.cents)}</dd>
                          </div>
                        ))}
                        <div className="flex justify-between gap-4 pt-2 mt-2 border-t border-stone-200">
                          <dt className="text-stone-900 font-semibold">Estimated total</dt>
                          <dd className="text-stone-900 font-semibold">
                            {priceQuote.isFrom ? "from " : ""}{formatPrice(priceQuote.total)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-stone-500">Deposit today</dt>
                          <dd className="text-rose-800 font-semibold">{freeCode ? "$0, code applied" : formatPrice(priceQuote.depositCents)}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-stone-500">Balance at your appointment</dt>
                          <dd className="text-stone-900">{formatPrice(freeCode ? priceQuote.total : priceQuote.balanceCents)}</dd>
                        </div>
                      </dl>
                      <p className="text-xs text-stone-500 mt-3 leading-relaxed">
                        An estimate — your final price is confirmed at your appointment.
                        {priceQuote.isFrom && " Very long or highly detailed sets can run a little over."}
                      </p>
                    </div>
                  )}

                  {!showPrice && (
                    <div className="flex justify-between gap-4 pt-2 mt-2 border-t border-stone-200 text-sm">
                      <span className="text-stone-500">Due now</span>
                      <span className="text-rose-800 font-semibold">{freeCode ? "$0, code applied" : "$20 deposit"}</span>
                    </div>
                  )}
                  <button type="button" onClick={() => setStep(1)}
                    className="mt-3 text-xs text-rose-800 hover:text-rose-900 underline">
                    Change something
                  </button>
                </div>

                <div className="space-y-4">
                  <h4 className="text-xs font-semibold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-2">Personal Information</h4>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="name" className="sr-only">Full name</label>
                      <input id="name" type="text" name="name" placeholder="Full Name" required autoComplete="name" className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="instagram" className="sr-only">Instagram handle</label>
                      <input id="instagram" type="text" name="instagram" placeholder="Instagram Handle" required className={inputCls} />
                    </div>
                  </div>
                  <label htmlFor="phone" className="sr-only">Phone number</label>
                  <input id="phone" type="tel" name="phone" placeholder="Phone Number (e.g. 7021234567)" required
                    pattern="\d{10}" inputMode="numeric" autoComplete="tel" title="Enter 10-digit phone number" className={inputCls} />
                  <label htmlFor="email" className="sr-only">Email address</label>
                  <input id="email" type="email" name="email" placeholder="Email Address (for confirmation)" required autoComplete="email" className={inputCls} />
                </div>

                <div className="space-y-4">
                  <h4 className="text-xs font-semibold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-2">Additional Information</h4>
                  <label htmlFor="returning" className="sr-only">Returning client?</label>
                  <select id="returning" name="returning" required onChange={(e) => setIsReturning(e.target.value === "yes")} className={selectCls}>
                    <option value="">Returning client?</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                  {!isReturning && (
                    <>
                      <label htmlFor="referral" className="sr-only">Who referred you?</label>
                      <input id="referral" type="text" name="referral" required placeholder="Who referred you?" className={inputCls} />
                    </>
                  )}
                  <label htmlFor="notes" className="sr-only">Design ideas or special requests</label>
                  <textarea id="notes" name="notes" placeholder="Design ideas or special requests" rows="4"
                    className={`${inputCls} resize-none`} />

                  {/* Attached to the notes rather than given its own step —
                      a picture is how most people describe a set, so it
                      belongs with the words, not somewhere else. */}
                  <InspoUploader
                    /* The getter, not the value — the uuid is minted on the
                       first upload, so nothing is generated during server
                       rendering. */
                    bookingId={bookingIdOnce}
                    paths={inspoPaths}
                    onChange={setInspoPaths}
                    label="Inspo photos (optional)"
                    hint="Screenshots or saved pics of the look you want — Mya sees these with your booking."
                  />
                </div>

                <div>
                  {!codeOpen ? (
                    <button type="button" onClick={() => setCodeOpen(true)} className="text-sm text-rose-800 hover:text-rose-900 underline py-2">
                      Have a giveaway code?
                    </button>
                  ) : freeCode ? (
                    <p className="text-sm text-green-800" role="status">
                      Code applied. No deposit needed.{" "}
                      <button type="button" onClick={() => { setFreeCode(""); setCodeText(""); setCodeOpen(false); }} className="underline text-stone-600 py-2">Remove</button>
                    </p>
                  ) : (
                    <>
                      <label htmlFor="giveaway-code" className="block text-sm text-stone-700 mb-2">Giveaway code</label>
                      <div className="flex gap-3">
                        <input id="giveaway-code" type="text" value={codeText} autoComplete="off" autoCapitalize="characters" placeholder="MYA-XXXXXX"
                          onChange={(e) => { setCodeText(e.target.value); setCodeError(""); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCode(); } }}
                          className={`${inputCls} min-w-0`} />
                        <button type="button" onClick={applyCode} disabled={checkingCode || !codeText.trim()}
                          className="px-6 border border-stone-900 text-stone-900 text-sm font-medium flex-shrink-0 disabled:opacity-40">
                          {checkingCode ? "Checking…" : "Apply"}
                        </button>
                      </div>
                      {codeError && <p className="text-sm text-red-700 mt-2" role="alert">{codeError}</p>}
                    </>
                  )}
                </div>

                <div className="space-y-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input type="checkbox" name="confirmSMS" required className="mt-1 w-4 h-4 border-stone-300 accent-rose-800 flex-shrink-0" />
                    <span className="text-sm text-stone-700 leading-relaxed">
                      I agree to receive automated text messages from Mya&apos;s Nails Baby at the phone number provided: appointment confirmations, reminders and updates, plus marketing texts when I&apos;m due for my next set. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help. I agree to the{" "}
                      <Link href="/terms" className="text-rose-800 underline hover:text-rose-900">Terms of Service</Link> and{" "}
                      <Link href="/privacy" className="text-rose-800 underline hover:text-rose-900">Privacy Policy</Link>.
                    </span>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input type="checkbox" name="confirmPolicy" required className="mt-1 w-4 h-4 border-stone-300 accent-rose-800 flex-shrink-0" />
                    {freeCode ? (
                      <span className="text-sm text-stone-700">I understand my giveaway code works once and covers the <strong>$20 deposit</strong> only. If I can&apos;t make it, I&apos;ll reschedule at least 48 hours ahead or message Mya.</span>
                    ) : (
                      <span className="text-sm text-stone-700">I understand a <strong>$20 deposit</strong> is required to confirm my booking, and I authorize Mya&apos;s Nails Baby to save my card on file and charge a <strong>no-show fee of 50% of the remaining service</strong> (the service price minus the deposit) if I miss my appointment without notice.</span>
                    )}
                  </label>
                </div>
              </div>

              {/* ── navigation ───────────────────────────────────────── */}
              <div className="flex items-center gap-3 pt-2">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep(step - 1)}
                    className="border border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900 px-5 py-4 font-medium text-sm transition"
                  >
                    Back
                  </button>
                )}
                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => canAdvance && setStep(step + 1)}
                    disabled={!canAdvance}
                    className={`flex-1 py-4 font-medium text-sm tracking-wide transition active:scale-95 ${
                      canAdvance ? "bg-rose-800 hover:bg-rose-900 text-white btn-shimmer" : "bg-stone-200 text-stone-400 cursor-not-allowed"
                    }`}
                  >
                    {step === 1 ? "CHOOSE A DATE" : "ADD YOUR DETAILS"}
                  </button>
                ) : (
                  <button type="submit" disabled={isSubmitting}
                    className={`flex-1 py-4 font-medium text-sm tracking-wide transition active:scale-95 ${isSubmitting ? "bg-stone-300 text-stone-500 cursor-not-allowed" : "bg-rose-800 hover:bg-rose-900 text-white btn-shimmer"}`}>
                    {isSubmitting ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"/>
                        Processing...
                      </span>
                    ) : "CONFIRM BOOKING"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </section>

        {/* ── LOCATION ── */}
        <section className="py-14 border-b border-stone-200">
          <h3 className="text-5xl text-stone-900 text-center mb-6 section-title-accent" style={scriptHeading}>Location</h3>
          {(() => {
            // Until move day it shows where she is now and says where she's
            // going; from MOVE_DATE on, only the new suite.
            const studio = studioFor(today);
            const moving = studio === OLD_STUDIO;
            return (
              <>
                <p className="text-center text-stone-600 text-sm mb-2">
                  {[studio.name, studio.street, studio.cityLine].filter(Boolean).join(" · ")}
                </p>
                {moving && (
                  <p className="text-center text-rose-800 text-sm font-medium mb-2">
                    Moving {prettyDate(MOVE_DATE)}: {NEW_STUDIO.name}, {NEW_STUDIO.street}, {NEW_STUDIO.cityLine}.
                    Appointments from then on are at the new suite.
                  </p>
                )}
                <div className="mb-6" />
                <div className="border border-stone-200 overflow-hidden">
                  <iframe
                    title="Location"
                    src={mapEmbedUrl(studio)}
                    width="100%" height="360" style={{ border: 0 }} allowFullScreen="" loading="lazy" referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </>
            );
          })()}
        </section>

        {/* ── TAG ME ── */}
        <section className="py-14 text-center border-b border-stone-200">
          <p className="text-stone-500 text-sm uppercase tracking-widest mb-2">Thank you for booking with me</p>
          <h3 className="text-5xl text-stone-900 mb-3" style={scriptHeading}>Tag me in your nailfies!</h3>
          <a href="https://instagram.com/myasnailsbaby" onClick={() => trackEvent("instagram_click", { location: "tag_me" })} target="_blank" rel="noopener noreferrer"
            className="inline-block border border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900 px-6 py-2 text-sm font-medium transition mt-2">
            @myasnailsbaby
          </a>
        </section>

        {/* ── CONTACT DETAILS ── */}
        <section id="contact" className="py-14 border-b border-stone-200">
          <h3 className="text-5xl text-stone-900 text-center mb-12 section-title-accent" style={scriptHeading}>Contact Details</h3>
          <div className="grid sm:grid-cols-3 gap-6">
            {/* Hours */}
            <div className="bg-white border border-stone-200 p-6 card-lift">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-4 h-4 text-rose-800 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
                </svg>
                <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Hours</p>
              </div>
              <div className="space-y-1.5 text-sm text-stone-700">
                <p><span className="font-semibold text-stone-900">Mon – Tue</span> · 10:00AM – 8:00PM</p>
                <p><span className="font-semibold text-stone-900">Fri</span> · 8:00AM – 6:00PM</p>
                <p><span className="font-semibold text-stone-900">Sat</span> · 8:00AM – 4:00PM</p>
                <p className="text-rose-800 font-medium pt-1">Sun / Wed / Thu — Closed</p>
              </div>
            </div>
            {/* Contact */}
            <div className="bg-white border border-stone-200 p-6 card-lift">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-4 h-4 text-rose-800 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                  <path d="M2.25 6.338c0-1.01.993-1.761 1.965-1.455l11.197 3.527a1.5 1.5 0 0 1 0 2.855L4.215 14.792C3.243 15.098 2.25 14.347 2.25 13.338V6.338z"/><path d="M2.25 12h19.5"/>
                </svg>
                <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Contact</p>
              </div>
              <div className="space-y-3 text-sm">
                <a href="tel:7029818428" onClick={() => trackEvent("call_click")} className="flex items-center gap-2.5 text-stone-700 hover:text-rose-800 transition contact-icon group">
                  <svg className="w-3.5 h-3.5 text-stone-400 group-hover:text-rose-800 transition flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.338c0 10.43 8.476 18.9 18.9 18.9.945 0 1.85-.693 1.85-1.64V16.81a1.5 1.5 0 0 0-1.195-1.47l-4.434-.883a1.5 1.5 0 0 0-1.537.677l-.93 1.544a.375.375 0 0 1-.437.163 13.526 13.526 0 0 1-7.516-7.516.375.375 0 0 1 .164-.437l1.544-.93a1.5 1.5 0 0 0 .678-1.537l-.883-4.434A1.5 1.5 0 0 0 7.63 2.25H3.977c-.946 0-1.728.846-1.728 1.838v2.25z"/>
                  </svg>
                  (702) 981-8428
                </a>
                <a href="mailto:myasnailsbaby@gmail.com" className="flex items-center gap-2.5 text-stone-700 hover:text-rose-800 transition contact-icon group">
                  <svg className="w-3.5 h-3.5 text-stone-400 group-hover:text-rose-800 transition flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/>
                  </svg>
                  myasnailsbaby@gmail.com
                </a>
                <a href="https://instagram.com/myasnailsbaby" onClick={() => trackEvent("instagram_click", { location: "contact" })} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 text-stone-700 hover:text-rose-800 transition contact-icon group">
                  <svg className="w-3.5 h-3.5 text-stone-400 group-hover:text-rose-800 transition flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M7.75 2C4.574 2 2 4.574 2 7.75v8.5C2 19.426 4.574 22 7.75 22h8.5C19.426 22 22 19.426 22 16.25v-8.5C22 4.574 19.426 2 16.25 2h-8.5zm0 1.5h8.5A5.25 5.25 0 0 1 21.5 8.75v6.5A5.25 5.25 0 0 1 16.25 20.5h-8.5A5.25 5.25 0 0 1 2.5 15.25v-6.5A5.25 5.25 0 0 1 7.75 3.5zM12 7.25A4.75 4.75 0 1 0 16.75 12 4.75 4.75 0 0 0 12 7.25zM12 8.75a3.25 3.25 0 1 1-3.25 3.25A3.25 3.25 0 0 1 12 8.75zm5.75-.5a1.25 1.25 0 1 1-1.25-1.25 1.25 1.25 0 0 1 1.25 1.25z"/>
                  </svg>
                  @myasnailsbaby
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ── FOOTER ── */}
        <footer className="py-8 text-center">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-stone-400">
            {/* A crawlable link to the Henderson page — the homepage is the
                page Google trusts most, so what it links to gets found. */}
            <Link href="/henderson" className="hover:text-stone-700 transition">Henderson Nail Studio</Link>
            <span>·</span>
            <Link href="/terms" className="hover:text-stone-700 transition">Terms of Service</Link>
            <span>·</span>
            <Link href="/privacy" className="hover:text-stone-700 transition">Privacy Policy</Link>
            <span>·</span>
            <Link href="/reschedule" className="hover:text-stone-700 transition">Reschedule Appointment</Link>
            {/* Cancelling online is off: Mya would rather clients text her so
                she can handle the deposit case by case. Rescheduling stays. */}
            {CLIENT_CANCEL_ENABLED && (
              <>
                <span>·</span>
                <Link href="/cancel-appointment" className="hover:text-stone-700 transition">Cancel Appointment</Link>
              </>
            )}
            {/* No "Dashboard Login" link here. A link on the homepage is how
                Google found /login and showed it as a sitelink under her name
                in search. Mya gets to her dashboard from her bookmark:
                myasnailsbaby.com/login */}
          </div>
        </footer>

      </div>

      {/* Calendar Styles */}
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap');

        /* Rose-gold accent line under section headings */
        .section-title-accent {
          position: relative;
          display: inline-block;
        }
        .section-title-accent::after {
          content: '';
          position: absolute;
          bottom: -10px;
          left: 50%;
          transform: translateX(-50%);
          width: 72px;
          height: 1.5px;
          background: linear-gradient(90deg, transparent, #9f1239, #c9848c, #e8b4b8, #c9848c, #9f1239, transparent);
        }

        /* Standalone rose-gold divider line */
        .rg-divider {
          height: 1px;
          background: linear-gradient(90deg, transparent 0%, #c9848c 30%, #e8b4b8 50%, #c9848c 70%, transparent 100%);
          margin: 0;
          opacity: 0.6;
        }

        /* Card hover lift */
        .card-lift {
          transition: box-shadow 0.2s ease, transform 0.2s ease;
        }
        .card-lift:hover {
          box-shadow: 0 8px 28px rgba(0,0,0,0.10), 0 2px 6px rgba(185,104,121,0.08);
          transform: translateY(-3px);
        }

        /* Policy card — rose-gold lift + gradient top accent on hover */
        .policy-card {
          position: relative;
          transition: border-color 0.25s ease, box-shadow 0.25s ease, transform 0.25s ease;
          overflow: hidden;
        }
        .policy-card::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 2px;
          background: linear-gradient(90deg, transparent, #9f1239, #c9848c, #e8b4b8, #c9848c, #9f1239, transparent);
          opacity: 0;
          transition: opacity 0.25s ease;
        }
        .policy-card:hover::before {
          opacity: 1;
        }
        .policy-card:hover {
          border-color: #c9848c;
          box-shadow: 0 10px 32px rgba(201,132,140,0.22), 0 2px 8px rgba(159,18,57,0.10);
          transform: translateY(-5px);
        }

        /* Button shimmer on hover */
        .btn-shimmer {
          position: relative;
          overflow: hidden;
        }
        .btn-shimmer::after {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 60%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.15), transparent);
          transition: left 0.4s ease;
        }
        .btn-shimmer:hover::after {
          left: 150%;
        }

        /* Nav link underline slide */
        .nav-slide {
          position: relative;
        }
        .nav-slide::after {
          content: '';
          position: absolute;
          bottom: -2px;
          left: 0;
          width: 0;
          height: 1px;
          background: #c9848c;
          transition: width 0.2s ease;
        }
        .nav-slide:hover::after {
          width: 100%;
        }

        /* Icon hover in contact cards */
        .contact-icon {
          transition: color 0.2s ease;
        }
        .contact-icon:hover {
          color: #9f1239 !important;
        }
        .calendar-wrapper .react-calendar {
          border: none !important;
          font-family: inherit;
          width: 100%;
        }
        .calendar-wrapper .react-calendar__tile {
          border: 1px solid #e7e5e4 !important;
          background: white !important;
          padding: 12px !important;
          transition: all 0.15s !important;
          font-size: 13px;
          color: #57534e;
        }
        .calendar-wrapper .react-calendar__tile:hover:enabled {
          background: #fafaf9 !important;
          border-color: #78716c !important;
        }
        .calendar-wrapper .react-calendar__tile--now {
          background: #fafaf9 !important;
          font-weight: 600 !important;
        }
        .calendar-wrapper .available-date-clean {
          background: white !important;
          color: #1c1917 !important;
          font-weight: 700 !important;
          border-color: #78716c !important;
        }
        .calendar-wrapper .selected-date-clean {
          background: #9f1239 !important;
          color: white !important;
          font-weight: 700 !important;
          border-color: #9f1239 !important;
        }
        .calendar-wrapper .react-calendar__tile:disabled {
          background: #fafaf9 !important;
          color: #d6d3d1 !important;
          border-color: #f5f5f4 !important;
          cursor: default !important;
        }
        .calendar-wrapper .react-calendar__navigation {
          background: transparent !important;
          margin-bottom: 10px !important;
        }
        .calendar-wrapper .react-calendar__navigation button {
          color: #1c1917 !important;
          font-weight: 600 !important;
          font-size: 14px;
        }
        .calendar-wrapper .react-calendar__navigation button:hover {
          background: #fafaf9 !important;
        }
        .calendar-wrapper .react-calendar__month-view__weekdays {
          font-weight: 600 !important;
          color: #78716c !important;
          font-size: 11px;
          text-transform: uppercase;
        }
        .calendar-wrapper .react-calendar__month-view__weekdays__weekday abbr {
          text-decoration: none !important;
        }
      `}</style>
    </main>
  );
}
