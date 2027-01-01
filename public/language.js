// Puts the text from words.js on the page, in English or Sinhala. The server uses this file too, for the pages and for its messages.
const Language = (() => {
  // "Grade 8" is not in words.js, but "Grade {n}" is. The numbers are called n, n2, n3 and so on.
  const NUMBER = /\d[\d,.]*\d|\d/g;
  const find = (text) => {
    if (Object.hasOwn(WORDS, text)) return [text, {}];
    const values = {};
    let i = 0;
    const key = text.replace(NUMBER, (number) => { const name = `n${i ? i + 1 : ""}`; i++; values[name] = number; return `{${name}}`; });
    return Object.hasOwn(WORDS, key) ? [key, values] : null;
  };
  // A text in words.js is the Sinhala, or { en, si } when the English is corrected there too.
  const say = (lang, text, values = {}) => {
    const found = find(text), line = found && WORDS[found[0]], more = { ...found?.[1], ...values };
    const words = !line ? text : typeof line === "string" ? (lang === "si" ? line : found[0]) : line[lang === "si" ? "si" : "en"] || found[0];
    return words.replace(/\{(\w+)\}/g, (all, name) => more[name] ?? all);
  };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // parts is like { weekday: "long", day: "numeric", month: "long" }. Not every phone knows Sinhala dates, so they are made here.
  const date = (lang, value, parts) => {
    const d = new Date(value);
    if (lang !== "si") return d.toLocaleDateString("en-GB", { ...parts, timeZone: "UTC" });
    return [parts.year && d.getUTCFullYear(), parts.month && say(lang, MONTHS[d.getUTCMonth()]), parts.day && d.getUTCDate(), parts.weekday && say(lang, DAYS[d.getUTCDay()])].filter(Boolean).join(" ");
  };
  // minutes after midnight, as 4.00 PM
  const time = (lang, minutes) => {
    const h = Math.floor(minutes / 60);
    return say(lang, h < 12 ? "{time} AM" : "{time} PM", { time: `${h % 12 || 12}.${String(minutes % 60).padStart(2, "0")}` });
  };
  // Money without the LKR: 2,000 or 2,500.50
  const amount = (cents) => (cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
  // A place as it is shown: "gampaha,ganemulla" is Gampaha, Ganemulla. What sir saved stays as he typed it. "none" means there is no physical class.
  const place = (text) => (!text || text === "none" ? text || "" : text.split(/\s*,\s*/).filter(Boolean).join(", ").replace(/(^|[\s(./-])(\p{L})/gu, (all, before, letter) => before + letter.toUpperCase()));
  return { say, date, time, find, amount, place };
})();
// For the scripts of a page. The server writes the language in <html lang>. Sir's page is always English.
const t = (text, values) => Language.say(document.documentElement.lang, text, values);
const dateText = (value, parts) => Language.date(document.documentElement.lang, value, parts);
const timeText = (minutes) => Language.time(document.documentElement.lang, minutes);
