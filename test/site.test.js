// Runs the real server against a stand-in for payments.lk. No real money or keys.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createHash, createHmac, scryptSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createApp, resetLogin, shownName } from "../server.js";

const SECRET = "whsec_test", PASS = "a-long-password";
const quiet = { error() {}, log() {} };
const checkouts = new Map(), extra = []; // extra: sites a test started itself
let gateway, app, base, dir, env, again, lastBody, down = false, time = 0;
const write = (more) => fs.writeFileSync(path.join(dir, "details.js"), `const DETAILS = ${JSON.stringify({
  classes: { 6: { price: "" }, 7: { price: "" }, 8: { price: "2,000", day: "Friday", start: "16:00", end: "18:00" } },
  bank: { bankName: "B", accountName: "N", accountNumber: "1" }, ...more
})};`);
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));

before(async () => {
  gateway = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d)).on("end", () => {
      const out = (code, v) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(v)); };
      if (down) return out(500, { error: { code: "server_error", message: "down" } });
      if (req.headers.authorization !== "Bearer sk_test_abc") return out(401, {});
      if (req.method === "POST") {
        lastBody = JSON.parse(raw);
        const id = `chk_${checkouts.size + 1}`;
        checkouts.set(id, { object: "checkout", id, mode: "test", status: "open", url: `https://pay.example/${id}`, payment: { object: "payment", id: `pay_${id}`, mode: "test", status: "pending", amountCents: lastBody.amountCents, currency: "LKR", reference: lastBody.reference } });
        return out(201, checkouts.get(id));
      }
      out(200, checkouts.get(req.url.split("/").pop()));
    });
  });
  const api = await listen(gateway);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
  write({});
  env = { SITE_URL: "https://site.example", PAYMENTS_LK_SECRET_KEY: "sk_test_abc", PAYMENTS_LK_WEBHOOK_SECRET: SECRET, ADMIN_PASSWORD: PASS, DATA_DIR: path.join(dir, "data"), DETAILS_FILE: path.join(dir, "details.js") };
  // The same site and the same data once more, as after a restart
  again = () => createApp(env, { apiBase: api, log: quiet, clock: () => time || Date.now() });
  app = again();
  base = await listen(app);
  auth.Cookie = await teacher();
});
after(async () => { for (const s of extra) if (s.listening) await close(s); const closed = new Promise((r) => app.close(r)); app.closeAllConnections(); await closed; gateway.close(); gateway.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (p, v, headers = {}) => fetch(base + p, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...headers }, body: typeof v === "string" ? v : JSON.stringify(v) });
const get = (p, headers = {}) => fetch(base + p, { redirect: "manual", headers });
const month = async () => (await (await get("/api/options")).json()).months[0];
let phones = 770000000;
// Makes an account and gives back what the browser would send with each request.
const join = async (name, grades = [8], more = {}) => {
  const phone = `0${++phones}`;
  const res = await post("/api/signup", { name, town: "Galle", age: 13, phone, password: "secret-123", ...more }, { "X-Forwarded-For": `10.9.${phones % 250}.1` }); // counts only while TRUST_PROXY is on
  assert.equal(res.status, 200);
  const as = { Cookie: res.headers.get("set-cookie").split(";")[0] };
  for (const grade of grades) assert.equal((await post("/api/enrol", { grade }, as)).status, 200);
  return { as, phone, me: async () => (await get("/api/me", as)).json() };
};
const hook = (event, secret = SECRET) => {
  const raw = JSON.stringify({ object: "event", id: "evt_1", ...event }), t = Math.floor(Date.now() / 1000);
  return post("/api/webhook", raw, { "Payments-Signature": `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}` });
};
const buy = async (s) => {
  const res = await post("/api/pay/card", { grade: 8, month: await month() }, s.as);
  assert.equal(res.status, 200);
  const back = new URL(lastBody.successUrl);
  return { url: (await res.json()).url, id: lastBody.reference, status: async () => (await (await get(`/api/order${back.search}`)).json()).status };
};
// Logs in as the teacher and gives back the cookie. auth is filled in before the tests start.
const auth = {};
const teacher = async (user = "sir", headers = {}) => {
  const res = await post("/api/login", { user, password: PASS }, headers);
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie").split(";")[0];
};
// Every teacher address, read from server.js so that a new one is tested too
const ADMIN = [...fs.readFileSync(new URL("../server.js", import.meta.url), "utf8").matchAll(/^ {4}"(GET|POST) (\/admin|\/api\/admin[^"]*)"/gm)].map(([, method, p]) => ({ method, p }));
const refused = async (headers, who) => {
  for (const { method, p } of ADMIN) {
    const res = await (method === "GET" ? get(p, headers) : post(p, { id: 1, paid: true, grade: 8, url: "https://zoom.us/j/bad" }, headers));
    assert.equal(res.status, p === "/admin" ? 302 : 401, `${who} ${method} ${p}`);
    if (p === "/admin") assert.equal(res.headers.get("location"), "/account.html");
    assert.equal(res.headers.get("www-authenticate"), null);
  }
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]).toString("base64");

