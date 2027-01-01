// What the site needs online: settings, the volume, visitors' addresses, health, stopping, and the full backup. Only test data in a temporary folder.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createApp } from "../server.js";
import { checkSettings, dataFolder, mainAddress, shutDown, visitorAddress } from "../hosting.js";
import { restoreIfAsked } from "../backup.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hosting-")), PASS = "green-lamp-river-42", quiet = { log() {}, error() {} }, open = [];
const volume = (name) => { const v = path.join(dir, name); fs.mkdirSync(v, { recursive: true }); return v; };
const online = (name, more = {}) => ({ RAILWAY_PROJECT_ID: "p", RAILWAY_VOLUME_MOUNT_PATH: volume(name), SITE_URL: "https://amilamanoj.lk", ADMIN_PASSWORD: PASS, ...more });
const start = async (env) => {
  const site = createApp(env, { log: quiet });
  open.push(site);
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${site.address().port}`;
  const send = (p, v, headers = {}) => fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(v) });
  const login = async (user = "sir", password = PASS, headers = {}) => (await send("/api/login", { user, password }, headers)).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const read = (p, Cookie = "") => fetch(at + p, { headers: { Cookie } });
  return { site, at, send, login, read };
};
const stop = async (site) => { await shutDown(site, 200); };
after(async () => { for (const s of open) if (s.listening) await stop(s); fs.rmSync(dir, { recursive: true, force: true }); });

test("settings: at home nothing is checked, online each wrong one is named and no secret is shown", () => {
  const all = (env) => checkSettings(env).problems.join("\n");
  for (const SITE_URL of [undefined, "http://localhost:3000", "http://192.168.1.5:3000"]) assert.deepEqual(checkSettings({ SITE_URL, ADMIN_PASSWORD: "x" }), { online: false, problems: [], notes: [] });
  assert.equal(all(online("s")), "");
  assert.equal(all({ SITE_URL: "https://amilamanoj.lk", ADMIN_PASSWORD: PASS }), "", "another host than Railway");
  const empty = all({ RAILWAY_PROJECT_ID: "p" });
  for (const word of [/SITE_URL is missing/, /ADMIN_PASSWORD is missing/, /no volume/]) assert.match(empty, word);
  for (const SITE_URL of ["http://amilamanoj.lk", "amilamanoj.lk", "https://amilamanoj.lk/home", "https://localhost", "http://localhost:3000", "https://192.168.1.5"]) assert.match(all(online("s", { SITE_URL })), /SITE_URL is not right/, SITE_URL);
  assert.equal(all(online("s", { SITE_URL: "https://amilamanoj.lk/" })), "");
  for (const ADMIN_PASSWORD of ["short-7", "elevenchars", "123456789012", "aaaaaaaaaaaaaa", "amilamanoj2026", "Amila.Manoj.Maths", "password2026!!", "AdminAdmin1234", "abcdefghijklmn"]) {
    assert.match(all(online("s", { ADMIN_PASSWORD })), /ADMIN_PASSWORD is too weak/, ADMIN_PASSWORD);
    assert.ok(!all(online("s", { ADMIN_PASSWORD })).includes(ADMIN_PASSWORD));
  }
  assert.match(all(online("s", { DATA_DIR: path.join(dir, "elsewhere") })), /outside the volume/);
  assert.equal(all(online("s", { DATA_DIR: path.join(dir, "s", "inside") })), "");
  assert.match(all(online("s", { PAYMENTS_LK_SECRET_KEY: "sk_live_hidden" })), /WEBHOOK_SECRET is missing/);
  assert.match(all(online("s", { PAYMENTS_LK_SECRET_KEY: "hidden" })), /PAYMENTS_LK_SECRET_KEY is not right/);
  assert.equal(dataFolder(online("s")), path.join(dir, "s"), "the volume is used by itself");
});

// Runs the real server.js. The script sends itself the signal, because Windows cannot send one to another program.
const run = (env, signal) => new Promise((done) => {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RAILWAY_|SITE_URL|ADMIN_|PAYMENTS_|DATA_DIR|PORT|TRUST_PROXY|NODE_TEST)/.test(k)));
  const child = spawn(process.execPath, [...(signal ? ["--import", `data:text/javascript,process.stdin.once("data",()=>process.emit("${signal}"))`] : []), "server.js"], { cwd: ROOT, env: { ...clean, ...env } });
  let text = "";
  const limit = setTimeout(() => child.kill(), 20_000);
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => {
    text += d;
    if (signal && /Website running/.test(String(d))) (async () => { child.health = (await fetch(`http://127.0.0.1:${env.PORT}/health`)).status; child.stdin.write("x"); })();
  });
  child.on("close", (code) => { clearTimeout(limit); done({ code, text, health: child.health }); });
});
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });

