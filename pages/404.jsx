import Link from "next/link";
import Seo from "@/components/Seo";
import Logo from "@/components/Logo";
import { trackEvent } from "@/utils/analytics";

/**
 * Branded "not found" page. The Next.js default is a bare black-and-white
 * screen with no way back, which loses a visitor arriving from an old or
 * mistyped link. This one points straight at booking.
 */
export default function NotFound() {
  return (
    <main className="min-h-screen bg-stone-50 flex flex-col">
      <Seo path="/404" noindex title="Page not found" description="This page doesn't exist. Book a custom nail set with Mya in Henderson, NV." />
      <header className="bg-white border-b border-stone-200">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" aria-label="Home"><Logo className="h-14 w-auto" /></Link>
          <Link href="/" className="text-sm text-stone-500 hover:text-stone-900 transition">← Back to Home</Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="text-center max-w-md">
          <p className="text-stone-500 text-sm uppercase tracking-widest mb-3">404</p>
          <h1 className="text-5xl text-stone-900 mb-4" style={{ fontFamily: "'Great Vibes', cursive" }}>
            Oops, this page is gone
          </h1>
          <p className="text-stone-600 mb-8 leading-relaxed">
            The link may be old or mistyped. Your next set is still just a few taps away.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/#booking" className="bg-rose-800 hover:bg-rose-900 text-white px-8 py-3 font-medium text-sm tracking-wide transition active:scale-95">
              BOOK AN APPOINTMENT
            </Link>
            <Link href="/services" className="border border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900 px-8 py-3 font-medium text-sm tracking-wide transition">
              SEE PRICES
            </Link>
          </div>
          <p className="text-sm text-stone-500 mt-8">
            Or say hi on Instagram{" "}
            <a
              href="https://instagram.com/myasnailsbaby"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent("instagram_click", { location: "404" })}
              className="text-rose-800 hover:text-rose-900 underline"
            >
              @myasnailsbaby
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}
