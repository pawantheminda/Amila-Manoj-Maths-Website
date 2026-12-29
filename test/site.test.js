// Runs the real server against a stand-in for payments.lk. No real money or keys.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHmac } from "node:crypto";
import { createApp } from "../server.js";

const SECRET = "whsec_test", PASS = "a-long-password";
const quiet = { error() {}, log() {} };
const checkouts = new Map();
let gateway, app, base, dir, lastBody, down = false, time = 0;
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
  app = createApp({ SITE_URL: "https://site.example", PAYMENTS_LK_SECRET_KEY: "sk_test_abc", PAYMENTS_LK_WEBHOOK_SECRET: SECRET, ADMIN_PASSWORD: PASS, DATA_DIR: path.join(dir, "data"), DETAILS_FILE: path.join(dir, "details.js") }, { apiBase: api, log: quiet, clock: () => time || Date.now() });
  base = await listen(app);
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
const auth = { Authorization: "Basic " + Buffer.from(`sir:${PASS}`).toString("base64") };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]).toString("base64");

test("accounts: log in, wrong password, log out", async () => {
  const s = await join("Login Student", []);
  assert.equal((await s.me()).student.town, "Galle");
  assert.equal((await post("/api/signup", { name: "Copy", town: "Galle", age: 13, phone: s.phone, password: "secret-123" })).status, 409);
  assert.equal((await post("/api/login", { phone: s.phone, password: "wrong-pass" })).status, 401);
  assert.equal((await post("/api/login", { phone: "0711111111", password: "secret-123" })).status, 401);
  const res = await post("/api/login", { phone: s.phone, password: "secret-123" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie"), /HttpOnly; SameSite=Lax.*Secure/);
  await post("/api/logout", {}, s.as);
  assert.equal((await s.me()).student, null);
});
test("accounts: bad details and other websites are refused", async () => {
  const good = { name: "A Student", town: "Galle", age: 13, phone: "0722222222", password: "secret-123" };
  for (const bad of [{ name: "" }, { town: "" }, { age: "x" }, { age: 3 }, { phone: "123" }, { password: "short" }, { password: 12345678 }]) assert.equal((await post("/api/signup", { ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await post("/api/signup", good, { Origin: "https://evil.example" })).status, 403);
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
  write({ enrolFee: "500" });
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
  for (const p of ["/admin", "/api/admin/orders", "/api/admin/students", "/api/admin/links", `/api/admin/slip?order=${id}`]) assert.equal((await get(p, s.as)).status, 401, p);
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
  assert.equal((await s.me()).student, null);
  assert.equal((await post("/api/login", { phone: s.phone, password })).status, 200);
  assert.equal((await post("/api/admin/remove", { id }, auth)).status, 200);
  assert.equal((await list()).some((x) => x.id === id), false);
  assert.equal((await post("/api/login", { phone: s.phone, password })).status, 401);
});
test("private files are not served", async () => {
  for (const p of ["/.env", "/server.js", "/data/site.db", "/..%2fserver.js", "/%2e%2e/server.js", "/admin.html"]) assert.equal((await get(p)).status, 404, p);
  for (const p of ["/", "/account.html", "/classes.html", "/pay.html"]) assert.equal((await get(p)).status, 200, p);
});
test("password guessing is slowed down", async () => {
  const s = await join("Guessed At", []);
  let last;
  for (let i = 0; i < 12; i++) last = await post("/api/login", { phone: s.phone, password: `guess-${i}` });
  assert.equal(last.status, 429);
  const wrong = { Authorization: "Basic " + Buffer.from("sir:nope").toString("base64") };
  for (let i = 0; i < 12; i++) last = await get("/admin", wrong);
  assert.equal(last.status, 429);
});
