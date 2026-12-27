/* Health Sentinel web — offline cache.
   Pages: network first (so updates show at once), cached copy when offline.
   Other files: cached copy first, refreshed in the background. */
const CACHE = 'hs-web-289fd6ae2c';
const FILES = [
 "./",
 "about.html",
 "apple-touch-icon.png",
 "auth.css",
 "auth.js",
 "backup.html",
 "blueprint.html",
 "chartstyle.js",
 "concepts.html",
 "crypto-js.js",
 "cv.html",
 "datalab.html",
 "dm-sans-latin-300-normal.woff2",
 "dm-sans-latin-400-normal.woff2",
 "dm-sans-latin-500-normal.woff2",
 "dm-sans-latin-600-normal.woff2",
 "dm-sans-latin-700-normal.woff2",
 "dm-serif-display-latin-400-italic.woff2",
 "dm-serif-display-latin-400-normal.woff2",
 "docx.js",
 "family_health.html",
 "feed.css",
 "feed.html",
 "feed.js",
 "feedback.js",
 "fitness.html",
 "focus.html",
 "fonts.css",
 "hs-icons.woff2",
 "hsstats.js",
 "hstour.js",
 "hsui.js",
 "icon-192.png",
 "icon-512.png",
 "icons.css",
 "index.html",
 "ios.js",
 "lesson.html",
 "lite-theme.css",
 "lite-ui.js",
 "lite.css",
 "lite.js",
 "logo_emblem.png",
 "manifest.json",
 "manuscript.html",
 "minutes.html",
 "model-viewer-umd.min.js",
 "models3d-data.js",
 "models3d.html",
 "notes.html",
 "observe.html",
 "outbreak_reslab.html",
 "project_quality.html",
 "publications.html",
 "refs.js",
 "reminders.html",
 "reminders.js",
 "roster.html",
 "rxrepo.js",
 "snippets-data.js",
 "stations.html",
 "stats_calc.html",
 "study_planner.html",
 "survey.html",
 "thesis.html",
 "timetable.html",
 "values.html",
 "vendor-xlsx.js",
 "voice.js"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hs-web-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // WhatsApp, Play Store, email links pass through

  const isPage = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isPage) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const net = fetch(req).then((res) => {
        if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
