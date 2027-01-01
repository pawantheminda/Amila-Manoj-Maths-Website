// The text of the site. While TWO_LANGUAGES in server.js is on, every text must be in public/words.js in English and in Sinhala.
// While it is off, only the English is needed, and these tests do not look for Sinhala.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import { createApp, translatePage, TWO_LANGUAGES } from "../server.js";

const PUBLIC = new URL("../public/", import.meta.url), read = (f) => fs.readFileSync(new URL(f, PUBLIC), "utf8");
const { WORDS, Language } = vm.runInNewContext(`${read("words.js")}\n${read("language.js")}\n;({ WORDS, Language })`);
const SINHALA = /[\u0D80-\u0DFF]/, LETTER = /[a-z]/i;
const list = (what, items) => TWO_LANGUAGES && assert.deepEqual([...new Set(items)], [], `${what}. Add it to public/words.js`);

// Names that are the same in both languages
const SAME = ["Enjoy with", "Mathematics", "Online", "Physical", "Enjoy with Mathematics", "Enjoy with Mathematics, Amila Manoj", "Amila Manoj", "WhatsApp", "Facebook", "YouTube", "Zoom", "Quiz", "Quizzes", "quiz", "Store", "O/L"];
// The parts of server.js that only sir's page uses, which is in English, and body and lines, which are looked at below
const SIR_ONLY = ["resetLogin", "createApp", "body", "lines", "typed", "checked", "httpsLink", "allOrNone", "pageLink", "priceOf", "classOf", "settingsOf", "contactOf", "record", "person", "timeOf", "quizFrom", "whole", "testOf", "sourceFrom", "hallDate", "userName", "teacherQuiz", "wholeNumber", "textLines", "webParts", "mapOf", "album"];

test("words: each text has English and Sinhala, with the same {values}", () => {
  const values = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
  const tags = (s) => [...s.matchAll(/<[^>]+>/g)].map((m) => m[0]).sort().join();
  for (const [key, line] of Object.entries(WORDS)) {
    const [en, si] = typeof line === "string" ? [key, line] : [line.en, line.si];
    assert.ok(en?.trim(), `"${key}" needs English`);
    if (!TWO_LANGUAGES && !si?.trim()) continue;
    assert.ok(si?.trim(), `"${key}" needs both languages`);
    assert.ok(!SINHALA.test(en), `"${key}": the English has Sinhala letters`);
    assert.ok(SINHALA.test(si) || SAME.includes(key) || !LETTER.test(key.replace(/\{\w+\}/g, "")), `"${key}" is not in Sinhala`);
    assert.equal(values(en), values(key), `"${key}": the English has other {values}`);
    assert.equal(values(si), values(key), `"${key}": the Sinhala has other {values}`);
    assert.equal(tags(si), tags(key), `"${key}": the Sinhala has other links or bold words`);
  }
});

test("words: every text on the pages is there", () => {
  const missing = [];
  for (const f of fs.readdirSync(PUBLIC).filter((x) => x.endsWith(".html"))) {
    const html = read(f).replace(/<html[^>]*>/, "").replace(/<!--[\s\S]*?-->|<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<(\w+)\b[^>]* lang="(?:en|si)"[^>]*>[\s\S]*?<\/\1>/g, "")
      .replace(/<(p|li|h1|label)\b[^>]*>([\s\S]*?)<\/\1>/g, (all, tag, inside) => (inside.includes("<") && Object.hasOwn(WORDS, inside.trim()) ? "" : all))
      .replace(/(<svg\b[^>]*>)[\s\S]*?<\/svg>/g, "$1");
    for (const [, text] of [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/ (?:placeholder|aria-label|alt|title)="([^"]+)"/g), ...html.matchAll(/<meta (?:name="description"|property="og:\w+") content="([^"]+)"/g)]) {
      for (const words of text.trim().split(" | ")) {
      assert.ok(!SINHALA.test(words), `${f}: Sinhala belongs in words.js: ${words}`);
      if (LETTER.test(words.replace(/&\w+;/g, "")) && !SAME.includes(words) && !Language.find(words)) missing.push(`${f}: ${words}`);
      }
    }
  }
  list("These texts are missing", missing);
});

