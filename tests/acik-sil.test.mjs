// Açık modelden silme planı ve dosyada ad değiştirme (2 Ocak 2027)
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, decode } from '../web/js/core.js';
import { livePlan, removeColumnsStep, checkQueries, tagPlan, waitingItems } from '../web/js/acik-sil.js';
import { copyRenameBlock, buildRename, verifyRename } from '../web/js/ad-degistir.js';
import { visualQueries } from '../web/js/sorgu-uret.js';

const kol = (name, o = {}) => ({ name, dataType: 'int64', sourceColumn: name, summarizeBy: 'none', ...o }), M = (expression, mode = 'import', name = 'P') => ({ name, mode, source: { type: 'm', expression } });
const MODEL = () => ({ tables: [
  { name: 'Satış', columns: [kol('Tutar'), kol('BölgeId'), kol('Not', { sourceColumn: 'Kaynak Not' }), kol('Not2'), { type: 'calculated', name: 'Hesap', dataType: 'int64', expression: 'Satış[Not2] * 2' }], partitions: [M('let\n    Kaynak = Sql.Database("s", "d"),\n    Son = Kaynak\nin\n    Son')],
    measures: [{ name: 'Ciro', expression: 'SUM(Satış[Tutar])' }, { name: 'Boşta', expression: '[Ciro] * 2' }, { name: 'Oran', expression: '// [Ciro] burada yorum\nDIVIDE([Ciro], \'Satış\'[Ciro])', formatStringDefinition: { expression: 'IF([Ciro] > 1, "0", "0.0")' } }] },
  { name: 'Bölge', columns: [kol('Id', { isKey: true }), kol('Ad', { dataType: 'string' }), kol('Ek')], partitions: [M('Bolge')] }, { name: 'Canlı', columns: [kol('x'), kol('y')], partitions: [M('Canli', 'directQuery')] },
  { name: 'Yalnız', columns: [kol('a'), kol('b')], partitions: [M('Yalniz')] }], relationships: [{ name: 'r', fromTable: 'Satış', fromColumn: 'BölgeId', toTable: 'Bölge', toColumn: 'Id' }],
  perspectives: [{ name: 'P', tables: [{ name: 'Satış', measures: [{ name: 'Ciro' }] }] }], roles: [{ name: 'R', modelPermission: 'read', tablePermissions: [{ name: 'Satış', filterExpression: '[Ciro] > 0' }] }] });
const src = e => ({ Expression: { SourceRef: { Entity: e } } }), olcu = n => ({ Measure: { ...src('Satış'), Property: n }, Name: 'Satış.' + n, NativeReferenceName: n });
const config = { name: 'v', singleVisual: { visualType: 'table', projections: { Values: [{ queryRef: 'Bölge.Ad' }, { queryRef: 'Satış.Ciro' }] }, prototypeQuery: { Select: [{ Column: { ...src('Bölge'), Property: 'Ad' }, Name: 'Bölge.Ad' }, olcu('Ciro'), olcu('Oran')] }, columnProperties: { 'Satış.Ciro': { displayName: 'Ciro' } }, objects: { values: [{ selector: { metadata: 'Satış.Ciro' }, properties: {} }] } } };
const RAPOR = { sections: [{ name: 's', displayName: 'Özet', width: 1280, height: 720, visualContainers: [{ x: 0, y: 0, width: 9, height: 9, config: JSON.stringify(config), filters: JSON.stringify([{ expression: { Measure: { ...src('Satış'), Property: 'Ciro' } }, type: 'Advanced' }]) }] }] };
const coz = async (model = MODEL(), rapor = RAPOR) => { const enc = s => new TextEncoder().encode(JSON.stringify(s)); return analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'model.bim': { model }, 'report.json': rapor }).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]); };
const hepsi = R => [...R.items.map(n => ({ kind: 'node', id: n.id })), ...R.tableItems.map(x => ({ kind: 'table', id: x.id }))], ad = l => l.map(x => `${x.tablo}.${x.ad}`).sort();

