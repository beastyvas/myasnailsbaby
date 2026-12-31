import { createClient } from "@supabase/supabase-js";
import { isAdmin } from "@/utils/requireAdmin";
import { clientsDue } from "@/utils/rebook";
import { sendSms, stopRepliesReady } from "@/utils/sms";
import { dueForSet } from "@/utils/messages";
import { todayVegas, vegasParts } from "@/utils/time";
import { isQuietHour } from "@/utils/windows";

// SERVICE ROLE, behind isAdmin: sms_log and marketing_optouts can't be read
// from the browser.
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const SETTINGS_ID = "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9";

/** Small, so one request can't outlast the function's time limit. The
 *  dashboard sends the list in batches of this. */
const MAX_BATCH = 5;

/**
 * GET: who is due for a fill.
 * POST { bookingId }: Mya messaged them herself. Sends nothing.
 * POST { sendTo: [bookingId, ...] }: text them from the site. With `one`, Mya
 *   picked that person herself, so it goes even if they might already be coming.
 */
export default async function handler(req, res) {
  if (!(await isAdmin(req, res))) {
    return res.status(401).json({ error: "Please log in again." });
  }

  if (req.method === "POST" && req.body?.sendTo) return sendBatch(req.body.sendTo, req.body.one === true, res);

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

  const { clients, error } = await loadDue();
  if (error) return res.status(500).json({ error });
  return res.status(200).json({ clients, stopReady: stopRepliesReady() });
}

async function loadDue() {
  const [bookings, settings, optOuts, sent] = await Promise.all([
    supabase.from("bookings").select("id, name, phone, instagram, service, date, start_time, end_time, confirmed, refunded, no_show, session_id, created_at, marketing_ok, referral"),
    supabase.from("settings").select("rebook_after_weeks").eq("id", SETTINGS_ID).single(),
    supabase.from("marketing_optouts").select("phone"),
    supabase.from("sms_log").select("booking_id").eq("kind", "rebook_nudge"),
  ]);
  // Without the opt-out list or the sent list, the answer could be wrong in
  // the direction that annoys someone, so give no answer.
  const failed = bookings.error || optOuts.error || sent.error;
  if (failed) {
    console.error("due-clients:", failed.message);
    return { error: "Couldn't load the list." };
  }

  const done = new Set((sent.data || []).map((s) => s.booking_id));
  const clients = clientsDue({
    bookings: bookings.data || [],
    optedOut: new Set((optOuts.data || []).map((o) => o.phone)),
    dueDays: (settings.data?.rebook_after_weeks ?? 4) * 7,
    today: todayVegas(),
  }).filter((c) => !done.has(c.bookingId));
  return { clients };
}

async function sendBatch(ids, one, res) {
  if (!Array.isArray(ids) || !ids.length || ids.length > (one ? 1 : MAX_BATCH)) {
    return res.status(400).json({ error: "Bad list" });
  }
  if (!stopRepliesReady()) return res.status(409).json({ error: "STOP replies aren't set up yet. Let Nick know." });
  if (isQuietHour(Number(vegasParts().time.slice(0, 2)))) {
    return res.status(409).json({ error: "It's too late to text clients. Try between 8am and 9pm." });
  }

  // Worked out again here, not taken from the browser: someone may have booked
  // or replied STOP since the page loaded.
  const { clients, error } = await loadDue();
  if (error) return res.status(500).json({ error });

  const sent = [], failed = [];
  for (const c of clients.filter((c) => c.canBulk && (one || !c.maybeActive) && ids.includes(c.bookingId))) {
    // Claim first, like the hourly job, so a double tap can't text them twice.
    const { error: claimErr } = await supabase.from("sms_log").insert({ booking_id: c.bookingId, kind: "rebook_nudge" });
    if (claimErr) {
      if (claimErr.code !== "23505") failed.push(c.bookingId);
      continue;
    }
    if (await sendSms(c.phone, dueForSet({ name: c.name }), { listenForReplies: true })) sent.push(c.bookingId);
    else {
      await supabase.from("sms_log").delete().eq("booking_id", c.bookingId).eq("kind", "rebook_nudge");
      failed.push(c.bookingId);
    }
  }
  return res.status(200).json({ sent, failed });
}
