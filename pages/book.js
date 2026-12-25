import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { v4 as uuidv4 } from "uuid";
import Seo from "@/components/Seo";
import Logo from "@/components/Logo";
import DatePicker from "@/components/DatePicker";
import { InspoUploader } from "@/components/InspoPhotos";
import { supabase } from "@/utils/supabaseClient";
import { encodeInspoPaths } from "@/utils/inspo";
import { CONTACT } from "@/utils/seo";
import { hoursUntil, prettyDate, vegasParts } from "@/utils/time";
import {
  ART_LEVELS, DEPOSIT_CENTS, LENGTH_OPTIONS, PEDICURES, PEDI_FRENCH_CENTS, REMOVALS, SERVICES,
  formatPrice, hasQuote, isLengthPriced, quote,
} from "@/utils/pricing";
import { trackEvent } from "@/utils/analytics";

// What each choice is called on this page, next to the value that's stored on
// the booking. Prices always come from utils/pricing.js.
const SERVICE_TILES = [
  ["Gel-X", "Gel-X"],
  ["Acrylic", "Acrylic"],
  ["Hard Gel with Tips", "Hard gel + tips"],
  ["Hard Gel Manicure", "Hard gel mani"],
  ["Structure Gel Manicure", "Structure gel"],
  ["Gel Manicure", "Gel mani"],
  ["Basic Manicure", "Basic manicure, no polish"],
];
const LENGTH_NAMES = { "Small/Xtra Small": "XS / S", Medium: "M", Large: "L", XL: "XL", XXL: "XXL" };
const ART_TILES = [
  ["N/A", "No art"],
  ["French Tips", "French tips"],
  ["Level 1", "Level 1"],
  ["Level 2", "Level 2"],
  ["Level 3", "Level 3"],
  ["Level 4", "Level 4"],
];
const REMOVAL_TILES = [["none", "None"], ["soak-off", "Soak off"], ["foreign", "Foreign soak off"]];
const PEDI_TILES = [
  ["Gel pedicure", "Gel pedicure"],
  ["Gel pedicure + Acrylic big toes", "Gel, acrylic big toes"],
  ["Acrylic Pedicure", "Acrylic pedicure"],
];
const nameIn = (tiles, value) => tiles.find(([v]) => v === value)?.[1] ?? "";

const DEPOSIT = formatPrice(DEPOSIT_CENTS);
const STEP_NAMES = ["Service", "Date", "Details"]; // analytics labels

/** "14:00" → "2 PM" */
const hourLabel = (t) => {
  const h = parseInt(t, 10);
  return `${h % 12 || 12} ${h >= 12 ? "PM" : "AM"}`;
};
const longDate = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

const box = "relative flex cursor-pointer rounded-[14px] border has-focus-visible:ring-2 has-focus-visible:ring-maroon has-focus-visible:ring-offset-2";
const boxOn = "border-maroon bg-tint font-semibold ring-1 ring-inset ring-maroon";
const boxOff = "border-line bg-white font-medium hover:bg-tint";
const heading = "font-gabarito text-[22px] leading-[26px] font-semibold";
const cta = "flex h-14 w-full cursor-pointer items-center justify-center rounded-[14px] bg-maroon text-[18px] font-semibold text-white hover:bg-maroon-dark disabled:cursor-wait disabled:opacity-60";

/** A tappable choice. A real radio underneath, so keyboards and screen
 *  readers get it for free. `stacked` puts the price under the name. */
function Tile({ group, value, chosen, onPick, name, price, stacked = false, className = "" }) {
  const on = chosen === value;
  const layout = stacked ? "h-[76px] flex-col justify-center px-4"
    : `h-14 items-center gap-1 px-3.5 max-[359px]:px-2.5 sm:px-4 ${price ? "justify-between" : "justify-center"}`;
  return (
    <label className={`${box} ${on ? boxOn : boxOff} ${layout} ${className}`}>
      <input type="radio" name={group} value={value} checked={on} onChange={() => onPick(value)} className="sr-only" />
      <span className={`text-[16px] leading-[22px] whitespace-nowrap max-[359px]:text-[15px] min-[390px]:text-[17px] ${on && !price ? "text-maroon" : ""}`}>{name}</span>
      {price && <span className={`text-[15px] leading-5 tabular-nums ${on ? "text-maroon" : "font-normal text-muted"}`}>{price}</span>}
    </label>
  );
}