test('sütun çıkarma adımı: let biçimi, satır sonu yorumu, tırnaklı ad, tek ifade ve ikinci kez', () => {
  const a = removeColumnsStep('let\n    Kaynak = X,\n    #"Son adım" = Y(Kaynak) // in the end\nin\n    #"Son adım"', ['A "b"', 'C'], 'Çıkarıldı');
  assert.equal(a, 'let\n    Kaynak = X,\n    #"Son adım" = Y(Kaynak) // in the end\n    ,\n    #"Çıkarıldı" = Table.RemoveColumns(#"Son adım", {"A ""b""", "C"}, MissingField.Ignore)\nin\n    #"Çıkarıldı"');
  assert.match(removeColumnsStep(a, ['D'], 'Çıkarıldı'), /#"Çıkarıldı 2" = Table\.RemoveColumns\(#"Çıkarıldı", \{"D"\}/);
  const t0 = performance.now(); removeColumnsStep('/*' + '*//*'.repeat(5000), ['x'], 'U'); assert.ok(performance.now() - t0 < 1000, 'bozuk yorumlu sorgu pencereyi dondurmaz'); assert.match(removeColumnsStep('/* not **/ // iki\nlet a = 1 in a', ['x'], 'U'), /^\/\* not \*\*\/ \/\/ iki\nlet a = 1,\n\s+#"U"/);
  assert.match(removeColumnsStep('let a = let b = 1 in b in a', ['x'], 'U'), /^let a = let b = 1 in b,\n\s+#"U" = Table\.RemoveColumns\(a, /);
  assert.match(removeColumnsStep('let x = 1 in Foo(x)', ['x'], 'U'), /^let\n {4}Onceki =\nlet x = 1 in Foo\(x\)\n {4},\n/);
});
test('açık modelde yalnız güvenli olan silinir, kalanın nedeni yazar; sorguya kaynaktaki ad gider', async () => {
  const R = await coz(), p = livePlan(R, hepsi(R), 'Çıkarıldı');
  assert.deepEqual(ad(p.items), ['Bölge.Ek', 'Canlı.Canlı', 'Satış.Boşta', 'Satış.Hesap', 'Satış.Not', 'Satış.Not2', 'Yalnız.Yalnız']); assert.equal(p.data, true);
  const c = livePlan(R, R.items.filter(n => n.table === 'Canlı').slice(0, 1).map(n => ({ kind: 'node', id: n.id })), 'x'); assert.deepEqual(c.skipped.map(x => x.code), ['direct'], 'DirectQuery tablosunun sorgusuna adım eklenmez');
  const s = p.queries.find(x => x.tablo === 'Satış'); assert.match(s.yeni, /RemoveColumns\(Son, \{"Kaynak Not", "Not2"\}/); assert.ok(p.queries.every(x => x.tablo !== 'Yalnız'));
  // Hesaplanmış sütun bırakılırsa dayandığı veri sütunu da kalır
  const yarim = livePlan(R, hepsi(R).filter(x => !(x.kind === 'node' && R.nodes[x.id].name === 'Hesap')), 'x'); assert.ok(!ad(yarim.items).includes('Satış.Not2')); assert.ok(yarim.skipped.some(x => x.code === 'breaks'));
});
test('tablonun bütün sütunları tek tek seçilince son sütun için hiçbiri silinmez', async () => {
  const R = await coz(), y = R.items.filter(n => n.table === 'Yalnız').map(n => ({ kind: 'node', id: n.id })), p = livePlan(R, y, 'x'); assert.equal(p.items.length, 0); assert.deepEqual(p.skipped.map(x => x.code), ['last', 'last']);
});
test('karşılaştırma sorguları silinen öğeyi içermez, görselde duran ölçüyü içerir', async () => {
  const R = await coz(), p = livePlan(R, hepsi(R), 'x'), q = checkQueries(R, p, visualQueries(R)); assert.ok(q.some(x => x.dax.includes('[Ciro]'))); assert.ok(!q.some(x => /Boşta|Yalnız/.test(x.dax))); assert.ok(q.every(x => /^EVALUATE\b/.test(x.dax)));
});
test('görselde kullanılan ölçünün adı: formül, biçim, rol, perspektif, görsel, süzgeç ve sütun ayarı birlikte değişir', async () => {
  const R = await coz(), n = R.nodes.find(x => x.name === 'Ciro'), yeni = "Net ]Ciro 'A'"; assert.equal(copyRenameBlock(R, n, yeni), null);
  const o = await buildRename(R, n, yeni), v = await verifyRename(R, n, yeni, o); assert.deepEqual(v.problems, []); assert.deepEqual(o.places, { model: 1, report: 1 });
  const m = JSON.parse(decode(o.changed.get('model.bim'))).model, c = JSON.parse(JSON.parse(decode(o.changed.get('report.json'))).sections[0].visualContainers[0].config);
  assert.equal(m.tables[0].measures[2].expression, "// [Ciro] burada yorum\nDIVIDE([Net ]]Ciro 'A'], 'Satış'[Net ]]Ciro 'A'])"); assert.match(m.tables[0].measures[2].formatStringDefinition.expression, /^IF\(\[Net ]]Ciro/); assert.match(m.roles[0].tablePermissions[0].filterExpression, /Net/); assert.equal(m.perspectives[0].tables[0].measures[0].name, yeni);
  assert.deepEqual(Object.keys(c.singleVisual.columnProperties), ['Satış.' + yeni]); assert.equal(c.singleVisual.columnProperties['Satış.' + yeni].displayName, 'Ciro', 'kullanıcının verdiği ad durur'); assert.equal(c.singleVisual.objects.values[0].selector.metadata, 'Satış.' + yeni); assert.ok(!JSON.stringify(c).includes('"Property":"Ciro"'));
  assert.deepEqual(copyRenameBlock(R, n, 'oran').code, 'exists'); assert.equal(copyRenameBlock(R, n, 'Ciro').code, 'badName'); assert.equal(copyRenameBlock(R, n, 'tutar').code, 'exists');
});
test('bozuk kopya verilmez: raporda bir yer eski adla kalırsa doğrulama yakalar', async () => {
  const R = await coz(), n = R.nodes.find(x => x.name === 'Ciro'), o = await buildRename(R, n, 'Net'); o.changed.delete('report.json'); const v = await verifyRename(R, n, 'Net', o); assert.equal(v.ok, false); assert.ok(v.problems.some(x => /Ciro|Net/.test(x)));
});

test('önce gizle sonra sil: kullanılmayan etiketlenir; bekleyen gün sayılır, kullanılmaya başlayan ayrılır', async () => {
  const R = await coz(), l = ad(tagPlan(R, hepsi(R))); assert.ok(l.includes('Satış.Boşta') && l.includes('Yalnız.Yalnız') && !l.includes('Yalnız.a') && !l.includes('Satış.Ciro'), l.join()); assert.ok(l.includes('Canlı.Canlı'));
  const m = MODEL(), etiket = v => [{ name: 'MeasureSieve_Bekliyor', value: v }]; m.tables[0].measures[1].annotations = etiket('2027-01-02|0'); m.tables[0].measures[0].annotations = etiket('2027-01-20|1'); m.tables[3].annotations = etiket('2027-01-12|0');
  const R2 = await coz(m), w = waitingItems(R2, new Date('2027-02-01T09:00:00').getTime()); assert.deepEqual(w.map(x => [x.item.ad, x.gun, x.used]), [['Boşta', 30, false], ['Yalnız', 20, false], ['Ciro', 12, true]]);
  const k = ad(tagPlan(R2, hepsi(R2))); assert.ok(!k.includes('Satış.Boşta') && !k.includes('Yalnız.Yalnız')); assert.equal(waitingItems(R).length, 0);
});
test('aynı modele bağlı ikinci rapor: onun kullandığı silinebilir görünmez, görselleri karşılaştırmaya girer', async () => {
  const enc = s => new TextEncoder().encode(JSON.stringify(s)), r2 = JSON.parse(JSON.stringify(RAPOR).replace(/Oran/g, 'Boşta')), pbir = { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } };
  const d = { 'A.Report/report.json': RAPOR, 'A.Report/definition.pbir': pbir, 'B.Report/report.json': r2, 'B.Report/definition.pbir': pbir, 'M.SemanticModel/model.bim': { model: MODEL() } };
  const P = buildProjects([await extractGroup({ label: 'x', kind: 'zip', entries: Object.entries(d).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects; assert.equal(P.length, 1); const R = analyze(P[0]); assert.equal(R.reports.length, 2);
  const p = livePlan(R, hepsi(R), 'x'); assert.ok(!ad(p.items).includes('Satış.Boşta'), ad(p.items).join()); assert.equal(new Set(checkQueries(R, p, visualQueries(R)).map(q => q.id)).size, checkQueries(R, p, visualQueries(R)).length); assert.equal(visualQueries(R).length, 2);
});
