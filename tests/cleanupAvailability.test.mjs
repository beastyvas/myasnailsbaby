/** /api/cleanup-old-availability is public, so it must ignore its caller. */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

const stub = await import("./helpers/supabaseStub.mjs");
const { default: handler } = await import("../pages/api/cleanup-old-availability.js");
const { vegasParts } = await import("../utils/time.js");
import { suite } from "./helpers/harness.mjs";

const { ok, eq, same, done } = suite("cleanupAvailability");

async function call(method, body) {
  stub.reset();
  let status = 200;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  await handler({ method, body }, res);
  return { status, calls: [...stub.calls] };
}

const tomorrow = vegasParts(new Date(Date.now() + 86_400_000)).date;
const want = [["delete"], ["lt", "date", tomorrow]];

for (const body of [undefined, "", { dates: ["2099-01-01"] }, { dates: [tomorrow], cutoff: "2099-01-01" }]) {
  const r = await call("POST", body);
  eq("200", r.status, 200);
  eq("one query", r.calls.length, 1);
  same(`only days before tomorrow, whatever is sent (${JSON.stringify(body)})`, r.calls[0].steps, want);
}
const get = await call("GET");
eq("GET refused", get.status, 405);
ok("GET deletes nothing", get.calls.length === 0);

done();