function Group({ id, title, children, note }) {
  return (
    <fieldset id={id} className="min-w-0 scroll-mt-6">
      <legend className={`${heading} mb-3`}>{title}</legend>
      {children}
      {note && <p className="mt-3 text-[15px] leading-[22px] text-muted">{note}</p>}
    </fieldset>
  );
}

function Field({ label, name, error, as: Tag = "input", ...props }) {
  return (
    <div>
      <label htmlFor={name} className="mb-2 block text-[16px] leading-5 font-medium">{label}</label>
      <Tag id={name} name={name} className="field" aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined} {...props} />
      {error && <p id={`${name}-error`} role="alert" className="mt-2 text-[15px] text-red-700">{error}</p>}
    </div>
  );
}

export default function Book() {
  const router = useRouter();

  // ── what they want ──
  const [what, setWhat] = useState("nails"); // nails | pedicure | both
  const [service, setService] = useState("");
  const [length, setLength] = useState("");
  const [artLevel, setArtLevel] = useState("N/A");
  const [soakoff, setSoakoff] = useState("");
  const [pedicureType, setPedicureType] = useState("");
  const [pediFrench, setPediFrench] = useState(false);
  // ── when ──
  const [dates, setDates] = useState(null); // null while loading
  const [datesFailed, setDatesFailed] = useState(false);
  const [date, setDate] = useState("");
  const [times, setTimes] = useState(null);
  const [timesFailed, setTimesFailed] = useState(false);
  const [time, setTime] = useState("");
  // ── who ──
  const [returning, setReturning] = useState("");
  const [inspoPaths, setInspoPaths] = useState([]);
  const [phoneError, setPhoneError] = useState("");
  // Giveaway code: `freeCode` is one the server said is good.
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeText, setCodeText] = useState("");
  const [freeCode, setFreeCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);

  const [nudge, setNudge] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const nails = what !== "pedicure";
  const pedi = what !== "nails";
  const byLength = nails && isLengthPriced(service);
  const duration = (nails ? 2 : 0) + (pedi ? 1 : 0);

  // First thing still missing on step 1, as [where it is, what to say].
  const missing =
    nails && !service ? ["services", "Pick a service first."]
    : byLength && !length ? ["length", "Pick a length first."]
    : nails && !soakoff ? ["removal", "Pick a removal option, or None."]
    : pedi && !pedicureType ? ["pedicure", "Pick a pedicure first."]
    : null;

  const price = quote({
    bookingNails: nails ? "yes" : "no", service, length, artLevel, soakoff,
    pedicure: pedi ? "yes" : "no", pedicureType, pediFrench,
  });
  // No figure until the base set has a price, or "$20" for art alone would
  // read as the whole appointment.
  const showPrice = hasQuote(price) && !(nails && (!service || (byLength && !length))) && !(pedi && !pedicureType);
  const total = `${formatPrice(price.total)}${price.isFrom ? "+" : ""}`;
  const atVisit = `${formatPrice(freeCode ? price.total : price.balanceCents)}${price.isFrom ? "+" : ""}`;

  const summary = [
    nails && nameIn(SERVICE_TILES, service),
    byLength && LENGTH_NAMES[length],
    nails && service && artLevel !== "N/A" && nameIn(ART_TILES, artLevel),
    nails && soakoff && soakoff !== "none" && nameIn(REMOVAL_TILES, soakoff),
    pedi && nameIn(PEDI_TILES, pedicureType),
    pedi && pedicureType && pediFrench && "French tips on toes",
  ].filter(Boolean).join(", ");

  // The step lives in the address (/book?step=2) so the phone's own back
  // button goes back a step instead of leaving. A refresh loses the choices,
  // so it lands on the first step that still needs one.
  const asked = Number(router.query.step) || 1;
  const step = asked >= 2 && missing ? 1 : asked >= 3 && !time ? 2 : Math.min(Math.max(asked, 1), 3);
  const goTo = (n) => router.push(n > 1 ? `/book?step=${n}` : "/book", undefined, { shallow: true });

  // Count each step the first time a visitor reaches it, so going back and
  // forth doesn't inflate the numbers. Move focus to the new step's heading.
  const maxStep = useRef(1);
  const lastStep = useRef(1);
  const titleRef = useRef(null);
  useEffect(() => {
    if (step > maxStep.current) {
      maxStep.current = step;
      trackEvent("booking_step", { step: STEP_NAMES[step - 1] });
    }
    if (step !== lastStep.current) {
      lastStep.current = step;
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [step]);

  /**
   * The booking's id, minted on first use: inspo photos are uploaded before
   * the booking exists, and this is what their storage paths are keyed to.
   * A ref, and lazy, so no uuid is generated during server rendering.
   */
  const bookingIdRef = useRef(null);
  const bookingIdOnce = () => (bookingIdRef.current ??= uuidv4());

  // Coming back from Stripe with the back button can restore this page frozen
  // mid-submit.
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) setSubmitting(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from("availability").select("date");
      if (error) {
        console.error("Failed to fetch available dates:", error.message);
        setDatesFailed(true);
        return;
      }
      // The Vegas date 24 hours from now.
      const min = vegasParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;
      setDates([...new Set(data.map((d) => d.date).filter((d) => d >= min))]);

      // Only a nudge: the server works out for itself which days have passed.
      if (data.some((d) => d.date < min)) {
        fetch("/api/cleanup-old-availability", { method: "POST" })
          .catch((err) => console.error("Cleanup error:", err));
      }
    })();
  }, []);

  useEffect(() => {
    setTime("");
    setTimes(null);
    setTimesFailed(false);
    if (!date) return;
    // Tapping through days quickly must not let a slow answer for an earlier
    // one overwrite the day that's showing.
    let current = true;
    (async () => {
      const [day, booked] = await Promise.all([
        supabase.from("availability").select("start_time, end_time").eq("date", date).single(),
        supabase.rpc("get_booked_slots", { p_date: date }),
      ]);
      if (!current) return;
      if (day.error || booked.error) {
        console.error("Couldn't load times:", (day.error || booked.error).message);
        setTimesFailed(true);
        return;
      }
      const hour = (t) => parseInt(String(t).split(":")[0], 10);
      const taken = booked.data.map((b) => ({ start: hour(b.start_time), end: hour(b.end_time) }));
      const open = [];
      for (let h = hour(day.data.start_time); h <= hour(day.data.end_time) - duration; h++) {
        const t = `${String(h).padStart(2, "0")}:00`;
        const overlaps = taken.some((r) => h < r.end && h + duration > r.start);
        if (!overlaps && hoursUntil(date, t) >= 24) open.push(t);
      }
      setTimes(open);
    })();
    return () => { current = false; };
  }, [date, duration]);

  const next = () => {
    if (missing) {
      setNudge(missing[1]);
      document.getElementById(missing[0])?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (step === 2 && !time) return setNudge(date ? "Pick a time first." : "Pick a date first.");
    setNudge("");
    goTo(step + 1);
  };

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
    if (submitting) return;
    setSubmitError("");
    const form = new FormData(e.currentTarget);

    // However they typed it, the booking stores ten digits.
    const phone = form.get("phone").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (phone.length !== 10) {
      setPhoneError("Enter a 10-digit phone number.");
      document.getElementById("phone")?.focus();
      return;
    }
    // Typed a code but never applied it: don't send them to pay by surprise.
    if (codeText.trim() && !freeCode) {
      setCodeError("Tap Apply to use your code, or clear it to pay the deposit.");
      document.getElementById("giveaway-code")?.focus();
      return;
    }
    setSubmitting(true);

    // Same id the inspo photos were uploaded under, so their paths resolve.
    const id = bookingIdOnce();
    const booking = {
      name: form.get("name"),
      instagram: form.get("instagram"),
      phone,
      email: form.get("email"),
      service: nails ? service : null,
      artLevel: nails ? artLevel : null,
      length: byLength ? length : "",
      soakoff: nails ? soakoff : null,
      pedicure: pedi ? "yes" : "no",
      pedicure_type: pedi ? pedicureType : "",
      pedi_french: pedi && pediFrench ? "yes" : "no",
      booking_nails: nails ? "yes" : "no",
      date,
      start_time: time,
      duration,
      notes: form.get("notes"),
      returning,
      referral: form.get("referral"),
    };

    const post = async (url, body) => {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { ok: res.ok, json: await res.json() };
    };

    try {
      const check = await post("/api/book", { id, ...booking });
      if (check.json.error && !check.ok) {
        // Usually "that time was just taken": say so instead of "try again".
        trackEvent("booking_error");
        setSubmitError(check.json.error);
        setSubmitting(false);
        return;
      }
      if (!check.json.success) throw new Error("Booking failed");

      const bookingMetadata = {
        booking_id: id,
        ...booking,
        marketing_ok: form.get("marketing") ? "yes" : "no",
        inspo_urls: encodeInspoPaths(inspoPaths),
      };
      const event = { service: booking.service, pedicure: booking.pedicure };

      if (freeCode) {
        const free = await post("/api/redeem-code", { code: freeCode, bookingMetadata });
        if (!free.ok) {
          setSubmitError(free.json.error || "Something went wrong. Please try again.");
          setSubmitting(false);
          return;
        }
        trackEvent("booking_submitted", event);
        sessionStorage.setItem("free_booking", JSON.stringify(bookingMetadata));
        window.location.href = "/success?free=1";
        return;
      }

      const pay = await post("/api/create-checkout-session", { bookingMetadata });
      if (!pay.ok) throw new Error(pay.json.error || "Stripe checkout failed");
      trackEvent("booking_submitted", event);
      window.location.href = pay.json.url; // button stays busy while it opens
    } catch (err) {
      console.error("Error during booking:", err.message);
      trackEvent("booking_error");
      setSubmitError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  };

  const title = "outline-none font-gabarito font-semibold";
  const contactMe = (
    <>message me <a href={CONTACT.instagram} target="_blank" rel="noopener noreferrer" className="font-medium text-maroon underline">@myasnailsbaby</a>.</>
  );
  const check = "mt-0.5 h-6 w-6 flex-none cursor-pointer accent-maroon";

  return (
    <main className="mnb min-h-screen bg-white">
      <Seo
        path="/book"
        title="Book a Nail Appointment"
        description="Book Gel-X, acrylic, hard gel, manicures and pedicures in Henderson, NV. See the price as you pick, choose a time, and hold it with a $20 deposit."
      />

      <header className="rounded-b-[40px] bg-blush px-5 pt-2 pb-6">
        <div className="mx-auto max-w-[640px]">
          <div className="flex h-12 items-center justify-between text-[16px]">
            {step === 1
              ? <Link href="/" aria-label="Home"><Logo className="h-12 w-auto" /></Link>
              : <button type="button" onClick={() => goTo(step - 1)} className="h-12 cursor-pointer pr-6 font-semibold text-maroon">Back</button>}
            <span className="font-medium text-muted">Step {step} of 3</span>
          </div>
          <div className="mt-2 flex gap-2" aria-hidden="true">
            {[1, 2, 3].map((n) => <span key={n} className={`h-1 flex-1 rounded-[2px] ${n <= step ? "bg-maroon" : "bg-[#e9b4bd]"}`} />)}
          </div>

          {step === 1 && (
            <div className="mt-4 flex items-end justify-between gap-4">
              <div>
                <h1 ref={titleRef} tabIndex={-1} className={`${title} text-[34px] leading-[38px] tracking-[-0.02em]`}>Book</h1>
                <p className="mt-1 min-h-[22px] text-[16px] leading-[22px] text-muted">{summary}</p>
              </div>
              <p aria-live="polite" className="min-h-[42px] font-gabarito text-[40px] leading-[42px] font-semibold text-maroon tabular-nums">{showPrice && total}</p>
            </div>
          )}
          {step === 2 && (
            <div className="mt-6 flex items-center justify-between gap-4">
              <p className="text-[17px] leading-[23px] font-medium">{summary}</p>
              <p className="font-gabarito text-[24px] leading-7 font-semibold text-maroon tabular-nums">{showPrice && total}</p>
            </div>
          )}
          {step === 3 && (
            <div className="mt-7">
              <h1 ref={titleRef} tabIndex={-1} className={`${title} text-[26px] leading-[30px] tracking-[-0.01em]`}>{prettyDate(date)} at {hourLabel(time)}</h1>
              <p className="text-[16px] leading-6 text-muted">{summary}</p>
              <dl className="mt-4 space-y-2 text-[16px] leading-6 tabular-nums">
                {showPrice && <>
                  <div className="flex justify-between"><dt>Estimated total</dt><dd>{total}</dd></div>
                  <div className="flex justify-between"><dt>At your appointment</dt><dd>{atVisit}</dd></div>
                </>}
                <div className="flex justify-between text-[18px] font-bold text-maroon"><dt>Due today</dt><dd>{freeCode ? "$0" : DEPOSIT}</dd></div>
              </dl>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-[640px] px-5 pt-8 pb-12 sm:max-w-[680px]">
        {/* ── 1 · what ── */}
        <div className={step === 1 ? "space-y-9" : "hidden"}>
          <fieldset>
            <legend className="sr-only">What are you booking?</legend>
            <div className="flex gap-6 border-b border-[#f0d3d6]">
              {[["nails", "Nails"], ["pedicure", "Pedicure"], ["both", "Both"]].map(([v, label]) => (
                <label key={v} className={`relative -mb-px flex h-12 cursor-pointer items-center border-b-2 text-[18px] has-focus-visible:ring-2 has-focus-visible:ring-maroon ${what === v ? "border-maroon font-semibold text-maroon" : "border-transparent font-medium text-muted"}`}>
                  <input type="radio" name="what" value={v} checked={what === v} onChange={() => { setWhat(v); setNudge(""); }} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {nails && <>
            <Group id="services" title="Services">
              <div className="grid grid-cols-2 gap-2">
                {SERVICE_TILES.map(([v, label]) => {
                  const wide = v === "Basic Manicure";
                  const s = SERVICES[v];
                  return <Tile key={v} group="service" value={v} chosen={service} onPick={setService} name={label} stacked={!wide}
                    className={wide ? "col-span-2" : ""} price={s.lengths ? `from ${formatPrice(s.lengths[0])}` : formatPrice(s.flat)} />;
                })}
              </div>
            </Group>

            {byLength && (
              <Group id="length" title="Length">
                <div className="flex rounded-[14px] border border-line p-1">
                  {LENGTH_OPTIONS.map((v, i) => {
                    const on = length === v;
                    const top = SERVICES[service].openEnded && i === LENGTH_OPTIONS.length - 1 ? "+" : "";
                    return (
                      <label key={v} className={`relative flex h-14 flex-1 cursor-pointer flex-col items-center justify-center rounded-[11px] has-focus-visible:ring-2 has-focus-visible:ring-maroon has-focus-visible:ring-offset-2 ${on ? "bg-maroon font-semibold text-white" : "font-medium hover:bg-tint"}`}>
                        <input type="radio" name="length" value={v} checked={on} onChange={() => setLength(v)} className="sr-only" />
                        <span className="text-[17px] leading-[21px]">{LENGTH_NAMES[v]}</span>
                        <span className={`text-[14px] leading-[18px] tabular-nums ${on ? "font-medium" : "font-normal text-muted"}`}>{formatPrice(SERVICES[service].lengths[i])}{top}</span>
                      </label>
                    );
                  })}
                </div>
              </Group>
            )}

            <Group id="art" title="Nail art" note="Final price will be confirmed at appointment.">
              <div className="grid grid-cols-2 gap-2">
                {ART_TILES.map(([v, label]) => <Tile key={v} group="art" value={v} chosen={artLevel} onPick={setArtLevel} name={label} price={`+${formatPrice(ART_LEVELS[v])}`} />)}
              </div>
            </Group>

            <Group id="removal" title="Removal">
              <div className="space-y-2">
                {REMOVAL_TILES.map(([v, label]) => <Tile key={v} group="removal" value={v} chosen={soakoff} onPick={setSoakoff} name={label} price={`+${formatPrice(REMOVALS[v])}`} />)}
              </div>
            </Group>
          </>}

          {pedi && (
            <Group id="pedicure" title="Pedicure" note={nails ? undefined : "Final price will be confirmed at appointment."}>
              <div className="space-y-2">
                {PEDI_TILES.map(([v, label]) => <Tile key={v} group="pedicure" value={v} chosen={pedicureType} onPick={setPedicureType} name={label} price={formatPrice(PEDICURES[v])} />)}
                {/* Saved on the booking as pedi_french and shown on Mya's
                    dashboard, so she knows before they sit down. */}
                <label className={`${box} h-14 items-center gap-3 px-3.5 sm:px-4 ${pediFrench ? boxOn : boxOff}`}>
                  <input type="checkbox" checked={pediFrench} onChange={(e) => setPediFrench(e.target.checked)} className="h-5 w-5 accent-maroon" />
                  <span className="flex-1 text-[16px] min-[390px]:text-[17px]">Add French tips</span>
                  <span className={`text-[15px] ${pediFrench ? "text-maroon" : "font-normal text-muted"}`}>+{formatPrice(PEDI_FRENCH_CENTS)}</span>
                </label>
              </div>
            </Group>
          )}

          <div className="text-center">
            {nudge && missing && <p role="alert" className="mb-3 text-[16px] font-medium text-maroon">{missing[1]}</p>}
            <button type="button" onClick={next} className={cta}>Choose a date</button>
            <p className="mt-2 text-[15px] leading-[22px] text-muted">{DEPOSIT} deposit today, the rest at your appointment</p>
          </div>
        </div>

        {/* ── 2 · when ── */}
        {step === 2 && (
          <div className="space-y-8">
            <div className="space-y-5">
              <h1 ref={titleRef} tabIndex={-1} className={`${title} text-[34px] leading-[38px] tracking-[-0.02em]`}>Date and time</h1>
              {datesFailed ? <p className="text-[17px]">Dates didn’t load. Refresh to try again, or {contactMe}</p>
                : !dates ? <p className="text-[17px] text-muted">Loading dates…</p>
                : !dates.length ? <p className="text-[17px]">No openings right now. For the next ones, {contactMe}</p>
                : <>
                    <DatePicker open={dates} value={date} onChange={(d) => { setDate(d); setNudge(""); }} />
                    <p className="text-[15px] leading-[22px] text-muted">Pink days have openings.</p>
                  </>}
            </div>

            {date && (
              <fieldset className="min-w-0">
                <legend className={`${heading} mb-3`}>{longDate(date)}</legend>
                <div aria-live="polite">
                  {timesFailed ? <p>Times didn’t load. Tap another day, then try this one again.</p>
                    : !times ? <p className="text-muted">Loading times…</p>
                    : !times.length ? <p>No openings left that day. Try another date.</p>
                    : <div className="grid grid-cols-3 gap-2">
                        {times.map((t) => <Tile key={t} group="time" value={t} chosen={time} onPick={(v) => { setTime(v); setNudge(""); }} name={hourLabel(t)} />)}
                      </div>}
                </div>
              </fieldset>
            )}

            <div>
              {nudge && <p role="alert" className="mb-3 text-center text-[16px] font-medium text-maroon">{nudge}</p>}
              <button type="button" onClick={next} className={cta}>Next</button>
            </div>
          </div>
        )}

        {/* ── 3 · who ── stays mounted, so going back a step keeps what they
            typed. */}
        <form onSubmit={handleSubmit} className={step === 3 ? "space-y-6" : "hidden"}>
          <h2 className="font-gabarito text-[28px] leading-8 font-semibold tracking-[-0.01em]">Your details</h2>
          <Field label="Full name" name="name" type="text" placeholder="First and last" required autoComplete="name" />
          <Field label="Instagram" name="instagram" type="text" placeholder="@yourhandle" required autoCapitalize="none" autoCorrect="off" />
          <Field label="Phone" name="phone" type="tel" placeholder="(702) 555-0123" required autoComplete="tel" error={phoneError} onChange={() => setPhoneError("")} />
          <Field label="Email, for your confirmation" name="email" type="email" placeholder="you@email.com" required autoComplete="email" />

          <fieldset>
            <legend className="mb-2 text-[16px] leading-5 font-medium">Returning client?</legend>
            <div className="grid grid-cols-2 gap-2">
              {[["yes", "Yes"], ["no", "No"]].map(([v, label]) => (
                <label key={v} className={`${box} h-14 items-center justify-center text-[17px] ${returning === v ? `${boxOn} text-maroon` : boxOff}`}>
                  <input type="radio" name="returning" value={v} required checked={returning === v} onChange={() => setReturning(v)} className="absolute inset-0 cursor-pointer opacity-0" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {returning === "no" && <Field label="Who referred you?" name="referral" type="text" placeholder="A friend, Instagram, Google" required />}

          <Field label="Notes" name="notes" as="textarea" rows={4} maxLength={500} placeholder="Colors, shape, design ideas" />
          <InspoUploader big bookingId={bookingIdOnce} paths={inspoPaths} onChange={setInspoPaths} label="Add inspo photos" />

          <div>
            {!codeOpen ? (
              <button type="button" onClick={() => setCodeOpen(true)} className="cursor-pointer py-2 text-[16px] font-medium text-maroon underline underline-offset-2">Have a giveaway code?</button>
            ) : freeCode ? (
              <p className="text-[16px]" role="status">
                Code applied. No deposit needed.{" "}
                <button type="button" onClick={() => { setFreeCode(""); setCodeText(""); setCodeOpen(false); }} className="cursor-pointer py-2 text-muted underline">Remove</button>
              </p>
            ) : (
              <>
                <label htmlFor="giveaway-code" className="mb-2 block text-[16px] leading-5 font-medium">Giveaway code</label>
                <div className="flex gap-2">
                  <input id="giveaway-code" type="text" value={codeText} autoComplete="off" autoCapitalize="characters" placeholder="MYA-XXXXXX"
                    onChange={(e) => { setCodeText(e.target.value); setCodeError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCode(); } }}
                    className="field min-w-0" />
                  <button type="button" onClick={applyCode} disabled={checkingCode || !codeText.trim()}
                    className="flex-none cursor-pointer rounded-[14px] border border-maroon px-5 text-[16px] font-semibold text-maroon hover:bg-tint disabled:cursor-default disabled:opacity-50">
                    {checkingCode ? "Checking…" : "Apply"}
                  </button>
                </div>
                {codeError && <p className="mt-2 text-[15px] text-red-700" role="alert">{codeError}</p>}
              </>
            )}
          </div>

          {/* Marketing texts have to be optional and asked for on their own.
              The appointment texts are covered in the small print below. */}
          <label className="flex cursor-pointer items-start gap-3 text-[16px] leading-6">
            <input type="checkbox" name="marketing" className={check} />
            <span>Optional: Mya’s Nails Baby can send me automated marketing texts, like when I’m due for a new set.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-[16px] leading-6">
            <input type="checkbox" name="confirmPolicy" required className={check} />
            <span>{freeCode
              ? "My giveaway code works once and only covers the $20 deposit. If I can’t make it, I’ll reschedule or message you at least 48 hours before."
              : "Save my card. If I no-show without notice, Mya’s Nails Baby can charge it 50% of my remaining balance."}</span>
          </label>

          {submitError && <p role="alert" className="text-[16px] font-medium text-red-700">{submitError}</p>}
          <button type="submit" disabled={submitting} className={cta}>
            {submitting ? "One moment…" : freeCode ? "Book appointment" : `Pay ${DEPOSIT} deposit`}
          </button>
          <p className="text-[14px] leading-5 text-muted">
            {!freeCode && "Deposit is non-refundable. "}You’ll get automated texts about your appointment. Message frequency varies, message and data rates may apply. Reply STOP to opt out, HELP for help. By booking you agree to the{" "}
            <Link href="/terms" target="_blank" className="underline">Terms</Link> and <Link href="/privacy" target="_blank" className="underline">Privacy Policy</Link>.
          </p>
        </form>
      </div>
    </main>
  );
}
