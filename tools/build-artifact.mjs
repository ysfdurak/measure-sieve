// web/ klasöründen tek dosyalık bir sayfa üretir (claude.ai Artifact sürümü için).
// Her modül kendi kapsamında (IIFE) çalışır; import/export satırları ad alanı nesnelerine çevrilir.
// JSZip CDN'den yüklenir. Kullanım: node tools/build-artifact.mjs  →  dist/measure-sieve.html
// --desktop: Power BI Desktop düğmesinin sayfası. JSZip de içine gömülür, sayfa internete çıkamaz (CSP).  →  dist/desktop-dugmesi/
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DESKTOP = process.argv.includes('--desktop');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = p => readFile(path.join(root, 'web', p), 'utf8');
const ORDER = ['ortak-zaman.js', 'xpress9.js', 'pbix.js', 'redact.js', 'okunurluk.js', 'core.js', 'i18n.js', 'lineage.js', 'explain.js', 'diagram.js', 'formul-riski.js', 'is-hatasi.js', 'health.js', 'bpa.js', 'bpa-microsoft.js', 'settings.js', 'fixes.js', 'edit.js', 'suzgec.js', 'sorgu-uret.js', 'acik-sil.js', 'ozet.js', 'docview.js', 'docgen.js', 'sample.js', 'clean.js', 'ad-degistir.js', 'app.js'];
const ns = f => '__m_' + f.replace(/\W/g, '_');

function wrap(file, src) {
  const exported = [];
  let body = src.split('\n').map(l => {
    let m = /^import\s+\*\s+as\s+(\w+)\s+from\s+['"]\.\/([\w.-]+)['"];?\s*$/.exec(l);
    if (m) return `const ${m[1]} = ${ns(m[2])};`;
    m = /^import\s+\{([^}]*)\}\s+from\s+['"]\.\/([\w.-]+)['"];?\s*$/.exec(l);
    if (m) return `const { ${m[1].split(',').map(x => x.trim()).filter(Boolean).map(x => x.replace(/\s+as\s+/, ': ')).join(', ')} } = ${ns(m[2])};`;
    m = /^export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)/.exec(l);
    if (m) { exported.push(m[1]); return l.replace(/^export\s+/, ''); }
    // Çevrilemeyen satır sayfayı açılışta durdurur (31 Aralık 2026: ortak-zaman.js eklenince tek dosyalık sürüm açılmıyordu, derleme yeşildi)
    if (/^(?:import|export)\s/.test(l)) throw new Error(`${file}: çevrilemeyen satır: ${l.slice(0, 120)}`);
    return l;
  }).join('\n');
  for (const x of body.matchAll(/__m_\w+/g)) if (!ORDER.slice(0, ORDER.indexOf(file)).some(f => ns(f) === x[0])) throw new Error(`${file}: ${x[0]} sıralı listede (ORDER) kendisinden önce yok`);
  return `const ${ns(file)} = (() => {\n${body}\nreturn { ${exported.join(', ')} };\n})();`;
}

const jszip = DESKTOP ? (await web('vendor/jszip.min.js')).replace(/<\/script/gi, '<\\/script') : '';
const html = await web('index.html');
const body = /<body>([\s\S]*)<\/body>/.exec(html)[1]
  .replace(/<!--ZIP-->[\s\S]*?<!--\/ZIP-->/, () => DESKTOP ? `<script>${jszip}</script>` : '<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>')
  .replace(/<script type="module" src="js\/app\.js"><\/script>/, () => '')
  .replace(/<script src="geri-bildirim\.js"[^>]*><\/script>\n?/, '')   // artifact sürümünde ayrı dosya yok
  .replace('<span data-geri-bildirim-yer></span>', '');   // düğme yoksa yer tutucu da boş yer kaplamasın
const js = [];
for (const f of ORDER) js.push(`// ---- ${f}\n` + wrap(f, await web('js/' + f)));
// Yazı tipleri depodaki dosyalardan, data: adresi olarak gömülür (dış istek yok)
let fontCss = await web('fonts/fonts.css');
for (const m of [...fontCss.matchAll(/url\('([^']+\.woff2)'\)/g)]) {
  const b64 = (await readFile(path.join(root, 'web', 'fonts', m[1]))).toString('base64');
  fontCss = fontCss.replace(m[0], `url(data:font/woff2;base64,${b64})`);
}
const out = `<title>Measure Sieve</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${fontCss}
${await web('app.css')}
</style>
${body.trim()}
<script>
"use strict";
${js.join('\n')}
</script>
`;
if (DESKTOP) {
  const dir = path.join(root, 'dist', 'desktop-dugmesi'); await mkdir(dir, { recursive: true });
  const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'";
  await writeFile(path.join(dir, 'measure-sieve.html'), `<!doctype html>\n<html lang="tr" data-paket="desktop">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n<!--DESKTOP-DATA-->\n${out}</body>\n</html>\n`);
  for (const f of ['measure-sieve.ps1', 'kur.ps1', 'Kur.cmd']) await copyFile(path.join(root, 'desktop-dugmesi', f), path.join(dir, f));
  console.log('dist/desktop-dugmesi/', (out.length / 1024).toFixed(0) + ' KB'); process.exit(0);
}
await mkdir(path.join(root, 'dist'), { recursive: true });
await writeFile(path.join(root, 'dist', 'measure-sieve.html'), out);
console.log('dist/measure-sieve.html', (out.length / 1024).toFixed(0) + ' KB');
