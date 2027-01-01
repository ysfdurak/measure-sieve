// Perspektif, çeviri ve işlev içindeki yalın sütun (1.10.0): cevaplar Tabular Editor'ın kendi çıktısıyla karşılaştırılırken bulundu. Örnekler bizimdir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects } from '../web/js/core.js';
import { readBpaRules, bpaList, runBpa } from '../web/js/bpa.js';
const oku = async d => buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries(d).map(([p, v]) => ({ path: 'M.SemanticModel/' + p, read: async () => new TextEncoder().encode(v) })) })]).projects[0].model;
const kural = (Scope, Expression) => readBpaRules(bpaList(JSON.stringify([{ ID: 'K', Name: 'K', Category: 'x', Severity: 1, Scope, Expression }])));
const kos = (m, ...k) => { const r = runBpa(m, kural(...k)); return { ad: r.hits.flatMap(h => h.items.map(x => x.name)).sort(), atlanan: r.skipped.length }; };
const T = 'table Satış\n\n\tmeasure Ciro = SUM(Satış[Tutar])\n\n\tcolumn Tutar\n\t\tdataType: int64\n\t\tsourceColumn: Tutar\n\n\tcolumn Kargo\n\t\tdataType: int64\n\t\tisHidden\n\t\tsourceColumn: Kargo\n';
const taban = { 'definition/model.tmdl': 'model Model\n\nref table Satış\n', 'definition/tables/Satış.tmdl': T };
const BOS = ['Perspective', 'Model.Tables.Any(InPerspective[current.Name]) == false'];

test('boş perspektif PBIP klasöründe de bulunur; dolu olan susar', async () => {
  const m = await oku({ ...taban, 'definition/perspectives/Boş.tmdl': "perspective 'Boş Görünüm'\n", 'definition/perspectives/Dolu.tmdl': 'perspective Dolu\n\n\tperspectiveTable Satış\n\n\t\tperspectiveMeasure Ciro\n' });
  assert.deepEqual(kos(m, ...BOS), { ad: ['Boş Görünüm'], atlanan: 0 });
  assert.deepEqual(kos(m, 'Measure, DataColumn', 'InPerspective["Dolu"]').ad, ['Ciro']);
  const hepsi = await oku({ ...taban, 'definition/perspectives/H.tmdl': 'perspective H\n\n\tperspectiveTable Satış\n\t\tincludeAll\n' }); assert.deepEqual(kos(hepsi, 'DataColumn', 'InPerspective["H"]').ad, ['Kargo', 'Tutar']);
});
test('model.bim içindeki perspektif aynı okunur', async () => {
  const m = await oku({ 'model.bim': JSON.stringify({ model: { tables: [{ name: 'Satış', columns: [{ name: 'Tutar', dataType: 'int64', sourceColumn: 'Tutar' }], partitions: [] }], perspectives: [{ name: 'Boş' }, { name: 'Dolu', tables: [{ name: 'Satış', columns: [{ name: 'Tutar' }] }] }] } }) });
  assert.deepEqual(kos(m, ...BOS).ad, ['Boş']); assert.deepEqual(kos(m, 'DataColumn', 'InPerspective["Dolu"]').ad, ['Tutar']);
});
test('çeviri dosyası: içinde çeviri varsa kural temiz sayılmaz, yoksa çeviri boştur', async () => {
  const k = ['Measure', 'string.IsNullOrEmpty(TranslatedNames["en-US"])'], c = s => ({ ...taban, 'definition/cultures/en-US.tmdl': 'cultureInfo en-US\n\n' + s });
  assert.deepEqual(kos(await oku(c('\tlinguisticMetadata =\n\t\t\t{\n\t\t\t  "Version": "1.0.0"\n\t\t\t}\n\t\tcontentType: json\n')), ...k), { ad: ['Ciro'], atlanan: 0 });
  assert.equal(kos(await oku(c('\ttranslation\n\n\t\tmodel Model\n\n\t\t\ttable Satış\n\n\t\t\t\tmeasure Ciro\n\t\t\t\t\tcaption: Revenue\n')), ...k).atlanan, 1);
});
test('işlevin içinde tablo adı yazılmadan kullanılan sütun kullanılıyor sayılır', async () => {
  const k = ['DataColumn', 'IsHidden and ReferencedBy.Count = 0'];
  assert.deepEqual(kos(await oku(taban), ...k).ad, ['Kargo']);
  assert.deepEqual(kos(await oku({ ...taban, 'definition/functions.tmdl': "function Gider = () => SUMX ( 'Satış', [Kargo] )\n" }), ...k).ad, []);
});
test('perspektif ve çeviri dosyası modelin okunurluğunu değiştirmez (kesik ya da satır sonsuz olsa da)', async () => {
  const kirp = d => Object.fromEntries(Object.entries(d).map(([p, v]) => [p, v.trimEnd()])), yan = { 'definition/cultures/tr-TR.tmdl': 'cultureInfo tr-TR\n\n\tlinguisticMetadata =\n\t\t\t{}\n', 'definition/perspectives/K.tmdl': 'perspective K\n\n\tperspectiveTable Sat' };
  for (const d of [taban, kirp(taban)]) { const [a, b] = [await oku(d), await oku({ ...d, ...yan })]; assert.deepEqual([b.unread, b.bareTail], [a.unread, a.bareTail]); }
  const SON = '\n\tpartition Satış = m\n\t\tmode: import\n\t\tsource = 1\n\n\tannotation PBI_ResultType = Table\n', biten = kirp({ ...taban, 'definition/tables/Satış.tmdl': T + SON, 'definition/tables/İade.tmdl': T.replaceAll('Satış', 'İade').replace('Ciro', 'İade Tutarı') + SON.replace('Satış', 'İade') }), m = await oku({ ...biten, ...yan });
  assert.deepEqual([m.unread, m.bareTail], [[], true]);
});
