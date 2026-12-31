import { useEffect } from "react";
import { GALLERY_SHOWN } from "@/utils/galleryLevels";
import { useRouter } from "next/router";
import Link from "next/link";
import Image from "next/image";
import Seo from "@/components/Seo";
import NailGallery from "@/components/NailGallery";
import Logo from "@/components/Logo";
import { CONTACT, OPENING_HOURS, faqJsonLd, salonJsonLd } from "@/utils/seo";
import { vegasParts } from "@/utils/time";
import { ART_LEVELS, PEDICURES, SERVICES, formatPrice } from "@/utils/pricing";
import { CLIENT_CANCEL_ENABLED, PUBLIC_GALLERY_ENABLED } from "@/utils/features";
import { studioFor } from "@/utils/location";
import { galleryUrl } from "@/utils/storage";
import { GOOGLE_RATING, GOOGLE_REVIEWS_URL, GOOGLE_REVIEW_COUNT, REVIEWS } from "@/utils/reviews";
import { trackEvent } from "@/utils/analytics";

/**
 * Her photos, portrait and promo, fetched on the server.
 *
 * It has to be server-rendered to be worth anything: the photos are the only
 * image content on the site, and a useEffect fetch would leave a crawler
 * looking at an empty div.
 *
 * Service role, created here rather than imported: getServerSideProps is
 * stripped from the browser bundle, so the key never leaves the server. Using
 * the anon client would have made this depend on the gallery table's RLS
 * policy, and an empty portfolio would have looked like "she has no photos"
 * rather than "the read was refused".
 *
 * Never throws. A portfolio that fails to load costs a section; a
 * getServerSideProps that throws costs the entire homepage.
 */
export async function getServerSideProps() {
  // Today in Vegas, decided on the server so the address and the browser agree.
  const props = { gallery: [], portrait: null, bio: "", promo: "", today: vegasParts().date };

  try {
    const { createClient } = await import("@supabase/supabase-js");
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
    const [photos, settings] = await Promise.all([
      PUBLIC_GALLERY_ENABLED
        ? admin.from("gallery").select("image_url, caption, level").order("created_at", { ascending: false }).limit(GALLERY_SHOWN)
        : { data: [] },
      admin.from("settings").select("bio, profile_picture_url, promo_text, promo_enabled").single(),
    ]);
    if (photos.error) console.error("Homepage: couldn't load the gallery:", photos.error.message);
    if (settings.error) console.error("Homepage: couldn't load settings:", settings.error.message);
    props.gallery = photos.data || [];
    props.portrait = settings.data?.profile_picture_url || null;
    props.bio = settings.data?.bio?.trim() || "";
    props.promo = (settings.data?.promo_enabled && settings.data.promo_text) || "";
  } catch (err) {
    console.error("Homepage: server fetch threw:", err?.message || err);
  }
  return { props };
}

/** "$65 to $85+" across every service named, from the one price list. */
function priceRange(...names) {
  const all = names.flatMap((n) => SERVICES[n].lengths ?? [SERVICES[n].flat]);
  const plus = names.some((n) => SERVICES[n].openEnded) ? "+" : "";
  return `${formatPrice(Math.min(...all))} to ${formatPrice(Math.max(...all))}${plus}`;
}
const pedi = Object.values(PEDICURES);
const art = Object.values(ART_LEVELS).filter(Boolean);
const PRICES = [
  ["Gel-X", priceRange("Gel-X")],
  ["Hard gel with tips", priceRange("Hard Gel with Tips")],
  ["Acrylic", priceRange("Acrylic")],
  ["Manicures", priceRange("Gel Manicure", "Structure Gel Manicure", "Hard Gel Manicure", "Basic Manicure")],
  ["Pedicures", `${formatPrice(Math.min(...pedi))} to ${formatPrice(Math.max(...pedi))}`],
  ["Nail art", `+${formatPrice(Math.min(...art))} to +${formatPrice(Math.max(...art))}`],
];

const POLICIES = [
  "Your $20 deposit is non-refundable and goes toward your service.",
  "Book at least 24 hours ahead.",
  <><Link href="/reschedule" className="font-semibold text-maroon underline underline-offset-2">Reschedule online</Link> up to 48 hours before. To cancel, message me at least 48 hours before.</>,
  "More than 5 minutes late is a $10 fee, and your service may be shortened or moved.",
  "Skip lotion and oil, don’t soak your nails for 2 hours before, and leave your cuticles and old product alone.",
];

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const short = (days) => days.map((d) => d.slice(0, 3)).join(", ");
/** "10:00" → "10 am" */
const clock = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};
const closedDays = WEEK.filter((d) => !OPENING_HOURS.some((o) => o.days.includes(d)));

