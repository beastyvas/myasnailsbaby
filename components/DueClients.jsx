import { useEffect, useState } from "react";
import { dmLink, messageFromMya, textFromMya } from "@/utils/rebook";
import { dueForSet } from "@/utils/messages";

const BATCH = 5; // matches MAX_BATCH in pages/api/due-clients.js

/** Clients due for a fill with nothing booked. Those the site may text
 *  (canBulk) get "Text", which sends from the site and never from Mya's phone.
 *  The rest get "DM", from her business Instagram. */
export default function DueClients() {
  const [clients, setClients] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [asking, setAsking] = useState(null);
  const [error, setError] = useState("");
  const [stopReady, setStopReady] = useState(false);
  const [skipping, setSkipping] = useState(null); // names open: the bookingIds she unchecked
  const [progress, setProgress] = useState(null); // { done, total }
  const [sending, setSending] = useState(null); // the one being texted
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
  const picked = bulk.filter((c) => !skipping?.has(c.bookingId));
  const byHand = clients.filter((c) => !c.canBulk).length;
  const shown = showAll ? clients : clients.slice(0, 5);

  async function textOne(c) {
    if (progress || sending) return;
    if (!confirm(`Text ${c.name} now? It sends from the site, not your phone:\n\n${dueForSet({ name: c.name })}`)) return;
    setError("");
    setResult("");
    setSending(c.bookingId);
    try {
      const res = await fetch("/api/due-clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendTo: [c.bookingId], one: true }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      if (d.failed.length) throw new Error(`The text to ${c.name} didn't go through. Try again.`);
      setClients((list) => list.filter((x) => x.bookingId !== c.bookingId));
      // Neither sent nor failed: they booked or replied STOP since the page loaded.
      setResult(d.sent.length ? `Texted ${c.name}.` : `${c.name} isn't due anymore, so nothing was sent.`);
    } catch (e) {
      setError(e.message || "Check your connection and try again.");
    }
    setSending(null);
  }

  function toggle(id) {
    setSkipping((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function textPicked() {
    if (progress || sending || !picked.length) return;
    const n = picked.length;
    setError("");
    setResult("");
    const ids = picked.map((c) => c.bookingId);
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
    setSkipping(null);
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
        They have nothing booked. Texts send from the site, not your phone.{byHand > 0 &&
          ` ${byHand} haven't agreed to marketing texts, so message them on Instagram: tap DM, then paste. The message is already copied.`}
      </p>
      {bulk.length > 0 && !skipping && (
        <button onClick={() => { setResult(""); setSkipping(new Set()); }} disabled={!!sending || !stopReady}
          className="mt-4 w-full sm:w-auto px-6 py-3 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold disabled:opacity-50">
          See the {bulk.length} you can text
        </button>
      )}
      {bulk.length > 0 && skipping && (
        <div className="mt-4 border border-stone-300 p-4">
          <h3 className="text-base font-bold text-stone-900">Who gets the text</h3>
          <p className="text-sm text-stone-600 mt-1">Uncheck anyone you want to skip. Nothing sends until you press the button at the bottom.</p>
          <ul className="mt-3 max-h-[50vh] overflow-y-auto divide-y divide-stone-100 border-y border-stone-200">
            {bulk.map((c) => (
              <li key={c.bookingId}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={!skipping.has(c.bookingId)} onChange={() => toggle(c.bookingId)} disabled={!!progress}
                    className="h-5 w-5 flex-shrink-0 accent-rose-800" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{c.name}</span>
                  <span className="flex-shrink-0 pr-2 text-sm text-stone-500">{Math.floor(c.daysSince / 7)} weeks ago</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm font-semibold text-stone-900">What it says</p>
          <p className="mt-1 whitespace-pre-line break-words bg-stone-50 p-3 text-sm text-stone-700">{dueForSet({ name: (picked[0] || bulk[0]).name })}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button onClick={textPicked} disabled={!!progress || !!sending || !stopReady || !picked.length}
              className="flex-1 sm:flex-none px-6 py-3 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold disabled:opacity-50">
              {progress ? `Texting ${progress.done} of ${progress.total}…` : `Text ${picked.length} ${picked.length === 1 ? "client" : "clients"}`}
            </button>
            <button onClick={() => setSkipping(null)} disabled={!!progress} className="px-4 py-3 text-sm font-medium text-stone-600 underline disabled:opacity-50">Cancel</button>
          </div>
        </div>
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
            ) : c.canBulk ? (
              <button onClick={() => textOne(c)} disabled={!!progress || !!sending || !stopReady} aria-label={`Text ${c.name}`}
                className="px-5 py-2 border border-rose-800 text-rose-800 hover:bg-rose-50 text-sm font-semibold flex-shrink-0 disabled:opacity-50">
                {sending === c.bookingId ? "Sending…" : "Text"}
              </button>
            ) : c.instagram ? (
              <a href={dmLink(c.instagram)} target="_blank" rel="noopener noreferrer" aria-label={`DM ${c.name} on Instagram`}
                onClick={() => { navigator.clipboard?.writeText(messageFromMya(c)).catch(() => {}); setAsking(c.bookingId); }}
                className="px-5 py-2 border border-rose-800 text-rose-800 hover:bg-rose-50 text-sm font-semibold flex-shrink-0">
                DM
              </a>
            ) : (
              <a href={textFromMya(c)} onClick={() => setAsking(c.bookingId)} aria-label={`Text ${c.name} from your phone`}
                className="px-5 py-2 border border-stone-300 text-stone-700 hover:bg-stone-50 text-sm font-semibold flex-shrink-0">
                Text from my phone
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
