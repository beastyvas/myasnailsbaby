/** Giveaway codes, through the real /api/redeem-code handler. */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);
delete process.env.TEXTBELT_KEY;
delete process.env.TEXTBELT_API_KEY;
delete process.env.RESEND_API_KEY;
process.env.MYA_PHONE_NUMBER = "7025550199";

const stub = await import("./helpers/supabaseStub.mjs");
const { default: handler } = await import("../pages/api/redeem-code.js");
const { cleanCode, newCode } = await import("../utils/depositCodes.js");
import { suite } from "./helpers/harness.mjs";
const { ok, eq, done } = suite("depositCodes");

const ID = "11111111-2222-4333-8444-555555555555";
const CODE = "MYA-ABC234";
const md = (o = {}) => ({
  booking_id: ID, name: "Ana Lopez", phone: "7025550134", email: "a@example.com", instagram: "ana",
  service: "Gel-X", artLevel: "Level 1", length: "Medium", soakoff: "none", booking_nails: "yes", pedicure: "no",
  date: "2099-01-05", start_time: "14:00", duration: 2, notes: "pink", returning: "no", marketing_ok: "yes", ...o,
});

let code, bookings, texts, insertError;
function setup(o = {}) {
  stub.reset();
  code = { code: CODE, note: "Ana", used_at: null, booking_id: null, ...o };
  bookings = [];
  insertError = null;
  stub.tables.bookings_conflict = [];
  stub.tables.bookings = (steps) => {
    const ins = steps.find(([s]) => s === "insert");
    if (ins && !insertError) bookings.push(...ins[1]);
    return { data: null, error: insertError };
  };
  stub.tables.deposit_codes = (steps) => {
    const has = (s, ...a) => steps.some(([n, ...rest]) => n === s && a.every((v, i) => rest[i] === v));
    if (!code || !has("eq", "code", code.code)) return { data: null, error: null };
    const up = steps.find(([s]) => s === "update");
    if (!up) return { data: { ...code }, error: null };
    if (has("is", "used_at", null) && code.used_at) return { data: [], error: null };
    Object.assign(code, up[1]);
    return { data: [{ code: code.code }], error: null };
  };
}
async function post(body) {
  let status, json;
  const log = console.log, err = console.error;
  texts = [];
  console.log = (...a) => String(a[0]).startsWith("[sms demo]") && texts.push(a[0]);
  console.error = () => {};
  try {
    await handler({ method: "POST", body }, { status(s) { status = s; return this; }, json(j) { json = j; return this; } });
  } finally { console.log = log; console.error = err; }
  return { status, json };
}

ok("codes look right and survive sloppy typing", /^MYA-[A-HJKMNP-Z2-9]{6}$/.test(newCode()) && cleanCode(" mya abc-234 ") === CODE && cleanCode("abc234") === CODE);
ok("junk isn't a code", !cleanCode("") && !cleanCode(null) && !cleanCode("MYA-ABC2345"));

setup();
eq("checking a good code says yes", (await post({ code: CODE })).status, 200);
ok("and uses nothing", !code.used_at && !bookings.length);
eq("an unknown code is refused", (await post({ code: "MYA-ZZZZZZ" })).status, 404);

setup();
eq("a good code books", (await post({ code: "mya-abc234", bookingMetadata: md() })).status, 200);
const b = bookings[0];
ok("confirmed, unpaid, deposit waived", b?.confirmed && b.paid === false && b.deposit_waived === true);
ok("at the right time", b.start_time === "14:00:00" && b.end_time === "16:00:00" && b.quoted_cents > 0);
ok("no card on it", !b.stripe_customer_id && !b.stripe_payment_method_id);
ok("Mya can see why", b.notes.includes(CODE) && b.notes.startsWith("pink"));
ok("the code is used", code.used_at && code.used_by === "Ana Lopez");
eq("client and Mya each get one text", texts.length, 2);
ok("Mya's text takes no deposit off", texts.some((t) => {
  const m = t.match(/~\$(\d+) · \$(\d+) due/);
  return m && m[1] === m[2] && t.includes(CODE);
}));

eq("the same booking sent twice still says booked", (await post({ code: CODE, bookingMetadata: md() })).status, 200);
eq("someone else can't reuse it", (await post({ code: CODE, bookingMetadata: md({ booking_id: ID.replace("1", "2") }) })).status, 409);
eq("still one booking", bookings.length, 1);

setup();
stub.tables.bookings_conflict = [{ id: "x" }];
eq("a taken time is refused", (await post({ code: CODE, bookingMetadata: md() })).status, 409);
ok("and the code survives", !code.used_at && !bookings.length);

setup();
insertError = { message: "boom" };
eq("a failed save is an error", (await post({ code: CODE, bookingMetadata: md() })).status, 500);
ok("and the code is given back, no texts", !code.used_at && !texts.length);

for (const [what, o] of [["past date", { date: "2020-01-01" }], ["no phone", { phone: "" }], ["bad time", { start_time: "x" }], ["runs past midnight", { start_time: "23:00" }], ["bad id", { booking_id: "x" }]]) {
  setup();
  eq(`${what}: refused`, (await post({ code: CODE, bookingMetadata: md(o) })).status, 400);
  ok(`${what}: code kept`, !code.used_at && !bookings.length);
}
done();
