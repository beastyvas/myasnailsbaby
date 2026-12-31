import Link from "next/link";
import Logo from "@/components/Logo";
import { CONTACT } from "@/utils/seo";
import { trackEvent } from "@/utils/analytics";

/** The shared frame and type styles for every client page except the homepage
 *  and /book, which lay out their own headers. */

export const h2 = "font-gabarito text-[28px] leading-8 font-semibold tracking-[-0.01em]";
export const cta = "flex h-14 w-full cursor-pointer items-center justify-center rounded-[14px] bg-maroon text-[18px] font-semibold text-white hover:bg-maroon-dark disabled:cursor-wait disabled:opacity-60";
export const ctaOutline = "flex h-14 w-full cursor-pointer items-center justify-center rounded-[14px] border border-maroon text-[18px] font-semibold text-maroon hover:bg-tint";
export const textLink = "font-medium text-maroon underline underline-offset-2";

export function InstagramLink({ from, className = textLink, children = "@myasnailsbaby" }) {
  return (
    <a href={CONTACT.instagram} target="_blank" rel="noopener noreferrer" className={className}
      onClick={() => trackEvent("instagram_click", { location: from })}>
      {children}
    </a>
  );
}

/** Name on the left, value on the right. `rows` is [name, value] pairs. */
export function Rows({ rows }) {
  return (
    <dl className="divide-y divide-[#f3dfe1] text-[17px] leading-6">
      {rows.map(([name, value]) => (
        <div key={name} className="flex min-h-[52px] items-center justify-between gap-6 py-2">
          <dt className="font-medium">{name}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Logo and a link up top, then the heading in the pink band. `heading` is the
 *  page's <h1>, passed in whole. */
export default function Site({ heading, intro, link = ["/book", "Book"], children }) {
  return (
    <main className="mnb flex min-h-screen flex-col bg-white">
      <header className="rounded-b-[40px] bg-blush px-5 pt-2 pb-8">
        <div className="mx-auto max-w-[640px]">
          <div className="flex h-12 items-center justify-between text-[16px]">
            <Link href="/" aria-label="Home"><Logo className="h-12 w-auto" /></Link>
            {link && <Link href={link[0]} className="py-3 pl-6 font-semibold text-maroon">{link[1]}</Link>}
          </div>
          <div className="mt-5 [&_h1]:font-gabarito [&_h1]:text-[34px] [&_h1]:leading-[38px] [&_h1]:font-semibold [&_h1]:tracking-[-0.02em] [&_h1]:outline-none sm:[&_h1]:text-[44px] sm:[&_h1]:leading-[46px]">
            {heading}
            {intro && <div className="mt-2 text-[17px] leading-[25px] text-[#44403c]">{intro}</div>}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[680px] flex-1 px-5 pt-10 pb-12">{children}</div>

      <footer className="flex flex-wrap items-center justify-center gap-x-6 px-5 pb-8 text-[15px] leading-[44px] text-muted">
        <Link href="/services" className="hover:text-ink">Services</Link>
        <Link href="/reschedule" className="hover:text-ink">Reschedule</Link>
        <Link href="/policies" className="hover:text-ink">Policies</Link>
        <Link href="/terms" className="hover:text-ink">Terms</Link>
        <Link href="/privacy" className="hover:text-ink">Privacy</Link>
      </footer>
    </main>
  );
}
