"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import useEmblaCarousel from "embla-carousel-react";
import AutoScroll from "embla-carousel-auto-scroll";
import { galleryUrl, isSiteImage } from "@/utils/storage";

/**
 * Mya's latest sets, on the homepage.
 *
 * Photos are passed in as a prop rather than fetched here. The homepage loads
 * them in getServerSideProps so they're present in the HTML a crawler reads:
 * fetching in a useEffect would have put the whole portfolio behind JavaScript,
 * which is close to invisible for image search and slower for everyone else.
 *
 * `items` is [{ image_url, caption, level }], newest first. They sit in one strip
 * that drifts sideways and loops, and holds still while someone is swiping,
 * hovering or tabbing through it. Embla runs both the drift and the swipe: a
 * script that moves a native scroll area fights the phone's own momentum.
 */
const SPEED = 0.7; // pixels a frame, about 40 a second
const WAIT = 1500; // before it drifts again after a swipe or an arrow

const isSupabaseUrl = (url) => /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(url);

export default function NailGallery({ items = [], children }) {
  const [selected, setSelected] = useState(null);
  const [playing, setPlaying] = useState(true);
  const loops = items.length > 5;
  const [strip, embla] = useEmblaCarousel({ loop: loops, dragFree: true, align: "start" }, [
    AutoScroll({ speed: SPEED, startDelay: WAIT, playOnInit: false, stopOnFocusIn: false }),
  ]);
  // Anything here that's true keeps the strip still.
  const still = useRef({ offscreen: true });
  const hold = useRef(() => {});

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

  useEffect(() => {
    if (!embla || !loops) return;
    const auto = embla.plugins().autoScroll;
    const set = (reason, on) => {
      still.current[reason] = on;
      if (Object.values(still.current).some(Boolean)) auto.stop();
      else auto.play();
    };
    hold.current = set;

    const root = embla.rootNode();
    const watcher = new IntersectionObserver(([entry]) => set("offscreen", !entry.isIntersecting));
    watcher.observe(root);
    const moving = () => set("moving", true);
    const settled = () => set("moving", false);
    // A fast swipe can outrun lazy loading, so the first touch fetches the rest.
    const loadAll = () => {
      embla.off("pointerDown", loadAll);
      root.querySelectorAll("img").forEach((img) => { img.loading = "eager"; });
    };
    embla.on("pointerDown", moving).on("pointerDown", loadAll).on("settle", settled).on("reInit", settled);
    return () => {
      watcher.disconnect();
      embla.off("pointerDown", moving).off("pointerDown", loadAll).off("settle", settled).off("reInit", settled);
      hold.current = () => {};
    };
  }, [embla, loops]);

  useEffect(() => { hold.current("paused", !playing); }, [embla, playing]);
  useEffect(() => { hold.current("viewing", !!selected); }, [embla, selected]);

  function move(direction) {
    if (!embla) return;
    hold.current("moving", true);
    if (direction < 0) embla.scrollPrev();
    else embla.scrollNext();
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
        className="overflow-hidden"
        onPointerEnter={(e) => { if (e.pointerType === "mouse") hold.current("hover", true); }}
        onPointerLeave={() => hold.current("hover", false)}
        onFocus={(e) => { if (e.target.matches(":focus-visible")) hold.current("focus", true); }}
        onBlur={() => hold.current("focus", false)}
      >
        <div className="flex touch-pan-y touch-pinch-zoom select-none">
          {items.map((item) => (
            <button
              key={item.image_url}
              type="button"
              onClick={() => setSelected(item)}
              className="relative ml-3 aspect-[4/5] w-[68vw] max-w-[320px] shrink-0 cursor-pointer overflow-hidden rounded-[24px] sm:ml-4"
              aria-label={`View larger: ${altFor(item)}${item.level ? `, ${item.level}` : ""}`}
            >
              {/* next/image so phones get a small WebP/AVIF thumbnail rather
                  than the full-size upload. The lightbox below keeps the
                  original. */}
              <Image
                src={galleryUrl(item.image_url)}
                alt={altFor(item)}
                fill
                loading="lazy"
                draggable={false}
                // A pasted-in URL from another host isn't on the allow-list
                // in next.config.js; show it as-is rather than erroring.
                unoptimized={!isSiteImage(item.image_url) && !isSupabaseUrl(galleryUrl(item.image_url))}
                sizes="(min-width: 471px) 320px, 68vw"
                className="object-cover"
              />
              {item.level && (
                <span className="absolute top-3 right-3 rounded-full bg-white px-3 py-1 text-[14px] leading-5 font-semibold text-maroon">
                  {item.level}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {items.length > 1 && (
        <div className="mt-5 flex justify-center gap-3">
          <RoundButton label="Previous photo" onClick={() => move(-1)} d="M15 5l-7 7 7 7" />
          {loops && (
            <RoundButton
              label={playing ? "Pause" : "Play"}
              onClick={() => setPlaying(!playing)}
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
