import { useEffect, useState } from "react";
import { textFromMya } from "@/utils/rebook";
import { dueForSet } from "@/utils/messages";

const BATCH = 5; // matches MAX_BATCH in pages/api/due-clients.js

/** Clients due for a fill with nothing booked. "Text all" sends from the site
 *  to those it may (canBulk); "Text" opens the message on Mya's own phone. */
export default function DueClients() {
  const [clients, setClients] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [asking, setAsking] = useState(null);
  const [error, setError] = useState("");
  const [stopReady, setStopReady] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total }
  const [result, setResult] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/due-clients")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (live) { setClients(d.clients); setStopReady(d.stopReady); } })
      .catch((e) => console.error("Due clients:", e.message));
    return () => { live = false; };
  }, []);

  if (!clients?.length && !result) return null;
  const bulk = clients.filter((c) => c.canBulk && !c.maybeActive);
  const shown = showAll ? clients : clients.slice(0, 5);

  async function textAll() {
    if (progress) return;
    const n = bulk.length;
    if (!confirm(`Text ${n} ${n === 1 ? "client" : "clients"} now? They'll get:\n\n${dueForSet({ name: bulk[0].name })}`)) return;
    setError("");
    setResult("");
    const ids = bulk.map((c) => c.bookingId);
    let sent = 0, failed = 0;
    setProgress({ done: 0, total: n });
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const batch = ids.slice(i, i + BATCH);
        const res = await fetch("/api/due-clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sendTo: batch }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error);
        sent += d.sent.length;
        failed += d.failed.length;
        // Anyone neither sent nor failed booked or opted out meanwhile.
        setClients((list) => list.filter((c) => !batch.includes(c.bookingId) || d.failed.includes(c.bookingId)));
        setProgress({ done: Math.min(i + BATCH, n), total: n });
      }
    } catch (e) {
      setError(`Stopped early. ${e.message || "Check your connection and try again."} Nobody gets it twice if you press it again.`);
    }
    setProgress(null);
    setResult(`Texted ${sent} ${sent === 1 ? "client" : "clients"}.${failed ? ` ${failed} didn't go through and ${failed === 1 ? "is" : "are"} still on the list.` : ""}`);
  }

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
        They have nothing booked.{clients.length > bulk.length &&
          " Text all reaches clients who booked online since August. For the rest, tap Text and your phone opens the message, ready to send."}
      </p>
      {bulk.length > 0 && (
        <button onClick={textAll} disabled={!!progress || !stopReady}
          className="mt-4 w-full sm:w-auto px-6 py-3 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold disabled:opacity-50">
          {progress ? `Texting ${progress.done} of ${progress.total}…` : `Text all ${bulk.length}`}
        </button>
      )}
      {bulk.length > 0 && !stopReady && (
        <p className="text-sm text-red-700 mt-2">Paused: STOP replies aren&rsquo;t set up yet. Let Nick know.</p>
      )}
      <p role="status" className="text-sm text-green-800 mt-2 empty:hidden">{result}</p>
      {error && <p className="text-sm text-red-700 mt-2" role="alert">{error}</p>}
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
      {clients.length > 5 && !showAll && (
        <button onClick={() => setShowAll(true)} className="mt-3 text-sm text-rose-800 underline">Show all {clients.length}</button>
      )}
    </section>
  );
}
