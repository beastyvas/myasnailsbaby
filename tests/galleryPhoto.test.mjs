/** Adding, changing and deleting Mya's photos. Storage and the table are faked. */
import { register } from "node:module";
register(new URL("./helpers/loader.mjs", import.meta.url).href);

const { photoPath, saveGalleryPhoto, deleteGalleryPhoto } = await import("../utils/galleryPhoto.js");
import { suite } from "./helpers/harness.mjs";

const { ok, eq, same, done } = suite("galleryPhoto");

function fake({ uploadError = null, dbError = null } = {}) {
  const log = [];
  const from = () => {
    let what;
    const q = {
      insert: (row) => { what = ["insert", row]; return q; },
      update: (row) => { what = ["update", row]; return q; },
      delete: () => { what = ["delete"]; return q; },
      eq: (_, id) => { what.push(id); return q; },
      select: () => q,
      single: async () => { log.push(what); return { data: dbError ? null : { id: "1", ...what[1] }, error: dbError }; },
    };
    return q;
  };
  const storage = { from: () => ({
    upload: async (path) => { log.push(["upload", path]); return { error: uploadError }; },
    remove: async (paths) => { log.push(["remove", ...paths]); return { error: null }; },
  }) };
  return { log, from, storage };
}
const steps = (db) => db.log.map((l) => l[0]).join(" ");
const threw = async (p) => p.then(() => false, () => true);
const blob = {};
const values = { caption: " Pink set ", level: "Level 2" };

eq("description is safe in a file name", photoPath("nails", "Pink / French #1?", 5), "nails/pink-french-1-5.jpg");
eq("emoji-only description still gets a name", photoPath("nails", "💅", 5), "nails/photo-5.jpg");
ok("a long one doesn't end in a dash", !/--/.test(photoPath("nails", "a".repeat(59) + " b", 5)));

let db = fake();
await saveGalleryPhoto(db, { ...values, blob });
eq("add: file, then row", steps(db), "upload insert");
same("row is right", db.log[1][1], { caption: "Pink set", level: "Level 2", image_url: db.log[0][1] });

db = fake();
await saveGalleryPhoto(db, { ...values, level: "", item: { id: "7", image_url: "nails/a.jpg" }, blob: null });
eq("words only: the photo isn't touched", steps(db), "update");
same("no level saves as empty", db.log[0], ["update", { caption: "Pink set", level: null }, "7"]);

db = fake();
await saveGalleryPhoto(db, { ...values, item: { id: "7", image_url: "nails/a.jpg" }, blob });
eq("new crop: old file goes last", steps(db), "upload update remove");
eq("and it's the old one", db.log[2][1], "nails/a.jpg");

db = fake();
await saveGalleryPhoto(db, { ...values, item: { id: "7", image_url: "/images/gallery/argyle.jpg" }, blob });
eq("photos that ship with the site aren't in Storage", steps(db), "upload update");

db = fake({ uploadError: new Error("no") });
ok("failed upload says so", await threw(saveGalleryPhoto(db, { ...values, item: { id: "7", image_url: "nails/a.jpg" }, blob })));
eq("and changes nothing", steps(db), "upload");

db = fake({ dbError: new Error("no") });
ok("failed save says so", await threw(saveGalleryPhoto(db, { ...values, item: { id: "7", image_url: "nails/a.jpg" }, blob })));
eq("only the new file is cleaned up", db.log.at(-1)[1], db.log[0][1]);

db = fake();
await deleteGalleryPhoto(db, { id: "7", image_url: "nails/a.jpg" });
eq("delete: row, then file", steps(db), "delete remove");
db = fake({ dbError: new Error("no") });
ok("failed delete says so", await threw(deleteGalleryPhoto(db, { id: "7", image_url: "nails/a.jpg" })));
eq("and keeps the file", steps(db), "delete");

done();
