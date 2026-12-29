// Runs in the browser between the site and the internet. It keeps one page on the phone, offline.html, and nothing else:
// no student's page, marks, payment, photo or Zoom link. Everything else always comes from the server, so it is always new.
// The server writes the version here. When it changes, the browser gets offline.html again.
const VERSION = "{version}", KEPT = `offline-${VERSION}`, PAGE = "/offline.html";
addEventListener("install", (e) => {
  e.waitUntil(caches.open(KEPT).then((c) => c.add(new Request(PAGE, { cache: "reload", credentials: "omit" }))).then(() => skipWaiting()));
});
addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== KEPT).map((n) => caches.delete(n)))).then(() => clients.claim()));
});
addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate" && e.request.method === "GET") e.respondWith(fetch(e.request).catch(async () => (await caches.match(PAGE)) || Response.error()));
});
