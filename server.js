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
const PDF_LIMIT = 10 * 1024 * 1024;

const stretch = promisify(scrypt);
const SESSION_DAYS = 30;
const TEACHER_HOURS = 12;
const DEVICE_DAYS = 365;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Sri Lanka is always 5 hours 30 minutes ahead of UTC.
const MIN = 60_000, DAY = 1440 * MIN, LOCAL = 330 * MIN;
const dateOf = (ms) => new Date(ms + LOCAL).toISOString().slice(0, 10);
const WEEKS = 8; // how many coming classes sir can cancel or move

const FAMILY_MAX = 5; // students on one WhatsApp number
const STUDENT_MIN = 6, TEACHER_MIN = 8;
// Passwords people try first: well-known ones, one character again and again, and runs like 123456 or fedcba
const EASY = new Set(["password", "password1", "password12", "password123", "password1234", "passw0rd", "p@ssword", "p@ssw0rd", "qwerty", "qwerty1", "qwerty12", "qwerty123", "qwertyuiop", "asdfgh", "asdfghjkl", "zxcvbn", "zxcvbnm", "1q2w3e", "1q2w3e4r", "1qaz2wsx", "abc123", "abcd1234", "a1b2c3", "123abc", "1234abcd", "iloveyou", "letmein", "welcome", "welcome1", "admin123", "admin1234", "teacher", "teacher1", "teacher123", "student", "student1", "student123", "srilanka", "123123", "123123123", "12341234", "112233", "11223344", "121212", "12121212", "123321", "654321", "696969", "147258", "147258369", "123654", "159753"]);
const RUNS = ["01234567890123456789", "abcdefghijklmnopqrstuvwxyz"].flatMap((r) => [r, [...r].reverse().join("")]);
const isEasy = (password) => {
  const p = password.trim().toLowerCase();
  return EASY.has(p) || /^(.)\1*$/u.test(p) || RUNS.some((r) => r.includes(p));
};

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
  const fileDir = path.join(dataDir, "files"); // sir's PDFs, never inside public
  for (const dir of [slipDir, fileDir]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const db = new DatabaseSync(path.join(dataDir, "site.db"));
  // A family is one WhatsApp number and password. A session is a family's login, and which of its students is chosen.
  const tables = {
    families: "(id INTEGER PRIMARY KEY, created TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, password TEXT NOT NULL)",
    students: "(id INTEGER PRIMARY KEY, family INTEGER NOT NULL REFERENCES families (id) ON DELETE CASCADE, created TEXT NOT NULL, name TEXT NOT NULL, town TEXT NOT NULL, age INTEGER NOT NULL)",
    sessions: "(token TEXT PRIMARY KEY, family INTEGER NOT NULL REFERENCES families (id) ON DELETE CASCADE, student INTEGER REFERENCES students (id) ON DELETE SET NULL, until INTEGER NOT NULL)"
  };
  // Older databases had the number and password on each student. Each of those students becomes a family of one, with the same id.
  if (db.prepare("SELECT 1 FROM pragma_table_info('students') WHERE name = 'phone'").get()) {
    const backups = path.join(dataDir, "backups"), copy = path.join(backups, `before-families-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
    fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
    db.prepare("VACUUM INTO ?").run(copy);
    const check = new DatabaseSync(copy, { readOnly: true });
    const good = check.prepare("PRAGMA integrity_check").get().integrity_check === "ok";
    check.close();
    if (!good) throw new Error("The database backup did not work, so nothing was changed.");
    db.exec("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE");
    try {
      db.exec(`CREATE TABLE families ${tables.families};
        INSERT INTO families SELECT id, created, phone, password FROM students;
        CREATE TABLE new_students ${tables.students};
        INSERT INTO new_students SELECT id, id, created, name, town, age FROM students;
        CREATE TABLE new_sessions ${tables.sessions};
        INSERT INTO new_sessions SELECT token, student, student, until FROM sessions;
        DROP TABLE sessions; DROP TABLE students;
        ALTER TABLE new_students RENAME TO students;
        ALTER TABLE new_sessions RENAME TO sessions;`);
      if (db.prepare("PRAGMA foreign_key_check").all().length) throw new Error("The database could not be changed for families.");
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      db.close();
      throw e;
    }
    log.log(`Database changed for families. The old one is kept in ${copy}`);
  }
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS families ${tables.families};
    CREATE TABLE IF NOT EXISTS students ${tables.students};
    CREATE TABLE IF NOT EXISTS sessions ${tables.sessions};
    CREATE INDEX IF NOT EXISTS by_family ON students (family);
    -- Each student with the family's number
    CREATE VIEW IF NOT EXISTS people AS SELECT s.id, s.family, s.created, s.name, s.town, s.age, f.phone FROM students s JOIN families f ON f.id = s.family;
    CREATE TABLE IF NOT EXISTS enrolments (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, created TEXT NOT NULL,
      PRIMARY KEY (student, grade)
    );
    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS devices (token TEXT PRIMARY KEY, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS links (grade INTEGER PRIMARY KEY, url TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, token TEXT NOT NULL, created TEXT NOT NULL,
      student INTEGER REFERENCES students (id) ON DELETE SET NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      kind TEXT NOT NULL, grade INTEGER NOT NULL, month TEXT NOT NULL,
      cents INTEGER NOT NULL, method TEXT NOT NULL, mode TEXT NOT NULL,
      status TEXT NOT NULL, checkout TEXT, slip TEXT, note TEXT, updated TEXT NOT NULL
    );
    -- One class date that sir cancelled (day is empty) or moved. date is the usual date.
    CREATE TABLE IF NOT EXISTS changes (
      grade INTEGER NOT NULL, date TEXT NOT NULL, day TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, PRIMARY KEY (grade, date)
    );
    -- Grade 0 is all grades. until is the last day it shows.
    CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, text TEXT NOT NULL, until TEXT NOT NULL);
    -- Each has a url or a file, not both.
    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, url TEXT, file TEXT
    );
    -- starts is when that class started, so two classes on one day stay apart.
    CREATE TABLE IF NOT EXISTS attendance (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, starts INTEGER NOT NULL, joined TEXT NOT NULL,
      PRIMARY KEY (student, grade, starts)
    );
    CREATE INDEX IF NOT EXISTS by_class ON attendance (grade, starts);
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
  const byPhone = db.prepare("SELECT * FROM families WHERE phone = ?");
  const gradesOf = db.prepare("SELECT grade FROM enrolments WHERE student = ? ORDER BY grade");
  const now = () => new Date(clock()).toISOString();

  // details.js has the starting values. What sir saved on /admin goes on top: "contact", "settings", or "grade 6" and so on.
  const saved = db.prepare("SELECT name, value FROM settings");
  const save = (name, value) => db.prepare("INSERT INTO settings VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").run(name, JSON.stringify(value));
  const details = () => {
    const d = vm.runInNewContext(`${fs.readFileSync(env.DETAILS_FILE || path.join(PUBLIC, "details.js"), "utf8")};DETAILS`, {}, { timeout: 500 });
    for (const { name, value } of saved.all()) {
      const grade = /^grade (\d+)$/.exec(name)?.[1];
      if (!grade) Object.assign(d, JSON.parse(value));
      else if (Object.hasOwn(d.classes, grade)) Object.assign(d.classes[grade], JSON.parse(value));
    }
    return d;
  };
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

  const body = (req, max, most = "5 MB") => new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (part) => {
      size += part.length;
      if (size <= max) parts.push(part);
      else if (parts.length) parts.length = 0;
    });
    req.on("end", () => (size > max ? reject(new Refuse(413, `That file is too big. Use one under ${most}.`)) : resolve(Buffer.concat(parts))));
    req.on("error", reject);
  });
  const json = async (req, max = 20_000, most) => {
    if (!/^application\/json/.test(req.headers["content-type"] || "")) throw new Refuse(415, "Send JSON.");
    try {
      const value = JSON.parse((await body(req, max, most)).toString("utf8"));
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

  // Checks for what sir types on /admin. Each gives back the clean value, or refuses with a reason.
  const typed = (value, max, label) => {
    const clean = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : null;
    if (clean === null || clean.length > max || /\p{Cc}/u.test(clean)) throw new Refuse(400, `Check the ${label}. It is missing or too long.`);
    return clean;
  };
  const dayName = (value) => DAYS.find((d) => d.toLowerCase() === String(value ?? "").trim().toLowerCase()) || "";
  const time24 = (value) => { const m = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(String(value ?? "").trim()); return m ? `${m[1].padStart(2, "0")}:${m[2]}` : ""; };
  const checked = (value, label, clean) => {
    const wrote = typed(value, 20, label);
    if (wrote && !clean(wrote)) throw new Refuse(400, `Check the ${label}.`);
    return clean(wrote);
  };
  const minutesOf = (value) => { const t = time24(value); return t ? t.slice(0, 2) * 60 + Number(t.slice(3)) : -1; };
  // A real date like 2027-01-31, or nothing
  const realDate = (value) => (typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(Date.parse(value) || 0).toISOString().slice(0, 10) === value ? value : "");
  const gradeOf = (value, d = details()) => {
    if (typeof value !== "number" || !Object.hasOwn(d.classes, value)) throw new Refuse(400, "Pick a grade.");
    return value;
  };
  const httpsLink = (value) => {
    const link = String(value ?? "").trim();
    if (link.length > 1000 || !URL.canParse(link) || new URL(link).protocol !== "https:") throw new Refuse(400, "Paste the whole link, starting with https://");
    return new URL(link).href;
  };
  const allOrNone = (values, message) => { if (values.some(Boolean) && !values.every(Boolean)) throw new Refuse(400, message); };
  const pageLink = (value, label, hosts) => {
    const link = typed(value, 300, `${label} link`);
    if (!link) return "";
    const url = URL.canParse(link) ? new URL(link) : null;
    if (url?.protocol !== "https:" || !hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) throw new Refuse(400, `Paste the whole ${label} link, starting with https://`);
    return url.href;
  };
  const priceOf = (value, label) => {
    const wrote = typed(value, 20, label), amount = cents(wrote);
    if (wrote && (!amount || amount > 10_000_000)) throw new Refuse(400, `Write the ${label} in rupees, from 10 to 100,000. For example 2,000.`);
    return amount ? (amount / 100).toLocaleString("en-US", { minimumFractionDigits: amount % 100 ? 2 : 0 }) : "";
  };
  const classOf = (input) => {
    const day = checked(input.day, "online day", dayName), start = checked(input.start, "start time", time24), end = checked(input.end, "end time", time24);
    allOrNone([day, start, end], "Fill in the online day, start time and end time, or leave all three empty.");
    if (start && end <= start) throw new Refuse(400, "The end time must be after the start time.");
    let hall = typed(input.hall, 120, "place"), hallDay = checked(input.hallDay, "physical class day", dayName), hallTime = typed(input.hallTime, 40, "physical class time");
    if (hall.toLowerCase() === "none") { hall = "none"; hallDay = hallTime = ""; }
    else allOrNone([hallDay, hallTime, hall], "Fill in the physical class day, time and place, or leave all three empty.");
    return { day, start, end, price: priceOf(input.price, "price"), hallDay, hallTime, hall };
  };
  const settingsOf = (input) => {
    if (typeof input.enrolFeeOn !== "boolean") throw new Refuse(400, "Choose if the enrolment fee is on or off.");
    const enrolFee = priceOf(input.enrolFee, "enrolment fee");
    if (input.enrolFeeOn && !enrolFee) throw new Refuse(400, "Write the enrolment fee before you turn it on.");
    return { enrolFeeOn: input.enrolFeeOn, enrolFee };
  };
  const contactOf = (input) => {
    const whatsapp = typed(input.whatsapp, 20, "WhatsApp number"), phone = typed(input.phone, 20, "phone number"), b = input.bank || {};
    if (phone) phoneOf(phone);
    if (/[^\d\s+()-]/.test(whatsapp + phone)) throw new Refuse(400, "Write phone numbers with numbers only, for example 077 123 4567.");
    const bank = { bankName: typed(b.bankName, 60, "bank name"), branch: typed(b.branch, 60, "branch"), accountName: typed(b.accountName, 80, "account name"), accountNumber: typed(b.accountNumber, 30, "account number").replace(/[\s-]/g, "") };
    if (bank.accountNumber && !/^\d{5,20}$/.test(bank.accountNumber)) throw new Refuse(400, "Write the account number with numbers only.");
    const needed = [bank.bankName, bank.accountName, bank.accountNumber];
    allOrNone(bank.branch ? [...needed, bank.branch] : needed, "Fill in the bank, account name and account number, or leave the whole bank account empty.");
    return {
      whatsapp: whatsapp && phoneOf(whatsapp), phone, bank,
      facebook: pageLink(input.facebook, "Facebook", ["facebook.com", "fb.com", "fb.me"]),
      youtube: pageLink(input.youtube, "YouTube", ["youtube.com", "youtu.be"])
    };
  };

  // Passwords are stored stretched and salted, never as typed.
  const hash = async (password, salt = randomBytes(16).toString("hex")) => `${salt}:${(await stretch(password, salt, 32)).toString("hex")}`;
  const matches = async (password, stored) => same(await hash(password, stored.split(":")[0]), stored);
  // Only for a new password. Logging in never checks these rules, so older passwords keep working.
  const passwordOf = (value, phone) => {
    if (typeof value !== "string" || value.length < STUDENT_MIN) throw new Refuse(400, `Use a password with ${STUDENT_MIN} letters or numbers, or more.`);
    if (value.length > 100) throw new Refuse(400, "Use a password with 100 letters or numbers, or less.");
    // The number counts however it is written: 077..., 94 77..., +94 77... or 77...
    const number = /^[\d\s+()-]+$/.test(value) && value.replace(/\D/g, "").replace(/^(00)?94(?=\d{9}$)|^0(?=\d{9}$)/, "");
    if (number === phone.slice(2)) throw new Refuse(400, "Do not use your phone number as the password.");
    if (isEasy(value)) throw new Refuse(400, "That password is too easy to guess. Pick another one.");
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
  // A browser where sir has logged in before. It opens nothing without the password: it only gets its own count of wrong tries.
  const knownDevice = (req) => {
    const token = print(codeIn(req, "device"));
    return db.prepare("SELECT 1 FROM devices WHERE token = ? AND until > ?").get(token, clock()) ? token : "";
  };
  const startTeacher = (req) => {
    endLogins(req);
    for (const [k, until] of teachers) if (until <= clock()) teachers.delete(k);
    const token = randomBytes(32).toString("hex");
    teachers.set(print(token), clock() + TEACHER_HOURS * 3_600_000);
    const device = knownDevice(req) ? codeIn(req, "device") : randomBytes(32).toString("hex");
    db.prepare("DELETE FROM devices WHERE until <= ?").run(clock());
    db.prepare("INSERT INTO devices VALUES (?, ?) ON CONFLICT (token) DO UPDATE SET until = excluded.until").run(print(device), clock() + DEVICE_DAYS * 86_400_000);
    return { "Set-Cookie": [cookie("teacher", token, TEACHER_HOURS * 3600), cookie("session", "", 0), cookie("device", device, DEVICE_DAYS * 86_400)] };
  };
  const startSession = (req, family) => {
    endLogins(req);
    const token = randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE until < ?").run(Date.now());
    db.prepare("INSERT INTO sessions (token, family, until) VALUES (?, ?, ?)").run(print(token), family, Date.now() + SESSION_DAYS * 86_400_000);
    return { "Set-Cookie": [cookie("session", token, SESSION_DAYS * 86_400), cookie("teacher", "", 0)] };
  };
  // The students in the logged-in family, and the chosen one. Every student page and action gets its student from here.
  const familyOf = db.prepare("SELECT * FROM people WHERE family = ? ORDER BY id");
  const household = (req) => {
    const login = db.prepare("SELECT family, student FROM sessions WHERE token = ? AND until > ?").get(print(codeIn(req, "session")), Date.now());
    const all = login ? familyOf.all(login.family) : [];
    return { all, chosen: all.find((s) => s.id === login.student) || all[0] };
  };
  // A page says which student it is showing, so a second tab that switched cannot pay or enrol for the wrong one.
  const student = (req, id) => {
    const { all, chosen } = household(req);
    if (!chosen) throw new Refuse(401, "Please log in first.");
    if (id === undefined || id === null) return chosen;
    const s = all.find((x) => x.id === id);
    if (!s) throw new Refuse(403, "That student is not in your account.");
    return s;
  };
  const studentIn = (req, url) => student(req, url.searchParams.has("student") ? Number(url.searchParams.get("student")) : null);
  const personOf = (input) => {
    const age = Number(input.age);
    const person = { name: text(input.name, 2, 80, "Write the student's name."), town: text(input.town, 2, 60, "Write your town."), age };
    if (!Number.isInteger(age) || age < 8 || age > 25) throw new Refuse(400, "Write the student's age, from 8 to 25.");
    return person;
  };
  const addStudent = (family, { name, town, age }) => Number(db.prepare("INSERT INTO students (family, created, name, town, age) VALUES (?, ?, ?, ?, ?)").run(family, now(), name, town, age).lastInsertRowid);
  const choose = (req, id) => db.prepare("UPDATE sessions SET student = ? WHERE token = ?").run(id, print(codeIn(req, "session")));
  // Another website cannot make someone's browser do things here.
  const sameSite = (req) => {
    const origin = req.headers.origin;
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) throw new Refuse(403, "Not allowed.");
  };

  const enrolCents = (d) => (d.enrolFeeOn === true ? cents(d.enrolFee) : 0);
  const feePaid = (s) => counted.all(s.id, mode).some((o) => o.kind === "enrol" && o.status === "paid");
  // What the student must pay before enrolling. Someone already in a class when the fee was turned on does not pay,
  // but someone whose slip sir refused does.
  const refusedSlip = db.prepare("SELECT 1 FROM orders WHERE student = ? AND kind = 'enrol' AND status = 'rejected'");
  const feeDue = (d, s) => (feePaid(s) || (gradesOf.all(s.id).length && !refusedSlip.get(s.id)) ? 0 : enrolCents(d));

  // The coming classes of a grade. usual: by the weekly time. held: the ones that really happen, with sir's changes. changes: what he changed.
  const linkOf = db.prepare("SELECT url FROM links WHERE grade = ?");
  const changesOf = db.prepare("SELECT date, day, start, end FROM changes WHERE grade = ? ORDER BY date");
  const at = (date, minutes) => Date.parse(date) - LOCAL + minutes * MIN;
  const coming = (d, grade) => {
    const c = d.classes[grade] || {}, t = clock(), all = changesOf.all(grade), usual = [];
    const day = DAYS.indexOf(dayName(c.day)), start = minutesOf(c.start), end = minutesOf(c.end);
    if (day >= 0 && start >= 0) {
      const today = Date.parse(dateOf(t)), first = today + ((day - new Date(today).getUTCDay() + 7) % 7) * DAY;
      // Enough weeks that one is left even if every change is a cancelled class
      for (let i = 0; i <= WEEKS + all.length; i++) {
        const date = new Date(first + i * 7 * DAY).toISOString().slice(0, 10), startsAt = at(date, start);
        const endsAt = startsAt + (end > start ? end - start : 120) * MIN;
        if (endsAt > t) usual.push({ date, startsAt, endsAt });
      }
    }
    const moved = all.filter((x) => x.day).map((x) => ({ date: x.date, startsAt: at(x.day, minutesOf(x.start)), endsAt: at(x.day, minutesOf(x.end)) })).filter((x) => x.endsAt > t);
    const held = [...usual.filter((u) => !all.some((x) => x.date === u.date)), ...moved].sort((x, y) => x.startsAt - y.startsAt);
    const changes = all.filter((x) => (x.day ? moved.some((m) => m.date === x.date) : x.date >= dateOf(t)));
    return { usual: usual.slice(0, WEEKS), held, changes };
  };
  // The class that is on now, or the next one
  const lesson = (d, s, grade) => {
    const next = coming(d, grade).held[0], t = clock();
    if (!next) return null;
    const opensAt = next.startsAt - (Number(d.openMinutesBefore) || 15) * MIN;
    const unpaid = d.feeBeforeZoom === true && !counted.all(s.id, mode).some((o) => o.kind === "fee" && o.grade === grade && o.month === months()[0]);
    return { startsAt: next.startsAt, opensAt, endsAt: next.endsAt, unpaid, open: t >= opensAt && !unpaid, link: Boolean(linkOf.get(grade)) };
  };

  const materialsOf = db.prepare("SELECT id, kind, title, file IS NOT NULL AS pdf FROM materials WHERE grade = ? ORDER BY id DESC");
  const material = (url) => {
    const m = db.prepare("SELECT * FROM materials WHERE id = ?").get(Number(url.searchParams.get("id")) || 0);
    if (!m) throw new Refuse(404, "That is no longer here.");
    return m;
  };
  const openMaterial = (res, m) => {
    if (m.file) return privateFile(res, path.join(fileDir, m.file), "application/pdf", `${m.title}.pdf`);
    res.writeHead(302, { Location: m.url, "Cache-Control": "no-store" });
    res.end();
  };

  // For Excel: a name like =1+1 must stay a name and never run as a formula.
  const csv = (res, name, rows) => {
    const cell = (v) => { const t = String(v ?? ""); return `"${(/^\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
    download(res, "text/csv; charset=utf-8", `${name}-${dateOf(clock())}.csv`, "\uFEFF" + rows.map((r) => r.map(cell).join(",") + "\r\n").join(""));
  };
  const download = (res, type, name, content) => {
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${name}"` });
    res.end(content);
  };
  // With spaces, Excel keeps the first 0.
  const phoneText = (phone) => `0${phone.slice(2, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;
  const timeText = (iso) => new Date(Date.parse(iso) + LOCAL).toISOString().slice(0, 16).replace("T", " ");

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
    if (kind === "enrol" && !feeDue(d, s)) throw new Refuse(409, "You do not need to pay the enrolment fee.");
    // Sir may have changed the price while this page was open.
    if (input.shown !== undefined && input.shown !== price) throw new Refuse(409, `The fee is now LKR ${(price / 100).toLocaleString("en-US")}. Refresh the page before you pay.${method === "bank" ? " If you already sent the old amount, tell sir on WhatsApp." : ""}`);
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
    if ((env.ADMIN_PASSWORD || "").length < TEACHER_MIN) throw new Refuse(503, `Set ADMIN_PASSWORD (${TEACHER_MIN} letters or more) in .env first, then restart the site.`);
    if (isEasy(env.ADMIN_PASSWORD)) throw new Refuse(503, "ADMIN_PASSWORD in .env is too easy to guess. Pick another one, then restart the site.");
    // Strangers share a count by network. Sir's own browsers each have their own, so nobody else can use it up.
    const device = knownDevice(req), who = device ? `device ${device}` : `admin ${ip(req)}`;
    limit(who, 10, 15);
    if (!same(password, env.ADMIN_PASSWORD)) throw new Refuse(401, "The number, user name or password is wrong.");
    hits.delete(who);
    return startTeacher(req);
  };

  const routes = {
    // The pages get the details with sir's changes in them, not the file itself.
    "GET /details.js": (req, res) => {
      const script = `const DETAILS = ${JSON.stringify(details())};`;
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(script);
    },
    "GET /api/options": (req, res) => {
      const d = details();
      const open = Object.keys(d.classes).map(Number).filter((g) => cents(d.classes[g].price));
      send(res, 200, { card: Boolean(lk), bank: bankReady(d), test: mode === "test", months: months(), enrolCents: enrolCents(d), grades: open.map((g) => ({ grade: g, cents: cents(d.classes[g].price) })) });
    },

    // Who is logged in, their classes and what they have paid
    "GET /api/me": (req, res, url) => {
      const { all, chosen } = household(req), s = all.find((x) => x.id === Number(url.searchParams.get("student"))) || chosen;
      if (!s) return send(res, 200, { student: null, teacher: isTeacher(req) });
      const d = details(), grades = gradesOf.all(s.id).map((g) => g.grade);
      const each = (make) => Object.fromEntries(grades.map((g) => [g, make(g)]));
      send(res, 200, {
        now: clock(),
        lessons: each((g) => lesson(d, s, g)),
        changes: each((g) => coming(d, g).changes),
        materials: each((g) => materialsOf.all(g)),
        notices: db.prepare("SELECT id, grade, text FROM notices WHERE until >= ? ORDER BY id DESC").all(dateOf(clock())).filter((n) => !n.grade || grades.includes(n.grade)),
        students: all.map(({ id, name }) => ({ id, name })),
        canAdd: all.length < FAMILY_MAX,
        student: { id: s.id, name: s.name, town: s.town, age: s.age, phone: s.phone },
        grades,
        payments: counted.all(s.id, mode),
        feeDue: feeDue(d, s)
      });
    },
    "POST /api/signup": async (req, res) => {
      sameSite(req);
      limit(`signup ${ip(req)}`, 60, 60);
      const input = await json(req);
      const person = personOf(input);
      const phone = phoneOf(input.phone);
      const password = await hash(passwordOf(input.password, phone));
      if (byPhone.get(phone)) throw new Refuse(409, "This number already has an account. Log in instead. You can add a brother or sister there.");
      const family = Number(db.prepare("INSERT INTO families (created, phone, password) VALUES (?, ?, ?)").run(now(), phone, password).lastInsertRowid);
      addStudent(family, person);
      send(res, 200, { ok: true }, startSession(req, family));
    },
    // Brothers and sisters on the same number and password
    "POST /api/student/add": async (req, res) => {
      sameSite(req);
      student(req);
      const person = personOf(await json(req)), { all, chosen } = household(req);
      if (!chosen) throw new Refuse(401, "Please log in first.");
      if (all.length >= FAMILY_MAX) throw new Refuse(409, `One account can have ${FAMILY_MAX} students. Ask sir on WhatsApp if you need more.`);
      if (all.some((s) => s.name.toLowerCase() === person.name.toLowerCase())) throw new Refuse(409, "A student with that name is already in your account.");
      const id = addStudent(chosen.family, person);
      choose(req, id);
      send(res, 200, { id });
    },
    "POST /api/student/switch": async (req, res) => {
      sameSite(req);
      student(req);
      const { id } = await json(req);
      choose(req, student(req, Number(id)).id);
      send(res, 200, { ok: true });
    },
    "POST /api/login": async (req, res) => {
      sameSite(req);
      const input = await json(req);
      const user = String(input.user ?? "").trim();
      if (user.toLowerCase() === "sir") return send(res, 200, { ok: true, teacher: true }, teacherLogin(req, String(input.password ?? "")));
      limit(`login ${ip(req)}`, 100, 15);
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
      student(req);
      const input = await json(req), s = student(req, input.student);
      const d = details();
      if (typeof input.grade !== "number" || !Object.hasOwn(d.classes, input.grade)) throw new Refuse(400, "Pick a grade.");
      if (feeDue(d, s)) throw new Refuse(402, "Pay the enrolment fee first.");
      db.prepare("INSERT OR IGNORE INTO enrolments VALUES (?, ?, ?)").run(s.id, input.grade, now());
      send(res, 200, { ok: true });
    },
    // The Zoom link is given only here, only to enrolled students, and only once the class is open.
    "GET /api/join": (req, res, url) => {
      const s = studentIn(req, url);
      const grade = Number(url.searchParams.get("grade"));
      if (!gradesOf.all(s.id).some((g) => g.grade === grade)) throw new Refuse(403, "Enrol in that class first.");
      const next = lesson(details(), s, grade), link = linkOf.get(grade);
      if (next?.unpaid) throw new Refuse(403, "Pay this month's fee first.");
      if (!next?.open) throw new Refuse(403, "This class is not open yet.");
      if (!link) throw new Refuse(404, "Sir has not added the Zoom link yet. Ask on WhatsApp.");
      // Attendance: the first press counts, for the class that is on now
      db.prepare("INSERT OR IGNORE INTO attendance VALUES (?, ?, ?, ?)").run(s.id, grade, next.startsAt, now());
      res.writeHead(302, { Location: link.url, "Cache-Control": "no-store" });
      res.end();
    },
    // Recordings and tutes: the link or PDF is given only here, only to students enrolled in that grade now.
    "GET /api/material": (req, res, url) => {
      const s = studentIn(req, url), m = material(url);
      if (!gradesOf.all(s.id).some((g) => g.grade === m.grade)) throw new Refuse(403, "Enrol in that class first.");
      openMaterial(res, m);
    },
    "POST /api/leave": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req);
      db.prepare("DELETE FROM enrolments WHERE student = ? AND grade = ?").run(student(req, input.student).id, Number(input.grade) || 0);
      send(res, 200, { ok: true });
    },

    "POST /api/pay/card": async (req, res) => {
      if (!lk) throw new Refuse(503, "Card payment is not switched on yet.");
      sameSite(req);
      limit(`pay ${student(req).family}`, 20, 10);
      const input = await json(req), order = newOrder(student(req, input.student), input, "card", "started", null);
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
      limit(`pay ${student(req).family}`, 20, 10);
      const input = await json(req, SLIP_LIMIT * 1.4 + 5000), s = student(req, input.student);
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
      send(res, 200, { id: order.id, student: order.student, name: order.name, kind: order.kind, grade: order.grade, month: order.month, cents: order.cents, method: order.method, status: order.status, test: order.mode === "test" });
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
      const waiting = db.prepare("SELECT month, COUNT(*) AS count FROM orders WHERE status = 'review' GROUP BY month ORDER BY month").all();
      send(res, 200, { month, months: [...new Set([...months(), ...all])].sort().reverse(), orders, waiting });
    },
    "POST /api/admin/decide": async (req, res) => {
      sameSite(req);
      const { id, paid } = await json(req);
      const order = find.get(String(id));
      if (!order || order.method !== "bank" || typeof paid !== "boolean") throw new Refuse(404, "We could not find that slip.");
      db.prepare("UPDATE orders SET status = ?, updated = ? WHERE id = ?").run(paid ? "paid" : "rejected", now(), order.id);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/details": (req, res) => {
      const d = details(), words = (from, names) => Object.fromEntries(names.map((n) => [n, String(from?.[n] ?? "")]));
      send(res, 200, {
        classes: Object.entries(d.classes).map(([g, c]) => ({ grade: Number(g), ...words(c, ["price", "hallTime", "hall"]), day: dayName(c.day), start: time24(c.start), end: time24(c.end), hallDay: dayName(c.hallDay) })),
        contact: { ...words(d, ["whatsapp", "phone", "facebook", "youtube"]), bank: words(d.bank, ["bankName", "branch", "accountName", "accountNumber"]) },
        settings: { enrolFeeOn: d.enrolFeeOn === true, ...words(d, ["enrolFee"]) }
      });
    },
    // A new price is for new payments only. Each order keeps the amount it was made with.
    "POST /api/admin/class": async (req, res) => {
      sameSite(req);
      const input = await json(req);
      gradeOf(input.grade);
      const value = classOf(input);
      save(`grade ${input.grade}`, value);
      send(res, 200, value);
    },
    "POST /api/admin/contact": async (req, res) => {
      sameSite(req);
      const value = contactOf(await json(req));
      save("contact", value);
      send(res, 200, value);
    },
    "POST /api/admin/settings": async (req, res) => {
      sameSite(req);
      const value = settingsOf(await json(req));
      save("settings", value);
      send(res, 200, value);
    },
    "GET /api/admin/links": (req, res) => {
      send(res, 200, { links: Object.keys(details().classes).map((g) => ({ grade: Number(g), url: linkOf.get(Number(g))?.url || "" })) });
    },
    "POST /api/admin/link": async (req, res) => {
      sameSite(req);
      const { grade, url } = await json(req);
      gradeOf(grade);
      if (!String(url ?? "").trim()) db.prepare("DELETE FROM links WHERE grade = ?").run(grade);
      else db.prepare("INSERT INTO links VALUES (?, ?) ON CONFLICT (grade) DO UPDATE SET url = excluded.url").run(grade, httpsLink(url));
      send(res, 200, { ok: true });
    },
    "GET /api/admin/students": (req, res) => {
      const students = db.prepare("SELECT * FROM people ORDER BY name COLLATE NOCASE").all();
      send(res, 200, { students: students.map(({ family, ...s }) => ({ ...s, shares: familyOf.all(family).filter((x) => x.id !== s.id).map((x) => x.name), grades: gradesOf.all(s.id).map((g) => g.grade) })) });
    },
    // For a detail that is wrong. The number belongs to the whole family. Payment records keep what they were made with.
    "POST /api/admin/student": async (req, res) => {
      sameSite(req);
      const input = await json(req), person = personOf(input), phone = phoneOf(input.phone);
      const s = db.prepare("SELECT * FROM people WHERE id = ?").get(Number(input.id) || 0);
      if (!s) throw new Refuse(404, "We could not find that student.");
      const other = byPhone.get(phone);
      if (other && other.id !== s.family) throw new Refuse(409, "Another account already uses that number.");
      db.prepare("UPDATE families SET phone = ? WHERE id = ?").run(phone, s.family);
      db.prepare("UPDATE students SET name = ?, town = ?, age = ? WHERE id = ?").run(person.name, person.town, person.age, s.id);
      send(res, 200, { ok: true });
    },
    // For a forgotten password, one for the whole family: sir gets a new one to send, and old logins stop working.
    "POST /api/admin/password": async (req, res) => {
      sameSite(req);
      const id = Number((await json(req)).id);
      const password = Array.from({ length: 10 }, () => "23456789abcdefghjkmnpqrstuvwxyz"[randomInt(31)]).join("");
      const { changes } = db.prepare("UPDATE families SET password = ? WHERE id = (SELECT family FROM students WHERE id = ?)").run(await hash(password), id);
      if (!changes) throw new Refuse(404, "We could not find that student.");
      db.prepare("DELETE FROM sessions WHERE family = (SELECT family FROM students WHERE id = ?)").run(id);
      send(res, 200, { password });
    },
    // Removes one student and their details. The number and password go with the last student. Payment records stay, for sir's accounts.
    "POST /api/admin/remove": async (req, res) => {
      sameSite(req);
      const gone = db.prepare("DELETE FROM students WHERE id = ? RETURNING family").get(Number((await json(req)).id) || 0);
      if (!gone) throw new Refuse(404, "We could not find that student.");
      if (!familyOf.all(gone.family).length) db.prepare("DELETE FROM families WHERE id = ?").run(gone.family);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/slip": (req, res, url) => {
      const order = find.get(url.searchParams.get("order") || "");
      if (!order?.slip) throw new Refuse(404, "There is no slip.");
      const end = order.slip.split(".")[1];
      privateFile(res, path.join(slipDir, order.slip), { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" }[end], `${order.id}.${end}`);
    },

    // One class date cancelled or moved. Every other week stays as it is.
    "GET /api/admin/schedule": (req, res) => {
      const d = details();
      send(res, 200, {
        today: dateOf(clock()),
        grades: Object.keys(d.classes).map(Number).map((grade) => {
          const { usual, held, changes } = coming(d, grade), c = d.classes[grade];
          // A class already moved can be changed again, even after its usual date has gone
          const dates = [...new Set([...changes.filter((x) => x.day).map((x) => x.date), ...usual.map((u) => u.date)])].sort();
          return { grade, start: time24(c.start), end: time24(c.end), link: Boolean(linkOf.get(grade)), next: held[0] || null, dates, changes: changes.map((x) => ({ ...x, undo: usual.some((u) => u.date === x.date) })) };
        })
      });
    },
    "POST /api/admin/change": async (req, res) => {
      sameSite(req);
      const input = await json(req), d = details(), grade = gradeOf(input.grade, d), { usual, held, changes } = coming(d, grade);
      const before = usual.find((u) => u.date === input.date);
      if (!before && !changes.some((x) => x.day && x.date === input.date)) throw new Refuse(400, "Pick one of the coming class dates.");
      if (typeof input.cancel !== "boolean") throw new Refuse(400, "Choose to cancel or move the class.");
      let day = "", start = "", end = "";
      if (!input.cancel) {
        day = realDate(input.day);
        start = checked(input.start, "start time", time24);
        end = checked(input.end, "end time", time24);
        if (!day || !start || !end) throw new Refuse(400, "Fill in the new date, start time and end time.");
        if (end <= start) throw new Refuse(400, "The end time must be after the start time.");
        const from = at(day, minutesOf(start)), to = at(day, minutesOf(end));
        if (from <= clock()) throw new Refuse(400, "The new time has already passed. Pick a later one.");
        if (from > clock() + 90 * DAY) throw new Refuse(400, "Pick a new date in the next 90 days.");
        if (before?.startsAt === from && before.endsAt === to) throw new Refuse(400, "That is the usual time. Pick a different date or time.");
        if (held.some((h) => h.date !== input.date && h.startsAt < to && from < h.endsAt)) throw new Refuse(409, `Grade ${grade} already has a class at that time.`);
      }
      db.prepare("INSERT INTO changes VALUES (?, ?, ?, ?, ?) ON CONFLICT (grade, date) DO UPDATE SET day = excluded.day, start = excluded.start, end = excluded.end").run(grade, input.date, day, start, end);
      send(res, 200, { ok: true });
    },
    "POST /api/admin/change-undo": async (req, res) => {
      sameSite(req);
      const { grade, date } = await json(req);
      const { changes } = db.prepare("DELETE FROM changes WHERE grade = ? AND date = ?").run(Number(grade) || 0, String(date));
      if (!changes) throw new Refuse(404, "That change is no longer here.");
      send(res, 200, { ok: true });
    },

    "GET /api/admin/notices": (req, res) => {
      send(res, 200, { today: dateOf(clock()), notices: db.prepare("SELECT id, grade, text, until FROM notices ORDER BY id DESC").all() });
    },
    "POST /api/admin/notice": async (req, res) => {
      sameSite(req);
      const input = await json(req), grade = input.grade === 0 ? 0 : gradeOf(input.grade);
      const words = typeof input.text === "string" ? input.text.toWellFormed().replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";
      if (!words || words.length > 500) throw new Refuse(400, "Write the notice, in 500 letters or less.");
      const until = realDate(input.until);
      if (!until || until < dateOf(clock())) throw new Refuse(400, "Pick the last day to show it, today or later.");
      db.prepare("INSERT INTO notices (created, grade, text, until) VALUES (?, ?, ?, ?)").run(now(), grade, words, until);
      send(res, 200, { ok: true });
    },
    "POST /api/admin/notice-remove": async (req, res) => {
      sameSite(req);
      const { changes } = db.prepare("DELETE FROM notices WHERE id = ?").run(Number((await json(req)).id) || 0);
      if (!changes) throw new Refuse(404, "That notice is no longer here.");
      send(res, 200, { ok: true });
    },

    "GET /api/admin/materials": (req, res) => {
      send(res, 200, { materials: db.prepare("SELECT id, created, grade, kind, title, file IS NOT NULL AS pdf FROM materials ORDER BY id DESC").all() });
    },
    "GET /api/admin/material": (req, res, url) => openMaterial(res, material(url)),
    "POST /api/admin/material": async (req, res) => {
      sameSite(req);
      const input = await json(req, PDF_LIMIT * 1.4 + 5000, "10 MB"), grade = gradeOf(input.grade);
      if (!["recording", "tute"].includes(input.kind)) throw new Refuse(400, "Choose recording or tute.");
      const title = typed(input.title, 100, "title").toWellFormed();
      if (!title) throw new Refuse(400, "Write a title.");
      const link = String(input.url ?? "").trim(), pdf = Buffer.from(typeof input.pdf === "string" ? input.pdf : "", "base64");
      if (!link === !pdf.length) throw new Refuse(400, "Add a link or a PDF, one of them.");
      if (pdf.length > PDF_LIMIT) throw new Refuse(413, "That file is too big. Use one under 10 MB.");
      // Looks inside the file, because a name ending in .pdf proves nothing
      if (pdf.length && pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Refuse(400, "That file is not a PDF.");
      const url = link ? httpsLink(link) : null, name = link ? null : `${randomBytes(16).toString("hex")}.pdf`;
      if (name) fs.writeFileSync(path.join(fileDir, name), pdf, { mode: 0o600 });
      db.prepare("INSERT INTO materials (created, grade, kind, title, url, file) VALUES (?, ?, ?, ?, ?, ?)").run(now(), grade, input.kind, title, url, name);
      send(res, 200, { ok: true });
    },
    "POST /api/admin/material-remove": async (req, res) => {
      sameSite(req);
      const m = db.prepare("DELETE FROM materials WHERE id = ? RETURNING file").get(Number((await json(req)).id) || 0);
      if (!m) throw new Refuse(404, "That is no longer here.");
      if (m.file) fs.rmSync(path.join(fileDir, m.file), { force: true });
      send(res, 200, { ok: true });
    },

    // Enrolled, but no fee paid for this month. A slip waiting for sir is counted apart, so nobody who sent one gets a reminder.
    "GET /api/admin/unpaid": (req, res) => {
      const d = details(), month = months()[0];
      const rows = db.prepare(`SELECT e.grade, s.id, s.name, s.phone, (SELECT MIN(o.status) FROM orders o WHERE o.student = s.id AND o.kind = 'fee' AND o.grade = e.grade
        AND o.month = ? AND o.status IN ('paid', 'review') AND o.mode IN ('live', ?)) AS fee FROM enrolments e JOIN people s ON s.id = e.student ORDER BY s.name COLLATE NOCASE`).all(month, mode);
      send(res, 200, {
        month,
        grades: Object.keys(d.classes).map(Number).map((grade) => {
          const mine = rows.filter((r) => r.grade === grade);
          return { grade, cents: cents(d.classes[grade].price), checking: mine.filter((r) => r.fee === "review").length, students: mine.filter((r) => !r.fee).map(({ id, name, phone }) => ({ id, name, phone })) };
        })
      });
    },
    "GET /api/admin/attendance": (req, res, url) => {
      const grade = gradeOf(Number(url.searchParams.get("grade")));
      const dates = db.prepare("SELECT starts, COUNT(*) AS count FROM attendance WHERE grade = ? GROUP BY starts ORDER BY starts DESC").all(grade);
      const starts = (dates.find((x) => x.starts === Number(url.searchParams.get("starts"))) || dates[0])?.starts;
      if (!starts) return send(res, 200, { dates, starts: null, joined: [], missed: [] });
      const joined = db.prepare("SELECT s.name, s.phone, a.joined FROM attendance a JOIN people s ON s.id = a.student WHERE a.grade = ? AND a.starts = ? ORDER BY s.name COLLATE NOCASE").all(grade, starts);
      // Only students who were already in the class when it started
      const missed = db.prepare(`SELECT s.name, s.phone FROM enrolments e JOIN people s ON s.id = e.student WHERE e.grade = ? AND e.created <= ?
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student = s.id AND a.grade = e.grade AND a.starts = ?) ORDER BY s.name COLLATE NOCASE`).all(grade, new Date(starts).toISOString(), starts);
      send(res, 200, { dates, starts, joined, missed });
    },

    "GET /api/admin/students.csv": (req, res) => {
      const rows = db.prepare("SELECT * FROM people ORDER BY name COLLATE NOCASE").all();
      csv(res, "students", [["Name", "Town", "Age", "WhatsApp", "Grades", "Joined"], ...rows.map((s) => [s.name, s.town, s.age, phoneText(s.phone), gradesOf.all(s.id).map((g) => `Grade ${g.grade}`).join(", "), timeText(s.created)])]);
    },
    "GET /api/admin/payments.csv": (req, res) => {
      const states = { paid: "Paid", review: "Slip to check", rejected: "Slip refused", failed: "Card failed", started: "Card not finished" };
      const rows = db.prepare("SELECT * FROM orders ORDER BY created DESC").all();
      csv(res, "payments", [["Payment", "Date", "Name", "WhatsApp", "For", "Month", "Amount (LKR)", "Method", "Status", "Real or test"], ...rows.map((o) => [o.id, timeText(o.created), o.name, phoneText(o.phone), o.kind === "enrol" ? "Enrolment fee" : `Grade ${o.grade}`, o.month, (o.cents / 100).toFixed(2), o.method === "card" ? "Card" : "Bank transfer", states[o.status] || o.status, o.mode === "live" ? "Real" : "Test"])]);
    },
    // A whole, clean copy of the database, made while the site runs. The copy on the server is removed at once.
    "GET /api/admin/backup": (req, res) => {
      const copy = path.join(dataDir, `backup-${randomBytes(8).toString("hex")}.db`);
      let content;
      try {
        db.prepare("VACUUM INTO ?").run(copy);
        content = fs.readFileSync(copy);
      } finally {
        fs.rmSync(copy, { force: true });
      }
      download(res, "application/vnd.sqlite3", `maths-site-backup-${dateOf(clock())}.db`, content);
    }
  };

  // Slips and PDFs from the data folder. A PDF is always downloaded, never run inside this site.
  const privateFile = (res, full, type, name) => {
    if (!fs.existsSync(full)) throw new Refuse(404, "That file is missing on the server.");
    const coded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "Content-Disposition": `${type === "application/pdf" ? "attachment" : "inline"}; filename="${name.replace(/[^\w .-]/g, "_")}"; filename*=UTF-8''${coded}` });
    fs.createReadStream(full).on("error", () => res.destroy()).pipe(res);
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
