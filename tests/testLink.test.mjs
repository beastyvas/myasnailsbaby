/** The dashboard's "Send test link" button. Textbelt is faked; nothing is sent. */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

process.env.TEXTBELT_KEY = "fake";
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:1";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const { sendTestLink, sendSms } = await import("../utils/sms.js");
const { default: handler } = await import("../pages/api/test-link-sms.js");
import { suite } from "./helpers/harness.mjs";

const { ok, eq, done } = suite("testLink");

let sent = [];
let reply = {};
globalThis.fetch = async (url, opts) => {
  sent.push({ url: String(url), body: JSON.parse(opts?.body ?? "null") });
  return { json: async () => reply };
};
console.error = () => {};
console.warn = () => {};

reply = { success: true, quotaRemaining: 41 };
let r = await sendTestLink("(702) 555-0134");
ok("accepted", r.ok === true && r.quotaRemaining === 41);
ok("the link is really in it", /https:\/\/www\.myasnailsbaby\.com/.test(sent[0].body.message));
eq("right number", sent[0].body.phone, "+17025550134");

sent = [];
reply = { success: false, error: "URLs not allowed", quotaRemaining: 41 };
r = await sendTestLink("7025550134");
eq("Textbelt's own reason comes back", r.error, "URLs not allowed");
eq("refusal isn't resent without the link", sent.length, 1);

sent = [];
ok("bad number refused", !(await sendTestLink("123")).ok && sent.length === 0);

let status;
const res = { status(c) { status = c; return this; }, json() { return this; }, getHeader() {}, setHeader() {} };
await handler({ method: "POST", cookies: {}, body: { phone: "7025550134" } }, res);
eq("logged out: refused", status, 401);
ok("logged out: nothing sent", !sent.some((s) => s.url.includes("textbelt")));

sent = [];
reply = { success: true };
await sendSms("7025550134", "Hi https://www.myasnailsbaby.com");
ok("ordinary texts still lose their links", !/myasnailsbaby\.com/.test(sent[0].body.message));

done();
