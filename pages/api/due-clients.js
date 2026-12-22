import { createClient } from "@supabase/supabase-js";
import { isAdmin } from "@/utils/requireAdmin";
import { clientsDue } from "@/utils/rebook";
import { todayVegas } from "@/utils/time";

// SERVICE ROLE, behind isAdmin: sms_log and marketing_optouts can't be read
// from the browser.
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const SETTINGS_ID = "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9";

/** GET: who is due for a fill. POST { bookingId }: Mya texted them herself.
 *  Neither sends anything. */
export default async function handler(req, res) {
  if (!(await isAdmin(req, res))) {
    return res.status(401).json({ error: "Please log in again." });
  }

  if (req.method === "POST") {
    const bookingId = req.body?.bookingId;
    if (typeof bookingId !== "string" || !bookingId) return res.status(400).json({ error: "Missing booking" });
    // The same row the automatic nudge claims, so they can't get both.
    const { error } = await supabase.from("sms_log").insert({ booking_id: bookingId, kind: "rebook_nudge" });
    if (error && error.code !== "23505") {
      console.error("due-clients:", error.message);
      return res.status(500).json({ error: "Couldn't save that. Try again." });
    }
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const [bookings, settings, optOuts, sent] = await Promise.all([
    supabase.from("bookings").select("id, name, phone, service, date, start_time, end_time, confirmed, refunded, no_show, session_id, created_at, marketing_ok, referral"),
    supabase.from("settings").select("rebook_after_weeks").eq("id", SETTINGS_ID).single(),
    supabase.from("marketing_optouts").select("phone"),
    supabase.from("sms_log").select("booking_id").eq("kind", "rebook_nudge"),
  ]);
  // Without the opt-out list or the sent list, the answer could be wrong in
  // the direction that annoys someone, so give no answer.
  const failed = bookings.error || optOuts.error || sent.error;
  if (failed) {
    console.error("due-clients:", failed.message);
    return res.status(500).json({ error: "Couldn't load the list." });
  }

  const done = new Set((sent.data || []).map((s) => s.booking_id));
  const clients = clientsDue({
    bookings: bookings.data || [],
    optedOut: new Set((optOuts.data || []).map((o) => o.phone)),
    dueDays: (settings.data?.rebook_after_weeks ?? 4) * 7,
    today: todayVegas(),
  }).filter((c) => !done.has(c.bookingId));
  return res.status(200).json({ clients });
}