// The strings of a script, with ${...} as {n}. Good enough for the simple strings here.
const strings = (code) => {
  const clean = code.replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\/|\s\/\/ .*$/gm, "");
  return [...clean.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.|\$\{(?:[^{}`]|\{[^{}]*\}|`[^`]*`)*\}|\$)*)`/g)].map((m) => m[1] ?? m[2]);
};
test("words: every text in the scripts of the public and student pages is there", () => {
  const missing = [], scripts = fs.readdirSync(PUBLIC).filter((f) => f.endsWith(".js") && !/^(admin|words|details|sw)/.test(f));
  // The question on the home page is a maths question, so it stays in English. The rest are for sir, while a detail is still missing.
  const fine = ["Yes! 90° + 30° = 120°, and 180° − 120° = 60°.", "Not yet. Add 90° and 30°, then take that away from 180°.", "Qualifications and years of teaching", "What a student says about the class", "Student name, result and year"];
  for (const f of scripts) {
    const code = read(f);
    for (const [, text] of code.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)) if (!Language.find(text)) missing.push(`${f}: ${text}`);
    assert.ok(!SINHALA.test(code), `${f}: Sinhala belongs in words.js`);
    // Anything that reads like a sentence or a label, and is not in words.js
    for (const text of strings(code)) if (/\{\w+\}/.test(text) && !text.includes("${") && !Object.hasOwn(WORDS, text)) missing.push(`${f}: ${text}`);
    for (const text of strings(code)) if (/^[A-Z✓✗][a-z]*( \S+)+[.?!]?$|^[A-Z][a-z]+ /.test(text) && !fine.includes(text) && !Language.find(text) && !Language.find(text.trim())) missing.push(`${f}: ${text}`);
  }
  list("These texts are missing", missing);
});

test("words: every message the server sends to students is there", () => {
  const code = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8"), missing = [];
  let part = "";
  for (const line of code.split("\n")) {
    part = /^ {0,2}(?:export )?(?:async )?(?:const|function) (\w+)/.exec(line)?.[1] ?? /^ {4}"\w+ ([^"]+)"/.exec(line)?.[1] ?? part;
    if (part.startsWith("/api/admin") || part === "/admin" || part === "/api/webhook" || SIR_ONLY.includes(part)) continue;
    for (const [, rest] of line.matchAll(/(?:Refuse\(\d+|(?<![\w.])text\([^,]+, \d+, \d+), (.*)/g)) {
      for (const text of strings(rest).filter((s) => s.length > 2 && /[A-Z]/.test(s))) {
        let i = 0;
        const key = text.replace(/\$\{(?:[^{}`]|\{[^{}]*\}|`[^`]*`)*\}/g, () => `${++i}`); // the server looks a number up as {n}
        if (!Language.find(key)) missing.push(`${part}: ${text}`);
      }
    }
  }
  // Made from parts, so they are not found above
  for (const text of ["That file is too big. Use one under 12 MB.", "Check the question. It is missing or too long.", "Something went wrong. Please try again."]) if (!Language.find(text)) missing.push(text);
  list("These messages are missing", missing);
});

// The real site, with its own empty data
// app is the site as it is now. two is the same with both languages on, so they still work when sir wants them back.
let app, base, dir, two;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "words-"));
  app = createApp({ DATA_DIR: dir, ADMIN_PASSWORD: "a-long-password", TRUST_PROXY: "" }, { log: { error() {}, log() {} } });
  const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
  base = await listen(app);
  two = { app: createApp({ DATA_DIR: path.join(dir, "two"), ADMIN_PASSWORD: "a-long-password", TRUST_PROXY: "" }, { log: { error() {}, log() {} }, twoLanguages: true }) };
  two.base = await listen(two.app);
});
after(async () => { for (const s of [app, two.app]) { const closed = new Promise((r) => s.close(r)); s.closeAllConnections(); await closed; } fs.rmSync(dir, { recursive: true, force: true }); });
const get = (p, cookie = "", at = base) => fetch(at + p, { headers: { Cookie: cookie }, redirect: "manual" });
const post = (p, v, cookie = "", at = base) => fetch(at + p, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(v) });
const pageAt = get, sendAt = post;
const cookies = (res) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
const PAGES = fs.readdirSync(PUBLIC).filter((f) => f.endsWith(".html"));

test("language: pages come in the chosen one, and English pages are just as they are written", async () => {
  const get = (p, cookie) => pageAt(p, cookie, two.base), post = (p, v, cookie) => sendAt(p, v, cookie, two.base), base = two.base;
  for (const f of PAGES.filter((x) => x !== "offline.html")) {
    assert.equal(translatePage(read(f), "en"), read(f), f);
    // grade.html is only the pattern for /grade-6.html to /grade-11.html
    const pattern = f === "grade.html", own = pattern ? read(f).replaceAll("{n}", "8") : read(f);
    const res = await get(`/${pattern ? "grade-8.html" : f}`, "lang=si"), html = await res.text();
    assert.match(html, /<html data-version="\w+" lang="si">/, f);
    assert.equal(res.headers.get("vary"), "Cookie", "an English copy is never used for a Sinhala page");
    if (Language.find(/<title>([^|<]+?) \|/.exec(own)[1])) assert.match(html, /<title>[^<]*[\u0D80-\u0DFF][^<]*<\/title>|<title>Quiz \| /, f);
    assert.match(html, /<footer(?:(?!<\/footer>)[\s\S])*පෞද්ගලිකත්වය<\/a>/, f);
    if (f !== "checkin.html") assert.match(html, /<button class="lang" id="lang"/, f);
    // The same links, boxes and scripts in both
    const parts = (s) => [...s.matchAll(/ (?:id|href|src|name)="[^"]*"/g)].map((m) => m[0]).sort().join("\n");
    assert.equal(parts(html), parts(own), f);
  }
  assert.match(await (await get("/index.html", "lang=xx")).text(), /lang="en"/);
  assert.match(await (await get("/courses.html", "lang=si")).text(), /<h2>6 ශ්‍රේණිය ගණිතය<\/h2>/);
});

test("language: messages follow it, sir's page stays English, and it goes with the account", async () => {
  const get = (p, cookie) => pageAt(p, cookie, two.base), post = (p, v, cookie) => sendAt(p, v, cookie, two.base), base = two.base;
  const wrong = async (p, v, cookie) => (await (await post(p, v, cookie)).json()).error;
  assert.match(await wrong("/api/login", { user: "0770000000", password: "x" }, "lang=si"), SINHALA);
  assert.doesNotMatch(await wrong("/api/login", { user: "0770000000", password: "x" }), SINHALA);
  assert.match(await wrong("/api/signup", { name: "Si One", town: "Galle", age: 12, phone: "0770000001", password: "abc" }, "lang=si"), /ඉලක්කම් 6ක්/);
  for (const lang of ["fr", "", null, ["si"]]) assert.equal((await post("/api/language", { lang })).status, 400);
  assert.equal((await fetch(`${base}/api/language`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: '{"lang":"si"}' })).status, 403);

  const sign = (name, phone, cookie) => post("/api/signup", { name, town: "Galle", age: 12, phone, password: "kite-4242" }, cookie);
  const [session] = cookies(await sign("Si One", "0770000001", "lang=si")), [plain] = cookies(await sign("En Two", "0770000002"));
  const sir = cookies(await post("/api/login", { user: "sir", password: "a-long-password" })).find((c) => c.startsWith("teacher=")) + "; lang=si";
  const langs = async () => Object.fromEntries((await (await get("/api/admin/students", sir)).json()).students.map((s) => [s.name, s.lang]));
  assert.deepEqual(await langs(), { "En Two": "en", "Si One": "si" });
  // A new phone gets the language of the account
  assert.ok(cookies(await post("/api/login", { user: "0770000001", password: "kite-4242" })).includes("lang=si"));
  assert.equal(cookies(await post("/api/login", { user: "0770000002", password: "kite-4242" })).some((c) => c.startsWith("lang=")), false);
  const res = await post("/api/language", { lang: "en" }, session);
  assert.match(res.headers.get("set-cookie"), /^lang=en;.*Max-Age=31536000/);
  assert.equal((await post("/api/language", { lang: "si" }, plain)).status, 200);
  assert.deepEqual(await langs(), { "En Two": "si", "Si One": "en" });

  assert.match(await (await get("/admin", sir)).text(), /<html lang="en">[\s\S]*Log out/);
  assert.equal((await (await get("/api/admin/slip?order=x", sir)).json()).error, "There is no slip.");
  assert.doesNotMatch(await (await get("/words.js")).text(), SINHALA, "an English page does not download the Sinhala");
  for (const p of [await get("/words.js", "lang=si"), await get("/words.js?all", sir)]) assert.match(await p.text(), SINHALA);
});

test("language: while it is off, everyone gets English, also a family that chose Sinhala, and there is no button", { skip: TWO_LANGUAGES }, async () => {
  for (const f of PAGES) {
    const res = await get(`/${f === "grade.html" ? "grade-8.html" : f}`, "lang=si"), html = await res.text();
    assert.match(html, /<html data-version="\w+" lang="en">/, f);
    assert.ok(!SINHALA.test(html) && !html.includes('class="lang"') && !html.includes("data-two-languages"), f);
  }
  const problem = await (await fetch(`${base}/nothing`, { headers: { Accept: "text/html", Cookie: "lang=si" } })).text();
  assert.ok(/lang="en"/.test(problem) && !SINHALA.test(problem) && !problem.includes('class="lang"'));
  for (const p of ["/words.js", "/words.js?all"]) assert.doesNotMatch(await (await get(p, "lang=si")).text(), SINHALA, p);
  assert.equal((await (await post("/api/login", { user: "0770000009", password: "x" }, "lang=si")).json()).error, "The number, user name or password is wrong.");
  assert.equal((await post("/api/language", { lang: "si" })).status, 404);
  const signed = await post("/api/signup", { name: "Si Family", town: "Galle", age: 12, phone: "0770000009", password: "kite-4242" }, "lang=si");
  assert.equal(signed.status, 200);
  const db = new DatabaseSync(path.join(dir, "site.db"));
  db.exec("UPDATE families SET lang = 'si'"); // as chosen before
  db.close();
  const again = await post("/api/login", { user: "0770000009", password: "kite-4242" });
  assert.ok(!cookies(again).some((c) => c.startsWith("lang=")));
  const sir = cookies(await post("/api/login", { user: "sir", password: "a-long-password" })).find((c) => c.startsWith("teacher="));
  assert.deepEqual((await (await get("/api/admin/students", sir)).json()).students.map((x) => x.lang), ["en"], "WhatsApp messages are in English");
  assert.equal((await (await get("/api/admin/report?student=1", sir)).json()).lang, "en");
});

test("language: dates, times and the WhatsApp report are right in both", () => {
  const all = vm.runInNewContext(`${read("words.js")}\n${read("language.js")}\n${read("report-tools.js")}\n;({ Language, ReportTools })`, { document: { documentElement: { lang: "en" } } });
  const parts = { weekday: "long", day: "numeric", month: "long" };
  assert.deepEqual([all.Language.date("en", "2027-01-05", parts), all.Language.date("si", "2027-01-05", parts), all.Language.date("si", "2027-01-05", { month: "long", year: "numeric" })], ["Tuesday 5 January", "ජනවාරි 5 අඟහරුවාදා", "2027 ජනවාරි"]);
  assert.deepEqual([0, 570, 720, 1005].map((m) => all.Language.time("en", m)), ["12.00 AM", "9.30 AM", "12.00 PM", "4.45 PM"]);
  assert.equal(all.Language.time("si", 1005), "ප.ව. 4.45");
  assert.equal(all.Language.say("si", "Grade {n}", { n: "{name}", name: "x" }), "{name} ශ්‍රේණිය", "a name with { } in it is not filled in again");
  const report = { student: { name: "Nimal" }, month: "2027-01", physical: [{ joined: true }, { joined: false }], classes: [], marks: [], homework: [], payments: [{ grade: 8, status: "none" }], comment: "Good work" };
  assert.match(all.ReportTools.message(report, "", "en"), /Nimal for January 2027\.[\s\S]*Came to 1 of 2[\s\S]*Grade 8 fee: Not paid/);
  const si = all.ReportTools.message(report, "", "si");
  assert.match(si, /Nimal ගේ 2027 ජනවාරි[\s\S]*2න් 1කට ආවා[\s\S]*8 ශ්‍රේණියේ ගාස්තුව: ගෙවා නැත/);
  assert.deepEqual([...si.matchAll(/[a-z]{4,}/gi)].map((m) => m[0]).filter((w) => !["Nimal", "Physical", "Online", "Quiz"].includes(w)), ["Good", "work"], "only what sir typed is in English");
});

test("phone app: the name, colours and icons are right, and every page has them", async () => {
  const res = await get("/app.webmanifest"), app = await res.json();
  assert.match(res.headers.get("content-type"), /^application\/manifest\+json/);
  assert.deepEqual([app.display, app.scope, app.start_url], ["standalone", "/", "/classes.html"]);
  const size = (f) => { const b = fs.readFileSync(new URL(f, PUBLIC)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  for (const i of app.icons) assert.equal(size(i.src), i.sizes, i.src);
  assert.ok(app.icons.some((i) => i.purpose === "maskable"));
  assert.equal(size("images/logo-180.png"), "180x180");
  for (const f of PAGES.filter((x) => x !== "offline.html")) for (const part of ['<link rel="manifest" href="app.webmanifest">', '<link rel="apple-touch-icon" href="images/logo-180.png">', `<meta name="theme-color" content="${app.theme_color}">`, '<script src="app.js"></script>']) assert.ok(read(f).includes(part), `${f}: ${part}`);
});

test("phone app: only the no-internet page is kept, and a new version is noticed", async () => {
  // Runs the real sw.js with a stand-in for the browser
  const kept = new Map(), on = {}, sw = await (await get("/sw.js")).text();
  let offline = false, claimed = false, skipped = false;
  const at = (x) => new URL(typeof x === "string" ? x : x.url, base).pathname;
  const box = (name) => ({ add: async (x) => kept.get(name).set(at(x), "the offline page"), put: () => assert.fail("nothing else is kept") });
  vm.runInNewContext(sw, {
    addEventListener: (name, f) => { on[name] = f; }, skipWaiting: () => { skipped = true; }, clients: { claim: () => { claimed = true; } }, Response: { error: () => "error" },
    Request: class { constructor(url) { this.url = url; } }, fetch: async (r) => { if (offline) throw new TypeError("offline"); return `from the server: ${r.url}`; },
    caches: { open: async (n) => { if (!kept.has(n)) kept.set(n, new Map()); return box(n); }, keys: async () => [...kept.keys()], delete: async (n) => kept.delete(n), match: async (p) => [...kept.values()].map((c) => c.get(p)).find(Boolean) }
  });
  const run = async (name, more = {}) => { let done; on[name]({ ...more, waitUntil: (p) => { done = p; }, respondWith: (p) => { done = p; } }); return done; };
  kept.set("offline-old", new Map([["/offline.html", "an old page"]]));
  await run("install");
  await run("activate");
  const open = (url, mode = "navigate", method = "GET") => run("fetch", { request: { url, mode, method } });
  for (const p of ["/classes.html", "/marks.html", "/api/join?grade=8"]) assert.equal(await open(p), `from the server: ${p}`);
  offline = true;
  assert.equal(await open("/classes.html"), "the offline page");
  for (const [p, mode] of [["/api/me", "cors"], ["/api/homework/work?id=1", "no-cors"], ["/style.css", "no-cors"]]) assert.equal(await open(p, mode), undefined, "left to the browser");
  assert.deepEqual([...kept.values()].map((c) => [...c.keys()]), [["/offline.html"]], "one page, and the old one is gone");
  assert.ok(skipped && claimed, "a new version starts at once");

  const { version } = await (await get("/api/version")).json();
  assert.ok(sw.includes(`"${version}"`) && !sw.includes("{version}"));
  assert.ok((await (await get("/classes.html")).text()).includes(`data-version="${version}"`));
  for (const p of ["/", "/classes.html", "/sw.js", "/app.js", "/style.css", "/words.js"]) assert.equal((await get(p)).headers.get("cache-control"), "no-cache", p);
  for (const p of ["/api/me", "/api/marks", "/api/homework?id=1", "/api/report", "/api/join?grade=8", "/api/card", "/details.js"]) assert.equal((await get(p)).headers.get("cache-control"), "no-store", p);

  const page = await (await get("/offline.html")).text();
  assert.match(page, /<h1>No internet<\/h1>/);
  assert.match(await (await get("/offline.html", "", two.base)).text(), /<h1>No internet<\/h1>[\s\S]*<section lang="si">[\s\S]*<h1>Internet නැහැ<\/h1>/);
  assert.doesNotMatch(page, /<script|<link|src=/, "it needs no other file");
});

test("language: money with cents, and the time of the physical class", () => {
  const code = read("site.js"), hall = vm.runInNewContext(`${read("words.js")}\n${read("language.js")}\n${code.slice(code.indexOf("const hallTime"), code.indexOf("\n{"))}\n;({ Language, hallTime })`, { document: { documentElement: { lang: "si" } } });
  assert.deepEqual([200000, 250050, 12345678].map(hall.Language.amount), ["2,000", "2,500.50", "123,456.78"]);
  assert.equal(hall.hallTime({ hallTime: "8.00 AM to 1.30 PM" }), "පෙ.ව. 8.00 සිට ප.ව. 1.30 දක්වා");
  for (const other of ["", "8 to 10 in the morning"]) assert.equal(hall.hallTime({ hallTime: other }), other);
});

test("menu: every page has the same one, in the right order, and each link has a page", async () => {
  const menuOf = (html) => /<nav id="menu"[\s\S]*?<\/nav>/.exec(html)?.[0], plain = (menu) => menu.replaceAll(' aria-current="page"', ""), home = plain(menuOf(read("index.html")));
  const links = [...home.matchAll(/<a href="([^"]+)">([^<]+)|<button[^>]*>([^<]+?) </g)].map((m) => m[2] || `[${m[3]}]`);
  assert.deepEqual(links, ["Home", "[Classes]", "Physical Classes", "Online Classes", "[Grades]", ...[6, 7, 8, 9, 10, 11].map((g) => `Grade ${g}`), "Results", "Our Students", "Why Us", "Contact"]);
  for (const f of PAGES) {
    const html = read(f), menu = menuOf(html);
    assert.match(html, / \| Enjoy with Mathematics<\/title>|<title>Enjoy with Mathematics \| /, f);
    if (["offline.html", "checkin.html", "problem.html"].includes(f)) continue;
    assert.equal(plain(menu), home, f);
    assert.match(html, /<a class="logo" href="index\.html" aria-label="Enjoy with Mathematics, Amila Manoj"><img src="images\/logo\.svg" alt="" width="54" height="54"><span class="name"><b>Enjoy with <i>Mathematics<\/i><\/b> <small>Amila Manoj<\/small><\/span><\/a>/, f);
  }
  const hrefs = [...home.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  for (const p of [...hrefs, "courses.html", "papers.html"]) {
    const res = await get(`/${p}`), html = await res.text();
    assert.equal(res.status, 200, p);
    if (hrefs.includes(p)) assert.deepEqual([...menuOf(html).matchAll(/href="([^"]+)" aria-current="page"/g)].map((m) => m[1]), [p], "only this page is marked");
    for (const old of ["courses.html", "papers.html", "privacy.html"]) assert.ok(/<footer class="base">[\s\S]*?<\/footer>/.exec(html)[0].includes(`href="${old}"`), `${p}: ${old}`);
  }
  // Addresses from before
  for (const id of ["classes", "results", "contact", ...[6, 7, 8, 9, 10, 11].map((g) => `grade-${g}`)]) assert.ok(read("index.html").includes(` id="${id}"`), `/#${id}`);
  for (const p of ["/grade-5.html", "/grade-12.html", "/grade-06.html"]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get("/grade.html")).headers.get("location"), "/courses.html");
  const tutes = await get("/tutes.html");
  assert.deepEqual([tutes.status, tutes.headers.get("location")], [301, "/papers.html"]);
  assert.match(await (await get("/grade-8.html", "lang=si", two.base)).text(), /8 ශ්‍රේණිය ගණිතය \| Enjoy with Mathematics<\/title>[\s\S]*data-grade="8"/);
});

