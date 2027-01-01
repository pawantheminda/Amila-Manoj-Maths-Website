// Sample albums for Our Students and sample words for Why Us, to see how the pages look before sir fills them in. Only for this computer: online they are refused and hidden.
//   npm run samples:add     downloads the free Pexels photos below and adds the albums, and the words for what is empty on Why Us
//   npm run samples:remove  deletes these albums, their photos and the sample words, and nothing that sir added
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { dataFolder, onThisComputer } from "./hosting.js";

export const SAMPLES = [
  { title: "Sample: In the classroom", photos: [12716111, 3986613, 36488453] },
  { title: "Sample: Avurudu celebration", photos: [35925039, 9743110] },
  { title: "Sample: Year-end party", photos: [796606, 3905885, 225025] }
];
// Clearly not real. photo is a drawn outline of a person, in pages.js.
export const WHY_SAMPLES = { degree: "[Degree]", university: "[University]", startYear: "[Year]", students: "[Number]", message: "[A short message from sir]", photo: "outline" };
const WHY_ROW = "sample why"; // a row of its own in settings, so what sir saves is never touched
const address = (id, width) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${width}`;
const fileOf = (env) => {
  const file = path.join(dataFolder(env), "site.db");
  if (!fs.existsSync(file)) throw new Error("There is no database yet. Start the site once with npm start.");
  return file;
};
// A whole copy of the database, made while the site runs, and checked
const backup = (file) => {
  const folder = path.join(path.dirname(file), "backups"), copy = path.join(folder, `before-samples-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try { db.exec("PRAGMA busy_timeout = 5000"); db.prepare("VACUUM INTO ?").run(copy); } finally { db.close(); }
  const check = new DatabaseSync(copy, { readOnly: true });
  try { if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("The backup did not work, so nothing was changed."); } finally { check.close(); }
  return copy;
};
// The site's own database and photo check, without opening it to visitors
const withSite = async (env, createApp, work) => {
  const app = createApp(env);
  try { app.sampleTools.db.exec("PRAGMA busy_timeout = 5000"); return await work(app.sampleTools); } finally { await new Promise((done) => app.close(done)); }
};
// All changes are made, or none
const change = (db, work) => {
  db.exec("BEGIN IMMEDIATE");
  try { const result = work(); db.exec("COMMIT"); return result; } catch (e) { db.exec("ROLLBACK"); throw e; }
};

// added is the number of albums, and words the number of sample parts on Why Us. Samples that are already there stay as they are.
export async function addSamples(env, createApp, get = fetch) {
  if (!onThisComputer(env)) throw new Error("Samples are only for your own computer. SITE_URL is an online address, so nothing was added.");
  const file = fileOf(env);
  const download = async (id, width) => {
    const res = await get(address(id, width), { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!res?.ok) throw new Error(`Photo ${id} did not download. Check your internet and try again. Nothing was added.`);
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  };
  return withSite(env, createApp, async ({ db, photoFrom, details }) => {
    const noAlbums = () => !db.prepare("SELECT 1 FROM albums WHERE sample = 1").get();
    const emptyWords = () => { const d = details(); return db.prepare("SELECT 1 FROM settings WHERE name = ?").get(WHY_ROW) ? [] : Object.entries(WHY_SAMPLES).filter(([name]) => !d[name]); };
    if (!noAlbums() && !emptyWords().length) return { added: 0, words: 0 };
    // All photos first, so a bad connection changes nothing. Two sizes, as sir's page makes them.
    const albums = noAlbums() ? await Promise.all(SAMPLES.map(async (a) => ({ ...a, photos: await Promise.all(a.photos.map((id) => Promise.all([download(id, 1600), download(id, 480)]))) }))) : [];
    const copy = backup(file);
    return change(db, () => {
      const words = emptyWords(), fresh = noAlbums() ? albums : [];
      if (words.length) db.prepare("INSERT INTO settings VALUES (?, ?)").run(WHY_ROW, JSON.stringify({ samples: Object.fromEntries(words) }));
      for (const a of fresh) {
        // After sir's own albums, and without a date, because there was no event
        const id = db.prepare("INSERT INTO albums (title, date, shown, sample, place) VALUES (?, '', 1, 1, (SELECT COALESCE(MAX(place), 0) + 1 FROM albums))").run(a.title).lastInsertRowid;
        a.photos.forEach((sizes, i) => {
          const [big, small] = sizes.map(photoFrom);
          db.prepare("INSERT INTO web_photos (album, name, type, data, small, place, sample) VALUES (?, ?, ?, ?, ?, ?, 1)").run(id, randomBytes(16).toString("hex"), big.type, big.data, small.data, i + 1);
        });
      }
      return { added: fresh.length, words: words.length, copy };
    });
  });
}

export async function removeSamples(env, createApp) {
  fileOf(env);
  return withSite(env, createApp, ({ db }) => change(db, () => {
    const all = db.prepare("SELECT COUNT(*) AS n FROM albums WHERE sample = 1").get().n;
    db.exec("DELETE FROM web_photos WHERE sample = 1");
    db.exec("DELETE FROM albums WHERE sample = 1 AND id NOT IN (SELECT album FROM web_photos WHERE album IS NOT NULL)");
    // Sir added own photos to a sample album: it stays with them as a normal album, hidden until sir gives it a real title
    const kept = db.prepare("UPDATE albums SET sample = 0, shown = 0 WHERE sample = 1").run().changes;
    const words = db.prepare("DELETE FROM settings WHERE name = ?").run(WHY_ROW).changes;
    return { removed: all - kept, kept, words };
  }));
}

export async function samplesCommand(name, env, createApp) {
  if (name === "samples-add") {
    const { added, words, copy } = await addSamples(env, createApp);
    if (!copy) return "The samples are already there. Nothing was changed.";
    return [`Backup: ${copy}`, added && `${added} sample albums added. See them on /students.html`, words && `${words} sample parts added to Why Us. See them on /why.html`, "To delete the samples: npm run samples:remove"].filter(Boolean).join("\n");
  }
  const { removed, kept, words } = await removeSamples(env, createApp);
  return `${removed} sample albums deleted.${words ? " The samples on Why Us are deleted." : ""}${kept ? ` ${kept} kept, because you added your own photos to it. It is hidden now. Give it a new title on /admin.` : ""}`;
}
