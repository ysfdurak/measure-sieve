// Düğmenin ürettiği sayfadan silme isteği çıkarır: node sil-plan.mjs <sayfa.html> <çıktı.json>
//   asil  bütün adaylar (pencerede "görünen adayları seç" ile aynı)
//   ters  bilerek yanlış: raporda sonucu değiştiren bir veri sütunu silinmek istenir, kesinleşmemeli
import { readFile, writeFile } from 'node:fs/promises';
import { analyze, buildProjects, CANDIDATE, extractGroup, nodeLabel } from '../../web/js/core.js';
import { checkQueries, livePlan, removeColumnsStep } from '../../web/js/acik-sil.js';
import { visualQueries } from '../../web/js/sorgu-uret.js';
const [sayfa, cikti] = process.argv.slice(2), d = JSON.parse(/<script type="application\/json" id="desktopData">([\s\S]*?)<\/script>/.exec((await readFile(sayfa, 'utf8')).replace(/^\uFEFF/, ''))[1]);
const x = await extractGroup({ label: d.name, kind: 'zip', entries: d.entries.map(e => ({ path: e.path, read: async () => new Uint8Array(Buffer.from(e.b64, 'base64')) })) }), R = analyze(buildProjects([x]).projects[0]), V = visualQueries(R);
const sec = [...R.tableItems.filter(t => CANDIDATE(t.status)).map(t => ({ kind: 'table', id: t.id })), ...R.items.filter(n => CANDIDATE(n.status)).map(n => ({ kind: 'node', id: n.id }))], P = livePlan(R, sec, 'Kullanılmayan sütunlar çıkarıldı');
const paket = (items, queries, kontrol) => ({ saniye: 60, ogeler: items, sorgular: queries, kontrol });
// Görselde ölçüyle birlikte duran veri sütunu: silinince o görselin sorgusu çalışmaz
const kurban = V.filter(v => v.meas.length).flatMap(v => v.cols).find(c => !c.calculated && !c.structural.length && R.tables[c.tableId].queries.length && !c.usedBy.size);
const ters = kurban ? paket([{ tur: 'sutun', tablo: kurban.table, ad: kurban.name }], R.tables[kurban.tableId].queries.map(q => ({ tablo: kurban.table, bolum: q.name, eski: q.expr, yeni: removeColumnsStep(q.expr, [kurban.source || kurban.name], 'x') })), V.map(v => ({ id: v.id, label: v.label, dax: v.dax }))) : null;
await writeFile(cikti, JSON.stringify({ asil: paket(P.items, P.queries, checkQueries(R, P, V)), ters }));
console.log(`Silme planı: ${P.count('olcu')} ölçü, ${P.count('sutun')} sütun, ${P.count('tablo')} tablo; ${P.queries.length} sorguya adım; kapsam dışı ${P.skipped.length} (${Object.entries(P.skipped.reduce((o, s) => ({ ...o, [s.code]: (o[s.code] || 0) + 1 }), {})).map(e => e.join(' ')).join(', ')}); süzgeçli görsel ${V.filter(v => v.plain !== v.dax).length}/${V.length}, bir bölümü çevrilemeyen ${V.filter(v => v.skipped.length).length} (${[...new Set(V.flatMap(v => v.skipped.map(s => s.type + '/' + s.why)))].join(', ')}); ters deneme: ${kurban ? nodeLabel(kurban) : 'yok'}`);
