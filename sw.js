const CACHE = "enzar-v4";
const SHELL = ["./", "index.html", "manifest.webmanifest", "lessons.json", "firebase-config.js"];
const LEVEL_NAMES = {1:"إنذار أصفر", 2:"إنذار برتقالي", 3:"إنذار أحمر"};

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;

  // الإنذارات: الشبكة أولاً، وإن فشلت نستخدم آخر نسخة محفوظة
  if (url.pathname.endsWith("alerts.json") || url.pathname.endsWith("lessons.json")) {
    const key = url.pathname.split("/").pop();
    e.respondWith(
      fetch(e.request).then(r => {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(key, copy));
        return r;
      }).catch(() => caches.match(key))
    );
    return;
  }

  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});

/* ===== فحص دوري في الخلفية (يعمل على Chrome أندرويد عند تثبيت التطبيق، وغير مضمون التوقيت) ===== */
self.addEventListener("periodicsync", e => {
  if (e.tag === "check-alerts") e.waitUntil(checkAlerts());
});

async function checkAlerts() {
  try {
    const r = await fetch("alerts.json?t=" + Date.now(), { cache: "no-store" });
    const data = await r.json();
    const cache = await caches.open(CACHE);
    await cache.put("alerts.json", new Response(JSON.stringify(data)));
    const seenRes = await cache.match("seen-ids");
    const seen = seenRes ? await seenRes.json() : [];
    const now = Date.now();
    const fresh = (data.alerts || []).filter(a => new Date(a.expires).getTime() > now && !seen.includes(a.id));
    for (const a of fresh) await notify(a, !!data.sample);
    await cache.put("seen-ids", new Response(JSON.stringify([...seen, ...fresh.map(a => a.id)])));
  } catch (err) { /* لا إنترنت: نحاول في المرة القادمة */ }
}

function notify(a, sample) {
  const lvl = [1,2,3].includes(+a.level) ? +a.level : 1;
  return self.registration.showNotification(
    `${sample ? "تجريبي: " : ""}${LEVEL_NAMES[lvl]}: ${a.title || ""}`,
    { body: `${a.areas || ""}\n${a.action || ""}`, tag: a.id, dir: "rtl", lang: "ar",
      vibrate: [200,100,200], requireInteraction: lvl === 3, data: { url: "./" } }
  );
}

/* ===== إشعارات الدفع من Firebase (رسائل بيانات فقط) ===== */
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let raw = {};
    try { raw = e.data.json(); } catch (_) { raw = { data: { title: "إنذار جديد", body: e.data ? e.data.text() : "" } }; }
    const d = raw.data || raw.notification || raw;
    if (d.id && d.level) {
      await markSeen(d.id);
      await notify(d, d.sample === "1");
    } else {
      await self.registration.showNotification(d.title || "إنذار جديد", {
        body: d.body || "", dir: "rtl", lang: "ar", vibrate: [200,100,200], data: { url: "./" }
      });
    }
    const cs = await clients.matchAll({ type: "window", includeUncontrolled: true });
    cs.forEach(c => c.postMessage({ type: "refresh" }));
  })());
});

async function markSeen(id) {
  const cache = await caches.open(CACHE);
  const r = await cache.match("seen-ids");
  const seen = r ? await r.json() : [];
  if (!seen.includes(id)) { seen.push(id); await cache.put("seen-ids", new Response(JSON.stringify(seen))); }
}

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return clients.openWindow("./");
  }));
});
