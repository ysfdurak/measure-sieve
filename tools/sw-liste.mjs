// web/sw.js içindeki önbellek listesini web/ klasöründeki dosyalarla eşler.
//
// Neden: Çevrimdışı çalışma, uygulamanın bütün dosyalarının önbellekte olmasına bağlı. Listeye elle bakılırsa
// yeni eklenen bir dosya unutulur ve uygulama internetsiz açılınca yarım kalır.
//
// Kullanım: node tools/sw-liste.mjs          (denetler; fark varsa hata verir, CI kapısı)
//           node tools/sw-liste.mjs --yaz    (listeyi dosyalardan yeniden yazar)
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
// Önbelleğe girmeyenler: sunucu ayarı, Cloudflare'e yüklenmeyenler, 404 sayfası ve service worker'ın kendisi.
const ATLA = new Set(['_headers', '.assetsignore', '404.html', 'sw.js', 'vendor/README.md']);

export function dosyalar(kok = web) {
  const out = [];
  const gez = (d) => { for (const ad of readdirSync(d).sort()) { const p = path.join(d, ad); if (statSync(p).isDirectory()) gez(p); else out.push(path.relative(kok, p).split(path.sep).join('/')); } };
  gez(kok);
  return ['./', ...out.filter((f) => !ATLA.has(f))];
}

export function listedeki(sw) {
  const m = sw.match(/const\s+FILES\s*=\s*\[([\s\S]*?)\];/);
  if (!m) throw new Error('sw.js içinde FILES listesi bulunamadı.');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const yol = path.join(web, 'sw.js');
  const sw = readFileSync(yol, 'utf8');
  const olmasi = dosyalar();
  if (process.argv.includes('--yaz')) {
    writeFileSync(yol, sw.replace(/const\s+FILES\s*=\s*\[[\s\S]*?\];/, `const FILES = [${olmasi.map((f) => `'${f}'`).join(', ')}];`));
    console.log(`sw.js: ${olmasi.length} dosya yazıldı. CACHE adını da değiştirmeyi unutma.`);
  } else {
    const var_ = listedeki(sw);
    const eksik = olmasi.filter((f) => !var_.includes(f)), fazla = var_.filter((f) => !olmasi.includes(f));
    if (eksik.length || fazla.length) {
      if (eksik.length) console.error(`Önbellek listesinde eksik: ${eksik.join(', ')}`);
      if (fazla.length) console.error(`Önbellek listesinde olup web/ içinde olmayan: ${fazla.join(', ')}`);
      console.error('Düzeltmek için: node tools/sw-liste.mjs --yaz (ve sw.js içinde CACHE adını değiştir).');
      process.exit(1);
    }
    console.log(`Önbellek listesi web/ ile aynı (${var_.length} dosya).`);
  }
}
