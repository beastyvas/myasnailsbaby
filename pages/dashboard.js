// pages/dashboard.js
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import dynamic from "next/dynamic";
import { v4 as uuidv4 } from "uuid";
import "react-calendar/dist/Calendar.css";
import { InspoStrip, InspoUploader } from "@/components/InspoPhotos";
import { DEFAULT_PERCENT, MAX_PERCENT, MIN_PERCENT, clampPercent } from "@/utils/reactivation";
import { bookingCharge, shortAgo, summarizeClient } from "@/utils/clientSummary";
import { feeLabel, noShowFee } from "@/utils/noShow";
import { normalizePhone } from "@/utils/sms";
import { BOOKABLE_SERVICES, DEPOSIT_CENTS, LENGTH_OPTIONS, formatPrice, quoteBooking, serviceLabel } from "@/utils/pricing";
import { GROWTH_ENABLED, REBOOK_NUDGE_ENABLED, REVIEW_ASK_ENABLED } from "@/utils/features";
import { hoursUntil, todayVegas, vegasParts } from "@/utils/time";
import Logo from "@/components/Logo";
import MoneyTab from "@/components/MoneyTab";
import DueClients from "@/components/DueClients";
import DepositCodes from "@/components/DepositCodes";
import LinkTest from "@/components/LinkTest";
import { galleryUrl, isSiteImage } from "@/utils/storage";
import { GALLERY_LEVELS } from "@/utils/galleryLevels";
import NumbersTab from "@/components/NumbersTab";
import { CloseOutForm, CollectedLine, TrackingCard } from "@/components/CloseOut";
import { buildNumbers, trackingTodos } from "@/utils/numbers";

/** How long a past appointment stays on the Appointments tab. */
const RECENT_DAYS = 14;

const Calendar = dynamic(() => import("react-calendar"), { ssr: false });

const inputCls = "w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 placeholder-stone-400 bg-white text-sm";
const selectCls = "w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 bg-white text-sm";
const labelCls = "block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2";
const btnPrimary = "bg-rose-800 hover:bg-rose-900 text-white px-6 py-3 font-medium text-sm tracking-wide transition disabled:bg-stone-300 disabled:text-stone-500 disabled:cursor-not-allowed";
const btnSecondary = "border border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900 px-5 py-2.5 font-medium text-sm transition";

/**
 * Service choices for Mya's own forms — same list and order as the booking
 * page, from the one source in utils/pricing.js, plus "N/A" for a block-off
 * with no service attached.
 *
 * `current` is kept as an option when it isn't in the list. Bookings exist
 * under names Mya no longer sells ("Hard Gel", "Builder Gel Manicure"), and
 * without this, opening one for editing would show a blank service and
 * quietly overwrite it on save.
 */
function serviceOptions(current) {
  const base = ["N/A", ...BOOKABLE_SERVICES.map((s) => s.value)];
  return current && !base.includes(current) ? [...base, current] : base;
}

/**
 * Length choices for Mya's own forms, from the same list the booking page
 * and the prices use (Short, Medium, Large, XL, XXL). These dropdowns used
 * to offer a single "XL/XXL" the booking page no longer has, so a client who
 * booked XL or XXL had no matching choice and the form showed the wrong
 * length. Like serviceOptions, an old value is kept so it isn't lost.
 */
function lengthOptions(current) {
  const base = ["", ...LENGTH_OPTIONS];
  return current && current !== "N/A" && !base.includes(current) ? [...base, current] : base;
}
const lengthText = (v) => (v === "Small/Xtra Small" ? "Short / Xtra Short" : v || "N/A");

/** "2h ago" — relative beats a timestamp here, since the only question Mya
 *  has is whether this is still happening. */
function timeAgo(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? "yesterday" : `${days}d ago`;
}

function SectionHeading({ children }) {
  return (
    <div className="flex items-center gap-3 mb-6">
      <div className="w-0.5 h-6 bg-rose-800 flex-shrink-0" />
      <h2 className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>{children}</h2>
    </div>
  );
}

// ── Deposit status ─────────────────────────────────────────────
// One dropdown for the two columns behind it. "Not required" is for clients
// Mya rebooks at the chair: no deposit was asked for, so nothing comes off
// the total and the card doesn't shout UNPAID at her.
const DEPOSIT_STATUS = [
  { value: "unpaid", label: "Not paid" },
  { value: "paid", label: "Paid" },
  { value: "waived", label: "Deposit not required" },
];
const depositStatusOf = (b) => (b.paid ? "paid" : b.deposit_waived ? "waived" : "unpaid");
const depositFields = (status) => ({ paid: status === "paid", deposit_waived: status === "waived" });

/** The fields the price is worked out from. */
const PRICE_FIELDS = ["service", "length", "art_level", "soakoff", "pedicure", "pedicure_type"];