test("accounts: log in, wrong password, log out", async () => {
  const s = await join("Login Student", []);
  assert.equal((await s.me()).student.town, "Galle");
  assert.equal((await post("/api/signup", { name: "Copy", town: "Galle", age: 13, phone: s.phone, password: "secret-123" })).status, 409);
  assert.equal((await post("/api/login", { user: s.phone, password: "wrong-pass" })).status, 401);
  assert.equal((await post("/api/login", { user: "0711111111", password: "secret-123" })).status, 401);
  const res = await post("/api/login", { user: s.phone, password: "secret-123" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie"), /HttpOnly; SameSite=Lax.*Secure/);
  await post("/api/logout", {}, s.as);
  assert.equal((await s.me()).student, null);
});
test("accounts: bad details and other websites are refused", async () => {
  const good = { name: "A Student", town: "Galle", age: 13, phone: "0722222222", password: "secret-123" };
  for (const bad of [{ name: "" }, { town: "" }, { age: "x" }, { age: 3 }, { phone: "123" }, { password: "five5" }, { password: 12345678 }]) assert.equal((await post("/api/signup", { ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await post("/api/signup", good, { Origin: "https://evil.example" })).status, 403);
});
test("accounts: 6 characters are enough, long ones work, and easy ones are refused", async () => {
  // Its own server, because many sign-ups here would use up the limit for the other tests
  const site = again(), at = await listen(site);
  const send = async (p, v) => (await fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) })).status;
  const login = (user, password) => send("/api/login", { user, password });
  const good = { name: "Easy One", town: "Galle", age: 13, phone: "0744444444" };
  let n = 0;
  for (const password of ["kite42", "a long password with many words in it 2026", "x9".repeat(50)]) {
    const phone = `074555555${++n}`;
    assert.equal(await send("/api/signup", { ...good, phone, password }), 200, password);
    assert.equal(await login(phone, password), 200, password);
    assert.equal(await login(phone, password.slice(0, -1)), 401, "every character counts");
  }
  for (const password of ["123456", "12345678", "1234567890", "987654", "111111", "abcdef", "password", "PassWord", "password123", "qwerty", "0744444444", "94744444444", "+94 74 444 4444", "744444444", "x".repeat(101)]) assert.equal(await send("/api/signup", { ...good, password }), 400, password);
  assert.equal(await send("/api/signup", { ...good, password: "0744444445" }), 200, "another number is allowed");
  await close(site);
});
test("accounts: a password made before these rules still works", async () => {
  const s = await join("Old Password", []), salt = "ab".repeat(16), db = new DatabaseSync(path.join(dir, "data", "site.db"));
  db.prepare("UPDATE families SET password = ? WHERE phone = ?").run(`${salt}:${scryptSync("12345678", salt, 32).toString("hex")}`, `94${s.phone.slice(1)}`);
  db.close();
  assert.equal((await post("/api/login", { user: s.phone, password: "12345678" })).status, 200);
});
test("teacher: ADMIN_PASSWORD needs 8 characters and must not be easy", async () => {
  for (const [password, status] of [["", 503], ["seven-7", 503], ["12345678", 503], ["Password", 503], ["eight-88", 200], ["a much longer password than before 2026", 200]]) {
    const site = createApp({ ...env, ADMIN_PASSWORD: password, DATA_DIR: path.join(dir, "rules") }, { log: quiet }), at = await listen(site);
    const res = await fetch(at + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: "sir", password }) });
    assert.equal(res.status, status, password);
    await close(site);
  }
});
test("accounts: passwords are not kept as typed", async () => {
  await join("Secret Keeper", [], { password: "find-me-please" });
  for (const f of ["site.db", "site.db-wal"]) if (fs.existsSync(path.join(dir, "data", f))) assert.equal(fs.readFileSync(path.join(dir, "data", f)).includes("find-me-please"), false);
});
test("enrol: needs an account, takes several grades, can be undone", async () => {
  assert.equal((await post("/api/enrol", { grade: 8 })).status, 401);
  const s = await join("Two Grades", [6, 8]);
  assert.deepEqual((await s.me()).grades, [6, 8]);
  assert.equal((await post("/api/enrol", { grade: 12 }, s.as)).status, 400);
  await post("/api/leave", { grade: 6 }, s.as);
  assert.deepEqual((await s.me()).grades, [8]);
});
test("enrolment fee: when it is on, it is paid once before enrolling", async () => {
  write({ enrolFeeOn: true, enrolFee: "500" });
  const s = await join("Fee Student", []);
  assert.equal((await s.me()).feeDue, 50000);
  assert.equal((await post("/api/enrol", { grade: 8 }, s.as)).status, 402);
  await post("/api/pay/card", { kind: "enrol" }, s.as);
  assert.equal(lastBody.amountCents, 50000);
  assert.equal((await post("/api/enrol", { grade: 8 }, s.as)).status, 402);
  await hook({ type: "payment.succeeded", data: { reference: lastBody.reference, mode: "test", currency: "LKR", amountCents: 50000, status: "succeeded", id: "pay_e" } });
  assert.equal((await post("/api/enrol", { grade: 8 }, s.as)).status, 200);
  assert.equal((await s.me()).feeDue, 0);
  write({});
});
test("Zoom: the link opens 15 minutes before class, for enrolled students only", async () => {
  // Grade 8 is on Friday 16:00 to 18:00 in Sri Lanka, which is 10:30 to 12:30 UTC. 1 January 2027 is a Friday.
  const at = (iso) => { time = Date.parse(iso); };
  const s = await join("Zoom Student"), other = await join("Other Student", [6]);
  const link = "https://zoom.us/j/123?pwd=abc";
  assert.equal((await post("/api/admin/link", { grade: 8, url: link })).status, 401);
  assert.equal((await post("/api/admin/link", { grade: 8, url: "javascript:alert(1)" }, auth)).status, 400);
  assert.equal((await post("/api/admin/link", { grade: 8, url: link }, auth)).status, 200);
  const tryJoin = async (who = s.as) => { const r = await get("/api/join?grade=8", who); return r.status === 302 ? r.headers.get("location") : r.status; };
  at("2026-12-30T04:00:00Z");
  const me = await s.me();
  assert.equal(new Date(me.lessons[8].startsAt).toISOString(), "2027-01-01T10:30:00.000Z");
  assert.equal(JSON.stringify(me).includes("zoom.us"), false);
  at("2027-01-01T10:14:59Z"); assert.equal(await tryJoin(), 403);
  at("2027-01-01T10:15:00Z"); assert.equal(await tryJoin(), link);
  assert.equal(await tryJoin(other.as), 403);
  assert.equal(await tryJoin({}), 401);
  at("2027-01-01T12:29:00Z"); assert.equal(await tryJoin(), link);
  at("2027-01-01T12:30:00Z"); assert.equal(await tryJoin(), 403);
  assert.equal(new Date((await s.me()).lessons[8].startsAt).toISOString(), "2027-01-08T10:30:00.000Z");
  write({ feeBeforeZoom: true });
  at("2027-01-08T10:20:00Z"); assert.equal(await tryJoin(), 403);
  write({});
  assert.equal(await tryJoin(), link);
  time = 0;
});
test("only priced grades are open for payment", async () => {
  const o = await (await get("/api/options")).json();
  assert.deepEqual(o.grades, [{ grade: 8, cents: 200000 }]);
  assert.equal(o.months.length, 3);
});
test("card: our price is charged, whatever the browser says", async () => {
  const s = await join("Price Trick");
  await post("/api/pay/card", { grade: 8, month: await month(), cents: 1, amountCents: 1000 }, s.as);
  assert.equal(lastBody.amountCents, 200000);
});
test("card: paid only after a signed message from payments.lk", async () => {
  const s = await join("Nimal Perera"), b = await buy(s);
  assert.match(b.url, /^https:\/\/pay\.example/);
  assert.equal(await b.status(), "started");
  const data = { reference: b.id, mode: "test", currency: "LKR", amountCents: 200000, status: "succeeded", id: "pay_1" };
  assert.equal((await hook({ type: "payment.succeeded", data }, "whsec_wrong")).status, 400);
  await hook({ type: "payment.succeeded", data: { ...data, amountCents: 100 } });
  await hook({ type: "payment.succeeded", data: { ...data, mode: "live" } });
  assert.equal(await b.status(), "started");
  assert.equal((await hook({ type: "payment.succeeded", data })).status, 200);
  assert.equal(await b.status(), "paid");
  await hook({ type: "payment.failed", data: { ...data, status: "failed" } });
  assert.equal(await b.status(), "paid");
  assert.equal((await post("/api/pay/card", { grade: 8, month: await month() }, s.as)).status, 409);
});
test("card: the thank-you page asks payments.lk when no message came", async () => {
  const b = await buy(await join("Kamala Silva"));
  [...checkouts.values()].at(-1).payment.status = "failed";
  assert.equal(await b.status(), "failed");
  [...checkouts.values()].at(-1).payment.status = "succeeded";
  assert.equal(await b.status(), "paid");
});
test("card: payments.lk being down gives a clear answer", async () => {
  const s = await join("Down Day");
  down = true;
  const res = await post("/api/pay/card", { grade: 8, month: await month() }, s.as);
  down = false;
  assert.equal(res.status, 502);
});
test("payment: needs an account, an enrolled class and good details", async () => {
  const s = await join("Bad Input", [6, 8]), good = { grade: 8, month: await month() };
  assert.equal((await post("/api/pay/card", good)).status, 401);
  for (const bad of [{ grade: 6 }, { grade: 7 }, { grade: "constructor" }, { month: "2020-01" }, { kind: "enrol" }]) assert.equal((await post("/api/pay/card", { ...good, ...bad }, s.as)).status, 400, JSON.stringify(bad));
  assert.equal((await post("/api/pay/bank", good, s.as)).status, 400);
  assert.equal((await post("/api/pay/bank", { ...good, slip: Buffer.from("<script>").toString("base64") }, s.as)).status, 400);
});
test("bank slip waits for sir, and only sir can see or approve it", async () => {
  const s = await join("Slip Student");
  const { url } = await (await post("/api/pay/bank", { grade: 8, month: await month(), slip: PNG }, s.as)).json();
  const q = new URL(url, base).search, id = new URLSearchParams(q).get("order");
  const status = async () => (await (await get(`/api/order${q}`)).json()).status;
  assert.equal(await status(), "review");
  assert.equal((await get(`/api/order?order=${id}&key=x`)).status, 404);
  for (const p of ["/api/admin/orders", "/api/admin/students", "/api/admin/links", `/api/admin/slip?order=${id}`]) assert.equal((await get(p, s.as)).status, 401, p);
  for (const p of ["decide", "password", "remove", "link"]) assert.equal((await post(`/api/admin/${p}`, { id, paid: true }, s.as)).status, 401, p);
  assert.equal((await post("/api/admin/decide", { id, paid: true }, { ...auth, Origin: "https://evil.example" })).status, 403);
  assert.equal(await status(), "review");
  assert.equal((await get(`/api/admin/slip?order=${id}`, auth)).headers.get("content-type"), "image/png");
  assert.equal((await post("/api/admin/decide", { id, paid: true }, auth)).status, 200);
  assert.equal(await status(), "paid");
});
test("sir can give a new password and remove a student", async () => {
  const s = await join("Forgot Password");
  const list = async () => (await (await get("/api/admin/students", auth)).json()).students;
  const { id } = (await list()).find((x) => x.name === "Forgot Password");
  const { password } = await (await post("/api/admin/password", { id }, auth)).json();
  assert.ok(password.length >= 6);
  assert.equal((await s.me()).student, null);
  assert.equal((await post("/api/login", { user: s.phone, password })).status, 200);
  assert.equal((await post("/api/admin/remove", { id }, auth)).status, 200);
  assert.equal((await list()).some((x) => x.id === id), false);
  assert.equal((await post("/api/login", { user: s.phone, password })).status, 401);
});
test("private files are not served", async () => {
  for (const p of ["/.env", "/server.js", "/data/site.db", "/..%2fserver.js", "/%2e%2e/server.js", "/admin.html"]) assert.equal((await get(p)).status, 404, p);
  for (const p of ["/", "/account.html", "/courses.html", "/classes.html", "/pay.html"]) assert.equal((await get(p)).status, 200, p);
});
test("teacher: logs in on the same form, and the cookie is safe", async () => {
  const res = await post("/api/login", { user: " Sir ", password: PASS });
  assert.equal((await res.clone().json()).teacher, true);
  assert.match(res.headers.getSetCookie()[0], /^teacher=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure$/);
  const as = { Cookie: res.headers.getSetCookie()[0].split(";")[0] };
  const page = await get("/admin", as);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.equal((await get("/api/admin/orders", as)).status, 200);
  assert.deepEqual(await (await get("/api/me", as)).json(), { student: null, teacher: true });
  assert.equal((await post("/api/login", { user: "sir", password: "wrong" })).status, 401);
  assert.equal((await post("/api/login", { user: "sir", password: PASS }, { Origin: "https://evil.example" })).status, 403);
});
test("teacher: visitors and students are refused on every admin address", async () => {
  assert.ok(ADMIN.length >= 9, "found the admin addresses");
  const s = await join("Curious Student"), token = s.as.Cookie.split("=")[1];
  await refused({}, "visitor");
  await refused(s.as, "student");
  await refused({ Cookie: `teacher=${token}` }, "student code as teacher");
  await refused({ Cookie: `teacher=${"0".repeat(64)}` }, "made-up code");
  await refused({ Authorization: "Basic " + Buffer.from(`sir:${PASS}`).toString("base64") }, "old pop-up login");
  for (const p of ["/admin/", "/api/admin/orders/", "/api/admin/unknown"]) assert.ok([302, 401].includes((await get(p, s.as)).status), p);
});
test("teacher: log out and 12 hours both end the login", async () => {
  const out = { Cookie: await teacher() };
  assert.equal((await post("/api/logout", {}, out)).status, 200);
  await refused(out, "logged out");
  const as = { Cookie: await teacher() }, start = Date.now();
  time = start + 12 * 3_600_000 - 60_000;
  assert.equal((await get("/api/admin/orders", as)).status, 200);
  time = start + 12 * 3_600_000 + 60_000;
  await refused(as, "after 12 hours");
  time = 0;
});
test("teacher: creating an account never makes a teacher", async () => {
  const good = { name: "sir", town: "Galle", age: 20, phone: "0733333333", password: PASS };
  assert.equal((await post("/api/signup", { ...good, phone: "sir" })).status, 400);
  const res = await post("/api/signup", { ...good, user: "sir", teacher: true });
  assert.equal(res.status, 200);
  await refused({ Cookie: res.headers.get("set-cookie").split(";")[0] }, "student called sir");
});
test("teacher: a student login in the same browser ends the teacher's", async () => {
  const s = await join("Shared Computer", []), as = { Cookie: await teacher() };
  const res = await post("/api/login", { user: s.phone, password: "secret-123" }, as);
  assert.match(res.headers.getSetCookie()[1], /^teacher=; .*Max-Age=0/);
  await refused(as, "old teacher code");
  await teacher("sir", s.as);
  assert.equal((await s.me()).student, null);
});
// What the pages get as DETAILS
const pageDetails = async (at = base) => new Function(`${await (await fetch(at + "/details.js")).text()};return DETAILS`)();
const CLASS = { grade: 8, day: "Friday", start: "16:00", end: "18:00", price: "2,000", hallDay: "", hallTime: "", hall: "" };
const CONTACT = { whatsapp: "", phone: "", facebook: "", youtube: "", bank: { bankName: "B", branch: "", accountName: "N", accountNumber: "12345" } };
const close = (server) => new Promise((r) => { server.close(r); server.closeAllConnections(); });
test("details: what sir saves is used by the pages, countdown, Zoom button and payment", async () => {
  const s = await join("Moved Class");
  assert.equal((await pageDetails()).classes[8].price, "2,000");
  await post("/api/admin/link", { grade: 8, url: "https://zoom.us/j/9" }, auth);
  const res = await post("/api/admin/class", { grade: 8, day: "monday", start: "9:00", end: "10:30", price: "2500", hallDay: "Sunday", hallTime: "8.00 AM", hall: " Galle,  Hall 1 " }, auth);
  assert.equal(res.status, 200);
  const now = { day: "Monday", start: "09:00", end: "10:30", price: "2,500", hallDay: "Sunday", hallTime: "8.00 AM", hall: "Galle, Hall 1" };
  assert.deepEqual(await res.json(), now);
  assert.deepEqual((await pageDetails()).classes[8], now);
  assert.deepEqual((await (await get("/api/options")).json()).grades, [{ grade: 8, cents: 250000 }]);
  // Monday 09:00 in Sri Lanka is 03:30 UTC. 4 January 2027 is a Monday.
  time = Date.parse("2027-01-04T03:14:00Z");
  assert.equal(new Date((await s.me()).lessons[8].startsAt).toISOString(), "2027-01-04T03:30:00.000Z");
  assert.equal((await get("/api/join?grade=8", s.as)).status, 403);
  time = Date.parse("2027-01-04T03:16:00Z");
  assert.equal((await get("/api/join?grade=8", s.as)).status, 302);
  time = 0;
  await buy(s);
  assert.equal(lastBody.amountCents, 250000);
  // Other grades, and other settings, still come from details.js
  write({ classes: { 6: { price: "900" }, 8: { price: "1" } }, students: "500+" });
  const d = await pageDetails();
  assert.deepEqual([d.classes[6].price, d.classes[8].price, d.students], ["900", "2,500", "500+"]);
  write({});
  const second = again(), at = await listen(second);
  assert.equal((await pageDetails(at)).classes[8].price, "2,500", "kept after a restart");
  await close(second);
  await post("/api/admin/class", CLASS, auth);
});
test("details: contact and bank are saved and used", async () => {
  const res = await post("/api/admin/contact", { whatsapp: "077 123 4567", phone: "+94 91 222 3333", facebook: "https://www.facebook.com/sir", youtube: "https://youtu.be/abc", bank: { bankName: "Test Bank", branch: "Galle", accountName: "A Sir", accountNumber: "1234 5678-90" } }, auth);
  assert.equal(res.status, 200);
  const d = await pageDetails();
  assert.deepEqual([d.whatsapp, d.phone, d.facebook, d.youtube], ["94771234567", "+94 91 222 3333", "https://www.facebook.com/sir", "https://youtu.be/abc"]);
  assert.deepEqual(d.bank, { bankName: "Test Bank", branch: "Galle", accountName: "A Sir", accountNumber: "1234567890" });
  const none = { bankName: "", branch: "", accountName: "", accountNumber: "" };
  assert.equal((await post("/api/admin/contact", { ...CONTACT, bank: none }, auth)).status, 200);
  assert.equal((await (await get("/api/options")).json()).bank, false);
  await post("/api/admin/contact", CONTACT, auth);
});
test("details: wrong values are refused and nothing changes", async () => {
  const before = await pageDetails();
  for (const bad of [{ grade: 12 }, { grade: "8" }, { day: "Someday" }, { day: "" }, { start: "25:00" }, { start: "" }, { end: "16:00" }, { end: "15:00" }, { price: "free" }, { price: "-5" }, { price: "5" }, { price: "2.000" }, { price: "1e5" }, { price: "100,001" }, { price: 2000 }, { price: ["2000"] }, { price: undefined }, { hall: "Galle" }, { hallDay: "Sunday" }, { hallDay: "Sunday", hallTime: "8.00 AM", hall: "x".repeat(121) }]) assert.equal((await post("/api/admin/class", { ...CLASS, ...bad }, auth)).status, 400, JSON.stringify(bad));
  for (const bad of [{ whatsapp: "123" }, { whatsapp: "077 123 4567 x" }, { phone: "call me" }, { facebook: "javascript:alert(1)" }, { facebook: "http://facebook.com/sir" }, { facebook: "https://facebook.com.evil.example/" }, { facebook: "https://facebook.com@evil.example/" }, { youtube: "https://evil-youtube.com/" }, { youtube: null }, { bank: null }, { bank: { ...CONTACT.bank, accountNumber: "12AB5" } }, { bank: { ...CONTACT.bank, accountName: "" } }]) assert.equal((await post("/api/admin/contact", { ...CONTACT, ...bad }, auth)).status, 400, JSON.stringify(bad));
  assert.deepEqual(await pageDetails(), before);
});
test("details: only the teacher can save", async () => {
  const s = await join("Cheap Class"), before = await pageDetails();
  for (const [p, v] of [["class", { ...CLASS, price: "10" }], ["contact", CONTACT]]) {
    assert.equal((await post(`/api/admin/${p}`, v)).status, 401);
    assert.equal((await post(`/api/admin/${p}`, v, s.as)).status, 401);
    assert.equal((await post(`/api/admin/${p}`, v, { ...auth, Origin: "https://evil.example" })).status, 403);
  }
  assert.deepEqual(await pageDetails(), before);
});
test("details: a new price does not change payments already made", async () => {
  const early = await buy(await join("Paid Early")), open = await buy(await join("Card Page Open")), late = await join("Paid Late");
  const paid = (id) => hook({ type: "payment.succeeded", data: { reference: id, mode: "test", currency: "LKR", amountCents: 200000, status: "succeeded", id: `pay_${id}` } });
  await paid(early.id);
  const slip = new URL((await (await post("/api/pay/bank", { grade: 8, month: await month(), slip: PNG, shown: 200000 }, (await join("Slip Early")).as)).json()).url, base).searchParams.get("order");
  await post("/api/admin/class", { ...CLASS, price: "3,000" }, auth);
  await paid(open.id);
  assert.equal(await open.status(), "paid");
  const { orders } = await (await get("/api/admin/orders", auth)).json();
  for (const id of [early.id, open.id, slip]) assert.equal(orders.find((o) => o.id === id).cents, 200000);
  // A page opened before the change is told about it, and is not charged a price it did not show
  const old = await post("/api/pay/card", { grade: 8, month: await month(), shown: 200000 }, late.as);
  assert.equal(old.status, 409);
  assert.match((await old.json()).error, /3,000/);
  await buy(late);
  assert.equal(lastBody.amountCents, 300000);
  await post("/api/admin/class", CLASS, auth);
});
const setFee = (enrolFeeOn, enrolFee = "500", headers = auth) => post("/api/admin/settings", { enrolFeeOn, enrolFee }, headers);
test("settings: only sir can turn the enrolment fee on, with a good amount", async () => {
  const s = await join("Fee Changer", []);
  assert.deepEqual((await (await get("/api/admin/details", auth)).json()).settings, { enrolFeeOn: false, enrolFee: "" });
  assert.equal((await setFee(true, "10", s.as)).status, 401);
  assert.equal((await setFee(true, "10", { ...auth, Origin: "https://evil.example" })).status, 403);
  for (const [on, amount] of [[true, ""], [true, "free"], [true, "5"], [false, "-1"], ["yes", "500"], [undefined, "500"], [true, 500]]) assert.equal((await setFee(on, amount)).status, 400, JSON.stringify([on, amount]));
  assert.equal((await s.me()).feeDue, 0);
  assert.deepEqual(await (await setFee(true, "1500")).json(), { enrolFeeOn: true, enrolFee: "1,500" });
  assert.equal((await s.me()).feeDue, 150000);
  assert.equal((await setFee(false, "1500")).status, 200);
  assert.equal((await s.me()).feeDue, 0);
  assert.equal((await post("/api/pay/card", { kind: "enrol" }, s.as)).status, 400);
  assert.equal((await post("/api/enrol", { grade: 8 }, s.as)).status, 200);
});
test("enrolment fee: a bank slip counts once sir accepts it, for every grade after that", async () => {
  const old = await join("Already In", [6]);
  await setFee(true);
  assert.equal((await old.me()).feeDue, 0, "already in a class");
  assert.equal((await post("/api/enrol", { grade: 7 }, old.as)).status, 200);
  assert.equal((await post("/api/pay/card", { kind: "enrol" }, old.as)).status, 409);
  const s = await join("Slip Fee", []);
  const enrol = async (grade) => (await post("/api/enrol", { grade }, s.as)).status;
  assert.equal(await enrol(6), 402);
  const sent = await post("/api/pay/bank", { kind: "enrol", slip: PNG, shown: 50000 }, s.as);
  assert.equal(sent.status, 200);
  const id = new URL((await sent.json()).url, base).searchParams.get("order");
  assert.equal(await enrol(6), 402, "slip not checked yet");
  assert.equal((await post("/api/pay/bank", { kind: "enrol", slip: PNG }, s.as)).status, 409, "not asked twice");
  await post("/api/admin/decide", { id, paid: false }, auth);
  assert.equal(await enrol(6), 402, "slip refused");
  await post("/api/admin/decide", { id, paid: true }, auth);
  for (const grade of [6, 7, 8]) assert.equal(await enrol(grade), 200);
  await setFee(true, "900");
  assert.equal((await s.me()).feeDue, 0, "a new amount is not asked from those who paid");
  await post("/api/admin/decide", { id, paid: false }, auth);
  assert.equal((await s.me()).feeDue, 90000, "sir took the payment back");
  await setFee(false);
});
test("several grades: each has its own countdown and opens 15 minutes before its own class", async () => {
  const s = await join("Three Grades", [6, 7, 8]);
  await post("/api/admin/class", { ...CLASS, grade: 6, day: "Saturday", start: "08:00", end: "10:00" }, auth);
  await post("/api/admin/class", { ...CLASS, grade: 7, day: "Saturday", start: "10:30", end: "12:00" }, auth);
  for (const grade of [6, 7]) await post("/api/admin/link", { grade, url: `https://zoom.us/j/${grade}` }, auth);
  // Saturday 2 January 2027, 08:00 and 10:30 in Sri Lanka
  time = Date.parse("2027-01-02T02:16:00Z");
  const { lessons } = await s.me();
  assert.deepEqual([6, 7, 8].map((g) => new Date(lessons[g].startsAt).toISOString()), ["2027-01-02T02:30:00.000Z", "2027-01-02T05:00:00.000Z", "2027-01-08T10:30:00.000Z"]);
  assert.deepEqual([6, 7, 8].map((g) => lessons[g].open), [true, false, false]);
  for (const g of [6, 7, 8]) assert.equal(lessons[g].startsAt - lessons[g].opensAt, 15 * 60_000);
  assert.equal((await get("/api/join?grade=6", s.as)).headers.get("location"), "https://zoom.us/j/6");
  for (const g of [7, 8]) assert.equal((await get(`/api/join?grade=${g}`, s.as)).status, 403);
  time = 0;
});
test("Classes page: open to everyone, in every menu, and English medium is written", async () => {
  const page = async (p) => (await get(p)).text();
  for (const p of ["/", "/courses.html", "/account.html", "/classes.html", "/my-classes.html", "/pay.html", "/thanks.html", "/privacy.html", "/quiz.html", "/marks.html", "/papers.html", "/announcements.html", "/report.html"]) assert.match((await page(p)).match(/<nav[\s\S]*?<\/nav>/)[0], /<a href="physical\.html"[^>]*>Physical Classes<\/a>/, p);
  for (const p of ["/", "/courses.html", "/classes.html", "/my-classes.html"]) assert.match(await page(p), /English medium/, p);
  const html = await page("/courses.html");
  for (const g of [6, 7, 8, 9, 10, 11]) for (const part of [`data-when="${g}"`, `data-hall="${g}"`, `data-price="${g}"`, `href="my-classes.html#grade-${g}"`]) assert.ok(html.includes(part), part);
});
test("teacher: a stranger's wrong passwords do not lock sir out", async () => {
  env.TRUST_PROXY = "1";
  const from = (address, more = {}) => ({ "X-Forwarded-For": address, ...more });
  const login = async (password, headers) => (await post("/api/login", { user: "sir", password }, headers)).status;
  const first = await post("/api/login", { user: "sir", password: PASS }, from("10.0.0.1"));
  const known = first.headers.getSetCookie().find((c) => c.startsWith("device="));
  assert.match(known, /HttpOnly; SameSite=Lax; .*Secure$/);
  const device = { Cookie: known.split(";")[0] };
  for (let i = 0; i < 12; i++) await login(`guess-${i}`, from("10.0.0.1"));
  assert.equal(await login(PASS, from("10.0.0.1")), 429, "the stranger's network waits");
  assert.equal(await login(PASS, from("10.0.0.2")), 200, "another network");
  assert.equal(await login(PASS, from("10.0.0.1", device)), 200, "sir's own device on the same network");
  // Wrong student logins on the same network do not count against sir either
  for (let i = 0; i < 101; i++) await post("/api/login", { user: "x", password: "x" }, from("10.0.0.3"));
  assert.equal(await login(PASS, from("10.0.0.3")), 200);
  // The device code opens nothing by itself, a made-up one does not help, and it has its own limit
  await refused(device, "device code only");
  assert.equal(await login(PASS, from("10.0.0.1", { Cookie: `device=${"a".repeat(64)}` })), 429);
  for (let i = 0; i < 10; i++) assert.equal(await login("wrong", from("10.0.0.4", device)), 401);
  assert.equal(await login(PASS, from("10.0.0.4", device)), 429);
  const second = again(), at = await listen(second);
  for (let i = 0; i < 11; i++) await fetch(at + "/api/login", { method: "POST", headers: { "Content-Type": "application/json", ...from("10.0.0.1") }, body: JSON.stringify({ user: "sir", password: "wrong" }) });
  const after = await fetch(at + "/api/login", { method: "POST", headers: { "Content-Type": "application/json", ...from("10.0.0.1", device) }, body: JSON.stringify({ user: "sir", password: PASS }) });
  assert.equal(after.status, 200, "still known after a restart");
  await close(second);
  delete env.TRUST_PROXY;
});
// Grade 8 is on Fridays, 16:00 to 18:00 in Sri Lanka (10:30 to 12:30 UTC). 7 January 2028 is a Friday.
const on = (iso) => { time = Date.parse(iso); };
// Sir's login lasts 12 hours, so a test that moves the clock logs in again
const sirNow = async () => ({ Cookie: await teacher() });
const realTime = async () => { time = 0; auth.Cookie = await teacher(); };
const next = async (s, grade = 8) => { const l = (await s.me()).lessons[grade]; return l && new Date(l.startsAt).toISOString(); };
test("one class: cancelled for one date, and the next week is normal", async () => {
  on("2028-01-05T04:00:00Z");
  const sir = await sirNow(), s = await join("Cancelled Class"), other = await join("Other Grade", [6]), change = (v) => post("/api/admin/change", { grade: 8, date: "2028-01-07", cancel: true, ...v }, sir);
  await post("/api/admin/link", { grade: 8, url: "https://zoom.us/j/8" }, sir);
  const before = await next(other, 6);
  assert.equal(await next(s), "2028-01-07T10:30:00.000Z");
  assert.equal((await change()).status, 200);
  assert.equal(await next(s), "2028-01-14T10:30:00.000Z");
  assert.equal(await next(other, 6), before, "other grades stay");
  assert.deepEqual((await s.me()).changes[8], [{ date: "2028-01-07", day: "", start: "", end: "" }]);
  on("2028-01-07T10:31:00Z");
  assert.equal((await get("/api/join?grade=8", s.as)).status, 403, "no Zoom link on the cancelled day");
  assert.equal((await post("/api/admin/change-undo", { grade: 8, date: "2028-01-07" }, await sirNow())).status, 200);
  assert.equal((await get("/api/join?grade=8", s.as)).status, 302);
  await realTime();
});
test("one class: the countdown and Zoom button follow a moved class", async () => {
  on("2028-01-05T04:00:00Z");
  let sir = await sirNow();
  const s = await join("Class On Sunday"), change = (v) => post("/api/admin/change", { grade: 8, date: "2028-01-07", cancel: false, day: "2028-01-09", start: "08:00", end: "09:30", ...v }, sir);
  for (const bad of [{ grade: 12 }, { grade: "8" }, { date: "2028-01-08" }, { date: "2027-12-31" }, { date: null }, { cancel: "no" }, { day: "2028-02-31" }, { day: "" }, { day: "2028-01-04" }, { day: "2029-01-01" }, { start: "" }, { end: "08:00" }, { day: "2028-01-07", start: "16:00", end: "18:00" }]) assert.equal((await change(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await change({ day: "2028-01-14", start: "17:00", end: "19:00" })).status, 409, "on top of another class");
  assert.equal((await change()).status, 200);
  assert.equal(await next(s), "2028-01-09T02:30:00.000Z");
  const tryJoin = async () => (await get("/api/join?grade=8", s.as)).status;
  on("2028-01-07T10:31:00Z"); assert.equal(await tryJoin(), 403, "the usual time is closed");
  on("2028-01-09T02:14:00Z"); assert.equal(await tryJoin(), 403);
  on("2028-01-09T02:15:00Z"); assert.equal(await tryJoin(), 302);
  // The usual date is over, but the moved class can still be moved again or cancelled
  on("2028-01-08T04:00:00Z");
  sir = await sirNow();
  assert.equal((await change({ start: "10:00", end: "11:00" })).status, 200);
  assert.equal(await next(s), "2028-01-09T04:30:00.000Z");
  on("2028-01-09T05:30:00Z");
  assert.equal(await next(s), "2028-01-14T10:30:00.000Z", "back to normal");
  assert.deepEqual((await s.me()).changes[8], []);
  await realTime();
});
test("announcements: for one grade, several or everyone, never another grade's, until the end of the last day", async () => {
  const s = await clockSite("announcing", "2028-01-05T04:00:00Z"), on = (time) => { s.now = Date.parse(time); }, sir = await s.sir(), eight = await s.join("Notice Eight", "0771110011", [8]), six = await s.join("Notice Six", "0771110012", [6]), both = await s.join("Notice Both", "0771110013", [6, 8]), none = await s.join("Notice None", "0771110014");
  const all = async (c) => (await s.send("/api/me", null, c)).value.notices, seen = async (c) => (await all(c)).map((n) => n.title), add = (v) => s.send("/api/admin/notice", { title: "Ruler", grades: [8], text: "Bring a ruler", until: "2028-01-06", ...v }, sir);
  for (const bad of [{ title: " " }, { title: 5 }, { title: "x".repeat(101) }, { grades: [] }, { grades: 8 }, { grades: [5] }, { grades: ["0"] }, { text: " " }, { text: 5 }, { text: "x".repeat(1001) }, { until: "2028-01-04" }, { until: "soon" }, { id: 9999 }, { id: "x" }]) assert.equal((await add(bad)).status, 400 + 4 * ("id" in bad), JSON.stringify(bad));
  assert.equal((await add()).status, 200);
  assert.equal((await add({ title: "Holiday", grades: [0, 8], text: "Holiday <b>week</b>\nSee you soon" })).status, 200);
  assert.equal((await add({ title: "Two grades", grades: [8, 6, 8], until: "" })).status, 200);
  assert.deepEqual(await seen(eight), ["Two grades", "Holiday", "Ruler"], "newest first");
  assert.deepEqual(await seen(six), ["Two grades", "Holiday"]);
  assert.deepEqual(await seen(none), ["Holiday"]);
  const [two, holiday] = await all(eight);
  assert.deepEqual([two.grades, holiday.grades, holiday.text, holiday.date, holiday.read], [[8], [], "Holiday <b>week</b>\nSee you soon", "2028-01-05", false], "only the student's own grades are named");
  assert.deepEqual((await all(both))[0].grades, [6, 8]);
  assert.doesNotMatch((await s.send("/api/me")).text, /Holiday|ruler/i, "a visitor sees none");
  assert.equal((await s.send("/api/admin/notices")).status, 401);
  on("2028-01-06T18:29:00Z"); assert.equal((await seen(eight)).length, 3, "23:59 in Sri Lanka");
  on("2028-01-06T18:30:00Z"); assert.deepEqual(await seen(eight), ["Two grades"], "one without a last day stays");
  on("2028-01-05T05:00:00Z");
  const { notices } = (await s.send("/api/admin/notices", null, sir)).value;
  assert.deepEqual(notices.slice(0, 3).map((n) => [n.title, n.grades, n.until]), [["Two grades", [6, 8], ""], ["Holiday", [0], "2028-01-06"], ["Ruler", [8], "2028-01-06"]]);
  for (const { id } of notices) assert.equal((await s.send("/api/admin/notice-remove", { id }, sir)).status, 200);
  assert.deepEqual(await seen(eight), []);
  assert.deepEqual(s.errors, []);
});
test("announcements: reading, changing, and who may do it", async () => {
  const s = await clockSite("announcements", "2028-01-05T10:00:00+05:30"), sir = await s.sir(), eight = await s.join("Read Eight", "0771110001", [8]), six = await s.join("Read Six", "0771110002", [6]);
  const all = async (c) => (await s.send("/api/me", null, c)).value, unread = async (c) => (await all(c)).notices.filter((n) => !n.read).map((n) => n.title), add = (v) => s.send("/api/admin/notice", { title: "A", text: "x", grades: [8], until: "", ...v }, sir);
  const a = (await all(eight)).student.id, b = (await all(six)).student.id, read = (v, c = eight, more) => s.send("/api/notices/read", v, c, more);
  await add(); await add({ title: "B" }); await add({ title: "Six", grades: [6] });
  const [newest, first] = (await all(eight)).notices, [other] = (await all(six)).notices;
  assert.deepEqual([(await read({ student: a, ids: [first.id] }, "")).status, (await read({ student: a, ids: [first.id] }, six)).status, (await read({ student: a, ids: [first.id] }, eight, { Origin: "https://evil.example" })).status, (await read({ student: a, ids: "all" })).status], [401, 403, 403, 400]);
  assert.deepEqual(await unread(eight), ["B", "A"]);
  assert.equal((await read({ student: a, ids: [newest.id, other.id, 9999, "x"] })).status, 200);
  assert.equal((await read({ student: a, ids: [newest.id] })).status, 200, "twice is fine");
  assert.deepEqual([await unread(eight), await unread(six)], [["A"], ["Six"]]);
  // Another grade's stays out of what is kept: when it is for this student later, it is unread
  await add({ id: other.id, title: "Six and eight", grades: [6, 8] });
  await add({ id: newest.id, title: "B again", text: "new words" });
  const now = (await all(eight)).notices;
  assert.deepEqual(now.map((n) => [n.title, n.read]), [["Six and eight", false], ["B again", true], ["A", false]], "a change keeps the place and what was read");
  await add({ id: first.id, grades: [6] });
  assert.deepEqual((await all(eight)).notices.map((n) => n.title), ["Six and eight", "B again"], "moved to another grade");
  assert.equal((await s.send("/api/admin/notice", { title: "No", text: "x", grades: [0], until: "" }, eight)).status, 401);
  assert.equal((await s.send("/api/admin/notice-remove", { id: newest.id }, sir)).status, 200, "one that was read can be deleted");
  assert.equal((await all(b ? six : eight)).notices.length, 2);
  assert.deepEqual(s.errors, []);
});
test("announcements: old notices stay, and assistants who wrote them still can", async () => {
  const data = path.join(dir, "old-notices"), own = { ...env, DATA_DIR: data };
  const first = createApp(own, { log: quiet }); await listen(first); await close(first);
  const db = new DatabaseSync(path.join(data, "site.db"));
  db.exec(`DROP TABLE notice_reads; DROP TABLE notices; CREATE TABLE notices (id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, text TEXT NOT NULL, until TEXT NOT NULL);
    INSERT INTO notices VALUES (1, '2026-01-01T00:00:00.000Z', 8, 'Old eight', '2999-01-01'), (2, '2026-01-02T00:00:00.000Z', 0, 'Old all', '2999-01-01')`);
  const columns = db.prepare("SELECT name FROM pragma_table_info('assistants')").all().map((c) => c.name), insert = (v) => { const keys = columns.filter((c) => c in v); db.prepare(`INSERT INTO assistants (${keys.join()}) VALUES (${keys.map(() => "?").join()})`).run(...keys.map((k) => v[k])); };
  for (const [id, can] of [[1, ["classes"]], [2, ["marks"]]]) insert({ id, name: `Old${id}`, user: `old${id}`, password: "x", created: "x", can: JSON.stringify(can), active: 1 });
  db.close();
  for (const round of ["first start", "second start"]) {
    const site = createApp(own, { log: quiet }); await listen(site); await close(site);
    const now = new DatabaseSync(path.join(data, "site.db"));
    assert.deepEqual(now.prepare("SELECT grade, title, grades, text FROM notices ORDER BY id").all().map((n) => Object.values(n)), [[8, "", "", "Old eight"], [0, "", "", "Old all"]], round);
    assert.deepEqual(now.prepare("SELECT can FROM assistants ORDER BY id").all().map((x) => JSON.parse(x.can).sort()), [["announcements", "classes"], ["marks"]], round);
    now.close();
  }
  const site = createApp(own, { log: quiet }), at = await listen(site);
  extra.push(site);
  const send = (p, v, c = "") => fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json", Cookie: c }, body: JSON.stringify(v) }), c = (await send("/api/signup", { name: "Old Reader", town: "Galle", age: 13, phone: "0771110009", password: "kite-4242" })).headers.getSetCookie()[0].split(";")[0];
  const list = async () => (await (await fetch(at + "/api/me", { headers: { Cookie: c } })).json()).notices.map((n) => [n.text, n.grades]);
  assert.deepEqual(await list(), [["Old all", []]]);
  await send("/api/enrol", { grade: 8 }, c);
  assert.deepEqual(await list(), [["Old all", []], ["Old eight", [8]]]);
});
const PDF = Buffer.from("%PDF-1.4\nsecret paper\n%%EOF");
test("recordings: only students enrolled in that grade can open them", async () => {
  const s = await join("Lesson Watcher"), other = await join("Lesson Outsider", [6]), url = "https://youtu.be/abc?t=1";
  const add = (v, as = auth) => post("/api/admin/material", { grade: 8, kind: "recording", title: "Lesson 1", ...v }, as);
  for (const bad of [{}, { url: " " }, { url, title: "" }, { url, title: "x".repeat(101) }, { url, kind: "game" }, { url, grade: 12 }, { url: "http://youtu.be/abc" }, { url: "javascript:alert(1)" }]) assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await add({ url }, s.as)).status, 401);
  assert.equal((await add({ url }, { ...auth, Origin: "https://evil.example" })).status, 403);
  assert.equal((await add({ url })).status, 200);
  const me = await s.me(), [video] = me.materials[8];
  assert.deepEqual([me.materials[8].length, video.title, video.pdf], [1, "Lesson 1", 0]);
  assert.equal(JSON.stringify(me).includes("youtu.be"), false, "the link is not in the page");
  const open = (as) => get(`/api/material?id=${video.id}`, as), got = await open(s.as);
  assert.deepEqual([got.headers.get("location"), got.headers.get("cache-control")], [url, "no-store"]);
  assert.equal((await open({})).status, 401, "visitor");
  assert.equal((await open(other.as)).status, 403, "another grade");
  assert.equal((await get(`/api/admin/material?id=${video.id}`, s.as)).status, 401);
  assert.equal((await get(`/api/admin/material?id=${video.id}`, auth)).headers.get("location"), url);
  await post("/api/leave", { grade: 8 }, s.as);
  assert.equal((await open(s.as)).status, 403, "left the class");
  await post("/api/enrol", { grade: 8 }, s.as);
  assert.equal((await post("/api/admin/material-remove", { id: video.id }, auth)).status, 200);
  assert.equal((await open(s.as)).status, 404);
});
test("tutes: none can be added, and one saved before is kept but never shown", async () => {
  const s = await join("After Tutes"), files = path.join(dir, "data", "files"), pdf = PDF.toString("base64"), url = "https://youtu.be/abc", before = fs.readdirSync(files);
  for (const v of [{ kind: "tute", pdf }, { kind: "tute", url }, { kind: "recording", pdf }, { kind: "recording", url, pdf }]) assert.equal((await post("/api/admin/material", { grade: 8, title: "New", ...v }, auth)).status, 400, JSON.stringify(v));
  assert.deepEqual(fs.readdirSync(files), before, "no file is kept");
  const db = new DatabaseSync(path.join(dir, "data", "site.db")), file = path.join(files, "old-tute.pdf");
  const id = Number(db.prepare("INSERT INTO materials (created, grade, kind, title, file) VALUES ('2026-12-01T00:00:00.000Z', 8, 'tute', 'Old one', 'old-tute.pdf')").run().lastInsertRowid);
  fs.writeFileSync(file, PDF);
  assert.deepEqual((await s.me()).materials[8], []);
  assert.deepEqual((await (await get("/api/admin/materials", auth)).json()).materials, []);
  assert.equal((await get(`/api/material?id=${id}`, s.as)).status, 404);
  assert.equal((await get(`/api/admin/material?id=${id}`, auth)).status, 404);
  assert.equal((await post("/api/admin/material-remove", { id }, auth)).status, 404);
  assert.equal(db.prepare("SELECT title FROM materials WHERE id = ?").get(id).title, "Old one");
  assert.ok(fs.existsSync(file));
  db.prepare("DELETE FROM materials WHERE id = ?").run(id);
  db.close();
  fs.rmSync(file);
});
test("not paid this month: leaves out paid students and slips being checked", async () => {
  on("2028-03-08T04:00:00Z");
  const sir = await sirNow(), owes = await join("March Owes"), paid = await join("March Paid"), slip = await join("March Slip"), last = await join("February Paid");
  const pay = async (s, m) => new URL((await (await post("/api/pay/bank", { grade: 8, month: m, slip: PNG }, s.as)).json()).url, base).searchParams.get("order");
  await post("/api/admin/decide", { id: await pay(paid, "2028-03"), paid: true }, sir);
  await post("/api/admin/decide", { id: await pay(last, "2028-02"), paid: true }, sir);
  const id = await pay(slip, "2028-03");
  const list = async () => { const u = await (await get("/api/admin/unpaid", sir)).json(), g = u.grades.find((x) => x.grade === 8); assert.equal(u.month, "2028-03"); return { ...g, names: g.students.map((s) => s.name).filter((n) => /March|February/.test(n)) }; };
  const now = await list();
  assert.deepEqual([now.names, now.checking, now.cents], [["February Paid", "March Owes"], 1, 200000]);
  assert.equal(now.students.find((s) => s.name === "March Owes").phone, `94${owes.phone.slice(1)}`);
  await post("/api/admin/decide", { id, paid: false }, sir);
  assert.deepEqual((await list()).names, ["February Paid", "March Owes", "March Slip"]);
  await realTime();
});
test("attendance: the Zoom button marks a student once, under the right class date", async () => {
  on("2028-04-05T04:00:00Z");
  const here = await join("April Here"), away = await join("April Away");
  await post("/api/admin/link", { grade: 8, url: "https://zoom.us/j/8" }, await sirNow());
  const press = (s) => get("/api/join?grade=8", s.as);
  // Friday 7 April 2028. Too early is not attendance.
  on("2028-04-07T10:00:00Z"); assert.equal((await press(here)).status, 403);
  on("2028-04-07T10:20:00Z"); await press(here);
  on("2028-04-07T11:00:00Z"); await press(here);
  const late = await join("April New");
  const sheet = async (starts = "") => { const a = await (await get(`/api/admin/attendance?grade=8&starts=${starts}`, await sirNow())).json(), only = (l) => l.map((s) => s.name).filter((n) => n.startsWith("April")); return { ...a, in: only(a.joined), out: only(a.missed) }; };
  const first = Date.parse("2028-04-07T10:30:00Z"), a = await sheet();
  assert.deepEqual([a.starts, a.in, a.out], [first, ["April Here"], ["April Away"]], "April New enrolled after the class started");
  assert.equal(a.joined[0].joined, "2028-04-07T10:20:00.000Z");
  on("2028-04-14T10:30:00Z"); await press(away); await press(late);
  const b = await sheet();
  assert.deepEqual([b.dates.slice(0, 2).map((d) => d.count), b.in, b.out], [[2, 1], ["April Away", "April New"], ["April Here"]]);
  assert.deepEqual((await sheet(first)).in, ["April Here"], "the older class is still there");
  await realTime();
});
test("downloads: CSV opens safely in Excel, and the backup is a whole database", async () => {
  const s = await join('=HYPERLINK("http://evil.example","x")', [6, 8], { town: "@Galle, South" });
  await post("/api/pay/bank", { grade: 8, month: await month(), slip: PNG }, s.as);
  const res = await get("/api/admin/students.csv", auth), raw = Buffer.from(await res.arrayBuffer());
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="students-\d{4}-\d\d-\d\d\.csv"$/);
  assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], "Excel needs this to read Sinhala names");
  const p = s.phone, phone = `"${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}"`;
  assert.ok(raw.toString().includes(`"'=HYPERLINK(""http://evil.example"",""x"")","'@Galle, South","13",${phone},"Grade 6, Grade 8",`), raw.toString());
  const money = await (await get("/api/admin/payments.csv", auth)).text();
  assert.match(money, /"'=HYPERLINK[^\r]*"Grade 8","\d{4}-\d\d","2000\.00","Bank transfer","Slip to check","Real","","",""\r\n/);
  for (const line of [...raw.toString().slice(1).split("\r\n"), ...money.split("\r\n")]) assert.doesNotMatch(line, /(^|,)"\s*[=+@-]/);
  const file = path.join(dir, "restored.db"), backup = await get("/api/admin/backup", auth);
  assert.match(backup.headers.get("content-disposition"), /^attachment; filename="maths-site-backup-/);
  fs.writeFileSync(file, Buffer.from(await backup.arrayBuffer()));
  const copy = new DatabaseSync(file);
  assert.equal(copy.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM students").get().n, (await (await get("/api/admin/students", auth)).json()).students.length);
  copy.close();
  assert.equal(fs.readdirSync(path.join(dir, "data")).some((f) => f.startsWith("backup")), false, "no copy is left on the server");
});
test("admin page: every screen in the menu is there once, and has a script that fills it", async () => {
  const html = await (await get("/admin", auth)).text(), scripts = [...html.matchAll(/<script src="(\/admin[\w-]*\.js)"/g)].map((m) => m[1]);
  const code = (await Promise.all(scripts.map(async (p) => { const res = await get(p); assert.equal(res.status, 200, p); return res.text(); }))).join("\n");
  const screens = [...code.split("const SCREENS = [")[1].split("].map(")[0].matchAll(/^    \["([\w/]+)", "([^"]+)"/gm)], ids = screens.map((m) => m[1]);
  assert.deepEqual([...new Set(screens.map((m) => m[2]))], ["Today", "Classes", "Attendance", "Students", "Payments", "Learning", "Announcements", "Reports", "Website pages", "Assistants", "Settings"]);
  assert.deepEqual([...html.matchAll(/data-page="([^"]+)"/g)].map((m) => m[1]).sort(), [...ids].sort());
  for (const id of ids.filter((x) => x !== "settings/backup")) assert.ok(code.includes(`openers.${id} = `) || code.includes(`openers["${id}"] = `), id);
  // An id that is used twice, or that the script looks for and is not there, breaks a screen
  const all = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(all).size, all.length);
  for (const [, id] of code.matchAll(/\$\("#([\w-]+)"\)/g)) assert.ok(all.includes(id), id);
  // Only sir's words in the list: an assistant's menu is made from these
  for (const id of ["students", "reports", "assistants", "settings/bank", "settings/login", "settings/backup"]) assert.match(code, new RegExp(`\\["${id}", "[^"]+", "[^"]+", "sir"`), id);
});
test("admin page: the scanner is easy to find", async () => {
  const html = await (await get("/admin", auth)).text(), code = await (await get("/admin.js")).text();
  const list = vm.runInNewContext(`[${code.split("const SCREENS = [")[1].split("  ].map(")[0]}]`);
  // The first four parts are at the bottom on a phone
  assert.deepEqual([...new Set(list.map((s) => s[1]))].slice(0, 4), ["Today", "Classes", "Attendance", "Students"]);
  for (const word of ["qr", "scan", "scanner", "card", "attendance"]) assert.ok([...list.find((s) => s[0] === "attendance")].join(" ").toLowerCase().includes(word), word);
  for (const s of list.filter((x) => x[1] === "Attendance")) assert.equal(s[3], "attendance", s[0]);
  assert.match(html, /<button[^>]*id="scan-today"[^>]*data-can="attendance"/);
});
test("admin page: the side menu has every part once, in its group, and Today keeps the income hidden", async () => {
  const html = await (await get("/admin", auth)).text(), code = await (await get("/admin.js")).text(), today = await (await get("/admin-today.js")).text();
  const areas = JSON.parse(JSON.stringify(vm.runInNewContext(code.match(/const AREAS = (\[\[.*\]\]);/)[1]))), groups = [...new Set([...code.split("const SCREENS = [")[1].split("].map(")[0].matchAll(/^    \["[\w/]+", "([^"]+)"/gm)].map((m) => m[1]))];
  assert.deepEqual(areas, [["", ["Today"]], ["Teaching", ["Classes", "Attendance", "Learning"]], ["People", ["Students", "Payments", "Announcements", "Reports"]], ["Site", ["Website pages", "Assistants", "Settings"]]]);
  assert.deepEqual(areas.flatMap((a) => [...a[1]]).sort(), [...groups].sort());
  // Each number card opens its screen, and waits for the permission of that screen
  for (const [part, href] of [["sir", "#/students"], ["payments", "#/payments"], ["payments", "#/payments/unpaid"], ["payments", "#/payments/waiting"]]) assert.match(html, new RegExp(`<div class="number[^>]*data-can="${part}"[^>]*><div><a[^>]*href="${href}"`), href);
  // No amount is in the page until the eye is pressed, it is hidden again when Today opens, and no browser remembers it
  assert.match(today, /let income = null, shown = false;/);
  assert.match(today, /openers\.today = async \(args, still\) => \{\s*drawHello\(\);\s*hide\(\);/);
  assert.match(today, /const hide = \(\) => \{ shown = false; drawIncome\(\); \};/);
  assert.equal((today.match(/localStorage\.setItem\("([^"]+)"/g) || []).join(), 'localStorage.setItem("setup"');
  const greeting = vm.runInNewContext(today.match(/const greeting = (.*);/)[1]);
  assert.deepEqual([0, 11, 12, 16, 17, 23].map(greeting), ["Good morning", "Good morning", "Good afternoon", "Good afternoon", "Good evening", "Good evening"]);
});
test("admin page: the income of 6 months is right, and only for those with Payments", async () => {
  const s = await clockSite("income", "2027-01-20T10:00:00+05:30"), sir = await s.sir(), see = async (c = sir) => s.send("/api/admin/income", null, c);
  const empty = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((month) => ({ month, cents: 0, count: 0 }));
  assert.deepEqual((await see()).value, { months: empty });
  assert.equal((await s.send("/api/admin/class", { grade: 8, day: "Friday", start: "16:00", end: "18:00", hallDay: "", hallTime: "", hall: "", price: "2,000" }, sir)).status, 200);
  await s.join("Income One", "0771234567", [8]);
  await s.join("Income Two", "0771234568", [8]);
  const [one, two] = (await s.send("/api/admin/students", null, sir)).value.students, cash = async (student, month, amount) => { const res = await s.send("/api/admin/cash", { grade: 8, student: student.id, month, amount, date: "2027-01-20" }, sir); assert.equal(res.status, 200, res.text); return res.value.id; };
  await cash(one, "2027-01", "2,000");
  await cash(one, "2026-12", "1,500");
  await cash(two, "2027-02", "2,000"); // paid early, for a month that is not here yet
  const wrong = await cash(two, "2027-01", "2,000");
  assert.deepEqual((await see()).value.months.slice(-2), [{ month: "2026-12", cents: 150000, count: 1 }, { month: "2027-01", cents: 400000, count: 2 }]);
  assert.equal((await s.send("/api/admin/cash-cancel", { id: wrong, reason: "Wrong student" }, sir)).status, 200);
  assert.deepEqual((await see()).value.months.at(-1), { month: "2027-01", cents: 200000, count: 1 }, "a cancelled payment does not count");
  assert.equal((await s.send("/api/admin/waiting", null, sir)).value.students, 2);
  for (const [user, can, status] of [["money", ["payments"], 200], ["others", ["attendance", "homework", "questions", "marks", "papers", "announcements", "classes"], 403]]) {
    await s.send("/api/admin/assistant", { user, password: "green-lamp-42", can }, sir);
    const as = (await s.send("/api/login", { user, password: "green-lamp-42" })).cookie, got = await see(as);
    assert.equal(got.status, status, user);
    if (status === 403) assert.doesNotMatch(got.text, /cents/);
    assert.equal("students" in (await s.send("/api/admin/waiting", null, as)).value, false, "the number of students is for sir only");
  }
});
test("admin page: today's physical classes, for the Scan button", async () => {
  const s = await clockSite("hall-today", "2027-04-20T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("Hall Kid", "0771234567", [8]), see = async (c = sir) => s.send("/api/admin/hall-today", null, c); // a Tuesday
  const set = async (grade, hallDay, hallTime, hall) => assert.equal((await s.send("/api/admin/class", { grade, day: "Friday", start: "16:00", end: "18:00", hallDay, hallTime, hall, price: "2,000" }, sir)).status, 200);
  for (const g of [6, 7, 8]) await set(g, "", "", "");
  assert.deepEqual((await see()).value, { today: "2027-04-20", classes: [] });
  await set(8, "Tuesday", "4.00 PM", "Town Hall, Galle");
  await set(7, "Friday", "5.00 PM", "Town Hall, Galle");
  await set(6, "", "", "none");
  assert.deepEqual((await see()).value.classes, [{ grade: 8, time: "4.00 PM", hall: "Town Hall, Galle" }]);
  await set(7, "Tuesday", "6.00 PM", "Town Hall, Galle");
  assert.deepEqual((await see()).value.classes.map((c) => c.grade), [7, 8]);
  for (const [user, can, status] of [["door", ["attendance"], 200], ["money", ["payments"], 403]]) {
    assert.equal((await s.send("/api/admin/assistant", { user, password: "green-lamp-42", can }, sir)).status, 200);
    assert.equal((await see((await s.send("/api/login", { user, password: "green-lamp-42" })).cookie)).status, status, user);
  }
  assert.deepEqual([(await see(kid)).status, (await see("")).status], [401, 401]);
  // Midnight in Sri Lanka, not in London
  s.now = Date.parse("2027-04-21T00:30:00+05:30");
  assert.deepEqual((await see(await s.sir())).value, { today: "2027-04-21", classes: [] });
});
// Sir adds a brother or sister. The family changes to the new one, and this gives back their id.
const addTo = async (id, value, headers) => post("/api/admin/sibling", { id, name: "Bad", town: "Matara", age: 11, ...value }, headers ?? await sirNow());
const sibling = async (s, name) => {
  const res = await addTo((await s.me()).student.id, { name });
  assert.equal(res.status, 200);
  const { id } = await res.json();
  assert.equal((await post("/api/student/switch", { id }, s.as)).status, 200);
  return id;
};
const meAs = async (s, id) => (await get(`/api/me?student=${id}`, s.as)).json();
test("family: up to 5 students on one number, and switching between them", async () => {
  const s = await join("Family First"), first = (await s.me()).student.id;
  const sir = await sirNow();
  for (const [headers, status] of [[{}, 401], [s.as, 401], [{ ...sir, Origin: "https://evil.example" }, 403]]) assert.equal((await addTo(first, { name: "Not Added" }, headers)).status, status);
  for (const [bad, status] of [[{ name: "" }, 400], [{ town: "" }, 400], [{ age: 3 }, 400], [{ id: 99999 }, 404], [{ name: "family FIRST" }, 409]]) assert.equal((await addTo(first, bad, sir)).status, status, JSON.stringify(bad));
  // The family cannot do it: the old address is gone
  assert.equal((await post("/api/student/add", { name: "Not Added", town: "Galle", age: 12 }, s.as)).status, 405);
  assert.deepEqual((await s.me()).students.map((x) => x.name), ["Family First"]);
  const second = await sibling(s, "Family Second");
  let me = await s.me();
  assert.deepEqual([me.student.id, me.student.town, me.grades, me.students.map((x) => x.name)], [second, "Matara", [], ["Family First", "Family Second"]]);
  assert.equal((await post("/api/student/switch", { id: first }, s.as)).status, 200);
  assert.deepEqual([(await s.me()).student.name, (await s.me()).grades], ["Family First", [8]]);
  for (const n of ["Third", "Fourth", "Fifth"]) await sibling(s, `Family ${n}`);
  assert.equal((await addTo(first, { name: "Family Sixth" }, sir)).status, 409);
  const res = await post("/api/login", { user: s.phone, password: "secret-123" });
  me = await (await get("/api/me", { Cookie: res.headers.get("set-cookie").split(";")[0] })).json();
  assert.equal(me.students.length, 5, "one login for all");
});
test("family: classes, payments, enrolment fee, attendance and Not paid are separate", async () => {
  on("2028-05-10T04:00:00Z");
  const s = await join("Sep One"), one = (await s.me()).student.id, two = await sibling(s, "Sep Two"), sir = await sirNow();
  assert.deepEqual([(await meAs(s, one)).grades, (await meAs(s, two)).grades], [[8], []]);
  await post("/api/admin/settings", { enrolFeeOn: true, enrolFee: "500" }, sir);
  assert.deepEqual([(await meAs(s, one)).feeDue, (await meAs(s, two)).feeDue], [0, 50000]);
  assert.equal((await post("/api/enrol", { grade: 8, student: two }, s.as)).status, 402);
  await post("/api/admin/settings", { enrolFeeOn: false, enrolFee: "500" }, sir);
  assert.equal((await post("/api/enrol", { grade: 8, student: two }, s.as)).status, 200);
  // Sep Two is chosen, but the page that pays was opened for Sep One
  const paid = await post("/api/pay/bank", { grade: 8, month: "2028-05", slip: PNG, student: one }, s.as);
  assert.equal(paid.status, 200);
  assert.equal((await post("/api/pay/card", { grade: 8, month: "2028-05", student: one }, s.as)).status, 409);
  assert.equal((await post("/api/pay/card", { grade: 8, month: "2028-05", student: two }, s.as)).status, 200, "the other one still owes");
  assert.equal(lastBody.customer.name, "Sep Two");
  assert.deepEqual([(await meAs(s, one)).payments.length, (await meAs(s, two)).payments.length], [1, 0]);
  const owing = (await (await get("/api/admin/unpaid", sir)).json()).grades.find((g) => g.grade === 8).students.filter((x) => x.name.startsWith("Sep"));
  assert.deepEqual(owing, [{ id: two, name: "Sep Two", phone: `94${s.phone.slice(1)}`, lang: "en" }]);
  await post("/api/admin/link", { grade: 8, url: "https://zoom.us/j/8" }, sir);
  on("2028-05-12T10:30:00Z"); // a Friday, class time
  assert.equal((await get(`/api/join?grade=8&student=${one}`, s.as)).status, 302);
  const sheet = await (await get("/api/admin/attendance?grade=8", await sirNow())).json(), only = (l) => l.map((x) => x.name).filter((n) => n.startsWith("Sep"));
  assert.deepEqual([only(sheet.joined), only(sheet.missed)], [["Sep One"], ["Sep Two"]]);
  await post("/api/leave", { grade: 8, student: two }, s.as);
  assert.deepEqual([(await meAs(s, one)).grades, (await meAs(s, two)).grades], [[8], []]);
  await realTime();
});
test("family: another family's students cannot be seen or changed", async () => {
  const mine = await join("Mine"), theirs = await join("Theirs"), id = (await theirs.me()).student.id;
  await post("/api/admin/material", { grade: 8, kind: "recording", title: "Private", url: "https://youtu.be/x" }, auth);
  const m = (await theirs.me()).materials[8][0].id;
  assert.equal((await meAs(mine, id)).student.name, "Mine");
  assert.equal(JSON.stringify(await meAs(mine, id)).includes("Theirs"), false);
  for (const [p, v] of [["student/switch", { id }], ["enrol", { grade: 6, student: id }], ["leave", { grade: 8, student: id }], ["pay/card", { grade: 8, month: await month(), student: id }], ["pay/bank", { grade: 8, month: await month(), slip: PNG, student: id }]]) assert.equal((await post(`/api/${p}`, v, mine.as)).status, 403, p);
  for (const bad of [String(id), [id], {}, 0, -1]) assert.equal((await post("/api/enrol", { grade: 6, student: bad }, mine.as)).status, 403, JSON.stringify(bad));
  for (const p of [`join?grade=8&student=${id}`, `material?id=${m}&student=${id}`, "join?grade=8&student=x"]) assert.equal((await get(`/api/${p}`, mine.as)).status, 403, p);
  const after = await theirs.me();
  assert.deepEqual([after.grades, after.payments, after.student.name], [[8], [], "Theirs"]);
  assert.equal((await mine.me()).student.name, "Mine");
  await post("/api/admin/material-remove", { id: m }, auth);
});
test("family: sir sees each student, and removes or corrects one without the others", async () => {
  const s = await join("Keep Me"), keep = (await s.me()).student.id, drop = await sibling(s, "Drop Me"), other = await join("Other Number");
  const list = async () => (await (await get("/api/admin/students", auth)).json()).students;
  assert.deepEqual((await list()).filter((x) => x.phone === `94${s.phone.slice(1)}`).map((x) => [x.name, x.shares]), [["Drop Me", ["Keep Me"]], ["Keep Me", ["Drop Me"]]]);
  const fix = (v) => post("/api/admin/student", { id: keep, name: "Kept Well", town: "Kandy", age: 14, phone: s.phone, ...v }, auth);
  for (const [bad, status] of [[{ name: "" }, 400], [{ age: 99 }, 400], [{ phone: "12" }, 400], [{ id: 99999 }, 404], [{ phone: other.phone }, 409]]) assert.equal((await fix(bad)).status, status, JSON.stringify(bad));
  assert.equal((await fix({ phone: "0755555555" })).status, 200);
  assert.deepEqual([(await meAs(s, keep)).student.name, (await meAs(s, drop)).student.phone], ["Kept Well", "94755555555"]);
  assert.equal((await post("/api/admin/remove", { id: drop }, auth)).status, 200);
  const me = await s.me();
  assert.deepEqual([me.student.name, me.grades, me.students.length], ["Kept Well", [8], 1], "still logged in");
  assert.equal((await post("/api/login", { user: "0755555555", password: "secret-123" })).status, 200);
  await sibling(s, "Same Password");
  const { password } = await (await post("/api/admin/password", { id: keep }, auth)).json();
  assert.equal((await s.me()).student, null, "a new password ends the family's logins");
  assert.equal((await post("/api/login", { user: "0755555555", password })).status, 200);
  for (const x of (await list()).filter((y) => y.phone === "94755555555")) await post("/api/admin/remove", { id: x.id }, auth);
  assert.equal((await post("/api/login", { user: "0755555555", password })).status, 401, "the account goes with the last student");
  assert.equal((await post("/api/signup", { name: "New Start", town: "Galle", age: 12, phone: "0755555555", password: "secret-123" })).status, 200);
});
test("an older database is backed up, then changed, and nothing is lost", async () => {
  const data = path.join(dir, "older"), token = "c".repeat(64), salt = "ab".repeat(16), file = path.join(data, "site.db");
  fs.mkdirSync(data);
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE students (id INTEGER PRIMARY KEY, created TEXT NOT NULL, name TEXT NOT NULL, town TEXT NOT NULL, age INTEGER NOT NULL, phone TEXT NOT NULL UNIQUE, password TEXT NOT NULL);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, until INTEGER NOT NULL);
    CREATE TABLE enrolments (student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, created TEXT NOT NULL, PRIMARY KEY (student, grade));
    CREATE TABLE attendance (student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, starts INTEGER NOT NULL, joined TEXT NOT NULL, PRIMARY KEY (student, grade, starts));
    CREATE TABLE orders (id TEXT PRIMARY KEY, token TEXT NOT NULL, created TEXT NOT NULL, student INTEGER REFERENCES students (id) ON DELETE SET NULL, name TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, grade INTEGER NOT NULL, month TEXT NOT NULL,
      cents INTEGER NOT NULL, method TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, checkout TEXT, slip TEXT, note TEXT, updated TEXT NOT NULL);`);
  const pass = `${salt}:${scryptSync("old-pass", salt, 32).toString("hex")}`;
  for (const [id, name] of [[3, "Old Three"], [7, "Old Seven"]]) {
    old.prepare("INSERT INTO students VALUES (?, 'x', ?, 'Galle', 12, ?, ?)").run(id, name, `9476000000${id}`, pass);
    old.prepare("INSERT INTO enrolments VALUES (?, 8, '2026-01-01')").run(id);
  }
  old.prepare("INSERT INTO sessions VALUES (?, 7, ?)").run(createHash("sha256").update(token).digest("hex"), Date.now() + 1e9);
  old.exec("INSERT INTO attendance VALUES (7, 8, 1767349800000, '2026-01-02'); INSERT INTO orders VALUES ('AM-OLD', 't', 'x', 7, 'Old Seven', '94760000007', 'fee', 8, '2026-01', 200000, 'bank', 'live', 'paid', NULL, NULL, NULL, 'x')");
  old.close();
  for (const round of ["first start", "second start"]) {
    const site = createApp({ ...env, DATA_DIR: data }, { log: quiet }), at = await listen(site);
    const me = await (await fetch(at + "/api/me", { headers: { Cookie: `session=${token}` } })).json();
    assert.deepEqual([me.student.id, me.student.name, me.student.phone, me.grades, me.payments.length], [7, "Old Seven", "94760000007", [8], 1], round);
    const login = await fetch(at + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: "0760000003", password: "old-pass" }) });
    assert.equal(login.status, 200, round);
    await close(site);
    assert.equal(fs.readdirSync(path.join(data, "backups")).length, 1, "one backup, made only once");
  }
  const copy = new DatabaseSync(path.join(data, "backups", fs.readdirSync(path.join(data, "backups"))[0])), changed = new DatabaseSync(file);
  assert.equal(copy.prepare("SELECT phone FROM students WHERE id = 7").get().phone, "94760000007", "the backup is the old one");
  assert.deepEqual([changed.prepare("PRAGMA foreign_key_check").all().length, changed.prepare("SELECT COUNT(*) AS n FROM attendance WHERE student = 7").get().n], [0, 1]);
  changed.exec("DELETE FROM students WHERE id = 7");
  assert.deepEqual([changed.prepare("SELECT COUNT(*) AS n FROM attendance").get().n, changed.prepare("SELECT student FROM orders").get().student], [0, null], "the links between tables still work");
  copy.close();
  changed.close();
});
test("Privacy page: linked at the bottom of every page and beside Create account", async () => {
  const page = async (p, as) => (await get(p, as)).text();
  for (const p of ["/", "/courses.html", "/account.html", "/classes.html", "/my-classes.html", "/pay.html", "/thanks.html", "/privacy.html", "/quiz.html", "/marks.html", "/homework.html", "/questions.html", "/papers.html", "/announcements.html", "/report.html", "/checkin.html", "/admin"]) assert.match(await page(p, auth), /<footer class="(?:foot|base)">(?:(?!<\/footer>)[\s\S])*<a href="\/?privacy\.html">Privacy<\/a>/, p);
  assert.match(await page("/account.html"), />Create account<\/button><a href="privacy\.html"/);
  const text = await page("/privacy.html");
  for (const word of ["Name, town and age", "WhatsApp number", "Classes", "Payments", "Bank slips", "Attendance", "Quizzes and marks", "Homework", "Questions", "Monthly reports", "past papers", "QR card", "cash", "assistant", "the place, the time and the camera", "payments.lk", "Correct or delete", "Photos on Our Students"]) assert.ok(text.includes(word), word);
});
// A site of its own, so the login of the other tests stays as it is
const ownSite = async (name) => {
  const own = { ...env, DATA_DIR: path.join(dir, name) }, site = createApp(own, { log: quiet }), at = await listen(site);
  extra.push(site);
  const send = (p, v, c = "", more = {}) => fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json", Cookie: c, ...more }, body: JSON.stringify(v) });
  const login = async (user, password) => { const res = await send("/api/login", { user, password }); return { status: res.status, error: (await res.json()).error, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") }; };
  const open = async (c) => (await fetch(at + "/api/admin/orders", { headers: { Cookie: c } })).status;
  return { own, site, at, send, login, open };
};
const NEW = { current: PASS, user: "Amila2026", password: "blue-kite-77", again: "blue-kite-77" };
test("login details: changed with the current password, and then .env stops working", async () => {
  const { own, site, at, send, login, open } = await ownSite("login");
  const here = await login("sir", PASS), phone = await login("sir", PASS), change = (v, c = here.cookie, more) => send("/api/admin/login", { ...NEW, ...v }, c, more);
  assert.equal((await change({}, "")).status, 401);
  assert.equal((await change({}, here.cookie, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await change({ current: "wrong" })).status, 403);
  for (const bad of [{ user: "ab" }, { user: "a".repeat(31) }, { user: "two words" }, { user: "0771234567" }, { user: "94771234567" }, { user: 5 }, { password: "short-7", again: "short-7" }, { password: "12345678", again: "12345678" }, { again: "blue-kite-78" }, { password: "", again: "" }, { password: PASS, again: PASS }]) assert.equal((await change(bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual([await open(here.cookie), await open(phone.cookie)], [200, 200], "nothing changed yet");
  const res = await change({});
  assert.deepEqual([res.status, await res.json()], [200, { user: "Amila2026", own: true }]);
  assert.deepEqual([await open(here.cookie), await open(phone.cookie)], [200, 401], "only this device stays logged in");
  assert.deepEqual([(await login("sir", PASS)).status, (await login("Amila2026", PASS)).status, (await login("sir", NEW.password)).status], [401, 401, 401]);
  assert.equal((await login("sir", PASS)).error, (await login("Amila2026", "wrong")).error, "the answer does not give the user name away");
  const again2 = await login(" amila2026 ", NEW.password);
  assert.equal(again2.status, 200);
  // The user name alone. The password stays, and other devices are logged out again.
  assert.equal((await change({ current: NEW.password, user: "Teacher7", password: "", again: "" })).status, 200);
  assert.deepEqual([await open(here.cookie), await open(again2.cookie)], [200, 401]);
  assert.equal((await login("Teacher7", NEW.password)).status, 200);
  assert.equal((await change({ current: NEW.password, password: PASS, again: PASS })).status, 400, "the .env password cannot come back");
  // Never as plain text, and never on the public pages
  for (const f of ["site.db", "site.db-wal"]) if (fs.existsSync(path.join(own.DATA_DIR, f))) assert.equal(fs.readFileSync(path.join(own.DATA_DIR, f)).includes(NEW.password), false);
  const page = await (await fetch(at + "/details.js")).text();
  assert.equal(/Teacher7|[0-9a-f]{32}:/.test(page), false);
  for (let i = 0; i < 10; i++) assert.equal((await change({ current: "guess" })).status, 403);
  assert.equal((await change({ current: "guess" })).status, 429, "guessing the current password is slowed down");
  await close(site);
  // After a restart, even with no password in .env
  const next = createApp({ ...own, ADMIN_PASSWORD: "" }, { log: quiet }), at2 = await listen(next);
  const back = await fetch(at2 + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: "Teacher7", password: NEW.password }) });
  assert.equal(back.status, 200);
  await close(next);
});
test("login details: the recovery command gives a new password while the site runs", async () => {
  await assert.rejects(resetLogin({ DATA_DIR: path.join(dir, "nothing-here") }), /Start the site once/);
  const { own, site, send, login, open } = await ownSite("recovery"), first = await login("sir", PASS);
  await send("/api/admin/login", NEW, first.cookie);
  for (let i = 0; i < 11; i++) await login("Amila2026", "forgot-it");
  assert.equal((await login("Amila2026", "forgot-it")).status, 429);
  // The real command, as it is typed on the server
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("../server.js", import.meta.url)), "reset-login"], { env: { ...process.env, DATA_DIR: own.DATA_DIR }, encoding: "utf8" });
  const [, user, password] = out.match(/User name: (\S+)\s+New password: (\S+)/);
  assert.equal(user, "Amila2026");
  assert.equal(await open(first.cookie), 401, "older logins end");
  assert.equal((await login(user, NEW.password)).status, 401);
  assert.equal((await login(user, password)).status, 200, "works at once, even after too many wrong tries");
  assert.equal((await login("sir", PASS)).status, 401, "the .env password stays off");
  await close(site);
});
// A quiz for Grade 8, open on 7 June 2028 from 16:00 to 18:00 in Sri Lanka (10:30 to 12:30 UTC), 30 minutes long
const REAL_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const Q = (more = {}) => ({ text: "What is 1/2 + 1/4?", answers: ["[3/4]", "[2/6]", "1"], correct: 0, marks: 2, picture: null, explanation: "SECRET-WHY", ...more });
const QUIZ = (more = {}) => ({ grade: 8, title: "Fractions", opens: "2028-06-07T16:00", closes: "2028-06-07T18:00", minutes: 30, questions: [Q(), Q({ text: "x^2 = 9", answers: ["3 or -3", "9"], marks: 3 })], ...more });
// More grades, and a network of their own for each new student, or the sign-up limit would stop the tests
const quizDay = async () => { env.TRUST_PROXY = "1"; write({ classes: Object.fromEntries([6, 7, 8, 9, 10, 11].map((g) => [g, { price: "" }])) }); on("2028-06-07T04:00:00Z"); };
const quizDayOver = async () => { delete env.TRUST_PROXY; write({}); await realTime(); };
const saveQuiz = async (sir, more = {}) => { const res = await post("/api/admin/quiz", QUIZ(more), sir); assert.equal(res.status, 200, JSON.stringify(more)); return (await res.json()).id; };
const quizPage = async (s, id, student) => (await get(`/api/quiz?id=${id}${student ? `&student=${student}` : ""}`, s.as)).json();
const doQuiz = (s, step, quiz, more = {}) => post(`/api/quiz/${step}`, { quiz, ...more }, s.as);
test("quiz: drafts may have gaps, and publishing needs a whole quiz", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Draft Reader");
  for (const bad of [{ title: "" }, { grade: 12 }, { opens: "soon" }, { opens: "2028-02-31T10:00" }, { minutes: 0 }, { minutes: 1.5 }, { minutes: "ten" }, { questions: null }, { questions: Array(61).fill(Q()) }, { questions: [Q({ marks: 0 })] }, { questions: [Q({ correct: 3 })] }, { questions: [Q({ answers: ["1", "2", "3", "4", "5", "6"] })] }, { questions: [Q({ picture: "../site.db" })] }, { questions: [Q({ picture: `${"a".repeat(32)}.png` })] }, { questions: [Q({ text: 5 })] }]) assert.equal((await post("/api/admin/quiz", QUIZ(bad), sir)).status, 400, JSON.stringify(bad).slice(0, 90));
  const id = await saveQuiz(sir, { opens: "", closes: "", minutes: null, questions: [Q({ text: "", answers: ["", ""], correct: -1 })] });
  assert.equal((await get(`/api/quiz?id=${id}`, s.as)).status, 404, "a draft is not seen by students");
  assert.deepEqual((await s.me()).quizzes[8], []);
  assert.equal((await doQuiz(s, "start", id)).status, 404);
  assert.equal((await post("/api/admin/quiz-status", { id, publish: true }, sir)).status, 400);
  for (const gap of [{ opens: "" }, { closes: "2028-06-07T16:00" }, { opens: "2028-06-06T10:00", closes: "2028-06-06T11:00" }, { minutes: null }, { questions: [] }, { questions: [Q({ text: " " })] }, { questions: [Q({ answers: ["1"] })] }, { questions: [Q({ answers: ["1", ""] })] }, { questions: [Q({ answers: ["1", "1"] })] }, { questions: [Q({ correct: -1 })] }]) assert.equal((await post("/api/admin/quiz", { ...QUIZ(gap), id, publish: true }, sir)).status, 400, JSON.stringify(gap));
  assert.equal((await post("/api/admin/quiz", { ...QUIZ(), id, publish: true }, sir)).status, 200);
  assert.deepEqual((await s.me()).quizzes[8].map((q) => [q.title, q.state, q.count, q.total]), [["Fractions", "soon", 2, 5]]);
  assert.equal((await doQuiz(s, "start", id)).status, 403, "not open yet");
  assert.equal((await post("/api/admin/quiz-status", { id, publish: false }, sir)).status, 200);
  assert.deepEqual((await s.me()).quizzes[8], []);
  const copy = (await (await post("/api/admin/quiz-copy", { id, grade: 9 }, sir)).json()).id, full = await (await get(`/api/admin/quiz?id=${copy}`, sir)).json();
  assert.deepEqual([full.grade, full.status, full.questions, full.opens], [9, "draft", QUIZ().questions, "2028-06-07T16:00"]);
  for (const x of [id, copy]) assert.equal((await post("/api/admin/quiz-remove", { id: x }, sir)).status, 200);
  await quizDayOver();
});
test("quiz: one try, saved answers, marked on the server, and answers only after it closes", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Quiz One"), other = await join("Quiz Two"), away = await join("Quiz Away", [6]), never = await join("Quiz Never");
  const id = await saveQuiz(sir, { publish: true });
  const clean = (v, who) => assert.equal(/correct|explanation|SECRET/.test(JSON.stringify(v)), false, who);
  assert.equal((await get(`/api/quiz?id=${id}`)).status, 401);
  assert.equal((await get(`/api/quiz?id=${id}`, away.as)).status, 403, "another grade");
  on("2028-06-07T10:30:00Z");
  assert.equal((await doQuiz(away, "start", id)).status, 403);
  assert.equal((await doQuiz(s, "answer", id, { answers: {} })).status, 409, "not started");
  const before = await quizPage(s, id);
  assert.deepEqual([before.quiz.state, before.questions], ["open", undefined], "no questions before the start");
  const page = await (await doQuiz(s, "start", id)).json(), [q1, q2] = page.questions;
  clean(page, "during the quiz");
  assert.equal(page.ends - page.now, 30 * 60_000);
  assert.equal((await doQuiz(s, "answer", id, { answers: { [q1.id]: 1, [q2.id]: 1 } })).status, 200);
  assert.equal((await doQuiz(s, "answer", id, { answers: { [q1.id]: 0 } })).status, 200, "changed");
  for (const answers of [{ [q1.id]: 3 }, { [q1.id]: -1 }, { [q1.id]: "0" }, { 999999: 0 }, { __proto__x: 0 }, [0], "x", null]) assert.equal((await doQuiz(s, "answer", id, { answers })).status, 400, JSON.stringify(answers));
  on("2028-06-07T10:50:00Z");
  const again = await (await doQuiz(s, "start", id)).json();
  assert.deepEqual([again.ends, again.answers], [page.ends, { [q1.id]: 0, [q2.id]: 1 }], "starting again gives no new time, and the answers are there");
  const done = await (await doQuiz(s, "submit", id, { score: 99 })).json();
  assert.deepEqual([done.quiz.state, done.quiz.score, done.quiz.total, done.questions], ["done", 2, 5, undefined]);
  clean(done, "before it closes");
  assert.equal((await doQuiz(s, "answer", id, { answers: { [q2.id]: 0 } })).status, 409, "no changes afterwards");
  assert.equal((await (await doQuiz(s, "submit", id, { answers: { [q2.id]: 0 } })).json()).quiz.score, 2);
  assert.equal((await (await doQuiz(s, "start", id)).json()).quiz.state, "done", "one try");
  clean(await s.me(), "My classes");
  // The time ends by itself, with the page closed. Starting late gives only the time that is left.
  on("2028-06-07T12:20:00Z");
  const late = await (await doQuiz(other, "start", id)).json();
  assert.equal(late.ends, Date.parse("2028-06-07T12:30:00Z"));
  await doQuiz(other, "answer", id, { answers: { [q2.id]: 0 } });
  on("2028-06-07T12:29:59Z");
  clean(await quizPage(other, id), "one second before");
  on("2028-06-07T12:30:00Z");
  assert.equal((await doQuiz(other, "answer", id, { answers: { [q1.id]: 0 } })).status, 409, "too late");
  const end = await quizPage(other, id);
  assert.deepEqual([end.quiz.score, end.questions.map((q) => q.correct), end.questions[0].explanation, end.answers], [3, [0, 0], "SECRET-WHY", { [q2.id]: 0 }]);
  assert.equal((await doQuiz(never, "start", id)).status, 403, "closed");
  assert.equal((await quizPage(never, id)).quiz.state, "missed");
  // Sir cannot open it again now that the answers are out
  assert.equal((await post("/api/admin/quiz", QUIZ({ id, closes: "2028-06-09T18:00" }), await sirNow())).status, 409);
  assert.equal((await post("/api/admin/quiz-status", { id, publish: false }, await sirNow())).status, 409);
  await post("/api/admin/quiz-remove", { id }, await sirNow());
  assert.equal((await get(`/api/quiz?id=${id}`, s.as)).status, 404);
  await quizDayOver();
});
test("quiz: questions are locked once a student has started", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Lock Student"), id = await saveQuiz(sir, { publish: true });
  const change = (more) => post("/api/admin/quiz", QUIZ({ id, ...more }), sir);
  assert.equal((await change({ questions: [Q({ marks: 4 })] })).status, 200, "free to change before that");
  assert.equal((await change({ questions: [] })).status, 400, "a published quiz stays whole");
  assert.equal((await change({})).status, 200);
  on("2028-06-07T11:00:00Z");
  await doQuiz(s, "start", id);
  for (const more of [{ questions: [Q()] }, { questions: [Q({ correct: 1 }), QUIZ().questions[1]] }, { minutes: 60 }, { opens: "2028-06-07T15:00" }, { grade: 9 }, { closes: "2028-06-07T17:59" }, { closes: "" }]) assert.equal((await change(more)).status, 409, JSON.stringify(more).slice(0, 80));
  assert.equal((await post("/api/admin/quiz-status", { id, publish: false }, sir)).status, 409);
  assert.equal((await change({ title: "New title", closes: "2028-06-07T19:00" })).status, 200);
  assert.deepEqual([(await quizPage(s, id)).quiz.title, (await quizPage(s, id)).questions.length], ["New title", 2]);
  await post("/api/admin/quiz-remove", { id }, sir);
  await quizDayOver();
});
test("quiz: brothers and sisters have their own try and marks", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Quiz Sister"), one = (await s.me()).student.id, two = await sibling(s, "Quiz Brother"), stranger = await join("Quiz Stranger");
  const id = await saveQuiz(sir, { publish: true });
  on("2028-06-07T10:40:00Z");
  assert.equal((await doQuiz(s, "start", id, { student: two })).status, 403, "the brother is not in this grade");
  await post("/api/enrol", { grade: 8, student: two }, s.as);
  const page = await (await doQuiz(s, "start", id, { student: one })).json(), q = page.questions[0].id;
  await doQuiz(s, "answer", id, { student: one, answers: { [q]: 0 } });
  assert.equal((await quizPage(s, id, two)).quiz.state, "open");
  assert.deepEqual((await (await doQuiz(s, "start", id, { student: two })).json()).answers, {});
  await doQuiz(s, "submit", id, { student: one });
  assert.deepEqual([(await quizPage(s, id, one)).quiz.score, (await quizPage(s, id, two)).quiz.state], [2, "going"]);
  for (const step of ["start", "answer", "submit"]) assert.equal((await doQuiz(stranger, step, id, { student: one, answers: {} })).status, 403, step);
  for (const p of [`quiz?id=${id}&student=${one}`, `marks?student=${one}`]) assert.equal((await get(`/api/${p}`, stranger.as)).status, 403, p);
  assert.equal((await doQuiz(s, "start", id, { student: one })).status, 200);
  assert.equal((await post("/api/quiz/start", { quiz: id }, { ...s.as, Origin: "https://evil.example" })).status, 403);
  const marks = async (student) => (await (await get(`/api/marks?student=${student}`, s.as)).json()).marks.map((m) => [m.name, m.mark, m.total]);
  assert.deepEqual([await marks(one), await marks(two)], [[["Fractions", 2, 5]], []]);
  await post("/api/admin/quiz-remove", { id }, sir);
  await quizDayOver();
});
test("quiz pictures: checked, kept out of the public folder, and only for students in the quiz", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Picture Student"), away = await join("Picture Away", [6]), add = (b, as = sir) => post("/api/admin/picture", { picture: b.toString("base64") }, as);
  const huge = Buffer.from(REAL_PNG);
  huge.writeUInt32BE(60000, 16);
  for (const bad of [Buffer.from("<svg onload=alert(1)>"), Buffer.from("%PDF-1.4"), REAL_PNG.subarray(0, 20), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("<script>alert(1)</script>")]), huge, Buffer.alloc(0)]) assert.equal((await add(bad)).status, 400);
  assert.equal((await add(Buffer.concat([REAL_PNG, Buffer.alloc(2 * 1024 * 1024)]))).status, 413);
  assert.equal((await add(REAL_PNG, s.as)).status, 401);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 1, 0x11, 0, 0xff, 0xd9]);
  assert.match((await (await add(jpg)).json()).name, /^[0-9a-f]{32}\.jpg$/);
  const { name } = await (await add(REAL_PNG)).json(), id = await saveQuiz(sir, { publish: true, questions: [Q({ picture: name }), Q({ text: "No picture" })] });
  assert.equal((await get(`/api/admin/picture?name=${name}`, sir)).status, 200);
  for (const p of ["../site.db", "..%2Fsite.db", ""]) assert.equal((await get(`/api/admin/picture?name=${p}`, sir)).status, 404, p);
  assert.equal((await get(`/data/pictures/${name}`)).status, 404);
  on("2028-06-07T10:40:00Z");
  const { questions } = await (await doQuiz(await join("Picture First"), "start", id)).json(), see = (who, q = questions[0]) => get(`/api/quiz/picture?question=${q.id}`, who);
  assert.deepEqual(questions.map((q) => q.picture), [true, false]);
  assert.deepEqual([(await see({})).status, (await see(away.as)).status, (await see(s.as)).status], [401, 403, 403], "not before the start");
  await doQuiz(s, "start", id);
  const got = await see(s.as);
  assert.deepEqual([got.status, got.headers.get("content-type"), got.headers.get("x-content-type-options")], [200, "image/png", "nosniff"]);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), REAL_PNG);
  assert.equal((await see(s.as, questions[1])).status, 404);
  await post("/api/admin/quiz-remove", { id }, sir);
  await quizDayOver();
});
test("marks: paper tests with absent students, and each student sees only their own", async () => {
  await quizDay();
  const sir = await sirNow(), a = await join("Marks Anne", [11]), b = await join("Marks Ben", [11]), c = await join("Marks Cara", [11]), out = await join("Marks Out", [6]);
  const ids = await Promise.all([a, b, c, out].map(async (s) => (await s.me()).student.id));
  const sheet = await (await get("/api/admin/mark-sheet?grade=11", sir)).json();
  assert.deepEqual(sheet.rows.map((x) => x.name), ["Marks Anne", "Marks Ben", "Marks Cara"]);
  const paper = { grade: 11, name: "Term test 1", date: "2028-06-05", total: 50, marks: [{ student: ids[0], mark: 40.5 }, { student: ids[1], mark: 20 }, { student: ids[2], mark: "absent" }] };
  const save = (more = {}, as = sir) => post("/api/admin/paper", { ...paper, ...more }, as);
  for (const bad of [{ grade: 12 }, { name: "" }, { date: "x" }, { total: 0 }, { total: "50" }, { marks: null }, ...[51, -1, "40", null, 1.234].map((mark) => ({ marks: [{ student: ids[0], mark }] })), { marks: [{ student: ids[3], mark: 5 }] }, { marks: [null] }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await save({}, a.as)).status, 401);
  assert.equal((await save({}, { ...sir, Origin: "https://evil.example" })).status, 403);
  const { id } = await (await save()).json(), tests = async () => (await (await get("/api/admin/marks?grade=11", sir)).json()).tests;
  assert.deepEqual((await tests()).map((t) => [t.name, t.count, t.absent, t.average, t.highest, t.lowest]), [["Term test 1", 2, 1, 30.25, 40.5, 20]]);
  const mine = async (s) => (await get("/api/marks", s.as)).text();
  assert.deepEqual(JSON.parse(await mine(a)).marks, [{ kind: "paper", id, grade: 11, name: "Term test 1", date: "2028-06-05", mark: 40.5, total: 50 }]);
  assert.equal(JSON.parse(await mine(c)).marks[0].mark, null, "absent");
  assert.equal(/Ben|Cara|average|highest/.test(await mine(a)), false, "nothing about others");
  assert.equal((await get("/api/marks")).status, 401);
  assert.equal((await save({ id, total: 30, marks: [] })).status, 400, "a mark is more than the new total");
  assert.equal((await tests())[0].total, 50, "and nothing changed");
  assert.equal((await save({ id, marks: [{ student: ids[1], mark: "" }, { student: ids[2], mark: 0 }] })).status, 200);
  assert.deepEqual((await tests()).map((t) => [t.count, t.absent, t.lowest]), [[2, 0, 0]]);
  // A quiz comes into the same list by itself
  const quiz = await saveQuiz(sir, { grade: 11, title: "=Quiz", publish: true });
  on("2028-06-07T10:40:00Z");
  const first = (await (await doQuiz(a, "start", quiz)).json()).questions[0].id;
  await doQuiz(a, "submit", quiz, { answers: { [first]: 0 } });
  assert.deepEqual((await tests()).map((t) => [t.name, t.kind, t.count, t.absent, t.average]), [["=Quiz", "quiz", 1, 0, 2], ["Term test 1", "paper", 2, 0, 20.25]]);
  on("2028-06-07T12:30:00Z");
  assert.equal((await tests())[0].absent, 2, "did not try, once it is closed");
  assert.deepEqual(JSON.parse(await mine(a)).marks.map((m) => m.name), ["Term test 1", "=Quiz"], "oldest first, for the graph");
  const file = await (await get("/api/admin/marks.csv?grade=11", sir)).text();
  assert.ok(file.startsWith("\uFEFF") || file.startsWith('"Date"'));
  assert.match(file, /"2028-06-05","Term test 1","Paper","Marks Anne","0\d\d \d{3} \d{4}","40\.5","50","81"\r\n/);
  assert.match(file, /"'=Quiz","Quiz","Marks Ben","[\d ]+","Did not try","5",""\r\n/);
  // Deleting a student takes their answers and marks too
  await post("/api/admin/remove", { id: ids[0] }, sir);
  assert.deepEqual((await tests()).map((t) => t.count), [0, 1]);
  await post("/api/admin/quiz-remove", { id: quiz }, sir);
  assert.equal((await post("/api/admin/paper-remove", { id }, sir)).status, 200);
  assert.deepEqual(await tests(), []);
  await quizDayOver();
});
// Homework for Grade 8, due on 7 June 2028 at 18:00 in Sri Lanka (12:30 UTC)
const work = () => path.join(dir, "data", "work");
const JPG_START = [0xff, 0xd8], JPG_REST = [0xff, 0xdb, 0, 4, 0, 1, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 5, 0xff, 0, 7, 0xff, 0xd0, 9, 0xff, 0xd9];
const part = (mark, text) => Buffer.concat([Buffer.from([0xff, mark, 0, text.length + 2]), Buffer.from(text)]);
const CLEAN_JPG = Buffer.from([...JPG_START, ...JPG_REST]);
const GPS_JPG = Buffer.concat([Buffer.from(JPG_START), part(0xe1, "Exif GPS-6.0329"), part(0xe2, "MPF GPS"), part(0xee, "GPS"), part(0xfe, "GPS note"), Buffer.from(JPG_REST), Buffer.from("second photo with GPS")]);
const pngPart = (name, text) => { const b = Buffer.alloc(12 + text.length); b.writeUInt32BE(text.length); b.write(name + text, 4, "latin1"); return b; };
const GPS_PNG = Buffer.concat([REAL_PNG.subarray(0, 33), pngPart("eXIf", "GPS-6.0329"), pngPart("tEXt", "GPS"), REAL_PNG.subarray(33), Buffer.from("GPS")]);
const b64 = (b) => b.toString("base64");
const HOMEWORK = (more = {}) => ({ grade: 8, title: "Page 42", text: "Do 1 to 10", due: "2028-06-07T18:00", total: 20, late: false, ...more });
const setWork = async (sir, more = {}) => { const res = await post("/api/admin/homework", HOMEWORK(more), sir); assert.equal(res.status, 200); return (await res.json()).id; };
const sendWork = (s, homework, more = {}) => post("/api/homework/send", { homework, photos: [b64(CLEAN_JPG)], ...more }, s.as);
const seeWork = async (s, id, student) => (await get(`/api/homework?id=${id}${student ? `&student=${student}` : ""}`, s.as)).json();
const handins = async (sir, id) => (await (await get(`/api/admin/handins?id=${id}`, sir)).json()).rows;
const markWork = async (sir, id, student, mark, more = {}) => post("/api/admin/handin-mark", { homework: id, student, version: (await handins(sir, id)).find((x) => x.id === student)?.version, mark, comment: "Good", ...more }, sir);
test("photos: place and camera are removed on the server, and broken ones are refused", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Photo Clean"), id = await setWork(sir);
  assert.equal((await sendWork(s, id, { photos: [b64(GPS_JPG), b64(GPS_PNG)] })).status, 200);
  const read = async (n) => { const r = await get(`/api/homework/work?id=${id}&n=${n}`, s.as); return [r.headers.get("content-type"), Buffer.from(await r.arrayBuffer())]; };
  assert.deepEqual(await read(0), ["image/jpeg", CLEAN_JPG], "only the picture is left");
  assert.deepEqual(await read(1), ["image/png", REAL_PNG]);
  for (const f of fs.readdirSync(work())) assert.equal(fs.readFileSync(path.join(work(), f)).includes("GPS"), false, f);
  const kept = fs.readdirSync(work()).length;
  const huge = Buffer.from(REAL_PNG);
  huge.writeUInt32BE(60000, 16);
  for (const bad of [Buffer.from("<svg onload=alert(1)>"), PDF, huge, CLEAN_JPG.subarray(0, -2), CLEAN_JPG.subarray(0, 14), REAL_PNG.subarray(0, 50), Buffer.alloc(0), Buffer.concat([CLEAN_JPG.subarray(0, 20), Buffer.from("<script>")])]) assert.equal((await sendWork(s, id, { photos: [b64(bad)] })).status, 400, bad.toString("latin1").slice(0, 20));
  assert.equal((await sendWork(s, id, { photos: [b64(Buffer.concat([CLEAN_JPG, Buffer.alloc(2 * 1024 * 1024)]))] })).status, 413);
  for (const bad of [{ photos: [] }, { photos: "x" }, { photos: [5] }, { photos: Array(7).fill(b64(CLEAN_JPG)) }, { pdf: b64(PDF) }, { photos: [], pdf: b64(REAL_PNG) }]) assert.equal((await sendWork(s, id, bad)).status, 400, JSON.stringify(bad).slice(0, 40));
  assert.equal(fs.readdirSync(work()).length, kept, "refused files are not kept, and the old work stays");
  assert.equal((await seeWork(s, id)).homework.files.length, 2);
  await post("/api/admin/homework-remove", { id }, sir);
  assert.deepEqual(fs.readdirSync(work()), [], "deleting homework deletes its files");
  await quizDayOver();
});
test("homework: wrong details are refused, and sir's file is only for the grade", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("File Reader"), away = await join("File Away", [6]);
  for (const bad of [{ title: "" }, { grade: 12 }, { due: "" }, { due: "2028-06-07T09:00" }, { due: "soon" }, { total: 0 }, { total: null }, { total: "20" }, { late: 1 }, { text: "" }, { text: 5 }, { pdf: b64(REAL_PNG) }, { photos: [b64(PDF)] }, { photos: Array(2).fill(b64(REAL_PNG)) }]) assert.equal((await post("/api/admin/homework", HOMEWORK(bad), sir)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.equal((await post("/api/admin/homework", HOMEWORK(), s.as)).status, 401);
  const id = await setWork(sir, { text: "", photos: [b64(GPS_PNG)] }), open = (as) => get(`/api/homework/file?id=${id}`, as);
  assert.deepEqual(Buffer.from(await (await open(s.as)).arrayBuffer()), REAL_PNG);
  assert.deepEqual([(await open({})).status, (await open(away.as)).status, (await get(`/api/homework?id=${id}`, away.as)).status], [401, 403, 403]);
  assert.deepEqual([(await away.me()).homework, (await s.me()).homework[8].map((h) => [h.title, h.state, h.canSend])], [{ 6: [] }, [["Page 42", "none", true]]]);
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, pdf: b64(PDF) }), sir)).status, 200);
  assert.equal((await open(s.as)).headers.get("content-type"), "application/pdf");
  assert.match((await open(s.as)).headers.get("content-disposition"), /^attachment/);
  assert.equal(fs.readdirSync(work()).length, 1, "the old file went");
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, text: "", dropFile: true }), sir)).status, 400, "nothing would be left");
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, title: "Kept" }), sir)).status, 200);
  assert.equal((await open(s.as)).status, 200, "a change of title keeps the file");
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, dropFile: true }), sir)).status, 200);
  assert.deepEqual([(await open(s.as)).status, fs.readdirSync(work())], [404, []]);
  await post("/api/admin/homework-remove", { id }, sir);
  await quizDayOver();
});
test("homework: replaced until the due time, late only when sir allows it", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Due Early"), slow = await join("Due Late"), away = await join("Due Away", [6]), id = await setWork(sir), me = (await s.me()).student.id;
  assert.equal((await sendWork(away, id)).status, 403);
  assert.equal((await post("/api/homework/send", { homework: id, photos: [b64(CLEAN_JPG)] })).status, 401);
  assert.equal((await sendWork({ as: { ...s.as, Origin: "https://evil.example" } }, id)).status, 403);
  assert.equal((await sendWork(s, id)).status, 200);
  const old = (await handins(sir, id)).find((x) => x.id === me).version;
  assert.equal((await markWork(sir, id, me, 15)).status, 200);
  assert.deepEqual([(await seeWork(s, id)).homework.mark, (await seeWork(s, id)).homework.comment], [15, "Good"]);
  on("2028-06-07T12:29:59Z");
  assert.equal((await sendWork(s, id, { photos: [], pdf: b64(PDF) })).status, 200);
  let page = (await seeWork(s, id)).homework;
  assert.deepEqual([page.files, page.state, page.mark, page.comment, page.late], [["pdf"], "sent", null, "", false], "new work waits for sir again");
  assert.equal(fs.readdirSync(work()).length, 1, "the replaced photo is gone");
  assert.equal((await markWork(sir, id, me, 9, { version: old })).status, 409, "sir was looking at the old photo");
  on("2028-06-07T12:30:00Z");
  assert.equal((await sendWork(s, id)).status, 403, "cannot be replaced after the due time");
  assert.equal((await sendWork(slow, id)).status, 403);
  assert.equal((await seeWork(slow, id)).homework.canSend, false);
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, late: true }), sir)).status, 200);
  assert.equal((await sendWork(s, id)).status, 403, "late work is only for those who sent nothing");
  assert.equal((await sendWork(slow, id)).status, 200);
  assert.equal((await seeWork(slow, id)).homework.late, true);
  assert.equal((await sendWork(slow, id)).status, 403, "late work is sent once");
  assert.deepEqual((await handins(sir, id)).map((x) => [x.name, x.late]), [["Due Early", false], ["Due Late", true]].concat((await handins(sir, id)).filter((x) => !x.name.startsWith("Due")).map((x) => [x.name, x.late])).sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "base" })));
  for (const [more, status] of [[{ grade: 6 }, 409], [{ due: "2028-06-07T17:00" }, 400], [{ due: "2028-06-08T18:00" }, 200]]) assert.equal((await post("/api/admin/homework", HOMEWORK({ id, ...more }), sir)).status, status, JSON.stringify(more));
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, due: "2028-06-08T10:00" }), sir)).status, 409, "not earlier");
  assert.equal((await seeWork(slow, id)).homework.late, false, "in time for the new due time");
  // Left the class: can still see their work, but not send more
  await post("/api/leave", { grade: 8 }, slow.as);
  assert.deepEqual([(await seeWork(slow, id)).homework.canSend, (await sendWork(slow, id)).status], [false, 403]);
  await post("/api/admin/homework-remove", { id }, sir);
  await quizDayOver();
});
test("homework: marks go to the Marks page, and the counts are right", async () => {
  await quizDay();
  const sir = await sirNow(), a = await join("Hw Anne", [10]), b = await join("Hw Ben", [10]), ids = [(await a.me()).student.id, (await b.me()).student.id];
  const id = await setWork(sir, { grade: 10 }), waiting = async () => (await get("/api/admin/waiting", sir)).json(), tests = async () => (await (await get("/api/admin/marks?grade=10", sir)).json()).tests;
  const before = await waiting();
  await sendWork(a, id);
  assert.equal((await waiting()).homework, before.homework + 1);
  const [listed] = (await (await get("/api/admin/homework", sir)).json()).homework;
  assert.deepEqual([listed.sent, listed.waiting, listed.missing], [1, 1, 1]);
  assert.deepEqual(await tests(), [], "not there before the first mark");
  for (const bad of [-1, 21, "15", null, 1.234]) assert.equal((await markWork(sir, id, ids[0], bad)).status, 400, String(bad));
  assert.equal((await markWork(sir, id, ids[1], 5)).status, 404, "nothing was sent");
  assert.equal((await markWork(sir, id, ids[0], 17.5)).status, 200);
  assert.equal((await waiting()).homework, before.homework);
  assert.equal((await post("/api/admin/homework", HOMEWORK({ id, grade: 10, total: 10 }), sir)).status, 409, "a mark is more than the new total");
  on("2028-06-07T12:30:00Z");
  assert.deepEqual((await tests()).map((t) => [t.kind, t.name, t.date, t.count, t.absent, t.average]), [["homework", "Page 42", "2028-06-07", 1, 1, 17.5]]);
  const sheet = await (await get(`/api/admin/mark-sheet?kind=homework&id=${id}`, sir)).json();
  assert.deepEqual(sheet.rows.map((x) => [x.name, x.state, x.mark]), [["Hw Anne", "mark", 17.5], ["Hw Ben", "absent", null]]);
  const mine = async (s) => (await (await get("/api/marks", s.as)).json()).marks;
  assert.deepEqual(await mine(a), [{ kind: "homework", id, grade: 10, name: "Page 42", mark: 17.5, total: 20, date: "2028-06-07" }]);
  assert.deepEqual(await mine(b), []);
  const file = await (await get("/api/admin/marks.csv?grade=10", sir)).text();
  assert.match(file, /"Homework","Hw Anne",.*"17\.5","20","87\.5"/);
  assert.match(file, /"Homework","Hw Ben",.*"Did not send","20",""/);
  await post("/api/admin/homework-remove", { id }, sir);
  assert.deepEqual([await mine(a), await tests()], [[], []]);
  await quizDayOver();
});
test("homework and questions: brothers, sisters and other families stay apart", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Apart One"), one = (await s.me()).student.id, two = await sibling(s, "Apart Two"), other = await join("Apart Other"), id = await setWork(sir);
  assert.equal((await sendWork(s, id, { student: two })).status, 403, "the brother is not in this grade");
  await post("/api/enrol", { grade: 8, student: two }, s.as);
  // Apart Two is chosen, but the page that sends was opened for Apart One
  assert.equal((await sendWork(s, id, { student: one })).status, 200);
  assert.deepEqual([(await seeWork(s, id, one)).homework.state, (await seeWork(s, id, two)).homework.state], ["sent", "none"]);
  assert.deepEqual([(await meAs(s, one)).homework[8][0].state, (await meAs(s, two)).homework[8][0].state], ["sent", "none"]);
  const photo = (student, as) => get(`/api/homework/work?id=${id}&n=0&student=${student}`, as);
  assert.deepEqual([(await photo(one, s.as)).status, (await photo(two, s.as)).status, (await photo(one, other.as)).status, (await photo(one, {})).status], [200, 404, 403, 401]);
  assert.equal((await sendWork(other, id, { student: one })).status, 403);
  assert.equal((await post("/api/question", { grade: 8, text: "Why?", photos: [b64(GPS_JPG)], student: one }, s.as)).status, 200);
  const list = async (as, student) => (await get(`/api/questions?student=${student}`, as)).json();
  assert.deepEqual([(await list(s.as, one)).mine.length, (await list(s.as, two)).mine.length], [1, 0]);
  const [q] = (await list(s.as, one)).mine, see = (student, as) => get(`/api/question/photo?id=${q.id}&of=question&student=${student}`, as);
  assert.deepEqual([(await see(one, s.as)).status, (await see(two, s.as)).status, (await see(one, other.as)).status], [200, 404, 403]);
  assert.equal((await get(`/api/questions?student=${one}`, other.as)).status, 403);
  // Files have no address of their own
  for (const name of fs.readdirSync(work())) for (const p of [`/data/work/${name}`, `/work/${name}`, `/..%2fdata/work/${name}`]) assert.equal((await get(p, s.as)).status, 404, p);
  // Deleting one student deletes their files only
  assert.equal((await sendWork(s, id, { student: two })).status, 200);
  assert.equal(fs.readdirSync(work()).length, 3);
  await post("/api/admin/remove", { id: one }, sir);
  assert.equal(fs.readdirSync(work()).length, 1);
  assert.equal((await photo(two, s.as)).status, 200);
  await post("/api/admin/homework-remove", { id }, sir);
  await quizDayOver();
});
test("questions: private until sir shares them, and then without the name or photo", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Asker Nimal"), mate = await join("Class Mate"), away = await join("Ask Away", [6]), body = { grade: 8, text: "I am Nimal. What is x^2?", photos: [b64(GPS_JPG)] };
  const ask = (more = {}, as = s.as) => post("/api/question", { ...body, ...more }, as), see = async (who) => (await get("/api/questions", who.as)).json();
  for (const bad of [{ text: " " }, { text: "x".repeat(1001) }, { grade: 12 }, { photos: [b64(PDF)] }, { photos: Array(2).fill(b64(REAL_PNG)) }]) assert.equal((await ask(bad)).status, 400, JSON.stringify(bad).slice(0, 40));
  assert.deepEqual([(await ask({}, {})).status, (await ask({}, away.as)).status], [401, 403]);
  assert.equal((await ask()).status, 200);
  const [q] = (await see(s)).mine, first = await (await get("/api/admin/questions", sir)).json();
  assert.deepEqual([q.answered, first.questions[0].name, first.questions[0].text], [null, "Asker Nimal", body.text]);
  assert.ok((await (await get("/api/admin/waiting", sir)).json()).questions >= 1);
  const reply = (more = {}, as = sir) => post("/api/admin/answer", { id: q.id, answer: "x times x", share: false, ...more }, as);
  for (const bad of [{ answer: "" }, { share: "yes" }, { share: true }, { share: true, shared: " " }]) assert.equal((await reply(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await reply({ photos: [b64(GPS_PNG)] })).status, 200);
  assert.deepEqual([(await see(s)).mine[0].answer, (await see(mate)).shared], ["x times x", []], "not shared by itself");
  const photo = (who, of) => get(`/api/question/photo?id=${q.id}&of=${of}`, who.as);
  assert.deepEqual([(await photo(s, "answer")).status, (await photo(mate, "answer")).status], [200, 404]);
  assert.equal((await reply({ share: true, shared: "What is x^2?" })).status, 200);
  const shown = await see(mate);
  assert.deepEqual(shown.shared.map((x) => [x.text, x.answer, x.picture]), [["What is x^2?", "x times x", 1]], "the photo in the answer was kept");
  assert.equal(/Nimal|student_|phone/.test(JSON.stringify(shown)), false, "no sign of who asked");
  assert.deepEqual([(await photo(mate, "answer")).status, (await photo(mate, "question")).status, (await photo(away, "answer")).status, (await see(away)).shared.length], [200, 404, 404, 0]);
  assert.deepEqual([(await see(s)).shared, (await see(s)).mine[0].text], [[], body.text], "their own is not there twice");
  assert.equal((await reply({ dropPicture: true })).status, 200);
  assert.deepEqual([(await see(mate)).shared, (await photo(s, "answer")).status, fs.readdirSync(work()).length], [[], 404, 1], "sharing can be taken back");
  for (let i = 0; i < 9; i++) assert.equal((await ask({ photos: [] })).status, 200);
  assert.equal((await ask({ photos: [] })).status, 429, "10 a day");
  assert.equal((await post("/api/admin/question-remove", { id: q.id }, sir)).status, 200);
  assert.deepEqual(fs.readdirSync(work()), []);
  await post("/api/admin/remove", { id: (await s.me()).student.id }, sir);
  await quizDayOver();
});
test("uploads: one student has limited space, and a family limited tries", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Space Full"), one = (await s.me()).student.id, two = await sibling(s, "Space Free"), id = await setWork(sir);
  await post("/api/enrol", { grade: 8, student: two }, s.as);
  assert.equal((await sendWork(s, id, { student: one })).status, 200);
  const db = new DatabaseSync(path.join(dir, "data", "site.db")), question = (student) => post("/api/question", { grade: 8, text: "Hi", photos: [b64(CLEAN_JPG)], student }, s.as);
  db.prepare("UPDATE handins SET bytes = ? WHERE student = ?").run(300 * 1024 * 1024, one);
  assert.equal((await question(one)).status, 413);
  assert.equal((await question(two)).status, 200, "the sister has her own space");
  assert.equal((await sendWork(s, id, { student: one })).status, 200, "replacing frees the old space");
  assert.equal(db.prepare("SELECT bytes FROM handins WHERE student = ?").get(one).bytes, CLEAN_JPG.length);
  db.close();
  let last;
  for (let i = 0; i < 60; i++) last = await sendWork(s, id, { student: one, photos: [] });
  assert.equal(last.status, 429);
  for (const x of [one, two]) await post("/api/admin/remove", { id: x }, sir);
  await post("/api/admin/homework-remove", { id }, sir);
  assert.deepEqual(fs.readdirSync(work()), []);
  await quizDayOver();
});
const pdfs = () => fs.readdirSync(path.join(dir, "data", "files"));
const PAPER = (more = {}) => ({ title: "Term test", year: 2027, term: "2", grades: [8, 9], lessons: ["Algebra", " algebra ", "Fractions", ""], enrolled: true, paper: { pdf: b64(PDF) }, scheme: { pdf: b64(Buffer.from("%PDF-1.4\nSECRET-SCHEME")) }, schemeFrom: "2028-06-10", ...more });
const addPaper = async (sir, more = {}) => { const res = await post("/api/admin/past-paper", PAPER(more), sir); assert.equal(res.status, 200, JSON.stringify(more)); return (await res.json()).id; };
test("past papers: wrong details are refused, and no file is left behind", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Paper Bad"), before = pdfs();
  for (const bad of [{ title: "" }, { year: "2027" }, { year: 1900 }, { year: 2030 }, { term: "4" }, { grades: [] }, { grades: [12] }, { grades: ["8"] }, { lessons: "Algebra" }, { lessons: ["x".repeat(61)] }, { enrolled: 1 }, { paper: undefined }, { paper: null }, { paper: { pdf: "" } }, { paper: { url: "http://a.example/x" } }, { paper: { url: "javascript:alert(1)" } }, { paper: { url: "https://a.example", pdf: b64(PDF) } }, { paper: { pdf: b64(REAL_PNG) } }, { scheme: { pdf: b64(Buffer.from("<html>")) } }, { schemeFrom: "2028-02-31" }]) assert.equal((await post("/api/admin/past-paper", PAPER(bad), sir)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.equal((await post("/api/admin/past-paper", PAPER({ paper: { pdf: b64(Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)])) } }), sir)).status, 413);
  assert.equal((await post("/api/admin/past-paper", PAPER(), s.as)).status, 401);
  assert.equal((await post("/api/admin/past-paper", PAPER(), { ...sir, Origin: "https://evil.example" })).status, 403);
  assert.deepEqual(pdfs(), before);
  await quizDayOver();
});
test("past papers: enrolled only or everyone, and the marking scheme waits for its day", async () => {
  await quizDay();
  const sir = await sirNow(), s = await join("Paper In"), away = await join("Paper Away", [6]), before = pdfs().length;
  const mine = await addPaper(sir), all = await addPaper(sir, { title: "For all", year: 2026, term: "ol", enrolled: false, paper: { url: "https://files.example/paper-secret" }, scheme: undefined, schemeFrom: "" });
  assert.equal(pdfs().length, before + 2);
  const list = async (as) => (await get("/api/papers", as)).json(), open = (id, as, more = "") => get(`/api/papers/open?id=${id}${more}`, as);
  const titles = async (as) => (await list(as)).papers.map((p) => p.title);
  assert.deepEqual([await titles(s.as), await titles(away.as), await titles({})], [["Term test", "For all"], ["For all"], ["For all"]], "newest year first");
  const [first] = (await list(s.as)).papers;
  assert.deepEqual([(await list({})).locked, (await list(s.as)).locked, (await list(away.as)).locked, (await list(sir)).locked], [true, false, false, false], "only a visitor is told about papers for enrolled students");
  assert.deepEqual([first.size, (await list({})).papers[0].size], [PDF.length, null], "the size of the PDF, and none for a link");
  assert.deepEqual([first.lessons.length, first.grades, first.pdf, first.scheme], [2, [8, 9], true, { open: false, from: "2028-06-10" }]);
  assert.equal(/files\.example|[0-9a-f]{32}/.test(JSON.stringify(await list(s.as))), false, "no link or file name in the list");
  assert.deepEqual([(await open(mine, s.as)).status, (await open(mine, away.as)).status, (await open(mine, {})).status, (await open(all, {})).status, (await open(999999, s.as)).status], [200, 403, 401, 302, 404]);
  assert.equal((await open(all, {})).headers.get("location"), "https://files.example/paper-secret");
  assert.match((await open(mine, s.as)).headers.get("content-disposition"), /^attachment/);
  // A brother in another grade, and a student of another family
  const two = await sibling(s, "Paper Brother");
  assert.deepEqual([(await open(mine, s.as, `&student=${two}`)).status, (await open(mine, away.as, `&student=${two}`)).status], [403, 403]);
  const one = (await s.me()).students[0].id, scheme = (as, id = mine) => open(id, as, `&of=scheme${as === s.as ? `&student=${one}` : ""}`);
  on("2028-06-09T18:29:59Z");
  assert.deepEqual([(await scheme(s.as)).status, (await scheme(s.as, all)).status], [403, 404], "one second before midnight in Sri Lanka");
  on("2028-06-09T18:30:00Z");
  assert.equal(await (await scheme(s.as)).text(), "%PDF-1.4\nSECRET-SCHEME");
  assert.deepEqual([(await scheme(away.as)).status, (await scheme({})).status], [403, 401]);
  assert.deepEqual((await (await get(`/api/papers?student=${one}`, s.as)).json()).papers[0].scheme, { open: true, pdf: true });
  for (const name of pdfs()) for (const p of [`/data/files/${name}`, `/files/${name}`, `/..%2fdata/files/${name}`]) assert.equal((await get(p, s.as)).status, 404, p);
  // Changing: what is left out stays, and files that are replaced or taken away go
  const sir2 = await sirNow(), change = async (more) => assert.equal((await post("/api/admin/past-paper", PAPER({ id: mine, paper: undefined, scheme: undefined, ...more }), sir2)).status, 200);
  await change({ title: "New title", schemeFrom: "2028-06-11" });
  assert.deepEqual([pdfs().length, (await scheme(s.as)).status, (await get(`/api/admin/past-paper-open?id=${mine}&of=scheme`, sir2)).status], [before + 2, 403, 200], "both files stay, and only sir can open the scheme");
  await change({ paper: { url: "https://files.example/new" }, scheme: null, schemeFrom: "" });
  assert.deepEqual([pdfs().length, (await scheme(s.as)).status, (await open(mine, s.as, `&student=${one}`)).status], [before, 404, 302], "both files went");
  await change({ paper: { pdf: b64(PDF) } });
  assert.equal(pdfs().length, before + 1);
  for (const id of [mine, all]) assert.equal((await post("/api/admin/past-paper-remove", { id }, sir2)).status, 200);
  assert.deepEqual([pdfs().length, await titles(s.as)], [before, []]);
  await quizDayOver();
});
test("past papers: a PDF of 10 MB is allowed, it comes with its name, and a missing file gives an answer", async () => {
  const sir = await sirNow(), files = path.join(dir, "data", "files"), before = fs.readdirSync(files), full = Buffer.alloc(10 * 1024 * 1024, 32);
  full.write("%PDF-1.4");
  const added = await post("/api/admin/past-paper", PAPER({ title: "Algebra (1) අ", year: 2020, grades: [8], paper: { pdf: full.toString("base64") }, scheme: null, schemeFrom: "" }), sir), { id, error } = await added.json(), open = () => get(`/api/admin/past-paper-open?id=${id}`, sir);
  assert.equal(added.status, 200, error);
  const got = await open();
  assert.deepEqual([got.status, got.headers.get("content-type"), got.headers.get("cache-control"), got.headers.get("x-content-type-options")], [200, "application/pdf", "no-store", "nosniff"]);
  assert.match(got.headers.get("content-disposition"), /^attachment; .*filename\*=UTF-8''Algebra%20%281%29%20%E0%B6%85\.pdf$/);
  assert.equal((await got.arrayBuffer()).byteLength, full.length);
  for (const f of fs.readdirSync(files).filter((x) => !before.includes(x))) fs.rmSync(path.join(files, f));
  assert.equal((await open()).status, 404);
  assert.equal((await post("/api/admin/past-paper-remove", { id }, sir)).status, 200);
});
// June 2028 for a student in Grade 9, and a brother who is in no class
test("monthly report: the numbers are right, and only that family sees it once it is ready", async () => {
  await quizDay();
  write({ classes: Object.fromEntries([6, 7, 8, 9, 10, 11].map((g) => [g, { price: g === 9 ? "2,000" : "" }])) });
  let sir = await sirNow();
  const s = await join("Report Anne", [9]), mate = await join("Report Mate", [9]), other = await join("Report Other", [6]), one = (await s.me()).student.id, two = await sibling(s, "Report Brother"), mateId = (await mate.me()).student.id;
  const report = async (student = one, more = "") => (await (await get(`/api/admin/report?student=${student}${more}`, sir)).json()).report;
  const empty = await report();
  assert.deepEqual([empty.month, empty.classes, empty.marks, empty.homework, empty.payments, empty.ready], ["2028-06", [], [], [], [{ grade: 9, status: "none" }], false]);
  const done = await setWork(sir, { grade: 9, title: "Done" }), gone = await setWork(sir, { grade: 9, title: "Forgotten" }), later = await setWork(sir, { grade: 9, title: "Later", due: "2028-06-20T18:00" }), july = await setWork(sir, { grade: 9, title: "July", due: "2028-07-01T00:00" });
  assert.equal((await sendWork(s, done, { student: one })).status, 200);
  await markWork(sir, done, one, 15);
  const quiz = await saveQuiz(sir, { grade: 9, title: "Missed quiz", publish: true });
  const paper = async (name, date, mark) => (await (await post("/api/admin/paper", { grade: 9, name, date, total: 50, marks: [{ student: one, mark }, { student: mateId, mark: 49 }] }, sir)).json()).id;
  const papers = [await paper("Test A", "2028-06-05", 40), await paper("Test B", "2028-06-06", "absent"), await paper("May test", "2028-05-31", 10)];
  const db = new DatabaseSync(path.join(dir, "data", "site.db")), attend = (student, iso) => db.prepare("INSERT INTO attendance VALUES (?, 9, ?, ?)").run(student, Date.parse(iso), iso);
  // Before Anne enrolled, one she joined, one only her classmate joined, and the first class of July in Sri Lanka
  attend(mateId, "2028-06-02T10:30:00Z");
  attend(one, "2028-06-07T05:00:00Z");
  attend(mateId, "2028-06-07T05:00:00Z");
  attend(mateId, "2028-06-07T10:00:00Z");
  attend(one, "2028-06-30T18:30:00Z");
  db.close();
  assert.deepEqual((await report()).homework.map((h) => h.name), ["Done"], "homework that is not due yet is not missed");
  on("2028-06-07T12:30:00Z");
  const r = await report();
  assert.deepEqual(r.classes.map((c) => c.joined), [true, false]);
  assert.deepEqual(r.marks.map((m) => [m.name, m.mark, m.total]), [["Test A", 40, 50], ["Test B", null, 50], ["Missed quiz", null, null]]);
  assert.deepEqual(r.homework.map((h) => [h.name, h.state, h.mark]), [["Done", "sent", 15], ["Forgotten", "missed", null]]);
  assert.equal(JSON.stringify(r).includes("49"), false, "nothing about the classmate");
  assert.deepEqual([(await report(two)).grades, (await report(two)).homework], [[], []], "the brother has his own");
  // Private until it is ready
  const see = (as, student = one, more = "") => get(`/api/report?student=${student}${more}`, as), save = (more = {}, as = sir) => post("/api/admin/report", { student: one, month: "2028-06", comment: "Good <b>work</b>", ready: false, ...more }, as);
  assert.equal((await save()).status, 200);
  assert.deepEqual([(await see(s.as)).status, (await see(s.as, one, "&month=2028-06")).status, (await s.me()).reports], [404, 404, []], "a draft stays with sir");
  for (const bad of [{ student: 999999 }, { month: "2028-07" }, { month: "2028-05" }, { month: "x" }, { comment: "x".repeat(401) }, { comment: 5 }, { ready: 1 }]) assert.ok([400, 404].includes((await save(bad)).status), JSON.stringify(bad).slice(0, 40));
  assert.equal((await save({ ready: true }, s.as)).status, 401);
  assert.equal((await save({ ready: true }, { ...sir, Origin: "https://evil.example" })).status, 403);
  assert.equal((await save({ ready: true })).status, 200);
  const got = await (await see(s.as)).json();
  assert.deepEqual([got.months, got.report.comment, got.report.classes.length, got.phone], [["2028-06"], "Good <b>work</b>", 2, undefined]);
  assert.deepEqual((await meAs(s, one)).reports, ["2028-06"]);
  assert.deepEqual([(await see({})).status, (await see(other.as)).status, (await see(mate.as)).status, (await see(s.as, two)).status, (await see(mate.as, mateId)).status, (await see(s.as, one, "&month=2028-05")).status], [401, 403, 403, 404, 404, 404]);
  // The next month starts clean, and June stays
  on("2028-07-02T04:00:00Z");
  sir = await sirNow();
  const next = await (await get(`/api/admin/report?student=${one}`, sir)).json();
  assert.deepEqual([next.months, next.report.ready, next.report.classes.length, next.report.homework.map((h) => h.name)], [["2028-07", "2028-06"], false, 1, ["July"]]);
  assert.deepEqual((await report(one, "&month=2028-06")).homework.map((h) => h.name), ["Done", "Forgotten", "Later"]);
  assert.equal((await save({ ready: false })).status, 200);
  assert.equal((await see(s.as)).status, 404, "sir can take it back");
  await save({ ready: true });
  await post("/api/admin/remove", { id: one }, sir);
  const after = new DatabaseSync(path.join(dir, "data", "site.db"));
  assert.equal(after.prepare("SELECT COUNT(*) AS n FROM reports WHERE student = ?").get(one).n, 0, "deleted with the student");
  after.close();
  for (const id of [done, gone, later, july]) await post("/api/admin/homework-remove", { id }, sir);
  for (const id of papers) await post("/api/admin/paper-remove", { id }, sir);
  await post("/api/admin/quiz-remove", { id: quiz }, sir);
  await quizDayOver();
});
test("monthly report: a slip is being checked, then the fee is paid", async () => {
  write({});
  const s = await join("Report Payer"), id = (await s.me()).student.id, m = await month();
  const status = async () => (await (await get(`/api/admin/report?student=${id}&month=${m}`, auth)).json()).report.payments;
  assert.deepEqual(await status(), [{ grade: 8, status: "none" }]);
  const { url } = await (await post("/api/pay/bank", { grade: 8, month: m, slip: PNG }, s.as)).json(), order = new URL(url, base).searchParams.get("order");
  assert.deepEqual(await status(), [{ grade: 8, status: "review" }]);
  await post("/api/admin/decide", { id: order, paid: true }, auth);
  assert.deepEqual(await status(), [{ grade: 8, status: "paid" }]);
});
// Every admin address and the part an assistant needs for it. Anything new in server.js must be put here too.
const PARTS_OF = {
  attendance: ["GET attendance", "GET hall-today", "GET presence", "POST presence", "POST checkin-start", "POST checkin", "GET cards", "POST card-new", "GET student-photo"],
  payments: ["GET orders", "GET income", "POST decide", "GET slip", "GET unpaid", "GET payments.csv", "GET cash", "POST cash", "POST cash-cancel"],
  homework: ["GET homework", "POST homework", "POST homework-remove", "GET homework-file", "GET handins", "GET handin-file", "POST handin-mark"],
  questions: ["GET questions", "POST answer", "POST question-remove", "GET question-photo"],
  marks: ["GET quizzes", "GET quiz", "POST quiz", "POST quiz-status", "POST quiz-copy", "POST quiz-remove", "GET picture", "POST picture", "GET marks", "GET mark-sheet", "POST paper", "POST paper-remove", "GET marks.csv"],
  papers: ["GET past-papers", "POST past-paper", "POST past-paper-remove", "GET past-paper-open"],
  announcements: ["GET notices", "POST notice", "POST notice-remove"],
  classes: ["GET schedule", "POST change", "POST change-undo", "GET details", "POST class", "GET links", "POST link", "GET materials", "GET material", "POST material", "POST material-remove"]
};
const SIR_ONLY = ["POST student-photo-remove", "POST contact", "POST settings", "GET login", "POST login", "GET students", "POST student", "POST sibling", "POST password", "POST remove", "GET report", "POST report", "GET students.csv", "GET backup", "GET full-backup", "GET assistants", "POST assistant", "POST assistant-remove", "GET records", "GET website", "POST website", "POST album", "POST album-remove", "POST web-photo", "POST web-photo-remove", "POST web-order"];
const HELPER = { user: "Helper1", password: "green-lamp-42", can: [] };
// A site of its own with sir logged in, and a quick way to add an assistant and log in as them
const staffSite = async (name) => {
  const own = await ownSite(name), sir = (await own.login("sir", PASS)).cookie;
  const read = (p, c = sir) => fetch(own.at + p, { redirect: "manual", headers: { Cookie: c } });
  const add = async (more = {}) => (await own.send("/api/admin/assistant", { ...HELPER, ...more }, sir));
  const all = async () => (await (await read("/api/admin/assistants")).json()).assistants;
  return { ...own, sir, read, add, all };
};
test("assistants: every admin address is refused until sir turns its part on, and sir's own never open", async () => {
  const { site, send, login, read, add, all } = await staffSite("parts");
  const every = ADMIN.map(({ method, p }) => `${method} ${p.replace("/api/admin/", "")}`).filter((x) => !["GET /admin", "GET staff.js", "GET waiting"].includes(x));
  assert.deepEqual([...every].sort(), [...Object.values(PARTS_OF).flat(), ...SIR_ONLY].sort(), "a new admin address must be put in one of these lists");
  assert.equal((await add()).status, 200);
  const [{ id, can }] = await all(), as = await login("helper1", HELPER.password);
  assert.deepEqual([can, as.status], [[], 200], "everything is off at first");
  const REFUSED = "Sir has not turned this on for you.";
  // An empty body changes nothing: an address that is open answers with its own error
  const open = async (route) => { const [method, p] = route.split(" "), res = method === "GET" ? await read(`/api/admin/${p}`, as.cookie) : await send(`/api/admin/${p}`, {}, as.cookie); const text = await res.text(); assert.notEqual(res.status, 401, route); return !(res.status === 403 && text.includes(REFUSED)); };
  const opened = async () => { const list = []; for (const route of every) if (await open(route)) list.push(route); return list.sort(); };
  assert.deepEqual(await opened(), []);
  assert.deepEqual([(await read("/admin", as.cookie)).status, await (await read("/api/admin/waiting", as.cookie)).json(), await (await read("/api/me", as.cookie)).json()], [200, { homework: 0, questions: 0 }, { student: null, teacher: true }]);
  assert.match(await (await read("/api/admin/staff.js", as.cookie)).text(), /"name":"Helper1","sir":false,"can":\[\]/);
  assert.equal((await read("/api/admin/unknown", as.cookie)).status, 403);
  for (const part of Object.keys(PARTS_OF)) {
    assert.equal((await add({ id, password: "", can: [part] })).status, 200);
    assert.deepEqual(await opened(), [...PARTS_OF[part]].sort(), part);
  }
  await add({ id, password: "", can: Object.keys(PARTS_OF) });
  assert.deepEqual(await opened(), Object.values(PARTS_OF).flat().sort(), "with everything on, sir's own stay closed");
  await close(site);
});
test("assistants: up to 5, good details only, and turned off at once", async () => {
  const { own, site, at, send, sir, login, read, add, all } = await staffSite("helpers");
  for (const bad of [{ user: "ab" }, { user: "two words" }, { user: "0771234567" }, { user: "12345" }, { password: "" }, { password: "short-7" }, { password: "12345678" }, { user: "greenlamp", password: "greenlamp" }, { can: "payments" }, { can: ["settings"] }, { can: ["sir"] }, { active: 1 }]) assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await add({ user: "SIR" })).status, 409);
  assert.equal((await send("/api/admin/assistant", HELPER, sir, { Origin: "https://evil.example" })).status, 403);
  for (let i = 1; i <= 5; i++) assert.equal((await add({ user: `Helper${i}`, can: ["payments"] })).status, 200);
  assert.equal((await add({ user: "Helper6" })).status, 409);
  assert.equal((await add({ id: 1, user: "helper2" })).status, 409, "that name is taken");
  assert.equal((await send("/api/admin/login", { ...NEW, user: "HELPER1" }, sir)).status, 409);
  const one = await login("Helper1", HELPER.password), two = await login("Helper2", HELPER.password), orders = async (c) => (await read("/api/admin/orders", c)).status;
  assert.deepEqual([await orders(one.cookie), await orders(two.cookie)], [200, 200]);
  assert.deepEqual([(await login("Helper1", "wrong-pass-1")).status, (await login("Nobody1", "wrong-pass-1")).status, (await login("Helper1", "wrong-pass-1")).error === (await login("Nobody1", "wrong-pass-1")).error], [401, 401, true]);
  // Off: logged out at once, cannot log in, and the old login does not come back when it is on again
  await add({ id: 1, password: "", active: false, can: ["payments"] });
  assert.deepEqual([await orders(one.cookie), await orders(two.cookie), (await login("Helper1", HELPER.password)).status, (await read("/admin", one.cookie)).status], [401, 200, 401, 302]);
  await add({ id: 1, password: "", active: true, can: ["payments"] });
  assert.equal(await orders(one.cookie), 401);
  const back = await login("Helper1", HELPER.password);
  assert.equal(await orders(back.cookie), 200);
  await add({ id: 1, password: "other-lamp-43", can: ["payments"] });
  assert.deepEqual([await orders(back.cookie), (await login("Helper1", HELPER.password)).status, (await login("Helper1", "other-lamp-43")).status], [401, 401, 200], "a new password logs them out");
  // Sir changing his own login leaves the assistants alone
  assert.equal((await send("/api/admin/login", NEW, sir)).status, 200);
  assert.deepEqual([await orders(two.cookie), await orders(sir)], [200, 200]);
  assert.equal((await send("/api/admin/assistant-remove", { id: 2 }, sir)).status, 200);
  assert.deepEqual([await orders(two.cookie), (await all()).length], [401, 4]);
  assert.equal(JSON.stringify(await all()).includes("password"), false);
  for (const f of ["site.db", "site.db-wal"]) if (fs.existsSync(path.join(own.DATA_DIR, f))) assert.equal(fs.readFileSync(path.join(own.DATA_DIR, f)).includes(HELPER.password), false);
  assert.equal(/Helper/.test(await (await fetch(at + "/details.js")).text()), false);
  for (let i = 0; i < 10; i++) await login("Helper3", "guess-guess");
  assert.equal((await login("Helper3", HELPER.password)).status, 429, "guessing is slowed down");
  await close(site);
});
test("assistants: a phone number is kept for sir, and can be left out", async () => {
  const { site, add, all, send, sir } = await staffSite("phones"), phones = async () => (await all()).map((a) => a.phone);
  assert.equal((await add({ phone: "12" })).status, 400);
  assert.equal((await add({ phone: "077 123 4567" })).status, 200);
  assert.deepEqual(await phones(), ["94771234567"]);
  assert.equal((await add({ id: 1, password: "" })).status, 200);
  assert.deepEqual(await phones(), ["94771234567"], "not sent, so it stays");
  assert.equal((await send("/api/admin/assistant", { ...HELPER, id: 1, password: "", phone: "" }, sir)).status, 200);
  assert.deepEqual(await phones(), [""]);
  await close(site);
});
test("students and Not paid: the fee of the month that was asked", async () => {
  write({});
  env.TRUST_PROXY = "1";
  on("2028-12-10T04:00:00Z");
  const sir = await sirNow(), s = await join("Fee Month"), id = (await s.me()).student.id;
  const list = async (month) => { const a = await (await get(`/api/admin/students?month=${month}`, sir)).json(); return [a.month, a.students.find((x) => x.id === id).fees]; };
  const owes = async (month) => (await (await get(`/api/admin/unpaid?month=${month}`, sir)).json()).grades.find((g) => g.grade === 8).students.some((x) => x.id === id);
  assert.deepEqual(await list(""), ["2028-12", { 8: "none" }]);
  assert.deepEqual(await list("2028-11"), ["2028-11", { 8: "" }], "not in the class yet");
  assert.deepEqual(await list("1999-01"), ["2028-12", { 8: "none" }], "a month that is not in the list");
  assert.deepEqual([await owes(""), await owes("2028-11"), await owes("2029-01")], [true, false, true]);
  assert.equal((await post("/api/admin/cash", { student: id, grade: 8, month: "2028-12", amount: "2,000", date: "2028-12-10" }, sir)).status, 200);
  assert.deepEqual([await list(""), await list("2029-01"), await owes("")], [["2028-12", { 8: "paid" }], ["2029-01", { 8: "none" }], false]);
});
test("assistants: only sir changes prices, and contact, bank and settings are not sent", async () => {
  const { site, send, login, read, add } = await staffSite("prices");
  await add({ can: ["classes"] });
  const { cookie } = await login("Helper1", HELPER.password);
  assert.deepEqual(Object.keys(await (await read("/api/admin/details", cookie)).json()), ["classes"]);
  const res = await send("/api/admin/class", { ...CLASS, start: "17:00", price: "10" }, cookie);
  assert.deepEqual([res.status, (await res.json()).price], [200, "2,000"]);
  await close(site);
});
test("cash: counts as paid everywhere, once, and is cancelled with a reason", async () => {
  write({});
  env.TRUST_PROXY = "1";
  on("2028-09-10T04:00:00Z");
  const sir = await sirNow(), s = await join("Cash Kid"), id = (await s.me()).student.id, away = await join("Cash Away", [6]);
  const pay = (more = {}, as = sir) => post("/api/admin/cash", { student: id, grade: 8, month: "2028-09", amount: "1,500", date: "2028-09-09", ...more }, as);
  for (const bad of [{ grade: 6 }, { grade: 12 }, { student: (await away.me()).student.id }, { month: "2028-13" }, { month: "2020-01" }, { amount: "" }, { amount: "5" }, { amount: "-2000" }, { amount: "200000" }, { amount: 2000 }, { date: "2028-09-11" }, { date: "2028-02-31" }, { date: "" }, { date: "2020-01-01" }]) assert.equal((await pay(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await pay({ student: 999999 })).status, 404);
  assert.deepEqual([(await pay({}, s.as)).status, (await pay({}, { ...sir, Origin: "https://evil.example" })).status], [401, 403]);
  const unpaid = async () => (await (await get("/api/admin/unpaid", sir)).json()).grades.find((g) => g.grade === 8).students.some((x) => x.id === id);
  const report = async () => (await (await get(`/api/admin/report?student=${id}&month=2028-09`, sir)).json()).report.payments[0].status;
  const row = async () => (await (await get("/api/admin/orders?month=2028-09", sir)).json()).orders.find((o) => o.name === "Cash Kid");
  assert.deepEqual([await unpaid(), await report()], [true, "none"]);
  const [first, second] = await Promise.all([pay(), pay()]);
  assert.deepEqual([first.status, second.status].sort(), [200, 409], "pressing twice records it once");
  assert.deepEqual([await unpaid(), await report(), (await s.me()).payments], [false, "paid", [{ kind: "fee", grade: 8, month: "2028-09", status: "paid" }]]);
  const o = await row();
  assert.deepEqual([o.method, o.mode, o.status, o.cents, o.day, o.who], ["cash", "live", "paid", 150000, "2028-09-09", "Sir"]);
  assert.equal((await post("/api/pay/bank", { grade: 8, month: "2028-09", slip: PNG }, s.as)).status, 409, "the student is not asked to pay again");
  const csv = async () => (await (await get("/api/admin/payments.csv", sir)).text()).split("\r\n").find((l) => l.includes(o.id));
  assert.match(await csv(), /"Grade 8","2028-09","1500\.00","Cash","Paid","Real","2028-09-09","Sir",""$/);
  const cancel = (reason, as = sir) => post("/api/admin/cash-cancel", { id: o.id, reason }, as);
  assert.deepEqual([(await cancel("")).status, (await cancel(undefined)).status, (await cancel("Wrong student", s.as)).status], [400, 400, 401]);
  assert.equal((await cancel("Wrong student")).status, 200);
  assert.deepEqual([(await row()).status, (await row()).reason, await unpaid(), await report(), (await cancel("again")).status], ["cancelled", "Wrong student", true, "none", 409]);
  assert.match(await csv(), /"Cash","Cancelled","Real","2028-09-09","Sir","Wrong student"$/);
  // A slip that waits, and one refused before cash came
  const slip = new URL((await (await post("/api/pay/bank", { grade: 8, month: "2028-09", slip: PNG }, s.as)).json()).url, base).searchParams.get("order");
  assert.equal((await pay()).status, 409);
  assert.equal((await post("/api/admin/cash-cancel", { id: slip, reason: "not cash" }, sir)).status, 404);
  await post("/api/admin/decide", { id: slip, paid: false }, sir);
  assert.equal((await pay()).status, 200);
  assert.equal((await post("/api/admin/decide", { id: slip, paid: true }, sir)).status, 409, "not paid twice");
  const { records } = await (await get("/api/admin/records?kind=payment", sir)).json(), mine = records.filter((r) => r.name === "Cash Kid");
  assert.deepEqual(mine.map((r) => [r.who, r.what.split(/[:,]/)[0].split(" LKR")[0]]), [["Sir", "Cash"], ["Sir", "Bank slip refused"], ["Sir", "Cancelled cash"], ["Sir", "Cash"]]);
  delete env.TRUST_PROXY;
  await realTime();
});
test("an older payments table gets the new columns, and nothing is lost", async () => {
  const data = path.join(dir, "old-orders"), file = path.join(data, "site.db");
  fs.mkdirSync(data);
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE orders (id TEXT PRIMARY KEY, token TEXT NOT NULL, created TEXT NOT NULL, student INTEGER, name TEXT NOT NULL, phone TEXT NOT NULL, kind TEXT NOT NULL, grade INTEGER NOT NULL, month TEXT NOT NULL,
    cents INTEGER NOT NULL, method TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, checkout TEXT, slip TEXT, note TEXT, updated TEXT NOT NULL);
    INSERT INTO orders VALUES ('AM-OLD2222', 't', '2026-01-01T00:00:00Z', NULL, 'Old Payer', '94771234567', 'fee', 8, '2026-01', 200000, 'bank', 'live', 'paid', NULL, NULL, NULL, '2026-01-01T00:00:00Z')`);
  old.close();
  for (let i = 0; i < 2; i++) { const site = createApp({ ...env, DATA_DIR: data }, { log: quiet }); await listen(site); await close(site); }
  const db = new DatabaseSync(file);
  assert.deepEqual({ ...db.prepare("SELECT name, cents, status, day, who FROM orders").get() }, { name: "Old Payer", cents: 200000, status: "paid", day: null, who: null });
  db.close();
});
test("physical class: a QR card marks a student only for sir or an assistant, and a lost card stops working", async () => {
  write({});
  env.TRUST_PROXY = "1";
  on("2028-10-02T04:00:00Z");
  const sir = await sirNow(), s = await join("Card Kid"), id = (await s.me()).student.id, away = await join("Card Away", [6]), two = await sibling(s, "Card Sister");
  const mine = async (who = s, student = id) => { const res = await get(`/api/card?student=${student}`, who.as); return [res.status, (await res.json()).code]; };
  const [, code] = await mine();
  assert.match(code, /^[\w-]{22}$/);
  assert.equal((await mine())[1], code, "it stays the same");
  assert.deepEqual([(await mine(away)).at(0), (await mine({ as: {} })).at(0), (await mine(s, two))[1] === code], [403, 401, false]);
  const scan = (c = code, as = sir) => post("/api/admin/checkin", { code: c }, as), start = (more = {}) => post("/api/admin/checkin-start", { grade: 8, date: "2028-10-02", ...more }, sir);
  const list = async (date = "2028-10-02") => (await (await get(`/api/admin/presence?grade=8&date=${date}`, sir)).json()), here = async (date) => (await list(date)).rows.find((r) => r.id === id).how;
  assert.equal((await scan()).status, 409, "no class is picked");
  for (const bad of [{ grade: 12 }, { date: "2028-10-03" }, { date: "x" }]) assert.equal((await start(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await start()).status, 200);
  assert.deepEqual([(await scan(code, {})).status, (await scan(code, s.as)).status, (await scan(code, { ...sir, Origin: "https://evil.example" })).status], [401, 401, 403]);
  assert.equal((await get("/checkin.html")).status, 200);
  assert.equal(await here(), null, "opening the link marks nothing");
  const first = await (await scan()).json();
  assert.deepEqual([first.name, first.grade, first.date, first.enrolled, first.already, first.fee, first.count], ["Card Kid", 8, "2028-10-02", true, false, "none", 1]);
  await post("/api/admin/cash", { student: id, grade: 8, month: "2028-10", amount: "2,000", date: "2028-10-02" }, sir);
  const again = await (await scan()).json();
  assert.deepEqual([again.already, again.fee, again.count], [true, "paid", 1]);
  // Not in this grade: shown clearly, not marked
  const other = await (await scan((await mine(away, (await away.me()).student.id))[1])).json();
  assert.deepEqual([other.name, other.enrolled, other.grades, other.count], ["Card Away", false, [6], 1]);
  for (const bad of ["", "x".repeat(22), null, { a: 1 }, id]) assert.equal((await scan(bad)).status, 404, String(bad));
  // By hand
  const tick = (present, more = {}) => post("/api/admin/presence", { student: id, grade: 8, date: "2028-10-02", present, ...more }, sir);
  assert.equal(await here(), "qr");
  assert.equal((await tick(false)).status, 200);
  assert.equal(await here(), null);
  assert.deepEqual([(await tick(true)).status, await here()], [200, "hand"]);
  assert.deepEqual([(await tick("yes")).status, (await tick(true, { student: (await away.me()).student.id })).status, (await tick(true, { date: "2028-10-05" })).status], [400, 400, 400]);
  // A lost card
  assert.equal((await post("/api/admin/card-new", { student: id }, sir)).status, 200);
  const fresh = (await mine())[1];
  assert.notEqual(fresh, code);
  const old = await scan(code);
  assert.deepEqual([old.status, (await old.json()).error, (await scan(fresh)).status], [410, "This is an old card. Sir made a new one, so this one does not work.", 200]);
  const { cards, site } = await (await get("/api/admin/cards?grade=8", sir)).json();
  assert.deepEqual([cards.find((c) => c.id === id).code, site], [fresh, "https://site.example"]);
  // The report keeps physical and online classes apart. Today is not missed yet.
  const mate = await join("Card Mate"), mateId = (await mate.me()).student.id;
  on("2028-10-09T04:00:00Z");
  const sir2 = await sirNow(), report = async () => (await (await get(`/api/admin/report?student=${id}&month=2028-10`, sir2)).json()).report;
  assert.equal((await scan(fresh, sir2)).status, 409, "a class picked last week has ended");
  await post("/api/admin/presence", { student: mateId, grade: 8, date: "2028-10-09", present: true }, sir2);
  assert.deepEqual((await report()).physical.map((c) => [c.date, c.joined]), [["2028-10-02", true]]);
  on("2028-10-10T04:00:00Z");
  Object.assign(sir2, await sirNow());
  assert.deepEqual([(await report()).physical.map((c) => [c.date, c.joined]), (await report()).classes], [[["2028-10-02", true], ["2028-10-09", false]], []]);
  // Deleting the student takes the card and attendance, and the name out of the list
  await post("/api/admin/remove", { id }, sir2);
  const { records } = await (await get("/api/admin/records", sir2)).json();
  assert.equal(JSON.stringify(records).includes("Card Kid"), false);
  assert.ok(records.some((r) => r.what === "Present at the Grade 8 class on 2028-10-02 (QR card)" && r.name === null));
  delete env.TRUST_PROXY;
  await realTime();
});
test("QR scanner: the server checks the login, the part, the class and the code of every scan", async () => {
  write({});
  const { site, at, send, login, read, add } = await staffSite("scan");
  let n = 0;
  const join = async (name, grades) => {
    const res = await fetch(at + "/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, town: "Galle", age: 14, phone: `075600000${++n}`, password: "secret-123" }) }), cookie = res.headers.get("set-cookie").split(";")[0];
    for (const grade of grades) await send("/api/enrol", { grade }, cookie);
    const { student } = await (await read("/api/me", cookie)).json();
    return { cookie, id: student.id, code: (await (await read(`/api/card?student=${student.id}`, cookie)).json()).code };
  };
  const kid = await join("scan kid", [8]), away = await join("Scan Away", [6]);
  await join("Scan Mate", [8]);
  await add({ can: ["attendance"] });
  await add({ name: "Helper2", user: "helper2", can: ["payments"] });
  const door = (await login("Helper1", HELPER.password)).cookie, money = (await login("Helper2", HELPER.password)).cookie;
  assert.ok(door && money);
  const { today } = await (await read("/api/admin/presence?grade=8", door)).json();
  const scan = (more = {}, cookie = door) => send("/api/admin/checkin", { code: kid.code, grade: 8, date: today, ...more }, cookie), undo = (cookie = door) => send("/api/admin/presence", { student: kid.id, grade: 8, date: today, present: false }, cookie);
  const present = async () => (await (await read(`/api/admin/presence?grade=8&date=${today}`)).json()).rows.filter((r) => r.how).length;
  assert.deepEqual([(await scan({}, "")).status, (await scan({}, kid.cookie)).status, (await scan({}, money)).status, (await undo(money)).status], [401, 401, 403, 403]);
  assert.equal((await fetch(at + "/api/admin/checkin", { method: "POST", headers: { "Content-Type": "application/json", Cookie: door, Origin: "https://evil.example" }, body: JSON.stringify({ code: kid.code, grade: 8, date: today }) })).status, 403);
  for (const bad of [{ grade: 12 }, { grade: null }, { grade: undefined }, { date: "2999-01-01" }, { date: "x" }, { date: undefined }]) assert.equal((await scan(bad)).status, 400, JSON.stringify(bad));
  for (const code of ["", "x".repeat(22), null, kid.id]) assert.equal((await scan({ code })).status, 404, String(code));
  const other = await (await scan({ code: away.code })).json();
  assert.deepEqual([other.name, other.enrolled, other.count, other.total], ["Scan Away", false, 0, 2]);
  assert.equal(await present(), 0, "nothing above marked anybody");
  const first = await (await scan()).json(), again = await (await scan()).json();
  assert.deepEqual([first.name, first.already, first.fee, first.count, first.total], ["Scan Kid", false, "none", 1, 2]);
  assert.deepEqual([again.already, again.count], [true, 1]);
  assert.equal((await send("/api/admin/checkin", { code: kid.code }, door)).status, 409, "the scanner does not pick a class for the phone's camera app");
  const undone = await (await undo()).json();
  assert.deepEqual([undone.count, undone.total, await present()], [0, 2, 0]);
  await send("/api/admin/card-new", { student: kid.id }, door);
  assert.equal((await scan()).status, 410, "an old card");
  assert.equal(await present(), 0);
  // The camera is allowed only where it is needed
  const camera = async (page, cookie = "") => /camera=\(self\)/.test((await read(page, cookie)).headers.get("permissions-policy"));
  assert.deepEqual([await camera("/admin", door), await camera("/admin", money), await camera("/profile.html", kid.cookie)], [true, false, true]);
  for (const page of ["/", "/account.html", "/checkin.html", "/privacy.html", "/api/me"]) assert.equal(await camera(page), false, page);
  assert.equal((await read("/", "")).headers.get("permissions-policy"), "camera=(), microphone=()");
  const reader = await fetch(at + "/qr-reader.js?v=1.4.0");
  assert.match(reader.headers.get("content-type"), /javascript/);
  assert.match(await reader.text(), /jsQR/);
  await close(site);
});
test("QR card: what is sent for it, the warning before printing, and the same card for the family and sir", async () => {
  write({});
  const { read, sir, site, at, send } = await staffSite("card");
  const cookie = (await fetch(at + "/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "pawan perera", town: "Galle", age: 14, phone: "0757777777", password: "secret-123" }) })).headers.get("set-cookie").split(";")[0];
  for (const grade of [8, 6]) await send("/api/enrol", { grade }, cookie);
  const { site: own, ...mine } = await (await read("/api/card", cookie)).json(), all = await (await read("/api/admin/cards?grade=8", sir)).json();
  assert.deepEqual([mine.name, mine.photo, mine.grades, Object.keys(mine).sort()], ["Pawan Perera", "", [6, 8], ["code", "grades", "id", "name", "photo"]], "no phone number");
  assert.deepEqual(all.cards, [mine]);
  assert.equal(own, all.site);
  await close(site);
  for (const [address, local] of [["http://localhost:3000", true], ["http://LOCALHOST", true], ["http://127.0.0.1:3000", true], ["http://192.168.1.5:3000", true], ["http://sir-laptop:3000", true], ["https://maths.example", false], ["https://10maths.lk", false]]) {
    const place = fs.mkdtempSync(path.join(dir, "address-")), one = createApp({ DATA_DIR: place, ADMIN_PASSWORD: PASS, SITE_URL: address }, { log: quiet });
    await new Promise((done) => one.listen(0, "127.0.0.1", done));
    const there = `http://127.0.0.1:${one.address().port}`, login = await fetch(there + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: "sir", password: PASS }) });
    const answer = await (await fetch(there + "/api/admin/cards?grade=8", { headers: { Cookie: login.headers.get("set-cookie").split(";")[0] } })).json();
    assert.equal(answer.local, local, address);
    await close(one);
  }
});
test("QR card picture: the code scans, the full name is on it, and the file name is safe", () => {
  const need = createRequire(import.meta.url), read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
  const { QrTools, Tools } = vm.runInNewContext(`${read("tools.js")}\n${read("qr-tools.js")}\n;({ QrTools, Tools })`, { qrcode: need("qrcode-generator"), t: (text, v = {}) => text.replace(/\{(\w+)\}/g, (_, k) => v[k]), location: { origin: "http://localhost:3000" } });
  const { WIDE, HIGH } = QrTools, code = "Ab3_-".repeat(5).slice(0, 22);
  // A pen that keeps the rectangles as dots, and the words as a list
  const draw = (info, site, photo) => {
    const dots = new Uint8ClampedArray(WIDE * HIGH * 4), words = [], fills = [];
    let clips = 0;
    const pen = { font: "", fillStyle: "", fillRect(x, y, w, h) {
      fills.push([this.fillStyle, x, y, w, h]);
      assert.ok([x, y, w, h].every(Number.isInteger), "whole dots only");
      const c = this.fillStyle === "#fff" ? [255, 255, 255] : this.fillStyle === "#000" ? [0, 0, 0] : this.fillStyle.slice(1).match(/../g).map((v) => parseInt(v, 16));
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dots.set([...c, 255], (j * WIDE + i) * 4);
    }, measureText(text) { return { width: text.length * parseInt(this.font.split(" ")[1], 10) * 0.62 }; }, fillText(text, x, y) { words.push({ text, x, y, wide: this.textAlign === "left" ? this.measureText(text).width : 0 }); }, clip() { clips++; }, drawImage() {}, save() {}, restore() {}, beginPath() {}, arc() {}, strokeRect() {} };
    QrTools.paint(pen, info, site, {}, photo);
    return { dots, words, fills, clips };
  };
  const long = "Wickramasinghearachchilage Dona Sanduni Hansika Abeywickrama Jayawardena Gunath";
  for (const [name, grades, site, photo] of [["Pawan Perera", [8], "https://maths.example", true], [long, [6, 8, 9], "https://a-rather-long-name-for-a-maths-class.example.lk", false], ["A".repeat(80), [], "", false]]) {
    const { dots, words, fills, clips } = draw({ name, grades, code }, site, photo), found = need("jsqr")(dots, WIDE, HIGH);
    assert.equal(found?.data, `${site || "http://localhost:3000"}/checkin.html#${code}`, name);
    assert.deepEqual([fills[1][0], fills[1].slice(1, 4)], [Tools.colour(grades[0]), [0, 0, WIDE]], "the band");
    assert.equal(clips, photo ? 1 : 0);
    const black = fills.filter(([c]) => c === "#000"), dot = black[0][3], left = Math.min(...black.map((b) => b[1])), right = Math.max(...black.map((b) => b[1] + dot)), top = Math.min(...black.map((b) => b[2])), bottom = Math.max(...black.map((b) => b[2] + dot));
    assert.ok(right - left > WIDE * 0.75, "large");
    assert.ok(Math.min(left, WIDE - right, top - fills[1][4]) >= dot * 4, "empty space around it");
    const texts = words.map((w) => w.text), student = words.slice(2);
    assert.deepEqual(texts.slice(0, 2), ["Enjoy with Mathematics", "Amila Manoj"]);
    assert.equal(texts.slice(2, grades.length ? -1 : undefined).join("").replaceAll(" ", ""), name.replaceAll(" ", ""), "the full name");
    if (grades.length) assert.equal(texts.at(-1), `Grade ${grades.join(", ")}`);
    assert.ok(student.every((w) => w.y > bottom + dot * 4 && w.y < HIGH - 30 && w.x + w.wide <= WIDE), JSON.stringify(student));
  }
  // The code alone, large on the student's screen: the same code, black on white, with four empty squares around it
  for (const site of ["https://maths.example", ""]) {
    const svg = QrTools.codeSvg(code, site), n = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)[1]), size = n * 8, dots = new Uint8ClampedArray(size * size * 4).fill(255);
    const squares = [...svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => [Number(m[1]), Number(m[2])]);
    for (const [x, y] of squares) for (let j = y * 8; j < y * 8 + 8; j++) for (let i = x * 8; i < x * 8 + 8; i++) dots.set([0, 0, 0], (j * size + i) * 4);
    assert.equal(need("jsqr")(dots, size, size)?.data, `${site || "http://localhost:3000"}/checkin.html#${code}`);
    assert.deepEqual([Math.min(...squares.flat()), Math.max(...squares.flat())], [4, n - 5]);
  }
  for (const [name, file] of [["Pawan Perera", "Pawan-Perera"], ["K. A. O'Neil / ..\\x", "K-A-O-Neil-x"], ["නිමල් පෙරේරා", "නිමල්-පෙරේරා"], ["...", "Student"]]) assert.equal(QrTools.fileName(name), `${file}-QR-card.png`);
});
test("who recorded what: the assistant's name is on payments, marks and attendance", async () => {
  write({});
  const { site, at, send, login, read, add } = await staffSite("log");
  const kid = (await fetch(at + "/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Log Kid", town: "Galle", age: 14, phone: "0755555555", password: "secret-123" }) })).headers.get("set-cookie").split(";")[0];
  await send("/api/enrol", { grade: 8 }, kid);
  await add({ can: ["attendance", "payments", "marks"] });
  const { cookie } = await login("Helper1", HELPER.password), { today, month: m, students: [{ id }] } = await (await read("/api/admin/cash?grade=8", cookie)).json();
  assert.equal((await send("/api/admin/cash", { student: id, grade: 8, month: m, amount: "2,000", date: today }, cookie)).status, 200);
  assert.equal((await send("/api/admin/presence", { student: id, grade: 8, date: today, present: true }, cookie)).status, 200);
  assert.equal((await send("/api/admin/paper", { grade: 8, name: "Test 1", date: today, total: 50, marks: [{ student: id, mark: 40 }] }, cookie)).status, 200);
  const { records } = await (await read("/api/admin/records")).json();
  assert.deepEqual(records.map((r) => [r.who, r.kind]), [["Helper1", "marks"], ["Helper1", "attendance"], ["Helper1", "payment"]]);
  assert.equal((await read("/api/admin/records", cookie)).status, 403);
  await close(site);
});
test("simple maths: fractions, powers, roots, degrees and pi", async () => {
  const { tree } = new Function(`${await (await get("/quiz-tools.js")).text()};return QuizTools`)();
  assert.deepEqual(tree("2 1/2"), ["2 ", { frac: [["1"], ["2"]] }]);
  assert.deepEqual(tree("[x^2+1/y]"), [{ frac: [["x", { sup: ["2"] }, "+1"], ["y"]] }]);
  assert.deepEqual(tree("2^(n+1) - x^-1"), ["2", { sup: ["n+1"] }, " - x", { sup: ["-1"] }]);
  assert.deepEqual(tree("√50 cbrt(8)"), [{ root: ["50"], cube: false }, " ", { root: ["8"], cube: true }]);
  assert.deepEqual(tree("90 deg, 2pi"), ["90°, 2π"]);
  for (const plain of ["1/2/2027", "km/h", "pick a pie", "[0, 1]", "(open", "a ^ b", "<img src=x onerror=alert(1)>"]) assert.deepEqual(tree(plain), [plain]);
  tree("([".repeat(500) + "^".repeat(500)); // odd typing does not break the page
});
test("password guessing is slowed down", async () => {
  const s = await join("Guessed At", []);
  let last;
  for (let i = 0; i < 12; i++) last = await post("/api/login", { user: s.phone, password: `guess-${i}` });
  assert.equal(last.status, 429);
  for (let i = 0; i < 10; i++) assert.equal((await post("/api/login", { user: "sir", password: `guess-${i}` })).status, 401);
  // After ten wrong tries even the right password has to wait
  assert.equal((await post("/api/login", { user: "sir", password: PASS })).status, 429);
});

// Found by using the whole site like a real person. A site of its own, with a clock that can be moved.
const clockSite = async (name, start) => {
  const own = { now: Date.parse(start) }, site = createApp({ ...env, DATA_DIR: path.join(dir, name) }, { log: { log() {}, error: (e) => own.errors.push(e) }, clock: () => own.now });
  own.errors = [];
  extra.push(site);
  own.at = await listen(site);
  own.send = async (p, v, c = "", more = {}) => { const res = await fetch(own.at + p, { method: v ? "POST" : "GET", redirect: "manual", headers: { "Content-Type": "application/json", Cookie: c, ...more }, body: v && JSON.stringify(v) }), text = await res.text(); let value = null; try { value = JSON.parse(text); } catch { /* a page */ } return { status: res.status, text, value, cookie: res.headers.getSetCookie()[0]?.split(";")[0] || "" }; };
  own.sir = async () => (await own.send("/api/login", { user: "sir", password: PASS })).cookie;
  own.join = async (who, phone, grades = []) => { const { status, cookie } = await own.send("/api/signup", { name: who, town: "Galle", age: 14, phone, password: "kite-4242" }); assert.equal(status, 200, phone); for (const grade of grades) await own.send("/api/enrol", { grade }, cookie); return cookie; };
  return own;
};
test("phone numbers: every usual way of writing one is the same account", async () => {
  const s = await clockSite("phones", "2027-01-10T10:00:00+05:30");
  await s.join("One Number", "+94 077 123 4567");
  for (const user of ["0771234567", "771234567", "94771234567", "+94 77 123 4567", "0094 77 123 4567", "077-123-4567"]) assert.equal((await s.send("/api/login", { user, password: "kite-4242" })).status, 200, user);
  for (const phone of ["77123456", "07712345678", "1077123456789"]) assert.equal((await s.send("/api/signup", { name: "Bad", town: "Galle", age: 14, phone, password: "kite-4242" })).status, 400, phone);
});
test("an address that does not open shows a page with the reason, and a strange one is not a server error", async () => {
  const s = await clockSite("problem", "2027-01-10T10:00:00+05:30"), kid = await s.join("Early Bird", "0771234567", [8]), html = { Accept: "text/html,*/*" };
  const early = await s.send("/api/join?grade=8", null, kid, html);
  assert.equal(early.status, 403);
  assert.match(early.text, /<h1>This did not open<\/h1>\s*<p id="why">This class is not open yet\.<\/p>[\s\S]*href="\/my-classes\.html"/);
  assert.doesNotMatch(early.text, / (?:href|src)="(?![\/#])/, "the links work from /api/ too");
  assert.match((await s.send("/nothing", null, kid, html)).text, /<h1>This did not open<\/h1>\s*<p id="why">Page not found\.</);
  assert.match((await s.send("/api/admin/slip?order=x", null, await s.sir(), html)).text, /There is no slip\.[\s\S]*href="\/admin">Admin page</);
  assert.deepEqual((await s.send("/api/join?grade=8", null, kid)).value, { error: "This class is not open yet." }, "a script still gets the bare answer");
  assert.equal(await new Promise((r) => http.get({ host: "127.0.0.1", port: new URL(s.at).port, path: "//" }, (x) => { x.resume(); r(x.statusCode); })), 404);
  assert.deepEqual(s.errors, []);
});
test("a new password from sir works at once, also after ten wrong tries", async () => {
  const s = await clockSite("locked", "2027-01-10T10:00:00+05:30"), sir = await s.sir(), tryAll = async (user) => { let last; for (let i = 0; i < 11; i++) last = await s.send("/api/login", { user, password: `guess-${i}` }); return last.status; };
  await s.join("Forgot It", "0771234567");
  assert.equal(await tryAll("0771234567"), 429);
  const { password } = (await s.send("/api/admin/password", { id: 1 }, sir)).value;
  assert.equal((await s.send("/api/login", { user: "0771234567", password })).status, 200);
  await s.send("/api/admin/assistant", { user: "Nimali", password: "green-lamp-42", can: [] }, sir);
  assert.equal(await tryAll("Nimali"), 429);
  assert.equal((await s.send("/api/admin/assistant", { id: 1, user: "Nimali", password: "green-lamp-43", can: [] }, sir)).status, 200);
  assert.equal((await s.send("/api/login", { user: "Nimali", password: "green-lamp-43" })).status, 200);
});
test("marks: a student who joined after a quiz closed or homework was due did not miss it", async () => {
  const s = await clockSite("later", "2027-02-02T10:00:00+05:30");
  let sir = await s.sir();
  await s.join("Was There", "0771111111", [8]);
  const quiz = (await s.send("/api/admin/quiz", { grade: 8, title: "Q", opens: "2027-02-02T09:00", closes: "2027-02-03T09:00", minutes: 10, publish: true, questions: [{ text: "a", answers: ["1", "2"], correct: 0, marks: 1, picture: null, explanation: "" }] }, sir)).value.id;
  const homework = (await s.send("/api/admin/homework", { grade: 8, title: "H", text: "x", due: "2027-02-03T09:00", total: 10, late: false }, sir)).value.id;
  s.now += 7 * 864e5;
  sir = await s.sir();
  await s.join("Came Later", "0772222222", [8]);
  for (const [kind, id] of [["quiz", quiz], ["homework", homework]]) {
    const { test: facts, rows } = (await s.send(`/api/admin/mark-sheet?kind=${kind}&id=${id}`, null, sir)).value;
    assert.deepEqual([facts.absent, ...rows.map((r) => `${r.name}: ${r.state}`)], [1, "Came Later: later", "Was There: absent"], kind);
  }
  assert.doesNotMatch((await s.send("/api/admin/marks.csv?grade=8", null, sir)).text, /Came Later/);
});
test("one class: a cancelled date is not shown any more after the weekday changes", async () => {
  const s = await clockSite("weekday", "2027-02-10T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("Friday Kid", "0771234567", [8]);
  const changes = async () => (await s.send("/api/me", null, kid)).value.changes[8].map((c) => c.date), day = (name) => s.send("/api/admin/class", { grade: 8, day: name, start: "16:00", end: "18:00", price: "2,000", hallDay: "", hallTime: "", hall: "" }, sir);
  assert.equal((await s.send("/api/admin/change", { grade: 8, date: "2027-02-12", cancel: true }, sir)).status, 200);
  assert.deepEqual(await changes(), ["2027-02-12"]);
  await day("Sunday");
  assert.deepEqual(await changes(), []);
  await day("Friday");
  assert.deepEqual(await changes(), ["2027-02-12"], "still cancelled when the class is on Friday again");
});
test("times: the Zoom button and the month change at midnight in Sri Lanka", async () => {
  const s = await clockSite("midnight", "2027-01-31T23:49:59+05:30"), sir = await s.sir();
  await s.send("/api/admin/class", { grade: 8, day: "Monday", start: "00:05", end: "01:00", price: "2,000", hallDay: "", hallTime: "", hall: "" }, sir);
  await s.send("/api/admin/link", { grade: 8, url: "https://zoom.us/j/8" }, sir);
  const kid = await s.join("Night Kid", "0771234567", [8]), press = async () => (await s.send("/api/join?grade=8", null, kid)).status, first = async () => (await s.send("/api/options")).value.months[0];
  assert.equal(await press(), 403);
  s.now += 1000;
  assert.deepEqual([await press(), await first()], [302, "2027-01"]);
  s.now = Date.parse("2027-02-01T00:00:00+05:30");
  assert.deepEqual([await press(), await first()], [302, "2027-02"]);
  const report = async (month) => (await s.send(`/api/admin/report?student=1&month=${month}`, null, sir)).value.report.classes.map((c) => c.date);
  assert.deepEqual([await report("2027-01"), await report("2027-02")], [[], ["2027-02-01"]]);
});
test("backup: the file really works as the database of a new site", async () => {
  const s = await clockSite("backed-up", "2027-01-10T10:00:00+05:30"), kid = await s.join("Kept Student", "0771234567", [8]), sir = await s.sir(), place = path.join(dir, "restored");
  fs.mkdirSync(place);
  fs.writeFileSync(path.join(place, "site.db"), Buffer.from(await (await fetch(`${s.at}/api/admin/backup`, { headers: { Cookie: sir } })).arrayBuffer()));
  const again = await clockSite("restored", "2027-01-10T11:00:00+05:30");
  assert.equal((await again.send("/api/login", { user: "0771234567", password: "kite-4242" })).status, 200);
  assert.deepEqual((await again.send("/api/me", null, kid)).value.grades, [8]);
});
test("a bank slip that cannot be used leaves no payment and no file", async () => {
  const s = await clockSite("slips", "2027-01-10T10:00:00+05:30"), kid = await s.join("Slip Twice", "0771234567", [8]), files = () => fs.readdirSync(path.join(dir, "slips", "slips")).length;
  const pay = async () => (await s.send("/api/pay/bank", { grade: 8, month: "2027-01", slip: PNG }, kid)).status;
  assert.deepEqual([await pay(), files()], [200, 1]);
  assert.deepEqual([await pay(), files()], [409, 1]);
});
test("pages: the large block of the student's home page is styled by an id no other page has", () => {
  const folder = new URL("../public/", import.meta.url);
  assert.deepEqual(fs.readdirSync(folder).filter((f) => f.endsWith(".html") && fs.readFileSync(new URL(f, folder), "utf8").includes('id="next"')), ["classes.html"]);
  assert.match(fs.readFileSync(new URL("pay.html", folder), "utf8"), /photo-tools\.js"><\/script>\s*<script src="pay\.js"/, "a slip photo is made smaller before it is sent");
});

// Website pages
const webSite = async (name) => {
  const s = await clockSite(name, "2027-04-20T10:00:00+05:30"), sir = await s.sir(), web = async (part, value) => s.send("/api/admin/website", { part, ...value }, sir);
  const shown = async () => JSON.parse(vm.runInNewContext(`${(await s.send("/details.js")).text};JSON.stringify(DETAILS)`));
  return { s, sir, web, shown, admin: async () => (await s.send("/api/admin/website", null, sir)).value };
};
const WHY = { degree: "BSc", university: "Test University", message: "Hello", startYear: "2010", students: "1,500+", reasons: ["Small classes", " ", "Weekly quiz"], quote: "", quoteName: "" };
const SUM = { year: "2025", exam: "O/L", sat: "40", a: "20", b: "10", c: "5", note: "" };
test("website pages: what sir types shows, and wrong details are refused", async () => {
  const { s, sir, web, shown, admin } = await webSite("web-text");
  const before = await admin();
  assert.deepEqual([before.degree, before.results, before.albums, before.photo], ["", [], [], ""], "nothing is made up for a new site");
  assert.deepEqual((await web("why", WHY)).value, { ...WHY, reasons: ["Small classes", "Weekly quiz"] });
  assert.equal((await web("results", { results: [{ ...SUM, year: "2023" }, SUM] })).status, 200);
  assert.equal((await web("place", { place: "12 Main Street, Galle", placeMap: "https://maps.app.goo.gl/abc" })).status, 200);
  const d = await shown();
  assert.deepEqual([d.degree, d.startYear, d.results.map((r) => r.year), d.place], ["BSc", "2010", [2025, 2023], "12 Main Street, Galle"]);
  for (const bad of [{ startYear: "2028" }, { startYear: "19" }, { students: "many" }, { reasons: "one" }, { degree: "x".repeat(121) }, { quoteName: "Someone" }, { degree: null }]) assert.equal((await web("why", { ...WHY, ...bad })).status, 400, JSON.stringify(bad));
  for (const bad of [{ year: "" }, { year: "2028" }, { exam: "" }, { a: "-1" }, { a: "x" }, { sat: "30" }, { sat: "", a: "", b: "", c: "" }]) assert.equal((await web("results", { results: [{ ...SUM, ...bad }] })).status, 400, JSON.stringify(bad));
  for (const bad of ["javascript:alert(1)", "http://maps.google.com/x", "https://google.com.evil.example/x", "https://evil.example"]) assert.equal((await web("place", { place: "Galle", placeMap: bad })).status, 400, bad);
  for (const part of ["contact", "settings", "constructor", "grade 8", undefined]) assert.equal((await web(part, {})).status, 400, String(part));
  assert.equal((await admin()).degree, "BSc", "a refused change changes nothing");
  // The map goes when the place of the class changes, and the lessons stay
  const hall = (place) => s.send("/api/admin/class", { grade: 8, day: "", start: "", end: "", price: "2,000", hallDay: "Saturday", hallTime: "8.00 AM to 10.00 AM", hall: place }, sir), map = "https://maps.app.goo.gl/hall";
  assert.equal((await web("about", { grade: 8, lessons: [], map })).status, 400, "no physical class, no map");
  await hall("Galle");
  assert.equal((await web("about", { grade: 8, lessons: ["Fractions", "", "Algebra"], map })).status, 200);
  await hall("Galle");
  assert.deepEqual((await shown()).about[8], { lessons: ["Fractions", "Algebra"], map });
  await hall("Matara");
  assert.deepEqual((await shown()).about[8], { lessons: ["Fractions", "Algebra"], map: "" });
});
test("photo albums: hidden until sir shows them, in sir's order, without the place in a photo, and in the backup", async () => {
  const { s, sir, web, shown, admin } = await webSite("web-photos"), kid = await s.join("Photo Kid", "0771234567", [8]);
  const jpg = (secret) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe1, 0, 2 + secret.length]), Buffer.from(secret), Buffer.from([0xff, 0xdb, 0, 3, 1, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x55, 0xff, 0xd9])]).toString("base64"), P = jpg("GPS Galle secret");
  const album = (value) => s.send("/api/admin/album", { title: "Avurudu party", date: "2027-04-14", shown: false, ...value }, sir), add = async (id, photo = P, small = P) => s.send("/api/admin/web-photo", { album: id, photo, small }, sir);
  const list = async () => (await s.send("/api/albums")).value.albums, open = async (name, c = "") => (await fetch(`${s.at}/api/photo?name=${name}`, { headers: { Cookie: c } }));
  for (const bad of [{ title: " " }, { date: "" }, { date: "2027-04-21" }, { shown: "yes" }, { id: 99 }]) assert.notEqual((await album(bad)).status, 200, JSON.stringify(bad));
  const id = (await album()).value.id, names = [(await add(id)).value.name, (await add(id)).value.name];
  for (const bad of ["", "x", PNG, Buffer.from("<svg onload=alert(1)>").toString("base64")]) assert.equal((await add(id, bad)).status, 400, bad.slice(0, 9));
  assert.equal((await add(99)).status, 404);
  assert.deepEqual([await list(), (await open(names[0])).status, (await open(names[0], kid)).status, (await open(names[0], sir)).status], [[], 404, 404, 200], "hidden: only sir");
  await album({ id, shown: true });
  assert.deepEqual(await list(), [{ id, title: "Avurudu party", date: "2027-04-14", sample: false, photos: names }]);
  const res = await open(names[0]), bytes = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), bytes.includes("GPS")], [200, "image/jpeg", "private, max-age=3600", false]);
  // The order of photos and albums
  const second = (await album({ title: "Prize day", shown: true })).value.id, order = (inside, ids) => s.send("/api/admin/web-order", { album: inside, ids }, sir);
  await add(second);
  assert.deepEqual((await list()).map((a) => a.title), ["Prize day", "Avurudu party"], "a new album is first");
  assert.equal((await order(null, [id, second])).status, 200);
  const photos = (await admin()).albums[0].photos.map((p) => p.id);
  assert.equal((await order(id, [...photos].reverse())).status, 200);
  assert.deepEqual((await list()).map((a) => [a.title, a.photos.length]), [["Avurudu party", 2], ["Prize day", 1]]);
  assert.deepEqual((await list())[0].photos, [...names].reverse());
  for (const ids of [[photos[0]], [photos[0], photos[0]], [...photos, 99], "x"]) assert.equal((await order(id, ids)).status, 409, JSON.stringify(ids));
  // Sir's own photo: a new one takes the place of the old one
  const mine = (await add(null)).value.name, newer = (await add(null)).value.name;
  assert.deepEqual([(await shown()).photo, (await open(mine)).status, (await open(newer)).status], [`/api/photo?name=${newer}`, 404, 200]);
  // The backup has them all
  const place = path.join(dir, "web-restored");
  fs.mkdirSync(place);
  fs.writeFileSync(path.join(place, "site.db"), Buffer.from(await (await fetch(`${s.at}/api/admin/backup`, { headers: { Cookie: sir } })).arrayBuffer()));
  const back = await clockSite("web-restored", "2027-04-20T11:00:00+05:30");
  assert.deepEqual((await back.send("/api/albums")).value.albums, await list());
  assert.deepEqual(Buffer.from(await (await fetch(`${back.at}/api/photo?name=${names[0]}`)).arrayBuffer()), bytes);
  // Removed at once
  assert.equal((await s.send("/api/admin/web-photo-remove", { id: photos[0] }, sir)).status, 200);
  await s.send("/api/admin/album-remove", { id: second }, sir);
  await s.send("/api/admin/web-photo-remove", { id: null }, sir);
  assert.deepEqual([(await open(names[0])).status, (await open(newer)).status, (await shown()).photo ?? "", (await list()).length], [404, 404, "", 1]);
  assert.deepEqual(s.errors, []);
});
test("papers on a grade's page: a visitor gets the ones open to everyone, and a student also the ones for the class", async () => {
  const s = await clockSite("web-papers", "2027-04-20T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("Paper Kid", "0771234567", [8]);
  for (const enrolled of [true, false]) assert.equal((await s.send("/api/admin/past-paper", { title: enrolled ? "Closed" : "Open", year: 2026, term: "1", grades: [8], lessons: [], enrolled, paper: { url: "https://example.com/p" }, schemeFrom: "" }, sir)).status, 200);
  const titles = async (cookie) => (await s.send("/api/papers", null, cookie)).value.papers.map((x) => x.title).sort();
  assert.deepEqual([await titles(kid), await titles("")], [["Closed", "Open"], ["Open"]]);
  const locked = async (cookie) => (await s.send("/api/papers", null, cookie)).value.locked;
  await s.send("/api/admin/assistant", { user: "Helper", password: "green-lamp-42", can: [] }, sir);
  const helper = (await s.send("/api/login", { user: "Helper", password: "green-lamp-42" })).cookie;
  assert.deepEqual([await locked(), await locked(helper), await locked(sir)], [true, false, false]);
  for (const p of (await s.send("/api/admin/past-papers", null, sir)).value.papers.filter((x) => x.enrolled)) await s.send("/api/admin/past-paper-remove", { id: p.id }, sir);
  assert.equal(await locked(), false, "every paper is open to all");
});

// The profile page
const square = (side = 400, secret = "GPS Galle secret", more = 0, high = side) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 2 + secret.length]), Buffer.from(secret), Buffer.from([0xff, 0xdb, 0, 3, 1, 0xff, 0xc0, 0, 11, 8, high >> 8, high & 255, side >> 8, side & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x55]), Buffer.alloc(more, 0x55), Buffer.from([0xff, 0xd9])]).toString("base64");
test("profile photo: only the family, sir and assistants with attendance can open it", async () => {
  const s = await clockSite("portraits", "2027-04-20T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("Photo Kid", "0771234567", [8]), stranger = await s.join("Other Kid", "0771234568", [8]);
  const open = async (c, p = "/api/student/photo?student=1") => { const res = await fetch(s.at + p, { headers: { Cookie: c } }); return { status: res.status, cache: res.headers.get("cache-control"), type: res.headers.get("content-type"), bytes: Buffer.from(await res.arrayBuffer()) }; };
  const add = async (photo, c = kid, student = 1, more = {}) => (await s.send("/api/student/photo", { student, photo }, c, more)).status, admin = "/api/admin/student-photo?student=1";
  assert.deepEqual([(await open(kid)).status, (await open(sir, admin)).status], [404, 404]);
  for (const bad of ["", "x", PNG, Buffer.from("<svg onload=alert(1)>").toString("base64"), Buffer.from("%PDF-1.4").toString("base64"), square(601), square(400, "", 0, 300), square(400, "", 150 * 1024), null]) assert.equal(await add(bad), 400, String(bad).slice(0, 12));
  assert.equal((await s.send("/api/student/photo", { student: 1, photo: "A".repeat(400_000) }, kid)).status, 413);
  assert.deepEqual([await add(square(), ""), await add(square(), stranger), await add(square(), sir), await add(square(), kid, 1, { Origin: "https://evil.example" })], [401, 403, 401, 403]);
  assert.equal((await s.send("/api/me", null, kid)).value.student.photo, "");
  assert.equal(await add(square()), 200);
  const mine = await open(kid);
  assert.deepEqual([mine.status, mine.type, mine.cache, mine.bytes.includes("GPS")], [200, "image/jpeg", "no-store", false], "the place is taken out");
  // Who can and who cannot
  await s.send("/api/admin/assistant", { user: "Doorkeeper", password: "green-lamp-42", can: ["attendance"] }, sir);
  await s.send("/api/admin/assistant", { user: "Cashier", password: "green-lamp-43", can: ["payments", "homework", "questions", "marks", "papers", "classes"] }, sir);
  const door = (await s.send("/api/login", { user: "Doorkeeper", password: "green-lamp-42" })).cookie, cash = (await s.send("/api/login", { user: "Cashier", password: "green-lamp-43" })).cookie;
  assert.deepEqual([(await open("")).status, (await open(stranger)).status, (await open("", admin)).status, (await open(kid, admin)).status, (await open(stranger, admin)).status, (await open(cash, admin)).status, (await open(cash)).status], [401, 403, 401, 401, 401, 403, 401]);
  for (const c of [sir, door]) assert.deepEqual((await open(c, admin)).bytes, mine.bytes);
  assert.deepEqual((await s.send("/api/me", null, stranger)).value.students.map((x) => x.name), ["Other Kid"]);
  const name = (await s.send("/api/me", null, kid)).value.student.photo;
  for (const p of ["/details.js", "/api/albums", `/api/photo?name=${name}`, "/api/student/photo"]) assert.ok(!(await open("", p)).bytes.includes(name), p);
  assert.equal((await open("", `/api/photo?name=${name}`)).status, 404, "not with the photos of the website");
  // Where sir and the door see it
  assert.deepEqual((await s.send("/api/admin/students", null, sir)).value.students.map((x) => [x.name, x.photo]), [["Other Kid", ""], ["Photo Kid", name]]);
  assert.deepEqual((await s.send("/api/admin/presence?grade=8", null, door)).value.rows.map((x) => x.photo), ["", name]);
  await s.send("/api/admin/checkin-start", { grade: 8, date: "2027-04-20" }, door);
  const code = (await s.send("/api/card", null, kid)).value.code, scan = (await s.send("/api/admin/checkin", { code }, door)).value;
  assert.deepEqual([scan.id, scan.photo], [1, name]);
  // The backup has it
  const place = path.join(dir, "portraits-restored");
  fs.mkdirSync(place);
  fs.writeFileSync(path.join(place, "site.db"), Buffer.from(await (await fetch(`${s.at}/api/admin/backup`, { headers: { Cookie: sir } })).arrayBuffer()));
  const back = await clockSite("portraits-restored", "2027-04-20T11:00:00+05:30");
  assert.deepEqual(Buffer.from(await (await fetch(back.at + admin, { headers: { Cookie: await back.sir() } })).arrayBuffer()), mine.bytes);
  // Changed, removed by the family, removed by sir, and gone with the student
  assert.equal(await add(square(300)), 200);
  assert.notEqual((await s.send("/api/me", null, kid)).value.student.photo, name);
  const drop = async (c, value) => (await s.send("/api/student/photo-remove", value, c)).status, sirDrop = async (c) => (await s.send("/api/admin/student-photo-remove", { student: 1 }, c)).status;
  assert.deepEqual([await drop(stranger, { student: 1 }), await drop(sir, { student: 1 }), await sirDrop(door), await sirDrop(kid), (await open(kid)).status], [403, 401, 403, 401, 200]);
  assert.deepEqual([await drop(kid, { student: 1 }), (await open(kid)).status], [200, 404]);
  await add(square());
  assert.deepEqual([await sirDrop(sir), (await open(kid)).status], [200, 404]);
  await add(square());
  await s.send("/api/admin/remove", { id: 1 }, sir);
  const db = new DatabaseSync(path.join(dir, "portraits", "site.db"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM student_photos").get().n, 0);
  db.close();
  assert.ok(!fs.readdirSync(path.join(dir, "portraits"), { recursive: true }).some((f) => /\.(jpg|png)$/.test(f)), "never a file of its own");
  assert.deepEqual(s.errors, []);
});
test("profile: a name can be corrected, and a new number or password needs the password used now", async () => {
  const s = await clockSite("profile", "2027-04-20T10:00:00+05:30"), kid = await s.join("Nmal Perera", "0771234567", [8]), stranger = await s.join("Other Kid", "0771234568");
  const login = async (user, password) => (await s.send("/api/login", { user, password })), name = async (value, c = kid) => (await s.send("/api/student/name", value, c)).status, change = async (value, c = kid, more = {}) => (await s.send("/api/student/login", value, c, more)).status, me = async (c = kid) => (await s.send("/api/me", null, c)).value;
  assert.equal((await s.send("/api/admin/sibling", { id: 1, name: "Amaya Perera", town: "Galle", age: 11 }, await s.sir())).status, 200);
  assert.deepEqual([await name({ student: 1, name: "  Nimal   Perera " }), (await me()).students.map((x) => x.name)], [200, ["Nimal Perera", "Amaya Perera"]]);
  for (const bad of ["", "x", "y".repeat(81), null]) assert.equal(await name({ student: 1, name: bad }), 400, String(bad));
  assert.deepEqual([await name({ student: 1, name: "amaya perera" }), await name({ student: 1, name: "Hacked" }, stranger), await name({ student: 1, name: "Hacked" }, "")], [409, 403, 401]);

  const old = "kite-4242", other = (await login("0771234567", old)).cookie;
  assert.deepEqual([await change({ phone: "0771234569" }), await change({ phone: "0771234569", password: "wrong" }), await change({ next: "blue-kite-7" }), await change({ password: "wrong", next: "blue-kite-7" })], [403, 403, 403, 403]);
  assert.deepEqual([await change({ phone: "123", password: old }), await change({ phone: "0771234568", password: old })], [400, 409]);
  for (const next of ["", "12345", "123456", "0771234567", null]) assert.equal(await change({ password: old, next }), 400, String(next));
  assert.deepEqual([await change({ phone: "0771234569", password: old }, ""), await change({ phone: "0771234569", password: old }, kid, { Origin: "https://evil.example" }), (await me()).student.phone], [401, 403, "94771234567"]);
  assert.equal(await change({ phone: "+94 77 123 4569", password: old }), 200);
  assert.deepEqual([(await me()).student.phone, (await login("0771234567", old)).status, (await login("0771234569", old)).status], ["94771234569", 401, 200]);
  assert.equal(await change({ password: old, next: "blue-kite-7" }), 200);
  assert.deepEqual([(await login("0771234569", old)).status, (await login("0771234569", "blue-kite-7")).status], [401, 200]);
  assert.ok((await me()).student, "this phone stays logged in");
  assert.equal((await me(other)).student, null, "other phones are logged out");
  // Guessing is slowed down
  const tries = [];
  for (let i = 0; i < 11; i++) tries.push(await change({ password: "guess", next: "blue-kite-8" }));
  assert.deepEqual(tries, [...Array(10).fill(403), 429]);
  assert.deepEqual(s.errors, []);
});
test("profile button: it shows the grade of the next class, for each student", async () => {
  // A Tuesday. Grade 8 is on Friday, and Grade 6 on Wednesday
  const s = await clockSite("button", "2027-04-20T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("Many Classes", "0771234567", [6, 8]), grade = async () => (await s.send("/api/me", null, kid)).value.students.map((x) => x.grade);
  assert.deepEqual(await grade(), [8], "the only one with a time");
  assert.equal((await s.send("/api/admin/class", { grade: 6, day: "Wednesday", start: "16:00", end: "18:00", hallDay: "", hallTime: "", hall: "", price: "" }, sir)).status, 200);
  assert.deepEqual(await grade(), [6]);
  s.now = Date.parse("2027-04-21T19:00:00+05:30");
  assert.deepEqual(await grade(), [8], "after the Wednesday class");
  await s.send("/api/admin/sibling", { id: 1, name: "No Class", town: "Galle", age: 11 }, await s.sir());
  assert.deepEqual(await grade(), [8, 0]);
  assert.deepEqual(s.errors, []);
});
test("student pages: no Family part, no old buttons, and a used number gets a clear message", async () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"), pages = fs.readdirSync(new URL("../public/", import.meta.url)).filter((f) => f.endsWith(".html"));
  const mine = pages.filter((f) => read(f).includes('src="student.js"'));
  assert.deepEqual(mine, ["announcements.html", "classes.html", "homework.html", "marks.html", "my-classes.html", "papers.html", "pay.html", "profile.html", "questions.html", "quiz.html", "report.html"]);
  for (const f of mine) assert.doesNotMatch(read(f), /id="(family|qr|add|picks)"|Add a brother|>Log out</, f);
  for (const f of ["profile.js", "classes.js", "my-classes.js", "student.js"]) assert.doesNotMatch(read(f), /student\/add|drawFamily|canAdd/, f);
  const s = await clockSite("used", "2027-04-20T10:00:00+05:30");
  await s.join("First One", "0771234567");
  const again = await s.send("/api/signup", { name: "Second One", town: "Galle", age: 12, phone: "+94 77 123 4567", password: "kite-4243" });
  assert.deepEqual([again.status, again.value.error, again.cookie], [409, "This number already has an account. Log in with it. To add a brother or sister, ask sir on WhatsApp.", ""]);
  assert.match(read("account.html"), /id="taken" hidden><button[^>]*>Log in<\/button><a[^>]*>Ask sir on WhatsApp</);
});
test("student menu: each item has a page of its own, and old links to the classes still work", () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"), code = read("student.js");
  const links = [...code.slice(code.indexOf("const links = ["), code.indexOf("const link = (")).matchAll(/\["(\w+)", t\("[^"]+"\), ["`]([\w-]+\.html)([^"`]*)["`]/g)].map(([, name, page, rest]) => ({ name, page, rest }));
  assert.deepEqual(links.map((l) => l.name), ["home", "classes", "announcements", "homework", "quizzes", "marks", "questions", "papers", "report"]);
  assert.equal(new Set(links.map((l) => l.page)).size, links.length, "no two items open the same page");
  for (const { name, page, rest } of links) {
    assert.ok(!rest.includes("#"), `${name} does not scroll down another page`);
    assert.equal(/<body[^>]* data-page="(\w+)"/.exec(read(page))[1], name, "so only this item is marked");
  }
  // classes.js sends an old link to the Classes page before it loads anything
  const go = (hash, search = "") => { const to = []; vm.runInNewContext(read("classes.js"), { location: { hash, search, replace: (x) => to.push(x) }, Shell: {}, ClassTools: { load: async () => null }, Student: {}, document: { addEventListener() {}, querySelector: () => ({}) }, addEventListener() {}, t: (x) => x }); return to; };
  assert.deepEqual([go("#my-classes"), go("#add-class"), go("#grade-8", "?student=2"), go(""), go("#other")], [["my-classes.html#my-classes"], ["my-classes.html#add-class"], ["my-classes.html?student=2#grade-8"], [], []]);
  assert.doesNotMatch(read("classes.html"), /id="(mine|add-class|open)"/);
  assert.match(read("my-classes.html"), /id="mine"[\s\S]*id="add-class"/);
});
test("profile: the progress is counted from real records, and only the family sees it", async () => {
  const s = await clockSite("progress", "2027-04-20T10:00:00+05:30"), kid = await s.join("Busy Kid", "0771234567", [8]), other = await s.join("Other Kid", "0771234568", [8]), sir = await s.sir();
  const see = async (c = kid, id = 1) => s.send(`/api/progress?student=${id}`, null, c);
  const empty = (await see()).value;
  assert.deepEqual([empty.month, empty.classes, empty.came, empty.average, empty.homework, empty.sent], ["2027-04", 0, 0, null, 0, 0]);
  assert.deepEqual([(await see("")).status, (await see(other)).status, (await see(kid, 99)).status], [401, 403, 403]);
  await s.send("/api/admin/class", { grade: 8, day: "Friday", start: "16:00", end: "18:00", hallDay: "", hallTime: "", hall: "", price: "2000" }, sir);
  assert.deepEqual((await see()).value.fees, [{ grade: 8, status: "none" }]);
  assert.equal((await s.send("/api/admin/cash", { grade: 8, student: 1, month: "2027-04", amount: "2000", date: "2027-04-20" }, sir)).status, 200);
  await s.send("/api/admin/presence", { student: 1, grade: 8, date: "2027-04-20", present: true }, sir);
  for (const [name, mark, total] of [["One", 40, 50], ["Two", 60, 100]]) assert.equal((await s.send("/api/admin/paper", { grade: 8, name, date: "2027-04-20", total, marks: [{ student: 1, mark }] }, sir)).status, 200);
  s.now = Date.parse("2027-04-22T10:00:00+05:30");
  await s.send("/api/admin/presence", { student: 2, grade: 8, date: "2027-04-21", present: true }, await s.sir());
  const { value } = await see();
  assert.deepEqual([value.classes, value.came, value.average, value.fees], [2, 1, 70, [{ grade: 8, status: "paid" }]]);
  assert.ok(!("comment" in value), "sir's comment waits for the report");
  assert.deepEqual(s.errors, []);
});
test("names: shown with capital first letters everywhere, and saved as typed", async () => {
  for (const [typed, shown] of [["pawan perera", "Pawan Perera"], ["k.a.nimal de silva", "K.A.Nimal De Silva"], ["anne-marie d'silva", "Anne-Marie D'Silva"], ["McDonald PERERA", "McDonald PERERA"], ["නිමල් perera", "නිමල් Perera"], ["", ""]]) assert.equal(shownName(typed), shown);
  const s = await clockSite("names", "2027-04-20T10:00:00+05:30"), sir = await s.sir(), kid = await s.join("pawan perera", "0771234567", [8]), value = async (p, c = sir) => (await s.send(p, null, c)).value;
  await s.send("/api/admin/sibling", { id: 1, name: "amaya perera", town: "Galle", age: 11 }, sir);
  await s.send("/api/admin/class", { grade: 8, day: "Friday", start: "16:00", end: "18:00", hallDay: "", hallTime: "", hall: "", price: "2000" }, sir);
  assert.equal((await s.send("/api/question", { grade: 8, text: "What is a prime number?" }, kid)).status, 200);
  assert.equal((await s.send("/api/admin/cash", { grade: 8, student: 1, month: "2027-04", amount: "2000", date: "2027-04-20" }, sir)).status, 200);
  await s.send("/api/admin/presence", { student: 1, grade: 8, date: "2027-04-20", present: true }, sir);
  const me = await value("/api/me", kid);
  assert.deepEqual([me.student.name, me.student.saved, me.students.map((x) => x.name)], ["Pawan Perera", "pawan perera", ["Pawan Perera", "Amaya Perera"]]);
  const list = (await value("/api/admin/students")).students.find((x) => x.id === 1);
  assert.deepEqual([list.name, list.saved, list.shares], ["Pawan Perera", "pawan perera", ["Amaya Perera"]]);
  // Joins the Friday class, so the attendance list has a name too
  await s.send("/api/admin/link", { grade: 8, url: "https://zoom.us/j/8" }, sir);
  s.now = Date.parse("2027-04-23T16:05:00+05:30");
  assert.equal((await s.send("/api/join?grade=8", null, kid)).status, 302);
  const later = await s.sir();
  const pages = [["/api/card", kid], ["/api/marks", kid], ["/api/questions", kid], ...["orders", "cash?grade=8", "unpaid", "presence?grade=8", "attendance?grade=8", "cards?grade=8", "questions", "records", "report?student=1", "mark-sheet?grade=8", "students.csv", "payments.csv"].map((p) => [`/api/admin/${p}`, later])];
  for (const [p, c] of pages) { const { status, text } = await s.send(p, null, c); assert.equal(status, 200, p); assert.doesNotMatch(text, /pawan perera|amaya perera/, p); if (!/unpaid/.test(p)) assert.match(text, /Pawan Perera/, p); }
  const db = new DatabaseSync(path.join(dir, "names", "site.db"));
  assert.deepEqual([db.prepare("SELECT name FROM students ORDER BY id").all().map((x) => x.name), db.prepare("SELECT name FROM orders").get().name], [["pawan perera", "amaya perera"], "pawan perera"]);
  db.close();
  assert.deepEqual(s.errors, []);
});
test("places: shown with capital letters and spaces to visitors and on Today, and saved as typed", async () => {
  const { s, sir, web, shown, admin } = await webSite("web-places");
  assert.equal((await web("place", { place: "gampaha,ganemulla", placeMap: "" })).status, 200);
  const hall = (grade, more) => s.send("/api/admin/class", { grade, day: "", start: "", end: "", price: "", hallDay: "Tuesday", hallTime: "8.00 AM to 10.00 AM", hall: "galle,main street", ...more }, sir);
  assert.equal((await hall(8)).status, 200);
  assert.equal((await hall(7, { hallDay: "", hallTime: "", hall: "none" })).status, 200);
  const d = await shown();
  assert.deepEqual([d.place, d.classes[8].hall, d.classes[7].hall], ["Gampaha, Ganemulla", "Galle, Main Street", "none"]);
  assert.deepEqual((await s.send("/api/admin/hall-today", null, sir)).value.classes.map((c) => c.hall), ["Galle, Main Street"]);
  const saved = (await s.send("/api/admin/details", null, sir)).value.classes.find((c) => c.grade === 8);
  assert.deepEqual([(await admin()).place, saved.hall], ["gampaha,ganemulla", "galle,main street"]);
});
