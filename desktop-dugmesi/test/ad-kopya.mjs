// Gerçek bir PBIP'in iki kopyası: node ad-kopya.mjs <klasör> <yeni adlı kopya> <kırık kopya>. Raporda en çok kullanılan ölçünün adı değişir.
// Kırık kopyada yalnız model değişir, rapor eski adla kalır: Power BI'ın uyarısını gerçekten görebildiğimizi kanıtlar.
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readPath } from '../../mcp/files.mjs';
import { analyze, buildProjects } from '../../web/js/core.js';
import { buildRename, copyRenameBlock, verifyRename } from '../../web/js/ad-degistir.js';
const [giris, yeni, kirik] = process.argv.slice(2);
// Kaynağı buradan erişilemeyen tablolara (Excel, SharePoint) küçük bir üretilmiş veri yazılır: verisiz görsel, kırık alanı da göstermez
for (const f of (await readdir(giris, { recursive: true })).filter(x => /tables[\\/][^\\/]+\.tmdl$/.test(x))) {
  const yol = path.join(giris, f), t = await readFile(yol, 'utf8'); if (!/Excel\.Workbook|SharePoint|Sql\.Database|File\.Contents/.test(t)) continue;
  const kol = t.split(/\n(?=\t(?:column|measure|partition|hierarchy|annotation) )/).filter(x => /^\tcolumn /.test(x) && /\n\t\tsourceColumn: /.test(x)).map(x => ({ ad: /\n\t\tsourceColumn: (.*)/.exec(x)[1].trim(), tip: (/\n\t\tdataType: (\w+)/.exec(x) || [0, 'string'])[1] }));
  const deger = (k, i) => (k.tip === 'string' ? `"${k.ad.slice(0, 8).replace(/"/g, '')} ${i % 3}"` : k.tip === 'dateTime' ? `#datetime(2026, ${i + 1}, 1, 0, 0, 0)` : k.tip === 'boolean' ? String(i % 2 === 0) : String(i + 1)), mTip = { string: 'text', int64: 'Int64.Type', double: 'number', decimal: 'number', dateTime: 'datetime', boolean: 'logical' };
  const m = `#table(type table [${kol.map(k => `#"${k.ad.replace(/"/g, '""')}" = ${mTip[k.tip] || 'any'}`).join(', ')}], {${[0, 1, 2, 3, 4, 5].map(i => `{${kol.map(k => deger(k, i)).join(', ')}}`).join(', ')}})`;
  await writeFile(yol, t.replace(/(\n\tpartition [^\n]* = m\r?\n\t\tmode: import\r?\n\t\tsource =)[\s\S]*?(?=\r?\n\r?\n\tannotation|\r?\n\r?\n\t\w|$)/, (_, a) => a + ' ' + m)); console.log(`  veri yazıldı: ${path.basename(f)} (${kol.length} sütun)`);
}
const r = await readPath(path.resolve(giris)), R = analyze(buildProjects([r.extraction]).projects[0]);
const n = R.nodes.filter(x => x.kind === 'measure' && x.origin === 'model').sort((a, b) => b.usages.length - a.usages.length)[0], ad = `Yeni ad 'ş' ${n.name}`, b = copyRenameBlock(R, n, ad); if (b) { console.log('HATA  engellendi', b); process.exit(1); }
// Rapor, ölçünün bulunduğu sayfada açılsın: öteki sayfadaki uyarı ekranda görünmez. Üç kopya da bunu paylaşır
{ const tum = await readdir(giris, { recursive: true }), sayfa = n.usages.find(u => u.page && u.kind === 'field').page, pj = tum.find(f => /pages[\\/]pages\.json$/.test(f)); for (const f of tum.filter(f => /[\\/]page\.json$/.test(f))) { const k = JSON.parse(await readFile(path.join(giris, f), 'utf8')); if (k.displayName === sayfa) { const j = JSON.parse(await readFile(path.join(giris, pj), 'utf8')); j.activePageName = k.name; await writeFile(path.join(giris, pj), JSON.stringify(j, null, 2)); console.log(`  açılış sayfası: ${sayfa}`); } } }
const o = await buildRename(R, n, ad), v = await verifyRename(R, n, ad, o); console.log(`${n.table}[${n.name}] → ${ad}: ${n.usages.length} rapor kullanımı, ${o.places.model} model + ${o.places.report} rapor dosyası, doğrulama ${v.ok}`); if (!v.ok || !o.places.report) { console.log('HATA ', v.problems); process.exit(1); }
for (const [hedef, sec] of [[yeni, () => true], [kirik, p => /\.tmdl$|\.bim$/i.test(p)]]) { await cp(giris, hedef, { recursive: true }); for (const [p, d] of o.changed) if (sec(p)) await writeFile(path.join(hedef, ...p.split('/')), d); }
