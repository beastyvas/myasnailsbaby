"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { galleryUrl, isSiteImage } from "@/utils/storage";

/**
 * Mya's latest sets, on the homepage.
 *
 * Photos are passed in as a prop rather than fetched here. The homepage loads
 * them in getServerSideProps so they're present in the HTML a crawler reads:
 * fetching in a useEffect would have put the whole portfolio behind JavaScript,
 * which is close to invisible for image search and slower for everyone else.
 *
 * `items` is [{ image_url, caption }], newest first. They sit in one strip
 * that drifts sideways and loops. It's a real scroll area, so a swipe works,
 * and it holds still while someone is touching, hovering or tabbing through it.
 */
const SPEED = 40; // pixels a second
const HOLD = 2500; // how long it waits after a swipe or an arrow

const isSupabaseUrl = (url) => /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(url);

export default function NailGallery({ items = [], children }) {
  const [selected, setSelected] = useState(null);
  const [playing, setPlaying] = useState(true);
  const strip = useRef(null);
  const holdUntil = useRef(0);
  const hovering = useRef(false);
  // A second copy follows the first so the loop has no visible seam.
  const loops = items.length > 5;
  const slides = loops ? [...items, ...items] : items;

  // Escape closes the lightbox. The old version could only be dismissed by
  // clicking, which left keyboard users trapped in it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Someone who asked their device for less motion gets a still strip.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  /** The width of one full set of photos: where the second copy starts. */
  const setWidth = () => {
    const el = strip.current;
    const second = el?.children[items.length];
    return second ? second.offsetLeft - el.children[0].offsetLeft : 0;
  };

  useEffect(() => {
    const el = strip.current;
    if (!el || !loops || !playing || selected) return;
    let frame, last, x = null;
    let visible = true;
    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    watcher.observe(el);

    const step = (now) => {
      frame = requestAnimationFrame(step);
      const elapsed = Math.min(now - (last ?? now), 100);
      last = now;
      if (!visible || hovering.current || now < holdUntil.current) {
        x = null;
        return;
      }
      const width = setWidth();
      if (width < el.clientWidth) return;
      // Browsers round scrollLeft, so the exact position is kept here.
      x = (x ?? el.scrollLeft) + (SPEED * elapsed) / 1000;
      if (x >= width) x -= width;
      el.scrollLeft = x;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, [loops, playing, selected, items.length]);

  const hold = (ms = HOLD) => { holdUntil.current = performance.now() + ms; };

  function move(direction) {
    const el = strip.current;
    hold();
    const one = el.children[1] ? el.children[1].offsetLeft - el.children[0].offsetLeft : el.clientWidth;
    // Step onto the matching photo in the other copy first, so neither end stops it.
    const width = setWidth();
    if (width && direction < 0 && el.scrollLeft < one) el.scrollLeft += width;
    if (width && direction > 0 && el.scrollLeft >= width) el.scrollLeft -= width;
    el.scrollBy({ left: direction * one, behavior: "smooth" });
  }

  if (!items.length) return null;

  /** Captions are Mya's own words and make the best alt text. The fallback is
   *  plain and true rather than a keyword list — a stuffed alt attribute is a
   *  spam signal, and it's read aloud to anyone using a screen reader. */
  const altFor = (item) =>
    item.caption?.trim() ? item.caption.trim() : "Custom nail set by Mya in Henderson, NV";

  return (
    <section id="gallery" className="overflow-hidden bg-blush py-14 sm:py-20">
      <div className="mx-auto max-w-[1040px] px-5">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="font-gabarito text-[34px] leading-[38px] font-semibold tracking-[-0.02em] sm:text-[44px] sm:leading-[46px]">
            Gallery
          </h2>
          {children}
        </div>
      </div>

      <div
        ref={strip}
        className="relative flex gap-3 overflow-x-auto px-5 [scrollbar-width:none] sm:gap-4 [&::-webkit-scrollbar]:hidden"
        onPointerEnter={(e) => { if (e.pointerType === "mouse") hovering.current = true; }}
        onPointerLeave={() => { hovering.current = false; }}
        onTouchStart={() => hold(60000)}
        onTouchEnd={() => hold()}
        onTouchCancel={() => hold()}
        onWheel={() => hold()}
        onFocus={(e) => { if (e.target.matches(":focus-visible")) hold(60000); }}
        onBlur={() => hold()}
      >
        {slides.map((item, i) => {
          const copy = i >= items.length;
          return (
            <button
              key={`${item.image_url}-${copy}`}
              type="button"
              onClick={() => setSelected(item)}
              className="relative aspect-[4/5] w-[68vw] max-w-[320px] shrink-0 cursor-pointer overflow-hidden rounded-[24px]"
              aria-label={`View larger: ${altFor(item)}`}
              aria-hidden={copy || undefined}
              tabIndex={copy ? -1 : undefined}
            >
              {/* next/image so phones get a small WebP/AVIF thumbnail rather
                  than the full-size upload. The lightbox below keeps the
                  original. */}
              <Image
                src={galleryUrl(item.image_url)}
                alt={copy ? "" : altFor(item)}
                fill
                loading="lazy"
                // A pasted-in URL from another host isn't on the allow-list
                // in next.config.js; show it as-is rather than erroring.
                unoptimized={!isSiteImage(item.image_url) && !isSupabaseUrl(galleryUrl(item.image_url))}
                sizes="(min-width: 471px) 320px, 68vw"
                className="object-cover"
              />
            </button>
          );
        })}
      </div>

      {items.length > 1 && (
        <div className="mt-5 flex justify-center gap-3">
          <RoundButton label="Previous photo" onClick={() => move(-1)} d="M15 5l-7 7 7 7" />
          {loops && (
            <RoundButton
              label={playing ? "Pause" : "Play"}
              onClick={() => { holdUntil.current = 0; setPlaying(!playing); }}
              d={playing ? "M9 6v12M15 6v12" : "M8 5.5v13l10.5-6.5z"}
            />
          )}
          <RoundButton label="Next photo" onClick={() => move(1)} d="M9 5l7 7-7 7" />
        </div>
      )}

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={altFor(selected)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSelected(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={galleryUrl(selected.image_url)}
            alt={altFor(selected)}
            className="max-h-full max-w-full rounded-[20px] object-contain"
          />
          <button
            type="button"
            autoFocus
            onClick={() => setSelected(null)}
            aria-label="Close"
            className="absolute top-3 right-3 h-12 w-12 cursor-pointer text-3xl leading-none text-white"
          >
            ×
          </button>
        </div>
      )}
    </section>
  );
}

function RoundButton({ label, onClick, d }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-maroon text-maroon hover:bg-tint">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.25"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}
