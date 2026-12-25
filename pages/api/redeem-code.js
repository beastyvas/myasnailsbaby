import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { cleanCode } from "@/utils/depositCodes";
import { decodeInspoPaths } from "@/utils/inspo";
import * as M from "@/utils/messages";
import { quote } from "@/utils/pricing";
import { normalizePhone, sendSms } from "@/utils/sms";
import { sendSmsOnce } from "@/utils/smsOnce";
import { prettyDate, to12h, todayVegas } from "@/utils/time";

// SERVICE ROLE: the public can't read or change deposit_codes.
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const BAD_CODE = "That code isn't valid. Check it, or DM @myasnailsbaby.";
const USED_CODE = "That code has already been used.";
const TAKEN = "Someone just booked that time. Please pick another.";

const text = (v, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Book with a giveaway code instead of paying the deposit.
 *
 * POST { code }                   is this code good? Changes nothing.
 * POST { code, bookingMetadata }  use it up and book the appointment.
 *
 * Paid bookings are written by the Stripe webhook. These never reach Stripe,
 * so no card is saved and no no-show fee can be charged.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const code = cleanCode(req.body?.code);
  if (!code) return res.status(400).json({ error: BAD_CODE });
  const { data: found, error: findErr } = await supabase
    .from("deposit_codes").select("code, note, used_at, booking_id").eq("code", code).maybeSingle();
  if (findErr) {
    console.error("redeem-code lookup:", findErr.message);
    return res.status(500).json({ error: "Couldn't check that code. Please try again." });
  }
  if (!found) return res.status(404).json({ error: BAD_CODE });

  const md = req.body.bookingMetadata;
  if (found.used_at) {
    // Same booking again: the first answer got lost on the way back to them.
    if (md?.booking_id && md.booking_id === found.booking_id) return res.status(200).json({ ok: true });
    return res.status(409).json({ error: USED_CODE });
  }
  if (!md) return res.status(200).json({ ok: true });

  // ── the booking ──
  const start = String(md.start_time ?? "").match(/^(\d{2}):(\d{2})(:\d{2})?$/);
  const hours = Number(md.duration);
  const phone = text(md.phone, 30);
  if (
    !UUID.test(md.booking_id ?? "") || !text(md.name) || !normalizePhone(phone ?? "") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(md.date ?? "") || md.date <= todayVegas() ||
    !start || !(hours >= 1 && hours <= 8)
  ) {
    return res.status(400).json({ error: "Something is missing from your booking. Please check it and try again." });
  }
  const startTime = `${start[1]}:${start[2]}:00`;
  const endMin = Number(start[1]) * 60 + Number(start[2]) + hours * 60;
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}:00`;
  if (endMin >= 24 * 60) return res.status(400).json({ error: "Please pick an earlier time." });

  const { data: conflicts, error: conflictErr } = await supabase
    .rpc("bookings_conflict", { p_date: md.date, p_start: startTime, p_end: endTime });
  if (conflictErr) {
    console.error("redeem-code conflict check:", conflictErr.message);
    return res.status(500).json({ error: "Couldn't check that time. Please try again." });
  }
  if (conflicts?.length) return res.status(409).json({ error: TAKEN });

  // Claim the code before booking. `used_at is null` in the same statement is
  // what stops two people, or two taps, from both getting it.
  const { data: claimed, error: claimErr } = await supabase
    .from("deposit_codes")
    .update({ used_at: new Date().toISOString(), used_by: text(md.name), booking_id: md.booking_id })
    .eq("code", code).is("used_at", null).select("code");
  if (claimErr) {
    console.error("redeem-code claim:", claimErr.message);
    return res.status(500).json({ error: "Couldn't use that code. Please try again." });
  }
  if (!claimed?.length) return res.status(409).json({ error: USED_CODE });

  const priced = quote({
    bookingNails: md.booking_nails,
    service: md.service,
    length: md.length,
    artLevel: md.artLevel,
    soakoff: md.soakoff,
    pedicure: md.pedicure,
    pedicureType: md.pedicure_type,
    pediFrench: md.pedi_french === "yes",
  });
  const row = {
    id: md.booking_id,
    name: text(md.name),
    instagram: text(md.instagram),
    phone,
    email: text(md.email),
    service: text(md.service),
    art_level: text(md.artLevel),
    length: text(md.length),
    date: md.date,
    start_time: startTime,
    end_time: endTime,
    duration: hours,
    // On the appointment itself, so she knows why there's no deposit.
    notes: [text(md.notes, 2000), `Giveaway code ${code}${found.note ? ` (${found.note})` : ""}`].filter(Boolean).join(" · "),
    soakoff: text(md.soakoff),
    returning: text(md.returning),
    referral: text(md.referral),
    pedicure: text(md.pedicure),
    pedicure_type: text(md.pedicure_type),
    booking_nails: text(md.booking_nails),
    pedi_french: md.pedi_french === "yes" ? "yes" : "no",
    quoted_cents: priced.unknown ? null : priced.total,
    inspo_urls: decodeInspoPaths(md.inspo_urls),
    marketing_ok: md.marketing_ok === "yes",
    paid: false,
    deposit_waived: true,
    confirmed: true,
    // Marks it as booked online, like a Stripe session does.
    session_id: `code:${code}`,
  };
  const { error: insertErr } = await supabase.from("bookings").insert([row]);
  if (insertErr) {
    console.error("redeem-code insert:", insertErr.message);
    // Give the code back: they have no appointment.
    await supabase.from("deposit_codes")
      .update({ used_at: null, used_by: null, booking_id: null }).eq("code", code);
    return res.status(500).json({ error: "Couldn't book that. Your code still works, please try again." });
  }

  // They're booked. Nothing below may turn that into an error.
  try {
    await notify(row, code);
  } catch (err) {
    console.error("redeem-code notify:", err?.message || err);
  }
  return res.status(200).json({ ok: true });
}

async function notify(row, code) {
  await sendSmsOnce(supabase, row.id, "booking_confirmation", row.phone,
    M.bookingConfirmation({ name: row.name, date: row.date, startTime: row.start_time }));

  const owner = M.ownerNewBooking({
    name: row.name,
    service: row.service,
    pedicure: row.pedicure,
    pediFrench: row.pedi_french === "yes",
    date: row.date,
    startTime: row.start_time,
    quotedCents: row.quoted_cents,
    depositCents: 0,
  }) + `\nGiveaway code ${code}: no deposit paid.`;
  if (process.env.MYA_PHONE_NUMBER) await sendSms(process.env.MYA_PHONE_NUMBER, owner);

  if (!process.env.RESEND_API_KEY) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = "Mya's Nails <bookings@myasnailsbaby.com>";
  await resend.emails.send({
    from, to: ["myasnailsbaby@gmail.com"], subject: "New giveaway booking 💅",
    text: `${owner}\n\nPhone: ${row.phone}\nInstagram: ${row.instagram ?? ""}\nNotes: ${row.notes}`,
  });
  if (row.email) {
    await resend.emails.send({
      from, to: [row.email], subject: "Your Appointment is Confirmed 💅",
      text: `Hi ${row.name},\n\nYou're booked with Mya for ${prettyDate(row.date)} at ${to12h(row.start_time)}. ` +
        `Your giveaway code covered the deposit.\n\nNeed to move it? Reschedule at https://www.myasnailsbaby.com/reschedule ` +
        `at least 48 hours ahead, or DM @myasnailsbaby.`,
    });
  }
}