test("start: refused with a clear message online, and the data folder is not touched", async () => {
  const env = online("refused", { ADMIN_PASSWORD: "amila-secret1", SITE_URL: "" }), { code, text } = await run({ ...env, PORT: String(await freePort()) });
  assert.equal(code, 1);
  assert.match(text, /The site did not start\. Fix these 2 settings first \(see HOSTING\.md\):\n {2}1\. SITE_URL is missing[^\n]*\n {2}2\. ADMIN_PASSWORD is too weak/);
  assert.doesNotMatch(text, /amila-secret1/);
  assert.deepEqual(fs.readdirSync(env.RAILWAY_VOLUME_MOUNT_PATH), []);
});
test("start and stop: the host's port and volume are used, and SIGTERM closes the database", async () => {
  const env = online("signal"), { code, text, health } = await run({ ...env, PORT: String(await freePort()) }, "SIGTERM");
  assert.deepEqual([code, health], [0, 200], text);
  assert.match(text, /Card payment is off[\s\S]*Website running at https:\/\/amilamanoj\.lk[\s\S]*Stopped cleanly\./);
  assert.ok(fs.existsSync(path.join(env.RAILWAY_VOLUME_MOUNT_PATH, "site.db")));
  assert.ok(!fs.existsSync(path.join(env.RAILWAY_VOLUME_MOUNT_PATH, "site.db-wal")), "the database was closed");
});
test("stopping: a visit that is running finishes, and new ones are not taken", async () => {
  const s = await start(online("finish")), body = JSON.stringify({ user: "sir", password: PASS });
  const answer = new Promise((done, fail) => {
    const req = http.request(`${s.at}/api/login`, { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": body.length } }, (res) => { res.resume(); done(res.statusCode); }).on("error", fail);
    req.write(body.slice(0, 5));
    setTimeout(() => { s.closed = shutDown(s.site, 5000); setTimeout(() => req.end(body.slice(5)), 100); }, 100);
  });
  assert.equal(await answer, 200);
  await s.closed;
  await assert.rejects(fetch(`${s.at}/health`));
});
test("health: 200 while the database works, 503 while stopping, and no address is sent elsewhere", async () => {
  const s = await start(online("health")), res = await s.read("/health");
  assert.deepEqual([res.status, await res.json()], [200, { ok: true }]);
  s.site.stopping = true;
  assert.equal((await s.read("/health")).status, 503);
});

test("https: cookies are Secure, and www goes to the main address", async () => {
  const s = await start(online("https")), res = await s.send("/api/login", { user: "sir", password: PASS });
  for (const c of res.headers.getSetCookie()) assert.match(c, /HttpOnly; SameSite=Lax; .*Secure/);
  assert.match(res.headers.get("strict-transport-security"), /max-age/);
  const go = (host, url = "/pay.html?x=1", method = "GET", site = "https://amilamanoj.lk") => mainAddress({ method, url, headers: { host } }, site);
  assert.equal(go("www.amilamanoj.lk"), "https://amilamanoj.lk/pay.html?x=1");
  assert.equal(go("amilamanoj.lk", "/", "GET", "https://www.amilamanoj.lk"), "https://www.amilamanoj.lk/");
  for (const args of [["amilamanoj.lk"], ["healthcheck.railway.app"], ["evil.example"], ["www.amilamanoj.lk", "/", "POST"], ["www.amilamanoj.lk", "/", "GET", "http://localhost:3000"]]) assert.equal(go(...args), "", args.join());
  const status = await new Promise((r) => http.get(`${s.at}/`, { headers: { Host: "www.amilamanoj.lk" } }, (x) => { x.resume(); r([x.statusCode, x.headers.location]); }));
  assert.deepEqual(status, [301, "https://amilamanoj.lk/"]);
  assert.equal((await s.send("/api/logout", {}, { Origin: "https://amilamanoj.lk" })).status, 200, "our own address");
  assert.equal((await s.send("/api/logout", {}, { Origin: "https://evil.example" })).status, 403);
});

test("visitor's address: only from the proxy that is really there", () => {
  const of = (headers, env, remoteAddress = "10.0.0.9") => visitorAddress({ headers, socket: { remoteAddress } }, env), railway = { RAILWAY_PROJECT_ID: "p" };
  assert.equal(of({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" }, {}), "10.0.0.9", "at home no header counts");
  assert.equal(of({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9, 5.6.7.8" }, railway), "1.2.3.4");
  assert.equal(of({ "x-forwarded-for": "9.9.9.9, 5.6.7.8" }, { TRUST_PROXY: "1" }), "5.6.7.8");
  for (const bad of ["", "nonsense", "1.2.3.4, 5.6.7.8"]) assert.equal(of({ "x-real-ip": bad }, railway), "10.0.0.9");
  assert.equal(of({ "x-real-ip": "1.2.3.4", "cf-connecting-ip": "7.7.7.7" }, railway), "1.2.3.4", "a made-up Cloudflare header");
  assert.equal(of({ "x-real-ip": "172.68.1.1", "cf-connecting-ip": "7.7.7.7" }, railway), "7.7.7.7", "through Cloudflare");
  assert.equal(of({ "x-real-ip": "2606:4700::1", "cf-connecting-ip": "7.7.7.7" }, railway), "7.7.7.7");
  assert.equal(of({}, {}, "::ffff:1.2.3.4"), "1.2.3.4");
  assert.equal(of({ "x-real-ip": "2402:4000:1:2:aaaa::1" }, railway), of({ "x-real-ip": "2402:4000:1:2:bbbb:1:2:3" }, railway), "one home network");
  assert.notEqual(of({ "x-real-ip": "2402:4000:1:2::1" }, railway), of({ "x-real-ip": "2402:4000:1:3::1" }, railway));
  assert.equal(of({}, {}, "::1"), "0:0:0:0::/64");
});
test("login limits: one visitor's wrong tries do not lock others behind the same proxy", async () => {
  const s = await start(online("limits")), tries = async (ip, password, more = {}) => (await s.send("/api/login", { user: "sir", password }, { "X-Real-IP": ip, ...more })).status;
  for (let i = 0; i < 10; i++) assert.equal(await tries("1.2.3.4", "wrong", { "X-Forwarded-For": `8.8.8.${i}` }), 401);
  assert.equal(await tries("1.2.3.4", PASS, { "X-Forwarded-For": "8.8.4.4" }), 429, "another X-Forwarded-For does not help");
  assert.equal(await tries("1.2.3.5", PASS), 200);
});

test("time: the date is Sri Lanka's, whatever the time zone of the host is", async () => {
  const code = `import{createApp}from"./server.js";const s=createApp({DATA_DIR:process.env.WHERE,ADMIN_PASSWORD:"x"},{clock:()=>Date.parse("2027-01-31T18:30:00Z")});s.listen(0,"127.0.0.1",async()=>{const r=await fetch("http://127.0.0.1:"+s.address().port+"/api/options");console.log((await r.json()).months[0],new Date(0).getTimezoneOffset());s.closeAllConnections();s.close()})`;
  const seen = await Promise.all(["UTC", "America/Los_Angeles", "Pacific/Kiritimati"].map((TZ, i) => new Promise((r) => { let t = ""; spawn(process.execPath, ["--input-type=module", "-e", code], { cwd: ROOT, env: { ...process.env, TZ, WHERE: volume(`zone-${i}`) } }).on("close", () => r(t.trim().split(" "))).stdout.on("data", (d) => (t += d)); })));
  assert.deepEqual(seen.map((x) => x[0]), ["2027-02", "2027-02", "2027-02"]);
  assert.equal(new Set(seen.map((x) => x[1])).size, 3, "the hosts really had other time zones");
});

// A site with every kind of uploaded file, sent the way students and sir send them
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 0, 1, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 5, 0xff, 0, 7, 0xff, 0xd0, 9, 0xff, 0xd9]).toString("base64");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]).toString("base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n").toString("base64");
const FOLDERS = ["slips", "files", "pictures", "work"];
const filesIn = (at) => Object.fromEntries(FOLDERS.flatMap((d) => fs.readdirSync(path.join(at, d)).map((f) => [`${d}/${f}`, fs.readFileSync(path.join(at, d, f)).toString("base64")])));
const DETAILS_FILE = path.join(dir, "details.js");
fs.writeFileSync(DETAILS_FILE, `const DETAILS = ${JSON.stringify({ classes: { 8: { price: "2,000", day: "Friday", start: "16:00", end: "18:00" } }, bank: { bankName: "B", accountName: "N", accountNumber: "1" } })};`);
const filled = async (name) => {
  const env = online(name, { DETAILS_FILE }), s = await start(env), at = env.RAILWAY_VOLUME_MOUNT_PATH, sir = await s.login();
  const ok = async (p, v, Cookie = "") => { const res = await s.send(p, v, { Cookie }); assert.equal(res.status, 200, `${p} ${await res.clone().text()}`); return res; };
  const kid = (await ok("/api/signup", { name: "Backup Kid", town: "Galle", age: 13, phone: "0771234567", password: "kite-4242" })).headers.getSetCookie()[0].split(";")[0];
  await ok("/api/enrol", { grade: 8 }, kid);
  await ok("/api/pay/bank", { grade: 8, month: (await (await s.read("/api/options")).json()).months[0], slip: PNG }, kid);
  await ok("/api/admin/past-paper", { title: "Paper", year: 2026, term: "1", grades: [8], lessons: [], enrolled: true, paper: { pdf: PDF }, scheme: null, schemeFrom: "" }, sir);
  // A tute from before, when the site had them: the site does not show it, but it stays in the data and in the backup
  const db = new DatabaseSync(path.join(at, "site.db"));
  db.prepare("INSERT INTO materials (created, grade, kind, title, file) VALUES ('2026-12-01T00:00:00.000Z', 8, 'tute', 'Old tute', 'old-tute.pdf')").run();
  db.close();
  fs.writeFileSync(path.join(at, "files", "old-tute.pdf"), Buffer.from(PDF, "base64"));
  await ok("/api/admin/picture", { picture: JPG }, sir);
  await ok("/api/question", { grade: 8, text: "What is this?", photos: [JPG] }, kid);
  await ok("/api/admin/homework", { grade: 8, title: "Homework", text: "Do it", due: "2099-01-01T18:00", total: 10, late: false }, sir);
  await ok("/api/homework/send", { homework: 1, photos: [JPG, JPG] }, kid);
  const download = async () => { const res = await s.read("/api/admin/full-backup", sir); assert.equal(res.status, 200); return { res, tar: Buffer.from(await res.arrayBuffer()) }; };
  return { ...s, env, at, sir, kid, download };
};
const asked = (folder) => { const said = []; restoreIfAsked(folder, { log: (t) => said.push(t), error: (t) => said.push(t) }); return said.join("\n"); };

test("full backup: every uploaded file is in it, and a new site works with it", async () => {
  const s = await filled("full"), before = filesIn(s.at), { res, tar } = await s.download();
  assert.deepEqual(FOLDERS.map((d) => Object.keys(before).filter((f) => f.startsWith(d)).length), [1, 2, 1, 3], "slip, past paper and old tute, quiz picture, question photo and two homework photos");
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="maths-site-full-backup-\d{4}-\d\d-\d\d\.tar"$/);
  assert.equal(Number(res.headers.get("content-length")), tar.length);
  assert.ok(!fs.readdirSync(s.at).some((f) => f.startsWith("backup-")), "no copy is left on the server");
  assert.equal((await s.read("/api/admin/full-backup", s.kid)).status, 401, "never for students");

  // Other programs can open it too
  fs.writeFileSync(path.join(dir, "look.tar"), tar);
  assert.deepEqual(execFileSync("tar", ["-tf", "look.tar"], { cwd: dir }).toString().trim().split(/\r?\n/).sort(), [...Object.keys(before), "backup.json", "site.db"].sort());

  const env = online("moved", { DETAILS_FILE }), at = env.RAILWAY_VOLUME_MOUNT_PATH;
  fs.writeFileSync(path.join(at, "restore.tar"), tar);
  assert.match(asked(at), /The backup is back/);
  assert.deepEqual(filesIn(at), before);
  assert.ok(!fs.existsSync(path.join(at, "restore.tar")));
  const next = await start(env), kid = await next.login("0771234567", "kite-4242"), sir = await next.login();
  assert.deepEqual((await (await next.read("/api/me", kid)).json()).grades, [8]);
  const slip = (await (await next.read("/api/admin/orders", sir)).json()).orders[0].id;
  assert.equal(Buffer.from(await (await next.read(`/api/admin/slip?order=${slip}`, sir)).arrayBuffer()).toString("base64"), PNG);
  assert.equal(Buffer.from(await (await next.read("/api/admin/past-paper-open?id=1", sir)).arrayBuffer()).toString("base64"), PDF);
  const db = new DatabaseSync(path.join(at, "site.db"));
  assert.deepEqual({ ...db.prepare("SELECT kind, title, file FROM materials").get() }, { kind: "tute", title: "Old tute", file: "old-tute.pdf" }, "the old tute came back too");
  db.close();
});
test("restore over a site that has data: exactly the backup is there, and the newer data is kept aside", async () => {
  const s = await filled("over"), old = filesIn(s.at), { tar } = await s.download();
  await s.send("/api/signup", { name: "Later Kid", town: "Galle", age: 13, phone: "0779999999", password: "kite-4242" });
  await s.send("/api/admin/picture", { picture: JPG }, { Cookie: s.sir });
  const newer = filesIn(s.at);
  await stop(s.site);
  fs.writeFileSync(path.join(s.at, "restore.tar"), tar);
  // As if the computer stopped after the first file was moved: the next start goes on
  const rename = fs.renameSync;
  let moves = 0;
  fs.renameSync = (...a) => { if (++moves === 4) throw new Error("power cut"); return rename(...a); };
  try { assert.throws(() => asked(s.at), /power cut/); } finally { fs.renameSync = rename; }
  assert.match(asked(s.at), /The backup is back/);
  assert.equal(asked(s.at), "", "only once");
  assert.deepEqual(filesIn(s.at), old);
  const aside = fs.readdirSync(s.at).filter((f) => f.startsWith("before-restore-"));
  assert.equal(aside.length, 1);
  assert.deepEqual(filesIn(path.join(s.at, aside[0])), newer);
  assert.ok(!fs.readdirSync(s.at).some((f) => /^restore/.test(f)));
  const next = await start(s.env), status = async (user) => (await next.send("/api/login", { user, password: "kite-4242" })).status;
  assert.deepEqual([await status("0771234567"), await status("0779999999")], [200, 401]);
  await stop(next.site);
  const kept = await start({ ...s.env, DATA_DIR: path.join(s.at, aside[0]) });
  assert.equal((await kept.send("/api/login", { user: "0779999999", password: "kite-4242" })).status, 200, "the newer data still works");
});
test("restore: a half, damaged or strange file changes nothing", async () => {
  const s = await filled("damaged"), { tar } = await s.download();
  await stop(s.site);
  const before = filesIn(s.at), database = fs.readFileSync(path.join(s.at, "site.db"));
  const flipped = Buffer.from(tar), last = tar.indexOf("%PDF-1.4");
  flipped[last + 10] ^= 1;
  // The name of the first file changed to one outside the folder, with a right check number
  const outside = Buffer.from(tar);
  outside.fill(0, 0, 100).write("../evil.js", 0); outside.fill(" ", 148, 156);
  outside.write(`${outside.subarray(0, 512).reduce((a, b) => a + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
  const cases = { half: [tar.subarray(0, tar.length / 2), /ends too early/], cut: [tar.subarray(0, tar.length - 2048), /ends too early|not complete/], flipped: [flipped, /damaged/], outside: [outside, /does not belong/], other: [Buffer.alloc(4096, "hello"), /not a full backup/], empty: [Buffer.alloc(0), /ends too early/], blank: [Buffer.alloc(1024), /not complete/] };
  for (const [name, [file, why]] of Object.entries(cases)) {
    fs.writeFileSync(path.join(s.at, "restore.tar"), file);
    const said = asked(s.at);
    assert.match(said, /was NOT put back, and nothing was changed/, name);
    assert.match(said, why, name);
    assert.deepEqual(filesIn(s.at), before, name);
    assert.ok(database.equals(fs.readFileSync(path.join(s.at, "site.db"))), name);
    assert.deepEqual(fs.readdirSync(s.at).filter((f) => /restore/.test(f)), ["failed-restore.tar"], name);
  }
  assert.ok(!fs.existsSync(path.join(dir, "evil.js")));
});
test("restore: only the database, and copies left by a stopped download are removed", async () => {
  const s = await filled("small"), before = filesIn(s.at), copy = Buffer.from(await (await s.read("/api/admin/backup", s.sir)).arrayBuffer());
  await s.send("/api/signup", { name: "Later Kid", town: "Galle", age: 13, phone: "0779999999", password: "kite-4242" });
  await stop(s.site);
  fs.writeFileSync(path.join(s.at, "restore.db"), copy);
  fs.writeFileSync(path.join(s.at, "backup-0123456789abcdef.db"), "half");
  assert.match(asked(s.at), /The backup is back/);
  assert.deepEqual(filesIn(s.at), before, "the files stay");
  assert.ok(!fs.existsSync(path.join(s.at, "backup-0123456789abcdef.db")));
  const next = await start(s.env);
  assert.equal((await next.send("/api/login", { user: "0779999999", password: "kite-4242" })).status, 401);
});
test("git: private files are ignored, and only the example of .env is there", () => {
  const rules = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").split(/\r?\n/);
  for (const rule of [".env", "data", "*.db", "*.tar"]) assert.ok(rules.includes(rule), rule);
  assert.match(fs.readFileSync(path.join(ROOT, ".env.example"), "utf8"), /^ADMIN_PASSWORD=\r?$/m);
});