test("menu: on a computer it is in the middle of the space between the name and the button, 48px or more from both", () => {
  const css = read("style.css");
  assert.match(css, /\.bar:has\(> nav\) \{ display: grid; grid-template-columns: auto 1fr auto; gap: 0 48px; \}\s*\.bar > nav \{ justify-self: center; \}/);
  assert.match(css, /\.bar:not\(:has\(> \.lang\)\) > \.logo \{[^}]*white-space: nowrap/);
});
test("footer: every public page has the same one, and only papers.html has the student one too", () => {
  const footers = (f) => [...read(f).matchAll(/<footer class="(\w+)">[\s\S]*?<\/footer>/g)], [[home]] = footers("index.html");
  assert.deepEqual([...home.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["index.html", "physical.html", "online.html", "courses.html", "papers.html", "results.html", "students.html", "why.html", "contact.html", "account.html", "privacy.html"]);
  for (const f of PAGES.filter((x) => x !== "offline.html")) {
    const all = footers(f), student = /<body class="[^"]*\bstudent\b/.test(read(f));
    assert.deepEqual(all.map((m) => m[1]), student ? ["foot"] : f === "papers.html" ? ["base", "foot"] : ["base"], f);
    if (student) continue;
    assert.equal(all[0][0], home, f);
    for (const script of ["details.js", "site.js"]) assert.ok(read(f).includes(`src="${script}"`), `${f}: ${script}`);
  }
});

