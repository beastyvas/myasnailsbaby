import { useState } from "react";
import { formatMoney } from "@/utils/money";
import { prettyDate } from "@/utils/time";
import { shortAgo } from "@/utils/clientSummary";

/** One of the five: the figure, what it means for her, what it's based on. */
function Metric({ title, value, unit, advice, basis, children }) {
  return (
    <section className="bg-white border border-stone-200 p-6">
      <h2 className="text-sm font-semibold text-stone-600">{title}</h2>
      <p className="mt-2">
        <span className={`text-4xl font-bold ${value == null ? "text-stone-400" : "text-stone-900"}`}>{value ?? "Not enough yet"}</span>
        {value != null && unit && <span className="ml-2 text-sm text-stone-500">{unit}</span>}
      </p>
      {advice && <p className="mt-3 text-sm text-stone-900 leading-relaxed">{advice}</p>}
      {children}
      {basis && <p className="mt-3 text-xs text-stone-500 leading-relaxed">{basis}</p>}
    </section>
  );
}

const Row = ({ label, value }) => (
  <div className="flex justify-between gap-4 py-2 text-sm border-t border-stone-100">
    <dt className="text-stone-600">{label}</dt>
    <dd className="font-semibold text-stone-900 text-right">{value}</dd>
  </div>
);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function NumbersTab({ numbers, loadError }) {
  const [clientLimit, setClientLimit] = useState(15);
  const { ticket, rhythm, fill, retention, costs } = numbers;

  const priceAdvice = {
    price: "Under $50 an hour, so price is the biggest thing to work on.",
    between: "Between $50 and $70 an hour. Prices and a fuller calendar both help.",
    hours: "Over $70 an hour. Prices are good, so growth comes from filling more hours.",
  }[ticket.verdict];

  const gapAdvice =
    rhythm.typicalGap == null ? null
      : rhythm.typicalGap >= 28 ? "Clients come about every 4 weeks or longer. Rebook them before they leave the chair."
        : rhythm.typicalGap <= 17 ? "Clients come about every 2 weeks, which is great. Price can do most of the work from here."
          : "Clients come about every 3 weeks, a normal fill cycle.";

  const fillAdvice =
    fill.percent == null ? null
      : fill.percent > 85 || fill.daysOut >= 21 ? "You're nearly full, so there's room to raise prices more."
        : fill.percent < 70 ? "There's open time to fill. Bring back past clients and ask for referrals first, and raise prices gently."
          : "A healthy calendar. Keep it here while prices go up.";

  const missPct = retention.missRate == null ? null : Math.round(retention.missRate * 1000) / 10;
  const rhythmList = rhythm.clients
    .filter((c) => c.visits > 0)
    .sort((a, b) => b.visits - a.visits || String(b.lastVisit).localeCompare(String(a.lastVisit)));

  return (
    <div className="space-y-6" data-testid="numbers-tab">
      {loadError && (
        <p className="border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          Some of this couldn&rsquo;t load, so these numbers may be off. Let Nick know. ({loadError})
        </p>
      )}
      <p className="text-sm text-stone-600">The last 90 days, since {prettyDate(numbers.from, { weekday: false })}.</p>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Metric
          title="What you make an hour"
          value={ticket.perHour == null ? null : formatMoney(Math.round(ticket.perHour / 100) * 100)}
          unit="per booked hour, before tips"
          advice={priceAdvice}
          basis={
            <>
              {ticket.closedOut} of {plural(ticket.visits, "visit")} use what you really charged. The rest use the booking estimate
              {ticket.visits > ticket.priced && <>, except {plural(ticket.visits - ticket.priced, "visit")} with no price at all, left out completely</>}.
            </>
          }
        >
          <dl className="mt-3">
            <Row label="Average visit" value={ticket.average == null ? "Not yet" : formatMoney(Math.round(ticket.average / 100) * 100)} />
          </dl>
        </Metric>

        <Metric
          title="How full your calendar is"
          value={fill.percent == null ? null : `${fill.percent}%`}
          unit={`${Math.round(fill.bookedHours)} of ${Math.round(fill.openHours)} open hours`}
          advice={fillAdvice}
          basis={fill.estimatedDays > 0 && `${fill.estimatedDays} of these 90 days are estimated from your current weekly schedule. Your real hours are saved from now on.`}
        >
          <dl className="mt-3">
            <Row
              label="Next 2-hour opening"
              value={fill.firstOpening ? `${prettyDate(fill.firstOpening)} (${plural(fill.daysOut, "day")} away)` : "None on the calendar"}
            />
          </dl>
        </Metric>

        <Metric
          title="Days between visits"
          value={rhythm.typicalGap == null ? null : Math.round(rhythm.typicalGap)}
          unit="days for a typical client"
          advice={gapAdvice}
          basis={`Based on ${plural(rhythm.people, "client")} who came at least twice, most recently in the last 90 days. Each client is listed below.`}
        />

        <Metric
          title="Clients who stopped coming"
          value={retention.lapsed.length}
          unit="not seen in 8 weeks, nothing booked"
          advice={retention.lapsedRepeat > 0 ? `${retention.lapsedRepeat} of them came more than once. Message those first.` : null}
          basis={retention.maybeActive.length > 0 &&
            `Not counted: ${retention.maybeActive.map((c) => c.name).join(", ")}. Someone with the same first name was booked recently without a phone number, so they may still be coming.`}
        >
          {retention.lapsed.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-rose-800">See who</summary>
              <ul className="mt-2 max-h-72 overflow-y-auto">
                {retention.lapsed.map((c) => (
                  <li key={c.key} className="flex justify-between gap-4 py-2 text-sm border-t border-stone-100">
                    <span className="min-w-0">
                      <span className="block text-stone-900 truncate">{c.name}</span>
                      {c.phone
                        ? <a href={`sms:${c.phone}`} className="text-xs text-rose-800 underline">{c.phone}</a>
                        : <span className="text-xs text-stone-500">No number</span>}
                    </span>
                    <span className="text-stone-500 text-right flex-shrink-0">{plural(c.visits, "visit")}, {shortAgo(c.daysSince)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Metric>

        <Metric
          title="No-shows and late cancels"
          value={missPct == null ? null : `${missPct}%`}
          unit="of booked visits"
          advice={missPct == null ? null : missPct <= 5 && !retention.enoughData ? "Too early to tell. Check back once a month of cancellations has been recorded." : missPct > 5 ? "Over 5%. Tighten deposits and charge the cancellation fee before anything else." : "Under 5%, so this isn't a problem right now."}
          basis="Late means less than 48 hours' notice. Cancellations are only counted from Dec 22, 2026; before that, deleting one left no record, so the real rate was probably higher."
        >
          <dl className="mt-3">
            <Row label="No-shows" value={retention.noShows} />
            <Row label="Late cancels" value={retention.lateCancels} />
          </dl>
        </Metric>

        <Metric
          title="What supplies cost you"
          value={costs.suppliesPercent == null ? null : `${costs.suppliesPercent}%`}
          unit="of what you made from services"
          advice={
            costs.firstExpense == null ? "Log your supply runs in the Money tab and this fills in."
              : !costs.enoughData ? `Only ${plural(costs.daysLogged, "day")} logged so far. Give it about a month before trusting it.`
                : costs.suppliesPercent == null ? null
                  : costs.suppliesPercent > 15 ? "Over 15%. Look for waste, or raise the services that use the most product."
                    : "Under 15%, which is healthy."
          }
          basis={costs.firstExpense && "Only expenses in the Supplies category count."}
        >
          <dl className="mt-3">
            <Row label="Tips" value={costs.tippedVisits ? `${formatMoney(costs.tips)} from ${plural(costs.tippedVisits, "visit")}` : "None entered yet"} />
          </dl>
        </Metric>
      </div>

      <section className="bg-white border border-stone-200 p-6">
        <h2 className="text-lg font-bold text-stone-900 mb-3" style={{ fontFamily: "Georgia, serif" }}>How often each client comes</h2>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-stone-500">
            <tr>
              <th className="py-2 font-semibold">Client</th>
              <th className="py-2 font-semibold text-right">Visits</th>
              <th className="py-2 font-semibold text-right">Comes every</th>
              <th className="py-2 font-semibold text-right">Last visit</th>
            </tr>
          </thead>
          <tbody>
            {rhythmList.slice(0, clientLimit).map((c) => (
              <tr key={c.key} className="border-t border-stone-100">
                <td className="py-2 pr-2 text-stone-900">
                  {c.name}
                  {!c.phone && <span className="block text-xs text-stone-500">No number</span>}
                </td>
                <td className="py-2 text-right">{c.visits}</td>
                <td className="py-2 text-right">{c.avgGap == null ? "Once so far" : plural(c.avgGap, "day")}</td>
                <td className="py-2 text-right text-stone-500">
                  {shortAgo(c.daysSince)}
                  {c.next && <span className="block text-xs text-green-800">Booked {prettyDate(c.next, { weekday: false })}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rhythmList.length > clientLimit && (
          <button onClick={() => setClientLimit(clientLimit + 25)} className="mt-3 text-sm text-rose-800 underline">Show more</button>
        )}
      </section>
    </div>
  );
}
