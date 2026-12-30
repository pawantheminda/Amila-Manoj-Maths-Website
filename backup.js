// The full backup: one .tar file with the database and every uploaded file, and putting it back.
// backup.json is the last file in it, with the size and fingerprint of each file, so a broken or half download is never used.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";

export const FOLDERS = ["slips", "files", "pictures", "work"];
const LIST = "backup.json", BLOCK = 512;
const GOOD_NAME = new RegExp(`^(site\\.db|backup\\.json|(${FOLDERS.join("|")})/[\\w-][\\w.-]{0,80})$`);
const gap = (size) => (BLOCK - (size % BLOCK)) % BLOCK;

const header = (name, size, seconds) => {
  const h = Buffer.alloc(BLOCK), octal = (value, at, length) => h.write(`${value.toString(8).padStart(length - 1, "0")}\0`, at, "latin1");
  h.write(name, 0, "latin1");
  octal(0o600, 100, 8); octal(0, 108, 8); octal(0, 116, 8); octal(size, 124, 12); octal(seconds, 136, 12);
  h.write("        0", 148, "latin1"); // spaces for the check number, and 0 for a normal file
  h.write("ustar\x0000", 257, "latin1");
  h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  return h;
};

// Sends the backup while it is made, so it needs little memory. The site keeps running.
export async function sendBackup(res, { db, dataDir, name, made }) {
  const copy = path.join(dataDir, `backup-${randomBytes(8).toString("hex")}.db`), seconds = Math.floor(Date.parse(made) / 1000);
  try {
    db.prepare("VACUUM INTO ?").run(copy);
    // Read at once after the database, so both are from the same moment
    const files = [{ name: "site.db", full: copy }, ...FOLDERS.flatMap((dir) => fs.readdirSync(path.join(dataDir, dir), { withFileTypes: true }).filter((f) => f.isFile() && GOOD_NAME.test(`${dir}/${f.name}`)).map((f) => ({ name: `${dir}/${f.name}`, full: path.join(dataDir, dir, f.name) })))]
      .map((f) => ({ ...f, size: fs.statSync(f.full).size, sha256: "0".repeat(64) }));
    const list = () => Buffer.from(JSON.stringify({ made, files: files.map(({ name, size, sha256 }) => ({ name, size, sha256 })) }));
    const listSize = list().length, total = [...files.map((f) => f.size), listSize].reduce((sum, size) => sum + BLOCK + size + gap(size), 2 * BLOCK);
    const parts = async function* () {
      for (const f of files) {
        yield header(f.name, f.size, seconds);
        const print = createHash("sha256");
        let sent = 0;
        if (f.size) for await (const part of fs.createReadStream(f.full, { end: f.size - 1 })) { print.update(part); sent += part.length; yield part; }
        if (sent !== f.size) throw new Error(`${f.name} changed while the backup was made.`);
        f.sha256 = print.digest("hex");
        yield Buffer.alloc(gap(f.size));
      }
      yield header(LIST, listSize, seconds);
      yield list();
      yield Buffer.alloc(gap(listSize) + 2 * BLOCK);
    };
    // With the length, the browser says so when a download did not finish
    res.writeHead(200, { "Content-Type": "application/x-tar", "Cache-Control": "no-store", "Content-Length": total, "Content-Disposition": `attachment; filename="${name}"` });
    await pipeline(Readable.from(parts(), { objectMode: false }), res);
  } catch (e) {
    if (e.code !== "ERR_STREAM_PREMATURE_CLOSE") throw e; // sir closed the page
  } finally {
    fs.rmSync(copy, { force: true });
  }
}

