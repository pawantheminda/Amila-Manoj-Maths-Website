// Serves the website: student accounts, enrolling, class fees by card (payments.lk) or bank slip, and sir's page.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { randomBytes, randomInt, createHash, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { PaymentsLk } from "@payments-lk/node";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const SLIP_LIMIT = 5 * 1024 * 1024;

const stretch = promisify(scrypt);
const SESSION_DAYS = 30;
const TEACHER_HOURS = 12;

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp(env, { apiBase, log = console, clock = Date.now } = {}) {
  const site = (env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const key = env.PAYMENTS_LK_SECRET_KEY || "";
  const mode = key.startsWith("sk_live_") ? "live" : "test";
  const lk = key ? new PaymentsLk(key, apiBase ? { apiBase, maxRetries: 0 } : {}) : null;
  const dataDir = env.DATA_DIR || path.join(HERE, "data");
  const slipDir = path.join(dataDir, "slips");
  fs.mkdirSync(slipDir, { recursive: true, mode: 0o700 });

  const db = new DatabaseSync(path.join(dataDir, "site.db"));
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, name TEXT NOT NULL, town TEXT NOT NULL, age INTEGER NOT NULL,
      phone TEXT NOT NULL UNIQUE, password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, until INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS enrolments (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, created TEXT NOT NULL,
      PRIMARY KEY (student, grade)
    );
    CREATE TABLE IF NOT EXISTS links (grade INTEGER PRIMARY KEY, url TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, token TEXT NOT NULL, created TEXT NOT NULL,
      student INTEGER REFERENCES students (id) ON DELETE SET NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      kind TEXT NOT NULL, grade INTEGER NOT NULL, month TEXT NOT NULL,
      cents INTEGER NOT NULL, method TEXT NOT NULL, mode TEXT NOT NULL,
      status TEXT NOT NULL, checkout TEXT, slip TEXT, note TEXT, updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_month ON orders (month, grade);
    CREATE INDEX IF NOT EXISTS by_student ON orders (student);`);
  const find = db.prepare("SELECT * FROM orders WHERE id = ?");
  const insert = db.prepare(`INSERT INTO orders (id, token, created, student, name, phone, kind, grade, month, cents, method, mode, status, slip, updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  // A paid order is never changed by a later or repeated message.
  const setStatus = db.prepare("UPDATE orders SET status = ?, note = ?, updated = ? WHERE id = ? AND status <> 'paid'");
  const setCheckout = db.prepare("UPDATE orders SET checkout = ? WHERE id = ?");
  // A student's payments that count: real ones, and test ones only while the site is in test mode.
  const counted = db.prepare("SELECT kind, grade, month, status FROM orders WHERE student = ? AND status IN ('paid', 'review') AND mode IN ('live', ?)");
  const byPhone = db.prepare("SELECT * FROM students WHERE phone = ?");
  const gradesOf = db.prepare("SELECT grade FROM enrolments WHERE student = ? ORDER BY grade");
  const now = () => new Date().toISOString();

  // Prices and bank details come from the same details.js the pages use, read fresh each time.
  const details = () => vm.runInNewContext(`${fs.readFileSync(env.DETAILS_FILE || path.join(PUBLIC, "details.js"), "utf8")};DETAILS`, {}, { timeout: 500 });
  const cents = (price) => {
    const text = String(price || "").replace(/[,\s]/g, "");
    return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) >= 10 ? Math.round(Number(text) * 100) : 0;
  };
  const bankReady = (d) => Boolean(d.bank?.accountNumber && d.bank?.accountName && d.bank?.bankName);
  // Last month, this month and next month, by the date in Sri Lanka.
  const months = () => {
    const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit" }).format(new Date(clock())).split("-").map(Number);
    return [0, 1, -1].map((add) => new Date(Date.UTC(y, m - 1 + add, 1)).toISOString().slice(0, 7));
  };

  // Simple limits per visitor, kept in memory
  const hits = new Map();
  const limit = (name, max, minutes) => {
    const t = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    let h = hits.get(name);
    if (!h || h.until < t) hits.set(name, (h = { n: 0, until: t + minutes * 60_000 }));
    if (++h.n > max) throw new Refuse(429, "Too many tries. Please wait a few minutes and try again.");
  };
  const ip = (req) => (env.TRUST_PROXY === "1" && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress || "";

  const body = (req, max) => new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (part) => {
      size += part.length;
      if (size <= max) parts.push(part);
      else if (parts.length) parts.length = 0;
    });
    req.on("end", () => (size > max ? reject(new Refuse(413, "That file is too big. Use one under 5 MB.")) : resolve(Buffer.concat(parts))));
    req.on("error", reject);
  });
  const json = async (req, max = 20_000) => {
    if (!/^application\/json/.test(req.headers["content-type"] || "")) throw new Refuse(415, "Send JSON.");
    try {
      const value = JSON.parse((await body(req, max)).toString("utf8"));
      if (value && typeof value === "object") return value;
    } catch (e) {
      if (e instanceof Refuse) throw e;
    }
    throw new Refuse(400, "That did not arrive properly. Please try again.");
  };
  const send = (res, status, value, headers = {}) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
    res.end(JSON.stringify(value));
  };

  const text = (value, min, max, message) => {
    const clean = String(value ?? "").replace(/\s+/g, " ").trim();
    if (clean.length < min || clean.length > max) throw new Refuse(400, message);
    return clean;
  };
  const phoneOf = (value) => {
    const phone = String(value ?? "").replace(/\D/g, "").replace(/^0(?=\d{9}$)/, "94");
    if (!/^94\d{9}$/.test(phone)) throw new Refuse(400, "Write a Sri Lankan phone number, for example 077 123 4567.");
    return phone;
  };

  // Passwords are stored stretched and salted, never as typed.
  const hash = async (password, salt = randomBytes(16).toString("hex")) => `${salt}:${(await stretch(password, salt, 32)).toString("hex")}`;
  const matches = async (password, stored) => same(await hash(password, stored.split(":")[0]), stored);
  const passwordOf = (value) => {
    if (typeof value !== "string" || value.length < 8 || value.length > 100) throw new Refuse(400, "Use a password with 8 letters or numbers, or more.");
    return value;
  };
  const nobody = `${"0".repeat(32)}:${"0".repeat(64)}`;

  // Logging in gives the browser a random code. Only its fingerprint is kept here.
  const print = (token) => createHash("sha256").update(token).digest("hex");
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${site.startsWith("https:") ? "; Secure" : ""}`;
  const codeIn = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([0-9a-f]{64})`).exec(req.headers.cookie || "")?.[1] || "";
  // The teacher's logins are kept apart from the students', and only in memory: a restart, and so a new ADMIN_PASSWORD, ends them.
  const teachers = new Map();
  const isTeacher = (req) => (teachers.get(print(codeIn(req, "teacher"))) || 0) > clock();
  // One browser is either a student or the teacher, never both. So a shared computer does not stay logged in as sir.
  const endLogins = (req) => {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(print(codeIn(req, "session")));
    teachers.delete(print(codeIn(req, "teacher")));
  };
  const startTeacher = (req) => {
    endLogins(req);
    for (const [k, until] of teachers) if (until <= clock()) teachers.delete(k);
    const token = randomBytes(32).toString("hex");
    teachers.set(print(token), clock() + TEACHER_HOURS * 3_600_000);
    return { "Set-Cookie": [cookie("teacher", token, TEACHER_HOURS * 3600), cookie("session", "", 0)] };
  };
  const startSession = (req, id) => {
    endLogins(req);
    const token = randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE until < ?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(print(token), id, Date.now() + SESSION_DAYS * 86_400_000);
    return { "Set-Cookie": [cookie("session", token, SESSION_DAYS * 86_400), cookie("teacher", "", 0)] };
  };
  const visitor = (req) => db.prepare("SELECT students.* FROM sessions JOIN students ON students.id = sessions.student WHERE sessions.token = ? AND sessions.until > ?").get(print(codeIn(req, "session")), Date.now());
  const student = (req) => {
    const s = visitor(req);
    if (!s) throw new Refuse(401, "Please log in first.");
    return s;
  };
  // Another website cannot make someone's browser do things here.
  const sameSite = (req) => {
    const origin = req.headers.origin;
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) throw new Refuse(403, "Not allowed.");
  };

  const enrolCents = (d) => cents(d.enrolFee);
  const feePaid = (s) => counted.all(s.id, mode).some((o) => o.kind === "enrol" && o.status === "paid");

  // The class that is on now, or the next one. Sri Lanka is always 5 hours 30 minutes ahead of UTC.
  const linkOf = db.prepare("SELECT url FROM links WHERE grade = ?");
  const lesson = (d, s, grade) => {
    const c = d.classes[grade] || {};
    const day = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(String(c.day).trim().toLowerCase());
    const minutes = (v) => { const m = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(String(v).trim()); return m ? m[1] * 60 + Number(m[2]) : -1; };
    const start = minutes(c.start);
    if (day < 0 || start < 0) return null;
    const length = minutes(c.end) > start ? minutes(c.end) - start : 120;
    const MIN = 60_000, DAY = 1440 * MIN, LOCAL = 330 * MIN;
    const t = clock(), midnight = Math.floor((t + LOCAL) / DAY) * DAY - LOCAL;
    let startsAt = midnight + ((day - new Date(t + LOCAL).getUTCDay() + 7) % 7) * DAY + start * MIN;
    if (startsAt + length * MIN <= t) startsAt += 7 * DAY;
    const opensAt = startsAt - (Number(d.openMinutesBefore) || 15) * MIN;
    const unpaid = d.feeBeforeZoom === true && !counted.all(s.id, mode).some((o) => o.kind === "fee" && o.grade === grade && o.month === months()[0]);
    return { startsAt, opensAt, endsAt: startsAt + length * MIN, unpaid, open: t >= opensAt && !unpaid, link: Boolean(linkOf.get(grade)) };
  };

  // The price is always ours, never the browser's.
  const newOrder = (s, input, method, status, slip) => {
    const d = details();
    const kind = input.kind === "enrol" ? "enrol" : "fee";
    const grade = kind === "enrol" ? 0 : Number(input.grade);
    const month = kind === "enrol" ? months()[0] : input.month;
    const price = kind === "enrol" ? enrolCents(d) : cents(d.classes[grade]?.price);
    if (!price) throw new Refuse(400, "That is not open for payment yet.");
    if (kind === "fee" && !gradesOf.all(s.id).some((g) => g.grade === grade)) throw new Refuse(400, "Enrol in that class first.");
    if (!months().includes(month)) throw new Refuse(400, "Pick a month.");
    if (counted.all(s.id, mode).some((o) => o.kind === kind && (kind === "enrol" || (o.grade === grade && o.month === month)))) throw new Refuse(409, "That fee is already paid or being checked.");
    const letters = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    const id = "AM-" + Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join("");
    // Test card payments are kept apart from real money. A bank slip is always real.
    insert.run(id, randomBytes(24).toString("hex"), now(), s.id, s.name, s.phone, kind, grade, month, price, method, method === "bank" ? "live" : mode, status, slip, now());
    return find.get(id);
  };

  // Marks an order paid only if the payment is really for it: same order, same amount, same mode.
  const settle = (order, payment) => {
    if (!order || order.method !== "card" || payment.reference !== order.id || payment.mode !== order.mode) return;
    if (payment.status === "succeeded") {
      if (payment.amountCents !== order.cents || payment.currency !== "LKR") return log.error(`Amount does not match for ${order.id}`);
      setStatus.run("paid", payment.id, now(), order.id);
    } else if (payment.status === "failed") {
      setStatus.run("failed", payment.failureMessage || null, now(), order.id);
    }
  };

  const slipType = (b) => {
    if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
    if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
    throw new Refuse(400, "Add the slip as a JPG or PNG photo, or a PDF.");
  };

  const same = (a, b) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
  const teacherLogin = (req, password) => {
    if ((env.ADMIN_PASSWORD || "").length < 12) throw new Refuse(503, "Set ADMIN_PASSWORD (12 letters or more) in .env first.");
    limit(`admin ${ip(req)}`, 10, 15);
    if (!same(password, env.ADMIN_PASSWORD)) throw new Refuse(401, "The number, user name or password is wrong.");
    hits.delete(`admin ${ip(req)}`);
    return startTeacher(req);
  };

  const routes = {
    "GET /api/options": (req, res) => {
      const d = details();
      const open = Object.keys(d.classes).map(Number).filter((g) => cents(d.classes[g].price));
      send(res, 200, { card: Boolean(lk), bank: bankReady(d), test: mode === "test", months: months(), enrolCents: enrolCents(d), grades: open.map((g) => ({ grade: g, cents: cents(d.classes[g].price) })) });
    },

    // Who is logged in, their classes and what they have paid
    "GET /api/me": (req, res) => {
      const s = visitor(req);
      if (!s) return send(res, 200, { student: null, teacher: isTeacher(req) });
      const d = details();
      send(res, 200, {
        now: clock(),
        lessons: Object.fromEntries(gradesOf.all(s.id).map((g) => [g.grade, lesson(d, s, g.grade)])),
        student: { name: s.name, town: s.town, age: s.age, phone: s.phone },
        grades: gradesOf.all(s.id).map((g) => g.grade),
        payments: counted.all(s.id, mode),
        feeDue: enrolCents(d) && !feePaid(s) ? enrolCents(d) : 0
      });
    },
    "POST /api/signup": async (req, res) => {
      sameSite(req);
      limit(`signup ${ip(req)}`, 60, 60);
      const input = await json(req);
      const name = text(input.name, 2, 80, "Write the student's name.");
      const town = text(input.town, 2, 60, "Write your town.");
      const age = Number(input.age);
      if (!Number.isInteger(age) || age < 8 || age > 25) throw new Refuse(400, "Write the student's age as a number.");
      const phone = phoneOf(input.phone);
      const password = await hash(passwordOf(input.password));
      if (byPhone.get(phone)) throw new Refuse(409, "This number already has an account. Log in instead.");
      const { lastInsertRowid } = db.prepare("INSERT INTO students (created, name, town, age, phone, password) VALUES (?, ?, ?, ?, ?, ?)").run(now(), name, town, age, phone, password);
      send(res, 200, { ok: true }, startSession(req, lastInsertRowid));
    },
    "POST /api/login": async (req, res) => {
      sameSite(req);
      const input = await json(req);
      const user = String(input.user ?? "").trim();
      limit(`login ${ip(req)}`, 100, 15);
      if (user.toLowerCase() === "sir") return send(res, 200, { ok: true, teacher: true }, teacherLogin(req, String(input.password ?? "")));
      const phone = phoneOf(user);
      limit(`login ${phone}`, 10, 15);
      const s = byPhone.get(phone);
      const right = await matches(String(input.password ?? "").slice(0, 100), s?.password || nobody);
      if (!s || !right) throw new Refuse(401, "The number, user name or password is wrong.");
      hits.delete(`login ${phone}`);
      send(res, 200, { ok: true }, startSession(req, s.id));
    },
    "POST /api/logout": (req, res) => {
      sameSite(req);
      endLogins(req);
      send(res, 200, { ok: true }, { "Set-Cookie": [cookie("session", "", 0), cookie("teacher", "", 0)] });
    },
    "POST /api/enrol": async (req, res) => {
      sameSite(req);
      const s = student(req);
      const input = await json(req);
      const d = details();
      if (typeof input.grade !== "number" || !Object.hasOwn(d.classes, input.grade)) throw new Refuse(400, "Pick a grade.");
      if (enrolCents(d) && !feePaid(s)) throw new Refuse(402, "Pay the enrolment fee first.");
      db.prepare("INSERT OR IGNORE INTO enrolments VALUES (?, ?, ?)").run(s.id, input.grade, now());
      send(res, 200, { ok: true });
    },
    // The Zoom link is given only here, only to enrolled students, and only once the class is open.
    "GET /api/join": (req, res, url) => {
      const s = student(req);
      const grade = Number(url.searchParams.get("grade"));
      if (!gradesOf.all(s.id).some((g) => g.grade === grade)) throw new Refuse(403, "Enrol in that class first.");
      const now = lesson(details(), s, grade), link = linkOf.get(grade);
      if (now?.unpaid) throw new Refuse(403, "Pay this month's fee first.");
      if (!now?.open) throw new Refuse(403, "This class is not open yet.");
      if (!link) throw new Refuse(404, "Sir has not added the Zoom link yet. Ask on WhatsApp.");
      res.writeHead(302, { Location: link.url, "Cache-Control": "no-store" });
      res.end();
    },
    "POST /api/leave": async (req, res) => {
      sameSite(req);
      const s = student(req);
      db.prepare("DELETE FROM enrolments WHERE student = ? AND grade = ?").run(s.id, Number((await json(req)).grade) || 0);
      send(res, 200, { ok: true });
    },

    "POST /api/pay/card": async (req, res) => {
      if (!lk) throw new Refuse(503, "Card payment is not switched on yet.");
      sameSite(req);
      const s = student(req);
      limit(`pay ${s.id}`, 20, 10);
      const order = newOrder(s, await json(req), "card", "started", null);
      const back = `order=${order.id}&key=${order.token}`;
      let checkout;
      try {
        checkout = await lk.checkouts.create({
          amountCents: order.cents,
          description: order.kind === "enrol" ? "Maths class enrolment fee" : `Grade ${order.grade} maths, ${order.month}`,
          reference: order.id,
          customer: { name: order.name, phone: `+${order.phone}` },
          successUrl: `${site}/thanks.html?${back}`,
          cancelUrl: `${site}/thanks.html?${back}`
        }, { idempotencyKey: order.id });
      } catch (e) {
        log.error(`payments.lk refused ${order.id}: ${e.code || e.name} ${e.traceId || ""}`);
        setStatus.run("failed", "Checkout did not open", now(), order.id);
        throw new Refuse(502, "The card page did not open. Please try again, or pay by bank transfer.");
      }
      setCheckout.run(checkout.id, order.id);
      send(res, 200, { url: checkout.url });
    },

    "POST /api/pay/bank": async (req, res) => {
      if (!bankReady(details())) throw new Refuse(503, "Bank transfer is not switched on yet.");
      sameSite(req);
      const s = student(req);
      limit(`pay ${s.id}`, 20, 10);
      const input = await json(req, SLIP_LIMIT * 1.4 + 5000);
      const file = Buffer.from(String(input.slip || ""), "base64");
      if (!file.length) throw new Refuse(400, "Add a photo of the bank slip.");
      if (file.length > SLIP_LIMIT) throw new Refuse(413, "That file is too big. Use one under 5 MB.");
      const slip = `${randomBytes(16).toString("hex")}.${slipType(file)}`;
      const order = newOrder(s, input, "bank", "review", slip);
      fs.writeFileSync(path.join(slipDir, slip), file, { mode: 0o600 });
      send(res, 200, { url: `thanks.html?order=${order.id}&key=${order.token}` });
    },

    "GET /api/order": async (req, res, url) => {
      limit(`order ${ip(req)}`, 120, 10);
      let order = find.get(url.searchParams.get("order") || "");
      if (!order || !same(order.token, url.searchParams.get("key") || "")) throw new Refuse(404, "We could not find that payment.");
      // Coming back from the card page proves nothing, so ask payments.lk.
      if (lk && order.checkout && order.mode === mode && order.status !== "paid") {
        try {
          settle(order, (await lk.checkouts.retrieve(order.checkout)).payment);
          order = find.get(order.id);
        } catch (e) {
          log.error(`Could not check ${order.id}: ${e.code || e.name}`);
        }
      }
      send(res, 200, { id: order.id, name: order.name, kind: order.kind, grade: order.grade, month: order.month, cents: order.cents, method: order.method, status: order.status, test: order.mode === "test" });
    },

    "POST /api/webhook": async (req, res) => {
      const raw = await body(req, 200_000);
      if (!lk || !env.PAYMENTS_LK_WEBHOOK_SECRET) throw new Refuse(503, "Webhook is not set up.");
      let event;
      try {
        event = lk.webhooks.constructEvent(raw, req.headers["payments-signature"], env.PAYMENTS_LK_WEBHOOK_SECRET);
      } catch {
        throw new Refuse(400, "Bad signature.");
      }
      if (event.type === "payment.succeeded" || event.type === "payment.failed") settle(find.get(event.data.reference || ""), event.data);
      send(res, 200, { ok: true });
    },

    // Everything from here on is for the teacher only. The check is in one place, just before a route runs.
    "GET /admin": (req, res) => file(res, path.join(HERE, "admin.html"), "no-store"),
    "GET /api/admin/orders": (req, res, url) => {
      const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month")) ? url.searchParams.get("month") : months()[0];
      const orders = db.prepare("SELECT id, created, name, phone, kind, grade, month, cents, method, mode, status, slip IS NOT NULL AS slip FROM orders WHERE month = ? ORDER BY created DESC").all(month);
      const all = db.prepare("SELECT DISTINCT month FROM orders").all().map((r) => r.month);
      send(res, 200, { month, months: [...new Set([...months(), ...all])].sort().reverse(), orders });
    },
    "POST /api/admin/decide": async (req, res) => {
      sameSite(req);
      const { id, paid } = await json(req);
      const order = find.get(String(id));
      if (!order || order.method !== "bank" || typeof paid !== "boolean") throw new Refuse(404, "We could not find that slip.");
      db.prepare("UPDATE orders SET status = ?, updated = ? WHERE id = ?").run(paid ? "paid" : "rejected", now(), order.id);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/links": (req, res) => {
      send(res, 200, { links: Object.keys(details().classes).map((g) => ({ grade: Number(g), url: linkOf.get(Number(g))?.url || "" })) });
    },
    "POST /api/admin/link": async (req, res) => {
      sameSite(req);
      const { grade, url } = await json(req);
      if (typeof grade !== "number" || !Object.hasOwn(details().classes, grade)) throw new Refuse(400, "Pick a grade.");
      const link = String(url ?? "").trim();
      if (!link) db.prepare("DELETE FROM links WHERE grade = ?").run(grade);
      else if (link.length > 1000 || !URL.canParse(link) || new URL(link).protocol !== "https:") throw new Refuse(400, "Paste the whole link, starting with https://");
      else db.prepare("INSERT INTO links VALUES (?, ?) ON CONFLICT (grade) DO UPDATE SET url = excluded.url").run(grade, new URL(link).href);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/students": (req, res) => {
      const students = db.prepare("SELECT id, created, name, town, age, phone FROM students ORDER BY name COLLATE NOCASE").all();
      send(res, 200, { students: students.map((s) => ({ ...s, grades: gradesOf.all(s.id).map((g) => g.grade) })) });
    },
    // For a forgotten password: sir gets a new one to send, and old logins stop working.
    "POST /api/admin/password": async (req, res) => {
      sameSite(req);
      const id = Number((await json(req)).id);
      const password = Array.from({ length: 10 }, () => "23456789abcdefghjkmnpqrstuvwxyz"[randomInt(31)]).join("");
      const { changes } = db.prepare("UPDATE students SET password = ? WHERE id = ?").run(await hash(password), id);
      if (!changes) throw new Refuse(404, "We could not find that student.");
      db.prepare("DELETE FROM sessions WHERE student = ?").run(id);
      send(res, 200, { password });
    },
    // Removes the account and its details. Payment records stay, for sir's accounts.
    "POST /api/admin/remove": async (req, res) => {
      sameSite(req);
      const { changes } = db.prepare("DELETE FROM students WHERE id = ?").run(Number((await json(req)).id));
      if (!changes) throw new Refuse(404, "We could not find that student.");
      send(res, 200, { ok: true });
    },
    "GET /api/admin/slip": (req, res, url) => {
      const order = find.get(url.searchParams.get("order") || "");
      if (!order?.slip) throw new Refuse(404, "There is no slip.");
      const type = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" }[order.slip.split(".")[1]];
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "Content-Disposition": `${type === "application/pdf" ? "attachment" : "inline"}; filename="${order.id}.${order.slip.split(".")[1]}"` });
      fs.createReadStream(path.join(slipDir, order.slip)).pipe(res);
    }
  };

  const file = (res, full, cache = full.endsWith(".woff2") ? "public, max-age=2592000" : "no-cache") => {
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) throw new Refuse(404, "Page not found.");
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full).toLowerCase()] || "application/octet-stream", "Cache-Control": cache });
    fs.createReadStream(full).pipe(res);
  };

  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (site.startsWith("https:")) res.setHeader("Strict-Transport-Security", "max-age=15552000");
    try {
      const url = new URL(req.url, "http://x");
      const place = url.pathname.replace(/(.)\/$/, "$1");
      if ((place === "/admin" || place.startsWith("/api/admin")) && !isTeacher(req)) {
        if (place !== "/admin") throw new Refuse(401, "Log in as the teacher first.");
        res.writeHead(302, { Location: "/account.html", "Cache-Control": "no-store" });
        return res.end();
      }
      const route = routes[`${req.method} ${place}`];
      if (route) return await route(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") throw new Refuse(405, "Not allowed.");
      const full = path.join(PUBLIC, path.normalize(decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
      if (!full.startsWith(PUBLIC + path.sep)) throw new Refuse(404, "Page not found.");
      file(res, full);
    } catch (e) {
      const known = e instanceof Refuse;
      if (!known && !(e instanceof URIError)) log.error(e);
      if (res.headersSent) return res.destroy();
      send(res, known ? e.status : e instanceof URIError ? 400 : 500, { error: known ? e.message : "Something went wrong. Please try again." });
    }
  }).on("close", () => db.close());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createApp(process.env, { apiBase: process.env.PAYMENTS_LK_API_BASE }).listen(port, () => console.log(`Website running at http://localhost:${port}`));
}
