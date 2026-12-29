// Runs the real server against a stand-in for payments.lk. No real money or keys.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, createHmac, scryptSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server.js";

const SECRET = "whsec_test", PASS = "a-long-password";
const quiet = { error() {}, log() {} };
const checkouts = new Map();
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
after(async () => { const closed = new Promise((r) => app.close(r)); app.closeAllConnections(); await closed; gateway.close(); gateway.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (p, v, headers = {}) => fetch(base + p, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...headers }, body: typeof v === "string" ? v : JSON.stringify(v) });
const get = (p, headers = {}) => fetch(base + p, { redirect: "manual", headers });
const month = async () => (await (await get("/api/options")).json()).months[0];
let phones = 770000000;
// Makes an account and gives back what the browser would send with each request.
const join = async (name, grades = [8], more = {}) => {
  const phone = `0${++phones}`;
  const res = await post("/api/signup", { name, town: "Galle", age: 13, phone, password: "secret-123", ...more });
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
  for (const p of ["/", "/courses.html", "/account.html", "/classes.html", "/pay.html", "/thanks.html", "/privacy.html"]) assert.match((await page(p)).match(/<nav[\s\S]*?<\/nav>/)[0], /<a href="courses\.html"[^>]*>Classes<\/a>/, p);
  for (const p of ["/", "/courses.html", "/classes.html"]) assert.match(await page(p), /English medium/, p);
  const html = await page("/courses.html");
  for (const g of [6, 7, 8, 9, 10, 11]) for (const part of [`data-when="${g}"`, `data-hall="${g}"`, `data-price="${g}"`, `href="classes.html#grade-${g}"`]) assert.ok(html.includes(part), part);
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
test("notices: for one grade or all, until the end of the last day", async () => {
  on("2028-01-05T04:00:00Z");
  const sir = await sirNow(), eight = await join("Notice Eight"), six = await join("Notice Six", [6]), seen = async (s) => (await s.me()).notices.map((n) => n.text);
  const add = (v) => post("/api/admin/notice", { grade: 8, text: "Bring a ruler", until: "2028-01-06", ...v }, sir);
  for (const bad of [{ grade: 5 }, { grade: "0" }, { text: " " }, { text: 5 }, { text: "x".repeat(501) }, { until: "2028-01-04" }, { until: "soon" }, { until: "" }]) assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await add()).status, 200);
  assert.equal((await add({ grade: 0, text: "Holiday <b>week</b>\nSee you soon" })).status, 200);
  assert.deepEqual(await seen(eight), ["Holiday <b>week</b>\nSee you soon", "Bring a ruler"]);
  assert.deepEqual(await seen(six), ["Holiday <b>week</b>\nSee you soon"]);
  on("2028-01-06T18:29:00Z"); assert.equal((await seen(eight)).length, 2, "23:59 in Sri Lanka");
  on("2028-01-06T18:30:00Z"); assert.equal((await seen(eight)).length, 0);
  on("2028-01-05T05:00:00Z");
  const { notices } = await (await get("/api/admin/notices", sir)).json();
  for (const { id } of notices) assert.equal((await post("/api/admin/notice-remove", { id }, sir)).status, 200);
  assert.deepEqual(await seen(eight), []);
  await realTime();
});
const PDF = Buffer.from("%PDF-1.4\nsecret tute\n%%EOF");
test("recordings and tutes: only students enrolled in that grade can open them", async () => {
  const s = await join("Tute Reader"), other = await join("Tute Outsider", [6]), files = path.join(dir, "data", "files");
  const add = (v, as = auth) => post("/api/admin/material", { grade: 8, kind: "tute", title: "Algebra (1) අ", ...v }, as);
  const pdf = PDF.toString("base64"), url = "https://youtu.be/abc?t=1";
  for (const bad of [{}, { pdf, url }, { pdf, title: "" }, { pdf, title: "x".repeat(101) }, { pdf, kind: "game" }, { pdf, grade: 12 }, { url: "http://youtu.be/abc" }, { url: "javascript:alert(1)" }, { pdf: Buffer.from("<script>alert(1)</script>").toString("base64") }, { pdf: PNG }, { pdf: ["JVBERi0="] }]) assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await add({ pdf }, s.as)).status, 401);
  assert.equal((await add({ pdf }, { ...auth, Origin: "https://evil.example" })).status, 403);
  assert.deepEqual(fs.readdirSync(files), [], "nothing is kept from refused files");
  assert.equal((await add({ pdf })).status, 200);
  assert.equal((await add({ url, kind: "recording", title: "Lesson 1" })).status, 200);
  const me = await s.me(), [video, tute] = me.materials[8];
  assert.deepEqual([video.title, video.pdf, tute.title, tute.pdf], ["Lesson 1", 0, "Algebra (1) අ", 1]);
  assert.equal(JSON.stringify(me).includes("youtu.be"), false, "the link is not in the page");
  const open = (m, as) => get(`/api/material?id=${m.id}`, as);
  const got = await open(tute, s.as);
  assert.deepEqual([got.status, got.headers.get("content-type"), got.headers.get("cache-control"), got.headers.get("x-content-type-options")], [200, "application/pdf", "no-store", "nosniff"]);
  assert.match(got.headers.get("content-disposition"), /^attachment; .*filename\*=UTF-8''Algebra%20%281%29%20%E0%B6%85\.pdf$/);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PDF);
  assert.equal((await open(video, s.as)).headers.get("location"), url);
  for (const m of [video, tute]) {
    assert.equal((await open(m, {})).status, 401, "visitor");
    assert.equal((await open(m, other.as)).status, 403, "another grade");
    assert.equal((await get(`/api/admin/material?id=${m.id}`, s.as)).status, 401);
  }
  assert.equal((await get(`/api/admin/material?id=${tute.id}`, auth)).status, 200);
  const [name] = fs.readdirSync(files);
  for (const p of [`/data/files/${name}`, `/files/${name}`, `/..%2fdata/files/${name}`]) assert.equal((await get(p)).status, 404, p);
  await post("/api/leave", { grade: 8 }, s.as);
  assert.equal((await open(tute, s.as)).status, 403, "left the class");
  assert.equal((await post("/api/admin/material-remove", { id: tute.id }, auth)).status, 200);
  assert.deepEqual(fs.readdirSync(files), [], "the file goes too");
  assert.equal((await open(tute, s.as)).status, 404);
  await post("/api/admin/material-remove", { id: video.id }, auth);
});
test("tutes: 10 MB is allowed and more is not", async () => {
  const full = Buffer.alloc(10 * 1024 * 1024, 32), add = (b) => post("/api/admin/material", { grade: 8, kind: "tute", title: "Big", pdf: b.toString("base64") }, auth);
  full.write("%PDF-1.4");
  const over = await add(Buffer.concat([full, Buffer.from(" ")]));
  assert.equal(over.status, 413);
  assert.match((await over.json()).error, /10 MB/);
  assert.equal((await add(full)).status, 200);
  const { materials: [m] } = await (await get("/api/admin/materials", auth)).json();
  // A file missing on the server gives an answer and does not stop the site
  for (const f of fs.readdirSync(path.join(dir, "data", "files"))) fs.rmSync(path.join(dir, "data", "files", f));
  assert.equal((await get(`/api/admin/material?id=${m.id}`, auth)).status, 404);
  assert.equal((await post("/api/admin/material-remove", { id: m.id }, auth)).status, 200);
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
  assert.match(money, /"'=HYPERLINK[^\r]*"Grade 8","\d{4}-\d\d","2000\.00","Bank transfer","Slip to check","Real"\r\n/);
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
test("admin page: the menu has five parts, and each part is there", async () => {
  const html = await (await get("/admin", auth)).text(), menu = html.match(/<nav[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...menu.matchAll(/href="#\/(\w+)"/g)].map((m) => m[1]), ["home", "payments", "classes", "students", "settings"]);
  for (const [, name] of menu.matchAll(/href="#\/(\w+)"/g)) assert.ok(html.includes(`data-page="${name}"`), name);
});
// Adds a brother or sister and gives back their id
const sibling = async (s, name, more = {}) => {
  const res = await post("/api/student/add", { name, town: "Matara", age: 11, ...more }, s.as);
  assert.equal(res.status, 200);
  return (await res.json()).id;
};
const meAs = async (s, id) => (await get(`/api/me?student=${id}`, s.as)).json();
test("family: up to 5 students on one number, and switching between them", async () => {
  const s = await join("Family First"), first = (await s.me()).student.id;
  assert.equal((await post("/api/student/add", { name: "No Login", town: "Galle", age: 12 })).status, 401);
  for (const bad of [{ name: "" }, { town: "" }, { age: 3 }]) assert.equal((await post("/api/student/add", { name: "Bad", town: "Galle", age: 12, ...bad }, s.as)).status, 400);
  assert.equal((await post("/api/student/add", { name: "Evil", town: "Galle", age: 12 }, { ...s.as, Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/student/add", { name: "family FIRST", town: "Galle", age: 12 }, s.as)).status, 409, "same name twice");
  const second = await sibling(s, "Family Second");
  let me = await s.me();
  assert.deepEqual([me.student.id, me.student.town, me.grades, me.students.map((x) => x.name)], [second, "Matara", [], ["Family First", "Family Second"]]);
  assert.equal((await post("/api/student/switch", { id: first }, s.as)).status, 200);
  assert.deepEqual([(await s.me()).student.name, (await s.me()).grades], ["Family First", [8]]);
  for (const n of ["Third", "Fourth", "Fifth"]) await sibling(s, `Family ${n}`);
  assert.equal((await s.me()).canAdd, false);
  assert.equal((await post("/api/student/add", { name: "Family Sixth", town: "Galle", age: 12 }, s.as)).status, 409);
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
  assert.deepEqual(owing, [{ id: two, name: "Sep Two", phone: `94${s.phone.slice(1)}` }]);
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
  for (const p of ["/", "/courses.html", "/account.html", "/classes.html", "/pay.html", "/thanks.html", "/privacy.html", "/admin"]) assert.match(await page(p, auth), /<footer class="foot"><a href="\/?privacy\.html">Privacy<\/a><\/footer>/, p);
  assert.match(await page("/account.html"), />Create account<\/button><a href="privacy\.html"/);
  const text = await page("/privacy.html");
  for (const word of ["Name, town and age", "WhatsApp number", "Classes", "Payments", "Bank slips", "Attendance", "payments.lk", "Correct or delete"]) assert.ok(text.includes(word), word);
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
