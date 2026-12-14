/* 오프라인에서도 플래너가 열리도록 파일을 보관합니다.
   인터넷이 되면 항상 깃허브의 최신 파일을 확인해 받아오므로, 파일을 고쳐 올리면 다음 실행 때 바로 반영됩니다. */
const CACHE = "harugyeol-v10";
const CORE = ["./", "index.html", "app.js", "defaults.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png", "apple-touch-icon.png"];
const OPTIONAL = ["settings.js", "config.js"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    for (const f of CORE.concat(OPTIONAL)) { try { const r = await fetch(new Request(f, { cache: "reload" })); if (r.ok) await c.put(f, r); } catch (err) {} }
  }).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const own = u.origin === location.origin;
  const font = /fonts\.(googleapis|gstatic)\.com$|cdn\.jsdelivr\.net$/.test(u.hostname);
  if (!own && !font) return; /* 구글 로그인·드라이브·캘린더 요청은 보관하지 않음 */
  const net = own ? fetch(u.href, { cache: "no-cache", credentials: "same-origin" }) : fetch(e.request);
  e.respondWith(net.then(r => {
    if (r && (r.ok || r.type === "opaque")) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: own }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : undefined))));
});
