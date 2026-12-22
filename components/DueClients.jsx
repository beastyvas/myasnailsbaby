import { useEffect, useState } from "react";
import { textFromMya } from "@/utils/rebook";

/** Clients due for a fill with nothing booked. Tapping one opens the text on
 *  Mya's own phone, already written; the site itself sends nothing. */
export default function DueClients() {
  const [clients, setClients] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [asking, setAsking] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/due-clients")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => live && setClients(d.clients))
      .catch((e) => console.error("Due clients:", e.message));
    return () => { live = false; };
  }, []);

  if (!clients?.length) return null;
  const shown = showAll ? clients : clients.slice(0, 5);

  async function markTexted(c) {
    setError("");
    try {
      const res = await fetch("/api/due-clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: c.bookingId }),
      });
      if (!res.ok) throw new Error();
      setClients((list) => list.filter((x) => x.bookingId !== c.bookingId));
      setAsking(null);
    } catch {
      setError("Couldn't save that. Try again.");
    }
  }

  return (
    <section className="bg-white border border-stone-200 p-6" data-testid="due-clients">
      <h2 className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>
        {clients.length} {clients.length === 1 ? "client is" : "clients are"} due for a fill
      </h2>
      <p className="text-sm text-stone-600 mt-1 leading-relaxed">
        They have nothing booked. Tap Text and your phone opens the message, ready to send.
      </p>
      <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
        {shown.map((c) => (
          <li key={c.bookingId} className="py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-stone-900 truncate">{c.name}</p>
              <p className="text-xs text-stone-500">
                Last here {Math.floor(c.daysSince / 7)} weeks ago, {c.visits} {c.visits === 1 ? "visit" : "visits"}
                {c.maybeActive && ". Might already be coming under just their first name"}
              </p>
            </div>
            {asking === c.bookingId ? (
              <div className="flex items-center gap-3 flex-shrink-0 text-sm">
                <button onClick={() => markTexted(c)} className="px-4 py-2 bg-rose-800 hover:bg-rose-900 text-white font-semibold">I sent it</button>
                <button onClick={() => setAsking(null)} className="text-stone-600 underline py-2">Not yet</button>
              </div>
            ) : (
              <a href={textFromMya(c)} onClick={() => setAsking(c.bookingId)} aria-label={`Text ${c.name}`}
                className="px-5 py-2 border border-rose-800 text-rose-800 hover:bg-rose-50 text-sm font-semibold flex-shrink-0">
                Text
              </a>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-700 mt-3" role="alert">{error}</p>}
      {clients.length > 5 && !showAll && (
        <button onClick={() => setShowAll(true)} className="mt-3 text-sm text-rose-800 underline">Show all {clients.length}</button>
      )}
    </section>
  );
}
