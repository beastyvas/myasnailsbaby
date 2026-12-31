/** The rebooking nudge, through the real /api/cron/engine handler. With no
 *  Textbelt key, sendSms prints instead of sending. */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

process.env.CRON_SECRET = "test";
delete process.env.TEXTBELT_KEY;
delete process.env.TEXTBELT_API_KEY;

const stub = await import("./helpers/supabaseStub.mjs");
const { default: handler } = await import("../pages/api/cron/engine.js");
const { clientsDue, instagramHandle, textFromMya } = await import("../utils/rebook.js");
import { suite } from "./helpers/harness.mjs";
import { read } from "./helpers/repo.mjs";

const { ok, eq, done } = suite("rebook");

const RealDate = Date;
const NOW = RealDate.parse("2027-02-10T20:00:00Z"); // noon in Vegas
const day = (n) => new RealDate(NOW + n * 86_400_000).toISOString().slice(0, 10);
const visit = (o = {}) => ({
  id: "v1", name: "Ana Lopez", phone: "7025550134", service: "Gel-X", date: day(-28), start_time: "10:00", end_time: "12:00",
  paid: true, confirmed: true, refunded: false, no_show: false, session_id: "cs_1", marketing_ok: true,
  created_at: "2027-01-01T00:00:00Z", ...o,
});
const byHand = (o) => visit({ id: "h1", confirmed: false, paid: false, session_id: null, marketing_ok: null, ...o });

async function run(bookings, { settings = {}, optouts = [], stopReady = true } = {}) {
  stub.reset();
  Object.assign(stub.tables, {
    bookings,
    settings: { reviews_enabled: true, rebook_enabled: true, rebook_after_weeks: 4, ...settings },
    marketing_optouts: optouts.map((phone) => ({ phone })),
  });
  if (stopReady) {
    process.env.TEXTBELT_WEBHOOK_SECRET = "s";
    process.env.NEXT_PUBLIC_SITE_URL = "https://www.myasnailsbaby.com";
  } else delete process.env.TEXTBELT_WEBHOOK_SECRET;
  globalThis.Date = class extends RealDate {
    constructor(...a) { super(...(a.length ? a : [NOW])); }
    static now() { return NOW; }
  };
  const log = console.log, err = console.error, texts = [];
  console.log = (...a) => String(a[0]).startsWith("[sms demo]") && texts.push(a[0]);
  console.error = () => {};
  try {
    await handler({ method: "GET", headers: { authorization: "Bearer test" } }, { status() { return this; }, json() { return this; } });
  } finally { console.log = log; console.error = err; globalThis.Date = RealDate; }
  return texts;
}
const none = async (what, ...a) => eq(what, (await run(...a)).length, 0);

const [text, ...more] = await run([visit()]);
ok("opted in and 4 weeks out: nudged once", !!text && !more.length);
ok("with a link and a way out", /https:\/\/www\.myasnailsbaby\.com/.test(text) && /STOP/.test(text));

await none("never asked: not nudged", [visit({ marketing_ok: null })]);
await none("box left unticked: not nudged", [visit({ marketing_ok: false })]);
await none("took it back on a later booking", [visit({ id: "v0", date: day(-60), created_at: "2026-12-01T00:00:00Z" }), visit({ marketing_ok: false })]);
await none("replied STOP", [visit()], { optouts: ["+17025550134"] });
await none("STOP can't be honored", [visit()], { stopReady: false });
await none("Mya turned it off", [visit()], { settings: { rebook_enabled: false } });
await none("too soon", [visit({ date: day(-27) })]);
await none("long gone", [visit({ date: day(-45) })]);
await none("already booked online", [visit(), visit({ id: "v2", date: day(5) })]);
await none("already booked by hand, same number", [visit(), byHand({ date: day(5) })]);
await none("already booked by hand, no number", [visit(), byHand({ date: day(5), phone: "0" })]);
await none("already booked under a first name", [visit(), byHand({ date: day(5), phone: "0", name: "Ana" })]);
await none("no-show", [visit({ no_show: true })]);
await none("refunded", [visit({ refunded: true })]);

// The list Mya texts from herself has everyone due, opted in or not.
const due = (b, optedOut) => clientsDue({ bookings: b, optedOut, dueDays: 28, today: day(0) });
eq("hand-added regulars are on her list", due([byHand({ date: day(-40) })]).length, 1);
eq("but not marked as agreeing to automatic texts", due([byHand({ date: day(-40) })])[0].consented, false);
eq("nobody who said STOP", due([visit()], new Set(["+17025550134"])).length, 0);
const href = textFromMya({ name: "Ana Lopez", phone: "+17025550134" });
ok("opens a text to them", href.startsWith("sms:+17025550134?&body=Hey%20Ana"));

const form = read("pages/book.js");
ok("marketing texts have their own box, and it says it's optional", /name="marketing"[^>]*\/>\s*<span>Optional: [^<]*automated marketing texts/.test(form));
ok("nobody has to tick it to book", !/name="marketing"[^>]*required/.test(form));
ok("only ticking it counts as a yes", form.includes('marketing_ok: form.get("marketing") ? "yes" : "no"'));

// ── "Text all": who the site may text for her ──
const bulk = (o) => due([visit({ marketing_ok: null, ...o })])[0].canBulk;
ok("booked since the policy named these texts", bulk({ created_at: "2026-08-05T10:00:00Z" }));
ok("booked before it: hers to text", !bulk({ created_at: "2026-08-04T23:00:00Z" }));
ok("added by hand: hers to text", !due([byHand({ date: day(-40) })])[0].canBulk);

// ── the rest get a DM ──
for (const [raw, want] of [["@ana.lopez", "ana.lopez"], [" ana_l ", "ana_l"], ["https://www.instagram.com/ana_l/?hl=en", "ana_l"], ["N/A", null], ["none", null], ["", null], [null, null], ["ana lopez", null], ["javascript:alert(1)", null]]) {
  eq(`handle from ${JSON.stringify(raw)}`, instagramHandle(raw), want);
}
eq("newest usable handle wins", due([visit({ id: "v0", date: day(-60), created_at: "2026-12-01T00:00:00Z", instagram: "@old" }), visit({ instagram: "@new" })])[0].instagram, "new");
eq("a blank one doesn't hide an older one", due([visit({ id: "v0", date: day(-60), created_at: "2026-12-01T00:00:00Z", instagram: "@old" }), visit({ instagram: "N/A" })])[0].instagram, "old");

const { default: dueApi } = await import("../pages/api/due-clients.js");
const src = read("pages/api/due-clients.js");
ok("the route checks the login before anything else", src.indexOf("isAdmin(req, res)") < src.indexOf("sendBatch(req.body"));
let code;
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:1";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "x";
stub.reset();
await dueApi({ method: "POST", cookies: {}, body: { sendTo: ["v1"] } }, { status(c) { code = c; return this; }, json() { return this; }, getHeader() {}, setHeader() {} });
ok("logged out: refused, nothing read or sent", code === 401 && stub.calls.length === 0);

done();
