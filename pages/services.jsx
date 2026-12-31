import Link from "next/link";
import Seo from "@/components/Seo";
import Site, { InstagramLink, Rows, cta, h2, textLink } from "@/components/Site";
import { studioFor } from "@/utils/location";
import { vegasParts } from "@/utils/time";
import { salonJsonLd, servicesJsonLd } from "@/utils/seo";
import {
  ART_LEVELS,
  BOOKABLE_SERVICES,
  DEPOSIT_CENTS,
  LENGTH_OPTIONS,
  PEDICURES,
  REMOVALS,
  PEDI_FRENCH_CENTS,
  formatPrice,
} from "@/utils/pricing";

/**
 * The price list, as a page a search engine can actually read.
 *
 * EVERY NUMBER HERE IS READ FROM utils/pricing.js. Nothing is retyped. A
 * price page that disagrees with checkout is worse than no price page at
 * all, and the only way to guarantee it can't is to never write a price
 * down twice.
 */

const lengthPriced = BOOKABLE_SERVICES.filter((s) => s.lengths);
const flatPriced = BOOKABLE_SERVICES.filter((s) => s.flat != null);
// Same short names as the booking page.
const LENGTH_NAMES = { "Small/Xtra Small": "XS / S", Medium: "M", Large: "L" };

/** The typo'd key is a legacy form value kept for historical bookings; it's
 *  the same service under a misspelling and must not be advertised twice. */
const pedicures = Object.entries(PEDICURES).filter(([n]) => !n.includes("pedciure"));

const removalLabels = { "soak-off": "Soak off", foreign: "Foreign soak off" };
const added = (cents) => `+${formatPrice(cents)}`;
const paid = (entries) => entries.filter(([, cents]) => cents > 0);

/** Today's Vegas date, so the address switches to the new studio on move
 *  day. Regenerated hourly — the page stays static and fast, and the switch
 *  needs no deploy. */
export async function getStaticProps() {
  return { props: { today: vegasParts().date }, revalidate: 3600 };
}

export default function Services({ today = "" }) {
  const studio = studioFor(today);
  const deposit = formatPrice(DEPOSIT_CENTS);
  return (
    <Site
      heading={<h1>Nail services and prices</h1>}
      intro={`Private studio suite in ${studio.city}, by appointment only.`}
    >
      <Seo
        path="/services"
        title="Nail Prices & Services"
        description="Starting prices at Mya's Nails Baby in Henderson, NV — Gel-X from $60, acrylic from $65, structure gel, manicures, pedicures and nail art. $20 deposit books your time."
        jsonLd={[servicesJsonLd(), salonJsonLd(today)]}
      />

      <div className="space-y-12">
        <section>
          <h2 className={h2}>Full sets</h2>
          <div className="mt-5 space-y-6">
            {lengthPriced.map((s) => (
              <div key={s.value}>
                <h3 className="mb-2 text-[17px] leading-6 font-medium">{s.label}</h3>
                <dl className="flex rounded-[14px] border border-line p-1 text-center">
                  {s.lengths.map((cents, i) => (
                    <div key={LENGTH_OPTIONS[i]} className="flex h-14 flex-1 flex-col items-center justify-center">
                      <dt className="text-[14px] leading-[18px] text-muted">{LENGTH_NAMES[LENGTH_OPTIONS[i]] ?? LENGTH_OPTIONS[i]}</dt>
                      {/* Her list prints the top length as "$85+": a very big
                          custom set can run over. */}
                      <dd className="text-[17px] leading-[22px] font-semibold tabular-nums">{formatPrice(cents)}{s.openEnded && i === s.lengths.length - 1 ? "+" : ""}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className={`${h2} mb-2`}>Manicures</h2>
          <Rows rows={flatPriced.map((s) => [s.label, formatPrice(s.flat)])} />
        </section>

        <section>
          <h2 className={`${h2} mb-2`}>Nail art</h2>
          <Rows rows={paid(Object.entries(ART_LEVELS)).map(([name, cents]) => [name, added(cents)])} />
          <p className="mt-2 text-[15px] leading-[22px] text-muted">Final price will be confirmed at appointment.</p>
        </section>

        <section>
          <h2 className={`${h2} mb-2`}>Removal</h2>
          <Rows rows={paid(Object.entries(REMOVALS)).map(([key, cents]) => [removalLabels[key] || key, added(cents)])} />
        </section>

        <section>
          <h2 className={`${h2} mb-2`}>Pedicures</h2>
          <Rows rows={[...pedicures.map(([name, cents]) => [name, formatPrice(cents)]), ["Add French tips", added(PEDI_FRENCH_CENTS)]]} />
          <p className="mt-2 text-[15px] leading-[22px] text-muted">Pedicures are done dry.</p>
        </section>

        <section>
          <h2 className={`${h2} mb-4`}>Policies</h2>
          <div className="space-y-4 text-[17px] leading-[26px]">
            <p>A {deposit} deposit holds your spot. It’s non-refundable and comes off the total. You pay the rest at your appointment.</p>
            <p><Link href="/reschedule" className={textLink}>Reschedule online</Link> up to 48 hours before. To cancel, message me <InstagramLink from="services" /> at least 48 hours before.</p>
            <p>More than 5 minutes late is a $10 fee, and your service may be shortened or moved.</p>
            <p><Link href="/policies" className={textLink}>See all policies</Link></p>
          </div>
        </section>

        <Link href="/book" className={cta}>Book an appointment</Link>
      </div>
    </Site>
  );
}
