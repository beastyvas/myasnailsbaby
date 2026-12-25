import { useEffect, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import { newCode } from "@/utils/depositCodes";

/** Settings: one-time codes that let a giveaway winner book with no deposit. */
export default function DepositCodes({ inputCls, labelCls }) {
  const [codes, setCodes] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  async function load() {
    const { data, error: err } = await supabase.from("deposit_codes").select("*").order("created_at", { ascending: false });
    if (err) setError("Couldn't load your codes. Refresh to try again.");
    else setCodes(data);
  }
  useEffect(() => { load(); }, []);

  async function create(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const { error: err } = await supabase.from("deposit_codes").insert({ code: newCode(), note: note.trim() || null });
    if (err) setError("Couldn't make a code. Try again.");
    else {
      setNote("");
      await load();
    }
    setBusy(false);
  }

  async function remove(code) {
    if (!confirm(`Delete ${code}? It will stop working.`)) return;
    setError("");
    const { error: err } = await supabase.from("deposit_codes").delete().eq("code", code);
    if (err) setError("Couldn't delete that code. Try again.");
    await load();
  }

  async function copy(code) {
    try {
      await navigator.clipboard.writeText(
        `You won! 💅 Book at https://www.myasnailsbaby.com and enter code ${code} on the last step. No deposit needed. It works once.`
      );
      setCopied(code);
    } catch {
      setError("Couldn't copy. Press and hold the code to copy it.");
    }
  }

  return (
    <div data-testid="deposit-codes">
      <p className="text-sm text-stone-600 leading-relaxed mb-4">
        Each code lets one winner book without the $20 deposit, and works once. No card is saved, so you
        can&rsquo;t charge them a no-show fee. The price of the set still shows as due at the visit.
      </p>
      <form onSubmit={create}>
        <label className={labelCls} htmlFor="code-note">Who is it for? (optional)</label>
        <div className="flex items-center gap-3">
          <input id="code-note" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)}
            placeholder="Winner's name" className={`${inputCls} min-w-0`} />
          <button type="submit" disabled={busy}
            className="px-5 py-2.5 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold flex-shrink-0 disabled:opacity-50">
            {busy ? "Making…" : "Make a code"}
          </button>
        </div>
      </form>
      {error && <p className="text-sm text-red-700 mt-3" role="alert">{error}</p>}
      {codes?.length > 0 && (
        <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-100">
          {codes.map((c) => (
            <li key={c.code} className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className={`font-semibold tracking-wide ${c.used_at ? "text-stone-400 line-through" : "text-stone-900"}`}>{c.code}</p>
                <p className="text-xs text-stone-500 truncate">
                  {[c.note && `For ${c.note}`, c.used_at ? `Used by ${c.used_by ?? "a client"}` : "Not used yet"].filter(Boolean).join(". ")}
                </p>
              </div>
              {!c.used_at && (
                <div className="flex items-center gap-4 flex-shrink-0 text-sm">
                  <button onClick={() => copy(c.code)} className="text-rose-800 font-semibold py-2">
                    {copied === c.code ? "Copied" : "Copy message"}
                  </button>
                  <button onClick={() => remove(c.code)} aria-label={`Delete ${c.code}`} className="text-stone-600 underline py-2">Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
