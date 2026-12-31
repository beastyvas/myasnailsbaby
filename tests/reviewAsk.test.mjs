/** The Google review ask, through the real /api/cron/engine handler. With no
 *  Textbelt key, sendSms prints instead of sending. */
import { createRequire, register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

process.env.CRON_SECRET = "test";
delete process.env.TEXTBELT_KEY;
delete process.env.TEXTBELT_API_KEY;

const stub = await import("./helpers/supabaseStub.mjs");
const { default: handler } = await import("../pages/api/cron/engine.js");
const { reviewRequest } = await import("../utils/messages.js");
const { stripLinks, plainText } = await import("../utils/sms.js");
import { suite } from "./helpers/harness.mjs";

const { ok, eq, done } = suite("reviewAsk");

const RealDate = Date;
const NOW = RealDate.parse("2027-02-10T22:30:00Z"); // 2:30pm in Vegas
const visit = (o = {}) => ({
  id: "v1", name: "Ana Lopez", phone: "7025550134", date: "2027-02-10", start_time: "10:00", end_time: "12:00", returning: "no",
  paid: true, confirmed: true, refunded: false, no_show: false, session_id: "cs_1", marketing_ok: false, created_at: "2027-01-01T00:00:00Z", ...o,
});
const old = (o = {}) => visit({ id: "v0", date: "2026-03-01", ...o });

async function run(recent, { earlier = [], historyError = null, optouts = [], on = true, stopReady = true, now = NOW } = {}) {
  stub.reset();
  Object.assign(stub.tables, {
    // The second bookings query is the history one: it has the .or().
    bookings: (steps) => steps.some(([s]) => s === "or")
      ? { data: historyError ? null : [...recent, ...earlier], error: historyError }
      : { data: recent, error: null },
    settings: { reviews_enabled: on, rebook_enabled: false, rebook_after_weeks: 4 },
    marketing_optouts: optouts.map((phone) => ({ phone })),
  });
  if (stopReady) process.env.TEXTBELT_WEBHOOK_SECRET = "s"; else delete process.env.TEXTBELT_WEBHOOK_SECRET;
  globalThis.Date = class extends RealDate {
    constructor(...a) { super(...(a.length ? a : [now])); }
    static now() { return now; }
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
ok("first visit: asked once", !!text && !more.length);
ok("the link survives the link filter", text.includes("https://www.myasnailsbaby.com/review"));
ok("with a way out", /STOP/.test(text));
const query = stub.calls.find((c) => c.table === "bookings" && c.steps.some(([s]) => s === "or"));
eq("history is looked up by the last four digits", query.steps.find(([s]) => s === "or")[1], "phone.ilike.%0134");

await none("been before, phone typed differently", [visit()], { earlier: [old({ phone: "(702) 555-0134" })] });
await none("been before, added by hand", [visit()], { earlier: [old({ confirmed: false, session_id: null })] });
await none("says they've been before", [visit({ returning: "yes" })]);
eq("an earlier no-show isn't a visit", (await run([visit()], { earlier: [old({ no_show: true })] })).length, 1);
eq("an earlier unpaid checkout isn't a visit", (await run([visit()], { earlier: [old({ confirmed: false })] })).length, 1);
eq("someone else with the same last four", (await run([visit()], { earlier: [old({ phone: "7255550134" })] })).length, 1);
eq("two bookings the same day: asked once", (await run([visit(), visit({ id: "v2", start_time: "12:00" , end_time: "12:20" })])).length, 1);
await none("no-show", [visit({ no_show: true })]);
await none("refunded", [visit({ refunded: true })]);
await none("replied STOP", [visit()], { optouts: ["+17025550134"] });
await none("turned off in Settings", [visit()], { on: false });
await none("STOP can't reach us", [visit()], { stopReady: false });
await none("can't check their history", [visit()], { historyError: { message: "down" } });
await none("only just left", [visit({ end_time: "14:00" })]);
await none("days ago", [visit({ date: "2027-02-08" })]);
await none("overnight", [visit()], { now: RealDate.parse("2027-02-11T06:30:00Z") });

const msg = reviewRequest({ name: "Ana Lopez" });
ok("stays within three segments", msg.length <= 201, String(msg.length));
ok("reads fine if the link is taken out", !/http|review$/.test(plainText(msg)) && /help me so much 🤍 ?\n/.test(plainText(msg)), plainText(msg));
ok("a raw Google link would be removed", !stripLinks("x https://g.page/r/abc/review", { keepOwn: true }).includes("g.page"));

const [r] = await createRequire(import.meta.url)("../next.config.js").redirects();
ok("/review goes to her Google form", r.source === "/review" && r.destination === "https://g.page/r/CXG5wRVdfT4zEBM/review" && r.permanent === false);

done();
