// Appointments Mya types in herself get priced like site bookings, so the
// dashboard shows a total instead of nothing.
import { quoteBooking } from "../utils/pricing.js";
import { suite } from "./helpers/harness.mjs";

const h = suite("quoteBooking");
const eq = (g, w, what) => h.eq(what, g, w);

eq(quoteBooking({ service: "Gel-X", length: "Medium", soakoff: "none", pedicure: "no" }), 6500, "Gel-X medium -> $65");
eq(quoteBooking({ service: "Gel-X", length: "Medium", soakoff: "soak-off", art_level: "Level 1", pedicure: "no" }) > 8000, true, "add-ons count");
eq(quoteBooking({ service: "", length: "", soakoff: "none", pedicure: "no" }), null, "nothing picked -> null, not $0");
eq(quoteBooking({ service: "Gel-X", length: "", soakoff: "none", pedicure: "no" }), null, "no length on a length-priced set -> null");
eq(quoteBooking({ service: "N/A", pedicure: "yes", pedicure_type: "Gel pedicure" }) > 0, true, "pedicure only is priced");

h.done();
