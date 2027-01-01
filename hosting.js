// What the site needs when it runs online: where the data is, checks before it starts, the visitor's address, and stopping cleanly.
import path from "node:path";
import { BlockList, isIP, isIPv6 } from "node:net";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PASSWORD_MIN = 12;
const EXAMPLE = "https://amilamanoj.lk";

// Railway gives these names to everything that runs there
export const onRailway = (env) => Boolean(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_PROJECT_ID || env.RAILWAY_SERVICE_ID);
// On Railway the data goes on the volume by itself. On a computer it is the data folder here.
export const dataFolder = (env) => env.DATA_DIR || (onRailway(env) && env.RAILWAY_VOLUME_MOUNT_PATH) || path.join(HERE, "data");

// This computer or the home network: nothing to protect from the internet
const isLocal = (address) => /^http:\/\/(localhost|127\.|\[|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/:.]+(:|\/|$)|[^/:]+\.local(:|\/|$))/i.test(address);

// Only this computer itself, not the home network. Without SITE_URL the site runs on http://localhost:3000. See samples.js.
export const onThisComputer = (env) => {
  const site = (env.SITE_URL || "").trim() || "http://localhost:3000";
  return !onRailway(env) && URL.canParse(site) && /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(site).hostname);
};

// Words people guess first for this site. A password made only of these and numbers is weak, however long it is.
const GUESSED = /^(amila|manoj|perera|sir|teacher|maths?|mathematics|admin|administrator|enjoy|with|class|classes|grade|website|site|password|passw?ord|pass|qwerty|welcome|letmein|iloveyou|srilanka|lanka|secret|login|change|me|my|your|the|this|here)*$/;
const isWeak = (password) => {
  const letters = password.toLowerCase().replace(/[^\p{L}]/gu, "");
  return password.length < PASSWORD_MIN || new Set(password).size < 6 || GUESSED.test(letters) || "abcdefghijklmnopqrstuvwxyz".includes(letters);
};

// problems: the site must not start. notes: it starts, but sir should know. Never puts a value of a secret in a message.
export function checkSettings(env) {
  const railway = onRailway(env), site = (env.SITE_URL || "").trim(), online = railway || Boolean(site && !isLocal(site));
  const problems = [], notes = [];
  if (!online) return { online, problems, notes };

  const url = URL.canParse(site) ? new URL(site) : null;
  if (!site) problems.push(`SITE_URL is missing. Write the address of the site, for example ${EXAMPLE}`);
  else if (url?.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || !url.hostname.includes(".") || isLocal(`http://${url.host}`)) problems.push(`SITE_URL is not right. It must start with https:// and have nothing after the name, for example ${EXAMPLE}`);

  const password = env.ADMIN_PASSWORD || "";
  if (!password) problems.push(`ADMIN_PASSWORD is missing. Write a password of ${PASSWORD_MIN} characters or more.`);
  else if (isWeak(password)) problems.push(`ADMIN_PASSWORD is too weak. Use ${PASSWORD_MIN} characters or more, and not a name, "maths" or "password" with numbers. Three or four words that do not belong together are good.`);

  if (railway) {
    const volume = env.RAILWAY_VOLUME_MOUNT_PATH;
    if (!volume) problems.push("There is no volume, so every update would delete all students, payments and files. Add a volume to this service in Railway, with the mount path /data");
    else {
      const inside = path.relative(path.resolve(volume), path.resolve(dataFolder(env)));
      if (inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) problems.push(`DATA_DIR is outside the volume, so every update would delete the data. Remove DATA_DIR, or put it inside ${volume}`);
    }
  }

  const key = env.PAYMENTS_LK_SECRET_KEY || "";
  if (key && !/^sk_(test|live)_/.test(key)) problems.push("PAYMENTS_LK_SECRET_KEY is not right. It starts with sk_test_ or sk_live_. Leave it out to have no card payment.");
  else if (key.startsWith("sk_live_") && !env.PAYMENTS_LK_WEBHOOK_SECRET) problems.push("PAYMENTS_LK_WEBHOOK_SECRET is missing. The live card payment key needs it. Copy it from payments.lk.");
  else if (!key) notes.push("Card payment is off, because PAYMENTS_LK_SECRET_KEY is empty.");
  else if (key.startsWith("sk_test_")) notes.push("Card payment is in test mode. No real money is taken.");
  return { online, problems, notes };
}

// Cloudflare's own addresses, from https://www.cloudflare.com/ips (read 30 December 2026)
const cloudflare = new BlockList();
for (const range of ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22", "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32"]) {
  const [net, bits] = range.split("/");
  cloudflare.addSubnet(net, Number(bits), isIPv6(net) ? "ipv6" : "ipv4");
}
const plain = (value) => { const a = String(value || "").trim().replace(/%.*$/, "").replace(/^::ffff:(?=\d+\.)/i, ""); return isIP(a) ? a : ""; };
// One home has a whole IPv6 network (/64) and can change its address in it at any time, so the network is what counts.
const network = (a) => {
  if (!isIPv6(a)) return a;
  const [left, right] = new URL(`http://[${a}]`).hostname.slice(1, -1).split("::"), head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  return `${(right === undefined ? head : [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail]).slice(0, 4).join(":")}::/64`;
};
// The address that counts for the limits. A visitor can write any header, so one is used only from a proxy we know is there:
// X-Real-IP on Railway, and the last X-Forwarded-For with TRUST_PROXY=1. Cloudflare's header counts only when Cloudflare sent the visit.
export function visitorAddress(req, env) {
  const railway = onRailway(env);
  const proxy = railway ? plain(req.headers["x-real-ip"]) : env.TRUST_PROXY === "1" ? plain(String(req.headers["x-forwarded-for"] || "").split(",").pop()) : "";
  const viaCloudflare = proxy && cloudflare.check(proxy, isIPv6(proxy) ? "ipv6" : "ipv4") && plain(req.headers["cf-connecting-ip"]);
  return network(viaCloudflare || proxy || plain(req.socket.remoteAddress));
}

// www.amilamanoj.lk goes to amilamanoj.lk (or the other way, if SITE_URL has www), so a login is always for one address
export function mainAddress(req, site) {
  if (!site.startsWith("https:") || !["GET", "HEAD"].includes(req.method)) return "";
  const host = String(req.headers.host || "").toLowerCase(), main = new URL(site).host;
  const same = host.replace(/^www\./, "") === main.replace(/^www\./, "");
  return same && host !== main && req.url.startsWith("/") ? site + req.url : "";
}

// Takes no new visits, lets the ones that are running finish, and then the server closes the database.
export const shutDown = (server, wait = 10_000) => new Promise((done) => {
  server.stopping = true;
  const idle = setInterval(() => server.closeIdleConnections(), 100), last = setTimeout(() => server.closeAllConnections(), wait);
  server.close(() => { clearInterval(idle); clearTimeout(last); done(); });
  server.closeIdleConnections();
});