test("pictures: one file has a maths tool for every grade, and every page that shows one loads it", async () => {
  const tools = vm.runInNewContext(`${read("tools.js")}\n;Tools`), names = [6, 7, 8, 9, 10, 11, "pi"];
  assert.equal(new Set(names.map(tools.inside)).size, names.length, "each one is a different drawing");
  for (const n of names) assert.doesNotMatch(tools.svg(n) + tools.inside(n), /class="eye"/, `${n} has no face`);
  for (const n of names.slice(0, 6)) { const top = tools.smiling(n); assert.equal(top.match(/class="eye"/g).length, 2, `${n} has two eyes at the top of the home page`); assert.ok(top.startsWith(tools.inside(n).slice(0, -4)), `${n} is the same drawing with a face`); }
  assert.equal(read("index.html").match(/<svg class="friends"[\s\S]*?<\/svg>/)[0].match(/data-tool="\d+"/g).length, 6);
  assert.equal(new Set([6, 7, 8, 9, 10, 11].map(tools.colour)).size, 6, "each grade keeps its own colour");
  assert.equal(tools.svg(0), tools.svg("pi"), "the pi sign when there is no grade");
  for (const [f, html] of [...PAGES.map((x) => [x, read(x)]), ["admin.html", fs.readFileSync(new URL("../admin.html", import.meta.url), "utf8")]]) {
    const at = html.search(/src="\/?tools\.js"/), shell = html.search(/src="\/?shell\.js"/);
    if (shell > 0 || (html.includes("data-tool") && f !== "offline.html")) assert.ok(at > 0 && (shell < 0 || at < shell), `${f} loads tools.js first`);
    for (const [, n] of html.matchAll(/data-tool="(\w+)"/g)) assert.ok(names.map(String).includes(n), `${f}: ${n}`);
  }
  // A phone keeps this page by itself, so it holds a copy
  assert.ok(read("offline.html").includes(tools.inside("pi")), "offline.html has the same pi sign");
});

