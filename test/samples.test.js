// The sample albums of Our Students (samples.js). Nothing is downloaded here: the photos are a stand-in.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server.js";
import { onThisComputer } from "../hosting.js";
import { addSamples, removeSamples, SAMPLES } from "../samples.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "samples-")), PASS = "a-long-password", open = [], log = { log() {}, error() {} };
after(async () => { for (const s of open) { s.closeAllConnections(); await new Promise((r) => s.close(r)); } fs.rmSync(dir, { recursive: true, force: true }); });
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 12]), Buffer.from("GPS secret"), Buffer.from([0xff, 0xdb, 0, 3, 1, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x55, 0xff, 0xd9])]);
const site = async (name, SITE_URL = "http://localhost:3000") => {
  const env = { SITE_URL, ADMIN_PASSWORD: PASS, DATA_DIR: path.join(dir, name) }, app = createApp(env, { log });
  open.push(app);
  const at = await new Promise((r) => app.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${app.address().port}`)));
  const send = async (p, v, cookie = "") => { const res = await fetch(at + p, { method: v ? "POST" : "GET", headers: { "Content-Type": "application/json", Cookie: cookie }, body: v && JSON.stringify(v) }); return { status: res.status, value: await res.json().catch(() => null), cookie: res.headers.getSetCookie()[0]?.split(";")[0] || "" }; };
  const sir = (await send("/api/login", { user: "sir", password: PASS })).cookie, albums = async () => (await send("/api/albums")).value.albums;
  const album = async (title) => { const { id } = (await send("/api/admin/album", { title, date: "2026-04-10", shown: true }, sir)).value; await photo(id); return id; };
  const photo = async (id) => (await send("/api/admin/web-photo", { album: id, photo: JPG.toString("base64"), small: JPG.toString("base64") }, sir)).value.name;
  return { env, send, sir, albums, album, photo };
};
const asked = [], get = async (url) => { asked.push(url); return new Response(JPG); };
const backups = (env) => { const at = path.join(env.DATA_DIR, "backups"); return fs.existsSync(at) ? fs.readdirSync(at) : []; };

test("samples: added once after a backup, and removed without touching anything sir added", async () => {
  const s = await site("here"), mine = await s.album("Prize day"), before = await s.albums();
  const first = await addSamples(s.env, createApp, get);
  assert.equal(first.added, 3);
  const old = new DatabaseSync(first.copy, { readOnly: true });
  assert.equal(old.prepare("SELECT COUNT(*) AS n FROM albums").get().n, 1, "the backup is from before the samples");
  old.close();
  const list = await s.albums();
  assert.deepEqual(list.map((a) => [a.title, a.date, a.sample, a.photos.length]), [["Prize day", "2026-04-10", false, 1], ...SAMPLES.map((a) => [a.title, "", true, a.photos.length])]);
  assert.ok(asked.length === 16 && asked.every((u) => /^https:\/\/images\.pexels\.com\/photos\/(\d+)\/pexels-photo-\1\.jpeg\?auto=compress&cs=tinysrgb&w=(1600|480)$/.test(u)));
  assert.equal((await s.send(`/api/photo?name=${list[1].photos[0]}`)).status, 200);
  assert.equal((await addSamples(s.env, createApp, get)).added, 0);
  assert.deepEqual([asked.length, backups(s.env).length, (await s.albums()).length], [16, 1, 4], "a second time changes nothing");
  // Sir puts an own photo in a sample album: that photo stays
  const own = await s.photo(list[2].id);
  assert.deepEqual(await removeSamples(s.env, createApp), { removed: 2, kept: 1 });
  assert.deepEqual(await s.albums(), before);
  const left = (await s.send("/api/admin/website", null, s.sir)).value.albums;
  assert.deepEqual(left.map((a) => [a.id, a.shown, a.sample, a.photos.length]), [[mine, true, false, 1], [list[2].id, false, false, 1]]);
  assert.equal(left[1].photos[0].name, own);
  assert.deepEqual(await removeSamples(s.env, createApp), { removed: 0, kept: 0 });
});
test("samples: a photo that does not download changes nothing", async () => {
  const s = await site("offline");
  for (const bad of [async () => { throw new Error("no internet"); }, async (u) => (u.includes("225025") ? new Response("", { status: 404 }) : new Response(JPG))]) await assert.rejects(addSamples(s.env, createApp, bad), /did not download.*Nothing was added/);
  await assert.rejects(addSamples(s.env, createApp, async () => new Response("<html>")), /JPG or PNG/);
  assert.deepEqual([await s.albums(), (await s.send("/api/admin/website", null, s.sir)).value.albums], [[], []]);
});
test("samples: never online. The add command is refused, and samples that came with a backup stay hidden", async () => {
  for (const SITE_URL of [undefined, "", "http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000/"]) assert.equal(onThisComputer({ SITE_URL }), true, SITE_URL);
  for (const SITE_URL of ["https://amilamanoj.lk", "amilamanoj.lk", "http://192.168.1.5:3000", "http://localhost.evil.lk", "https://localhost@evil.lk"]) assert.equal(onThisComputer({ SITE_URL }), false, SITE_URL);
  assert.equal(onThisComputer({ SITE_URL: "http://localhost:3000", RAILWAY_PROJECT_ID: "p" }), false);
  const here = await site("moved"), real = await here.album("Prize day");
  await addSamples(here.env, createApp, get);
  const names = (await here.albums()).flatMap((a) => (a.sample ? a.photos : []));
  const online = await site("moved", "https://amilamanoj.lk"), count = asked.length;
  assert.deepEqual((await online.albums()).map((a) => a.id), [real]);
  for (const name of names) assert.equal((await online.send(`/api/photo?name=${name}`)).status, 404);
  await assert.rejects(addSamples(online.env, createApp, get), /only for your own computer/);
  assert.equal(asked.length, count, "nothing is downloaded");
  assert.deepEqual(await removeSamples(online.env, createApp), { removed: 3, kept: 0 });
});
