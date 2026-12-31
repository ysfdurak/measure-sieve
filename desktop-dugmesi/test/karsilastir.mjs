// Düğmenin ürettiği sayfadaki sonuç, aynı raporun dosyadan okunan sonucuyla aynı mı?
//   node karsilastir.mjs <sayfa.html | parçalar.json> <rapor.pbix | PBIP klasörü>
import { readFile } from 'node:fs/promises';
import { extractGroup, buildProjects, analyze } from '../../web/js/core.js';
import { analyzePaths } from '../../mcp/files.mjs';
const [sayfa, rapor] = process.argv.slice(2), metin = (await readFile(sayfa, 'utf8')).replace(/^\uFEFF/, '');
const d = JSON.parse(/\.html$/.test(sayfa) ? /<script type="application\/json" id="desktopData">([\s\S]*?)<\/script>/.exec(metin)[1] : metin);
const x = await extractGroup({ label: d.name, kind: 'zip', entries: d.entries.map(e => ({ path: e.path, read: async () => new Uint8Array(Buffer.from(e.b64, 'base64')) })) });
const A = analyze(buildProjects([x]).projects[0]), r = (await analyzePaths([rapor])).results[0], B = r.res || r;
const ozet = R => new Map(R.items.filter(n => n.kind !== 'table').map(n => [`${n.kind} ${n.table}[${n.name}]`, n.status])), a = ozet(A), b = ozet(B);
const fark = [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k)), sayfaN = R => (R.reports || []).map(p => `${p.pages}/${p.visuals}`).join();
const say = m => Object.entries([...m.values()].reduce((o, s) => ({ ...o, [s]: (o[s] || 0) + 1 }), {})).map(e => e.join(' ')).join(', ');
console.log(`Öğe ${a.size} · sayfa/görsel ${sayfaN(A)} · ${say(a)}`);
if (fark.length || sayfaN(A) !== sayfaN(B) || a.size < 5) { console.log('HATA  dosyadan okunan sonuçla fark:', fark.length, fark.slice(0, 12).map(k => `${k}: ${a.get(k)} ≠ ${b.get(k)}`), sayfaN(B)); process.exit(1); }
console.log('  ok  sonuç, dosyadan okunan sonuçla aynı');