const h2 = "font-gabarito text-[34px] leading-[38px] font-semibold tracking-[-0.02em] sm:text-[44px] sm:leading-[46px]";
const cta = "flex h-14 w-full items-center justify-center rounded-[14px] bg-maroon text-[18px] font-semibold text-white hover:bg-maroon-dark";
const textLink = "py-2 text-[16px] leading-7 font-semibold text-maroon underline underline-offset-2";

function Star({ className = "" }) {
  return (
    <svg className={`h-5 w-5 ${className}`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="m12 2 3 6.6 7 .8-5.2 4.8 1.4 7-6.2-3.5-6.2 3.5 1.4-7L2 9.4l7-.8z" />
    </svg>
  );
}

function InstagramLink({ from, className, children }) {
  return (
    <a href={CONTACT.instagram} onClick={() => trackEvent("instagram_click", { location: from })}
      target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

export default function Home({ gallery = [], portrait = null, bio = "", promo = "", today = "" }) {
  const router = useRouter();
  const studio = studioFor(today);

  // The booking form used to live on this page at #booking, and that link is
  // on her Google profile and in old messages.
  useEffect(() => {
    if (window.location.hash === "#booking") router.replace("/book");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className={`mnb min-h-screen bg-[#fdf6f6] ${promo ? "pb-14" : ""}`}>
      <Seo
        path="/"
        bareTitle
        title="Nail Artist in Henderson & Las Vegas | Mya's Nails Baby"
        description="Nail artist in Henderson, NV, serving the Las Vegas valley. Gel-X, acrylic, structure gel and hand-painted nail art, plus gel pedicures. Book online."
        jsonLd={[salonJsonLd(today), faqJsonLd(today)]}
      />

      {promo && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 bg-maroon px-4 pt-3 text-center text-[15px] font-medium text-white"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
        >
          {promo}
        </div>
      )}

      <header className="flex items-center justify-between px-5 py-3 sm:px-12 sm:py-4">
        <Logo className="h-12 w-auto sm:h-14" />
        <nav className="flex items-center gap-5 text-[16px] font-medium sm:gap-6">
          {/* A real link to the full price list, not an anchor: without one
              that page is reachable only through the sitemap. */}
          <Link href="/services" className="py-2.5 hover:text-maroon">Services</Link>
          <InstagramLink from="header" className="py-2.5 hover:text-maroon">@myasnailsbaby</InstagramLink>
        </nav>
      </header>

      <section className="flex flex-col items-center gap-5 pb-12 sm:gap-8 sm:pb-20">
        {/* One heading that wraps around the portrait on a wide screen. */}
        <div className="flex w-full flex-col items-center lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-10 lg:px-8">
          <Image
            src={portrait ? galleryUrl(portrait) : "/images/mya.png"}
            alt="Mya, Las Vegas nail artist"
            width={288}
            height={360}
            sizes="(min-width: 1024px) 288px, 184px"
            priority
            className="h-[230px] w-[184px] rounded-3xl object-cover object-top lg:col-start-2 lg:row-start-1 lg:h-[360px] lg:w-72 lg:rounded-[32px]"
          />
          <h1 className="pt-6 text-center font-gabarito text-[42px] leading-[42px] font-semibold tracking-[-0.03em] lg:contents lg:text-[44px] lg:leading-[46px] xl:text-[60px] xl:leading-[62px]">
            <span className="block lg:col-start-1 lg:row-start-1 lg:text-right">Your Las Vegas </span>
            <span className="block lg:col-start-3 lg:row-start-1 lg:text-left">nail artist</span>
          </h1>
        </div>

        <div className="flex w-full max-w-[400px] flex-col items-center gap-4 px-5">
          {/* Her own words, from Bio in her dashboard settings. */}
          <p className="text-center text-[18px] leading-[26px] whitespace-pre-line text-[#44403c]">{bio || `Private studio suite in ${studio.city}.`}</p>
          <Link href="/book" className={cta}>Book an appointment</Link>
          <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 py-2 text-[16px] font-medium hover:text-maroon">
            <Star className="text-maroon" />
            {GOOGLE_RATING} from {GOOGLE_REVIEW_COUNT} Google reviews
          </a>
          <Link href="/services" className="flex h-12 items-center justify-center rounded-[14px] border border-maroon px-6 text-[16px] font-semibold text-maroon hover:bg-tint">Services &amp; prices</Link>
        </div>
      </section>

      {/* The newest from the Gallery tab in her dashboard. */}
      {PUBLIC_GALLERY_ENABLED && <NailGallery items={gallery}>
        <InstagramLink from="gallery" className={textLink}>See more on Instagram</InstagramLink>
      </NailGallery>}

      <section id="services" className="bg-white px-5 py-14 sm:py-20">
        <div className="mx-auto max-w-[640px]">
          <h2 className={h2}>Services</h2>
          <p className="mt-1 text-[17px] leading-[25px] text-muted">A $20 deposit holds your spot and comes off the total.</p>
          <dl className="my-8 divide-y divide-[#f3dfe1] text-[18px] leading-6">
            {PRICES.map(([name, price]) => (
              <div key={name} className="flex min-h-[52px] items-center justify-between gap-4">
                <dt className="font-medium">{name}</dt>
                <dd className="tabular-nums">{price}</dd>
              </div>
            ))}
          </dl>
          <Link href="/book" className={cta}>Book now</Link>
        </div>
      </section>

      {/* Swiped sideways on a phone, so six reviews take the height of one. */}
      <section id="reviews" className="bg-blush py-10 sm:px-5 sm:py-20">
        <div className="mx-auto max-w-[1000px]">
          <div className="mb-4 flex items-end justify-between gap-4 px-5 sm:mb-6 sm:px-0">
            <h2 className={h2}>Reviews</h2>
            <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer" className={textLink}>See all on Google</a>
          </div>
          <div tabIndex={0} role="region" aria-label="Google reviews"
            className="flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {REVIEWS.map(({ name, quote }) => (
              <figure key={name} className="flex w-[290px] flex-none snap-start flex-col rounded-[20px] bg-white p-5 sm:w-auto">
                <div role="img" aria-label="5 out of 5 stars" className="mb-3 flex gap-0.5 text-maroon">
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} />)}
                </div>
                <blockquote className="grow text-[16px] leading-[24px]">{quote}</blockquote>
                <figcaption className="pt-3 text-[16px] leading-[22px] font-semibold">{name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section id="policies" className="px-5 py-14 sm:py-20">
        <div className="mx-auto max-w-[600px] space-y-6">
          <h2 className={h2}>Policies</h2>
          {POLICIES.map((line, i) => <p key={i} className="text-[19px] leading-7">{line}</p>)}
          <Link href="/policies" className="inline-block text-[18px] leading-[44px] font-semibold text-maroon underline underline-offset-2">See all policies</Link>
        </div>
      </section>

      <section id="contact" className="bg-maroon px-5 py-14 text-white sm:py-20">
        <div className="mx-auto grid max-w-[1000px] gap-10 md:grid-cols-2 md:gap-16">
          <div>
            <h2 className={h2}>Location and hours</h2>
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(studio.mapQuery)}`}
              target="_blank" rel="noopener noreferrer"
              className="my-4 block text-[24px] leading-8 font-medium underline-offset-4 hover:underline">
              {[studio.name, studio.street, studio.cityLine].filter(Boolean).join(", ")}
            </a>
            <a href={`tel:${CONTACT.phone}`} onClick={() => trackEvent("call_click")}
              className="block w-fit text-[18px] leading-[44px] font-medium underline underline-offset-2">{CONTACT.phoneDisplay}</a>
            <a href={`mailto:${CONTACT.email}`}
              className="block w-fit text-[18px] leading-[44px] font-medium underline underline-offset-2">{CONTACT.email}</a>
          </div>
          <dl className="space-y-3 text-[18px] leading-[26px]">
            {OPENING_HOURS.map(({ days, opens, closes }) => (
              <div key={days[0]} className="flex justify-between gap-4">
                <dt className="font-medium">{short(days)}</dt>
                <dd className="tabular-nums">{clock(opens)} to {clock(closes)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 text-[#f6d3da]">
              <dt>{short(closedDays)}</dt>
              <dd>Closed</dd>
            </div>
          </dl>
        </div>
      </section>

      <footer className="flex flex-col items-center gap-4 px-5 py-14 text-center sm:py-20">
        <p className="font-gabarito text-[42px] leading-[43px] font-semibold tracking-[-0.03em] sm:text-[64px] sm:leading-[64px]">
          Tag me in your nailfies!
        </p>
        <InstagramLink from="tag_me" className="text-[18px] leading-[44px] font-semibold text-maroon underline underline-offset-2">@myasnailsbaby</InstagramLink>
        <Logo className="h-20 w-auto" />
        <div className="flex flex-wrap items-center justify-center gap-x-6 text-[15px] leading-[44px] text-muted">
          <Link href="/reschedule" className="hover:text-ink">Reschedule</Link>
          {/* Cancelling online is off: Mya would rather clients text her so
              she can handle the deposit case by case. Rescheduling stays. */}
          {CLIENT_CANCEL_ENABLED && (
            <Link href="/cancel-appointment" className="hover:text-ink">Cancel</Link>
          )}
          <Link href="/policies" className="hover:text-ink">Policies</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          {/* A crawlable link to the Henderson page: what the homepage links
              to is what Google finds. */}
          <Link href="/henderson" className="hover:text-ink">Henderson studio</Link>
          {/* No "Dashboard Login" link here. A link on the homepage is how
              Google found /login and showed it as a sitelink under her name
              in search. Mya gets to her dashboard from her bookmark:
              myasnailsbaby.com/login */}
        </div>
      </footer>
    </main>
  );
}
