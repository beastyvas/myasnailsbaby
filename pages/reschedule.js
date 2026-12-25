import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Seo from "@/components/Seo";
import DatePicker from "@/components/DatePicker";
import Site, { InstagramLink, Rows, cta, h2, textLink } from "@/components/Site";
import { loadOpenDates, loadOpenTimes } from "@/utils/availability";
import { CONTACT } from "@/utils/seo";
import { serviceLabel } from "@/utils/pricing";
import { to12h } from "@/utils/time";

const longDate = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const back = "cursor-pointer py-3 text-[16px] font-medium text-maroon underline underline-offset-2";

const post = async (url, body) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, json: await res.json() };
};

export default function ReschedulePage() {
  const [step, setStep] = useState("find"); // find | booking | when | done
  const [phone, setPhone] = useState("");
  const [booking, setBooking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [dates, setDates] = useState(null); // null while loading
  const [datesFailed, setDatesFailed] = useState(false);
  const [date, setDate] = useState("");
  const [times, setTimes] = useState(null);
  const [timesFailed, setTimesFailed] = useState(false);
  const [time, setTime] = useState("");

  // Start each step at the top, with focus on its heading.
  const titleRef = useRef(null);
  const go = (next) => {
    setError("");
    setStep(next);
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  };

  // However they typed it, bookings store ten digits.
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

  const find = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (digits.length !== 10) return setError("Enter a 10-digit phone number.");
    setBusy(true);
    try {
      const { ok, json } = await post("/api/lookup-booking", { phone: digits });
      if (ok) {
        setBooking(json.booking);
        go("booking");
      } else setError(json.error || "No booking found for that number.");
    } catch (err) {
      console.error("Lookup error:", err);
      setError("Something went wrong. Please try again.");
    }
    setBusy(false);
  };

  const chooseTime = async () => {
    setDate("");
    setDates(null);
    setDatesFailed(false);
    go("when");
    try {
      setDates((await loadOpenDates()).dates);
    } catch (err) {
      console.error("Failed to fetch dates:", err.message);
      setDatesFailed(true);
    }
  };

  useEffect(() => {
    setTime("");
    setTimes(null);
    setTimesFailed(false);
    if (!date || !booking) return;
    // A slow answer for an earlier day must not replace the one showing.
    let current = true;
    loadOpenTimes(date, booking.duration || 2, booking)
      .then((open) => { if (current) setTimes(open); })
      .catch((err) => {
        console.error("Couldn't load times:", err.message);
        if (current) setTimesFailed(true);
      });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const confirm = async () => {
    if (busy) return;
    if (!time) return setError(date ? "Pick a time first." : "Pick a date first.");
    setError("");
    setBusy(true);
    try {
      const { ok, json } = await post("/api/reschedule-booking", { booking_id: booking.id, phone: digits, new_date: date, new_time: time });
      if (ok) go("done");
      else setError(json.error || "Something went wrong. Please try again.");
    } catch (err) {
      console.error("Reschedule error:", err);
      setError("Something went wrong. Please try again.");
    }
    setBusy(false);
  };

  const pedi = booking?.pedicure_type && booking.pedicure_type !== "N/A" ? booking.pedicure_type : "";
  const movesLeft = 2 - (booking?.reschedule_count || 0);
  const alert = error && <p role="alert" className="mb-3 text-[16px] font-medium text-red-700">{error}</p>;
  const intro = {
    find: "Move your appointment up to 48 hours before.",
    booking: booking && `${longDate(booking.date)} at ${to12h(booking.start_time)}`,
    when: booking && `Moving from ${longDate(booking.date)} at ${to12h(booking.start_time)}`,
    done: date && time && `${longDate(date)} at ${to12h(time)}`,
  }[step];
  const heading = { find: "Reschedule", booking: "Your appointment", when: "New date and time", done: "You’re rescheduled" }[step];

  return (
    <Site heading={<h1 ref={titleRef} tabIndex={-1}>{heading}</h1>} intro={intro} link={["/", "Home"]}>
      <Seo path="/reschedule" noindex title="Reschedule Your Appointment" description="Move your nail appointment with Mya to a new date and time." />

      {step === "find" && (
        <form onSubmit={find} noValidate>
          <label htmlFor="phone" className="mb-2 block text-[16px] leading-5 font-medium">Phone number you booked with</label>
          <input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setError(""); }}
            placeholder="(702) 555-0123" className="field mb-4" aria-invalid={error ? true : undefined} />
          {alert}
          <button type="submit" disabled={busy} className={cta}>{busy ? "Looking…" : "Find my booking"}</button>
        </form>
      )}

      {step === "booking" && booking && (
        <>
          <Rows rows={[
            ["Name", booking.name],
            ["Service", [serviceLabel(booking.service), pedi].filter((s) => s && s !== "N/A").join(" + ")],
          ]} />
          <div className="mt-6">
            {booking.can_reschedule ? (
              <>
                <button type="button" onClick={chooseTime} className={cta}>Choose a new time</button>
                <p className="mt-2 text-center text-[15px] leading-[22px] text-muted">
                  {movesLeft === 1 ? "You can move this booking one more time." : "You can move a booking twice."}
                </p>
              </>
            ) : (
              <p className="rounded-[14px] bg-tint p-4 text-[17px] leading-[26px]">
                {movesLeft <= 0 ? "This booking has already been moved twice." : "It’s less than 48 hours away, so it can’t be moved online."}{" "}
                Message me <InstagramLink from="reschedule" /> or call <a href={`tel:${CONTACT.phone}`} className={textLink}>{CONTACT.phoneDisplay}</a>.
              </p>
            )}
          </div>
          <div className="mt-3 text-center">
            <button type="button" onClick={() => { setBooking(null); setPhone(""); go("find"); }} className={back}>Use a different number</button>
          </div>
        </>
      )}

      {step === "when" && booking && (
        <div className="space-y-8">
          <div className="space-y-5">
            {datesFailed ? <p className="text-[17px]">Dates didn’t load. Go back and try again, or message me <InstagramLink from="reschedule" />.</p>
              : !dates ? <p className="text-[17px] text-muted">Loading dates…</p>
              : !dates.length ? <p className="text-[17px]">No openings right now. For the next ones, message me <InstagramLink from="reschedule" />.</p>
              : <>
                  <DatePicker open={dates} value={date} onChange={(d) => { setDate(d); setError(""); }} />
                  <p className="text-[15px] leading-[22px] text-muted">Pink days have openings.</p>
                </>}
          </div>

          {date && (
            <fieldset className="min-w-0">
              <legend className={`${h2} mb-3`}>{longDate(date)}</legend>
              <div aria-live="polite">
                {timesFailed ? <p>Times didn’t load. Tap another day, then try this one again.</p>
                  : !times ? <p className="text-muted">Loading times…</p>
                  : !times.length ? <p>No openings left that day. Try another date.</p>
                  : <div className="grid grid-cols-3 gap-2">
                      {times.map((t) => (
                        <label key={t} className={`relative flex h-14 cursor-pointer items-center justify-center rounded-[14px] border text-[17px] has-focus-visible:ring-2 has-focus-visible:ring-maroon has-focus-visible:ring-offset-2 ${time === t ? "border-maroon bg-tint font-semibold text-maroon ring-1 ring-inset ring-maroon" : "border-line font-medium hover:bg-tint"}`}>
                          <input type="radio" name="time" value={t} checked={time === t} onChange={() => { setTime(t); setError(""); }} className="sr-only" />
                          {to12h(t).replace(":00", " ")}
                        </label>
                      ))}
                    </div>}
              </div>
            </fieldset>
          )}

          <div className="text-center">
            {alert}
            <button type="button" onClick={confirm} disabled={busy} className={cta}>{busy ? "One moment…" : "Move my appointment"}</button>
            <button type="button" onClick={() => go("booking")} className={`${back} mt-3`}>Back</button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div className="text-[17px] leading-[26px]">
          <p>Your new time is saved, and a confirmation text is on its way.</p>
          <p className="mt-3">Questions? Message me <InstagramLink from="reschedule" /></p>
          <Link href="/" className={`${cta} mt-8`}>Back to homepage</Link>
        </div>
      )}
    </Site>
  );
}
