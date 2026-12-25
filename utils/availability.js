import { supabase } from "@/utils/supabaseClient";
import { hoursUntil, vegasParts } from "@/utils/time";

const hour = (t) => parseInt(String(t).split(":")[0], 10);

/** The dates she's taking bookings on, from 24 hours out. `past` says whether
 *  days that have gone by are still in the table. Throws if they don't load. */
export async function loadOpenDates() {
  const { data, error } = await supabase.from("availability").select("date");
  if (error) throw new Error(error.message);
  // The Vegas date 24 hours from now.
  const min = vegasParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;
  return {
    dates: [...new Set(data.map((d) => d.date).filter((d) => d >= min))],
    past: data.some((d) => d.date < min),
  };
}

/** Start times ("14:00") on `date` with room for `duration` hours, at least 24
 *  hours away. `moving` is a booking being rescheduled: its own slot counts as
 *  free, but its current time isn't offered. Throws if they don't load. */
export async function loadOpenTimes(date, duration, moving = null) {
  const [day, booked] = await Promise.all([
    supabase.from("availability").select("start_time, end_time").eq("date", date).single(),
    supabase.rpc("get_booked_slots", { p_date: date }),
  ]);
  if (day.error || booked.error) throw new Error((day.error || booked.error).message);

  const taken = booked.data.map((b) => ({ start: hour(b.start_time), end: hour(b.end_time) }));
  const own = moving?.date === date ? hour(moving.start_time) : null;
  if (own !== null) {
    // The slots come back without booking ids, so its own is found by time.
    const i = taken.findIndex((r) => r.start === own && r.end === hour(moving.end_time));
    if (i > -1) taken.splice(i, 1);
  }

  const open = [];
  for (let h = hour(day.data.start_time); h <= hour(day.data.end_time) - duration; h++) {
    const t = `${String(h).padStart(2, "0")}:00`;
    const overlaps = taken.some((r) => h < r.end && h + duration > r.start);
    if (!overlaps && h !== own && hoursUntil(date, t) >= 24) open.push(t);
  }
  return open;
}
