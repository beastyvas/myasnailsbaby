"use client";

import { useEffect, useState } from "react";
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
 * `items` is [{ image_url, caption }], newest first. Six show, and a button
 * opens the rest. With an odd number the first photo is double width on a
 * phone, so the grid has no gap.
 */
const FIRST = 6;
const isSupabaseUrl = (url) => /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(url);

export default function NailGallery({ items = [], children }) {
  const [selected, setSelected] = useState(null);
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, FIRST);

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

  if (!items.length) return null;

  /** Captions are Mya's own words and make the best alt text. The fallback is
   *  plain and true rather than a keyword list — a stuffed alt attribute is a
   *  spam signal, and it's read aloud to anyone using a screen reader. */
  const altFor = (item) =>
    item.caption?.trim() ? item.caption.trim() : "Custom nail set by Mya in Henderson, NV";

  return (
    <section id="gallery" className="bg-blush px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-[1000px]">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="font-gabarito text-[34px] leading-[38px] font-semibold tracking-[-0.02em] sm:text-[44px] sm:leading-[46px]">
            Gallery
          </h2>
          {children}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {shown.map((item, i) => (
            <button
              key={item.image_url}
              type="button"
              onClick={() => setSelected(item)}
              className={`group relative block aspect-square w-full cursor-pointer overflow-hidden rounded-[20px] ${
                i === 0 && shown.length % 2 ? "col-span-2 sm:col-span-1" : ""
              }`}
              aria-label={`View larger: ${altFor(item)}`}
            >
              {/* next/image so phones get a small WebP/AVIF thumbnail rather
                  than the full-size upload. The lightbox below keeps the
                  original. */}
              <Image
                src={galleryUrl(item.image_url)}
                alt={altFor(item)}
                fill
                loading="lazy"
                // A pasted-in URL from another host isn't on the allow-list
                // in next.config.js; show it as-is rather than erroring.
                unoptimized={!isSiteImage(item.image_url) && !isSupabaseUrl(galleryUrl(item.image_url))}
                sizes={i === 0 ? "(min-width: 640px) 330px, 100vw" : "(min-width: 640px) 330px, 50vw"}
                className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </button>
          ))}
        </div>

        {items.length > shown.length && (
          <button type="button" onClick={() => setOpen(true)}
            className="mt-4 flex h-14 w-full cursor-pointer items-center justify-center rounded-[14px] border border-maroon text-[18px] font-semibold text-maroon hover:bg-tint sm:mx-auto sm:mt-6 sm:max-w-[320px]">
            Show more
          </button>
        )}
      </div>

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
