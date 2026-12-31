import { useCallback, useEffect, useRef, useState } from "react";
import Cropper from "react-easy-crop";
import { downscaleToJpegDataUrl } from "@/utils/downscale";
import { GALLERY_LEVELS } from "@/utils/galleryLevels";
import { cropToJpeg, PHOTO_ASPECT } from "@/utils/galleryPhoto";

const BAD_PHOTO = "That photo won’t open here. Try a different one, or add it from your phone.";
const MAX_ZOOM = 4;

/**
 * Crop, swap or relabel one photo.
 *
 * Open it with `file` (one she just picked) or `src` (one already saved).
 * `details` adds the description and level. `onSave` gets
 * { blob, caption, level }, with `blob` null when the picture didn't change,
 * and should throw if it didn't save.
 */
export default function PhotoEditor({ title, file, src, details, caption: startCaption = "", level: startLevel = "", onSave, onDelete, onClose, inputCls, labelCls, btnPrimary, btnSecondary }) {
  const dialog = useRef(null);
  const latest = useRef(0);
  const [photo, setPhoto] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [photoChanged, setPhotoChanged] = useState(!!file);
  const [caption, setCaption] = useState(startCaption);
  const [level, setLevel] = useState(startLevel || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const show = useCallback(async (getBlob, isNew) => {
    const id = ++latest.current;
    setError("");
    try {
      const url = await downscaleToJpegDataUrl(await getBlob(), { maxEdge: 2400, quality: 0.92 });
      if (id !== latest.current) return;
      setArea(null);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setPhoto(url);
      if (isNew) setPhotoChanged(true);
    } catch {
      if (id === latest.current) setError(BAD_PHOTO);
    }
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (!el.open) el.showModal();
    // Fetched, not used as an <img>, so the crop is allowed to read it.
    show(file ? async () => file : async () => {
      const r = await fetch(src);
      if (!r.ok) throw new Error(`photo ${r.status}`);
      return r.blob();
    }, !!file);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { latest.current++; document.body.style.overflow = overflow; };
  }, [file, src, show]);

  const changed = photoChanged || caption !== startCaption || level !== (startLevel || "");
  const ready = !busy && changed && (!photoChanged || (photo && area)) && (!details || caption.trim());

  const close = () => {
    if (busy || (changed && !confirm("Close without saving?"))) return;
    onClose();
  };

  const run = async (job, message) => {
    setBusy(true);
    setError("");
    try {
      await job();
      onClose();
    } catch (e) {
      console.error(e);
      setError(message);
      setBusy(false);
    }
  };
  const save = () => run(async () => onSave({ blob: photoChanged ? await cropToJpeg(photo, area) : null, caption, level }), "That didn’t save. Please try again.");
  const remove = () => {
    if (confirm("Delete this photo? It comes off your site right away.")) run(onDelete, "That didn’t delete. Please try again.");
  };

  return (
    <dialog
      ref={dialog} aria-labelledby="photo-editor-title"
      onCancel={(e) => { e.preventDefault(); close(); }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-white text-stone-900 backdrop:bg-stone-900/60 sm:m-auto sm:h-auto sm:max-h-[94dvh] sm:max-w-lg"
    >
      <form className="flex h-full flex-col sm:max-h-[94dvh]" onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
        <div className="flex items-center justify-between border-b border-stone-200 py-2 pl-5 pr-2">
          <h2 id="photo-editor-title" className="text-lg font-bold" style={{ fontFamily: "Georgia, serif" }}>{title}</h2>
          <button type="button" onClick={close} disabled={busy} className="min-h-11 px-3 text-sm font-medium text-stone-600 hover:text-stone-900">Cancel</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative h-[44dvh] min-h-64 bg-stone-900">
            {photo ? (
              <Cropper
                image={photo} crop={crop} zoom={zoom} aspect={PHOTO_ASPECT} maxZoom={MAX_ZOOM} showGrid={false}
                onCropChange={setCrop} onZoomChange={setZoom}
                onCropComplete={(_, pixels) => setArea(pixels)}
                onInteractionStart={() => setPhotoChanged(true)}
                onWheelRequest={() => { setPhotoChanged(true); return true; }}
              />
            ) : !error && <p className="flex h-full items-center justify-center text-sm text-stone-300">Loading photo…</p>}
          </div>

          <div className="space-y-5 p-5">
            <div>
              <div className="flex items-center gap-4">
                <label htmlFor="photo-zoom" className="text-sm font-medium">Zoom</label>
                <input
                  id="photo-zoom" type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!photo || busy}
                  onChange={(e) => { setPhotoChanged(true); setZoom(Number(e.target.value)); }}
                  className="h-11 flex-1 accent-rose-800"
                />
              </div>
              <p className="text-sm text-stone-500">Drag the photo to move it. Pinch or slide to zoom.</p>
            </div>
            <label className={`${btnSecondary} flex min-h-11 cursor-pointer items-center justify-center focus-within:outline-2 focus-within:outline-rose-800`}>
              Use a different photo
              <input
                type="file" accept="image/*" disabled={busy} className="sr-only"
                onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) show(async () => f, true); }}
              />
            </label>

            {details && (
              <>
                <div>
                  <label className={labelCls} htmlFor="photo-caption">Describe this set</label>
                  {/* The photo's alt text on the site: read aloud by screen
                      readers, and how Google knows what it shows. */}
                  <input id="photo-caption" type="text" value={caption} onChange={(e) => setCaption(e.target.value)}
                    placeholder="Almond nails with chrome French tips" className={`${inputCls} text-base!`} />
                  <p className="mt-1.5 text-sm text-stone-500">Shape, color and style. This helps people find you on Google.</p>
                </div>
                <div>
                  <label className={labelCls} htmlFor="photo-level">Level</label>
                  <select id="photo-level" value={level} onChange={(e) => setLevel(e.target.value)} className={`${inputCls} text-base!`}>
                    <option value="">No tag</option>
                    {GALLERY_LEVELS.map((l) => <option key={l}>{l}</option>)}
                  </select>
                </div>
              </>
            )}
            {onDelete && (
              <button type="button" onClick={remove} disabled={busy} className="min-h-11 text-sm font-medium text-red-700 underline">Delete this photo</button>
            )}
          </div>
        </div>

        <div className="border-t border-stone-200 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-3 text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={!ready} className={`w-full ${btnPrimary}`}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
