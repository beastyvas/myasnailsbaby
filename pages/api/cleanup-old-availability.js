import { createClient } from "@supabase/supabase-js";
import { vegasParts } from "@/utils/time";

// Use service role to bypass RLS
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Clears open days nobody can book any more (today and earlier).
 *
 * The public booking page calls this, so it can't require a login. Instead it
 * takes no instructions: the request body is ignored and the cutoff is worked
 * out here. It used to delete whatever dates it was sent, which let anyone
 * wipe Mya's upcoming calendar.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Same cutoff as the booking page: the Vegas date 24 hours from now.
  const cutoff = vegasParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

  try {
    const { error } = await supabase.from("availability").delete().lt("date", cutoff);
    if (error) {
      console.error("Failed to delete old dates:", error);
      return res.status(500).json({ error: "Cleanup failed" });
    }
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("Cleanup error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}