test("student pages: an empty list has its card, and only these pages have the student menu", () => {
  for (const [f, title] of [["homework.js", "No homework yet"], ["quiz.js", "No quizzes yet"], ["marks.js", "No marks yet"], ["questions.js", "No questions yet"], ["papers.js", "No past papers yet"]]) assert.ok(read(f).includes(`Student.empty(me, t("${title}")`), f);
  // Every page with the student menu has a bottom line for student.js to change, and no other page loads it
  for (const f of PAGES.filter((x) => read(x).includes('src="student.js"'))) assert.match(read(f), /<footer class="foot"><p><a class="foot-logo" href="index\.html"[^>]*><img src="images\/logo\.svg" alt=""[^>]*><span class="name"><b>Enjoy with <i>Mathematics<\/i><\/b> <small>Amila Manoj<\/small><\/span><\/a><\/p>/, f);
  for (const f of ["index.html", "courses.html", "privacy.html"]) assert.ok(!read(f).includes("student.js"), f);
});

test("breadcrumb: the same one on the public pages, with the real path, and every part but the last is a link", () => {
  const own = (html) => /<nav class="path" aria-label="Breadcrumb"><ol>([\s\S]*?)<\/ol><\/nav>/.exec(html)?.[1], home = "Home index.html", classes = (name) => `${name} courses.html`;
  const paths = { "courses.html": [home, "All classes"], "physical.html": [home, classes("Classes"), "Physical Classes"], "online.html": [home, classes("Classes"), "Online Classes"], "grade.html": [home, classes("Grades"), "Grade {n} maths"], "papers.html": [home, "Past papers"], "results.html": [home, "Results"], "students.html": [home, "Our Students"], "why.html": [home, "Why Us"], "contact.html": [home, "Contact"] };
  for (const f of PAGES) {
    const inside = own(read(f));
    if (!paths[f]) { assert.equal(inside, undefined, f); continue; }
    const parts = [...inside.replace(/<svg aria-hidden="true"[\s\S]*?<\/svg>/g, "").matchAll(/<li>(?:<a href="([^"]+)">([^<]+)<\/a>|<span aria-current="page">([^<]+)<\/span>)<\/li>/g)].map((m) => m[3] || `${m[2]} ${m[1]}`);
    assert.deepEqual(parts, paths[f], f);
    assert.match(read(f), /<section class="all-top[^>]*>\s*<div class="wrap">\s*<nav class="path"/, `${f}: above the heading`);
  }
});

test("past papers page: the top, the filters and the cards are as on All Classes, for visitors and students", () => {
  const html = read("papers.html"), code = read("papers.js"), css = read("style.css");
  assert.match(html, /<section class="all-top papers-top">[\s\S]*<h1>Past papers<\/h1><p class="pill" id="count" role="status"><\/p>[\s\S]*<p class="lead intro">Papers and marking schemes to download\.<\/p>/);
  assert.match(html, /placeholder="Search by title, lesson or year"/);
  for (const id of ["filters", "year", "lesson", "clear", "locked"]) assert.match(html, new RegExp(`id="${id}"[^>]* hidden>`), `${id} waits until it is needed`);
  assert.match(code, /\$\("#locked"\)\.hidden = !value\.locked/);
  assert.match(code, /\[0, 6, 7, 8, 9, 10, 11\]\.map\(pick\)/);
  assert.match(css, /\.student \.papers-top :is\(\.path, \.intro, \.tool\) \{ display: none; \}/);
});

test("grade page: each grade has its colour from the start, and a part without saved details waits", () => {
  const tools = vm.runInNewContext(`${read("tools.js")}\n;Tools`), css = read("style.css"), html = read("grade.html"), code = read("pages.js");
  for (const g of [6, 7, 8, 9, 10, 11]) assert.ok(css.includes(`[data-grade="${g}"] { --c: ${tools.colour(g)}; }`), `Grade ${g} is as in tools.js`);
  for (const id of ["has-online", "has-physical", "grade-ask", "soon-part", "online-part", "physical-part", "fee-new", "lessons-part", "papers-part"]) assert.match(html, new RegExp(`id="${id}"[^>]* hidden>`), id);
  assert.equal(html.match(/data-enrol href="my-classes\.html#grade-\{n\}">Enrol in Grade \{n\}</g).length, 2, "both buttons go where enrolling always was");
  assert.match(code, /fetch\("\/api\/papers"\)[\s\S]*slice\(0, 3\)/);
});

test("tutes: no page, script or screen says anything about them", () => {
  const files = [...fs.readdirSync(PUBLIC).filter((f) => /\.(html|js|css|webmanifest)$/.test(f)).map((f) => [f, read(f)]), ["admin.html", fs.readFileSync(new URL("../admin.html", import.meta.url), "utf8")]];
  for (const [f, text] of files) assert.doesNotMatch(text, /(?<!insti)tute|ටියුට/i, f);
  // Past papers has the whole width in their place, with a maths tool without a face
  assert.match(read("index.html"), /<article class="wide"><span class="tool" data-tool="6"><\/span><div><h2>Past papers<\/h2><p>[^<]+<\/p><\/div><a class="line" href="papers\.html">See the papers<\/a><\/article>/);
});

test("pictures: nothing is left of the old grade shapes", () => {
  const files = fs.readdirSync(PUBLIC).filter((f) => /\.(html|js|css)$/.test(f)).map((f) => [f, read(f)]);
  for (const [f, text] of files) assert.doesNotMatch(text, /<polygon|(hexa|hepta|octa|nona|deca)gon|own shape|which shape|හැඩ|ෂඩාස්/i, f);
});
test("fonts: Kalam is only for the line under the main heading of the public pages and sir's message on Why Us, Archivo is for the rest, and all come from our own server", () => {
  const folder = new URL("../public/", import.meta.url), read = (f) => fs.readFileSync(new URL(f, folder), "utf8"), css = read("style.css");
  const pages = fs.readdirSync(folder).filter((f) => f.endsWith(".html"));
  assert.deepEqual(pages.filter((f) => /class="[^"]*\bintro\b/.test(read(f))).sort(), ["contact", "courses", "grade", "index", "online", "papers", "physical", "privacy", "results", "students", "why"].map((f) => `${f}.html`));
  for (const f of pages) assert.ok((read(f).match(/class="[^"]*\bintro\b/g) || []).length <= 1, f);
  for (const rule of css.match(/^[^@\n]*\{[^}]*Kalam[^}]*\}/gm)) assert.match(rule, /^\.(intro|sir-words):lang\(en\) /);
  for (const f of fs.readdirSync(folder).filter((x) => /\.(html|js|css)$/.test(x))) assert.doesNotMatch(read(f), /lexend/i, f);
  assert.match(css, /^body \{[^}]*font: 17px\/1\.6 Archivo, "Noto Sans Sinhala", sans-serif/m);
  assert.match(read("qr-tools.js"), /Archivo, "Noto Sans Sinhala"/);
  assert.doesNotMatch(css + read("admin.css"), /url\(["']?(https?:)?\/\//);
  for (const [, file] of css.matchAll(/url\((fonts\/[^)]+)\)/g)) { assert.equal(fs.readFileSync(new URL(file, folder)).toString("latin1", 0, 4), "wOF2", file); assert.ok(read("fonts/OFL.txt").includes(file.slice(6)), `the licence names ${file}`); }
});

