import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import { downscaleToJpegDataUrl } from "@/utils/downscale";
import { prettyDate, todayVegas } from "@/utils/time";
import {
  DEFAULT_TAX_PERCENT,
  EXPENSE_CATEGORIES,
  buildMoneyReport,
  dollarsToCents,
  formatMoney,
} from "@/utils/money";

const SETTINGS_ID = "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9";
const labelCls = "block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1.5";
const inputCls =
  "w-full px-3 py-2.5 border border-stone-300 focus:border-stone-900 focus:outline-none text-stone-900 bg-white text-sm";

function Heading({ children }) {
  return (
    <h2 className="text-lg font-bold text-stone-900 mb-4" style={{ fontFamily: "Georgia, serif" }}>
      {children}
    </h2>
  );
}

function Tile({ label, value, accent, note }) {
  return (
    <div className="bg-white border border-stone-200 p-5">
      <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2">{label}</p>
      <p className={`text-3xl font-bold ${accent ? "text-rose-800" : "text-stone-900"}`}>{value}</p>
      {note && <p className="text-xs text-stone-500 mt-1.5 leading-snug">{note}</p>}
    </div>
  );
}

/** Revenue and expense bars side by side for each month. */
function MonthlyChart({ data }) {
  const max = Math.max(1, ...data.flatMap((m) => [m.revenue, m.expenses]));
  return (
    <div>
      <div className="flex items-end gap-3 h-40" role="img" aria-label="Revenue and expenses, last 6 months">
        {data.map((m) => (
          <div key={m.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
            <div className="flex items-end gap-0.5 w-full justify-center h-full">
              <div
                className="w-1/3 bg-rose-800"
                style={{ height: `${(m.revenue / max) * 100}%` }}
                title={`${m.label} revenue ${formatMoney(m.revenue)}`}
              />
              <div
                className="w-1/3 bg-stone-300"
                style={{ height: `${(m.expenses / max) * 100}%` }}
                title={`${m.label} expenses ${formatMoney(m.expenses)}`}
              />
            </div>
            <span className="text-xs text-stone-500">{m.label}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-4 mt-3 text-xs text-stone-600">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-rose-800 inline-block" /> Revenue</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-stone-300 inline-block" /> Expenses</span>
      </div>
    </div>
  );
}

export default function MoneyTab({ bookings }) {
  const today = todayVegas();
  const [expenses, setExpenses] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [taxPercent, setTaxPercent] = useState(DEFAULT_TAX_PERCENT);
  const [taxDraft, setTaxDraft] = useState(String(DEFAULT_TAX_PERCENT));
  const [receiptUrls, setReceiptUrls] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState({ expense_date: today, category: "supplies", amount: "", description: "" });
  const [receipt, setReceipt] = useState(null);

  async function loadExpenses() {
    const { data, error } = await supabase
      .from("expenses")
      .select("*")
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) {
      setLoadError(error.message);
      setLoaded(true);
      return;
    }
    setLoadError(null);
    setExpenses(data || []);
    setLoaded(true);

    const paths = (data || []).filter((e) => e.receipt_path).map((e) => e.receipt_path);
    if (paths.length) {
      const { data: signed } = await supabase.storage.from("receipts").createSignedUrls(paths, 60 * 60);
      const byPath = Object.fromEntries((signed || []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
      setReceiptUrls(Object.fromEntries((data || []).filter((e) => byPath[e.receipt_path]).map((e) => [e.id, byPath[e.receipt_path]])));
    } else {
      setReceiptUrls({});
    }
  }

  useEffect(() => {
    loadExpenses();
    supabase
      .from("settings")
      .select("tax_set_aside_percent")
      .eq("id", SETTINGS_ID)
      .maybeSingle()
      .then(({ data }) => {
        const p = Number(data?.tax_set_aside_percent);
        if (Number.isFinite(p)) {
          setTaxPercent(p);
          setTaxDraft(String(p));
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const report = useMemo(
    () => buildMoneyReport({ bookings, expenses, today, taxPercent }),
    [bookings, expenses, today, taxPercent]
  );

  async function addExpense(e) {
    e.preventDefault();
    setMsg(null);
    const amount_cents = dollarsToCents(form.amount);
    if (!Number.isFinite(amount_cents)) return setMsg({ error: true, text: "Enter an amount, like 24.99." });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expense_date)) return setMsg({ error: true, text: "Pick a date." });

    setBusy(true);
    let receipt_path = null;
    if (receipt) {
      const blob = await (await fetch(receipt)).blob();
      receipt_path = `${form.expense_date.slice(0, 7)}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error: upErr } = await supabase.storage
        .from("receipts")
        .upload(receipt_path, blob, { contentType: "image/jpeg" });
      if (upErr) {
        setBusy(false);
        return setMsg({ error: true, text: `Receipt upload failed: ${upErr.message}` });
      }
    }

    const { error } = await supabase.from("expenses").insert({
      expense_date: form.expense_date,
      category: form.category,
      description: form.description.trim().slice(0, 300),
      amount_cents,
      receipt_path,
    });
    if (error) {
      if (receipt_path) await supabase.storage.from("receipts").remove([receipt_path]);
      setBusy(false);
      return setMsg({ error: true, text: `Couldn't save: ${error.message}` });
    }

    setForm({ ...form, amount: "", description: "" });
    setReceipt(null);
    setShowForm(false);
    setMsg({ text: "Expense logged ✓" });
    await loadExpenses();
    setBusy(false);
  }

  async function removeExpense(exp) {
    if (!confirm(`Delete the ${formatMoney(exp.amount_cents)} ${exp.category} expense?`)) return;
    setBusy(true);
    const { error } = await supabase.from("expenses").delete().eq("id", exp.id);
    if (!error && exp.receipt_path) await supabase.storage.from("receipts").remove([exp.receipt_path]);
    if (error) setMsg({ error: true, text: `Couldn't delete: ${error.message}` });
    await loadExpenses();
    setBusy(false);
  }

  async function saveTaxPercent() {
    const p = Math.round(Number(taxDraft));
    if (!Number.isFinite(p) || p < 0 || p > 60) return setMsg({ error: true, text: "Tax % should be between 0 and 60." });
    const { error } = await supabase.from("settings").update({ tax_set_aside_percent: p }).eq("id", SETTINGS_ID);
    if (error) return setMsg({ error: true, text: `Couldn't save tax %: ${error.message}` });
    setTaxPercent(p);
    setMsg({ text: "Tax % saved ✓" });
  }

  const m = report.month;
  const delta = m.revenue - report.lastMonth.revenue;

  return (
    <div className="space-y-6" data-testid="money-tab">
      {loadError && (
        <div className="border border-red-300 bg-red-50 px-4 py-3">
          <p className="text-sm font-semibold text-red-900">Expenses couldn&rsquo;t load</p>
          <p className="text-sm text-red-800 mt-0.5">{loadError}. Let Nick know.</p>
        </div>
      )}

      {/* ── this month ── */}
      <div>
        <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">This month</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Tile
            label="Revenue"
            value={formatMoney(m.revenue)}
            accent
            note={
              report.lastMonth.revenue > 0
                ? `${delta >= 0 ? "▲" : "▼"} ${formatMoney(Math.abs(delta))} vs last month`
                : `${m.visits} visit${m.visits === 1 ? "" : "s"} so far`
            }
          />
          <Tile label="Expenses" value={formatMoney(m.expenses)} />
          <Tile label="Profit" value={formatMoney(m.profit)} accent={m.profit >= 0} />
          <Tile
            label="Booked ahead"
            value={formatMoney(report.pipeline.value)}
            note={`${report.pipeline.count} upcoming appointment${report.pipeline.count === 1 ? "" : "s"}`}
          />
        </div>
        <p className="text-xs text-stone-500 mt-3 leading-relaxed">
          Revenue is each visit that already happened, at what you entered for it, or the booking estimate (less any
          discount) if you haven&rsquo;t yet, plus no-show fees. Tips aren&rsquo;t included.
          {m.unpriced > 0 && (
            <> <strong>{m.unpriced} visit{m.unpriced === 1 ? "" : "s"} this month had no price saved</strong> and
              aren&rsquo;t counted.</>
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {/* ── chart ── */}
        <div className="bg-white border border-stone-200 p-6">
          <Heading>Last 6 months</Heading>
          <MonthlyChart data={report.monthly} />
          <details className="mt-4">
            <summary className="cursor-pointer text-xs font-semibold text-rose-800">View as table</summary>
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-stone-500 text-xs">
                <tr>
                  <th className="py-1">Month</th>
                  <th className="py-1 text-right">Revenue</th>
                  <th className="py-1 text-right">Expenses</th>
                  <th className="py-1 text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {report.monthly.map((row) => (
                  <tr key={row.month} className="border-t border-stone-100">
                    <td className="py-1">{row.label}</td>
                    <td className="py-1 text-right">{formatMoney(row.revenue)}</td>
                    <td className="py-1 text-right">{formatMoney(row.expenses)}</td>
                    <td className="py-1 text-right">{formatMoney(row.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>

        {/* ── taxes ── */}
        <div className="bg-white border border-stone-200 p-6">
          <Heading>Set aside for taxes</Heading>
          {report.yearToDate.profit > 0 ? (
            <>
              <p>
                <span className="text-4xl font-bold text-rose-800">{formatMoney(report.yearToDate.taxSetAside)}</span>
                <span className="ml-2 text-sm text-stone-500">
                  ({report.taxPercent}% of {formatMoney(report.yearToDate.profit)} profit this year)
                </span>
              </p>
              <p className="text-sm text-stone-600 mt-2">
                This month alone: <strong>{formatMoney(m.taxSetAside)}</strong>
              </p>
            </>
          ) : (
            <p className="text-sm text-stone-600">Nothing to set aside yet: expenses are ahead of revenue this year.</p>
          )}
          <div className="flex items-end gap-2 mt-4">
            <label className="flex-1">
              <span className={labelCls}>Set-aside %</span>
              <input
                type="number"
                min="0"
                max="60"
                value={taxDraft}
                onChange={(e) => setTaxDraft(e.target.value)}
                className={inputCls}
              />
            </label>
            {String(taxPercent) !== taxDraft && (
              <button onClick={saveTaxPercent} className="px-4 py-2.5 bg-stone-900 text-white text-sm font-semibold">
                Save
              </button>
            )}
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-semibold text-rose-800">Why this number</summary>
            <p className="mt-2 text-xs text-stone-600 leading-relaxed">
              Nevada has no state income tax, but self-employment tax (15.3%) and federal income tax still apply.
              Move this into a separate savings account as you go. The IRS expects quarterly payments (mid-Apr,
              mid-Jun, mid-Sep, mid-Jan). Not tax advice: worth one conversation with a CPA.
            </p>
          </details>
        </div>
      </div>

      {/* ── expenses ── */}
      <div className="bg-white border border-stone-200 p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>
            Expenses &amp; purchases
          </h2>
          <button
            onClick={() => { setShowForm((s) => !s); setMsg(null); }}
            className="px-4 py-2 bg-stone-900 text-white text-sm font-semibold hover:bg-stone-700 transition"
          >
            {showForm ? "Close" : "+ Add expense"}
          </button>
        </div>

        {showForm && (
          <form onSubmit={addExpense} className="space-y-4 mb-6 border border-stone-200 p-4 bg-stone-50">
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={labelCls}>Amount ($)</span>
                <input
                  name="amount"
                  required
                  inputMode="decimal"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label>
                <span className={labelCls}>Date</span>
                <input
                  name="expense_date"
                  type="date"
                  value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                  className={inputCls}
                />
              </label>
            </div>
            <label className="block">
              <span className={labelCls}>Category</span>
              <select
                name="category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={`${inputCls} capitalize`}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>What was it?</span>
              <input
                name="description"
                placeholder="Gel polish restock, new e-file bits…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Receipt photo (optional)</span>
              <input
                name="receipt"
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return setReceipt(null);
                  try {
                    setReceipt(await downscaleToJpegDataUrl(file, { maxEdge: 1400, quality: 0.75 }));
                  } catch {
                    setMsg({ error: true, text: "Couldn't read that photo. Try another." });
                  }
                }}
                className="text-sm"
              />
              {receipt && <span className="block text-xs text-green-700 mt-1">Photo attached ✓</span>}
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 bg-rose-800 text-white text-sm font-semibold hover:bg-rose-900 transition disabled:opacity-50"
            >
              {busy ? "Saving…" : "Log expense"}
            </button>
          </form>
        )}

        {msg && (
          <p className={`text-sm mb-4 ${msg.error ? "text-red-700" : "text-green-700"}`} role="status">{msg.text}</p>
        )}

        {report.byCategory.length > 0 && (
          <div className="mb-6">
            <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">Where it goes this year</p>
            <ul className="space-y-2">
              {report.byCategory.map((c) => (
                <li key={c.category} className="text-sm">
                  <div className="flex justify-between mb-1">
                    <span className="capitalize text-stone-800">{c.category}</span>
                    <span className="text-stone-600">{formatMoney(c.cents)}</span>
                  </div>
                  <div className="h-2 bg-stone-100">
                    <div className="h-2 bg-rose-800" style={{ width: `${(c.cents / report.byCategory[0].cents) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!loaded ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : expenses.length === 0 ? (
          <p className="text-sm text-stone-500">
            Nothing logged yet. Add every supply run and bill as you go (snap the receipt). It lowers the tax bill
            and shows what you really make per set.
          </p>
        ) : (
          <ul className="divide-y divide-stone-100" data-testid="expense-list">
            {expenses.slice(0, 60).map((exp) => (
              <li key={exp.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className="text-sm">
                    <span className="font-semibold text-stone-900">{formatMoney(exp.amount_cents)}</span>{" "}
                    <span className="capitalize text-stone-500">· {exp.category}</span>
                  </p>
                  <p className="text-xs text-stone-500">
                    {prettyDate(exp.expense_date)}
                    {exp.description ? ` · ${exp.description}` : ""}
                  </p>
                  {receiptUrls[exp.id] && (
                    <a href={receiptUrls[exp.id]} target="_blank" rel="noopener noreferrer" className="text-xs text-rose-800 underline">
                      View receipt
                    </a>
                  )}
                </div>
                <button
                  onClick={() => removeExpense(exp)}
                  disabled={busy}
                  className="text-xs text-stone-500 underline hover:text-red-700"
                >
                  delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
