/* قشرة التطبيق — بدون تخزين مؤقت لبيانات السيرفر */
const CACHE = 'bb-shell-v12';
const SHELL = [
  './', 'index.html', 'styles.css',
  'core.js', 'views1.js', 'views2.js', 'views3.js', 'reports.js',
  'vendor/appwrite.js', 'manifest.webmanifest',
  'assets/logo-new.png', 'assets/stamp.png', 'assets/icon-192.png', 'assets/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // بيانات السيرفر تفضل أونلاين دايماً
  if (url.hostname !== self.location.hostname) return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => hit))
  );
});
