// Serves the website: student accounts, enrolling, class fees by card (payments.lk) or bank slip, homework, questions, past papers, monthly reports, and sir's page.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { gzipSync, gunzipSync } from "node:zlib";
import { randomBytes, randomInt, createHash, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { PaymentsLk } from "@payments-lk/node";
import { checkSettings, dataFolder, mainAddress, onThisComputer, shutDown, visitorAddress } from "./hosting.js";
import { restoreIfAsked, sendBackup } from "./backup.js";
import { samplesCommand } from "./samples.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const SLIP_LIMIT = 5 * 1024 * 1024;
const PDF_LIMIT = 10 * 1024 * 1024;
const PICTURE_LIMIT = 2 * 1024 * 1024;
const HOMEWORK_PHOTOS = 6;
const STUDENT_SPACE = 300 * 1024 * 1024; // photos and PDFs kept for one student, homework and questions together
const QUESTIONS_A_DAY = 10;
const PORTRAIT_LIMIT = 150 * 1024, PORTRAIT_SIDE = 600; // a student's photo: a small square
const WEB_SPACE = 200 * 1024 * 1024; // all photos of the website pages. They are in the database, so the backup has them.

// The site is English only for now. Change false to true and restart, and the English / සිංහල button is back, with Sinhala pages and WhatsApp messages.
// Then npm test also says which texts have no Sinhala in public/words.js.
export const TWO_LANGUAGES = false;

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

// Passwords are stored stretched and salted, never as typed.
const hash = async (password, salt = randomBytes(16).toString("hex")) => `${salt}:${(await stretch(password, salt, 32)).toString("hex")}`;
const easyCode = (length) => Array.from({ length }, () => "23456789abcdefghjkmnpqrstuvwxyz"[randomInt(31)]).join("");
// The teacher's own login, once it is set on /admin or by the recovery command. Until then the table is empty and .env is used.
// It has its own table because everything in "settings" goes to the public pages.
const TEACHER_TABLE = "CREATE TABLE IF NOT EXISTS teacher (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, password TEXT NOT NULL)";
const saveTeacher = (db, name, password) => db.prepare("INSERT INTO teacher VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, password = excluded.password").run(name, password);

// npm run reset-login: a new random password for the teacher. It works while the site is running, and ends the teacher's logins.
export async function resetLogin(env) {
  const file = path.join(dataFolder(env), "site.db");
  if (!fs.existsSync(file)) throw new Error("There is no database yet. Start the site once with npm start.");
  const db = new DatabaseSync(file), password = easyCode(12);
  try {
    db.exec(`PRAGMA busy_timeout = 5000; ${TEACHER_TABLE}`);
    const user = db.prepare("SELECT name FROM teacher").get()?.name || "sir";
    saveTeacher(db, user, await hash(password));
    return { user, password };
  } finally {
    db.close();
  }
}

// What sir can let an assistant use, and the addresses that belong to each. Any admin address that is not here is for sir only:
// students, reports, settings, login details, assistants and backup.
const ASSISTANTS = 5;
const ACCESS = {
  attendance: ["GET attendance", "GET hall-today", "GET presence", "POST presence", "POST checkin-start", "POST checkin", "GET cards", "POST card-new", "GET student-photo"],
  payments: ["GET orders", "GET income", "POST decide", "GET slip", "GET unpaid", "GET payments.csv", "GET cash", "POST cash", "POST cash-cancel"],
  homework: ["GET homework", "POST homework", "POST homework-remove", "GET homework-file", "GET handins", "GET handin-file", "POST handin-mark"],
  questions: ["GET questions", "POST answer", "POST question-remove", "GET question-photo"],
  marks: ["GET quizzes", "GET quiz", "POST quiz", "POST quiz-status", "POST quiz-copy", "POST quiz-remove", "GET picture", "POST picture", "GET marks", "GET mark-sheet", "POST paper", "POST paper-remove", "GET marks.csv"],
  papers: ["GET past-papers", "POST past-paper", "POST past-paper-remove", "GET past-paper-open"],
  announcements: ["GET notices", "POST notice", "POST notice-remove"],
  classes: ["GET schedule", "POST change", "POST change-undo", "GET details", "POST class", "GET links", "POST link", "GET materials", "GET material", "POST material", "POST material-remove"]
};
const PARTS = Object.keys(ACCESS);
// The page itself, who is logged in, and the counts for Home, which leave out what the assistant cannot use
const ANY_STAFF = ["GET /admin", "GET /api/admin/staff.js", "GET /api/admin/waiting"];
const mayUse = (staff, route) => staff.sir || ANY_STAFF.includes(route) || staff.can.some((part) => ACCESS[part]?.includes(route.replace("/api/admin/", "")));

// The text of the site in English and Sinhala: words.js, with the tools in language.js. Read again when a file changes, so a correction needs no restart.
let language = null, readAt = "";
const languageNow = () => {
  const files = ["words.js", "language.js"].map((f) => path.join(PUBLIC, f)), stamp = files.map((f) => fs.statSync(f).mtimeMs).join();
  if (stamp !== readAt) {
    language = vm.runInNewContext(`${files.map((f) => fs.readFileSync(f, "utf8")).join("\n")}\n;({ WORDS, ...Language })`, {}, { timeout: 500 });
    readAt = stamp;
  }
  return language;
};
// A page of the public folder in one language. A text that is not in words.js stays as it is.
export const translatePage = (html, lang, langs = ["en", "si"]) => {
  const { WORDS, say, find } = languageNow();
  const swap = (all) => all.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, text, after) => before + (find(text) ? say(lang, text) : text.split(" | ").map((part) => (find(part) ? say(lang, part) : part)).join(" | ")) + after);
  const words = (part) => part
    // Sentences with a link or bold words in them are one text in words.js
    .replace(/(<(p|li|h1|label)\b[^>]*>)([\s\S]*?)(<\/\2>)/g, (all, open, tag, inside, close) => (inside.includes("<") && Object.hasOwn(WORDS, inside.trim()) ? open + say(lang, inside.trim()) + close : all))
    .replace(/>([^<>]+)</g, (all, text) => `>${swap(text)}<`)
    .replace(/ (placeholder|aria-label|alt|title|content)="([^"]+)"/g, (all, name, text) => ` ${name}="${swap(text).replace(/"/g, "&quot;")}"`);
  // offline.html is kept on the phone once, so it is written in every language the site has
  const both = /<section data-both>([\s\S]*?)<\/section>/, inside = both.exec(html)?.[1];
  return words(html.replace(both, "<section data-both></section>")).replace('<html lang="en">', `<html lang="${lang}">`)
    .replace("<section data-both></section>", () => langs.map((l) => `<section lang="${l}">${translatePage(inside, l)}</section>`).join("\n"));
};
// Changes when any file of the public folder does
const publicVersion = () => {
  const files = fs.readdirSync(PUBLIC, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort();
  return createHash("sha256").update(files.map((f) => { const { size, mtimeMs } = fs.statSync(f); return `${path.relative(PUBLIC, f)} ${size} ${mtimeMs}`; }).join("\n")).digest("hex").slice(0, 16);
};

// A student's name as it is shown: "pawan perera" is Pawan Perera, and "k.a. perera" is K.A. Perera. The saved name stays as it was typed.
export const shownName = (name) => (name ?? "").replace(/(?<=(?:^|[\s(-])(?:\p{L}\.)*(?:\p{L}['’])?)\p{L}/gu, (letter) => letter.toUpperCase());

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp(env, { apiBase, log = console, clock = Date.now, twoLanguages = TWO_LANGUAGES } = {}) {
  const site = (env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const siteHost = URL.canParse(site) ? new URL(site).host : "";
  const key = env.PAYMENTS_LK_SECRET_KEY || "";
  const mode = key.startsWith("sk_live_") ? "live" : "test";
  const lk = key ? new PaymentsLk(key, apiBase ? { apiBase, maxRetries: 0 } : {}) : null;
  const dataDir = dataFolder(env);
  const slipDir = path.join(dataDir, "slips");
  const fileDir = path.join(dataDir, "files"); // sir's PDFs, never inside public
  const pictureDir = path.join(dataDir, "pictures"); // pictures in quiz questions
  const workDir = path.join(dataDir, "work"); // homework, and photos in questions and answers
  for (const dir of [slipDir, fileDir, pictureDir, workDir]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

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
    ${TEACHER_TABLE};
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
    -- Announcements. grades is a list, as in 6,8, and 0 is everyone. An old notice has no title and no list, and is for its one grade. until is the last day it shows.
    CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, text TEXT NOT NULL, until TEXT NOT NULL);
    -- The announcements a student has opened or closed
    CREATE TABLE IF NOT EXISTS notice_reads (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, notice INTEGER NOT NULL REFERENCES notices (id) ON DELETE CASCADE, PRIMARY KEY (student, notice)
    );
    -- Recordings. Each has a url or a file, not both. Older rows of another kind, and their files, stay here and in the backup, but the site does not show them.
    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, url TEXT, file TEXT
    );
    -- starts is when that class started, so two classes on one day stay apart.
    CREATE TABLE IF NOT EXISTS attendance (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, starts INTEGER NOT NULL, joined TEXT NOT NULL,
      PRIMARY KEY (student, grade, starts)
    );
    -- Times are in milliseconds. A draft may still have gaps.
    CREATE TABLE IF NOT EXISTS quizzes (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, title TEXT NOT NULL, opens INTEGER, closes INTEGER, minutes INTEGER, status TEXT NOT NULL
    );
    -- answers is a JSON list. correct is a place in it, or -1 when it is not chosen yet.
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY, quiz INTEGER NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE, place INTEGER NOT NULL, text TEXT NOT NULL,
      answers TEXT NOT NULL, correct INTEGER NOT NULL, marks INTEGER NOT NULL, picture TEXT, explanation TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_quiz ON questions (quiz);
    -- One row is one student's only try. answers is {question: place}. ends never changes after the start.
    CREATE TABLE IF NOT EXISTS attempts (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, quiz INTEGER NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
      started INTEGER NOT NULL, ends INTEGER NOT NULL, answers TEXT NOT NULL, submitted INTEGER, score INTEGER, total INTEGER, PRIMARY KEY (student, quiz)
    );
    CREATE INDEX IF NOT EXISTS by_attempt ON attempts (quiz);
    CREATE TABLE IF NOT EXISTS papers (id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, total REAL NOT NULL);
    -- An empty mark is absent. No row is not marked yet.
    CREATE TABLE IF NOT EXISTS marks (
      paper INTEGER NOT NULL REFERENCES papers (id) ON DELETE CASCADE, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, mark REAL, PRIMARY KEY (paper, student)
    );
    -- file is sir's PDF or picture. due is in milliseconds. late is 1 when work may still come after that.
    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, grade INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, file TEXT, due INTEGER NOT NULL, total REAL NOT NULL, late INTEGER NOT NULL
    );
    -- What one student sent. files is a JSON list of names in data/work. An empty mark is not marked yet.
    CREATE TABLE IF NOT EXISTS handins (
      homework INTEGER NOT NULL REFERENCES homework (id) ON DELETE CASCADE, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
      sent INTEGER NOT NULL, files TEXT NOT NULL, bytes INTEGER NOT NULL, mark REAL, comment TEXT NOT NULL DEFAULT '', PRIMARY KEY (homework, student)
    );
    -- One student at one physical class. how is qr or hand.
    CREATE TABLE IF NOT EXISTS presence (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL, date TEXT NOT NULL, marked TEXT NOT NULL, how TEXT NOT NULL, who TEXT NOT NULL,
      PRIMARY KEY (student, grade, date)
    );
    CREATE INDEX IF NOT EXISTS by_hall ON presence (grade, date);
    -- The random code in a student's QR card. A new card gets a new code and the old one stops working.
    CREATE TABLE IF NOT EXISTS cards (student INTEGER PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE, code TEXT NOT NULL UNIQUE);
    -- The codes of replaced cards, so the scanner can say that a card is an old one
    CREATE TABLE IF NOT EXISTS old_cards (code TEXT PRIMARY KEY, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE);
    -- can is a JSON list of the parts sir has turned on
    CREATE TABLE IF NOT EXISTS assistants (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, password TEXT NOT NULL, can TEXT NOT NULL, active INTEGER NOT NULL);
    -- Who recorded payments, marks and attendance. The student's name is not in what, so it goes when the student is deleted.
    CREATE TABLE IF NOT EXISTS records (
      id INTEGER PRIMARY KEY, time TEXT NOT NULL, who TEXT NOT NULL, kind TEXT NOT NULL, what TEXT NOT NULL, student INTEGER REFERENCES students (id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS by_recorded ON records (student);
    CREATE INDEX IF NOT EXISTS by_sender ON handins (student);
    -- A student's question to sir. shared is the question as the whole grade sees it, or empty when it is not shared.
    CREATE TABLE IF NOT EXISTS asks (
      id INTEGER PRIMARY KEY, created INTEGER NOT NULL, student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, grade INTEGER NOT NULL,
      text TEXT NOT NULL, photo TEXT, bytes INTEGER NOT NULL, answer TEXT, picture TEXT, answered INTEGER, shared TEXT
    );
    -- A past paper to download ("papers" above are the class tests). grades and lessons are JSON lists. The paper is a file or a url, and so is the
    -- marking scheme, if there is one. scheme_from is the first day students see it, or empty. enrolled is 1 when only students of those grades see the paper.
    CREATE TABLE IF NOT EXISTS past_papers (
      id INTEGER PRIMARY KEY, created TEXT NOT NULL, title TEXT NOT NULL, year INTEGER NOT NULL, term TEXT NOT NULL, grades TEXT NOT NULL, lessons TEXT NOT NULL,
      file TEXT, url TEXT, scheme_file TEXT, scheme_url TEXT, scheme_from TEXT NOT NULL, enrolled INTEGER NOT NULL
    );
    -- What sir added to a student's report for one month. The numbers in it are read fresh each time. The family sees it only when ready is 1.
    CREATE TABLE IF NOT EXISTS reports (
      student INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE, month TEXT NOT NULL, comment TEXT NOT NULL, ready INTEGER NOT NULL, PRIMARY KEY (student, month)
    );
    -- A student's photo for the profile, in the database so the backup has it. name changes with each new photo. It goes with the student.
    CREATE TABLE IF NOT EXISTS student_photos (student INTEGER PRIMARY KEY REFERENCES students (id) ON DELETE CASCADE, name TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL);
    -- Photo albums on Our Students. place is the order sir chose. Visitors see an album only when shown is 1.
    CREATE TABLE IF NOT EXISTS albums (id INTEGER PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, place INTEGER NOT NULL, shown INTEGER NOT NULL);
    -- The photos of the website pages. Sir's own photo has no album. small is the same photo for the lists.
    CREATE TABLE IF NOT EXISTS web_photos (
      id INTEGER PRIMARY KEY, album INTEGER REFERENCES albums (id) ON DELETE CASCADE, name TEXT NOT NULL UNIQUE, place INTEGER NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, small BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_album ON web_photos (album, place);
    CREATE INDEX IF NOT EXISTS by_asker ON asks (student);
    CREATE INDEX IF NOT EXISTS by_marked ON marks (student);
    CREATE INDEX IF NOT EXISTS by_class ON attendance (grade, starts);
    CREATE INDEX IF NOT EXISTS by_month ON orders (month, grade);
    CREATE INDEX IF NOT EXISTS by_student ON orders (student);`);
  // day is when cash was given, and who is who recorded the cash or checked the slip
  for (const name of ["day", "who"]) if (!db.prepare("SELECT 1 FROM pragma_table_info('orders') WHERE name = ?").get(name)) db.exec(`ALTER TABLE orders ADD COLUMN ${name} TEXT`);
  // The language the family chose on the site, en or si. Empty until they choose one.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('families') WHERE name = 'lang'").get()) db.exec("ALTER TABLE families ADD COLUMN lang TEXT");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('assistants') WHERE name = 'phone'").get()) db.exec("ALTER TABLE assistants ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
  // Sample albums and their photos, from npm run samples:add. Everything sir adds has 0.
  for (const table of ["albums", "web_photos"]) if (!db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = 'sample'").get(table)) db.exec(`ALTER TABLE ${table} ADD COLUMN sample INTEGER NOT NULL DEFAULT 0`);
  const samplesShown = onThisComputer(env);
  // Notices became announcements, with a title, several grades, and their own part for assistants. Assistants who could write notices still can.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('notices') WHERE name = 'title'").get()) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec("ALTER TABLE notices ADD COLUMN title TEXT NOT NULL DEFAULT ''; ALTER TABLE notices ADD COLUMN grades TEXT NOT NULL DEFAULT ''");
      for (const { id, can } of db.prepare("SELECT id, can FROM assistants").all()) {
        const parts = JSON.parse(can);
        if (parts.includes("classes") && !parts.includes("announcements")) db.prepare("UPDATE assistants SET can = ? WHERE id = ?").run(JSON.stringify(PARTS.filter((p) => p === "announcements" || parts.includes(p))), id);
      }
      db.exec("COMMIT");
    } catch (err) { db.exec("ROLLBACK"); throw err; }
  }
  const familyLang = (phone) => (twoLanguages && db.prepare("SELECT lang FROM families WHERE phone = ?").get(phone)?.lang) || "en";
  const find = db.prepare("SELECT * FROM orders WHERE id = ?");
  db.function("shown_name", { deterministic: true }, shownName); // for the lists below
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

  // details.js has the starting values. What sir saved on /admin goes on top: "contact", "settings", "grade 6" and so on, and "why", "results", "place" and "about" from Website pages.
  const saved = db.prepare("SELECT name, value FROM settings");
  const save = (name, value) => db.prepare("INSERT INTO settings VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").run(name, JSON.stringify(value));
  const sirPhoto = db.prepare("SELECT name FROM web_photos WHERE album IS NULL");
  const details = () => {
    const d = vm.runInNewContext(`${fs.readFileSync(env.DETAILS_FILE || path.join(PUBLIC, "details.js"), "utf8")};DETAILS`, {}, { timeout: 500 });
    for (const { name, value } of saved.all()) {
      const grade = /^grade (\d+)$/.exec(name)?.[1];
      if (!grade) Object.assign(d, JSON.parse(value));
      else if (Object.hasOwn(d.classes, grade)) Object.assign(d.classes[grade], JSON.parse(value));
    }
    const own = sirPhoto.get();
    if (own) d.photo = `/api/photo?name=${own.name}`;
    // Sample values for Why Us, from samples.js: only on this computer, and only for what sir has not filled in
    if (d.samples) d.samples = samplesShown ? Object.fromEntries(Object.entries(d.samples).filter(([name]) => !d[name])) : undefined;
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
  const ip = (req) => visitorAddress(req, env);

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
  // 077 123 4567, 77 123 4567, +94 77..., +94 077... and 0094 77... are all the same number
  const phoneOf = (value) => {
    const phone = String(value ?? "").replace(/\D/g, "").replace(/^(?:0094|94|0)?0?(?=\d{9}$)/, "94");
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
    return amount ? languageNow().amount(amount) : "";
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
  // What sir types under Website pages. Every one of these is shown to visitors, and may be left empty.
  const wholeNumber = (value, min, max, message) => {
    const wrote = String(value ?? "").trim();
    if (wrote && (!/^\d{1,6}$/.test(wrote) || Number(wrote) < min || Number(wrote) > max)) throw new Refuse(400, message);
    return wrote && String(Number(wrote));
  };
  const textLines = (value, most, max, label) => {
    if (!Array.isArray(value)) throw new Refuse(400, `Check the ${label}.`);
    const lines = value.map((l) => typed(l, max, label).toWellFormed()).filter(Boolean);
    if (lines.length > most) throw new Refuse(400, `Write up to ${most} ${label}.`);
    return lines;
  };
  const mapOf = (value) => pageLink(value, "map", ["google.com", "google.lk", "goo.gl", "openstreetmap.org"]);
  const webParts = {
    why: (input) => {
      const students = typed(input.students, 12, "number of students"), thisYear = Number(dateOf(clock()).slice(0, 4));
      if (students && !/^\d[\d,]*\+?$/.test(students)) throw new Refuse(400, "Write the number of students with numbers only, for example 500 or 500+.");
      const quote = typed(input.quote, 400, "student's words"), quoteName = typed(input.quoteName, 80, "name under the words");
      if (quoteName && !quote) throw new Refuse(400, "Write what the student said, or leave the name empty.");
      return {
        degree: typed(input.degree, 120, "degree"), university: typed(input.university, 120, "university"), message: typed(input.message ?? "", 300, "message"), students, quote, quoteName, reasons: textLines(input.reasons, 12, 200, "reasons"),
        startYear: wholeNumber(input.startYear, 1950, thisYear, `Write the year teaching started, from 1950 to ${thisYear}.`)
      };
    },
    results: (input) => {
      const thisYear = Number(dateOf(clock()).slice(0, 4));
      if (!Array.isArray(input.results) || input.results.length > 40) throw new Refuse(400, "Add up to 40 results.");
      const results = input.results.map((x) => {
        const n = (name) => wholeNumber(x?.[name], 0, 100_000, "Write the numbers of the results with numbers only."), row = { year: Number(wholeNumber(x?.year, 1980, thisYear, `Write the year of each result, from 1980 to ${thisYear}.`)), exam: typed(x?.exam, 60, "exam name"), sat: n("sat"), a: n("a"), b: n("b"), c: n("c"), note: typed(x?.note, 200, "note of the result") };
        if (!row.year || !row.exam) throw new Refuse(400, "Write the year and the exam of each result.");
        if (![row.sat, row.a, row.b, row.c, row.note].some(Boolean)) throw new Refuse(400, `Write at least one number or a note for ${row.exam} ${row.year}.`);
        if (row.sat && Number(row.a) + Number(row.b) + Number(row.c) > Number(row.sat)) throw new Refuse(400, `Check ${row.exam} ${row.year}. There are more passes than students.`);
        return row;
      });
      return { results: results.sort((a, b) => b.year - a.year) };
    },
    place: (input) => {
      const place = typed(input.place, 200, "place"), placeMap = mapOf(input.placeMap);
      if (placeMap && !place) throw new Refuse(400, "Write the place too, not only the map link.");
      return { place, placeMap };
    },
    about: (input) => {
      const d = details(), grade = gradeOf(input.grade, d), map = mapOf(input.map), hall = d.classes[grade].hall;
      if (map && (!hall || hall === "none")) throw new Refuse(400, "This grade has no physical class yet, so it needs no map.");
      return { about: { ...d.about, [grade]: { lessons: textLines(input.lessons, 60, 100, "lessons"), map } } };
    }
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

  const matches = async (password, stored) => same(await hash(password, stored.split(":")[0]), stored);
  // The number counts however it is written: 077..., 94 77..., +94 77... or 77...
  const isOwnNumber = (value, phone) => /^[\d\s+()-]+$/.test(value) && value.replace(/\D/g, "").replace(/^(00)?94(?=\d{9}$)|^0(?=\d{9}$)/, "") === phone.slice(2);
  // Only for a new password. Logging in never checks these rules, so older passwords keep working.
  const passwordOf = (value, phone) => {
    if (typeof value !== "string" || value.length < STUDENT_MIN) throw new Refuse(400, `Use a password with ${STUDENT_MIN} letters or numbers, or more.`);
    if (value.length > 100) throw new Refuse(400, "Use a password with 100 letters or numbers, or less.");
    if (isOwnNumber(value, phone)) throw new Refuse(400, "Do not use your phone number as the password.");
    if (isEasy(value)) throw new Refuse(400, "That password is too easy to guess. Pick another one.");
    return value;
  };
  const nobody = `${"0".repeat(32)}:${"0".repeat(64)}`;

  // Logging in gives the browser a random code. Only its fingerprint is kept here.
  const print = (token) => createHash("sha256").update(token).digest("hex");
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${site.startsWith("https:") ? "; Secure" : ""}`;
  const codeIn = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([0-9a-f]{64})`).exec(req.headers.cookie || "")?.[1] || "";
  // The teacher's logins are kept apart from the students', and only in memory: a restart, and so a new ADMIN_PASSWORD, ends them.
  // Each one also remembers which password it was made with, so a new password ends all older logins at once.
  const teachers = new Map();
  const ownLogin = db.prepare("SELECT name, password FROM teacher");
  const teacherName = () => ownLogin.get()?.name || "sir";
  const teacherKey = () => ownLogin.get()?.password || "";
  // Who is using the admin page: sir, or an assistant with the parts sir turned on. An assistant is read from the database
  // each time, so turning them off or taking a part away works at once.
  const activeAssistant = db.prepare("SELECT * FROM assistants WHERE id = ? AND active = 1");
  const staffOf = (req) => {
    const t = teachers.get(print(codeIn(req, "teacher")));
    if (!t || t.until <= clock()) return null;
    if (!t.assistant) return t.key === teacherKey() ? { id: 0, name: "Sir", sir: true, can: PARTS } : null;
    const a = activeAssistant.get(t.assistant);
    return a && a.password === t.key ? { id: a.id, name: a.name, sir: false, can: JSON.parse(a.can) } : null;
  };
  const isTeacher = (req) => staffOf(req)?.sir === true;
  const endAssistant = (id) => { for (const [k, t] of teachers) if (t.assistant === id) teachers.delete(k); };
  // Adds a line to "Who recorded what"
  const record = (req, kind, what, student = null) => {
    const staff = staffOf(req);
    if (!staff) throw new Refuse(401, "Log in again.");
    db.prepare("INSERT INTO records (time, who, kind, what, student) VALUES (?, ?, ?, ?, ?)").run(now(), staff.name, kind, what, student);
  };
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
  const startStaff = (req, assistant, key) => {
    endLogins(req);
    for (const [k, t] of teachers) if (t.until <= clock() || (!t.assistant && t.key !== teacherKey())) teachers.delete(k);
    const token = randomBytes(32).toString("hex");
    teachers.set(print(token), { until: clock() + TEACHER_HOURS * 3_600_000, key, assistant });
    return token;
  };
  const startTeacher = (req) => {
    const token = startStaff(req, 0, teacherKey());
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
  // The language of this browser, from its cookie
  const chosenLang = (req) => (twoLanguages && /(?:^|;\s*)lang=(en|si)(?:;|$)/.exec(req.headers.cookie || "")?.[1]) || "";
  const langCookie = (lang) => cookie("lang", lang, 365 * 86_400);
  // After logging in: the language of this browser goes with the account, or a new phone gets the language of the account
  const keepLang = (req, family, headers) => {
    if (!twoLanguages) return headers;
    const lang = chosenLang(req), old = db.prepare("SELECT lang FROM families WHERE id = ?").get(family).lang;
    if (lang) db.prepare("UPDATE families SET lang = ? WHERE id = ?").run(lang, family);
    else if (old) headers["Set-Cookie"].push(langCookie(old));
    return headers;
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
  // Any student, for sir's page only
  const person = (id) => {
    const s = db.prepare("SELECT * FROM people WHERE id = ?").get(Number(id) || 0);
    if (!s) throw new Refuse(404, "We could not find that student.");
    return s;
  };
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
    if (origin && (!URL.canParse(origin) || ![req.headers.host, siteHost].includes(new URL(origin).host))) throw new Refuse(403, "Not allowed.");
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
    // A cancelled date is over too when sir has changed the weekday since
    const changes = all.filter((x) => (x.day ? moved.some((m) => m.date === x.date) : x.date >= dateOf(t) && new Date(x.date).getUTCDay() === day));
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

  // The grade beside a student's name: the one with the next class, or the lowest while no class time is set. 0 without a class.
  const nextGrade = (d, s) => gradesOf.all(s.id).map(({ grade }) => ({ grade, at: lesson(d, s, grade)?.startsAt ?? Infinity })).sort((a, b) => (a.at === b.at ? a.grade - b.grade : a.at - b.at))[0]?.grade || 0;

  const materialsOf = db.prepare("SELECT id, kind, title, file IS NOT NULL AS pdf FROM materials WHERE grade = ? AND kind = 'recording' ORDER BY id DESC");
  const material = (url) => {
    const m = db.prepare("SELECT * FROM materials WHERE id = ? AND kind = 'recording'").get(Number(url.searchParams.get("id")) || 0);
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

  // Text that may have several lines
  const lines = (value, max, label) => {
    const clean = typeof value === "string" ? value.toWellFormed().replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : null;
    if (clean === null || clean.length > max) throw new Refuse(400, `Check the ${label}. It is missing or too long.`);
    return clean;
  };
  // Announcements. One without a last day shows until it is deleted.
  const ALWAYS = "9999-12-31";
  const noticeGrades = (n) => (n.grades || String(n.grade)).split(",").map(Number);
  // What one student may see, newest first. grades has only the student's own, and is empty when it is for everyone.
  const noticesFor = (s) => {
    const own = gradesOf.all(s.id).map((g) => g.grade);
    return db.prepare("SELECT n.*, r.student IS NOT NULL AS read FROM notices n LEFT JOIN notice_reads r ON r.notice = n.id AND r.student = ? WHERE n.until >= ? ORDER BY n.id DESC").all(s.id, dateOf(clock())).flatMap((n) => {
      const all = noticeGrades(n), grades = all.filter((g) => own.includes(g));
      return all.includes(0) || grades.length ? [{ id: n.id, title: n.title, text: n.text, date: dateOf(Date.parse(n.created)), grades: all.includes(0) ? [] : grades, read: Boolean(n.read) }] : [];
    });
  };
  // Several changes that must all happen or none
  const together = (work) => {
    db.exec("BEGIN");
    try { const value = work(); db.exec("COMMIT"); return value; } catch (e) { db.exec("ROLLBACK"); throw e; }
  };

  // Quizzes
  const quizOf = db.prepare("SELECT * FROM quizzes WHERE id = ?");
  const questionRows = db.prepare("SELECT * FROM questions WHERE quiz = ? ORDER BY place");
  const questionsOf = (quiz) => questionRows.all(quiz).map((q) => ({ ...q, answers: JSON.parse(q.answers) }));
  const attemptOf = db.prepare("SELECT * FROM attempts WHERE student = ? AND quiz = ?");
  const hasStarted = db.prepare("SELECT 1 FROM attempts WHERE quiz = ?");
  const isClosed = (quiz) => quiz.status === "published" && clock() >= quiz.closes;
  // Marks a try and closes it. Only the server knows the correct answers.
  const finish = (a, when) => {
    const all = questionsOf(a.quiz), given = JSON.parse(a.answers);
    const score = all.reduce((n, q) => n + (given[q.id] === q.correct ? q.marks : 0), 0);
    db.prepare("UPDATE attempts SET submitted = ?, score = ?, total = ? WHERE student = ? AND quiz = ? AND submitted IS NULL").run(when, score, all.reduce((n, q) => n + q.marks, 0), a.student, a.quiz);
  };
  // Time is up for these, even if the student's page was closed. Run before anything reads tries or marks.
  const late = db.prepare("SELECT * FROM attempts WHERE submitted IS NULL AND ends <= ?");
  const finishLate = () => { for (const a of late.all(clock())) finish(a, a.ends); };
  // Adds the answers from the browser to the saved ones
  const keepAnswers = (a, given) => {
    if (given === undefined) return a;
    if (!given || typeof given !== "object" || Array.isArray(given)) throw new Refuse(400, "That answer did not arrive properly.");
    const all = questionsOf(a.quiz), answers = JSON.parse(a.answers);
    for (const [id, place] of Object.entries(given)) {
      const q = all.find((x) => String(x.id) === id);
      if (!q || !(place === null || (Number.isInteger(place) && place >= 0 && place < q.answers.length))) throw new Refuse(400, "That answer is not in this quiz.");
      if (place === null) delete answers[id]; else answers[id] = place;
    }
    const kept = JSON.stringify(answers);
    db.prepare("UPDATE attempts SET answers = ? WHERE student = ? AND quiz = ? AND submitted IS NULL").run(kept, a.student, a.quiz);
    return { ...a, answers: kept };
  };
  // A student may open a published quiz of their own grade, or one they have already started
  const quizFor = (s, id) => {
    finishLate();
    const quiz = quizOf.get(Number(id) || 0);
    if (quiz?.status !== "published") throw new Refuse(404, "We could not find that quiz.");
    const attempt = attemptOf.get(s.id, quiz.id);
    if (!attempt && !gradesOf.all(s.id).some((g) => g.grade === quiz.grade)) throw new Refuse(403, "Enrol in that class first.");
    return { quiz, attempt };
  };
  const quizState = (quiz, a) => (a ? (a.submitted === null ? "going" : "done") : clock() < quiz.opens ? "soon" : clock() < quiz.closes ? "open" : "missed");
  const quizFacts = (quiz, a) => {
    const { count, total } = db.prepare("SELECT COUNT(*) AS count, SUM(marks) AS total FROM questions WHERE quiz = ?").get(quiz.id);
    return { id: quiz.id, grade: quiz.grade, title: quiz.title, opens: quiz.opens, closes: quiz.closes, minutes: quiz.minutes, count, total, state: quizState(quiz, a), closed: isClosed(quiz), ...(a && a.submitted !== null ? { score: a.score, total: a.total } : {}) };
  };
  // What the browser gets. Questions only during the try. Correct answers and explanations only after the quiz has closed.
  const quizPage = (s, quiz) => {
    const a = attemptOf.get(s.id, quiz.id), facts = quizFacts(quiz, a), page = { now: clock(), student: { id: s.id, name: shownName(s.name) }, quiz: facts };
    if (facts.state === "going") {
      return { ...page, ends: a.ends, answers: JSON.parse(a.answers), questions: questionsOf(quiz.id).map((q) => ({ id: q.id, text: q.text, answers: q.answers, marks: q.marks, picture: Boolean(q.picture) })) };
    }
    if (!facts.closed) return page;
    return { ...page, answers: a ? JSON.parse(a.answers) : {}, questions: questionsOf(quiz.id).map((q) => ({ id: q.id, text: q.text, answers: q.answers, marks: q.marks, picture: Boolean(q.picture), correct: q.correct, explanation: q.explanation })) };
  };
  // The quizzes on a student's page: coming, open, and closed in the last two weeks
  const quizzesFor = (s, grade) => db.prepare("SELECT * FROM quizzes WHERE grade = ? AND status = 'published' AND closes > ? ORDER BY opens DESC").all(grade, clock() - 14 * DAY).map((quiz) => quizFacts(quiz, attemptOf.get(s.id, quiz.id)));

  // "2027-01-31T16:00" in Sri Lanka time
  const timeOf = (value, label) => {
    if (value === "" || value === null || value === undefined) return null;
    const [, date, time] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)$/.exec(value) || [];
    if (!realDate(date) || !time24(time)) throw new Refuse(400, `Check the ${label} date and time.`);
    return at(date, minutesOf(time));
  };
  const timeField = (ms) => (ms === null ? "" : new Date(ms + LOCAL).toISOString().slice(0, 16));
  const pictureName = /^[0-9a-f]{32}\.(jpg|png)$/;
  // Cleans what sir typed. A draft may have gaps. whole() finds them before the quiz is published.
  const quizFrom = (input) => {
    const title = typed(input.title, 100, "title").toWellFormed();
    if (!title) throw new Refuse(400, "Write a title.");
    const opens = timeOf(input.opens, "opening"), closes = timeOf(input.closes, "closing"), minutes = input.minutes === "" || input.minutes === null ? null : input.minutes;
    if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 300)) throw new Refuse(400, "Write the time limit in minutes, from 1 to 300.");
    if (!Array.isArray(input.questions) || input.questions.length > 60) throw new Refuse(400, "A quiz can have up to 60 questions.");
    const questions = input.questions.map((q, i) => {
      const n = `question ${i + 1}`;
      if (!q || !Array.isArray(q.answers) || q.answers.length > 5) throw new Refuse(400, `Give ${n} 2 to 5 answers.`);
      const answers = q.answers.map((a) => typed(a, 200, `answers of ${n}`).toWellFormed());
      if (!Number.isInteger(q.marks) || q.marks < 1 || q.marks > 100) throw new Refuse(400, `Write the marks for ${n}, from 1 to 100.`);
      if (!Number.isInteger(q.correct) || q.correct < -1 || q.correct >= answers.length) throw new Refuse(400, `Choose the correct answer for ${n}.`);
      const picture = q.picture || null;
      if (picture !== null && !(typeof picture === "string" && pictureName.test(picture) && fs.existsSync(path.join(pictureDir, picture)))) throw new Refuse(400, `Add the picture for ${n} again.`);
      return { text: lines(q.text, 1000, n), answers, correct: q.correct, marks: q.marks, picture, explanation: lines(q.explanation ?? "", 1000, `explanation of ${n}`) };
    });
    return { grade: gradeOf(input.grade), title, opens, closes, minutes, questions };
  };
  const whole = (quiz) => {
    if (quiz.opens === null || quiz.closes === null) throw new Refuse(400, "Choose when the quiz opens and closes.");
    if (quiz.closes <= quiz.opens) throw new Refuse(400, "The quiz must close after it opens.");
    if (quiz.closes <= clock()) throw new Refuse(400, "The closing time has already passed. Pick a later one.");
    if (quiz.minutes === null) throw new Refuse(400, "Write the time limit in minutes.");
    if (!quiz.questions.length) throw new Refuse(400, "Add at least one question.");
    quiz.questions.forEach((q, i) => {
      if (!q.text && !q.picture) throw new Refuse(400, `Write question ${i + 1}, or add a picture.`);
      if (q.answers.length < 2 || q.answers.some((a) => !a)) throw new Refuse(400, `Give question ${i + 1} 2 to 5 answers, with none empty.`);
      if (new Set(q.answers).size < q.answers.length) throw new Refuse(400, `Question ${i + 1} has the same answer twice.`);
      if (q.correct < 0) throw new Refuse(400, `Choose the correct answer for question ${i + 1}.`);
    });
  };
  const storeQuestions = (quiz, questions) => {
    db.prepare("DELETE FROM questions WHERE quiz = ?").run(quiz);
    const add = db.prepare("INSERT INTO questions (quiz, place, text, answers, correct, marks, picture, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    questions.forEach((q, i) => add.run(quiz, i, q.text, JSON.stringify(q.answers), q.correct, q.marks, q.picture, q.explanation));
  };
  const plainQuestions = (quiz) => questionsOf(quiz).map(({ text, answers, correct, marks, picture, explanation }) => ({ text, answers, correct, marks, picture, explanation }));
  const newQuiz = (q) => together(() => {
    const id = Number(db.prepare("INSERT INTO quizzes (created, grade, title, opens, closes, minutes, status) VALUES (?, ?, ?, ?, ?, ?, 'draft')").run(now(), q.grade, q.title, q.opens, q.closes, q.minutes).lastInsertRowid);
    storeQuestions(id, q.questions);
    return id;
  });
  const teacherQuiz = (id) => {
    finishLate();
    const quiz = quizOf.get(Number(id) || 0);
    if (!quiz) throw new Refuse(404, "We could not find that quiz.");
    return quiz;
  };
  // Pictures no question uses any more. A day old, so one just added to an unsaved quiz stays.
  const sweepPictures = () => {
    const used = new Set(db.prepare("SELECT picture FROM questions WHERE picture IS NOT NULL").all().map((q) => q.picture));
    for (const name of fs.readdirSync(pictureDir)) {
      const full = path.join(pictureDir, name);
      if (!used.has(name) && fs.statSync(full).mtimeMs < Date.now() - DAY) fs.rmSync(full, { force: true });
    }
  };
  // Looks inside the file. The size in pixels is read too, so a tiny file cannot unpack into a huge picture.
  const pictureFacts = (b) => {
    const wrong = new Refuse(400, "Add the picture as a JPG or PNG.");
    let width = 0, height = 0, type;
    if (b.length > 45 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.toString("latin1", 12, 16) === "IHDR") {
      [type, width, height] = ["png", b.readUInt32BE(16), b.readUInt32BE(20)];
    } else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      type = "jpg";
      for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
        const mark = b[i + 1];
        if (mark === 0xff) { i++; continue; }
        if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) { [height, width] = [b.readUInt16BE(i + 5), b.readUInt16BE(i + 7)]; break; }
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
    if (!type || !width || !height) throw wrong;
    if (width > 5000 || height > 5000) throw new Refuse(400, "That picture is too big. Use one under 5000 pixels wide and high.");
    return { type, width, height };
  };
  const pictureType = (b) => pictureFacts(b).type;
  const sendPicture = (res, name) => {
    if (!pictureName.test(name || "")) throw new Refuse(404, "There is no picture.");
    privateFile(res, path.join(pictureDir, name), name.endsWith("png") ? "image/png" : "image/jpeg", `picture${path.extname(name)}`);
  };

  // Homework and questions. Photos are checked and rebuilt here from only the parts that make the picture,
  // so the place, camera and time a phone writes inside a photo are never kept, whatever the browser sent.
  const notPhoto = () => new Refuse(400, "One of the photos did not arrive properly. Add it again as a JPG or PNG.");
  const cleanJpg = (b) => {
    const out = [b.subarray(0, 2)];
    let i = 2, frames = 0, scans = 0;
    while (i + 2 <= b.length) {
      if (b[i] !== 0xff) throw notPhoto();
      const mark = b[i + 1];
      if (mark === 0xff) { i++; continue; }
      if (mark === 0xd9) { // the end. Some phones put a second photo or a video after it.
        if (frames !== 1 || !scans) throw notPhoto();
        return Buffer.concat([...out, b.subarray(i, i + 2)]);
      }
      if (i + 4 > b.length) throw notPhoto();
      const size = b.readUInt16BE(i + 2), end = i + 2 + size, frame = mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark);
      if (size < 2 || end > b.length) throw notPhoto();
      if (frame) frames++;
      // 0xee from Adobe says how the colours are written. It has a fixed size, so nothing else fits in it.
      const colours = mark === 0xee && size === 14 && b.toString("latin1", i + 4, i + 9) === "Adobe";
      if (frame || colours || [0xc4, 0xcc, 0xda, 0xdb, 0xdd].includes(mark)) out.push(b.subarray(i, end));
      i = end;
      if (mark !== 0xda) continue;
      scans++;
      // The picture itself, up to the next mark
      for (i = b.indexOf(0xff, end); i >= 0 && (b[i + 1] === 0 || (b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7)); i = b.indexOf(0xff, i + 2));
      if (i < 0) throw notPhoto();
      out.push(b.subarray(end, i));
    }
    throw notPhoto();
  };
  const cleanPng = (b) => {
    const out = [b.subarray(0, 8)];
    let data = false;
    for (let i = 8; i + 12 <= b.length;) {
      const end = i + 12 + b.readUInt32BE(i), name = b.toString("latin1", i + 4, i + 8);
      if (end > b.length) break;
      if (["IHDR", "PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "IDAT", "IEND"].includes(name)) out.push(b.subarray(i, end));
      if (name === "IDAT") data = true;
      if (name === "IEND" && data) return Buffer.concat(out);
      i = end;
    }
    throw notPhoto();
  };
  const bytesOf = (value) => Buffer.from(typeof value === "string" ? value : "", "base64");
  const photoFrom = (value) => {
    const b = bytesOf(value);
    if (b.length > PICTURE_LIMIT) throw new Refuse(413, "One of the photos is too big. Use one under 2 MB.");
    const type = pictureType(b);
    return { type, data: type === "png" ? cleanPng(b) : cleanJpg(b) };
  };
  // A student's photo. Only that family gets it, and sir and assistants with attendance. The browser cuts it out and makes it small, and that is checked here.
  const portraitOf = db.prepare("SELECT name FROM student_photos WHERE student = ?");
  const portraitName = (id) => portraitOf.get(id)?.name || "";
  const portraitFrom = (value) => {
    const b = bytesOf(value), { width, height } = pictureFacts(b);
    if (b.length > PORTRAIT_LIMIT || width !== height || width > PORTRAIT_SIDE) throw new Refuse(400, "That photo is not the right size. Choose it again.");
    return photoFrom(value);
  };
  const sendPortrait = (res, id) => {
    const p = db.prepare("SELECT type, data FROM student_photos WHERE student = ?").get(id);
    if (!p) throw new Refuse(404, "There is no picture.");
    res.writeHead(200, { "Content-Type": TYPES[`.${p.type}`], "Cache-Control": "no-store" });
    res.end(Buffer.from(p.data));
  };
  const dropPortrait = (id) => db.prepare("DELETE FROM student_photos WHERE student = ?").run(id);
  // Photos of the website pages. name is random, and it is the only way to reach a photo.
  const album = (id) => {
    const a = db.prepare("SELECT * FROM albums WHERE id = ?").get(Number(id) || 0);
    if (!a) throw new Refuse(404, "We could not find that album.");
    return a;
  };
  const photosOf = db.prepare("SELECT id, name FROM web_photos WHERE album = ? ORDER BY place, id");
  const albums = () => db.prepare("SELECT * FROM albums ORDER BY place, id DESC").all().map((a) => ({ id: a.id, title: a.title, date: a.date, shown: Boolean(a.shown), sample: Boolean(a.sample), photos: photosOf.all(a.id) }));
  const pdfFrom = (value) => {
    const data = bytesOf(value);
    if (data.length > PDF_LIMIT) throw new Refuse(413, "That file is too big. Use one under 10 MB.");
    if (data.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Refuse(400, "That file is not a PDF.");
    return { type: "pdf", data };
  };
  // photos is a list and pdf is one file: one of the two, or neither
  const filesFrom = (input, most) => {
    const photos = input.photos ?? [];
    if (!Array.isArray(photos) || photos.length > most) throw new Refuse(400, most === 1 ? "Add one photo only." : `Add up to ${most} photos.`);
    if (photos.length && input.pdf) throw new Refuse(400, "Add photos or a PDF, not both.");
    return input.pdf ? [pdfFrom(input.pdf)] : photos.map(photoFrom);
  };
  const dropFiles = (names, dir = workDir) => {
    for (const name of names) {
      if (!name) continue;
      try { fs.rmSync(path.join(dir, name), { force: true }); } catch (e) { log.error(`Could not delete data/${path.basename(dir)}/${name}: ${e.code}`); }
    }
  };
  // Writes the files, then runs save(names). If anything fails, no file is left behind.
  const keepFiles = (files, save, dir = workDir) => {
    const names = files.map((f) => `${randomBytes(16).toString("hex")}.${f.type}`);
    try {
      files.forEach((f, i) => fs.writeFileSync(path.join(dir, names[i]), f.data, { mode: 0o600 }));
      return save(names);
    } catch (e) { dropFiles(names, dir); throw e; }
  };
  const sendWork = (res, name, title) => {
    const type = /^[0-9a-f]{32}\.(jpg|png|pdf)$/.exec(name || "")?.[1];
    if (!type) throw new Refuse(404, "There is no file.");
    privateFile(res, path.join(workDir, name), { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" }[type], `${title}.${type}`);
  };
  const sizeOf = (files) => files.reduce((n, f) => n + f.data.length, 0);
  const spaceUsed = db.prepare("SELECT (SELECT COALESCE(SUM(bytes), 0) FROM handins WHERE student = ?) + (SELECT COALESCE(SUM(bytes), 0) FROM asks WHERE student = ?) AS n");
  const checkSpace = (s, files, replaced = 0) => {
    if (sizeOf(files) && spaceUsed.get(s.id, s.id).n - replaced + sizeOf(files) > STUDENT_SPACE) throw new Refuse(413, "This student has no space left for photos and files. Ask sir on WhatsApp.");
  };
  // Runs before a big upload is read, so a stranger or a very busy account cannot fill the memory
  const uploadLimit = (req) => limit(`upload ${student(req).family}`, 60, 60);

  const isIn = (s, grade) => gradesOf.all(s.id).some((g) => g.grade === grade);
  const homeworkOf = db.prepare("SELECT * FROM homework WHERE id = ?");
  const handinRow = db.prepare("SELECT * FROM handins WHERE homework = ? AND student = ?");
  const handinOf = (homework, id) => { const w = handinRow.get(homework, id); return w && { ...w, files: JSON.parse(w.files) }; };
  const teacherHomework = (id) => {
    const h = homeworkOf.get(Number(id) || 0);
    if (!h) throw new Refuse(404, "We could not find that homework.");
    return h;
  };
  // A student may open homework of their own grade, or homework they have already sent
  const homeworkFor = (s, id) => {
    const h = teacherHomework(id), w = handinOf(h.id, s.id);
    if (!w && !isIn(s, h.grade)) throw new Refuse(403, "Enrol in that class first.");
    return { h, w };
  };
  // Until the due time work can be sent and replaced. After it, only work that never came, once, and only if sir allows late work.
  const maySend = (s, h, w, t) => isIn(s, h.grade) && (t < h.due || (Boolean(h.late) && !w));
  const homeworkFacts = (s, h, w) => ({
    id: h.id, grade: h.grade, title: h.title, due: h.due, total: h.total, over: clock() >= h.due, canSend: maySend(s, h, w, clock()),
    state: !w ? "none" : w.mark === null ? "sent" : "marked", ...(w ? { sent: w.sent, late: w.sent >= h.due, mark: w.mark } : {})
  });
  const homeworkPage = (s, { h, w }) => ({
    now: clock(), student: { id: s.id, name: shownName(s.name) },
    homework: { ...homeworkFacts(s, h, w), text: h.text, file: h.file && (h.file.endsWith("pdf") ? "pdf" : "picture"), lateAllowed: Boolean(h.late), files: w ? w.files.map((f) => (f.endsWith("pdf") ? "pdf" : "photo")) : [], comment: w?.mark == null ? "" : w.comment }
  });
  // On a student's page: due in the last two weeks or later, and older work that can still be sent late
  const homeworkList = (s, grade) => db.prepare("SELECT * FROM homework WHERE grade = ? AND (due > ? OR late = 1) ORDER BY due DESC").all(grade, clock() - 14 * DAY)
    .map((h) => homeworkFacts(s, h, handinOf(h.id, s.id))).filter((h) => h.canSend || h.due > clock() - 14 * DAY);
  const decimal = (v, min, max) => typeof v === "number" && v >= min && v <= max && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  const askOf = (id) => {
    const q = db.prepare("SELECT * FROM asks WHERE id = ?").get(Number(id) || 0);
    if (!q) throw new Refuse(404, "We could not find that question.");
    return q;
  };

  // Marks. A test is a quiz or a paper. Each gives rows of { id, name, phone, mark, state }: mark, absent, none, or later for a student
  // who joined the class after the quiz closed or the homework was due.
  const testOf = (kind, id) => {
    finishLate();
    const t = (kind === "quiz" ? quizOf : kind === "homework" ? homeworkOf : kind === "paper" ? db.prepare("SELECT * FROM papers WHERE id = ?") : { get() {} }).get(Number(id) || 0);
    if (!t || (kind === "quiz" && t.status !== "published")) throw new Refuse(404, "We could not find that test.");
    const list = kind === "quiz"
      ? db.prepare("SELECT p.id, p.name, p.phone, a.score AS mark, a.submitted, (SELECT created FROM enrolments WHERE student = p.id AND grade = ?) AS since FROM people p LEFT JOIN attempts a ON a.student = p.id AND a.quiz = ? WHERE a.quiz IS NOT NULL OR p.id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY p.name COLLATE NOCASE").all(t.grade, t.id, t.grade)
      : kind === "homework"
      ? db.prepare("SELECT p.id, p.name, p.phone, w.mark, w.sent AS submitted, (SELECT created FROM enrolments WHERE student = p.id AND grade = ?) AS since FROM people p LEFT JOIN handins w ON w.student = p.id AND w.homework = ? WHERE w.homework IS NOT NULL OR p.id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY p.name COLLATE NOCASE").all(t.grade, t.id, t.grade)
      : db.prepare("SELECT p.id, p.name, p.phone, m.mark, m.paper FROM people p LEFT JOIN marks m ON m.student = p.id AND m.paper = ? WHERE m.paper IS NOT NULL OR p.id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY p.name COLLATE NOCASE").all(t.id, t.grade);
    const closed = kind === "homework" ? clock() >= t.due : kind === "quiz" && isClosed(t), missed = (x) => (Date.parse(x.since) > (t.due ?? t.closes) ? "later" : "absent");
    const rows = list.map((x) => ({ id: x.id, name: shownName(x.name), phone: x.phone, mark: x.mark, state: x.mark !== null ? "mark" : kind === "paper" ? (x.paper !== null ? "absent" : "none") : closed && x.submitted === null ? missed(x) : "none" }));
    const got = rows.filter((x) => x.state === "mark").map((x) => x.mark);
    const total = kind === "quiz" ? db.prepare("SELECT SUM(marks) AS n FROM questions WHERE quiz = ?").get(t.id).n : t.total;
    return {
      test: { kind, id: t.id, grade: t.grade, name: kind === "paper" ? t.name : t.title, date: kind === "paper" ? t.date : dateOf(kind === "quiz" ? t.opens : t.due), total, count: got.length, absent: rows.filter((x) => x.state === "absent").length, average: got.length ? Math.round((got.reduce((a, b) => a + b, 0) / got.length) * 100) / 100 : null, highest: got.length ? Math.max(...got) : null, lowest: got.length ? Math.min(...got) : null },
      rows
    };
  };
  const testsOf = (grade) => [
    ...db.prepare("SELECT id FROM quizzes WHERE grade = ? AND status = 'published' AND opens <= ?").all(grade, clock()).map((q) => testOf("quiz", q.id)),
    ...db.prepare("SELECT id FROM papers WHERE grade = ?").all(grade).map((p) => testOf("paper", p.id)),
    ...db.prepare("SELECT id FROM homework h WHERE grade = ? AND EXISTS (SELECT 1 FROM handins WHERE homework = h.id AND mark IS NOT NULL)").all(grade).map((h) => testOf("homework", h.id))
  ].sort((a, b) => b.test.date.localeCompare(a.test.date) || b.test.id - a.test.id);

  // Past papers
  const pastPaper = (id) => {
    const p = db.prepare("SELECT * FROM past_papers WHERE id = ?").get(Number(id) || 0);
    if (!p) throw new Refuse(404, "We could not find that paper.");
    return { ...p, grades: JSON.parse(p.grades), lessons: JSON.parse(p.lessons) };
  };
  const pastPapers = () => db.prepare("SELECT id FROM past_papers ORDER BY year DESC, id DESC").all().map((p) => pastPaper(p.id));
  const hasScheme = (p) => Boolean(p.scheme_file || p.scheme_url);
  const schemeOpen = (p) => hasScheme(p) && dateOf(clock()) >= p.scheme_from;
  // s is empty for a visitor who is not logged in
  const maySeePaper = (s, p) => !p.enrolled || Boolean(s && p.grades.some((g) => isIn(s, g)));
  const paperReader = (req, url) => (household(req).chosen ? studentIn(req, url) : null);
  const openPaper = (res, p, scheme) => openMaterial(res, scheme ? { file: p.scheme_file, url: p.scheme_url, title: `${p.title} marking scheme` } : p);
  // { url } or { pdf } from sir's form
  const sourceFrom = (value) => {
    if (!value || typeof value !== "object" || !value.url === !value.pdf) throw new Refuse(400, "Add a link or a PDF, one of them.");
    return value.url ? { url: httpsLink(value.url) } : pdfFrom(value.pdf);
  };

  // paid, review (a slip is waiting), none, or empty when the grade has no price
  const feeState = (student, grade, month, d = details()) => {
    const mine = counted.all(student, mode).filter((o) => o.kind === "fee" && o.grade === grade && o.month === month).map((o) => o.status);
    return mine.includes("paid") ? "paid" : mine.length ? "review" : cents(d.classes[grade]?.price) ? "none" : "";
  };

  // Physical classes. The QR card has a random code and nothing else. It only does something for sir or an assistant who is logged in.
  const cardOf = (student) => {
    db.prepare("INSERT OR IGNORE INTO cards VALUES (?, ?)").run(student, randomBytes(16).toString("base64url"));
    return db.prepare("SELECT code FROM cards WHERE student = ?").get(student).code;
  };
  const cardInfo = (s) => ({ id: s.id, name: shownName(s.name), photo: portraitName(s.id), grades: gradesOf.all(s.id).map((g) => g.grade), code: cardOf(s.id) });
  // Printed cards need the site's real address. On sir's own computer it is empty, and the page uses the address it was opened with.
  const cardSite = /^https?:\/\/(localhost|127\.|\[)/i.test(site) ? "" : site;
  // Also an address inside the house or classroom, such as 192.168.1.5: it opens only on the same Wi-Fi, so sir is told before printing
  const cardLocal = !cardSite || /^https?:\/\/(0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/:.]+(:|$)|[^/:]+\.local(:|$))/i.test(site);
  const hallDate = (value) => {
    const date = realDate(value), today = dateOf(clock());
    if (!date || date > today || date < monthAfter(today.slice(0, 7), -13)) throw new Refuse(400, "Pick the date of the class. It cannot be after today.");
    return date;
  };
  // The class each person is scanning for. It ends after 12 hours, so tomorrow's cards are never marked for today.
  const scanning = new Map();
  const markPresent = (req, s, grade, date, how) => together(() => {
    const { changes } = db.prepare("INSERT OR IGNORE INTO presence VALUES (?, ?, ?, ?, ?, ?)").run(s.id, grade, date, now(), how, staffOf(req)?.name || "");
    if (changes) record(req, "attendance", `Present at the Grade ${grade} class on ${date} (${how === "qr" ? "QR card" : "by hand"})`, s.id);
    return changes > 0;
  });
  const presentCount = (grade, date) => db.prepare("SELECT COUNT(*) AS n FROM presence WHERE grade = ? AND date = ?").get(grade, date).n;
  // Everyone on the list of that class: in the grade now, or marked that day
  const hallSize = (grade, date) => db.prepare("SELECT COUNT(*) AS n FROM students WHERE id IN (SELECT student FROM enrolments WHERE grade = ?) OR id IN (SELECT student FROM presence WHERE grade = ? AND date = ?)").get(grade, grade, date).n;

  // Monthly reports. A month is like 2027-01, by the date in Sri Lanka.
  const monthAfter = (month, add = 1) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + add, 1)).toISOString().slice(0, 7); };
  // From the month the student joined the site up to this one, newest first
  const reportMonths = (s) => {
    const first = dateOf(Date.parse(s.created)).slice(0, 7), list = [dateOf(clock()).slice(0, 7)];
    while (list.at(-1) > first) list.push(monthAfter(list.at(-1), -1));
    return list;
  };
  const readyMonths = (s) => db.prepare("SELECT month FROM reports WHERE student = ? AND ready = 1 ORDER BY month DESC").all(s.id).map((r) => r.month);
  // One student's month. What was missed counts only if the student was in that class by then, and only once it is over.
  const reportOf = (s, month) => {
    finishLate();
    const d = details(), t = clock(), from = at(`${month}-01`, 0), to = at(`${monthAfter(month)}-01`, 0);
    const since = new Map(db.prepare("SELECT grade, created FROM enrolments WHERE student = ?").all(s.id).map((e) => [e.grade, Date.parse(e.created)]));
    const wasIn = (grade, ms) => since.has(grade) && since.get(grade) <= ms;
    // The classes that were held are the ones at least one student joined
    const classes = db.prepare("SELECT grade, starts, MAX(student = ?) AS joined FROM attendance WHERE starts >= ? AND starts < ? GROUP BY grade, starts ORDER BY starts").all(s.id, from, to)
      .filter((c) => c.joined || (wasIn(c.grade, c.starts) && coming(d, c.grade).held[0]?.startsAt !== c.starts)).map((c) => ({ grade: c.grade, date: dateOf(c.starts), joined: Boolean(c.joined) }));
    // The same for physical classes. Today's is not missed yet, because sir may still be marking it.
    const physical = db.prepare("SELECT grade, date, MAX(student = ?) AS joined FROM presence WHERE substr(date, 1, 7) = ? GROUP BY grade, date ORDER BY date").all(s.id, month)
      .filter((c) => c.joined || (wasIn(c.grade, at(c.date, 0)) && c.date < dateOf(t))).map((c) => ({ ...c, joined: Boolean(c.joined) }));
    const quizzes = db.prepare("SELECT q.grade, q.title AS name, q.closes, a.submitted, a.score AS mark, a.total FROM quizzes q LEFT JOIN attempts a ON a.quiz = q.id AND a.student = ? WHERE q.status = 'published' AND COALESCE(a.submitted, q.closes) >= ? AND COALESCE(a.submitted, q.closes) < ?").all(s.id, from, to)
      .filter((q) => q.submitted !== null || (q.closes <= t && wasIn(q.grade, q.closes))).map(({ closes, submitted, ...q }) => ({ kind: "quiz", ...q, date: dateOf(submitted ?? closes) }));
    const papers = db.prepare("SELECT 'paper' AS kind, p.grade, p.name, m.mark, p.total, p.date FROM marks m JOIN papers p ON p.id = m.paper WHERE m.student = ? AND substr(p.date, 1, 7) = ?").all(s.id, month);
    const homework = db.prepare("SELECT h.grade, h.title AS name, h.due, h.total, w.sent, w.mark FROM homework h LEFT JOIN handins w ON w.homework = h.id AND w.student = ? WHERE h.due >= ? AND h.due < ? ORDER BY h.due").all(s.id, from, to)
      .filter((h) => h.sent !== null || (h.due <= t && wasIn(h.grade, h.due))).map(({ due, sent, ...h }) => ({ ...h, date: dateOf(due), state: sent === null ? "missed" : sent >= due ? "late" : "sent" }));
    const payments = Object.keys(d.classes).map(Number).map((grade) => ({ grade, status: feeState(s.id, grade, month, d) })).filter((p) => p.status && (p.status !== "none" || wasIn(p.grade, to - 1)));
    const mine = db.prepare("SELECT comment, ready FROM reports WHERE student = ? AND month = ?").get(s.id, month);
    return {
      student: { id: s.id, name: shownName(s.name) }, month, until: dateOf(Math.min(t, to - 1)),
      grades: [...new Set([...classes, ...physical, ...quizzes, ...papers, ...homework, ...payments].map((x) => x.grade).concat([...since.keys()].filter((g) => wasIn(g, to - 1))))].sort((a, b) => a - b),
      classes, physical, marks: [...quizzes, ...papers].sort((a, b) => a.date.localeCompare(b.date)), homework, payments, comment: mine?.comment || "", ready: Boolean(mine?.ready)
    };
  };

  // Every mark of a student, for the Marks page and the average on the profile
  const marksOf = (s) => {
    finishLate();
    const quizzes = db.prepare("SELECT 'quiz' AS kind, q.id, q.grade, q.title AS name, a.submitted, a.score AS mark, a.total FROM attempts a JOIN quizzes q ON q.id = a.quiz WHERE a.student = ? AND a.submitted IS NOT NULL AND q.status = 'published'").all(s.id).map(({ submitted, ...q }) => ({ ...q, date: dateOf(submitted) }));
    const papers = db.prepare("SELECT 'paper' AS kind, p.id, p.grade, p.name, p.date, m.mark, p.total FROM marks m JOIN papers p ON p.id = m.paper WHERE m.student = ?").all(s.id);
    const homework = db.prepare("SELECT 'homework' AS kind, h.id, h.grade, h.title AS name, w.sent, w.mark, h.total FROM handins w JOIN homework h ON h.id = w.homework WHERE w.student = ? AND w.mark IS NOT NULL").all(s.id).map(({ sent, ...h }) => ({ ...h, date: dateOf(sent) }));
    return [...quizzes, ...papers, ...homework].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  };

  const orderId = () => { const letters = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; return "AM-" + Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join(""); };
  const money = (c) => `LKR ${languageNow().amount(c)}`;
  // The months cash can be for: a year back and three months ahead, newest first
  const cashMonths = () => Array.from({ length: 16 }, (_, i) => monthAfter(months()[0], 3 - i));
  // The month sir picked on the Students and Not paid screens, or this month. A student who joined after it ended did not owe its fee.
  const feeMonth = (url) => { const asked = url.searchParams.get("month"); return cashMonths().includes(asked) ? asked : months()[0]; };
  const monthEnds = (month) => new Date(at(`${monthAfter(month)}-01`, 0)).toISOString();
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
    if (input.shown !== undefined && input.shown !== price) throw new Refuse(409, method === "bank" ? `The fee is now LKR ${languageNow().amount(price)}. Refresh the page before you pay. If you already sent the old amount, tell sir on WhatsApp.` : `The fee is now LKR ${languageNow().amount(price)}. Refresh the page before you pay.`);
    if (counted.all(s.id, mode).some((o) => o.kind === kind && (kind === "enrol" || (o.grade === grade && o.month === month)))) throw new Refuse(409, "That fee is already paid or being checked.");
    const id = orderId();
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
  const isTeacherPassword = async (password) => { const own = ownLogin.get(); return own ? matches(password, own.password) : same(password, env.ADMIN_PASSWORD || ""); };
  const teacherLogin = async (req, password) => {
    const key = teacherKey();
    if (!key && (env.ADMIN_PASSWORD || "").length < TEACHER_MIN) throw new Refuse(503, `Set ADMIN_PASSWORD (${TEACHER_MIN} letters or more) in .env first, then restart the site.`);
    if (!key && isEasy(env.ADMIN_PASSWORD)) throw new Refuse(503, "ADMIN_PASSWORD in .env is too easy to guess. Pick another one, then restart the site.");
    // Strangers share a count by network. Sir's own browsers each have their own, so nobody else can use it up.
    // A new password starts a new count.
    const device = knownDevice(req), who = `${device ? `device ${device}` : `admin ${ip(req)}`} ${key.slice(-16)}`;
    limit(who, 10, 15);
    if (!(await isTeacherPassword(password)) || key !== teacherKey()) throw new Refuse(401, "The number, user name or password is wrong.");
    hits.delete(who);
    return startTeacher(req);
  };

  // For any user name that is not sir's. The same limit and the same answer, whether the name exists or not.
  const assistantLogin = async (req, user, password) => {
    const who = `name ${ip(req)} ${user.toLowerCase().slice(0, 40)}`;
    limit(who, 10, 15);
    const a = db.prepare("SELECT * FROM assistants WHERE name = ?").get(user), right = await matches(password.slice(0, 100), a?.password || nobody);
    if (!a || !right || activeAssistant.get(a.id)?.password !== a.password) throw new Refuse(401, "The number, user name or password is wrong.");
    hits.delete(who);
    const token = startStaff(req, a.id, a.password);
    return { "Set-Cookie": [cookie("teacher", token, TEACHER_HOURS * 3600), cookie("session", "", 0)] };
  };
  const userName = (value) => {
    const user = typeof value === "string" ? value.trim() : "";
    if (!/^[a-z0-9]{3,30}$/i.test(user)) throw new Refuse(400, "Use 3 to 30 English letters or numbers for the user name, with no spaces.");
    if (/^(0|94|0094)?\d{9}$/.test(user)) throw new Refuse(400, "Do not use a phone number as the user name.");
    return user;
  };

  let reader = null; // the QR reader, made small once
  const routes = {
    // The pages get the details with sir's changes in them, not the file itself.
    "GET /details.js": (req, res) => {
      const d = details(), { place } = languageNow();
      if (d.place) d.place = place(d.place);
      for (const c of Object.values(d.classes)) if (c.hall) c.hall = place(c.hall);
      const script = `const DETAILS = ${JSON.stringify(d)};`;
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(script);
    },
    // Only the texts this page needs: the Sinhala for a Sinhala page, and any corrected English. ?all is for sir's page, which writes to families in both.
    "GET /words.js": (req, res, url) => {
      const { WORDS } = languageNow(), all = twoLanguages && url.searchParams.has("all"), si = chosenLang(req) === "si";
      const script = `const WORDS = ${JSON.stringify(all || si ? WORDS : Object.fromEntries(Object.entries(WORDS).filter(([, v]) => typeof v !== "string")))};`;
      const zip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-cache", Vary: "Cookie, Accept-Encoding", ...(zip ? { "Content-Encoding": "gzip" } : {}) });
      res.end(zip ? gzipSync(script) : script);
    },
    "POST /api/language": async (req, res) => {
      sameSite(req);
      if (!twoLanguages) throw new Refuse(404, "Page not found.");
      const { lang } = await json(req), { chosen } = household(req);
      if (!["en", "si"].includes(lang)) throw new Refuse(400, "Pick English or Sinhala.");
      if (chosen) db.prepare("UPDATE families SET lang = ? WHERE id = ?").run(lang, chosen.family);
      send(res, 200, { ok: true }, { "Set-Cookie": langCookie(lang) });
    },
    // Our Students: the albums sir shows. Anyone can open these. Sample albums show only on this computer, also when a backup with them is put online.
    "GET /api/albums": (req, res) => send(res, 200, { albums: albums().filter((a) => a.shown && a.photos.length && (!a.sample || samplesShown)).map((a) => ({ id: a.id, title: a.title, date: a.date, sample: a.sample, photos: a.photos.map((p) => p.name) })) }),
    // A photo of an album that is not shown opens only for sir. Browsers keep a photo for an hour at most, so one that is taken away is soon gone.
    "GET /api/photo": (req, res, url) => {
      const p = db.prepare(`SELECT p.type, ${url.searchParams.has("small") ? "p.small" : "p.data"} AS data, p.album, a.shown, a.sample FROM web_photos p LEFT JOIN albums a ON a.id = p.album WHERE p.name = ?`).get(url.searchParams.get("name") || ""), open = p && (p.album === null || (p.shown && (!p.sample || samplesShown)));
      if (!p || (!open && !isTeacher(req))) throw new Refuse(404, "There is no picture.");
      res.writeHead(200, { "Content-Type": TYPES[`.${p.type}`], "Cache-Control": open ? "private, max-age=3600" : "no-store" });
      res.end(Buffer.from(p.data));
    },
    // An open page asks if there is a newer one. See app.js and sw.js.
    "GET /api/version": (req, res) => send(res, 200, { version: publicVersion() }),
    "GET /sw.js": (req, res) => {
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-cache" });
      res.end(fs.readFileSync(path.join(PUBLIC, "sw.js"), "utf8").replace("{version}", publicVersion()));
    },
    "GET /api/options": (req, res) => {
      const d = details();
      const open = Object.keys(d.classes).map(Number).filter((g) => cents(d.classes[g].price));
      send(res, 200, { card: Boolean(lk), bank: bankReady(d), test: mode === "test", months: months(), enrolCents: enrolCents(d), grades: open.map((g) => ({ grade: g, cents: cents(d.classes[g].price) })) });
    },

    // Who is logged in, their classes and what they have paid
    "GET /api/me": (req, res, url) => {
      const { all, chosen } = household(req), s = all.find((x) => x.id === Number(url.searchParams.get("student"))) || chosen;
      if (!s) return send(res, 200, { student: null, teacher: Boolean(staffOf(req)) });
      finishLate();
      const d = details(), grades = gradesOf.all(s.id).map((g) => g.grade);
      const each = (make) => Object.fromEntries(grades.map((g) => [g, make(g)]));
      send(res, 200, {
        now: clock(),
        lessons: each((g) => lesson(d, s, g)),
        changes: each((g) => coming(d, g).changes),
        materials: each((g) => materialsOf.all(g)),
        quizzes: each((g) => quizzesFor(s, g)),
        homework: each((g) => homeworkList(s, g)),
        notices: noticesFor(s),
        students: all.map(({ id, name }) => ({ id, name: shownName(name), photo: portraitName(id), grade: nextGrade(d, { id }) })),
        student: { id: s.id, name: shownName(s.name), saved: s.name, town: s.town, age: s.age, phone: s.phone, photo: portraitName(s.id) },
        grades,
        payments: counted.all(s.id, mode),
        reports: readyMonths(s),
        feeDue: feeDue(d, s)
      });
    },
    // The student opened or closed these announcements. Any other number is left out.
    "POST /api/notices/read": async (req, res) => {
      sameSite(req);
      const input = await json(req), s = student(req, input.student);
      if (!Array.isArray(input.ids)) throw new Refuse(400, "That did not arrive properly. Refresh the page.");
      const add = db.prepare("INSERT OR IGNORE INTO notice_reads VALUES (?, ?)");
      for (const n of noticesFor(s)) if (!n.read && input.ids.includes(n.id)) add.run(s.id, n.id);
      send(res, 200, { ok: true });
    },
    "POST /api/signup": async (req, res) => {
      sameSite(req);
      limit(`signup ${ip(req)}`, 60, 60);
      const input = await json(req);
      const person = personOf(input);
      const phone = phoneOf(input.phone);
      const password = await hash(passwordOf(input.password, phone));
      if (byPhone.get(phone)) throw new Refuse(409, "This number already has an account. Log in with it. To add a brother or sister, ask sir on WhatsApp.");
      const family = Number(db.prepare("INSERT INTO families (created, phone, password) VALUES (?, ?, ?)").run(now(), phone, password).lastInsertRowid);
      addStudent(family, person);
      send(res, 200, { ok: true }, keepLang(req, family, startSession(req, family)));
    },
    // To a brother or sister on the same number. Only sir adds one, see /api/admin/sibling.
    "POST /api/student/switch": async (req, res) => {
      sameSite(req);
      student(req);
      const { id } = await json(req);
      choose(req, student(req, Number(id)).id);
      send(res, 200, { ok: true });
    },
    // The profile page
    "GET /api/student/photo": (req, res, url) => sendPortrait(res, studentIn(req, url).id),
    "POST /api/student/photo": async (req, res) => {
      sameSite(req);
      uploadLimit(req);
      const input = await json(req, PORTRAIT_LIMIT * 1.4 + 1000, "150 KB"), s = student(req, input.student), { type, data } = portraitFrom(input.photo);
      db.prepare("INSERT INTO student_photos VALUES (?, ?, ?, ?) ON CONFLICT (student) DO UPDATE SET name = excluded.name, type = excluded.type, data = excluded.data").run(s.id, randomBytes(8).toString("hex"), type, data);
      send(res, 200, { ok: true });
    },
    "POST /api/student/photo-remove": async (req, res) => {
      sameSite(req);
      student(req);
      dropPortrait(student(req, (await json(req)).student).id);
      send(res, 200, { ok: true });
    },
    "POST /api/student/name": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req), s = student(req, input.student), name = text(input.name, 2, 80, "Write the student's name.");
      if (household(req).all.some((x) => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase())) throw new Refuse(409, "A student with that name is already in your account.");
      db.prepare("UPDATE students SET name = ? WHERE id = ?").run(name, s.id);
      send(res, 200, { ok: true });
    },
    // A new number or a new password, for the whole family. Both need the password used now, so an open phone is not enough.
    "POST /api/student/login": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req), { family } = student(req), old = db.prepare("SELECT * FROM families WHERE id = ?").get(family), typedNow = String(input.password ?? "").slice(0, 100);
      limit(`change ${family}`, 10, 15);
      if (!(await matches(typedNow, old.password))) throw new Refuse(403, "The password you use now is wrong.");
      hits.delete(`change ${family}`);
      const changed = () => new Refuse(409, "The login changed just now. Refresh the page and try again.");
      if (input.phone !== undefined) {
        const phone = phoneOf(input.phone), other = byPhone.get(phone);
        if (other && other.id !== family) throw new Refuse(409, "This number already has an account.");
        if (isOwnNumber(typedNow, phone)) throw new Refuse(400, "Do not use your phone number as the password.");
        if (!db.prepare("UPDATE families SET phone = ? WHERE id = ? AND password = ?").run(phone, family, old.password).changes) throw changed();
      } else {
        const fresh = await hash(passwordOf(input.next, old.phone));
        if (!db.prepare("UPDATE families SET password = ? WHERE id = ? AND password = ?").run(fresh, family, old.password).changes) throw changed();
        db.prepare("DELETE FROM sessions WHERE family = ? AND token <> ?").run(family, print(codeIn(req, "session"))); // other phones log in again
      }
      send(res, 200, { ok: true });
    },
    "POST /api/login": async (req, res) => {
      sameSite(req);
      const input = await json(req);
      const user = String(input.user ?? "").trim();
      if (user.toLowerCase() === teacherName().toLowerCase()) return send(res, 200, { ok: true, teacher: true }, await teacherLogin(req, String(input.password ?? "")));
      limit(`login ${ip(req)}`, 100, 15);
      // The same answer as for a wrong password, so nobody can find out the teacher's user name
      if (/\p{L}/u.test(user)) return send(res, 200, { ok: true, teacher: true }, await assistantLogin(req, user, String(input.password ?? "")));
      const phone = phoneOf(user);
      limit(`login ${phone}`, 10, 15);
      const s = byPhone.get(phone);
      const right = await matches(String(input.password ?? "").slice(0, 100), s?.password || nobody);
      if (!s || !right) throw new Refuse(401, "The number, user name or password is wrong.");
      hits.delete(`login ${phone}`);
      send(res, 200, { ok: true }, keepLang(req, s.id, startSession(req, s.id)));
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
    // The student's own QR card for physical classes
    "GET /api/card": (req, res, url) => {
      const s = studentIn(req, url);
      send(res, 200, { site: cardSite, ...cardInfo(s) });
    },
    "GET /qr-lib.js": (req, res) => file(res, path.join(HERE, "node_modules", "qrcode-generator", "dist", "qrcode.js")),
    // Reads a QR code in a picture, for browsers that cannot do it themselves. The page adds the version, so it can be kept for long.
    "GET /qr-reader.js": (req, res) => {
      reader ??= gzipSync(fs.readFileSync(path.join(HERE, "node_modules", "jsqr", "dist", "jsQR.js")));
      const zip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "public, max-age=2592000", Vary: "Accept-Encoding", ...(zip ? { "Content-Encoding": "gzip" } : {}) });
      res.end(zip ? reader : gunzipSync(reader));
    },
    // Recordings: the link is given only here, only to students enrolled in that grade now.
    "GET /api/material": (req, res, url) => {
      const s = studentIn(req, url), m = material(url);
      if (!gradesOf.all(s.id).some((g) => g.grade === m.grade)) throw new Refuse(403, "Enrol in that class first.");
      openMaterial(res, m);
    },
    // Quizzes. The start, the end and the marks are all decided here, never by the browser.
    "GET /api/quiz": (req, res, url) => {
      const s = studentIn(req, url), { quiz } = quizFor(s, url.searchParams.get("id"));
      send(res, 200, quizPage(s, quiz));
    },
    "POST /api/quiz/start": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req), s = student(req, input.student), { quiz, attempt } = quizFor(s, input.quiz);
      if (!attempt) {
        if (clock() < quiz.opens) throw new Refuse(403, "This quiz is not open yet.");
        if (isClosed(quiz)) throw new Refuse(403, "This quiz has closed.");
        db.prepare("INSERT INTO attempts (student, quiz, started, ends, answers) VALUES (?, ?, ?, ?, '{}')").run(s.id, quiz.id, clock(), Math.min(clock() + quiz.minutes * MIN, quiz.closes));
      }
      send(res, 200, quizPage(s, quiz));
    },
    // Each answer is saved as it is chosen
    "POST /api/quiz/answer": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req), s = student(req, input.student), { attempt } = quizFor(s, input.quiz);
      if (!attempt) throw new Refuse(409, "Start the quiz first.");
      if (attempt.submitted !== null) throw new Refuse(409, "This quiz is already finished.");
      keepAnswers(attempt, input.answers);
      send(res, 200, { ok: true });
    },
    "POST /api/quiz/submit": async (req, res) => {
      sameSite(req);
      student(req);
      const input = await json(req), s = student(req, input.student), { quiz, attempt } = quizFor(s, input.quiz);
      if (!attempt) throw new Refuse(409, "Start the quiz first.");
      if (attempt.submitted === null) finish(keepAnswers(attempt, input.answers), clock());
      send(res, 200, quizPage(s, quiz));
    },
    "GET /api/quiz/picture": (req, res, url) => {
      const s = studentIn(req, url), q = db.prepare("SELECT quiz, picture FROM questions WHERE id = ?").get(Number(url.searchParams.get("question")) || 0);
      if (!q) throw new Refuse(404, "There is no picture.");
      const { quiz, attempt } = quizFor(s, q.quiz);
      if (!attempt && !isClosed(quiz)) throw new Refuse(403, "Start the quiz first.");
      sendPicture(res, q.picture);
    },
    // Homework. The due time is checked here, by when the student pressed Send, so a slow connection does not make it late.
    "GET /api/homework": (req, res, url) => {
      const s = studentIn(req, url);
      send(res, 200, homeworkPage(s, homeworkFor(s, url.searchParams.get("id"))));
    },
    "GET /api/homework/file": (req, res, url) => {
      const { h } = homeworkFor(studentIn(req, url), url.searchParams.get("id"));
      sendWork(res, h.file, h.title);
    },
    "GET /api/homework/work": (req, res, url) => {
      const { h, w } = homeworkFor(studentIn(req, url), url.searchParams.get("id")), n = Number(url.searchParams.get("n"));
      sendWork(res, w?.files[n], `${h.title} ${n + 1}`);
    },
    "POST /api/homework/send": async (req, res) => {
      const t = clock();
      sameSite(req);
      uploadLimit(req);
      const input = await json(req, HOMEWORK_PHOTOS * PICTURE_LIMIT * 1.4 + 5000, "12 MB"), s = student(req, input.student), { h, w } = homeworkFor(s, input.homework);
      if (!isIn(s, h.grade)) throw new Refuse(403, "Enrol in that class first.");
      if (!maySend(s, h, w, t)) throw new Refuse(403, w ? "The due time has passed, so your work cannot be changed." : "The due time has passed. Sir does not take late work for this one.");
      const files = filesFrom(input, HOMEWORK_PHOTOS);
      if (!files.length) throw new Refuse(400, "Add a photo of your work, or a PDF.");
      checkSpace(s, files, w?.bytes);
      // New work has not been looked at, so an older mark and comment go
      keepFiles(files, (names) => db.prepare("INSERT INTO handins (homework, student, sent, files, bytes) VALUES (?, ?, ?, ?, ?) ON CONFLICT (homework, student) DO UPDATE SET sent = excluded.sent, files = excluded.files, bytes = excluded.bytes, mark = NULL, comment = ''").run(h.id, s.id, t, JSON.stringify(names), sizeOf(files)));
      dropFiles(w?.files || []);
      send(res, 200, homeworkPage(s, homeworkFor(s, h.id)));
    },

    // Questions. A student gets their own, and the shared ones of their grades with no sign of who asked.
    "GET /api/questions": (req, res, url) => {
      const s = studentIn(req, url), grades = gradesOf.all(s.id).map((g) => g.grade);
      const mine = db.prepare("SELECT id, created, grade, text, photo IS NOT NULL AS photo, answer, picture IS NOT NULL AS picture, answered, shared IS NOT NULL AS shared FROM asks WHERE student = ? ORDER BY id DESC").all(s.id);
      const shared = db.prepare("SELECT id, grade, shared AS text, answer, picture IS NOT NULL AS picture, answered FROM asks WHERE shared IS NOT NULL AND student <> ? ORDER BY answered DESC").all(s.id).filter((q) => grades.includes(q.grade));
      send(res, 200, { student: { id: s.id, name: shownName(s.name) }, grades, mine, shared });
    },
    "POST /api/question": async (req, res) => {
      sameSite(req);
      uploadLimit(req);
      const input = await json(req, PICTURE_LIMIT * 1.4 + 20_000, "2 MB"), s = student(req, input.student), grade = gradeOf(input.grade);
      if (!isIn(s, grade)) throw new Refuse(403, "Enrol in that class first.");
      const words = lines(input.text, 1000, "question");
      if (!words) throw new Refuse(400, "Write your question.");
      if (db.prepare("SELECT COUNT(*) AS n FROM asks WHERE student = ? AND created > ?").get(s.id, clock() - DAY).n >= QUESTIONS_A_DAY) throw new Refuse(429, `You can ask ${QUESTIONS_A_DAY} questions a day. Ask this one tomorrow.`);
      const files = filesFrom({ photos: input.photos }, 1);
      checkSpace(s, files);
      keepFiles(files, ([photo = null]) => db.prepare("INSERT INTO asks (created, student, grade, text, photo, bytes) VALUES (?, ?, ?, ?, ?, ?)").run(clock(), s.id, grade, words, photo, sizeOf(files)));
      send(res, 200, { ok: true });
    },
    // The student's own photo is only for that student. Sir's picture is also for the grade it is shared with.
    "GET /api/question/photo": (req, res, url) => {
      const s = studentIn(req, url), q = askOf(url.searchParams.get("id")), mine = q.student === s.id, answer = url.searchParams.get("of") === "answer";
      if (!mine && !(answer && q.shared !== null && isIn(s, q.grade))) throw new Refuse(404, "We could not find that question.");
      sendWork(res, answer ? q.picture : q.photo, answer ? "Answer" : "Question");
    },
    // One student's own marks, and nothing about anyone else
    "GET /api/marks": (req, res, url) => {
      const s = studentIn(req, url);
      send(res, 200, { student: { id: s.id, name: shownName(s.name) }, marks: marksOf(s) });
    },
    // The numbers on the profile page. Attendance and homework are counted as in the monthly report, but sir's comment is not sent before the report is ready.
    "GET /api/progress": (req, res, url) => {
      const s = studentIn(req, url), d = details(), month = months()[0], r = reportOf(s, month), held = [...r.classes, ...r.physical], got = marksOf(s).filter((m) => m.mark !== null && m.total > 0);
      send(res, 200, {
        month, classes: held.length, came: held.filter((c) => c.joined).length,
        average: got.length ? Math.round((got.reduce((n, m) => n + m.mark / m.total, 0) / got.length) * 100) : null,
        homework: r.homework.length, sent: r.homework.filter((h) => h.state !== "missed").length,
        fees: gradesOf.all(s.id).map(({ grade }) => ({ grade, status: feeState(s.id, grade, month, d) })).filter((f) => f.status), canPay: Boolean(lk) || bankReady(d)
      });
    },
    // Past papers. A visitor gets only the ones for everyone. A hidden marking scheme is not sent, only the day it opens.
    // locked: a visitor is told that there are papers for enrolled students, and nothing about them. Sir and the assistants are not.
    "GET /api/papers": (req, res, url) => {
      const s = paperReader(req, url), all = pastPapers();
      send(res, 200, {
        student: s && { id: s.id, name: shownName(s.name) },
        locked: !s && !staffOf(req) && all.some((p) => !maySeePaper(s, p)),
        papers: all.filter((p) => maySeePaper(s, p)).map((p) => ({ id: p.id, title: p.title, year: p.year, term: p.term, grades: p.grades, lessons: p.lessons, pdf: Boolean(p.file), size: p.file ? fs.statSync(path.join(fileDir, p.file), { throwIfNoEntry: false })?.size ?? null : null, scheme: !hasScheme(p) ? null : schemeOpen(p) ? { open: true, pdf: Boolean(p.scheme_file) } : { open: false, from: p.scheme_from } }))
      });
    },
    "GET /api/papers/open": (req, res, url) => {
      const s = paperReader(req, url), p = pastPaper(url.searchParams.get("id")), scheme = url.searchParams.get("of") === "scheme";
      if (!maySeePaper(s, p)) throw s ? new Refuse(403, "Enrol in that class first.") : new Refuse(401, "Please log in first.");
      if (scheme && !hasScheme(p)) throw new Refuse(404, "There is no marking scheme.");
      if (scheme && !schemeOpen(p)) throw new Refuse(403, "The marking scheme is not open yet.");
      openPaper(res, p, scheme);
    },
    // A report is given only to that student's family, and only after sir marks it ready
    "GET /api/report": (req, res, url) => {
      const s = studentIn(req, url), months = readyMonths(s), month = url.searchParams.get("month") || months[0];
      if (!months.length) throw new Refuse(404, "There is no report yet. It shows here when sir has finished it.");
      if (!months.includes(month)) throw new Refuse(404, "There is no report for that month.");
      send(res, 200, { months, report: reportOf(s, month) });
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
          customer: { name: shownName(order.name), phone: `+${order.phone}` },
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
      const order = keepFiles([{ type: slipType(file), data: file }], ([slip]) => newOrder(s, input, "bank", "review", slip), slipDir);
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
      send(res, 200, { id: order.id, student: order.student, name: shownName(order.name), kind: order.kind, grade: order.grade, month: order.month, cents: order.cents, method: order.method, status: order.status, test: order.mode === "test" });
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

    // Everything from here on is for sir, and for assistants only as ACCESS at the top says. The check is in one place, just before a route runs.
    "GET /admin": (req, res) => {
      if (mayUse(staffOf(req), "POST /api/admin/checkin")) allowCamera(res);
      file(res, path.join(HERE, "admin.html"), "no-store");
    },
    "GET /api/admin/orders": (req, res, url) => {
      const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month")) ? url.searchParams.get("month") : months()[0];
      const orders = db.prepare("SELECT id, created, shown_name(name) AS name, phone, kind, grade, month, cents, method, mode, status, slip IS NOT NULL AS slip, day, who, CASE status WHEN 'cancelled' THEN note END AS reason FROM orders WHERE month = ? ORDER BY created DESC").all(month);
      const all = db.prepare("SELECT DISTINCT month FROM orders").all().map((r) => r.month);
      const waiting = db.prepare("SELECT month, COUNT(*) AS count FROM orders WHERE status = 'review' GROUP BY month ORDER BY month").all();
      send(res, 200, { month, months: [...new Set([...months(), ...all])].sort().reverse(), orders: orders.map((o) => ({ ...o, lang: familyLang(o.phone) })), waiting });
    },
    // The income of this month and the 5 before it, for Today: the same payments that the Payments screen adds up
    "GET /api/admin/income": (req, res) => {
      const rows = db.prepare("SELECT month, SUM(cents) AS cents, COUNT(*) AS count FROM orders WHERE status = 'paid' AND mode = 'live' GROUP BY month").all();
      send(res, 200, { months: Array.from({ length: 6 }, (_, i) => monthAfter(months()[0], i - 5)).map((month) => ({ month, cents: 0, count: 0, ...rows.find((r) => r.month === month) })) });
    },
    "POST /api/admin/decide": async (req, res) => {
      sameSite(req);
      const { id, paid } = await json(req);
      const order = find.get(String(id));
      if (!order || order.method !== "bank" || typeof paid !== "boolean") throw new Refuse(404, "We could not find that slip.");
      if (paid && order.status !== "paid" && order.student && counted.all(order.student, mode).some((o) => o.status === "paid" && o.kind === order.kind && (o.kind === "enrol" || (o.grade === order.grade && o.month === order.month)))) throw new Refuse(409, "That fee is already paid another way. Cancel that payment first.");
      together(() => {
        record(req, "payment", `Bank slip ${paid ? "marked as paid" : "refused"}: ${money(order.cents)}, ${order.kind === "enrol" ? "enrolment fee" : `Grade ${order.grade}, ${order.month}`} (${order.id})`, order.student);
        db.prepare("UPDATE orders SET status = ?, updated = ?, who = ? WHERE id = ?").run(paid ? "paid" : "rejected", now(), staffOf(req).name, order.id);
      });
      send(res, 200, { ok: true });
    },
    // Cash that was given by hand. The students of one grade, for the form.
    "GET /api/admin/cash": (req, res, url) => {
      const d = details(), grade = gradeOf(Number(url.searchParams.get("grade")), d);
      send(res, 200, { today: dateOf(clock()), month: months()[0], months: cashMonths(), cents: cents(d.classes[grade].price), students: db.prepare("SELECT id, shown_name(name) AS name, phone FROM people WHERE id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY name COLLATE NOCASE").all(grade) });
    },
    "POST /api/admin/cash": async (req, res) => {
      sameSite(req);
      const input = await json(req), s = person(input.student), grade = gradeOf(input.grade), today = dateOf(clock()), day = realDate(input.date), amount = cents(typed(input.amount, 20, "amount"));
      if (!isIn(s, grade)) throw new Refuse(400, `${shownName(s.name)} is not enrolled in Grade ${grade}.`);
      if (!cashMonths().includes(input.month)) throw new Refuse(400, "Pick a month.");
      if (!amount || amount > 10_000_000) throw new Refuse(400, "Write the amount in rupees, from 10 to 100,000. For example 2,000.");
      if (!day || day > today || day < monthAfter(today.slice(0, 7), -13)) throw new Refuse(400, "Pick the date the cash was given. It cannot be after today.");
      const before = feeState(s.id, grade, input.month);
      if (before === "paid") throw new Refuse(409, "That month is already paid.");
      if (before === "review") throw new Refuse(409, "A bank slip for that month is waiting. Mark it as paid, or refuse it first.");
      const id = orderId();
      together(() => {
        record(req, "payment", `Cash ${money(amount)}, Grade ${grade}, ${input.month} (${id})`, s.id);
        insert.run(id, randomBytes(24).toString("hex"), now(), s.id, s.name, s.phone, "fee", grade, input.month, amount, "cash", "live", "paid", null, now());
        db.prepare("UPDATE orders SET day = ?, who = ? WHERE id = ?").run(day, staffOf(req).name, id);
      });
      send(res, 200, { id });
    },
    // The payment stays in the list as cancelled, with the reason. It does not count any more.
    "POST /api/admin/cash-cancel": async (req, res) => {
      sameSite(req);
      const input = await json(req), order = find.get(String(input.id)), reason = typed(input.reason, 200, "reason").toWellFormed();
      if (order?.method !== "cash") throw new Refuse(404, "We could not find that cash payment.");
      if (order.status !== "paid") throw new Refuse(409, "That payment is already cancelled.");
      if (reason.length < 3) throw new Refuse(400, "Write the reason.");
      together(() => {
        record(req, "payment", `Cancelled cash ${money(order.cents)}, Grade ${order.grade}, ${order.month} (${order.id}): ${reason}`, order.student);
        db.prepare("UPDATE orders SET status = 'cancelled', note = ?, updated = ? WHERE id = ?").run(reason, now(), order.id);
      });
      send(res, 200, { ok: true });
    },
    "GET /api/admin/details": (req, res) => {
      const d = details(), words = (from, names) => Object.fromEntries(names.map((n) => [n, String(from?.[n] ?? "")]));
      send(res, 200, {
        ...(isTeacher(req) ? {
          contact: { ...words(d, ["whatsapp", "phone", "facebook", "youtube"]), bank: words(d.bank, ["bankName", "branch", "accountName", "accountNumber"]) },
          settings: { enrolFeeOn: d.enrolFeeOn === true, ...words(d, ["enrolFee"]) }
        } : {}),
        classes: Object.entries(d.classes).map(([g, c]) => ({ grade: Number(g), ...words(c, ["price", "hallTime", "hall"]), day: dayName(c.day), start: time24(c.start), end: time24(c.end), hallDay: dayName(c.hallDay) }))
      });
    },
    // A new price is for new payments only. Each order keeps the amount it was made with.
    "POST /api/admin/class": async (req, res) => {
      sameSite(req);
      const input = await json(req);
      const d = details();
      gradeOf(input.grade, d);
      if (!isTeacher(req)) input.price = String(d.classes[input.grade].price ?? ""); // only sir changes prices
      const value = classOf(input), about = d.about?.[input.grade];
      save(`grade ${input.grade}`, value);
      // The map belongs to the old place
      if (about?.map && value.hall !== d.classes[input.grade].hall) save("about", { about: { ...d.about, [input.grade]: { ...about, map: "" } } });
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
    // Website pages: everything sir can change on the public pages
    "GET /api/admin/website": (req, res) => {
      const d = details(), pick = (names, empty = "") => Object.fromEntries(names.map((n) => [n, d[n] ?? empty]));
      send(res, 200, { ...pick(["degree", "university", "message", "startYear", "students", "quote", "quoteName", "place", "placeMap", "photo"]), ...pick(["reasons", "results"], []), about: d.about ?? {}, ownPhoto: Boolean(sirPhoto.get()), albums: albums() });
    },
    "POST /api/admin/website": async (req, res) => {
      sameSite(req);
      const input = await json(req, 60_000);
      if (!Object.hasOwn(webParts, input.part)) throw new Refuse(400, "That did not arrive properly. Please try again.");
      const value = webParts[input.part](input);
      save(input.part, value);
      send(res, 200, value);
    },
    "POST /api/admin/album": async (req, res) => {
      sameSite(req);
      const input = await json(req), title = typed(input.title, 80, "title").toWellFormed(), date = realDate(input.date), old = input.id ? album(input.id) : null;
      if (!title) throw new Refuse(400, "Write a title.");
      if (!date || date > dateOf(clock())) throw new Refuse(400, "Pick the date of the event, today or earlier.");
      if (typeof input.shown !== "boolean") throw new Refuse(400, "Choose if the album is shown.");
      if (old) db.prepare("UPDATE albums SET title = ?, date = ?, shown = ? WHERE id = ?").run(title, date, Number(input.shown), old.id);
      // A new album is the first one in the list
      const id = old?.id ?? Number(db.prepare("INSERT INTO albums (title, date, shown, place) VALUES (?, ?, ?, (SELECT COALESCE(MIN(place), 0) - 1 FROM albums))").run(title, date, Number(input.shown)).lastInsertRowid);
      send(res, 200, { id });
    },
    "POST /api/admin/album-remove": async (req, res) => {
      sameSite(req);
      db.prepare("DELETE FROM albums WHERE id = ?").run(album((await json(req)).id).id);
      send(res, 200, { ok: true });
    },
    // One photo, in two sizes. Without an album it is sir's own photo, and takes the place of the old one.
    "POST /api/admin/web-photo": async (req, res) => {
      sameSite(req);
      const input = await json(req, 2 * PICTURE_LIMIT * 1.4 + 5000, "2 MB"), into = input.album === null ? null : album(input.album).id, big = photoFrom(input.photo), small = photoFrom(input.small);
      if (small.type !== big.type) throw notPhoto();
      if (db.prepare("SELECT COALESCE(SUM(LENGTH(data) + LENGTH(small)), 0) AS n FROM web_photos").get().n + sizeOf([big, small]) > WEB_SPACE) throw new Refuse(413, "There is no space left for photos of the website. Remove some first.");
      const name = randomBytes(16).toString("hex");
      db.exec("BEGIN IMMEDIATE");
      try {
        if (into === null) db.exec("DELETE FROM web_photos WHERE album IS NULL");
        db.prepare("INSERT INTO web_photos (album, name, type, data, small, place) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(place), 0) + 1 FROM web_photos WHERE album = ?))").run(into, name, big.type, big.data, small.data, into);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      send(res, 200, { name });
    },
    "POST /api/admin/web-photo-remove": async (req, res) => {
      sameSite(req);
      const { id } = await json(req), gone = id === null ? db.prepare("DELETE FROM web_photos WHERE album IS NULL").run() : db.prepare("DELETE FROM web_photos WHERE id = ? AND album IS NOT NULL").run(Number(id) || 0);
      if (!gone.changes) throw new Refuse(404, "There is no picture.");
      send(res, 200, { ok: true });
    },
    // The order of the albums, or of the photos in one album. ids is the whole list, so an old page cannot lose one.
    "POST /api/admin/web-order": async (req, res) => {
      sameSite(req);
      const { album: inside, ids } = await json(req), now = inside === null ? albums() : photosOf.all(album(inside).id);
      if (!Array.isArray(ids) || JSON.stringify([...ids].sort()) !== JSON.stringify(now.map((x) => x.id).sort())) throw new Refuse(409, "This list has changed. Refresh the page and try again.");
      const place = db.prepare(`UPDATE ${inside === null ? "albums" : "web_photos"} SET place = ? WHERE id = ?`);
      ids.forEach((id, i) => place.run(i + 1, id));
      send(res, 200, { ok: true });
    },
    "GET /api/admin/login": (req, res) => send(res, 200, { user: teacherName(), own: Boolean(teacherKey()) }),
    "POST /api/admin/login": async (req, res) => {
      sameSite(req);
      const input = await json(req), word = (v) => (typeof v === "string" ? v : ""), key = teacherKey();
      const current = word(input.current), password = word(input.password);
      limit("change login", 10, 15);
      // Not 401: the page takes that as "logged out"
      if (!(await isTeacherPassword(current))) throw new Refuse(403, "The current password is wrong.");
      hits.delete("change login"); // only wrong passwords count
      const user = userName(input.user);
      if (db.prepare("SELECT 1 FROM assistants WHERE name = ?").get(user)) throw new Refuse(409, "An assistant already uses that user name.");
      if (password !== word(input.again)) throw new Refuse(400, "The two new passwords are not the same.");
      if (!password && !key) throw new Refuse(400, "Write a new password too.");
      if (password) {
        if (password.length < TEACHER_MIN) throw new Refuse(400, `Use a password with ${TEACHER_MIN} letters or numbers, or more.`);
        if (isEasy(password)) throw new Refuse(400, "That password is too easy to guess. Pick another one.");
        if (password === current || same(password, env.ADMIN_PASSWORD || "")) throw new Refuse(400, "Pick a password you have not used here before.");
      }
      // A new salt each time, so even a new user name alone ends the other logins
      const stored = await hash(password || current);
      if (key !== teacherKey() || !isTeacher(req)) throw new Refuse(409, "The login was changed somewhere else. Log in again.");
      saveTeacher(db, user, stored);
      const mine = teachers.get(print(codeIn(req, "teacher")));
      for (const [k, t] of teachers) if (!t.assistant) teachers.delete(k); // assistants have their own passwords
      teachers.set(print(codeIn(req, "teacher")), { ...mine, key: stored });
      db.prepare("DELETE FROM devices WHERE token <> ?").run(print(codeIn(req, "device")));
      send(res, 200, { user, own: true });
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
    // fees is the fee of each grade for the month that was asked: paid, review, none, or empty when there is no price or the student was not in the class yet
    "GET /api/admin/students": (req, res, url) => {
      const students = db.prepare("SELECT * FROM people ORDER BY name COLLATE NOCASE").all(), month = feeMonth(url), d = details(), ends = monthEnds(month);
      const feeOf = (s, grade, joined) => { const state = feeState(s.id, grade, month, d); return state === "none" && joined >= ends ? "" : state; };
      send(res, 200, { month, months: cashMonths(), students: students.map(({ family, ...s }) => {
        const mine = db.prepare("SELECT grade, created FROM enrolments WHERE student = ? ORDER BY grade").all(s.id);
        return { ...s, name: shownName(s.name), saved: s.name, photo: portraitName(s.id), lang: familyLang(s.phone), shares: familyOf.all(family).filter((x) => x.id !== s.id).map((x) => shownName(x.name)), grades: mine.map((g) => g.grade), fees: Object.fromEntries(mine.map((g) => [g.grade, feeOf(s, g.grade, g.created)])) };
      }) });
    },
    "GET /api/admin/student-photo": (req, res, url) => sendPortrait(res, person(url.searchParams.get("student")).id),
    // For a photo that is not suitable
    "POST /api/admin/student-photo-remove": async (req, res) => {
      sameSite(req);
      dropPortrait(person((await json(req)).student).id);
      send(res, 200, { ok: true });
    },
    // For a detail that is wrong. The number belongs to the whole family. Payment records keep what they were made with.
    "POST /api/admin/student": async (req, res) => {
      sameSite(req);
      const input = await json(req), fixed = personOf(input), phone = phoneOf(input.phone), s = person(input.id);
      const other = byPhone.get(phone);
      if (other && other.id !== s.family) throw new Refuse(409, "Another account already uses that number.");
      db.prepare("UPDATE families SET phone = ? WHERE id = ?").run(phone, s.family);
      db.prepare("UPDATE students SET name = ?, town = ?, age = ? WHERE id = ?").run(fixed.name, fixed.town, fixed.age, s.id);
      send(res, 200, { ok: true });
    },
    // A brother or sister on the number and password of a student who has an account. Only sir can do this.
    "POST /api/admin/sibling": async (req, res) => {
      sameSite(req);
      const input = await json(req), added = personOf(input), { family } = person(input.id), all = familyOf.all(family);
      if (all.length >= FAMILY_MAX) throw new Refuse(409, `One number can have ${FAMILY_MAX} students.`);
      if (all.some((s) => s.name.toLowerCase() === added.name.toLowerCase())) throw new Refuse(409, "A student with that name is already on this number.");
      send(res, 200, { id: addStudent(family, added) });
    },
    // For a forgotten password, one for the whole family: sir gets a new one to send, and old logins stop working.
    "POST /api/admin/password": async (req, res) => {
      sameSite(req);
      const id = Number((await json(req)).id);
      const password = easyCode(10);
      const { changes } = db.prepare("UPDATE families SET password = ? WHERE id = (SELECT family FROM students WHERE id = ?)").run(await hash(password), id);
      if (!changes) throw new Refuse(404, "We could not find that student.");
      db.prepare("DELETE FROM sessions WHERE family = (SELECT family FROM students WHERE id = ?)").run(id);
      hits.delete(`login ${person(id).phone}`); // the wrong tries were for the old password
      send(res, 200, { password });
    },
    // Removes one student and their details. The number and password go with the last student. Payment records stay, for sir's accounts.
    "POST /api/admin/remove": async (req, res) => {
      sameSite(req);
      const id = Number((await json(req)).id) || 0;
      const files = [...db.prepare("SELECT files FROM handins WHERE student = ?").all(id).flatMap((w) => JSON.parse(w.files)), ...db.prepare("SELECT photo, picture FROM asks WHERE student = ?").all(id).flatMap((q) => [q.photo, q.picture])];
      const gone = db.prepare("DELETE FROM students WHERE id = ? RETURNING family").get(id);
      if (!gone) throw new Refuse(404, "We could not find that student.");
      dropFiles(files);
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
      send(res, 200, { today: dateOf(clock()), notices: db.prepare("SELECT * FROM notices ORDER BY id DESC").all().map((n) => ({ id: n.id, title: n.title, text: n.text, grades: noticeGrades(n), date: dateOf(Date.parse(n.created)), until: n.until === ALWAYS ? "" : n.until })) });
    },
    "POST /api/admin/notice": async (req, res) => {
      sameSite(req);
      const input = await json(req), title = typed(input.title, 100, "title").toWellFormed(), words = lines(input.text, 1000, "announcement");
      if (!title) throw new Refuse(400, "Write a title.");
      if (!words) throw new Refuse(400, "Write the announcement, in 1000 letters or less.");
      if (!Array.isArray(input.grades) || !input.grades.length) throw new Refuse(400, "Choose who it is for.");
      // 0 is everyone
      const grades = input.grades.includes(0) ? [0] : [...new Set(input.grades.map((g) => gradeOf(g)))].sort((a, b) => a - b);
      const until = input.until === "" ? ALWAYS : realDate(input.until);
      if (!until || until < dateOf(clock())) throw new Refuse(400, "Pick the last day to show it, today or later, or leave it empty.");
      if (input.id === undefined || input.id === null) db.prepare("INSERT INTO notices (created, grade, grades, title, text, until) VALUES (?, ?, ?, ?, ?, ?)").run(now(), grades[0], grades.join(), title, words, until);
      else if (!db.prepare("UPDATE notices SET grade = ?, grades = ?, title = ?, text = ?, until = ? WHERE id = ?").run(grades[0], grades.join(), title, words, until, Number(input.id) || 0).changes) throw new Refuse(404, "That announcement is no longer here.");
      send(res, 200, { ok: true });
    },
    "POST /api/admin/notice-remove": async (req, res) => {
      sameSite(req);
      const { changes } = db.prepare("DELETE FROM notices WHERE id = ?").run(Number((await json(req)).id) || 0);
      if (!changes) throw new Refuse(404, "That announcement is no longer here.");
      send(res, 200, { ok: true });
    },

    "GET /api/admin/materials": (req, res) => {
      send(res, 200, { materials: db.prepare("SELECT id, created, grade, kind, title, file IS NOT NULL AS pdf FROM materials WHERE kind = 'recording' ORDER BY id DESC").all() });
    },
    "GET /api/admin/material": (req, res, url) => openMaterial(res, material(url)),
    "POST /api/admin/material": async (req, res) => {
      sameSite(req);
      const input = await json(req), grade = gradeOf(input.grade);
      if (input.kind !== "recording" || input.pdf !== undefined) throw new Refuse(400, "Only the link of a recording can be added here.");
      const title = typed(input.title, 100, "title").toWellFormed();
      if (!title) throw new Refuse(400, "Write a title.");
      const link = String(input.url ?? "").trim();
      if (!link) throw new Refuse(400, "Add the link.");
      db.prepare("INSERT INTO materials (created, grade, kind, title, url) VALUES (?, ?, 'recording', ?, ?)").run(now(), grade, title, httpsLink(link));
      send(res, 200, { ok: true });
    },
    "POST /api/admin/material-remove": async (req, res) => {
      sameSite(req);
      const m = db.prepare("DELETE FROM materials WHERE id = ? AND kind = 'recording' RETURNING file").get(Number((await json(req)).id) || 0);
      if (!m) throw new Refuse(404, "That is no longer here.");
      if (m.file) fs.rmSync(path.join(fileDir, m.file), { force: true });
      send(res, 200, { ok: true });
    },

    // Enrolled, but no fee paid for the month. A slip waiting for sir is counted apart, so nobody who sent one gets a reminder.
    "GET /api/admin/unpaid": (req, res, url) => {
      const d = details(), month = feeMonth(url);
      const rows = db.prepare(`SELECT e.grade, s.id, shown_name(s.name) AS name, s.phone, (SELECT MIN(o.status) FROM orders o WHERE o.student = s.id AND o.kind = 'fee' AND o.grade = e.grade
        AND o.month = ? AND o.status IN ('paid', 'review') AND o.mode IN ('live', ?)) AS fee FROM enrolments e JOIN people s ON s.id = e.student WHERE e.created < ? ORDER BY s.name COLLATE NOCASE`).all(month, mode, monthEnds(month));
      send(res, 200, {
        month, months: cashMonths(),
        grades: Object.keys(d.classes).map(Number).map((grade) => {
          const mine = rows.filter((r) => r.grade === grade);
          return { grade, cents: cents(d.classes[grade].price), checking: mine.filter((r) => r.fee === "review").length, students: mine.filter((r) => !r.fee).map(({ id, name, phone }) => ({ id, name, phone, lang: familyLang(phone) })) };
        })
      });
    },
    "GET /api/admin/attendance": (req, res, url) => {
      const grade = gradeOf(Number(url.searchParams.get("grade")));
      const dates = db.prepare("SELECT starts, COUNT(*) AS count FROM attendance WHERE grade = ? GROUP BY starts ORDER BY starts DESC").all(grade);
      const starts = (dates.find((x) => x.starts === Number(url.searchParams.get("starts"))) || dates[0])?.starts;
      if (!starts) return send(res, 200, { dates, starts: null, joined: [], missed: [] });
      const joined = db.prepare("SELECT shown_name(s.name) AS name, s.phone, a.joined FROM attendance a JOIN people s ON s.id = a.student WHERE a.grade = ? AND a.starts = ? ORDER BY s.name COLLATE NOCASE").all(grade, starts);
      // Only students who were already in the class when it started
      const missed = db.prepare(`SELECT shown_name(s.name) AS name, s.phone FROM enrolments e JOIN people s ON s.id = e.student WHERE e.grade = ? AND e.created <= ?
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student = s.id AND a.grade = e.grade AND a.starts = ?) ORDER BY s.name COLLATE NOCASE`).all(grade, new Date(starts).toISOString(), starts);
      send(res, 200, { dates, starts, joined, missed });
    },

    // Physical classes: everyone in the grade, with a tick for who came
    // The physical classes of today, for the Scan button on Today. An assistant with only Attendance cannot open the class details.
    "GET /api/admin/hall-today": (req, res) => {
      const today = dateOf(clock()), day = DAYS[new Date(today).getUTCDay()];
      send(res, 200, { today, classes: Object.entries(details().classes).filter(([, c]) => dayName(c.hallDay) === day && c.hall !== "none").map(([g, c]) => ({ grade: Number(g), time: String(c.hallTime || ""), hall: languageNow().place(String(c.hall || "")) })) });
    },
    "GET /api/admin/presence": (req, res, url) => {
      const d = details(), grade = gradeOf(Number(url.searchParams.get("grade")), d), today = dateOf(clock()), date = url.searchParams.get("date") ? hallDate(url.searchParams.get("date")) : today;
      const rows = db.prepare("SELECT p.id, shown_name(p.name) AS name, p.phone, a.how, a.who, a.marked FROM people p LEFT JOIN presence a ON a.student = p.id AND a.grade = ? AND a.date = ? WHERE a.date IS NOT NULL OR p.id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY p.name COLLATE NOCASE").all(grade, date, grade);
      send(res, 200, { today, date, dates: db.prepare("SELECT date, COUNT(*) AS count FROM presence WHERE grade = ? GROUP BY date ORDER BY date DESC LIMIT 60").all(grade), rows: rows.map((r) => ({ ...r, photo: portraitName(r.id), fee: feeState(r.id, grade, date.slice(0, 7), d) })) });
    },
    "POST /api/admin/presence": async (req, res) => {
      sameSite(req);
      const input = await json(req), s = person(input.student), grade = gradeOf(input.grade), date = hallDate(input.date);
      if (typeof input.present !== "boolean") throw new Refuse(400, "Tick or untick the student.");
      if (input.present) {
        if (!isIn(s, grade)) throw new Refuse(400, `${shownName(s.name)} is not enrolled in Grade ${grade}.`);
        markPresent(req, s, grade, date, "hand");
      } else together(() => {
        const { changes } = db.prepare("DELETE FROM presence WHERE student = ? AND grade = ? AND date = ?").run(s.id, grade, date);
        if (changes) record(req, "attendance", `Took away the tick for the Grade ${grade} class on ${date}`, s.id);
      });
      send(res, 200, { ok: true, count: presentCount(grade, date), total: hallSize(grade, date) });
    },
    "POST /api/admin/checkin-start": async (req, res) => {
      sameSite(req);
      const input = await json(req), value = { grade: gradeOf(input.grade), date: hallDate(input.date), until: clock() + TEACHER_HOURS * 3_600_000 }, staff = staffOf(req);
      if (!staff) throw new Refuse(401, "Log in again.");
      scanning.set(staff.id, value);
      send(res, 200, { grade: value.grade, date: value.date });
    },
    // A scanned card. The page sends the code here, so opening the link by itself marks nothing.
    // The scanner in the Attendance page sends its grade and date with each code. checkin.html, from the phone's own camera, uses the class picked before.
    "POST /api/admin/checkin": async (req, res) => {
      sameSite(req);
      const { code, grade, date } = await json(req), now = grade === undefined && date === undefined ? scanning.get(staffOf(req)?.id) : { grade: gradeOf(grade), date: hallDate(date), until: Infinity };
      if (!now || now.until <= clock()) throw new Refuse(409, "Pick the grade and date first, then scan the card again.");
      const real = typeof code === "string" && /^[\w-]{22}$/.test(code), card = real && db.prepare("SELECT student FROM cards WHERE code = ?").get(code);
      if (!card && real && db.prepare("SELECT 1 FROM old_cards WHERE code = ?").get(code)) throw new Refuse(410, "This is an old card. Sir made a new one, so this one does not work.");
      if (!card) throw new Refuse(404, "This card does not work. It may be an old one that was replaced.");
      const s = person(card.student), enrolled = isIn(s, now.grade), added = enrolled && markPresent(req, s, now.grade, now.date, "qr");
      send(res, 200, { id: s.id, name: shownName(s.name), photo: portraitName(s.id), grade: now.grade, date: now.date, enrolled, grades: gradesOf.all(s.id).map((g) => g.grade), already: enrolled && !added, fee: enrolled ? feeState(s.id, now.grade, now.date.slice(0, 7)) : "", month: now.date.slice(0, 7), count: presentCount(now.grade, now.date), total: hallSize(now.grade, now.date) });
    },
    // QR cards to print: one student, or everyone in a grade
    "GET /api/admin/cards": (req, res, url) => {
      const students = url.searchParams.has("student") ? [person(url.searchParams.get("student"))] : db.prepare("SELECT * FROM people WHERE id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY name COLLATE NOCASE").all(gradeOf(Number(url.searchParams.get("grade"))));
      send(res, 200, { site: cardSite, local: cardLocal, cards: together(() => students.map(cardInfo)) });
    },
    // For a lost card. The old code stops working at once.
    "POST /api/admin/card-new": async (req, res) => {
      sameSite(req);
      const s = person((await json(req)).student);
      together(() => {
        db.prepare("INSERT OR IGNORE INTO old_cards SELECT code, student FROM cards WHERE student = ?").run(s.id);
        db.prepare("DELETE FROM cards WHERE student = ?").run(s.id);
        cardOf(s.id);
        record(req, "attendance", "Made a new QR card", s.id);
      });
      send(res, 200, { ok: true });
    },

    // Assistants, for sir only
    "GET /api/admin/assistants": (req, res) => {
      send(res, 200, { most: ASSISTANTS, assistants: db.prepare("SELECT id, name, phone, can, active FROM assistants ORDER BY id").all().map((a) => ({ ...a, can: JSON.parse(a.can), active: Boolean(a.active) })) });
    },
    // Adds or changes one. An empty password keeps the old one.
    "POST /api/admin/assistant": async (req, res) => {
      sameSite(req);
      const input = await json(req), id = input.id === undefined || input.id === null ? 0 : Number(input.id) || -1, row = db.prepare("SELECT * FROM assistants WHERE id = ?");
      if (id && !row.get(id)) throw new Refuse(404, "We could not find that assistant.");
      const name = userName(input.user), password = typeof input.password === "string" ? input.password : "", active = input.active ?? true;
      if (!/[a-z]/i.test(name)) throw new Refuse(400, "Use at least one letter in the user name.");
      if (!Array.isArray(input.can) || !input.can.every((c) => PARTS.includes(c)) || typeof active !== "boolean") throw new Refuse(400, "Choose what the assistant can use.");
      if (!password && !id) throw new Refuse(400, "Write a password.");
      if (password && (password.length < TEACHER_MIN || password.length > 100)) throw new Refuse(400, `Use a password with ${TEACHER_MIN} letters or numbers, or more.`);
      if (password && (isEasy(password) || password.toLowerCase() === name.toLowerCase())) throw new Refuse(400, "That password is too easy to guess. Pick another one.");
      // The number is only for sir to call or write to them. It is not a login. Without it in the request, the old one stays.
      const wrote = input.phone === undefined ? null : typed(input.phone, 20, "phone number"), phone = wrote && phoneOf(wrote);
      const stored = password ? await hash(password) : null;
      if (["sir", teacherName().toLowerCase()].includes(name.toLowerCase()) || db.prepare("SELECT 1 FROM assistants WHERE name = ? AND id <> ?").get(name, id)) throw new Refuse(409, "That user name is already used. Pick another one.");
      if (!id && db.prepare("SELECT COUNT(*) AS n FROM assistants").get().n >= ASSISTANTS) throw new Refuse(409, `You can have ${ASSISTANTS} assistants. Delete one first.`);
      const can = JSON.stringify(PARTS.filter((p) => input.can.includes(p)));
      if (!id) db.prepare("INSERT INTO assistants (name, password, can, active, phone) VALUES (?, ?, ?, ?, ?)").run(name, stored, can, Number(active), phone || "");
      else db.prepare("UPDATE assistants SET name = ?, password = COALESCE(?, password), can = ?, active = ?, phone = COALESCE(?, phone) WHERE id = ?").run(name, stored, can, Number(active), phone, id);
      // Taken out of the list too, so turning an assistant on again does not bring an old login back
      if (id && (!active || stored)) endAssistant(id);
      if (stored) for (const k of hits.keys()) if (k.startsWith("name ") && k.endsWith(` ${name.toLowerCase()}`)) hits.delete(k); // the wrong tries were for the old password
      send(res, 200, { ok: true });
    },
    "POST /api/admin/assistant-remove": async (req, res) => {
      sameSite(req);
      const id = Number((await json(req)).id) || 0;
      if (!db.prepare("DELETE FROM assistants WHERE id = ?").run(id).changes) throw new Refuse(404, "We could not find that assistant.");
      endAssistant(id);
      scanning.delete(id);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/records": (req, res, url) => {
      const kind = url.searchParams.get("kind") || "";
      send(res, 200, { records: db.prepare("SELECT r.id, r.time, r.who, r.kind, r.what, CASE WHEN p.name IS NOT NULL THEN shown_name(p.name) END AS name FROM records r LEFT JOIN people p ON p.id = r.student WHERE ? IN ('', r.kind) ORDER BY r.id DESC LIMIT 200").all(kind) });
    },
    // Who is logged in, for the admin page to show the right parts. The server checks every address itself.
    "GET /api/admin/staff.js": (req, res) => {
      const { name, sir, can } = staffOf(req);
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
      res.end(`const STAFF = ${JSON.stringify({ name, sir, can })};`);
    },

    "GET /api/admin/quizzes": (req, res) => {
      finishLate();
      const quizzes = db.prepare(`SELECT q.id, q.grade, q.title, q.opens, q.closes, q.minutes, q.status, (SELECT COUNT(*) FROM questions WHERE quiz = q.id) AS count,
        (SELECT COUNT(*) FROM attempts WHERE quiz = q.id) AS started, (SELECT COUNT(*) FROM attempts WHERE quiz = q.id AND submitted IS NOT NULL) AS done FROM quizzes q ORDER BY q.id DESC`).all();
      send(res, 200, { now: clock(), quizzes });
    },
    "GET /api/admin/quiz": (req, res, url) => {
      const quiz = teacherQuiz(url.searchParams.get("id"));
      send(res, 200, { id: quiz.id, grade: quiz.grade, title: quiz.title, opens: timeField(quiz.opens), closes: timeField(quiz.closes), minutes: quiz.minutes, status: quiz.status, started: Boolean(hasStarted.get(quiz.id)), closed: isClosed(quiz), questions: plainQuestions(quiz.id) });
    },
    // Saves a quiz. publish: true also publishes it.
    "POST /api/admin/quiz": async (req, res) => {
      sameSite(req);
      const input = await json(req, 1_000_000, "1 MB"), value = quizFrom(input), old = input.id === undefined || input.id === null ? null : teacherQuiz(input.id);
      if (old && isClosed(old)) throw new Refuse(409, "This quiz has closed, so it cannot be changed. Copy it to use it again.");
      if (old && hasStarted.get(old.id)) {
        const same = value.grade === old.grade && value.opens === old.opens && value.minutes === old.minutes && JSON.stringify(value.questions) === JSON.stringify(plainQuestions(old.id));
        if (!same) throw new Refuse(409, "A student has started this quiz. Now only the title and a later closing time can be changed.");
        if (value.closes === null || value.closes < old.closes) throw new Refuse(409, "A student has started this quiz, so it can only close later, not earlier.");
        db.prepare("UPDATE quizzes SET title = ?, closes = ? WHERE id = ?").run(value.title, value.closes, old.id);
        return send(res, 200, { id: old.id });
      }
      const publish = input.publish === true || old?.status === "published";
      if (publish) whole(value);
      const id = old ? old.id : newQuiz(value);
      together(() => {
        db.prepare("UPDATE quizzes SET grade = ?, title = ?, opens = ?, closes = ?, minutes = ?, status = ? WHERE id = ?").run(value.grade, value.title, value.opens, value.closes, value.minutes, publish ? "published" : "draft", id);
        if (old) storeQuestions(id, value.questions);
      });
      sweepPictures();
      send(res, 200, { id });
    },
    "POST /api/admin/quiz-status": async (req, res) => {
      sameSite(req);
      const { id, publish } = await json(req), quiz = teacherQuiz(id);
      if (typeof publish !== "boolean") throw new Refuse(400, "Choose to publish or not.");
      if (isClosed(quiz)) throw new Refuse(409, "This quiz has closed. Copy it to use it again.");
      if (publish) whole({ ...quiz, questions: questionsOf(quiz.id) });
      else if (hasStarted.get(quiz.id)) throw new Refuse(409, "A student has started this quiz, so it cannot go back to a draft.");
      db.prepare("UPDATE quizzes SET status = ? WHERE id = ?").run(publish ? "published" : "draft", quiz.id);
      send(res, 200, { ok: true });
    },
    "POST /api/admin/quiz-copy": async (req, res) => {
      sameSite(req);
      const input = await json(req), grade = gradeOf(input.grade), quiz = teacherQuiz(input.id);
      send(res, 200, { id: newQuiz({ ...quiz, grade, questions: plainQuestions(quiz.id) }) });
    },
    "POST /api/admin/quiz-remove": async (req, res) => {
      sameSite(req);
      const quiz = teacherQuiz((await json(req)).id);
      if (hasStarted.get(quiz.id)) record(req, "marks", `Deleted the quiz ${quiz.title}, Grade ${quiz.grade}, and its marks`);
      db.prepare("DELETE FROM quizzes WHERE id = ?").run(quiz.id);
      sweepPictures();
      send(res, 200, { ok: true });
    },
    "POST /api/admin/picture": async (req, res) => {
      sameSite(req);
      const input = await json(req, PICTURE_LIMIT * 1.4 + 5000, "2 MB"), picture = Buffer.from(typeof input.picture === "string" ? input.picture : "", "base64");
      if (picture.length > PICTURE_LIMIT) throw new Refuse(413, "That file is too big. Use one under 2 MB.");
      const name = `${randomBytes(16).toString("hex")}.${pictureType(picture)}`;
      fs.writeFileSync(path.join(pictureDir, name), picture, { mode: 0o600 });
      send(res, 200, { name });
    },
    "GET /api/admin/picture": (req, res, url) => sendPicture(res, url.searchParams.get("name")),

    "GET /api/admin/marks": (req, res, url) => send(res, 200, { today: dateOf(clock()), tests: testsOf(gradeOf(Number(url.searchParams.get("grade")))).map((t) => t.test) }),
    // The students of one test, or of a new paper for a grade
    "GET /api/admin/mark-sheet": (req, res, url) => {
      if (url.searchParams.has("id")) return send(res, 200, testOf(url.searchParams.get("kind"), url.searchParams.get("id")));
      const grade = gradeOf(Number(url.searchParams.get("grade")));
      send(res, 200, { test: { kind: "paper", grade, name: "", date: dateOf(clock()), total: "" }, rows: db.prepare("SELECT id, shown_name(name) AS name, phone, NULL AS mark, 'none' AS state FROM people WHERE id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY name COLLATE NOCASE").all(grade) });
    },
    // marks is [{ student, mark }]: a number, "absent", or "" for not marked yet
    "POST /api/admin/paper": async (req, res) => {
      sameSite(req);
      const input = await json(req, 500_000, "500 KB"), name = typed(input.name, 100, "name of the test").toWellFormed(), date = realDate(input.date), total = input.total;
      if (!name) throw new Refuse(400, "Write the name of the test.");
      if (!date) throw new Refuse(400, "Pick the date of the test.");
      if (!decimal(total, 1, 1000)) throw new Refuse(400, "Write the total marks, from 1 to 1000.");
      if (!Array.isArray(input.marks)) throw new Refuse(400, "The marks did not arrive properly.");
      const old = input.id === undefined || input.id === null ? null : testOf("paper", input.id), grade = old ? old.test.grade : gradeOf(input.grade);
      const allowed = new Map((old ? old.rows : db.prepare("SELECT id, name FROM people WHERE id IN (SELECT student FROM enrolments WHERE grade = ?)").all(grade)).map((x) => [x.id, shownName(x.name)]));
      for (const m of input.marks) {
        if (!allowed.has(m?.student)) throw new Refuse(400, "One of these students is not in this class. Refresh the page.");
        if (m.mark !== "" && m.mark !== "absent" && !decimal(m.mark, 0, total)) throw new Refuse(400, `Check the mark for ${allowed.get(m.student)}. It must be from 0 to ${total}.`);
      }
      const id = together(() => {
        if (old) db.prepare("UPDATE papers SET name = ?, date = ?, total = ? WHERE id = ?").run(name, date, total, old.test.id);
        const paper = old ? old.test.id : Number(db.prepare("INSERT INTO papers (created, grade, name, date, total) VALUES (?, ?, ?, ?, ?)").run(now(), grade, name, date, total).lastInsertRowid);
        for (const m of input.marks) {
          if (m.mark === "") db.prepare("DELETE FROM marks WHERE paper = ? AND student = ?").run(paper, m.student);
          else db.prepare("INSERT INTO marks VALUES (?, ?, ?) ON CONFLICT (paper, student) DO UPDATE SET mark = excluded.mark").run(paper, m.student, m.mark === "absent" ? null : m.mark);
        }
        if (db.prepare("SELECT 1 FROM marks WHERE paper = ? AND mark > ?").get(paper, total)) throw new Refuse(400, "A mark is more than the new total. Refresh the page and check the marks.");
        record(req, "marks", `Saved the marks of ${name}, Grade ${grade} (${db.prepare("SELECT COUNT(*) AS n FROM marks WHERE paper = ?").get(paper).n} students)`);
        return paper;
      });
      send(res, 200, { id });
    },
    "POST /api/admin/paper-remove": async (req, res) => {
      sameSite(req);
      const gone = db.prepare("DELETE FROM papers WHERE id = ? RETURNING name, grade").get(Number((await json(req)).id) || 0);
      if (!gone) throw new Refuse(404, "We could not find that test.");
      record(req, "marks", `Deleted ${gone.name}, Grade ${gone.grade}, and its marks`);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/marks.csv": (req, res, url) => {
      const grade = gradeOf(Number(url.searchParams.get("grade"))), rows = testsOf(grade).flatMap(({ test, rows }) => rows.filter((x) => ["mark", "absent"].includes(x.state)).map((x) => [test.date, test.name, { quiz: "Quiz", paper: "Paper", homework: "Homework" }[test.kind], x.name, phoneText(x.phone), x.state === "absent" ? { quiz: "Did not try", paper: "Absent", homework: "Did not send" }[test.kind] : x.mark, test.total, x.state === "absent" ? "" : Math.round((x.mark / test.total) * 1000) / 10]));
      csv(res, `marks-grade-${grade}`, [["Date", "Test", "Type", "Name", "WhatsApp", "Mark", "Out of", "Percent"], ...rows]);
    },

    // What waits for sir, for his Home page
    "GET /api/admin/waiting": (req, res) => {
      const n = db.prepare("SELECT (SELECT COUNT(*) FROM handins WHERE mark IS NULL) AS homework, (SELECT COUNT(*) FROM asks WHERE answered IS NULL) AS questions").get(), { can, sir } = staffOf(req);
      // Only sir can open Students, so only he gets their number
      send(res, 200, { homework: can.includes("homework") ? n.homework : 0, questions: can.includes("questions") ? n.questions : 0, ...(sir ? { students: db.prepare("SELECT COUNT(*) AS n FROM students").get().n } : {}) });
    },
    "GET /api/admin/homework": (req, res) => {
      const homework = db.prepare(`SELECT id, grade, title, text, file, due, total, late, (SELECT COUNT(*) FROM handins WHERE homework = h.id) AS sent, (SELECT COUNT(*) FROM handins WHERE homework = h.id AND mark IS NULL) AS waiting,
        (SELECT COUNT(*) FROM enrolments e WHERE e.grade = h.grade AND NOT EXISTS (SELECT 1 FROM handins WHERE homework = h.id AND student = e.student)) AS missing FROM homework h ORDER BY id DESC`).all();
      send(res, 200, { now: clock(), homework: homework.map((h) => ({ ...h, late: Boolean(h.late), file: h.file && (h.file.endsWith("pdf") ? "pdf" : "picture"), dueField: timeField(h.due) })) });
    },
    // Makes or changes homework. files replaces the PDF or picture, dropFile takes it away.
    "POST /api/admin/homework": async (req, res) => {
      sameSite(req);
      const input = await json(req, PDF_LIMIT * 1.4 + 20_000, "10 MB"), old = input.id === undefined || input.id === null ? null : teacherHomework(input.id);
      const grade = gradeOf(input.grade), title = typed(input.title, 100, "title").toWellFormed(), words = lines(input.text, 2000, "instructions"), due = timeOf(input.due, "due");
      if (!title) throw new Refuse(400, "Write a title.");
      if (due === null) throw new Refuse(400, "Choose the due date and time.");
      if (!decimal(input.total, 1, 1000)) throw new Refuse(400, "Write the total marks, from 1 to 1000.");
      if (typeof input.late !== "boolean") throw new Refuse(400, "Choose if late work is allowed.");
      if (due !== old?.due && due <= clock()) throw new Refuse(400, "The due time has already passed. Pick a later one.");
      if (old && db.prepare("SELECT 1 FROM handins WHERE homework = ?").get(old.id)) {
        if (grade !== old.grade) throw new Refuse(409, "A student has sent work for this, so the grade cannot be changed.");
        if (due < old.due) throw new Refuse(409, "A student has sent work for this, so the due time can only be later, not earlier.");
        if (db.prepare("SELECT 1 FROM handins WHERE homework = ? AND mark > ?").get(old.id, input.total)) throw new Refuse(409, "A mark you gave is more than the new total.");
      }
      const files = filesFrom(input, 1), kept = files.length || input.dropFile === true ? null : old?.file ?? null;
      if (!words && !files.length && !kept) throw new Refuse(400, "Write the instructions, or add a PDF or picture.");
      const id = keepFiles(files, ([name = kept]) => {
        const values = [grade, title, words, name, due, input.total, Number(input.late)];
        if (!old) return Number(db.prepare("INSERT INTO homework (grade, title, text, file, due, total, late, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(...values, now()).lastInsertRowid);
        db.prepare("UPDATE homework SET grade = ?, title = ?, text = ?, file = ?, due = ?, total = ?, late = ? WHERE id = ?").run(...values, old.id);
        return old.id;
      });
      if (old && !kept) dropFiles([old.file]);
      send(res, 200, { id });
    },
    "POST /api/admin/homework-remove": async (req, res) => {
      sameSite(req);
      const h = teacherHomework((await json(req)).id), files = db.prepare("SELECT files FROM handins WHERE homework = ?").all(h.id).flatMap((w) => JSON.parse(w.files));
      if (files.length) record(req, "marks", `Deleted the homework ${h.title}, Grade ${h.grade}, with the work and marks`);
      db.prepare("DELETE FROM homework WHERE id = ?").run(h.id);
      dropFiles([h.file, ...files]);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/homework-file": (req, res, url) => { const h = teacherHomework(url.searchParams.get("id")); sendWork(res, h.file, h.title); },
    // Every student of the grade: who sent it and who did not. version changes when the student sends other photos.
    "GET /api/admin/handins": (req, res, url) => {
      const h = teacherHomework(url.searchParams.get("id"));
      const rows = db.prepare("SELECT p.id, shown_name(p.name) AS name, p.phone, w.sent, w.files, w.mark, w.comment FROM people p LEFT JOIN handins w ON w.student = p.id AND w.homework = ? WHERE w.homework IS NOT NULL OR p.id IN (SELECT student FROM enrolments WHERE grade = ?) ORDER BY p.name COLLATE NOCASE").all(h.id, h.grade);
      send(res, 200, {
        homework: { id: h.id, grade: h.grade, title: h.title, due: h.due, total: h.total },
        rows: rows.map(({ files, sent, ...w }) => { const names = JSON.parse(files || "[]"); return { ...w, sent, late: sent !== null && sent >= h.due, files: names.map((f) => (f.endsWith("pdf") ? "pdf" : "photo")), version: names[0] || "" }; })
      });
    },
    "GET /api/admin/handin-file": (req, res, url) => {
      const h = teacherHomework(url.searchParams.get("homework")), w = handinOf(h.id, Number(url.searchParams.get("student")) || 0), n = Number(url.searchParams.get("n"));
      sendWork(res, w?.files[n], `${h.title} ${n + 1}`);
    },
    "POST /api/admin/handin-mark": async (req, res) => {
      sameSite(req);
      const input = await json(req), h = teacherHomework(input.homework), w = handinOf(h.id, Number(input.student) || 0);
      if (!w) throw new Refuse(404, "That student has not sent this homework.");
      if (input.version !== w.files[0]) throw new Refuse(409, "The student has sent new work since you opened this. Close it and open it again.");
      if (!decimal(input.mark, 0, h.total)) throw new Refuse(400, `Write the mark, from 0 to ${h.total}.`);
      const comment = lines(input.comment, 1000, "comment");
      if (w.mark !== input.mark) record(req, "marks", `${input.mark} out of ${h.total} for the homework ${h.title}, Grade ${h.grade}`, w.student);
      db.prepare("UPDATE handins SET mark = ?, comment = ? WHERE homework = ? AND student = ?").run(input.mark, comment, h.id, w.student);
      send(res, 200, { ok: true });
    },

    "GET /api/admin/questions": (req, res) => {
      send(res, 200, { questions: db.prepare("SELECT q.id, q.created, q.grade, q.text, q.photo IS NOT NULL AS photo, q.answer, q.picture IS NOT NULL AS picture, q.answered, q.shared, shown_name(p.name) AS name, p.phone FROM asks q JOIN people p ON p.id = q.student ORDER BY q.id DESC").all() });
    },
    // Answers a question, or changes the answer. share also shows it to the grade: shared is the question as they will read it.
    "POST /api/admin/answer": async (req, res) => {
      sameSite(req);
      const input = await json(req, PICTURE_LIMIT * 1.4 + 20_000, "2 MB"), q = askOf(input.id), answer = lines(input.answer, 2000, "answer");
      if (!answer) throw new Refuse(400, "Write the answer.");
      if (typeof input.share !== "boolean") throw new Refuse(400, "Choose to share it or not.");
      const shared = input.share ? lines(input.shared, 1000, "question for the grade") : null;
      if (shared === "") throw new Refuse(400, "Write the question as the grade will see it.");
      const files = filesFrom({ photos: input.photos }, 1), kept = files.length || input.dropPicture === true ? null : q.picture;
      keepFiles(files, ([picture = kept]) => db.prepare("UPDATE asks SET answer = ?, picture = ?, answered = COALESCE(answered, ?), shared = ? WHERE id = ?").run(answer, picture, clock(), shared, q.id));
      if (!kept) dropFiles([q.picture]);
      send(res, 200, { ok: true });
    },
    "POST /api/admin/question-remove": async (req, res) => {
      sameSite(req);
      const q = askOf((await json(req)).id);
      db.prepare("DELETE FROM asks WHERE id = ?").run(q.id);
      dropFiles([q.photo, q.picture]);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/question-photo": (req, res, url) => {
      const q = askOf(url.searchParams.get("id")), answer = url.searchParams.get("of") === "answer";
      sendWork(res, answer ? q.picture : q.photo, answer ? "Answer" : "Question");
    },

    "GET /api/admin/past-papers": (req, res) => {
      send(res, 200, { today: dateOf(clock()), papers: pastPapers().map(({ file, url, scheme_file, scheme_url, scheme_from, enrolled, created, ...p }) => ({ ...p, pdf: Boolean(file), url: url || "", scheme: scheme_file ? "pdf" : scheme_url ? "link" : "", schemeUrl: scheme_url || "", schemeFrom: scheme_from, enrolled: Boolean(enrolled) })) });
    },
    // Adds or changes a paper. paper and scheme are { url } or { pdf }. Left out, the old one stays. scheme: null takes it away.
    "POST /api/admin/past-paper": async (req, res) => {
      sameSite(req);
      const input = await json(req, 2 * PDF_LIMIT * 1.4 + 20_000, "10 MB"), old = input.id === undefined || input.id === null ? null : pastPaper(input.id), d = details();
      const title = typed(input.title, 100, "title").toWellFormed(), year = input.year, last = Number(dateOf(clock()).slice(0, 4)) + 1;
      if (!title) throw new Refuse(400, "Write a title.");
      if (!Number.isInteger(year) || year < 1980 || year > last) throw new Refuse(400, `Write the year, from 1980 to ${last}.`);
      if (!["1", "2", "3", "ol"].includes(input.term)) throw new Refuse(400, "Choose the term, or O/L.");
      if (!Array.isArray(input.grades) || !input.grades.length) throw new Refuse(400, "Tick at least one grade.");
      const grades = [...new Set(input.grades.map((g) => gradeOf(g, d)))].sort((a, b) => a - b);
      if (!Array.isArray(input.lessons) || input.lessons.length > 20) throw new Refuse(400, "Write up to 20 lesson names.");
      const lessons = [...new Map(input.lessons.map((l) => typed(l, 60, "lesson names").toWellFormed()).filter(Boolean).map((l) => [l.toLowerCase(), l])).values()];
      if (typeof input.enrolled !== "boolean") throw new Refuse(400, "Choose who can see the paper.");
      if (!old && input.paper === undefined) throw new Refuse(400, "Add the paper as a link or a PDF.");
      const paper = input.paper === undefined ? null : sourceFrom(input.paper), scheme = input.scheme === undefined || input.scheme === null ? null : sourceFrom(input.scheme);
      const from = input.schemeFrom ? realDate(input.schemeFrom) : "";
      if (input.schemeFrom && !from) throw new Refuse(400, "Check the date for the marking scheme.");
      const files = [paper, scheme].filter((x) => x?.data);
      const id = keepFiles(files, (names) => {
        const place = (x, file, url) => (x ? [x.data ? names[files.indexOf(x)] : null, x.url ?? null] : [file ?? null, url ?? null]);
        const values = [title, year, input.term, JSON.stringify(grades), JSON.stringify(lessons), ...place(paper, old?.file, old?.url), ...(input.scheme === null ? [null, null] : place(scheme, old?.scheme_file, old?.scheme_url)), from, Number(input.enrolled)];
        if (!old) return Number(db.prepare("INSERT INTO past_papers (title, year, term, grades, lessons, file, url, scheme_file, scheme_url, scheme_from, enrolled, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...values, now()).lastInsertRowid);
        db.prepare("UPDATE past_papers SET title = ?, year = ?, term = ?, grades = ?, lessons = ?, file = ?, url = ?, scheme_file = ?, scheme_url = ?, scheme_from = ?, enrolled = ? WHERE id = ?").run(...values, old.id);
        return old.id;
      }, fileDir);
      if (old) dropFiles([paper && old.file, input.scheme !== undefined && old.scheme_file], fileDir);
      send(res, 200, { id });
    },
    "POST /api/admin/past-paper-remove": async (req, res) => {
      sameSite(req);
      const p = pastPaper((await json(req)).id);
      db.prepare("DELETE FROM past_papers WHERE id = ?").run(p.id);
      dropFiles([p.file, p.scheme_file], fileDir);
      send(res, 200, { ok: true });
    },
    "GET /api/admin/past-paper-open": (req, res, url) => {
      const p = pastPaper(url.searchParams.get("id")), scheme = url.searchParams.get("of") === "scheme";
      if (scheme && !hasScheme(p)) throw new Refuse(404, "There is no marking scheme.");
      openPaper(res, p, scheme);
    },

    // One student's report for a month, ready or not
    "GET /api/admin/report": (req, res, url) => {
      const s = person(url.searchParams.get("student")), months = reportMonths(s), month = url.searchParams.get("month") || months[0];
      if (!months.includes(month)) throw new Refuse(400, "Pick a month.");
      send(res, 200, { months, phone: s.phone, lang: familyLang(s.phone), report: reportOf(s, month) });
    },
    "POST /api/admin/report": async (req, res) => {
      sameSite(req);
      const input = await json(req), s = person(input.student), comment = lines(input.comment, 400, "comment");
      if (!reportMonths(s).includes(input.month)) throw new Refuse(400, "Pick a month.");
      if (typeof input.ready !== "boolean") throw new Refuse(400, "Choose if the family can see it.");
      db.prepare("INSERT INTO reports VALUES (?, ?, ?, ?) ON CONFLICT (student, month) DO UPDATE SET comment = excluded.comment, ready = excluded.ready").run(s.id, input.month, comment, Number(input.ready));
      send(res, 200, { report: reportOf(s, input.month) });
    },

    "GET /api/admin/students.csv": (req, res) => {
      const rows = db.prepare("SELECT * FROM people ORDER BY name COLLATE NOCASE").all();
      csv(res, "students", [["Name", "Town", "Age", "WhatsApp", "Grades", "Joined"], ...rows.map((s) => [shownName(s.name), s.town, s.age, phoneText(s.phone), gradesOf.all(s.id).map((g) => `Grade ${g.grade}`).join(", "), timeText(s.created)])]);
    },
    "GET /api/admin/payments.csv": (req, res) => {
      const states = { paid: "Paid", review: "Slip to check", rejected: "Slip refused", failed: "Card failed", started: "Card not finished", cancelled: "Cancelled" };
      const rows = db.prepare("SELECT * FROM orders ORDER BY created DESC").all();
      csv(res, "payments", [["Payment", "Date", "Name", "WhatsApp", "For", "Month", "Amount (LKR)", "Method", "Status", "Real or test", "Cash given on", "Recorded by", "Reason cancelled"], ...rows.map((o) => [o.id, timeText(o.created), shownName(o.name), phoneText(o.phone), o.kind === "enrol" ? "Enrolment fee" : `Grade ${o.grade}`, o.month, (o.cents / 100).toFixed(2), { card: "Card", cash: "Cash" }[o.method] || "Bank transfer", states[o.status] || o.status, o.mode === "live" ? "Real" : "Test", o.day, o.who, o.status === "cancelled" ? o.note : ""])]);
    },
    // The database and every uploaded file in one .tar
    "GET /api/admin/full-backup": (req, res) => sendBackup(res, { db, dataDir, name: `maths-site-full-backup-${dateOf(clock())}.tar`, made: now() }),
    // Only the database: small and quick. A whole, clean copy, made while the site runs. The copy on the server is removed at once.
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

  // With one language there is no language button, and nothing about choosing one
  const inLang = (html, lang) => translatePage(twoLanguages ? html : html.replace(/ *<(button class="lang"|p data-two-languages)[\s\S]*?<\/(?:button|p)>\n/g, ""), lang, twoLanguages ? ["en", "si"] : ["en"]);
  // The camera is closed on every page, and open only here: the QR scanner of the admin page, and "Take a photo" on the student pages
  const allowCamera = (res) => res.setHeader("Permissions-Policy", "camera=(self), microphone=()");
  // grade is for the page of one grade, /grade-8.html. All six are made from grade.html, with the number in the place of {n}.
  const page = (req, res, full, grade) => {
    const lang = chosenLang(req) || "en", written = fs.readFileSync(full, "utf8");
    const html = grade ? written.replaceAll("{n}", grade).replace(`<li><a href="grade-${grade}.html">`, `<li><a href="grade-${grade}.html" aria-current="page">`) : written;
    if (written.includes('src="student.js"')) allowCamera(res);
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache", "Content-Language": lang, Vary: "Cookie" });
    res.end(inLang(html, lang).replace("<html ", `<html data-version="${publicVersion()}" `));
  };
  const file = (res, full, cache = full.endsWith(".woff2") ? "public, max-age=2592000" : "no-cache") => {
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) throw new Refuse(404, "Page not found.");
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full).toLowerCase()] || "application/octet-stream", "Cache-Control": cache });
    fs.createReadStream(full).on("error", () => res.destroy()).pipe(res);
  };
  // Someone opened an address and it did not work: a page with the reason, not the bare answer the scripts get
  const problemPage = (req, res, status, words, lang) => {
    const safe = words.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), html = inLang(fs.readFileSync(path.join(PUBLIC, "problem.html"), "utf8"), lang).replace('<p id="why"></p>', () => `<p id="why">${safe}</p>`);
    res.writeHead(status, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
    // The address can be /api/..., so the links need the whole path
    res.end((staffOf(req) ? html.replace(/(<a class="btn" id="onward" href=")[^"]*(">)[^<]*/, "$1/admin$2Admin page") : html).replace(/ (href|src)="(?![/#])/g, ' $1="/'));
  };

  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    res.setHeader("Permissions-Policy", "camera=(), microphone=()");
    if (site.startsWith("https:")) res.setHeader("Strict-Transport-Security", "max-age=15552000");
    try {
      if (!URL.canParse(req.url, "http://x")) throw new Refuse(404, "Page not found.");
      const url = new URL(req.url, "http://x");
      const place = url.pathname.replace(/(.)\/$/, "$1");
      // For the host: is the site working? It also reads the database.
      if (place === "/health") {
        if (server.stopping) throw new Refuse(503, "The site is stopping.");
        db.prepare("SELECT COUNT(*) FROM students").get();
        return send(res, 200, { ok: true });
      }
      const better = mainAddress(req, site);
      if (better) {
        res.writeHead(301, { Location: better });
        return res.end();
      }
      if (place === "/admin" || place.startsWith("/api/admin")) {
        const staff = staffOf(req);
        if (!staff && place !== "/admin") throw new Refuse(401, "Log in as the teacher first.");
        if (!staff) {
          res.writeHead(302, { Location: "/account.html", "Cache-Control": "no-store" });
          return res.end();
        }
        if (!mayUse(staff, `${req.method} ${place}`)) throw new Refuse(403, "Sir has not turned this on for you.");
      }
      const route = routes[`${req.method} ${place}`];
      if (route) return await route(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") throw new Refuse(405, "Not allowed.");
      const full = path.join(PUBLIC, path.normalize(decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
      if (!full.startsWith(PUBLIC + path.sep)) throw new Refuse(404, "Page not found.");
      const grade = /^\/grade-(\d{1,2})\.html$/.exec(url.pathname)?.[1];
      if (grade && Object.hasOwn(details().classes, grade)) return page(req, res, path.join(PUBLIC, "grade.html"), grade);
      // The page of an older menu
      if (url.pathname === "/tutes.html") {
        res.writeHead(301, { Location: "/papers.html" });
        return res.end();
      }
      if (url.pathname === "/grade.html") {
        res.writeHead(302, { Location: "/courses.html" });
        return res.end();
      }
      if (full.endsWith(".html") && fs.existsSync(full)) return page(req, res, full);
      file(res, full);
    } catch (e) {
      const known = e instanceof Refuse;
      if (!known && !(e instanceof URIError)) log.error(e);
      if (res.headersSent) return res.destroy();
      // Sir's page is always in English
      const words = known ? e.message : "Something went wrong. Please try again.", lang = req.url.startsWith("/api/admin") ? "en" : chosenLang(req) || "en", status = known ? e.status : e instanceof URIError ? 400 : 500, said = languageNow().say(lang, words);
      if (req.method === "GET" && /\btext\/html\b/.test(req.headers.accept || "")) return problemPage(req, res, status, said, lang);
      send(res, status, { error: said });
    }
  }).on("close", () => db.close());
  server.sampleTools = { db, photoFrom, details }; // for samples.js
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "reset-login") {
  try {
    const { user, password } = await resetLogin(process.env);
    console.log(`User name: ${user}\nNew password: ${password}\nLog in with these, then change the password under Settings > Login details.`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
} else if (process.argv[1] === fileURLToPath(import.meta.url) && /^samples-(add|remove)$/.test(process.argv[2])) {
  try { console.log(await samplesCommand(process.argv[2], process.env, createApp)); } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { online, problems, notes } = checkSettings(process.env), port = Number(process.env.PORT) || 3000;
  if (problems.length) {
    console.error(`The site did not start. Fix ${problems.length === 1 ? "this setting" : `these ${problems.length} settings`} first (see HOSTING.md):\n${problems.map((p, i) => `  ${i + 1}. ${p}`).join("\n")}`);
    process.exit(1);
  }
  for (const note of notes) console.log(`Note: ${note}`);
  restoreIfAsked(dataFolder(process.env));
  const server = createApp(process.env, { apiBase: process.env.PAYMENTS_LK_API_BASE });
  // Longer than the 60 seconds the host keeps a quiet connection, so it never sends a visit to one that is just closing
  if (online) server.keepAliveTimeout = 65_000;
  server.listen(port, online ? "0.0.0.0" : undefined, () => console.log(online ? `Website running at ${process.env.SITE_URL} (port ${port})` : `Website running at http://localhost:${port}`));
  // The host sends SIGTERM before an update or restart. Ctrl+C sends SIGINT; pressing it again stops at once.
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, async () => {
    if (server.stopping) return signal === "SIGINT" && process.exit(1);
    console.log("Stopping. Waiting for visits to finish...");
    await shutDown(server);
    console.log("Stopped cleanly.");
    process.exit(0);
  });
}
