import Link from "next/link";
import Seo from "@/components/Seo";
import Site, { Rows, cta, h2, textLink } from "@/components/Site";
import { mapEmbedUrl, studioFor, studioPostal } from "@/utils/location";
import { vegasParts } from "@/utils/time";
import { DEPOSIT_DOLLARS, OPENING_HOURS, SERVICES, absoluteUrl, salonJsonLd } from "@/utils/seo";

/**
 * The Henderson landing page.
 *
 * Mya moved her studio from E. Flamingo Rd in Las Vegas to N Pecos Rd in
 * Henderson on MOVE_DATE. The homepage still speaks to all of Las Vegas —
 * that's where most of her existing clients found her — so this is the page
 * that answers "nail tech henderson" / "nails near me" for someone in
 * Henderson.
 *
 * EVERYTHING HERE IS A FACT FROM THE CODEBASE: the address and building from
 * utils/location.js, hours, services and contact details from utils/seo.js.
 * No invented landmarks, drive times, neighborhoods or reviews — a local page
 * full of made-up local colour is exactly what Google's spam policies call a
 * doorway page. The suite number stays private (see utils/location.js).
 */

export async function getStaticProps() {
  return {
    props: { today: vegasParts().date },
    revalidate: 3600,
  };
}

/** "10:00" → "10 am" */
const clock = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

export default function Henderson({ today = "" }) {
  const studio = studioFor(today);
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Henderson, NV", item: absoluteUrl("/henderson") },
    ],
  };

  return (
    <Site
      heading={<h1>Nail tech in Henderson, NV</h1>}
      intro={<>I’m Mya. I do custom nail sets in a private suite{studio.name ? ` at ${studio.name}` : ""} on {studio.area}. One client at a time, by appointment only.</>}
    >
      <Seo
        path="/henderson"
        title="Nail Tech in Henderson, NV — Gel-X, Acrylic & Structure Gel"
        bareTitle
        description="Mya's Nails Baby is a private nail studio on N Pecos Rd in Henderson, NV. Gel-X, acrylic, structure gel, hard gel, nail art and gel pedicures, by appointment."
        jsonLd={[salonJsonLd(today), crumbs]}
      />

      <div className="space-y-12">
        <section>
          <h2 className={h2}>Services</h2>
          <ul className="mt-4 grid gap-x-8 text-[17px] leading-9 sm:grid-cols-2">
            {SERVICES.filter((s) => s !== "Builder Gel Manicure").map((s) => <li key={s}>{s}</li>)}
          </ul>
          <p className="mt-4 text-[17px] leading-[26px]">
            See the <Link href="/services" className={textLink}>full price list</Link>. A ${DEPOSIT_DOLLARS} deposit holds your spot and comes off the total.
          </p>
        </section>

        <section>
          <h2 className={h2}>Location</h2>
          <p className="mt-4 text-[17px] leading-[26px]">
            {studio.name && <>{studio.name}<br /></>}
            {studioPostal(studio)}
          </p>
          <p className="mt-2 text-[15px] leading-[22px] text-muted">Your suite number comes in your confirmation text. No walk-ins.</p>
          <iframe
            title={`Map of ${studioPostal(studio)}`}
            src={mapEmbedUrl(studio)}
            className="mt-5 h-[300px] w-full rounded-[20px] border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </section>

        <section>
          <h2 className={`${h2} mb-2`}>Hours</h2>
          <Rows rows={OPENING_HOURS.map(({ days, opens, closes }) => [days.join(", "), `${clock(opens)} to ${clock(closes)}`])} />
        </section>

        <Link href="/book" className={cta}>Book an appointment</Link>
      </div>
    </Site>
  );
}