function DepositStatusSelect({ formData, setFormData }) {
  return (
    <div>
      <label className={labelCls}>Deposit</label>
      <select value={depositStatusOf(formData)}
        onChange={(e) => setFormData({ ...formData, ...depositFields(e.target.value) })} className={selectCls}>
        {DEPOSIT_STATUS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** "Est. $70 total" under the form, so she sees what the card will say. */
function PricePreview({ formData }) {
  const cents = quoteBooking(formData);
  return (
    <div className="bg-white border border-stone-200 p-3 text-sm text-stone-700">
      {cents
        ? <>Est. total <strong>{formatPrice(cents)}</strong>{formData.paid ? ` — ${formatPrice(DEPOSIT_CENTS)} deposit comes off` : " — nothing taken off"}</>
        : "No price yet — pick a service and length to see the total."}
    </div>
  );
}

// ── Edit Booking Form ──────────────────────────────────────────
function EditBookingForm({ booking, onSave, onCancel }) {
  const [formData, setFormData] = useState({
    name: booking.name || "",
    instagram: booking.instagram || "",
    phone: booking.phone || "",
    service: booking.service || "",
    art_level: booking.art_level || "",
    length: booking.length || "",
    soakoff: booking.soakoff || "",
    pedicure: booking.pedicure || "no",
    pedicure_type: booking.pedicure_type || "",
    date: booking.date || "",
    start_time: booking.start_time || "",
    duration: booking.duration || 1,
    notes: booking.notes || "",
    returning: booking.returning || "no",
    referral: booking.referral || "",
    paid: booking.paid || false,
    deposit_waived: booking.deposit_waived || false,
    inspo_urls: booking.inspo_urls || [],
  });
  // On by default: when Mya changes something the client needs to know,
  // they get it. Untick for a quiet fix (a typo, a record correction).
  const [textClient, setTextClient] = useState(true);

  const handleSubmit = (e) => {
    e.preventDefault();
    const [hour, minute] = formData.start_time.split(":");
    const endHour = parseInt(hour) + parseInt(formData.duration);
    const end_time = `${endHour.toString().padStart(2, "0")}:${minute || "00"}`;
    // Same null-for-empty convention as the webhook and the new-appointment
    // form. Removing the last photo has to clear the column, not leave {}.
    const inspo_urls = formData.inspo_urls?.length ? formData.inspo_urls : null;
    // Keep what the client was quoted at checkout unless the service itself
    // changed; price it fresh when it did, or when there was never a price
    // (anything Mya added herself before this existed).
    const pricingChanged = PRICE_FIELDS.some((f) => String(booking[f] ?? "") !== String(formData[f] ?? ""));
    const extra = {};
    if (pricingChanged || !(Number(booking.quoted_cents) > 0)) {
      extra.quoted_cents = quoteBooking({ ...formData, pedi_french: booking.pedi_french });
    }
    onSave({ ...formData, ...extra, inspo_urls, end_time }, { textClient });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { label: "Name", key: "name", type: "text", required: true },
          { label: "Instagram", key: "instagram", type: "text" },
          { label: "Phone", key: "phone", type: "tel" },
        ].map(({ label, key, type, required }) => (
          <div key={key}>
            <label className={labelCls}>{label}</label>
            <input type={type} required={required} value={formData[key]}
              onChange={(e) => setFormData({ ...formData, [key]: e.target.value })}
              className={inputCls} />
          </div>
        ))}

        <div>
          <label className={labelCls}>Service</label>
          <select value={formData.service} onChange={(e) => setFormData({ ...formData, service: e.target.value })} className={selectCls}>
            {serviceOptions(formData.service).map(v => <option key={v}>{v}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Art Level</label>
          <select value={formData.art_level} onChange={(e) => setFormData({ ...formData, art_level: e.target.value })} className={selectCls}>
            {["","Level 1","Level 2","Level 3","Level 4","French Tips"].map(v => <option key={v} value={v}>{v || "N/A"}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Length</label>
          <select value={formData.length} onChange={(e) => setFormData({ ...formData, length: e.target.value })} className={selectCls}>
            {lengthOptions(formData.length).map(v => <option key={v} value={v}>{lengthText(v)}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Soak-Off</label>
          <select value={formData.soakoff} onChange={(e) => setFormData({ ...formData, soakoff: e.target.value })} className={selectCls}>
            <option value="none">No Soak-Off</option>
            <option value="soak-off">Soak-Off</option>
            <option value="foreign">Foreign Soak-Off</option>
          </select>
        </div>

        <div>
          <label className={labelCls}>Pedicure</label>
          <select value={formData.pedicure} onChange={(e) => setFormData({ ...formData, pedicure: e.target.value })} className={selectCls}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </div>

        {formData.pedicure === "yes" && (
          <div>
            <label className={labelCls}>Pedicure Type</label>
            <select value={formData.pedicure_type} onChange={(e) => setFormData({ ...formData, pedicure_type: e.target.value })} className={selectCls}>
              <option value="">Select Type</option>
              <option value="Gel pedicure">Gel Pedicure</option>
              <option value="Gel pedciure + Acrylic big toes">Gel Pedicure + Acrylic Big Toes</option>
              <option value="Acrylic Pedicure">Acrylic Pedicure</option>
            </select>
          </div>
        )}

        <div>
          <label className={labelCls}>Date</label>
          <input type="date" required value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Start Time</label>
          <input type="time" required value={formData.start_time}
            onChange={(e) => setFormData({ ...formData, start_time: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Duration (hours)</label>
          <input type="number" min="1" max="5" required value={formData.duration}
            onChange={(e) => setFormData({ ...formData, duration: parseInt(e.target.value) })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Client Type</label>
          <select value={formData.returning} onChange={(e) => setFormData({ ...formData, returning: e.target.value })} className={selectCls}>
            <option value="no">New Client</option>
            <option value="yes">Returning Client</option>
          </select>
        </div>

        <DepositStatusSelect formData={formData} setFormData={setFormData} />
      </div>

      <PricePreview formData={{ ...formData, pedi_french: booking.pedi_french }} />

      {formData.returning === "no" && (
        <div>
          <label className={labelCls}>Referral</label>
          <input type="text" value={formData.referral}
            onChange={(e) => setFormData({ ...formData, referral: e.target.value })} className={inputCls} />
        </div>
      )}

      <div>
        <label className={labelCls}>Notes</label>
        <textarea rows="3" value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })} className={`${inputCls} resize-none`} />
      </div>

      {/* Keyed to the real row id, since this booking already exists. Covers
          the client who books first and texts the picture afterwards. */}
      <InspoUploader
        bookingId={booking.id}
        paths={formData.inspo_urls}
        onChange={(inspo_urls) => setFormData({ ...formData, inspo_urls })}
        hint="Removing one takes it off the booking; the file is cleaned up automatically."
      />

      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={textClient} onChange={(e) => setTextClient(e.target.checked)}
          className="w-4 h-4 accent-rose-800 mt-0.5" />
        <span className="text-sm text-stone-700 leading-relaxed">
          Text {(formData.name || "the client").split(" ")[0]} the updated appointment
          <span className="text-stone-500"> — only sends if the date, time or service details changed</span>
        </span>
      </label>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className={btnSecondary}>Cancel</button>
        <button type="submit" className={btnPrimary}>Save Changes</button>
      </div>
    </form>
  );
}

// ── New Appointment Form ───────────────────────────────────────
function NewAppointmentForm({ onSuccess }) {
  const [formData, setFormData] = useState({
    name: "", instagram: "", phone: "", email: "",
    service: "", art_level: "", length: "", soakoff: "none",
    pedicure: "no", pedicure_type: "", date: "", start_time: "",
    duration: 2, notes: "", returning: "no", referral: "", paid: false,
    deposit_waived: false, inspo_urls: [],
  });

  // No row exists yet, so photos are keyed to a uuid minted here — the same
  // arrangement the booking form uses. Lazy, so nothing is generated during
  // server rendering.
  const bookingIdRef = useRef(null);
  const bookingIdOnce = () => {
    if (!bookingIdRef.current) bookingIdRef.current = uuidv4();
    return bookingIdRef.current;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const [hour, minute] = formData.start_time.split(":");
    const endHour = parseInt(hour) + parseInt(formData.duration);
    const end_time = `${endHour.toString().padStart(2, "0")}:${minute || "00"}`;
    // Null rather than an empty array for "no photos", matching what the
    // Stripe webhook writes — one convention across both ways a booking is
    // created, so a query doesn't have to handle both.
    const inspo_urls = formData.inspo_urls?.length ? formData.inspo_urls : null;
    // Priced the same way as a booking from the site, so the card shows the
    // full total instead of nothing.
    const quoted_cents = quoteBooking(formData);
    const row = { ...formData, quoted_cents, inspo_urls, end_time };
    let { error } = await supabase.from("bookings").insert([row]);
    if (error && /deposit_waived/.test(error.message || "")) {
      // Column not added yet (supabase/migrations/add_deposit_waived.sql).
      // Still save the appointment rather than lose it.
      const { deposit_waived, ...rest } = row;
      ({ error } = await supabase.from("bookings").insert([rest]));
      if (!error && deposit_waived) alert("Saved, but \"deposit not required\" couldn't be stored until the database is updated.");
    }
    if (error) {
      alert("Failed to add appointment");
      console.error(error.message);
    } else {
      alert("Appointment added successfully!");
      onSuccess();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-stone-50 border border-stone-200 p-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { label: "Name *", key: "name", type: "text", required: true },
          { label: "Instagram", key: "instagram", type: "text" },
          { label: "Phone *", key: "phone", type: "tel", required: true },
          { label: "Email", key: "email", type: "email" },
        ].map(({ label, key, type, required }) => (
          <div key={key}>
            <label className={labelCls}>{label}</label>
            <input type={type} required={required} value={formData[key]}
              onChange={(e) => setFormData({ ...formData, [key]: e.target.value })}
              className={inputCls} />
          </div>
        ))}

        <div>
          <label className={labelCls}>Service</label>
          <select value={formData.service} onChange={(e) => setFormData({ ...formData, service: e.target.value })} className={selectCls}>
            {serviceOptions(formData.service).map(v => <option key={v}>{v}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Art Level</label>
          <select value={formData.art_level} onChange={(e) => setFormData({ ...formData, art_level: e.target.value })} className={selectCls}>
            {["","Level 1","Level 2","Level 3","Level 4","French Tips"].map(v => <option key={v} value={v}>{v || "N/A"}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Length</label>
          <select value={formData.length} onChange={(e) => setFormData({ ...formData, length: e.target.value })} className={selectCls}>
            {lengthOptions(formData.length).map(v => <option key={v} value={v}>{lengthText(v)}</option>)}
          </select>
        </div>

        <div>
          <label className={labelCls}>Soak-Off</label>
          <select value={formData.soakoff} onChange={(e) => setFormData({ ...formData, soakoff: e.target.value })} className={selectCls}>
            <option value="none">No Soak-Off</option>
            <option value="soak-off">Soak-Off</option>
            <option value="foreign">Foreign Soak-Off</option>
          </select>
        </div>

        <div>
          <label className={labelCls}>Pedicure</label>
          <select value={formData.pedicure} onChange={(e) => setFormData({ ...formData, pedicure: e.target.value })} className={selectCls}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </div>

        {formData.pedicure === "yes" && (
          <div>
            <label className={labelCls}>Pedicure Type</label>
            <select value={formData.pedicure_type} onChange={(e) => setFormData({ ...formData, pedicure_type: e.target.value })} className={selectCls}>
              <option value="">Select Type</option>
              <option value="Gel pedicure">Gel Pedicure</option>
              <option value="Gel pedciure + Acrylic big toes">Gel Pedicure + Acrylic Big Toes</option>
              <option value="Acrylic Pedicure">Acrylic Pedicure</option>
            </select>
          </div>
        )}

        <div>
          <label className={labelCls}>Date *</label>
          <input type="date" required value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Start Time *</label>
          <input type="time" required value={formData.start_time}
            onChange={(e) => setFormData({ ...formData, start_time: e.target.value })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Duration (hours) *</label>
          <input type="number" min="1" max="5" required value={formData.duration}
            onChange={(e) => setFormData({ ...formData, duration: parseInt(e.target.value) })} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Client Type</label>
          <select value={formData.returning} onChange={(e) => setFormData({ ...formData, returning: e.target.value })} className={selectCls}>
            <option value="no">New Client</option>
            <option value="yes">Returning Client</option>
          </select>
        </div>
      </div>

      {formData.returning === "no" && (
        <div>
          <label className={labelCls}>Referral</label>
          <input type="text" value={formData.referral}
            onChange={(e) => setFormData({ ...formData, referral: e.target.value })}
            placeholder="Who referred this client?" className={inputCls} />
        </div>
      )}

      <div>
        <label className={labelCls}>Notes</label>
        <textarea rows="3" value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Special requests or inspo details..." className={`${inputCls} resize-none`} />
      </div>

      <InspoUploader
        bookingId={bookingIdOnce}
        paths={formData.inspo_urls}
        onChange={(inspo_urls) => setFormData({ ...formData, inspo_urls })}
        hint="Pictures the client sent you."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <DepositStatusSelect formData={formData} setFormData={setFormData} />
      </div>

      <PricePreview formData={formData} />

      <button type="submit" className={`w-full ${btnPrimary}`}>ADD APPOINTMENT</button>
    </form>
  );
}

// ── Client Notes (inline editable) ───────────────────────────
function ClientNotes({ phone, initialNotes, currentLabel, onSave, saving }) {
  const [notes, setNotes] = useState(initialNotes);
  const dirty = notes !== initialNotes;
  return (
    <div>
      <label className={labelCls}>Notes</label>
      <textarea
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="e.g. prefers coffin shape, allergic to acrylics…"
        className="w-full px-4 py-3 border border-stone-300 focus:border-stone-900 focus:outline-none focus:ring-0 transition text-stone-900 placeholder-stone-400 bg-white text-sm resize-none"
      />
      {dirty && (
        <button
          onClick={() => onSave(notes)}
          disabled={saving}
          className="mt-2 text-xs font-semibold text-stone-700 hover:text-stone-900 border border-stone-300 hover:border-stone-900 px-3 py-1.5 transition"
        >
          {saving ? "Saving…" : "Save Notes"}
        </button>
      )}
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────
export default function Dashboard() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");
  const [level, setLevel] = useState("");
  const [gallery, setGallery] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [newSlot, setNewSlot] = useState({ start: "", end: "" });
  const [bookings, setBookings] = useState([]);
  const [recentBookings, setRecentBookings] = useState([]);
  const [editingBooking, setEditingBooking] = useState(null);
  // Appointment tiles that are opened up to the full card. Everything starts
  // closed so the list is a quick scan instead of a long scroll.
  const [openBookingIds, setOpenBookingIds] = useState(new Set());
  const [showNewAppointmentForm, setShowNewAppointmentForm] = useState(false);
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicPreview, setProfilePicPreview] = useState(null);
  const [uploadingProfilePic, setUploadingProfilePic] = useState(false);
  const [promoText, setPromoText] = useState("");
  const [promoEnabled, setPromoEnabled] = useState(false);
  const [savingPromo, setSavingPromo] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [scheduleSettings, setScheduleSettings] = useState([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [allBookings, setAllBookings] = useState([]);
  const [expandedClientKey, setExpandedClientKey] = useState(null);
  const [clientSearch, setClientSearch] = useState("");
  const [clientLimit, setClientLimit] = useState(25);
  const [chargingNoShow, setChargingNoShow] = useState(new Set());
  const [clientProfiles, setClientProfiles] = useState({});
  const [savingClientLabel, setSavingClientLabel] = useState(new Set());

  const [reactivation, setReactivation] = useState(null);
  const [loadingReactivation, setLoadingReactivation] = useState(false);
  const [sendingCampaign, setSendingCampaign] = useState(false);
  const [campaignMsg, setCampaignMsg] = useState(null);
  const [campaignPicks, setCampaignPicks] = useState(null); // null = everyone due
  const [showSampleText, setShowSampleText] = useState(false);
  const [reactivationPercent, setReactivationPercent] = useState("");
  const [savingPercent, setSavingPercent] = useState(false);
  const [automations, setAutomations] = useState({
    reviews_enabled: true,
    rebook_enabled: true,
    rebook_after_weeks: 4,
  });
  const [savingAutomations, setSavingAutomations] = useState(false);
  const [autoStatus, setAutoStatus] = useState(null);
  // null until loaded, so the to-do card never flashes "no expenses" at her.
  const [tracking, setTracking] = useState(null);
  const [removing, setRemoving] = useState(null);

  /** What the Numbers tab and the to-do card need beyond the bookings. */
  async function fetchTracking() {
    const [expenses, cancellations, openHours] = await Promise.all([
      supabase.from("expenses").select("expense_date, category, amount_cents"),
      supabase.from("cancellations").select("appointment_date, cancelled_by, hours_notice"),
      supabase.from("open_hours_log").select("date, minutes"),
    ]);
    const failed = expenses.error || cancellations.error || openHours.error;
    if (failed) console.error("Tracking:", failed.message);
    setTracking({
      expenses: expenses.data || [],
      cancellations: cancellations.data || [],
      openHours: openHours.data || [],
      expensesFailed: !!expenses.error,
      error: failed?.message || null,
    });
  }

  /** What the site has been doing on its own. Never blocks the dashboard —
   *  a failure here just hides the panel rather than breaking the page. */
  async function fetchAutomationStatus() {
    try {
      const res = await fetch("/api/automations-status");
      if (!res.ok) return;
      setAutoStatus(await res.json());
    } catch {
      /* panel stays hidden */
    }
  }

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        await Promise.all([
          fetchGallery(), fetchAvailability(), fetchBookings(),
          fetchBio(), fetchScheduleSettings(), fetchClientProfiles(),
          fetchAutomationStatus(), fetchTracking(),
        ]);
      }
      setReady(true);
    })();
  }, []);

  // Loaded on first visit to the tab rather than on mount: these are the only
  // views that need a round trip to the server, and most dashboard sessions
  // never open them.
  useEffect(() => {
    if (activeTab === "reactivate" && !reactivation && !loadingReactivation) {
      fetchReactivation();
    }
    // Expenses are logged in the Money tab, so re-read them on the way back.
    if (tracking && (activeTab === "overview" || activeTab === "numbers")) fetchTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-10 h-10 border-2 border-stone-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-stone-600 text-sm">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  // ── Fetchers ──────────────────────────────────────────────────
  async function fetchBio() {
    const BASE = "bio, profile_picture_url, promo_text, promo_enabled";
    const ADDED = "reactivation_percent, rebook_after_weeks, reviews_enabled, rebook_enabled";
    // Selecting a column the database doesn't have fails the whole query, so
    // until the migrations have been run the bio and promo settings would
    // silently stop loading. Fall back to the columns that predate them.
    let { data, error } = await supabase.from("settings").select(`${BASE}, ${ADDED}`).single();
    if (error) {
      ({ data, error } = await supabase.from("settings").select(BASE).single());
      if (!error) console.warn("Newer settings columns are missing — run the migrations in supabase/migrations/");
    }
    if (!error && data) {
      setBio(data.bio || "");
      setProfilePicPreview(data.profile_picture_url || null);
      setPromoText(data.promo_text || "");
      setPromoEnabled(data.promo_enabled || false);
      setReactivationPercent(String(data.reactivation_percent ?? DEFAULT_PERCENT));
      setAutomations({
        reviews_enabled: data.reviews_enabled ?? true,
        rebook_enabled: data.rebook_enabled ?? true,
        rebook_after_weeks: data.rebook_after_weeks ?? 4,
      });
    }
  }

  const saveAutomations = async () => {
    setSavingAutomations(true);
    const clamp = (v, lo, hi, fallback) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
    };
    const payload = {
      reviews_enabled: !!automations.reviews_enabled,
      rebook_enabled: !!automations.rebook_enabled,
      rebook_after_weeks: clamp(automations.rebook_after_weeks, 1, 12, 4),
    };
    const { error } = await supabase
      .from("settings")
      .update(payload)
      .eq("id", "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9");
    setSavingAutomations(false);
    setAutomations(payload);
    if (error) { alert("Failed to save."); return; }
    alert("Saved!");
  };

  // ── Reactivation campaign ────────────────────────────────────
  // Everything the campaign needs comes from one authenticated route: the
  // offer log and the opt-out list are service-role only, so the dashboard's
  // anon client can't read them directly.
  async function fetchReactivation() {
    setLoadingReactivation(true);
    try {
      const res = await fetch("/api/reactivation");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load the campaign.");
      setReactivation(json);
      setCampaignPicks(null);
    } catch (err) {
      setCampaignMsg(err.message);
    } finally {
      setLoadingReactivation(false);
    }
  }

  const sendCampaign = async () => {
    const recipients = reactivation?.recipients ?? [];
    const targets = campaignPicks ? recipients.filter((r) => campaignPicks.includes(r.phone)) : recipients;
    if (targets.length === 0) return;

    const ok = confirm(
      `Text ${targets.length} ${targets.length === 1 ? "client" : "clients"} ${reactivation.percentOff}% off?\n\n` +
      `Each offer is good for ${reactivation.windowDays} days. This sends real texts and can't be undone.`
    );
    if (!ok) return;

    setSendingCampaign(true);
    setCampaignMsg(null);
    try {
      const res = await fetch("/api/reactivation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(campaignPicks ? { phones: campaignPicks } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Send failed.");

      const parts = [`Sent ${json.sent} ${json.sent === 1 ? "text" : "texts"}.`];
      if (json.failed?.length) parts.push(`Couldn't reach: ${json.failed.join(", ")}.`);
      setCampaignMsg(parts.join(" "));
      await fetchReactivation();
    } catch (err) {
      setCampaignMsg(err.message);
    } finally {
      setSendingCampaign(false);
    }
  };

  const setOptOut = async (phone, optedOut) => {
    const res = await fetch("/api/reactivation-optout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, opted_out: optedOut }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setCampaignMsg(json.error || "Couldn't update that.");
      return;
    }
    await fetchReactivation();
  };

  const saveReactivationPercent = async () => {
    setSavingPercent(true);
    const clamped = clampPercent(reactivationPercent);
    const { error } = await supabase
      .from("settings")
      .update({ reactivation_percent: clamped })
      .eq("id", "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9");
    setSavingPercent(false);
    setReactivationPercent(String(clamped));
    if (error) { alert("Failed to save the offer."); return; }
    alert(`Reactivation offer set to ${clamped}% off.`);
    if (reactivation) fetchReactivation();
  };

  async function fetchClientProfiles() {
    const { data, error } = await supabase.from("clients").select("*");
    if (error) { console.error(error.message); return; }
    const map = {};
    (data || []).forEach((c) => { map[c.phone] = c; });
    setClientProfiles(map);
  }

  async function saveClientLabel(phone, label, notes) {
    setSavingClientLabel((prev) => new Set([...prev, phone]));
    await supabase
      .from("clients")
      .upsert({ phone, label: label || null, notes: notes || null }, { onConflict: "phone" });
    setClientProfiles((prev) => ({ ...prev, [phone]: { ...prev[phone], phone, label, notes } }));
    setSavingClientLabel((prev) => { const s = new Set(prev); s.delete(phone); return s; });
  }

  async function fetchScheduleSettings() {
    const { data, error } = await supabase.from("schedule_settings").select("*").order("day_of_week");
    if (!error) setScheduleSettings(data || []);
  }

  async function fetchGallery() {
    const { data, error } = await supabase.from("gallery").select("*").order("created_at", { ascending: false });
    if (!error) setGallery(data || []);
  }

  async function fetchAvailability() {
    const { data, error } = await supabase.from("availability").select("*").order("date");
    if (!error) setAvailability(data || []);
  }

  async function fetchBookings() {
    const { data, error } = await supabase.from("bookings").select("*").order("date", { ascending: true });
    if (error) { console.error(error.message); return; }
    const all = data || [];
    setAllBookings(all);
    // Today's appointments stay up for the whole day. They used to vanish five
    // minutes after the start time — a 10am set was gone by the time Mya went
    // to check the art at 11.
    const today = todayVegas();
    const upcoming = all
      .filter((b) => b.date && b.start_time && b.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.start_time).localeCompare(String(b.start_time)));
    setBookings(upcoming);

    // The last two weeks, newest first, with the full card. Nothing is
    // deleted: older visits simply stop showing here and live on under the
    // client in the Clients tab, where history, totals and win-backs need them.
    const [y, m, d] = today.split("-").map(Number);
    const cutoff = new Date(Date.UTC(y, m - 1, d - RECENT_DAYS)).toISOString().slice(0, 10);
    const recent = all
      .filter((b) => b.date && b.date < today && b.date >= cutoff && b.referral !== "MANUAL BLOCK")
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.start_time).localeCompare(String(a.start_time)));
    setRecentBookings(recent);
  }

  const handleChargeNoShow = async (booking) => {
    // Same calculation the server charges with: 50% of the service after the
    // $20 deposit — or the flat $25 for anyone who booked under the old terms.
    let serviceCents = null;
    let fee = noShowFee(booking);
    if (fee.cents == null) {
      const typed = prompt(`No price is saved on ${booking.name}'s booking. What was the full service price? (e.g. 70)`);
      if (typed == null) return;
      const dollars = Number(String(typed).replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(dollars) || dollars <= 0) { alert("That isn't a price — nothing was charged."); return; }
      serviceCents = Math.round(dollars * 100);
      fee = noShowFee(booking, serviceCents);
    }
    if (!fee.cents) { alert("Nothing left to charge — the deposit already covers the service."); return; }
    const why = fee.basis === "old-flat" ? " (they booked under the old $25 policy)" : " (50% of the service after the deposit)";
    if (!confirm(`Charge ${booking.name} a ${feeLabel(fee.cents)} no-show fee${why}? This will immediately charge their card on file.`)) return;
    setChargingNoShow((prev) => new Set([...prev, booking.id]));
    try {
      const res = await fetch("/api/charge-noshow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: booking.id, service_cents: serviceCents }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Charge failed");
      const charged = data.fee_cents ?? fee.cents;
      const patch = { no_show_charged: true, no_show_fee_amount: charged };
      setBookings((prev) => prev.map((b) => b.id === booking.id ? { ...b, ...patch } : b));
      setAllBookings((prev) => prev.map((b) => b.id === booking.id ? { ...b, ...patch } : b));
      alert(`${feeLabel(charged)} no-show fee charged to ${booking.name}'s card.`);
    } catch (err) {
      alert(`Charge failed: ${err.message}`);
    } finally {
      setChargingNoShow((prev) => { const s = new Set(prev); s.delete(booking.id); return s; });
    }
  };

  function formatTime(time24) {
    if (!time24) return "";
    const [hourStr, minuteStr = "00"] = time24.split(":");
    const hour = parseInt(hourStr, 10);
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour12}:${minuteStr}${suffix}`;
  }

  function formatTimeRange(startTime, endTime) {
    return `${formatTime(startTime)} – ${formatTime(endTime)}`;
  }

  function handleFileChange(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setPreview(reader.result);
    reader.readAsDataURL(file);
  }

  function dataURLtoFile(dataUrl, filename) {
    const arr = dataUrl.split(",");
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new File([u8arr], filename, { type: mime });
  }

  async function handleUpload() {
    if (!preview || !caption) { alert("Please choose a photo and describe the set."); return; }
    const file = dataURLtoFile(preview, `${caption}.png`);
    // The caption goes on screen; a slug of it goes in the path. Interpolating
    // the raw text meant a description containing "/" silently created a
    // nested folder, and one containing "#" or "?" produced a URL that
    // wouldn't load at all.
    const slug = caption.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "set";
    const filePath = `nails/${slug}-${Date.now()}.png`;
    const { error: uploadError } = await supabase.storage.from("gallery").upload(filePath, file);
    if (uploadError) { alert("Upload failed"); console.error(uploadError.message); return; }
    const { error: insertError } = await supabase.from("gallery").insert({ image_url: filePath, caption, level: level || null });
    if (insertError) { alert("Upload succeeded but caption save failed"); return; }
    alert("Uploaded successfully!");
    setPreview(null);
    setCaption("");
    setLevel("");
    fetchGallery();
  }

  async function handleLevelChange(item, value) {
    const { error } = await supabase.from("gallery").update({ level: value || null }).eq("id", item.id);
    if (error) { alert("That level didn't save. Please try again."); return; }
    setGallery((prev) => prev.map((g) => (g.id === item.id ? { ...g, level: value || null } : g)));
  }

  const handleAddSlot = async (e) => {
    e.preventDefault();
    if (!selectedDate || !newSlot.start || !newSlot.end) { alert("Please select date and times."); return; }
    const isoDate = new Date(selectedDate).toISOString().split("T")[0];
    const { error } = await supabase.from("availability").insert({ date: isoDate, start_time: newSlot.start, end_time: newSlot.end });
    if (error) { alert("Failed to add slot."); console.error(error.message); }
    else { setNewSlot({ start: "", end: "" }); fetchAvailability(); }
  };

  async function handleDeleteImage(item) {
    if (!confirm("Delete this set?")) return;
    if (!isSiteImage(item.image_url)) {
      const { error: deleteError } = await supabase.storage.from("gallery").remove([item.image_url]);
      if (deleteError) { alert("Delete failed"); return; }
    }
    const { error: dbError } = await supabase.from("gallery").delete().eq("id", item.id);
    if (dbError) { alert("Deleted from storage but not DB"); return; }
    setGallery((prev) => prev.filter((g) => g.id !== item.id));
  }

  function toggleSelected(id) {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  async function handleDeleteSelected() {
    if (!confirm(`Delete ${selectedIds.length} slot(s)?`)) return;
    const { error } = await supabase.from("availability").delete().in("id", selectedIds);
    if (error) { alert("Failed to delete."); console.error(error.message); }
    else { setSelectedIds([]); fetchAvailability(); }
  }

  const generateMonthAvailability = async () => {
    const { data: schedule, error: scheduleError } = await supabase.from("schedule_settings").select("*").order("day_of_week");
    if (scheduleError || !schedule) { alert("Failed to load schedule settings"); return; }
    const inserts = [];
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(selectedYear, selectedMonth, day);
      const dow = date.getDay();
      const iso = date.toISOString().split("T")[0];
      const daySchedule = schedule.find((s) => s.day_of_week === dow);
      if (!daySchedule || !daySchedule.is_open) continue;
      inserts.push({ date: iso, start_time: daySchedule.start_time, end_time: daySchedule.end_time });
    }
    if (inserts.length === 0) { alert("No availability to generate — all days closed?"); return; }
    const { error } = await supabase.from("availability").insert(inserts);
    if (error) { alert("Failed to insert slots."); console.error(error.message); }
    else { alert(`Generated ${inserts.length} availability slots!`); fetchAvailability(); }
  };

  /** A closed-out (or no-show) visit, reflected everywhere it's shown. */
  const patchBooking = (id, patch) => {
    const apply = (list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b));
    setBookings(apply);
    setRecentBookings(apply);
    setAllBookings(apply);
  };

  /**
   * Take an appointment off the calendar.
   * @param cancelledBy "client" | "mya" | null (null = added by mistake)
   */
  const handleDeleteBooking = async (booking, cancelledBy) => {
    setRemoving(null);
    const notice = hoursUntil(booking.date, booking.start_time);

    // Tell her before the row is gone — once it's deleted the phone number
    // goes with it. Cancelling on someone without telling them means they
    // turn up to a locked door, so a failed text stops the delete rather
    // than letting it go through silently.
    const tellThem = normalizePhone(booking.phone) && booking.date >= todayVegas()
      ? confirm(`Text ${booking.name || "them"} to let them know it's cancelled?`)
      : false;

    if (tellThem) {
      try {
        const res = await fetch("/api/send-cancel-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: booking.name || "there",
            phone: booking.phone,
            date: booking.date,
            start_time: formatTime(booking.start_time),
          }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          if (!confirm(`Couldn't text them (${json.error || "send failed"}).\n\nDelete the appointment anyway?`)) return;
        }
      } catch {
        if (!confirm("Couldn't text them.\n\nDelete the appointment anyway?")) return;
      }
    }

    const { error } = await supabase.from("bookings").delete().eq("id", booking.id);
    if (error) { alert("Failed to delete"); console.error(error.message); return; }
    fetchBookings();

    // Written after the delete, so a failed delete can't count as a cancel.
    if (cancelledBy) {
      const { error: logError } = await supabase.from("cancellations").insert({
        booking_id: booking.id,
        name: booking.name,
        phone: booking.phone,
        appointment_date: booking.date,
        start_time: booking.start_time,
        duration: booking.duration,
        quoted_cents: booking.quoted_cents,
        deposit_paid: !!booking.paid,
        cancelled_by: cancelledBy,
        hours_notice: notice == null ? null : Math.round(notice * 10) / 10,
      });
      if (logError) alert(`The appointment is off the calendar, but the cancellation wasn't recorded: ${logError.message}. Let Nick know.`);
      fetchTracking();
    }
  };

  /** The fields a client would want to hear about if Mya changed them. Notes,
   *  inspo, paid status and the like are her own records — no text for those. */
  const CLIENT_FIELDS = ["date", "start_time", "service", "length", "art_level", "soakoff", "pedicure", "pedicure_type"];

  const handleUpdateBooking = async (updatedData, { textClient = true } = {}) => {
    const changed = CLIENT_FIELDS.some((f) => String(editingBooking[f] ?? "") !== String(updatedData[f] ?? ""));
    let { error } = await supabase.from("bookings").update(updatedData).eq("id", editingBooking.id);
    if (error && /deposit_waived/.test(error.message || "")) {
      // Column not added yet (supabase/migrations/add_deposit_waived.sql).
      const { deposit_waived, ...rest } = updatedData;
      ({ error } = await supabase.from("bookings").update(rest).eq("id", editingBooking.id));
      if (!error && deposit_waived) alert("Saved, but \"deposit not required\" couldn't be stored until the database is updated.");
    }
    if (error) { alert("Failed to update"); console.error(error.message); return; }

    // Upcoming only: fixing the record of a visit that's already happened
    // shouldn't text the client about it.
    let note = "";
    if (textClient && changed && updatedData.phone && updatedData.date >= todayVegas()) {
      try {
        const res = await fetch("/api/send-update-sms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...updatedData, pedi_french: editingBooking.pedi_french }),
        });
        note = res.ok ? " Client texted the new details." : " But the text to the client didn't go through — let them know yourself.";
      } catch (e) {
        console.error("SMS error:", e);
        note = " But the text to the client didn't go through — let them know yourself.";
      }
    }
    alert("Appointment updated!" + note);
    setEditingBooking(null);
    fetchBookings();
  };

  const saveBio = async () => {
    setSaving(true);
    const { error } = await supabase.from("settings").update({ bio }).eq("id", "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9");
    setSaving(false);
    if (error) { alert("Failed to save bio."); } else { alert("Bio updated!"); }
  };

  const handleProfilePicChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setProfilePic(file);
    const reader = new FileReader();
    reader.onloadend = () => setProfilePicPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const uploadProfilePicture = async () => {
    if (!profilePic) { alert("Please select a photo first!"); return; }
    setUploadingProfilePic(true);
    const filePath = `profile/mya-profile-${Date.now()}.png`;
    const { error: uploadError } = await supabase.storage.from("gallery").upload(filePath, profilePic);
    if (uploadError) { alert("Upload failed"); setUploadingProfilePic(false); return; }
    const { error: updateError } = await supabase.from("settings").update({ profile_picture_url: filePath }).eq("id", "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9");
    setUploadingProfilePic(false);
    if (updateError) { alert("Upload succeeded but save failed"); } else { alert("Profile picture updated!"); setProfilePic(null); fetchBio(); }
  };

  const savePromoSettings = async () => {
    setSavingPromo(true);
    const { error } = await supabase.from("settings").update({ promo_text: promoText, promo_enabled: promoEnabled }).eq("id", "c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9");
    setSavingPromo(false);
    if (error) { alert("Failed to save promo settings."); } else { alert("Promo settings saved!"); }
  };

  const saveScheduleSettings = async () => {
    setSavingSchedule(true);
    const updates = scheduleSettings.map((day) =>
      supabase.from("schedule_settings").update({ is_open: day.is_open, start_time: day.start_time, end_time: day.end_time }).eq("day_of_week", day.day_of_week)
    );
    const results = await Promise.all(updates);
    setSavingSchedule(false);
    if (results.some((r) => r.error)) { alert("Failed to save schedule."); }
    else { alert("Schedule saved! Use Generate Availability to apply."); }
  };

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "appointments", label: "Appointments" },
    { id: "clients", label: "Clients" },
    { id: "money", label: "Money" },
    { id: "numbers", label: "Numbers" },
    // Reactivate is hidden while the growth switch is off. activeTab always
    // starts at "overview" and isn't persisted, so removing it can't strand
    // anyone on a blank page.
    ...(GROWTH_ENABLED ? [{ id: "reactivate", label: "Reactivate" }] : []),
    { id: "gallery", label: "Gallery" },
    { id: "availability", label: "Availability" },
    { id: "schedule", label: "Schedule" },
    { id: "settings", label: "Settings" },
  ];

  // One card for both the upcoming list and the recent one, so the two can
  // never drift apart — the recent card is the one she checks mid-set for
  // the art and inspo, so it has to show exactly the same things.
  const renderBookingCard = (booking) => {
    const isReturning = booking.returning === "yes";
    const editingThis = editingBooking?.id === booking.id;
    return (
      <div key={booking.id} className="border border-stone-200 hover:border-stone-400 transition-colors p-5 booking-card">
        {!editingThis ? (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-stone-900">{booking.name}</h3>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1">
                  {booking.instagram && <p className="text-xs text-stone-500">@{booking.instagram}</p>}
                  {booking.phone && <p className="text-xs text-stone-500">{booking.phone}</p>}
                  {booking.email && <p className="text-xs text-stone-500">{booking.email}</p>}
                </div>
              </div>
              <div className="text-left sm:text-right flex-shrink-0">
                <p className="font-semibold text-stone-900 text-sm">{booking.date}</p>
                <p className="text-xs text-stone-500">{formatTimeRange(booking.start_time, booking.end_time)}</p>
                <p className="text-xs text-stone-400">{booking.duration}h appointment</p>
              </div>
            </div>

            {/* The whole reactivation mechanism, from Mya's
                side. There is no code for the client to
                redeem — this flag is how she knows to take
                the discount off, so it sits above the
                details rather than among them, and names the
                figure so it isn't mental arithmetic with
                someone waiting. */}
            {/* What to charge, on every priced booking — not
                just discounted ones. This is the number she
                needs at the chair and the dashboard never
                showed it.

                bookingCharge() subtracts the deposit ONLY if
                it was actually paid. Appointments Mya adds
                herself are unpaid, and the old code took $20
                off those regardless, understating what she
                was owed on every one. */}
            {(() => {
              const c = bookingCharge(booking);
              const reasons = [
                booking.discount_percent > 0 && `${booking.discount_percent}% off — came back`,
                booking.credit_applied_cents > 0 &&
                  `${formatPrice(booking.credit_applied_cents)} credit — cancelled appt`,
              ].filter(Boolean);
              const highlight = reasons.length > 0;
              if (!c.priced && !highlight) return null;
              return (
                <div className={`mb-4 border px-3 py-2 ${highlight ? "border-rose-300 bg-rose-50" : "border-stone-200 bg-stone-50"}`}>
                  {highlight && (
                    <p className="text-xs font-semibold text-rose-900 uppercase tracking-wider">
                      {reasons.join(" · ")}
                    </p>
                  )}
                  {c.priced ? (
                    <p className={`text-sm mt-0.5 ${highlight ? "text-rose-900" : "text-stone-900"}`}>
                      <strong>{formatPrice(c.dueCents)} due at the visit</strong>
                      <span className={highlight ? "text-rose-700" : "text-stone-500"}>
                        {" "}· est. {formatPrice(c.listCents)}
                        {c.depositPaid
                          ? `, ${formatPrice(DEPOSIT_CENTS)} deposit paid`
                          : c.depositWaived ? ", deposit not required" : ", no deposit paid"}
                        {c.creditUsed > 0 ? `, ${formatPrice(c.creditUsed)} credit` : ""}
                      </span>
                    </p>
                  ) : (
                    <p className="text-sm text-rose-900 mt-0.5">
                      Take it off whatever the set comes to.
                    </p>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-x-6 gap-y-1 mb-4 text-sm">
              {booking.service && booking.service !== "N/A" && (
                <p className="text-stone-700"><span className="text-stone-400">Service: </span>{serviceLabel(booking.service)}</p>
              )}
              {booking.art_level && booking.art_level !== "N/A" && (
                <p className="text-stone-700"><span className="text-stone-400">Art: </span>{booking.art_level}</p>
              )}
              {booking.length && booking.length !== "N/A" && (
                <p className="text-stone-700"><span className="text-stone-400">Length: </span>{booking.length}</p>
              )}
              {booking.soakoff && booking.soakoff !== "none" && (
                <p className="text-stone-700"><span className="text-stone-400">Soak-Off: </span>{booking.soakoff}</p>
              )}
              {booking.pedicure === "yes" && (
                <p className="text-stone-700">
                  <span className="text-stone-400">Pedicure: </span>{booking.pedicure_type || "Yes"}
                  {/* The french-tips box on the booking form. Always says
                      one way or the other, so "no" is an answer rather than
                      something she has to wonder about. */}
                  {booking.pedi_french === "yes"
                    ? <span className="font-semibold text-rose-800"> + French tips</span>
                    : booking.pedi_french === "no" && <span className="text-stone-400"> · no french</span>}
                </p>
              )}
            </div>

            {booking.notes && (
              <div className="mb-4 bg-stone-50 border border-stone-200 p-3 text-sm text-stone-700 italic">
                &ldquo;{booking.notes}&rdquo;
              </div>
            )}

            {/* What they actually want, next to what they
                wrote. Renders nothing when there are none. */}
            <InspoStrip paths={booking.inspo_urls} />

            {/* Finished (or today): what it really came to. Stays editable. */}
            {booking.date <= today && (
              <details className="mb-4 border border-stone-200 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-rose-800">
                  {booking.no_show ? "No-show" : booking.collected_cents != null ? "Price and tip saved" : "Add price and tip"}
                </summary>
                <div className="mt-3">
                  <CollectedLine booking={booking} />
                  <CloseOutForm booking={booking} onSaved={patchBooking} />
                </div>
              </details>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <span className={`text-xs font-semibold px-2.5 py-1 border ${booking.paid ? "bg-green-50 text-green-800 border-green-200" : booking.deposit_waived ? "bg-sky-50 text-sky-800 border-sky-200" : "bg-red-50 text-red-800 border-red-200"}`}>
                  {booking.paid ? "PAID" : booking.deposit_waived ? "NO DEPOSIT NEEDED" : "UNPAID"}
                </span>
                <span className={`text-xs font-semibold px-2.5 py-1 border ${isReturning ? "bg-stone-100 text-stone-700 border-stone-200" : "bg-amber-50 text-amber-800 border-amber-200"}`}>
                  {isReturning ? "RETURNING" : "NEW CLIENT"}
                </span>
              </div>
              <div className="flex gap-4 items-center">
                {booking.stripe_payment_method_id && (
                  <button
                    onClick={() => handleChargeNoShow(booking)}
                    disabled={booking.no_show_charged || chargingNoShow.has(booking.id)}
                    className={`text-xs font-semibold uppercase tracking-wide transition ${
                      booking.no_show_charged
                        ? "text-stone-400 cursor-default"
                        : chargingNoShow.has(booking.id)
                        ? "text-amber-400 cursor-wait"
                        : "text-amber-700 hover:text-amber-900"
                    }`}
                  >
                    {booking.no_show_charged ? "No-Show Charged ✓" : chargingNoShow.has(booking.id) ? "Charging…" : "Charge No-Show"}
                  </button>
                )}
                <button onClick={() => setEditingBooking(booking)} className="text-xs font-semibold text-stone-600 hover:text-stone-900 transition uppercase tracking-wide">Edit</button>
                <button onClick={() => setRemoving(booking)} className="text-xs font-semibold text-red-600 hover:text-red-800 transition uppercase tracking-wide">Delete</button>
              </div>
            </div>

            {!isReturning && booking.referral?.trim() && booking.referral !== "MANUAL BLOCK" && (
              <p className="mt-3 pt-3 border-t border-stone-100 text-xs text-stone-400">Referred by: {booking.referral}</p>
            )}
          </>
        ) : (
          <EditBookingForm booking={editingBooking} onSave={handleUpdateBooking} onCancel={() => setEditingBooking(null)} />
        )}
      </div>
    );
  };

  const toggleBookingOpen = (id) => {
    setOpenBookingIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // "2026-12-15" -> "Tue, Dec 15". Built in UTC so the day never shifts.
  const shortDate = (ymd) => {
    const [y, m, d] = String(ymd).split("-").map(Number);
    if (!y || !m || !d) return ymd;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
      weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
    });
  };

  // The condensed version of a booking: who, when, what, and what to charge.
  // Two to a row on a phone. Tapping it opens the full card (art, inspo,
  // notes, edit, delete, no-show) across the whole row.
  const renderBookingTile = (booking) => {
    const open = openBookingIds.has(booking.id) || editingBooking?.id === booking.id;
    if (open) {
      return (
        <div key={booking.id} className="col-span-full">
          {editingBooking?.id !== booking.id && (
            <button
              onClick={() => toggleBookingOpen(booking.id)}
              className="w-full text-left text-xs font-semibold uppercase tracking-wide text-stone-500 hover:text-stone-900 bg-stone-50 border border-b-0 border-stone-200 px-5 py-2"
            >
              ▲ Collapse
            </button>
          )}
          {renderBookingCard(booking)}
        </div>
      );
    }
    const c = bookingCharge(booking);
    const isReturning = booking.returning === "yes";
    const flagged = booking.discount_percent > 0 || booking.credit_applied_cents > 0;
    const inspoCount = Array.isArray(booking.inspo_urls) ? booking.inspo_urls.length : 0;
    return (
      <button
        key={booking.id}
        onClick={() => toggleBookingOpen(booking.id)}
        className={`text-left border p-3 transition-colors hover:border-stone-400 ${flagged ? "border-rose-300 bg-rose-50" : "border-stone-200 bg-white"}`}
      >
        <p className="text-sm font-bold text-stone-900 truncate">{booking.name}</p>
        <p className="text-xs font-semibold text-stone-700 mt-1">{shortDate(booking.date)}</p>
        <p className="text-xs text-stone-500">{formatTimeRange(booking.start_time, booking.end_time)}</p>
        {booking.service && booking.service !== "N/A" && (
          <p className="text-xs text-stone-600 mt-1 truncate">
            {serviceLabel(booking.service)}
            {booking.length && booking.length !== "N/A" ? ` · ${booking.length}` : ""}
          </p>
        )}
        {c.priced && (
          <p className={`text-xs mt-1 font-semibold ${flagged ? "text-rose-900" : "text-stone-900"}`}>
            {formatPrice(c.dueCents)} due
          </p>
        )}
        <div className="flex flex-wrap gap-1 mt-2">
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 border ${booking.paid ? "bg-green-50 text-green-800 border-green-200" : booking.deposit_waived ? "bg-sky-50 text-sky-800 border-sky-200" : "bg-red-50 text-red-800 border-red-200"}`}>
            {booking.paid ? "PAID" : booking.deposit_waived ? "NO DEPOSIT" : "UNPAID"}
          </span>
          {!isReturning && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 border bg-amber-50 text-amber-800 border-amber-200">NEW</span>
          )}
          {inspoCount > 0 && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 border bg-stone-100 text-stone-600 border-stone-200">{inspoCount} inspo</span>
          )}
        </div>
      </button>
    );
  };

  const today = todayVegas();

  return (
    <main className="min-h-screen bg-stone-100">
      {/* Why it's coming off the calendar. The answer is the only record that
          a cancellation ever happened. */}
      {removing && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={() => setRemoving(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="removing-title" className="bg-white w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <h2 id="removing-title" className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>
              What happened with {removing.name}?
            </h2>
            <p className="text-sm text-stone-500 mt-1">{shortDate(removing.date)}, {formatTime(removing.start_time)}</p>
            <div className="mt-4 space-y-2">
              <button className={`w-full ${btnSecondary}`} onClick={() => handleDeleteBooking(removing, "client")}>They cancelled</button>
              <button className={`w-full ${btnSecondary}`} onClick={() => handleDeleteBooking(removing, "mya")}>I cancelled</button>
              {removing.date <= today && !removing.no_show && removing.collected_cents == null && (
                <button
                  className={`w-full ${btnSecondary}`}
                  onClick={async () => {
                    const { id } = removing;
                    const { error } = await supabase.from("bookings").update({ no_show: true }).eq("id", id);
                    if (error) { alert("Couldn't save that."); return; }
                    patchBooking(id, { no_show: true });
                    setRemoving(null);
                  }}
                >
                  They didn&rsquo;t show (keeps the record)
                </button>
              )}
              <button className={`w-full ${btnSecondary}`} onClick={() => handleDeleteBooking(removing, null)}>Added by mistake, delete it</button>
              <button className="w-full py-2.5 text-sm text-stone-600 underline" onClick={() => setRemoving(null)}>Keep the appointment</button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-stone-900 flex items-center justify-center overflow-hidden flex-shrink-0">
              {profilePicPreview ? (
                <img
                  src={`https://ywpyfrothdaademzkpnl.supabase.co/storage/v1/object/public/gallery/${profilePicPreview}`}
                  alt="Mya" className="w-full h-full object-cover"
                />
              ) : (
                <Logo white className="w-9 h-auto" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-bold text-stone-900" style={{ fontFamily: "Georgia, serif" }}>Dashboard</h1>
              <p className="text-xs text-stone-500">MyasNailsBaby</p>
            </div>
          </div>
          <button
            onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login"; }}
            className="text-sm text-stone-500 hover:text-stone-900 transition font-medium"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">

        {/* Tab Navigation */}
        <div className="mb-8 overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
          <div className="flex gap-1 min-w-max sm:min-w-0 bg-white border border-stone-200 p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-shrink-0 px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === tab.id
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── OVERVIEW ── */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {tracking && !tracking.expensesFailed && (
              <TrackingCard
                todos={trackingTodos({ bookings: allBookings, expenses: tracking.expenses, today, nowTime: vegasParts().time })}
                onSaved={patchBooking}
                onGoTo={setActiveTab}
              />
            )}
            <DueClients />

            {/* Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Today", value: bookings.filter((b) => b.date === today).length, accent: true },
                {
                  label: "This Week",
                  value: (() => {
                    const now = new Date();
                    const weekStart = new Date(now); weekStart.setDate(now.getDate() - now.getDay()); weekStart.setHours(0,0,0,0);
                    const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6); weekEnd.setHours(23,59,59,999);
                    return bookings.filter((b) => { const d = new Date(b.date); return d >= weekStart && d <= weekEnd; }).length;
                  })(),
                  accent: false,
                },
                { label: "Gallery Items", value: gallery.length, accent: false },
                { label: "Open Slots", value: availability.length, accent: false },
              ].map(({ label, value, accent }) => (
                <div key={label} className="bg-white border border-stone-200 p-5 stat-card">
                  <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2">{label}</p>
                  <p className={`text-4xl font-bold ${accent ? "text-rose-800" : "text-stone-900"}`}>{value}</p>
                </div>
              ))}
            </div>

            {/* What the site did on its own.
                Mya had no view of this at all — the site was texting her
                clients and the only record was a GitHub Actions log. If it
                stopped she'd never have noticed, she'd just have got fewer
                rebookings. The banners are the important half: they make
                silence mean something. */}
            {autoStatus?.ok && (
              <div className="bg-white border border-stone-200 p-6">
                <SectionHeading>Automatic Texts</SectionHeading>

                {autoStatus.health === "stale" && (
                  <div className="mb-4 border border-red-300 bg-red-50 px-4 py-3">
                    <p className="text-sm font-semibold text-red-900">Automatic texts may have stopped</p>
                    <p className="text-sm text-red-800 mt-0.5">
                      Nothing has run in over 6 hours. Reminders and review requests
                      probably aren&rsquo;t going out — let Nick know.
                    </p>
                  </div>
                )}
                {autoStatus.health === "never" && (
                  <div className="mb-4 border border-stone-300 bg-stone-50 px-4 py-3">
                    <p className="text-sm text-stone-700">Waiting for the first run.</p>
                  </div>
                )}
                {autoStatus.health === "failing" && (
                  <div className="mb-4 border border-red-300 bg-red-50 px-4 py-3">
                    <p className="text-sm font-semibold text-red-900">Some texts didn&rsquo;t send</p>
                    <p className="text-sm text-red-800 mt-0.5">
                      The last run couldn&rsquo;t deliver {autoStatus.failures}{" "}
                      {autoStatus.failures === 1 ? "message" : "messages"} — let Nick know.
                    </p>
                  </div>
                )}
                {autoStatus.health === "low-credits" && (
                  <div className="mb-4 border border-amber-300 bg-amber-50 px-4 py-3">
                    <p className="text-sm font-semibold text-amber-900">Texts are about to stop</p>
                    <p className="text-sm text-amber-800 mt-0.5">
                      The texting account is nearly empty — let Nick know so he can top it up.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 mb-5">
                  <div>
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">Sent today</p>
                    <p className="text-3xl font-bold text-stone-900">{autoStatus.sentToday}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">This week</p>
                    <p className="text-3xl font-bold text-stone-900">{autoStatus.sentThisWeek}</p>
                  </div>
                </div>

                {autoStatus.recent.length > 0 ? (
                  <div className="divide-y divide-stone-100 border-t border-stone-100">
                    {autoStatus.recent.map((r, i) => (
                      <div key={i} className="py-2.5 flex items-baseline justify-between gap-4">
                        <span className="text-sm text-stone-700 truncate">
                          {r.label}
                          {r.name && <span className="text-stone-400"> · {r.name}</span>}
                        </span>
                        <span className="text-xs text-stone-400 whitespace-nowrap">{timeAgo(r.sentAt)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-stone-500">
                    Nothing sent yet. Reminders go out the day before an appointment.
                  </p>
                )}
              </div>
            )}

            {/* Today's Schedule */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Today&apos;s Schedule</SectionHeading>
              {(() => {
                const todaysBookings = bookings.filter((b) => b.date === today).sort((a, b) => a.start_time.localeCompare(b.start_time));
                if (todaysBookings.length === 0) {
                  return <p className="text-stone-500 text-sm py-6 text-center">No appointments today.</p>;
                }
                return (
                  <div className="space-y-3">
                    {todaysBookings.map((b) => (
                      <div key={b.id} className="flex items-center justify-between p-4 border border-stone-200 hover:border-rose-800 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 bg-stone-900 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                            {b.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-stone-900 text-sm">{b.name}</p>
                            <p className="text-xs text-stone-500">{serviceLabel(b.service) || "—"}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-stone-900 text-sm">{formatTime(b.start_time)}</p>
                          <p className="text-xs text-stone-500">{b.duration}h</p>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Quick Actions */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Quick Actions</SectionHeading>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Appointments", tab: "appointments" },
                  { label: "Gallery", tab: "gallery" },
                  { label: "Availability", tab: "availability" },
                  { label: "Settings", tab: "settings" },
                ].map(({ label, tab }) => (
                  <button key={tab} onClick={() => setActiveTab(tab)}
                    className="border border-stone-300 text-stone-700 hover:bg-stone-900 hover:text-white hover:border-stone-900 py-3 px-4 text-sm font-medium transition">
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Upcoming This Week */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Upcoming This Week</SectionHeading>
              {(() => {
                const now = new Date();
                const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(0,0,0,0);
                const nextWeek = new Date(now); nextWeek.setDate(nextWeek.getDate() + 7); nextWeek.setHours(23,59,59,999);
                const upcoming = bookings.filter((b) => {
                  const d = new Date(b.date + "T00:00:00");
                  return d >= tomorrow && d <= nextWeek;
                }).slice(0, 5);
                if (upcoming.length === 0) return <p className="text-stone-500 text-sm text-center py-4">No appointments coming up this week.</p>;
                return (
                  <div className="space-y-2">
                    {upcoming.map((b) => (
                      <div key={b.id} className="flex items-center justify-between py-3 border-b border-stone-100 last:border-0">
                        <div>
                          <p className="font-semibold text-stone-900 text-sm">{b.name}</p>
                          <p className="text-xs text-stone-500">{serviceLabel(b.service) || "—"}</p>
                        </div>
                        <div className="text-right text-sm">
                          <p className="font-medium text-stone-900">
                            {new Date(b.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                          </p>
                          <p className="text-xs text-stone-500">{formatTime(b.start_time)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ── APPOINTMENTS ── */}
        {activeTab === "appointments" && (
          <div className="space-y-6">
            {/* Add New */}
            <div className="bg-white border border-stone-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <SectionHeading>Add New Appointment</SectionHeading>
                <button
                  onClick={() => setShowNewAppointmentForm(!showNewAppointmentForm)}
                  className="text-sm text-rose-800 hover:text-rose-900 font-medium transition"
                >
                  {showNewAppointmentForm ? "Cancel" : "+ Add"}
                </button>
              </div>
              {showNewAppointmentForm && (
                <NewAppointmentForm onSuccess={() => { setShowNewAppointmentForm(false); fetchBookings(); }} />
              )}
            </div>

            {/* List */}
            <div className="bg-white border border-stone-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <SectionHeading>Upcoming Appointments</SectionHeading>
                <span className="text-xs font-semibold text-stone-500 bg-stone-100 px-3 py-1">{bookings.length} total</span>
              </div>

              {bookings.length === 0 ? (
                <p className="text-stone-500 text-sm text-center py-12">No upcoming appointments.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {bookings.map((booking) => renderBookingTile(booking))}
                </div>
              )}
            </div>

            {/* Past appointments, so the card she was working from doesn't
                disappear mid-appointment. */}
            <div className="bg-white border border-stone-200 p-6">
              <div className="flex items-center justify-between mb-1">
                <SectionHeading>Recent Appointments</SectionHeading>
                <span className="text-xs font-semibold text-stone-500 bg-stone-100 px-3 py-1">{recentBookings.length} total</span>
              </div>
              <p className="text-xs text-stone-500 -mt-4 mb-6">Last 2 weeks, newest first. Tap one to open it. Older visits are still under each client in the Clients tab.</p>

              {recentBookings.length === 0 ? (
                <p className="text-stone-500 text-sm text-center py-12">No appointments in the last 2 weeks.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {recentBookings.map((booking) => renderBookingTile(booking))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── CLIENTS ── */}
        {activeTab === "clients" && (() => {
          const clientMap = {};
          allBookings.forEach((b) => {
            // A booking with no real phone number is one of Mya's own
            // block-offs — "wax", holds, personal time. It isn't a client,
            // it can't be texted, and left in it dominates the list: one
            // block-off entry had 111 "visits" and sat above everyone.
            const key = normalizePhone(b.phone);
            if (!key) return;
            if (!clientMap[key]) {
              clientMap[key] = { name: b.name, phone: b.phone, email: b.email, instagram: b.instagram, hasCard: false, bookings: [], noShowsCharged: 0 };
            }
            const c = clientMap[key];
            c.bookings.push(b);
            if (b.stripe_payment_method_id) c.hasCard = true;
            if (b.no_show_charged) c.noShowsCharged++;
            if (!c.email && b.email) c.email = b.email;
            if (!c.instagram && b.instagram) c.instagram = b.instagram;
          });

          // Everything money-shaped comes from summarizeClient so the list,
          // the detail panel and the Appointments tab can't disagree.
          const allClients = Object.entries(clientMap)
            .map(([key, c]) => ({ key, ...c, summary: summarizeClient(c.bookings, today) }))
            // Anyone with something booked floats to the top — they're who
            // she's about to see. Then most recently seen.
            .sort((a, b) => {
              if (!!b.summary.nextAppointment - !!a.summary.nextAppointment) {
                return (b.summary.nextAppointment ? 1 : 0) - (a.summary.nextAppointment ? 1 : 0);
              }
              return String(b.summary.lastVisit || "").localeCompare(String(a.summary.lastVisit || ""));
            });

          // 90 rows is a scroll to nowhere. Search first, then a capped list
          // with an explicit "show more" — the people she wants are almost
          // always either the most frequent or someone she can name.
          const q = clientSearch.trim().toLowerCase();
          const matched = q
            ? allClients.filter((c) =>
                [c.name, c.phone, c.email, c.instagram]
                  .filter(Boolean)
                  .some((v) => String(v).toLowerCase().includes(q)))
            : allClients;
          const clientList = matched.slice(0, clientLimit);

          const LABELS = [
            { value: "",        display: "No Label", cls: "bg-stone-100 text-stone-600 border-stone-200" },
            { value: "regular", display: "Regular",  cls: "bg-green-50 text-green-800 border-green-200" },
            { value: "vip",     display: "VIP",      cls: "bg-purple-50 text-purple-800 border-purple-200" },
            { value: "flagged", display: "Flagged",  cls: "bg-red-50 text-red-800 border-red-200" },
          ];

          const selected = expandedClientKey ? clientList.find((c) => c.key === expandedClientKey) : null;

          // ── Client detail panel ──────────────────────────────
          const DetailPanel = ({ client }) => {
            const profile = clientProfiles[client.phone] || {};
            const currentLabel = profile.label || "";
            const labelMeta = LABELS.find((l) => l.value === currentLabel) || LABELS[0];
            const sorted = [...client.bookings].sort((a, b) => new Date(b.date) - new Date(a.date));
            const sum = client.summary;
            const next = sum.nextAppointment;
            const nextCharge = next ? bookingCharge(next) : null;

            return (
              <div className="bg-white border border-stone-200 flex flex-col h-full">
                {/* Header */}
                <div className="p-6 border-b border-stone-200">
                  <div className="flex items-start gap-4">
                    <div className="w-14 h-14 bg-stone-900 text-white flex items-center justify-center font-bold text-xl flex-shrink-0" style={{ fontFamily: "Georgia, serif" }}>
                      {(client.name || "?").charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="text-lg font-bold text-stone-900">{client.name}</h3>
                        {currentLabel && (
                          <span className={`text-xs font-semibold px-2 py-0.5 border ${labelMeta.cls}`}>{labelMeta.display}</span>
                        )}
                        {client.hasCard && (
                          <span className="text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200 px-2 py-0.5">Card on file</span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        {client.phone    && <p className="text-sm text-stone-600">{client.phone}</p>}
                        {client.email    && <p className="text-sm text-stone-500">{client.email}</p>}
                        {client.instagram && <p className="text-sm text-stone-500">@{client.instagram}</p>}
                      </div>
                    </div>
                  </div>

                  {/* The appointment she's about to do, and what to charge
                      for it. Top of the panel because it's the only thing
                      here that's time-sensitive. */}
                  {next && (
                    <div className="mt-5 border border-rose-300 bg-rose-50 p-3">
                      <p className="text-xs font-semibold text-rose-900 uppercase tracking-wider">Next appointment</p>
                      <p className="text-sm text-rose-900 mt-1">
                        <strong>
                          {new Date(next.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                          {next.start_time ? ` · ${formatTimeRange(next.start_time, next.end_time)}` : ""}
                        </strong>
                        {next.service && next.service !== "N/A" && (
                          <span className="text-rose-700"> · {serviceLabel(next.service)}</span>
                        )}
                      </p>
                      <p className="text-sm text-rose-900 mt-1">
                        {nextCharge.priced ? (
                          <>
                            <strong>Charge {formatPrice(nextCharge.dueCents)}</strong>
                            <span className="text-rose-700">
                              {" "}· est. {formatPrice(nextCharge.listCents)}
                              {nextCharge.depositPaid ? `, ${formatPrice(DEPOSIT_CENTS)} deposit paid` : nextCharge.depositWaived ? ", deposit not required" : ", no deposit paid"}
                              {nextCharge.creditUsed > 0 ? `, ${formatPrice(nextCharge.creditUsed)} credit` : ""}
                            </span>
                          </>
                        ) : (
                          <span className="text-rose-700">
                            No price on this booking
                            {nextCharge.depositPaid ? " · $20 deposit paid" : nextCharge.depositWaived ? " · deposit not required" : " · no deposit paid"}
                          </span>
                        )}
                      </p>
                    </div>
                  )}

                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-3 mt-5">
                    {[
                      { label: "Visits",    value: sum.visits },
                      { label: "Est. spent", value: sum.pricedVisits > 0 ? formatPrice(sum.lifetimeCents) : "—" },
                      sum.noShows > 0
                        ? { label: "No-Shows", value: sum.noShows, warn: true }
                        : { label: "Avg ticket", value: sum.pricedVisits > 0 ? formatPrice(sum.avgTicketCents) : "—" },
                    ].map(({ label, value, warn }) => (
                      <div key={label} className="bg-stone-50 border border-stone-200 p-3 text-center">
                        <p className={`text-xl font-bold ${warn ? "text-rose-800" : "text-stone-900"}`}>{value}</p>
                        <p className="text-xs text-stone-500 mt-0.5">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Label + Notes */}
                <div className="p-5 border-b border-stone-200 space-y-4">
                  <div>
                    <p className={labelCls}>Label</p>
                    <div className="flex flex-wrap gap-2">
                      {LABELS.map((l) => (
                        <button
                          key={l.value}
                          disabled={savingClientLabel.has(client.phone)}
                          onClick={() => saveClientLabel(client.phone, l.value, profile.notes)}
                          className={`text-xs font-semibold px-3 py-1.5 border transition ${
                            currentLabel === l.value
                              ? l.cls + " ring-2 ring-offset-1 ring-stone-400"
                              : "bg-white border-stone-300 text-stone-600 hover:border-stone-900"
                          }`}
                        >
                          {l.display}
                        </button>
                      ))}
                      {savingClientLabel.has(client.phone) && (
                        <span className="text-xs text-stone-400 self-center">Saving…</span>
                      )}
                    </div>
                  </div>
                  <ClientNotes
                    phone={client.phone}
                    initialNotes={profile.notes || ""}
                    currentLabel={currentLabel}
                    onSave={(notes) => saveClientLabel(client.phone, currentLabel, notes)}
                    saving={savingClientLabel.has(client.phone)}
                  />
                </div>

                {/* Booking history */}
                <div className="flex-1 overflow-y-auto p-5">
                  <p className={`${labelCls} mb-1`}>Booking History</p>
                  {/* Said out loud rather than silently understating her
                      totals: quoted_cents only exists on bookings made since
                      prices started being stored, so a long-standing client's
                      earlier visits genuinely have no figure. */}
                  {sum.unpricedCount > 0 && (
                    <p className="text-xs text-stone-400 mb-3">
                      {sum.unpricedCount} earlier visit{sum.unpricedCount === 1 ? "" : "s"} with no price recorded &mdash; not counted in the totals above.
                    </p>
                  )}
                  {sorted.length === 0 ? (
                    <p className="text-stone-400 text-sm">No bookings found.</p>
                  ) : (
                    <div className="space-y-3">
                      {sorted.map((b) => {
                        const details = [
                          b.service && b.service !== "N/A" && serviceLabel(b.service),
                          b.art_level,
                          b.length,
                          b.soakoff && b.soakoff !== "none" && b.soakoff,
                          b.pedicure === "yes" && (b.pedicure_type || "Pedicure"),
                          b.pedicure === "yes" && b.pedi_french === "yes" && "French tips (pedi)",
                          b.duration && `${b.duration}h`,
                        ].filter(Boolean);

                        return (
                          <div key={b.id} className="border border-stone-200 p-4 bg-stone-50">
                            {/* Date / time row */}
                            <div className="flex items-start justify-between gap-3 mb-3">
                              <div>
                                <p className="font-bold text-stone-900 text-sm">
                                  {new Date(b.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                                </p>
                                {b.start_time && (
                                  <p className="text-xs text-stone-500 mt-0.5">{formatTimeRange(b.start_time, b.end_time)}</p>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-1 flex-shrink-0">
                                <span className={`text-xs font-semibold px-2 py-0.5 border ${b.paid ? "bg-green-50 text-green-800 border-green-200" : b.deposit_waived ? "bg-sky-50 text-sky-800 border-sky-200" : "bg-stone-100 text-stone-500 border-stone-200"}`}>
                                  {b.paid ? "Deposit paid" : b.deposit_waived ? "Deposit not required" : "No deposit"}
                                </span>
                                {/* What this visit was worth. The history had
                                    no prices at all, which is the gap she
                                    asked about. */}
                                {(() => {
                                  const c = bookingCharge(b);
                                  if (!c.priced) return null;
                                  return (
                                    <span className="text-xs text-stone-500 whitespace-nowrap">
                                      est. {formatPrice(c.listCents)} · {formatPrice(c.dueCents)} due
                                    </span>
                                  );
                                })()}
                                {b.no_show_charged && (
                                  <span className="text-xs font-semibold px-2 py-0.5 border bg-rose-50 text-rose-800 border-rose-200">No-show {feeLabel(b.no_show_fee_amount ?? 2500)}</span>
                                )}
                              </div>
                            </div>

                            {/* Service details */}
                            {details.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mb-3">
                                {details.map((d, i) => (
                                  <span key={i} className="text-xs bg-white border border-stone-200 text-stone-700 px-2 py-0.5">{d}</span>
                                ))}
                              </div>
                            )}

                            {/* Notes */}
                            {b.notes && (
                              <p className="text-xs text-stone-500 italic mb-3">&ldquo;{b.notes}&rdquo;</p>
                            )}

                            {/* Smaller here — this is the "what did she have
                                last time" view, so it's a reminder, not the
                                working reference. */}
                            <InspoStrip paths={b.inspo_urls} size="sm" />

                            {/* Charge button */}
                            {b.stripe_payment_method_id && !b.no_show_charged && (
                              <button
                                onClick={() => handleChargeNoShow(b)}
                                disabled={chargingNoShow.has(b.id)}
                                className={`text-xs font-semibold uppercase tracking-wide transition border px-3 py-1.5 ${
                                  chargingNoShow.has(b.id)
                                    ? "border-amber-200 text-amber-400 cursor-wait"
                                    : "border-amber-300 text-amber-700 hover:bg-amber-50"
                                }`}
                              >
                                {chargingNoShow.has(b.id) ? "Charging…" : "Charge No-Show Fee"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          };

          return (
            <div>
              {/* Mobile: back button when a client is selected */}
              {selected && (
                <button
                  onClick={() => setExpandedClientKey(null)}
                  className="sm:hidden flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900 mb-4"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>
                  All Clients
                </button>
              )}

              <div className="grid sm:grid-cols-[280px,1fr] gap-4 items-start">
                {/* Client list — hidden on mobile when detail is open */}
                <div className={`bg-white border border-stone-200 ${selected ? "hidden sm:block" : ""}`}>
                  <div className="p-4 border-b border-stone-200 flex items-center justify-between">
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                      {q ? "Matching" : "All Clients"}
                    </p>
                    <span className="text-xs font-semibold text-stone-400">
                      {q ? `${matched.length} of ${allClients.length}` : allClients.length}
                    </span>
                  </div>

                  <div className="px-4 py-3 border-b border-stone-200">
                    <input
                      type="search"
                      value={clientSearch}
                      onChange={(e) => { setClientSearch(e.target.value); setClientLimit(25); }}
                      placeholder="Search name, number, or @handle"
                      aria-label="Search clients"
                      className="w-full px-3 py-2 border border-stone-300 focus:border-stone-900 focus:outline-none text-sm bg-white placeholder-stone-400"
                    />
                  </div>

                  {clientList.length === 0 ? (
                    <p className="text-stone-400 text-sm text-center py-10">
                      {q ? `Nobody matching "${clientSearch}".` : "No clients yet."}
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {clientList.map((client) => {
                        const profile = clientProfiles[client.phone] || {};
                        const currentLabel = profile.label || "";
                        const labelMeta = LABELS.find((l) => l.value === currentLabel) || LABELS[0];
                        const isSelected = expandedClientKey === client.key;
                        return (
                          <button
                            key={client.key}
                            onClick={() => setExpandedClientKey(client.key)}
                            className={`w-full text-left px-4 py-3.5 transition hover:bg-stone-50 ${isSelected ? "bg-stone-900 hover:bg-stone-900" : ""}`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 flex items-center justify-center font-bold text-xs flex-shrink-0 ${isSelected ? "bg-white text-stone-900" : "bg-stone-900 text-white"}`}>
                                {(client.name || "?").charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className={`text-sm font-semibold truncate ${isSelected ? "text-white" : "text-stone-900"}`}>{client.name}</p>
                                  {currentLabel && (
                                    <span className={`text-xs font-semibold px-1.5 py-0.5 border flex-shrink-0 ${isSelected ? "bg-white/20 text-white border-white/30" : labelMeta.cls}`}>
                                      {labelMeta.display}
                                    </span>
                                  )}
                                </div>
                                {/* Last seen beats the phone number here: the
                                    question she's asking of this list is "who
                                    is this and are they due?", and the number
                                    is one tap away in the detail panel. */}
                                <p className={`text-xs truncate mt-0.5 ${isSelected ? "text-stone-300" : "text-stone-500"}`}>
                                  {client.summary.visits > 0
                                    ? `${shortAgo(client.summary.daysSince)} · ${client.summary.visits} visit${client.summary.visits === 1 ? "" : "s"}`
                                    : "No visits yet"}
                                </p>
                              </div>
                              {client.summary.nextAppointment ? (
                                <span className={`text-xs font-semibold px-1.5 py-0.5 border flex-shrink-0 ${isSelected ? "bg-white/20 text-white border-white/30" : "bg-rose-50 text-rose-900 border-rose-200"}`}>
                                  Booked
                                </span>
                              ) : (
                                <p className={`text-xs font-semibold flex-shrink-0 ${isSelected ? "text-stone-300" : "text-stone-400"}`}>
                                  {client.bookings.length}×
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {matched.length > clientList.length && (
                    <button
                      onClick={() => setClientLimit(clientLimit + 25)}
                      className="w-full py-3 text-xs font-semibold text-rose-800 hover:bg-stone-50 border-t border-stone-200 uppercase tracking-wider transition"
                    >
                      Show {Math.min(25, matched.length - clientList.length)} more
                    </button>
                  )}
                </div>

                {/* Detail panel */}
                <div className={selected ? "" : "hidden sm:flex sm:items-center sm:justify-center sm:bg-white sm:border sm:border-stone-200 sm:min-h-[400px]"}>
                  {selected
                    ? <DetailPanel client={selected} />
                    : <p className="text-stone-400 text-sm">Select a client to view their profile.</p>
                  }
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── REACTIVATE ── */}
        {activeTab === "reactivate" && (() => {
          const recipients = reactivation?.recipients ?? [];
          const clients = reactivation?.clients ?? [];
          const stats = reactivation?.stats;
          const liveOffers = clients.filter((c) => c.offer && !c.offer.booked);
          const wonBack = clients.filter((c) => c.offer?.booked);
          const optedOut = clients.filter((c) => c.optedOut);
          const chosen = campaignPicks ?? recipients.map((r) => r.phone);

          const togglePick = (phone) => {
            const next = new Set(chosen);
            if (next.has(phone)) next.delete(phone); else next.add(phone);
            setCampaignPicks([...next]);
          };

          return (
            <div className="space-y-6">
              {campaignMsg && (
                <div className="bg-rose-50 border border-rose-200 text-stone-800 px-4 py-3 text-sm flex items-start justify-between gap-4">
                  <span>{campaignMsg}</span>
                  <button onClick={() => setCampaignMsg(null)} className="text-stone-400 hover:text-stone-900 flex-shrink-0">✕</button>
                </div>
              )}

              {loadingReactivation && !reactivation ? (
                <div className="bg-white border border-stone-200 p-10 text-center">
                  <div className="w-8 h-8 border-2 border-stone-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-stone-500 text-sm">Working out who&apos;s gone quiet...</p>
                </div>
              ) : !reactivation ? (
                <div className="bg-white border border-stone-200 p-10 text-center">
                  <p className="text-stone-500 text-sm mb-4">Couldn&apos;t load the campaign.</p>
                  <button onClick={fetchReactivation} className={btnSecondary}>Try again</button>
                </div>
              ) : (
                <>
                  {/* Scoreboard */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: "Due Now", value: recipients.length, accent: true },
                      { label: "Offers Live", value: stats?.live ?? 0 },
                      { label: "Came Back", value: stats?.booked ?? 0 },
                      { label: "Deposits", value: `$${stats?.deposits ?? 0}` },
                    ].map(({ label, value, accent }) => (
                      <div key={label} className="bg-white border border-stone-200 p-5 stat-card">
                        <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2">{label}</p>
                        <p className={`text-4xl font-bold ${accent ? "text-rose-800" : "text-stone-900"}`}>{value}</p>
                      </div>
                    ))}
                  </div>

                  {/* The campaign */}
                  <div className="bg-white border border-stone-200 p-6">
                    <SectionHeading>Win Them Back</SectionHeading>

                    {recipients.length === 0 ? (
                      <p className="text-stone-500 text-sm leading-relaxed">
                        {liveOffers.length > 0
                          ? `Nobody new is due. ${liveOffers.length} ${liveOffers.length === 1 ? "offer is" : "offers are"} still live — give them time to book.`
                          : `Nobody's due. Clients show up here ${reactivation.dormantAfterDays} days after their last set with nothing on the books.`}
                      </p>
                    ) : (
                      <div className="space-y-5">
                        <p className="text-sm text-stone-700 leading-relaxed">
                          <strong className="text-stone-900">{recipients.length} {recipients.length === 1 ? "client hasn't" : "clients haven't"} been in for a while.</strong>{" "}
                          Each one gets a single text offering {reactivation.percentOff}% off, good for {reactivation.windowDays} days.
                          There&rsquo;s no code — if they book, they&rsquo;ll show up flagged and you take it off at the chair.
                          Change the offer under Settings.
                        </p>

                        <div>
                          <button
                            onClick={() => setShowSampleText((v) => !v)}
                            className="text-xs font-semibold text-rose-800 hover:text-rose-900 uppercase tracking-wider"
                          >
                            {showSampleText ? "Hide the text" : "See the text they get"}
                          </button>
                          {showSampleText && reactivation.sample && (
                            <pre className="mt-3 bg-stone-50 border border-stone-200 p-4 text-xs text-stone-700 whitespace-pre-wrap font-sans leading-relaxed">
                              {reactivation.sample}
                            </pre>
                          )}
                        </div>

                        {/* Who's getting it — every row is unticked-able, so a
                            client Mya knows has moved away isn't texted. */}
                        <div className="border border-stone-200">
                          <div className="flex items-center justify-between px-4 py-2.5 bg-stone-50 border-b border-stone-200">
                            <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                              Sending to {chosen.length} of {recipients.length}
                            </p>
                            <button
                              onClick={() => setCampaignPicks(chosen.length === recipients.length ? [] : null)}
                              className="text-xs font-semibold text-rose-800 hover:text-rose-900"
                            >
                              {chosen.length === recipients.length ? "Clear all" : "Select all"}
                            </button>
                          </div>
                          <div className="divide-y divide-stone-100 max-h-80 overflow-y-auto">
                            {recipients.map((r) => (
                              <label key={r.phone} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-stone-50 transition">
                                <input
                                  type="checkbox"
                                  checked={chosen.includes(r.phone)}
                                  onChange={() => togglePick(r.phone)}
                                  className="w-4 h-4 accent-rose-800 flex-shrink-0"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-stone-900 truncate">{r.name || r.phone}</p>
                                  <p className="text-xs text-stone-500">
                                    {r.daysSinceVisit} days since her last set · {r.visits} {r.visits === 1 ? "visit" : "visits"}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => { e.preventDefault(); setOptOut(r.phone, true); }}
                                  className="text-xs text-stone-400 hover:text-red-700 transition flex-shrink-0"
                                  title="Never send her promotional texts"
                                >
                                  Don&apos;t text
                                </button>
                              </label>
                            ))}
                          </div>
                        </div>

                        <button
                          onClick={sendCampaign}
                          disabled={sendingCampaign || chosen.length === 0}
                          className={btnPrimary}
                        >
                          {sendingCampaign ? (
                            <span className="flex items-center gap-2">
                              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                              Sending...
                            </span>
                          ) : `SEND TO ${chosen.length}`}
                        </button>
                      </div>
                    )}

                    <details className="mt-6 text-xs text-stone-500">
                      <summary className="cursor-pointer text-rose-800 font-semibold uppercase tracking-wider">How this works</summary>
                      <p className="mt-3 leading-relaxed">
                        Anyone who books from a texted number within {reactivation.windowDays} days is credited automatically —
                        they don&apos;t have to mention the code. Their booking gets stamped with the discount and you get a
                        text the moment it happens, so you know to honor it when they sit down. If someone replies STOP they
                        stop getting offers straight away, but their appointment confirmations and reminders keep coming.
                      </p>
                    </details>
                  </div>

                  {/* Live offers */}
                  {liveOffers.length > 0 && (
                    <div className="bg-white border border-stone-200 p-6">
                      <SectionHeading>Offers Out There</SectionHeading>
                      <div className="divide-y divide-stone-100">
                        {liveOffers.map((c) => (
                          <div key={c.phone} className="py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-stone-900 truncate">{c.name || c.phone}</p>
                              <p className="text-xs text-stone-500">
                                {c.offer.percentOff}% off · expires {new Date(c.offer.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                              </p>
                            </div>
                            <span className="text-xs font-semibold bg-rose-50 text-rose-900 border border-rose-200 px-2 py-0.5 flex-shrink-0">Waiting</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Won back */}
                  {wonBack.length > 0 && (
                    <div className="bg-white border border-stone-200 p-6">
                      <SectionHeading>Came Back</SectionHeading>
                      <div className="divide-y divide-stone-100">
                        {wonBack.map((c) => (
                          <div key={c.phone} className="py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-stone-900 truncate">{c.name || c.phone}</p>
                              <p className="text-xs text-stone-500">Take {c.offer.percentOff}% off at the chair</p>
                            </div>
                            <span className="text-xs font-semibold bg-green-50 text-green-800 border border-green-200 px-2 py-0.5 flex-shrink-0">Booked</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Opted out */}
                  {optedOut.length > 0 && (
                    <div className="bg-white border border-stone-200 p-6">
                      <SectionHeading>Not Receiving Offers</SectionHeading>
                      <p className="text-xs text-stone-500 mb-4 leading-relaxed">
                        These numbers asked out of promotional texts. They still get confirmations and reminders for
                        appointments they book.
                      </p>
                      <div className="divide-y divide-stone-100">
                        {optedOut.map((c) => (
                          <div key={c.phone} className="py-3 flex items-center justify-between gap-4">
                            <p className="text-sm text-stone-700 truncate">{c.name || c.phone}</p>
                            <button
                              onClick={() => setOptOut(c.phone, false)}
                              className="text-xs text-stone-400 hover:text-stone-900 transition flex-shrink-0"
                            >
                              Let back in
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}

        {/* ── GALLERY ── */}
        {activeTab === "money" && <MoneyTab bookings={allBookings} />}

        {activeTab === "numbers" && (tracking
          ? <NumbersTab
              loadError={tracking.error}
              numbers={buildNumbers({ ...tracking, bookings: allBookings, schedule: scheduleSettings, availability, today })}
            />
          : <p className="text-sm text-stone-500">Loading…</p>)}

        {activeTab === "gallery" && (
          <div className="space-y-6">
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Upload New Set</SectionHeading>
              <div className="space-y-5">
                <div>
                  <label className={labelCls}>Choose Photo</label>
                  <label className="cursor-pointer block">
                    <div className="border-2 border-dashed border-stone-300 p-8 text-center hover:border-rose-800 hover:bg-stone-50 transition-colors">
                      {preview ? (
                        <img src={preview} alt="Preview" className="max-h-64 object-cover mx-auto" />
                      ) : (
                        <div>
                          <p className="text-sm font-medium text-stone-700">Click to upload photo</p>
                          <p className="text-xs text-stone-400 mt-1">PNG, JPG up to 10MB</p>
                        </div>
                      )}
                    </div>
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                </div>
                <div>
                  <label className={labelCls}>Describe this set</label>
                  <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)}
                    placeholder="e.g. Chrome french tips on medium almond gel-x" className={inputCls} />
                  {/* This text is the image's alt attribute on the website —
                      it's what Google reads to know what the photo shows, and
                      what's read aloud to anyone using a screen reader. "Set
                      12" tells both of them nothing. */}
                  <p className="text-xs text-stone-400 mt-1.5">
                    Shown under the photo on your website, and it&apos;s how Google finds your work — describe the shape, colour and style.
                  </p>
                </div>
                <div>
                  <label className={labelCls} htmlFor="new-set-level">Level</label>
                  <select id="new-set-level" value={level} onChange={(e) => setLevel(e.target.value)} className={inputCls}>
                    <option value="">No tag</option>
                    {GALLERY_LEVELS.map((l) => <option key={l}>{l}</option>)}
                  </select>
                </div>
                <button onClick={handleUpload} disabled={!preview || !caption} className={`w-full ${btnPrimary}`}>
                  UPLOAD SET
                </button>
              </div>
            </div>

            <div className="bg-white border border-stone-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <SectionHeading>Gallery</SectionHeading>
                <span className="text-xs font-semibold text-stone-500 bg-stone-100 px-3 py-1">{gallery.length} sets</span>
              </div>
              {gallery.length === 0 ? (
                <p className="text-stone-500 text-sm text-center py-12">No gallery items yet. Upload your first set!</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {gallery.map((item) => (
                    <div key={item.id} className="group relative overflow-hidden bg-stone-100 gallery-item">
                      <img
                        src={galleryUrl(item.image_url)}
                        alt={item.caption}
                        className="w-full aspect-square object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-stone-900/0 group-hover:bg-stone-900/50 transition-colors duration-300 flex items-center justify-center">
                        <button
                          onClick={() => handleDeleteImage(item)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity bg-white text-red-700 text-xs font-semibold px-4 py-2 hover:bg-red-600 hover:text-white transition-colors"
                        >
                          DELETE
                        </button>
                      </div>
                      <div className="p-3 border-t border-stone-200">
                        <p className="text-xs font-medium text-stone-900 truncate">{item.caption}</p>
                        <p className="text-xs text-stone-400 mt-0.5">{new Date(item.created_at).toLocaleDateString()}</p>
                        <select aria-label={`Level for ${item.caption}`} value={item.level || ""}
                          onChange={(e) => handleLevelChange(item, e.target.value)} className={`${inputCls} mt-2`}>
                          <option value="">No tag</option>
                          {GALLERY_LEVELS.map((l) => <option key={l}>{l}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── AVAILABILITY ── */}
        {activeTab === "availability" && (
          <div className="space-y-6">
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Generate Monthly Availability</SectionHeading>
              <div className="flex flex-wrap gap-4 items-end mb-4">
                <div>
                  <label className={labelCls}>Month</label>
                  <select value={selectedMonth} onChange={(e) => setSelectedMonth(parseInt(e.target.value))} className={`${selectCls} w-auto`}>
                    {["January","February","March","April","May","June","July","August","September","October","November","December"].map((m, i) => (
                      <option key={i} value={i}>{m}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Year</label>
                  <select value={selectedYear} onChange={(e) => setSelectedYear(parseInt(e.target.value))} className={`${selectCls} w-auto`}>
                    {Array.from({ length: 3 }, (_, i) => new Date().getFullYear() + i).map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <button onClick={generateMonthAvailability} className={btnPrimary}>GENERATE AVAILABILITY</button>
              </div>
              <div className="bg-stone-50 border border-stone-200 p-4 text-sm text-stone-700">
                <strong>Tip:</strong> Your weekly schedule is configured in the <strong>Schedule</strong> tab. Click Generate to apply it to the selected month.
              </div>
            </div>

            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Availability Calendar</SectionHeading>
              <div className="calendar-container mb-6">
                <Calendar
                  value={selectedDate ? new Date(selectedDate + "T00:00:00") : null}
                  onChange={(date) => setSelectedDate(date.toISOString().split("T")[0])}
                  tileClassName={({ date }) => {
                    const iso = date.toISOString().split("T")[0];
                    return availability.some((a) => a.date === iso) ? "available-date" : "";
                  }}
                  calendarType="US"
                  className="w-full border-none"
                />
              </div>

              {selectedDate && (
                <>
                  <div className="border-t border-stone-200 pt-6 mb-6">
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-4">
                      Add Slot — {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                    </p>
                    <form onSubmit={handleAddSlot} className="flex flex-wrap gap-4 items-end">
                      <div>
                        <label className={labelCls}>Start Time</label>
                        <input type="time" required className={`${inputCls} w-auto`} value={newSlot.start}
                          onChange={(e) => setNewSlot((p) => ({ ...p, start: e.target.value }))} />
                      </div>
                      <div>
                        <label className={labelCls}>End Time</label>
                        <input type="time" required className={`${inputCls} w-auto`} value={newSlot.end}
                          onChange={(e) => setNewSlot((p) => ({ ...p, end: e.target.value }))} />
                      </div>
                      <button type="submit" className={btnPrimary}>ADD SLOT</button>
                    </form>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">Available Times</p>
                    <div className="space-y-2">
                      {availability.filter((s) => s.date === selectedDate).map((slot) => (
                        <div key={slot.id} className="flex items-center justify-between border border-stone-200 px-4 py-3 hover:border-stone-400 transition-colors">
                          <div className="flex items-center gap-3">
                            <input type="checkbox" checked={selectedIds.includes(slot.id)} onChange={() => toggleSelected(slot.id)}
                              className="w-4 h-4 accent-rose-800" />
                            <span className="font-medium text-stone-900 text-sm">{formatTime(slot.start_time)} → {formatTime(slot.end_time)}</span>
                          </div>
                          <button
                            onClick={async () => {
                              if (!confirm("Delete this slot?")) return;
                              const { error } = await supabase.from("availability").delete().eq("id", slot.id);
                              if (!error) fetchAvailability();
                            }}
                            className="text-xs font-semibold text-red-600 hover:text-red-800 transition uppercase tracking-wide"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                      {availability.filter((s) => s.date === selectedDate).length === 0 && (
                        <p className="text-stone-500 text-sm text-center py-4">No slots for this date.</p>
                      )}
                    </div>
                    {selectedIds.length > 0 && (
                      <button onClick={handleDeleteSelected} className="mt-4 bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 text-sm font-medium transition">
                        DELETE SELECTED ({selectedIds.length})
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ── SCHEDULE ── */}
        {activeTab === "schedule" && (
          <div className="bg-white border border-stone-200 p-6">
            <SectionHeading>Weekly Schedule</SectionHeading>
            <p className="text-sm text-stone-600 mb-4">Set default working hours per day. Used when generating availability slots.</p>
            <div className="bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800 mb-6">
              <strong>Note:</strong> Changes only affect future availability generation. Existing slots are not modified.
            </div>

            <div className="space-y-3">
              {scheduleSettings.length === 0 ? (
                <p className="text-stone-500 text-sm">Loading schedule...</p>
              ) : (
                scheduleSettings.map((day, index) => {
                  const dayName = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day.day_of_week];
                  return (
                    <div key={day.day_of_week} className={`border p-4 transition-colors ${day.is_open ? "border-stone-300 bg-white" : "border-stone-200 bg-stone-50"}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                        <div className="w-28 flex-shrink-0">
                          <span className={`text-sm font-bold ${day.is_open ? "text-stone-900" : "text-stone-400"}`}>{dayName}</span>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={day.is_open}
                            onChange={(e) => { const u = [...scheduleSettings]; u[index].is_open = e.target.checked; setScheduleSettings(u); }}
                            className="w-4 h-4 accent-rose-800" />
                          <span className="text-sm text-stone-700">{day.is_open ? "Open" : "Closed"}</span>
                        </label>
                        {day.is_open && (
                          <div className="flex items-center gap-4">
                            <div>
                              <label className="text-xs text-stone-500 mr-2">From</label>
                              <input type="time" value={day.start_time}
                                onChange={(e) => { const u = [...scheduleSettings]; u[index].start_time = e.target.value; setScheduleSettings(u); }}
                                className="border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none" />
                            </div>
                            <div>
                              <label className="text-xs text-stone-500 mr-2">To</label>
                              <input type="time" value={day.end_time}
                                onChange={(e) => { const u = [...scheduleSettings]; u[index].end_time = e.target.value; setScheduleSettings(u); }}
                                className="border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none" />
                            </div>
                            <span className="text-xs text-stone-400 hidden sm:block">({formatTime(day.start_time)} – {formatTime(day.end_time)})</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-6 flex items-center justify-between">
              <button onClick={() => fetchScheduleSettings()} className={btnSecondary}>Reset Changes</button>
              <button onClick={saveScheduleSettings} disabled={savingSchedule} className={btnPrimary}>
                {savingSchedule ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Saving...
                  </span>
                ) : "SAVE SCHEDULE"}
              </button>
            </div>

            <div className="mt-6 bg-stone-50 border border-stone-200 p-5">
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-3">How It Works</p>
              <ol className="text-sm text-stone-700 space-y-1 list-decimal list-inside">
                <li>Set your hours for each day above</li>
                <li>Click Save Schedule to store changes</li>
                <li>Go to Availability tab and click Generate Availability</li>
                <li>New slots will use your updated schedule</li>
              </ol>
            </div>
          </div>
        )}

        {/* ── SETTINGS ── */}
        {activeTab === "settings" && (
          <div className="space-y-6">
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Giveaway Codes</SectionHeading>
              <DepositCodes inputCls={inputCls} labelCls={labelCls} />
            </div>

            {/* Profile Picture */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Profile Picture</SectionHeading>
              <div className="flex items-start gap-6">
                <div className="w-20 h-20 bg-stone-200 flex-shrink-0 overflow-hidden">
                  {profilePicPreview ? (
                    <img
                      src={profilePicPreview.startsWith("http") ? profilePicPreview : `https://ywpyfrothdaademzkpnl.supabase.co/storage/v1/object/public/gallery/${profilePicPreview}`}
                      alt="Profile" className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-stone-900 flex items-center justify-center">
                      <span className="text-white text-2xl font-bold" style={{ fontFamily: "Georgia, serif" }}>M</span>
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <label className="cursor-pointer block">
                    <div className="border-2 border-dashed border-stone-300 p-4 text-center hover:border-rose-800 hover:bg-stone-50 transition-colors">
                      <p className="text-sm font-medium text-stone-700">Click to upload new photo</p>
                      <p className="text-xs text-stone-400 mt-1">PNG, JPG up to 5MB</p>
                    </div>
                    <input type="file" accept="image/*" onChange={handleProfilePicChange} className="hidden" />
                  </label>
                  {profilePic && (
                    <button onClick={uploadProfilePicture} disabled={uploadingProfilePic} className={`mt-3 w-full ${btnPrimary}`}>
                      {uploadingProfilePic ? "Uploading..." : "SAVE PROFILE PICTURE"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Bio */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Bio</SectionHeading>
              <div className="space-y-4">
                <div>
                  <label className={labelCls}>Homepage Bio</label>
                  <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={5}
                    placeholder="Enter the bio that appears on your homepage..."
                    className={`${inputCls} resize-none`} />
                </div>
                <button onClick={saveBio} disabled={saving} className={btnPrimary}>
                  {saving ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Saving...
                    </span>
                  ) : "SAVE BIO"}
                </button>
              </div>
            </div>

            {/* Automatic Texts */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Automatic Texts</SectionHeading>
              <p className="text-xs text-stone-500 mb-5 leading-relaxed">
                These go out on their own, without you touching anything. Clients get the booking
                confirmation and a reminder the day before — those always send.
              </p>
              <div className="space-y-4">
                {/* Review ask: hidden while its switch is off, same as the
                    rebooking nudge below. */}
                {REVIEW_ASK_ENABLED && (
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" checked={automations.reviews_enabled}
                    onChange={(e) => setAutomations({ ...automations, reviews_enabled: e.target.checked })}
                    className="w-4 h-4 accent-rose-800 mt-0.5" />
                  <span className="text-sm text-stone-700 leading-relaxed">
                    <strong className="text-stone-900">Ask for a Google review</strong> a couple of hours after
                    their first visit. The text links straight to your review page.
                    {autoStatus?.ok && !autoStatus.stopReady && (
                      <span className="block mt-1 text-red-700">Paused: STOP replies aren&rsquo;t set up yet. Let Nick know.</span>
                    )}
                  </span>
                </label>
                )}
                {/* Rebooking nudge: hidden while the growth switch is off,
                    so the control doesn't sit there implying it does
                    something. The setting itself is untouched underneath. */}
                {REBOOK_NUDGE_ENABLED && (
                  <>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input type="checkbox" checked={automations.rebook_enabled}
                        onChange={(e) => setAutomations({ ...automations, rebook_enabled: e.target.checked })}
                        className="w-4 h-4 accent-rose-800 mt-0.5" />
                      <span className="text-sm text-stone-700 leading-relaxed">
                        <strong className="text-stone-900">Nudge them for a fill</strong> when their set is due.
                        Goes to everyone who books online from now on. Earlier clients are in your
                        &ldquo;due for a fill&rdquo; list on Overview.
                        {autoStatus?.ok && !autoStatus.stopReady && (
                          <span className="block mt-1 text-red-700">Paused: STOP replies aren&rsquo;t set up yet. Let Nick know.</span>
                        )}
                      </span>
                    </label>
                    <div className="pt-1">
                      <label className={labelCls}>Nudge After</label>
                      <div className="flex items-center gap-3">
                        <input type="number" min={1} max={12}
                          value={automations.rebook_after_weeks}
                          onChange={(e) => setAutomations({ ...automations, rebook_after_weeks: e.target.value })}
                          className={`${inputCls} max-w-32`} />
                        <span className="text-sm text-stone-500">weeks after their last set</span>
                      </div>
                    </div>
                  </>
                )}
                <button onClick={saveAutomations} disabled={savingAutomations} className={btnPrimary}>
                  {savingAutomations ? "Saving..." : "SAVE"}
                </button>
              </div>
              <LinkTest inputCls={inputCls} labelCls={labelCls} />
            </div>

            {/* Reactivation Offer — hidden with the growth switch. */}
            {GROWTH_ENABLED && (
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Reactivation Offer</SectionHeading>
              <div className="space-y-4">
                <div>
                  <label className={labelCls}>Percent Off</label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={MIN_PERCENT}
                      max={MAX_PERCENT}
                      value={reactivationPercent}
                      onChange={(e) => setReactivationPercent(e.target.value)}
                      className={`${inputCls} max-w-32`}
                    />
                    <span className="text-sm text-stone-500">% off their next set</span>
                  </div>
                  <p className="text-xs text-stone-400 mt-2 leading-relaxed">
                    The discount in every reactivation text. Anything between {MIN_PERCENT}% and {MAX_PERCENT}%.
                    Codes already sent keep the percentage they were sent with.
                  </p>
                </div>
                <button onClick={saveReactivationPercent} disabled={savingPercent} className={btnPrimary}>
                  {savingPercent ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Saving...
                    </span>
                  ) : "SAVE OFFER"}
                </button>
              </div>
            </div>
            )}

            {/* Promo Banner */}
            <div className="bg-white border border-stone-200 p-6">
              <SectionHeading>Promo Banner</SectionHeading>
              <div className="space-y-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={promoEnabled} onChange={(e) => setPromoEnabled(e.target.checked)}
                    className="w-4 h-4 accent-rose-800" />
                  <span className="text-sm text-stone-700">Show promo banner on homepage</span>
                </label>
                <div>
                  <label className={labelCls}>Promo Message</label>
                  <input type="text" value={promoText} onChange={(e) => setPromoText(e.target.value)}
                    placeholder="e.g. 20% OFF all services this week!" className={inputCls} />
                  <p className="text-xs text-stone-400 mt-1">Appears at the bottom of your homepage when enabled.</p>
                </div>
                {promoEnabled && promoText && (
                  <div className="bg-rose-800 text-white p-3 text-center text-sm font-medium">
                    {promoText}
                  </div>
                )}
                <button onClick={savePromoSettings} disabled={savingPromo} className={btnPrimary}>
                  {savingPromo ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Saving...
                    </span>
                  ) : "SAVE PROMO SETTINGS"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <style jsx global>{`
        .stat-card {
          transition: box-shadow 0.2s ease, transform 0.2s ease;
        }
        .stat-card:hover {
          box-shadow: 0 4px 16px rgba(0,0,0,0.08);
          transform: translateY(-2px);
        }
        .booking-card {
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }
        .booking-card:hover {
          box-shadow: 0 4px 16px rgba(0,0,0,0.06);
        }
        .gallery-item {
          transition: box-shadow 0.2s ease;
        }
        .gallery-item:hover {
          box-shadow: 0 8px 24px rgba(0,0,0,0.12);
        }

        .calendar-container .react-calendar {
          border: none !important;
          font-family: inherit;
          width: 100%;
        }
        .calendar-container .react-calendar__tile {
          border: 1px solid #e7e5e4 !important;
          background: white !important;
          padding: 10px !important;
          transition: all 0.15s !important;
          font-size: 13px;
          color: #57534e;
        }
        .calendar-container .react-calendar__tile:hover:enabled {
          background: #fafaf9 !important;
          border-color: #78716c !important;
        }
        .calendar-container .react-calendar__tile--now {
          background: #fafaf9 !important;
          font-weight: 600 !important;
        }
        .calendar-container .available-date {
          background: white !important;
          color: #1c1917 !important;
          font-weight: 700 !important;
          border-color: #9f1239 !important;
          border-width: 2px !important;
        }
        .calendar-container .react-calendar__tile:disabled {
          background: #fafaf9 !important;
          color: #d6d3d1 !important;
          border-color: #f5f5f4 !important;
          cursor: default !important;
        }
        .calendar-container .react-calendar__navigation {
          background: transparent !important;
          margin-bottom: 10px !important;
        }
        .calendar-container .react-calendar__navigation button {
          color: #1c1917 !important;
          font-weight: 600 !important;
          font-size: 14px;
        }
        .calendar-container .react-calendar__navigation button:hover {
          background: #fafaf9 !important;
        }
        .calendar-container .react-calendar__month-view__weekdays {
          font-weight: 600 !important;
          color: #78716c !important;
          font-size: 11px;
          text-transform: uppercase;
        }
        .calendar-container .react-calendar__month-view__weekdays__weekday abbr {
          text-decoration: none !important;
        }
      `}</style>
    </main>
  );
}
