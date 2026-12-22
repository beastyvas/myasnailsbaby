import { isAdmin } from "@/utils/requireAdmin";
import { sendTestLink } from "@/utils/sms";

/** Sends one fixed text containing a link and reports Textbelt's own answer. */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!(await isAdmin(req, res))) {
    return res.status(401).json({ error: "Please log in again." });
  }

  const { ok, error, quotaRemaining } = await sendTestLink(req.body?.phone);
  return res.status(200).json({
    ok,
    error: ok ? null : error || "Couldn't reach Textbelt. Try again in a minute.",
    quotaRemaining: quotaRemaining ?? null,
  });
}
