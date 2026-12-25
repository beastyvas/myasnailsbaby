import { useState } from "react";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n) => String(n).padStart(2, "0");

/** Shift "YYYY-MM" by n months. */
function addMonths(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** A month of tappable days. `open` is the YYYY-MM-DD dates she's taking
 *  bookings on; everything else is plain grey text. Opens on the first month
 *  with an open day, and doesn't page past the last one. */
export default function DatePicker({ open, value, onChange }) {
  const sorted = [...open].sort();
  const first = sorted[0]?.slice(0, 7);
  const last = sorted[sorted.length - 1]?.slice(0, 7);
  const [picked, setPicked] = useState(null);
  const month = picked || value?.slice(0, 7) || first;
  if (!month) return null;

  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const title = start.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  const arrow = (dir, enabled, label) => (
    <button type="button" aria-label={label} disabled={!enabled} onClick={() => setPicked(addMonths(month, dir))}
      className="flex h-11 w-11 items-center justify-center rounded-xl text-maroon enabled:cursor-pointer enabled:bg-tint enabled:hover:bg-[#f9e3e5] disabled:text-[#857c77]">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={dir < 0 ? "m15 5-7 7 7 7" : "m9 5 7 7-7 7"} />
      </svg>
    </button>
  );

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <p className="font-gabarito text-[20px] font-semibold" aria-live="polite">{title}</p>
        <div className="flex gap-2">
          {arrow(-1, month > first, "Previous month")}
          {arrow(1, month < last, "Next month")}
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAYS.map((d) => <span key={d} className="text-[14px] leading-6 font-medium text-muted">{d}</span>)}
        {Array.from({ length: count }, (_, i) => {
          const iso = `${month}-${pad(i + 1)}`;
          const isOpen = open.includes(iso);
          const chosen = iso === value;
          const style = i === 0 ? { gridColumnStart: start.getUTCDay() + 1 } : undefined;
          if (!isOpen) return <span key={iso} style={style} className="text-[17px] leading-[46px] text-[#857c77]">{i + 1}</span>;
          return (
            <button key={iso} type="button" style={style} onClick={() => onChange(iso)} aria-pressed={chosen}
              aria-label={new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
              className={`cursor-pointer rounded-xl text-[17px] leading-[46px] ${chosen ? "bg-maroon font-bold text-white" : "bg-[#fbe6e8] font-semibold hover:bg-[#f6d0d5]"}`}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
