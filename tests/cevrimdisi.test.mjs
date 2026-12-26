// Çevrimdışı çalışma: önbellek listesi web/ ile aynı mı, uygulama bildirimi ve simgeler yerinde mi.
// Tarayıcıda gerçekten internetsiz açıldığı tests/ekran/cevrimdisi_testi.py ile sınanır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dosyalar, listedeki } from '../tools/sw-liste.mjs';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const oku = (f) => readFileSync(path.join(web, f), 'utf8');

test('önbellek listesi web/ klasöründeki dosyalarla aynı', () => {
  assert.deepEqual(listedeki(oku('sw.js')).slice().sort(), dosyalar().slice().sort());
});

test('önbellek adı uygulamanın ön ekini taşır (eski önbellek silinebilsin)', () => {
  const ad = oku('sw.js').match(/const\s+CACHE\s*=\s*'([^']+)'/)[1];
  assert.match(ad, /^measure-sieve-/);
  assert.ok(oku('sw.js').includes("k.startsWith('measure-sieve-')"));
});

test('service worker yalnız kendi kaynağına bakar ve mutlak yol kullanmaz', () => {
  const sw = oku('sw.js');
  assert.ok(sw.includes('u.origin !== self.location.origin'));
  assert.equal(listedeki(sw).filter((f) => f.startsWith('/') || /^https?:/.test(f)).length, 0, 'alt klasöre kurulunca kırılır');
});

test('uygulama bildirimi geçerli ve simgeleri var', () => {
  const m = JSON.parse(oku('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512') && m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(path.join(web, i.src)), `${i.src} yok`);
});

test('sayfa bildirimi bağlar, kayıt satır içi betikle yapılmaz (CSP script-src self)', () => {
  const h = oku('index.html');
  assert.ok(h.includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert.ok(!/<script>[^<]*serviceWorker/.test(h));
  assert.ok(oku('js/app.js').includes("navigator.serviceWorker.register('sw.js')"));
  // Yalnız HTTPS: yerel http'de kaydedilirse route() kullanan ekran testlerinde istekler worker'dan kaçar.
  assert.match(oku('js/app.js'), /location\.protocol === 'https:' && document\.querySelector\('link\[rel="manifest"\]'\)/);
  assert.ok(!/localhost|127\.0\.0\.1/.test(oku('js/app.js').split('// Çevrimdışı çalışma')[1]));
  assert.match(oku('_headers'), /\/sw\.js\n\s+Cache-Control: no-cache/);
});
