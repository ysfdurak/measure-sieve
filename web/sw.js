// Measure Sieve · çevrimdışı çalışma. Yalnız bu uygulamanın kendi dosyalarını önbelleğe alır; başka hiçbir adrese istek göndermez.
// Power BI dosyaları ve analiz sonuçları önbelleğe girmez; onlar yalnız sayfanın belleğinde durur.
// Strateji: önce ağ (her zaman en yeni sürüm), ağ yoksa önbellek. Yollar görelidir: uygulama bir alt klasöre kurulsa da çalışır.
// Yeni sürümde CACHE adını değiştir; eski önbellek "activate" adımında silinir. Liste: node tools/sw-liste.mjs --yaz
const CACHE = 'measure-sieve-1.13.0-canli';
const FILES = ['./', 'app.css', 'fonts/LICENSE-bricolage-grotesque.txt', 'fonts/LICENSE-ibm-plex-mono.txt', 'fonts/LICENSE-ibm-plex-sans.txt', 'fonts/bricolage-grotesque-latin-500-normal.woff2', 'fonts/bricolage-grotesque-latin-700-normal.woff2', 'fonts/bricolage-grotesque-latin-ext-500-normal.woff2', 'fonts/bricolage-grotesque-latin-ext-700-normal.woff2', 'fonts/fonts.css', 'fonts/ibm-plex-mono-latin-400-normal.woff2', 'fonts/ibm-plex-mono-latin-500-normal.woff2', 'fonts/ibm-plex-mono-latin-ext-400-normal.woff2', 'fonts/ibm-plex-mono-latin-ext-500-normal.woff2', 'fonts/ibm-plex-sans-latin-400-normal.woff2', 'fonts/ibm-plex-sans-latin-500-normal.woff2', 'fonts/ibm-plex-sans-latin-600-normal.woff2', 'fonts/ibm-plex-sans-latin-ext-400-normal.woff2', 'fonts/ibm-plex-sans-latin-ext-500-normal.woff2', 'fonts/ibm-plex-sans-latin-ext-600-normal.woff2', 'geri-bildirim.js', 'ikon/192.png', 'ikon/512-maskable.png', 'ikon/512.png', 'index.html', 'js/acik-sil.js', 'js/ad-degistir.js', 'js/app.js', 'js/bpa-microsoft.js', 'js/bpa.js', 'js/clean.js', 'js/core.js', 'js/diagram.js', 'js/docgen.js', 'js/docview.js', 'js/edit.js', 'js/explain.js', 'js/fixes.js', 'js/formul-riski.js', 'js/health.js', 'js/i18n.js', 'js/is-hatasi.js', 'js/kurallar.js', 'js/lineage.js', 'js/okunurluk.js', 'js/ortak-zaman.js', 'js/ozet.js', 'js/pbix.js', 'js/redact.js', 'js/sample.js', 'js/settings.js', 'js/sorgu-uret.js', 'js/suzgec.js', 'js/xpress9.js', 'kurallar.css', 'kurallar.html', 'manifest.webmanifest', 'rules.html', 'vendor/jszip.min.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('measure-sieve-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(r).then((res) => {
      if (res.ok && res.status === 200) { const kopya = res.clone(); caches.open(CACHE).then((c) => c.put(r, kopya)); }
      return res;
    }).catch(async () => {
      const c = await caches.match(r, { ignoreSearch: true });
      if (c) return c;
      if (r.mode === 'navigate') return caches.match('./');
      return Response.error();
    })
  );
});
