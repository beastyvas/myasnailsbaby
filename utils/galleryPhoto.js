/** Saving Mya's own photos: the gallery and her profile picture. */
import { isSiteImage } from "./storage.js";

/** Every place these photos show on the site is 4:5, so that's the crop. */
export const PHOTO_ASPECT = 4 / 5;
const MAX_WIDTH = 1200;

/** A new name every time. Reusing one would leave browsers showing the old
 *  photo. The description is only slugged in: a raw "/" or "#" in a path
 *  makes a URL that won't load. */
export function photoPath(folder, caption, now = Date.now()) {
  const slug = String(caption ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") || "photo";
  return `${folder}/${slug}-${now}.jpg`;
}

/** Cut `area` (in the photo's own pixels) out of `src`. Browser only. */
export async function cropToJpeg(src, area) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const width = Math.max(1, Math.round(Math.min(MAX_WIDTH, area.width)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round(width / PHOTO_ASPECT);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not crop that photo"))), "image/jpeg", 0.88));
}

export async function uploadPhoto(supabase, path, blob) {
  const { error } = await supabase.storage.from("gallery").upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

/** Tidying up. The photo is already off the site by now, so a file that
 *  won't delete isn't worth stopping her for. */
export async function removePhotoFile(supabase, path) {
  if (!path || isSiteImage(path)) return;
  const { error } = await supabase.storage.from("gallery").remove([path]);
  if (error) console.error("Old photo file not deleted:", error.message);
}

/** Add a photo (no `item`) or change one. `blob` is only there when the
 *  picture itself changed. The old file goes last, so a failure part way
 *  leaves the site showing what it did before. Returns the saved row. */
export async function saveGalleryPhoto(supabase, { item, caption, level, blob }) {
  const row = { caption: caption.trim(), level: level || null };
  if (blob) row.image_url = await uploadPhoto(supabase, photoPath("nails", caption), blob);

  const table = supabase.from("gallery");
  // .single() so a change that touched nothing counts as a failure.
  const { data, error } = await (item ? table.update(row).eq("id", item.id) : table.insert(row)).select().single();
  if (error) {
    await removePhotoFile(supabase, row.image_url);
    throw error;
  }
  if (item && blob) await removePhotoFile(supabase, item.image_url);
  return data;
}

export async function deleteGalleryPhoto(supabase, item) {
  const { error } = await supabase.from("gallery").delete().eq("id", item.id).select().single();
  if (error) throw error;
  await removePhotoFile(supabase, item.image_url);
}
