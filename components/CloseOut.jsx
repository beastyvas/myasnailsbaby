import { useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import { bookingCharge } from "@/utils/clientSummary";
import { formatMoney } from "@/utils/money";
import { normalizePhone } from "@/utils/sms";
import { prettyDate, to12h } from "@/utils/time";
import { serviceLabel } from "@/utils/pricing";

const inputCls =
  "w-full px-3 py-2.5 border border-stone-300 focus:border-stone-900 focus:outline-none text-stone-900 bg-white text-sm";
const labelCls = "block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1.5";

/** "85", "$85.50" → cents. Unlike an expense, $0 is allowed (a trade, a redo). */
function centsOrNull(input) {
  const s = String(input ?? "").replace(/[$,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}

/** What one finished visit brought in. Used on the Overview list and on the
 *  full appointment card, so a mistake can be fixed later. */
export function CloseOutForm({ booking, onSaved }) {
  const charge = bookingCharge(booking);
  const start = booking.collected_cents ?? (charge.priced ? charge.listCents : null);
  const needsPhone = !normalizePhone(booking.phone);
  const [price, setPrice] = useState(start == null ? "" : String(start / 100));
  const [tip, setTip] = useState(booking.tip_cents == null ? "" : String(booking.tip_cents / 100));
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function save(patch) {
    setBusy(true);
    setError(null);
    // .select() so a write that matched nothing can't pass for a save.
    const { data, error: err } = await supabase.from("bookings").update(patch).eq("id", booking.id).select("id");
    setBusy(false);
    if (err || !data?.length) return setError(`Couldn't save${err ? `: ${err.message}` : ""}. Let Nick know.`);
    onSaved(booking.id, patch);
  }

  function submit(e) {
    e.preventDefault();
    const collected_cents = centsOrNull(price);
    const tip_cents = tip.trim() === "" ? 0 : centsOrNull(tip);
    if (collected_cents == null) return setError("Enter what the service came to, like 85.");
    if (tip_cents == null) return setError("That tip doesn't look like an amount.");
    if (phone.trim() && !normalizePhone(phone)) return setError("That phone number needs 10 digits.");
    save({
      collected_cents,
      tip_cents,
      closed_out_at: new Date().toISOString(),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
    });
  }

  if (booking.no_show) {
    return (
      <p className="text-sm text-stone-700">
        Marked as a no-show.{" "}
        {!booking.no_show_charged && (
          <button type="button" disabled={busy} onClick={() => save({ no_show: false })} className="underline text-rose-800">
            Undo
          </button>
        )}
        {error && <span className="block text-red-700">{error}</span>}
      </p>
    );
  }

  return (
    <form onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className={labelCls}>Service total</span>
          <input inputMode="decimal" placeholder="85" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>Tip</span>
          <input inputMode="decimal" placeholder="0" value={tip} onChange={(e) => setTip(e.target.value)} className={inputCls} />
        </label>
        {needsPhone && (
          <label className="col-span-2">
            <span className={labelCls}>Their phone number (none saved)</span>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
          </label>
        )}
      </div>
      <p className="text-xs text-stone-500 mt-2">
        {charge.depositPaid ? "Full price, including the $20 deposit they already paid." : "Full price of the service."} Tip goes separately.
      </p>
      {error && <p className="text-sm text-red-700 mt-2" role="alert">{error}</p>}
      <div className="flex items-center gap-4 mt-3">
        <button type="submit" disabled={busy} className="px-5 py-2.5 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold disabled:opacity-50">
          {busy ? "Saving…" : booking.collected_cents != null ? "Update" : "Save"}
        </button>
        {booking.collected_cents == null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => confirm(`Mark ${booking.name} as a no-show? This doesn't charge them.`) && save({ no_show: true })}
            className="text-sm text-stone-600 underline hover:text-stone-900"
          >
            They didn&rsquo;t show
          </button>
        )}
      </div>
    </form>
  );
}

/** The Overview card that tells Mya what still needs writing down. It works
 *  itself out from the data, so the only way to clear it is to do it. */
export function TrackingCard({ todos, onSaved, onGoTo }) {
  const [openId, setOpenId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { closeOut, missingNumbers, expensesDue, lastExpense } = todos;
  const caughtUp = !closeOut.length && !missingNumbers.length && !expensesDue;
  const shown = showAll ? closeOut : closeOut.slice(0, 5);

  return (
    <section className={`bg-white border p-6 ${caughtUp ? "border-stone-200" : "border-rose-800"}`} data-testid="tracking-card">
      <h2 className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>
        {caughtUp ? "You're all caught up, Mya" : "Mya, keep track of these"}
      </h2>
      <p className="text-sm text-stone-600 mt-1 leading-relaxed">
        {caughtUp
          ? "Every finished visit has its price and tip, and your expenses are up to date."
          : "This is how we find out what you really make an hour, and when it's time to raise prices."}{" "}
        <button onClick={() => onGoTo("numbers")} className="text-rose-800 underline">See your numbers</button>
      </p>

      {closeOut.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-semibold text-stone-900">
            {closeOut.length === 1 ? "1 finished visit needs its price and tip" : `${closeOut.length} finished visits need their price and tip`}
          </p>
          <ul className="mt-2 divide-y divide-stone-200 border-y border-stone-200">
            {shown.map((b) => (
              <li key={b.id}>
                <button
                  onClick={() => setOpenId(openId === b.id ? null : b.id)}
                  aria-expanded={openId === b.id}
                  className="w-full py-3 flex items-center justify-between gap-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-stone-900 truncate">{b.name}</span>
                    <span className="block text-xs text-stone-500">
                      {prettyDate(b.date)}, {to12h(b.start_time)}
                      {b.service && b.service !== "N/A" ? `, ${serviceLabel(b.service)}` : ""}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-rose-800 flex-shrink-0">{openId === b.id ? "Close" : "Fill in"}</span>
                </button>
                {openId === b.id && (
                  <div className="pb-4">
                    <CloseOutForm booking={b} onSaved={(id, patch) => { setOpenId(null); onSaved(id, patch); }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {closeOut.length > shown.length && (
            <button onClick={() => setShowAll(true)} className="mt-3 text-sm text-rose-800 underline">Show all {closeOut.length}</button>
          )}
        </div>
      )}

      {missingNumbers.length > 0 && (
        <div className="mt-5 flex items-start justify-between gap-4">
          <p className="text-sm text-stone-700">
            <strong className="text-stone-900">Get a phone number for {missingNumbers.join(", ")}.</strong>{" "}
            They&rsquo;re booked without one, so they won&rsquo;t get the day-before reminder, and we can&rsquo;t tell when they stop coming.
          </p>
          <button onClick={() => onGoTo("appointments")} className="text-sm font-semibold text-rose-800 flex-shrink-0">Add</button>
        </div>
      )}

      {expensesDue && (
        <div className="mt-5 flex items-start justify-between gap-4">
          <p className="text-sm text-stone-700">
            <strong className="text-stone-900">Log what you&rsquo;ve bought.</strong>{" "}
            {lastExpense ? `The last expense was ${prettyDate(lastExpense)}.` : "No expenses are logged yet. Start with your last supply run."}
          </p>
          <button onClick={() => onGoTo("money")} className="text-sm font-semibold text-rose-800 flex-shrink-0">Log</button>
        </div>
      )}
    </section>
  );
}

/** Shown on a finished appointment's card once it's been filled in. */
export function CollectedLine({ booking }) {
  if (booking.collected_cents == null) return null;
  return (
    <p className="text-sm text-stone-900 mb-3">
      <strong>Charged {formatMoney(booking.collected_cents)}</strong>
      {booking.tip_cents > 0 && <span className="text-stone-500"> plus {formatMoney(booking.tip_cents)} tip</span>}
    </p>
  );
}
