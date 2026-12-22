import { useState } from "react";

/** Settings: can this Textbelt key send links? Only a real text can tell. */
export default function LinkTest({ inputCls, labelCls }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function send(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/test-link-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      setResult(await res.json());
    } catch {
      setResult({ ok: false, error: "Couldn't reach the site. Check your connection and try again." });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={send} className="mt-6 pt-5 border-t border-stone-200">
      <label className={labelCls} htmlFor="link-test-phone">Test whether texts can include links</label>
      <div className="flex items-center gap-3">
        <input id="link-test-phone" type="tel" required placeholder="Your phone number" value={phone}
          onChange={(e) => setPhone(e.target.value)} className={`${inputCls} min-w-0`} />
        <button type="submit" disabled={busy}
          className="px-5 py-2.5 bg-rose-800 hover:bg-rose-900 text-white text-sm font-semibold flex-shrink-0 disabled:opacity-50">
          {busy ? "Sending…" : "Send test link"}
        </button>
      </div>
      <p className="text-xs text-stone-500 mt-2">Sends one text to this number. Uses a text credit if it goes through.</p>
      <div role="status">
        {result && (
          <p className={`text-sm mt-3 ${result.ok ? "text-green-800" : "text-red-700"}`}>
            {result.ok
              ? "Textbelt accepted it. Check that the text arrives with the link in it."
              : `Not sent: ${result.error}`}
            {result.quotaRemaining != null && ` ${result.quotaRemaining} text credits left.`}
          </p>
        )}
      </div>
    </form>
  );
}
