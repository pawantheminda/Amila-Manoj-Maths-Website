// Sample albums for Our Students, to see how the page looks before there are real photos. Only for this computer: online they are refused and hidden.
//   npm run samples:add     downloads the free Pexels photos below and adds the albums
//   npm run samples:remove  deletes these albums and their photos, and nothing that sir added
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
// The site's own database and photo check, without opening it to visitors. All changes are made, or none.
const change = async (env, createApp, work) => {
  const app = createApp(env), { db } = app.albumTools;
  try {
    db.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
    try { const result = work(app.albumTools); db.exec("COMMIT"); return result; } catch (e) { db.exec("ROLLBACK"); throw e; }
  } finally { await new Promise((done) => app.close(done)); }
};

export async function addSamples(env, createApp, get = fetch) {
  if (!onThisComputer(env)) throw new Error("Sample albums are only for your own computer. SITE_URL is an online address, so nothing was added.");
  const file = fileOf(env);
  const download = async (id, width) => {
    const res = await get(address(id, width), { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!res?.ok) throw new Error(`Photo ${id} did not download. Check your internet and try again. Nothing was added.`);
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  };
  const count = (db) => (db.prepare("SELECT 1 FROM pragma_table_info('albums') WHERE name = 'sample'").get() ? db.prepare("SELECT COUNT(*) AS n FROM albums WHERE sample = 1").get().n : 0);
  const now = new DatabaseSync(file, { readOnly: true });
  try { if (count(now)) return { added: 0 }; } finally { now.close(); }
  // All photos first, so a bad connection changes nothing. Two sizes, as sir's page makes them.
  const albums = await Promise.all(SAMPLES.map(async (a) => ({ ...a, photos: await Promise.all(a.photos.map((id) => Promise.all([download(id, 1600), download(id, 480)]))) })));
  const copy = backup(file);
  return change(env, createApp, ({ db, photoFrom }) => {
    if (count(db)) return { added: 0 };
    for (const a of albums) {
      // After sir's own albums, and without a date, because there was no event
      const id = db.prepare("INSERT INTO albums (title, date, shown, sample, place) VALUES (?, '', 1, 1, (SELECT COALESCE(MAX(place), 0) + 1 FROM albums))").run(a.title).lastInsertRowid;
      a.photos.forEach((sizes, i) => {
        const [big, small] = sizes.map(photoFrom);
        db.prepare("INSERT INTO web_photos (album, name, type, data, small, place, sample) VALUES (?, ?, ?, ?, ?, ?, 1)").run(id, randomBytes(16).toString("hex"), big.type, big.data, small.data, i + 1);
      });
    }
    return { added: albums.length, copy };
  });
}

export async function removeSamples(env, createApp) {
  fileOf(env);
  return change(env, createApp, ({ db }) => {
    const all = db.prepare("SELECT COUNT(*) AS n FROM albums WHERE sample = 1").get().n;
    db.exec("DELETE FROM web_photos WHERE sample = 1");
    db.exec("DELETE FROM albums WHERE sample = 1 AND id NOT IN (SELECT album FROM web_photos WHERE album IS NOT NULL)");
    // Sir added own photos to a sample album: it stays with them as a normal album, hidden until sir gives it a real title
    const kept = db.prepare("UPDATE albums SET sample = 0, shown = 0 WHERE sample = 1").run().changes;
    return { removed: all - kept, kept };
  });
}

export async function samplesCommand(name, env, createApp) {
  if (name === "samples-add") {
    const { added, copy } = await addSamples(env, createApp);
    return added ? `Backup: ${copy}\n${added} sample albums added. See them on /students.html. To delete them: npm run samples:remove` : "The sample albums are already there. Nothing was changed.";
  }
  const { removed, kept } = await removeSamples(env, createApp);
  return `${removed} sample albums deleted.${kept ? ` ${kept} kept, because you added your own photos to it. It is hidden now. Give it a new title on /admin.` : ""}`;
}