test("contact page: each part waits for what sir saved, and the question goes only to WhatsApp", () => {
  const html = read("contact.html"), code = read("site.js"), form = /<form class="ask-form" id="ask-sir"[\s\S]*?<\/form>/.exec(html)[0];
  for (const id of ["contact-cards", "card-whatsapp", "card-call", "card-visit", "contact-soon", "contact-ask", "contact-more"]) assert.match(html, new RegExp(`id="${id}" hidden>`), `${id} waits until it is needed`);
  assert.match(html, /<a class="line" target="_blank" rel="noopener" hidden>Open in Google Maps<\/a>/, "no map link, no button");
  assert.match(html, /<section class="all-top contact-top">[\s\S]*<h1>Contact<\/h1>\s*<p class="lead intro">Ask us anything about the classes\.<\/p>\s*<span class="tool" data-tool="10"><\/span>/);
  assert.deepEqual([...form.matchAll(/<option value="(\d*)"[^>]*>([^<]+)</g)].map((m) => `${m[1]} ${m[2]}`), ["6 Grade 6", "7 Grade 7", "8 Grade 8", "9 Grade 9", "10 Grade 10", "11 Grade 11", " Not sure"]);
  assert.doesNotMatch(form, / (action|method)=/);
  assert.match(form, /Send on WhatsApp<\/button>\s*<p class="hint">This opens WhatsApp\. Nothing is saved on this site\.<\/p>/);
  const part = /\/\/ The Contact page\.[\s\S]*?\/\/ The rest is only on the home page/.exec(code)[0];
  assert.match(part, /\$\("#contact-ask"\)\.hidden = !sirNumber/);
  assert.match(part, /e\.preventDefault\(\)/);
  assert.doesNotMatch(part, /fetch\(|Storage|cookie|sendBeacon/);
});

test("phone numbers: shown in an easy form, and whole in the links", () => {
  const tools = (whatsapp) => vm.runInNewContext(`const DETAILS = { whatsapp: ${JSON.stringify(whatsapp)} };\n${read("site.js").split("// \"16:00\"")[0]}\n;({ sirNumber, sirChat, easyNumber, fullNumber })`);
  const { sirNumber, sirChat, easyNumber, fullNumber } = tools("94701891414");
  for (const typed of [sirNumber, "0701891414", "+94 70 189 1414", "070-189-1414", "+94 070 189 1414", "0094701891414"]) assert.deepEqual([easyNumber(typed), fullNumber(typed)], ["070 189 1414", "+94701891414"], typed);
  assert.deepEqual([easyNumber(""), easyNumber("1919"), fullNumber("1919")], ["", "1919", "1919"]);
  assert.equal(sirChat("Hello sir,\nName: A & B"), "https://wa.me/94701891414?text=Hello%20sir%2C%0AName%3A%20A%20%26%20B");
  assert.equal(tools("").sirChat("Hello"), "", "no number, no link");
});

test("places: shown tidy", () => {
  for (const [typed, shown] of [["gampaha,ganemulla", "Gampaha, Ganemulla"], ["12/a main street ,  galle,", "12/A Main Street, Galle"], ["Galle", "Galle"], ["IDM Kandy", "IDM Kandy"], ["ගම්පහ,ganemulla", "ගම්පහ, Ganemulla"], ["none", "none"], ["", ""], [undefined, ""]]) assert.equal(Language.place(typed), shown);
});

test("home page: the grades are only in Find your class, and a new visitor finds Create an account under Log in", () => {
  const home = read("index.html");
  assert.ok(!/Which grade are you in|href="[^"]*#contact"/.test(home + read("words.js")));
  assert.equal(home.match(/class="tiles"/g).length, 1);
  // The address /#contact from before goes to the footer, which has the contact details
  assert.match(home, /<span id="contact"><\/span>\s*<footer class="base">/);
  assert.match(home, /<a class="wa" data-join="" href="contact\.html"/);
  assert.match(read("account.html"), /<form id="login"(?:(?!<\/form>)[\s\S])*<a class="line" href="#create">Create an account<\/a>/);
});

test("Why Us: the reasons a new site starts with have a title, a line and both languages, and WhatsApp works outside the home page", () => {
  const { reasons } = vm.runInNewContext(`${read("details.js")};DETAILS`), site = read("site.js");
  assert.equal(reasons.length, 6);
  for (const r of reasons) { const [title, line] = r.split(": "); assert.ok(Language.find(title) && Language.find(line), r); }
  assert.match(read("why.html"), /<h2>Ready to start\?<\/h2>[\s\S]*href="courses\.html">See all classes<[\s\S]*data-join href="contact\.html"[\s\S]*Ask on WhatsApp/);
  assert.ok(site.indexOf('all("[data-join]")') < site.indexOf('if ($(".friends"))'));
});
