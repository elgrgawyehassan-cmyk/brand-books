/* قشرة التطبيق — الشبكة الأول عشان الأرقام تفضل حديثة، والكاش لو النت وقع */
const CACHE = 'bb-shell-v22';
const SHELL = [
  './', 'index.html', 'styles.css',
  'core.js', 'views1.js', 'views2.js', 'views3.js', 'reports.js', 'assistant.js',
  'appwrite.js', 'manifest.webmanifest',
  'logo-new.png', 'stamp.png', 'icon-192.png', 'icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // بيانات السيرفر تفضل أونلاين دايماً
  if (url.hostname !== self.location.hostname) return;

  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const put = (res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
    return res;
  };

  if (isDoc) {
    // نتخطى كاش المتصفح كمان، عشان أي تحديث يظهر من أول ريفريش
    e.respondWith(
      fetch(req, { cache: 'reload' }).then(put).catch(() => caches.match(req).then(hit => hit || caches.match('index.html')))
    );
    return;
  }

  // ملفات القشرة: نجيب من الشبكة، ونرجع للكاش بس لو الشبكة وقعت
  e.respondWith(fetch(req).then(put).catch(() => caches.match(req)));
});
