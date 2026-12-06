const CACHE = "enzar-v6";
const SHELL = ["./", "index.html", "manifest.webmanifest", "lessons.json", "firebase-config.js"];
const LEVEL_NAMES = {
  ar: {1:"إنذار أصفر", 2:"إنذار برتقالي", 3:"إنذار أحمر"},
  en: {1:"Yellow warning", 2:"Orange warning", 3:"Red warning"}
};
const HAZARD_EN = {"أمطار غزيرة":"Heavy rain","فيضانات":"Floods","عاصفة غبارية":"Dust storm","رياح شديدة":"Strong wind","موجة حارة":"Heat wave","حرارة شديدة":"Extreme heat","صواعق":"Lightning"};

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

  // الشبكة أولاً (حتى يصل أي تحديث فوراً)، وإن تأخرت أو انقطعت نستخدم آخر نسخة محفوظة
  const isData = /\/(alerts|lessons)\.json$/.test(url.pathname);
  const key = isData ? url.pathname.split("/").pop() : e.request;
  const net = fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(
    Promise.race([net.catch(() => null), new Promise(res => setTimeout(() => res(null), isData ? 6000 : 3000))])
      .then(r => r || caches.match(key).then(hit => hit || net))
  );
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

async function getLang() {
  try { const c = await caches.open(CACHE); const r = await c.match("lang"); return r && (await r.text()) === "en" ? "en" : "ar"; }
  catch (e) { return "ar"; }
}

async function notify(a, sample) {
  const lang = await getLang(), en = lang === "en";
  const lvl = [1,2,3].includes(+a.level) ? +a.level : 1;
  const pick = f => (en && a[f + "_en"]) ? a[f + "_en"] : (a[f] || "");
  const title = en && !a.title_en && HAZARD_EN[a.hazard] ? HAZARD_EN[a.hazard] + " expected" : pick("title");
  return self.registration.showNotification(
    `${sample ? (en ? "Test: " : "تجريبي: ") : ""}${LEVEL_NAMES[lang][lvl]}: ${title}`,
    { body: `${pick("areas")}
${pick("action")}`, tag: a.id, dir: en ? "ltr" : "rtl", lang,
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
      await self.registration.showNotification(d.title || "إنذار جديد | New alert", {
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
