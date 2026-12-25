import Link from "next/link";
import Seo from "@/components/Seo";
import Site, { InstagramLink, cta, ctaOutline } from "@/components/Site";

/**
 * Branded "not found" page. The Next.js default is a bare black-and-white
 * screen with no way back, which loses a visitor arriving from an old or
 * mistyped link. This one points straight at booking.
 */
export default function NotFound() {
  return (
    <Site heading={<h1>This page is gone</h1>} intro="The link may be old or mistyped." link={["/", "Home"]}>
      <Seo path="/404" noindex title="Page not found" description="This page doesn't exist. Book a custom nail set with Mya in Henderson, NV." />
      <div className="space-y-3">
        <Link href="/book" className={cta}>Book an appointment</Link>
        <Link href="/services" className={ctaOutline}>See prices</Link>
      </div>
      <p className="mt-6 text-center text-[16px]">Or message me <InstagramLink from="404" /></p>
    </Site>
  );
}
