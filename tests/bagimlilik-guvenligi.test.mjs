// Bağımlılık analizi güvenliği (denetim GH-018): araç, kullanılan bir öğeyi "kullanılmıyor" saymamalı.
// Zor durumlar: döngüsel başvuru, dolaylı zincir, alan parametresi (NAMEOF), hesaplama grubu, RLS rol filtresi,
// koşullu biçim / dinamik biçim dizesi, yalnız yer iminde kullanım, rapor yokken karar verilmemesi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, removalPlan } from '../web/js/core.js';

const enc = (s) => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (path, data) => ({ path, read: async () => enc(data) });
async function run(entries) {
  const g = await extractGroup({ label: 'test', kind: 'folder', entries });
  return buildProjects([g]).projects.map(analyze);
}
const find = (res, label) => res.items.find((n) => `${n.table}[${n.name}]` === label || n.name === label);
const kart = (prop, entity = 'Sales') => ({ visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Measure: { Expression: { SourceRef: { Entity: entity } }, Property: prop } } }] } } } } });

function model(extra = []) {
  return [
    entry('M.SemanticModel/definition/tables/Sales.tmdl', [
      'table Sales',
      '\tmeasure Gosterilen = [Ara1] + 0',
      '\tmeasure Ara1 = [Ara2] * 2',
      '\tmeasure Ara2 = SUM(Sales[Tutar])',
      // Döngü (DAX bunu kabul etmez ama dosyada olabilir): analiz takılmamalı, ikisi de "kullanılmıyor" demeye cüret etmemeli değil;
      // rapor onları kullanmadığı için aday olabilirler, önemli olan sonsuz döngüye girmemesi.
      '\tmeasure DongüA = [DongüB] + 1',
      '\tmeasure DongüB = [DongüA] + 1',
      '\tmeasure ParametredeKullanilan = SUM(Sales[Tutar]) / 2',
      '\tmeasure YalnizYerImi = 42',
      '\tmeasure Yetim = 1',
      '\tcolumn Tutar',
      '\t\tdataType: double',
      '\tcolumn Bolge',
      '\t\tdataType: string',
      '',
    ].join('\n')),
    // Alan parametresi: NAMEOF ile ölçüye başvuran hesaplanmış tablo.
    entry('M.SemanticModel/definition/tables/Parametre.tmdl', [
      'table Parametre',
      '\tcolumn Parametre',
      '\t\tdataType: string',
      '\tpartition Parametre = calculated',
      "\t\tsource = {(\"Yarı\", NAMEOF('Sales'[ParametredeKullanilan]), 0)}",
      '',
    ].join('\n')),
    // RLS: rol filtresi Sales[Bolge] sütununu kullanır.
    entry('M.SemanticModel/definition/roles/Bolge.tmdl', 'role Bolge\n\tmodelPermission: read\n\ttablePermission Sales = [Bolge] = "Marmara"\n'),
    entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }),
    entry('R.Report/definition/pages/p/page.json', { name: 'p', displayName: 'Sayfa' }),
    entry('R.Report/definition/pages/p/visuals/v/visual.json', kart('Gosterilen')),
    entry('R.Report/definition/pages/p/visuals/w/visual.json', { visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Column: { Expression: { SourceRef: { Entity: 'Parametre' } }, Property: 'Parametre' } } }] } } } } }),
    entry('R.Report/definition/bookmarks/b1.bookmark.json', { displayName: 'Senaryo', explorationState: { sections: { p: { visualContainers: { v: { singleVisual: kart('YalnizYerImi').visual } } } } } }),
    ...extra,
  ];
}

test('GH-018: dolaylı zincir, alan parametresi ve RLS sütunu kullanılmıyor sayılmaz; döngü analizi kilitlemez', async () => {
  const [res] = await run(model());
  assert.equal(find(res, 'Gosterilen').status, 'used');
  assert.equal(find(res, 'Ara1').status, 'indirect', 'zincirin ortası');
  assert.equal(find(res, 'Ara2').status, 'indirect', 'zincirin sonu');
  assert.notEqual(find(res, 'ParametredeKullanilan').status, 'unused', 'alan parametresindeki ölçü');
  assert.notEqual(find(res, 'Sales[Bolge]').status, 'unused', 'RLS filtresindeki sütun');
  assert.notEqual(find(res, 'YalnizYerImi').status, 'unused', 'yalnız yer iminde: silinmez, gözden geçirilir');
  assert.equal(find(res, 'Yetim').status, 'unused');
  for (const n of ['DongüA', 'DongüB']) assert.ok(find(res, n), `${n} analiz edildi (döngü takılmadı)`);
});

test('GH-018: silme planı yalnız kullanılmayanı içerir; kullanılan bir öğeye bağımlı öğe seçilmeden kaldırılmaz', async () => {
  const [res] = await run(model());
  const yetim = find(res, 'Yetim');
  const plan = removalPlan(res, [yetim.id]);
  const silinen = JSON.stringify(plan);
  for (const korunan of ['Gosterilen', 'Ara1', 'Ara2', 'ParametredeKullanilan', 'YalnizYerImi']) assert.ok(!silinen.includes(`"${korunan}"`), `${korunan} plana girmemeli`);
});

test('GH-018: rapor yoksa hiçbir ölçü "kullanılmıyor" diye işaretlenmez', async () => {
  const yalnizModel = model().filter((e) => !e.path.startsWith('R.Report'));
  const [res] = await run(yalnizModel);
  assert.ok(res.items.every((n) => n.status !== 'unused'), 'rapor olmadan karar verilmez');
});
