/**
 * The day-before reminder, through the real /api/cron/engine handler.
 *
 * With no Textbelt key outside production, sendSms prints the message instead
 * of sending it, so the texts can be read off the log. Nothing is sent.
 */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

process.env.CRON_SECRET = "test";
process.env.NODE_ENV = "test";
delete process.env.TEXTBELT_KEY;
delete process.env.TEXTBELT_API_KEY;

const stub = await import("./helpers/supabaseStub.mjs");
const { default: handler } = await import("../pages/api/cron/engine.js");
import { suite } from "./helpers/harness.mjs";

const { ok, eq, done } = suite("reminders");

const RealDate = Date;
/** Freeze the clock at an instant. */
function at(iso) {
  const t = RealDate.parse(iso);
  globalThis.Date = class extends RealDate {
    constructor(...a) { super(...(a.length ? a : [t])); }
    static now() { return t; }
  };
}

const NOON = "2026-12-27T20:00:00Z"; // noon in Vegas
const base = {
  id: "b1", name: "Ana Lopez", phone: "7025550134", date: "2026-12-28", start_time: "10:00",
  paid: false, confirmed: false, refunded: false, no_show: false, session_id: null,
};

async function run(booking, now = NOON) {
  stub.reset();
  stub.tables.bookings = [booking];
  at(now);
  const log = console.log, err = console.error;
  const lines = [];
  console.log = (...a) => lines.push(a.join(" "));
  console.error = () => {};
  let payload;
  const res = { status() { return this; }, json(p) { payload = p; return this; } };
  try {
    await handler({ method: "POST", headers: { authorization: "Bearer test" } }, res);
  } finally {
    console.log = log; console.error = err; globalThis.Date = RealDate;
  }
  return {
    text: lines.find((l) => l.startsWith("[sms demo]")) ?? null,
    failures: payload?.failures?.length,
    claimed: stub.calls.some((c) => c.table === "sms_log" && c.steps[0]?.[0] === "insert"),
  };
}
const sends = async (what, b, now) => {
  const r = await run({ ...base, ...b }, now);
  ok(what, !!r.text && r.claimed, JSON.stringify(r));
  return r.text ?? "";
};
const silent = async (what, b, now) => {
  const r = await run({ ...base, ...b }, now);
  ok(what, !r.text && !r.claimed, JSON.stringify(r));
  eq(`${what}: no failure reported`, r.failures, 0);
};

const waived = await sends("client Mya added gets the reminder", {});
ok("goes to their number", waived.includes("+17025550134"));
ok("no deposit line when none was taken", !/deposit/i.test(waived) && /No extra guests/.test(waived));
ok("deposit line kept when she marked it paid", /Deposits are non-refundable/.test(await sends("paid by hand", { paid: true })));

const online = { confirmed: true, paid: true, session_id: "cs_1" };
ok("online booking keeps its wording", /Deposits are non-refundable/.test(await sends("online booking still reminded", online)));

await silent('phone "0"', { phone: "0" });
await silent("no phone", { phone: null });
await silent("ten zeros", { phone: "0000000000" });
await silent("refunded", { refunded: true });
await silent("no-show", { no_show: true });
await silent("online checkout that never confirmed", { session_id: "cs_1" });
await silent("three days out", { date: "2026-12-30" });
await silent('added for later today: "tomorrow" would be wrong', { date: "2026-12-27", start_time: "19:00" });
await silent("overnight", {}, "2026-12-28T06:00:00Z");

done();