const readExactly = (fd, length) => {
  const out = Buffer.alloc(length);
  let have = 0;
  while (have < length) {
    const n = fs.readSync(fd, out, have, length - have);
    if (!n) throw new Error("The file ends too early. Download the backup again.");
    have += n;
  }
  return out;
};
const unpack = (archive, onto) => {
  const fd = fs.openSync(archive, "r"), found = new Map();
  try {
    for (;;) {
      const h = readExactly(fd, BLOCK);
      if (h.every((b) => b === 0)) break;
      const words = (at, length) => h.toString("latin1", at, at + length).split("\0")[0].trim();
      const name = words(0, 100), size = parseInt(words(124, 12), 8), sum = parseInt(words(148, 8), 8);
      h.fill(" ", 148, 156);
      if (h.reduce((a, b) => a + b, 0) !== sum || !Number.isSafeInteger(size)) throw new Error("This is not a full backup of this site, or it is damaged.");
      if (!GOOD_NAME.test(name) || found.has(name)) throw new Error("There is a file in it that does not belong to a backup of this site.");
      const print = createHash("sha256"), out = fs.openSync(path.join(onto, name), "wx", 0o600);
      try {
        for (let left = size; left > 0;) { const part = readExactly(fd, Math.min(left, 1 << 20)); fs.writeSync(out, part); print.update(part); left -= part.length; }
        fs.fsyncSync(out);
      } finally { fs.closeSync(out); }
      readExactly(fd, gap(size));
      found.set(name, `${size} ${print.digest("hex")}`);
    }
  } finally { fs.closeSync(fd); }
  if (!found.has(LIST)) throw new Error("The file is not complete. Download the backup again.");
  const { files } = JSON.parse(fs.readFileSync(path.join(onto, LIST), "utf8"));
  if (files.length !== found.size - 1 || !files.some((f) => f.name === "site.db") || files.some((f) => found.get(f.name) !== `${f.size} ${f.sha256}`)) throw new Error("A file in it is damaged. Download the backup again.");
  fs.rmSync(path.join(onto, LIST));
};
const checkDatabase = (file) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" || !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students'").get()) throw new Error("bad");
  } catch { throw new Error("The database in it is damaged, or is not from this site."); } finally { db.close(); }
};

// Moves the checked files into place, and the old ones into a before-restore folder. Nothing is deleted.
// If the computer stops in the middle, the next start goes on from the same place.
const swap = (dataDir, ready) => {
  const old = path.join(dataDir, ready.replace("restore-ready", "before-restore")), from = path.join(dataDir, ready);
  fs.mkdirSync(old, { recursive: true, mode: 0o700 });
  const putAway = (name) => { if (fs.existsSync(path.join(dataDir, name))) fs.renameSync(path.join(dataDir, name), path.join(old, name)); };
  if (fs.existsSync(path.join(from, "site.db"))) for (const name of ["site.db-wal", "site.db-shm"]) putAway(name);
  for (const name of fs.readdirSync(from)) {
    putAway(name);
    fs.renameSync(path.join(from, name), path.join(dataDir, name));
  }
  for (const name of ["restore.tar", "restore.db"]) fs.rmSync(path.join(dataDir, name), { force: true });
  fs.rmdirSync(from);
  return path.basename(old);
};

// Before the site opens its database: if there is a restore.tar (full backup) or restore.db (database only) in the data folder, it is put back.
// The whole file is checked first. A bad one changes nothing, and the site starts with the data it had.
export function restoreIfAsked(dataDir, log = console) {
  if (!fs.existsSync(dataDir)) return;
  const names = fs.readdirSync(dataDir), done = (old) => log.log(`The backup is back. The data from before it is kept in the folder ${old}.`);
  for (const name of names) if (/^backup-[0-9a-f]{16}\.db(-journal)?$/.test(name)) fs.rmSync(path.join(dataDir, name)); // left when the site stopped during a download
  const waiting = names.find((name) => name.startsWith("restore-ready-"));
  if (waiting) return done(swap(dataDir, waiting));
  const name = ["restore.tar", "restore.db"].find((n) => names.includes(n));
  if (!name) return;
  const work = path.join(dataDir, "restore-work"), given = path.join(dataDir, name);
  let ready;
  try {
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { mode: 0o700 });
    if (name === "restore.tar") {
      for (const dir of FOLDERS) fs.mkdirSync(path.join(work, dir), { mode: 0o700 });
      unpack(given, work);
    } else fs.copyFileSync(given, path.join(work, "site.db"));
    checkDatabase(path.join(work, "site.db"));
    ready = `restore-ready-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    fs.renameSync(work, path.join(dataDir, ready));
  } catch (e) {
    fs.rmSync(work, { recursive: true, force: true });
    fs.renameSync(given, path.join(dataDir, `failed-${name}`)); // so the next start does not try it again
    log.error(`The backup was NOT put back, and nothing was changed. ${e.message}`);
    return;
  }
  done(swap(dataDir, ready));
}
