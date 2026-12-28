// Betiğin silemediği öğe modelde kalır: onun kullandığı hiçbir şey de silinmez (27 Aralık 2026, sürekli kontrolün bulduğu hata).
// Elle bir ölçü ile onu formülünde kullanan hesaplanmış tablonun sütunu birlikte seçilince betik ölçüyü siliyor, tablo bozuluyordu.
// Aynı seçim dört yerde denenir: Tabular Editor betiği, Power Query adımı, temizlenmiş kopya, MCP.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { extractGroup, buildProjects, analyze, removalPlan, teScript, nodeLabel } from '../web/js/core.js';
import { cleanupPlan } from '../web/js/clean.js';
import { makeT } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const kol = (name, ek = {}) => ({ name, dataType: 'string', sourceColumn: name, ...ek });
const olc = o => Object.entries(o).map(([name, expression]) => ({ name, expression }));
const veri = { partitions: [{ name: 'p', mode: 'import', source: { type: 'm', expression: 'let S = 1 in S' } }] };
const hesap = expression => ({ partitions: [{ name: 'p', source: { type: 'calculated', expression } }] });
const hk = (name, ek = {}) => ({ name, type: 'calculatedTableColumn', dataType: 'string', sourceColumn: `[${name}]`, ...ek });

const MODEL = { tables: [
  { name: 'Satış', columns: [kol('Tutar'), kol('Şehir'), kol('Kod'), kol('Ülke'), { name: 'Etiket', type: 'calculated', dataType: 'string', expression: '[Kod] & "x"' }],
    measures: olc({ Toplam: 'SUM(Satış[Tutar])', Eşik: '1', Alt: '[Eşik] + 1', Seçenek: '2', Oran: '3', Çarpan: '4' }), hierarchies: [{ name: 'Yer', levels: [{ name: 'Ülke', column: 'Ülke' }, { name: 'Etiket', column: 'Etiket' }] }], ...veri },
  { name: 'Seçilen', columns: [hk('Şehir'), hk('Sıralı', { sortByColumn: 'Sıra' }), { name: 'Sıra', type: 'calculated', dataType: 'string', expression: '1' }], measures: [], ...hesap('FILTER(VALUES(Satış[Şehir]), [Alt] > 0)') },
  { name: 'Eksen', columns: [hk('Eksen'), hk('Eksen Alanları'), hk('Eksen Sırası')], measures: [], ...hesap('{("Seçenek", NAMEOF(\'Satış\'[Seçenek]), 0)}') },
  { name: 'Grup', columns: [kol('Ad', { sourceColumn: 'Name' }), kol('Sıra No', { sourceColumn: 'Ordinal' })], measures: [], calculationGroup: { calculationItems: [{ name: 'Kat', expression: 'SELECTEDMEASURE() * [Çarpan]' }] }, partitions: [{ name: 'p', source: { type: 'calculationGroup' } }] }
], relationships: [] };
const S = { SourceRef: { Entity: 'Satış' } };
const alan = [{ Measure: { Expression: S, Property: 'Toplam' }, Name: 'a' }, { HierarchyLevel: { Expression: { Hierarchy: { Expression: S, Hierarchy: 'Yer' } }, Level: 'Ülke' }, Name: 'b' }];
const RAPOR = {
  'M.Report/definition.pbir': { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } },
  'M.Report/definition/reportExtensions.json': { name: 'extension', entities: [{ name: 'Satış', measures: [{ name: 'Rapor Oranı', dataType: 'Double', expression: '[Oran] * 2' }] }] },
  'M.Report/definition/pages/s1/page.json': { name: 's1', displayName: 'Ana' },
  'M.Report/definition/pages/s1/visuals/v1/visual.json': { name: 'v1', visual: { visualType: 'tableEx', query: { queryState: { Values: { projections: alan.map(field => { const { Name, ...f } = field; return { field: f }; }) } } } } }
};
const DOSYA = { 'M.SemanticModel/model.bim': { compatibilityLevel: 1601, model: MODEL }, 'M.SemanticModel/definition.pbism': { version: '4.0' }, ...RAPOR };

async function yukle() {
  const g = await extractGroup({ label: 'M', kind: 'folder', entries: Object.entries(DOSYA).map(([p, s]) => ({ path: p, read: async () => enc(s) })) });
  return analyze(buildProjects([g]).projects[0]);
}
const sec = (r, adlar) => adlar.map(a => {
  const t = /^'(.+)'$/.exec(a);
  if (t) return { kind: 'table', id: r.tables.find(x => x.name === t[1]).id };
  const n = r.nodes.find(x => nodeLabel(x) === a); assert.ok(n, a + ' modelde yok');
  return { kind: 'node', id: n.id };
});

// [konu, seçim, silinmemesi gerekenler (betik satırı ya da Power Query adı), betikte aranan neden]
const DURUM = [
  ['hesaplanmış tablo: ölçü', ['Satış[Alt]', 'Seçilen[Şehir]', 'Seçilen[Sıralı]', 'Seçilen[Sıra]'], ['"Alt"', '"Sıra"'], /Atlandı: Satış\[Alt\] silinirse .*'Seçilen'/],
  ['hesaplanmış tablo: zincirin altındaki ölçü', ['Satış[Eşik]', 'Satış[Alt]', 'Seçilen[Şehir]'], ['"Eşik"', '"Alt"'], /Atlandı: Satış\[Eşik\] silinirse .*Satış\[Alt\]/],
  ['hesaplanmış tablo: veri sütunu (Power Query)', ['Satış[Şehir]', 'Seçilen[Şehir]'], ['"Şehir"'], /Atlandı: Satış\[Şehir\] silinirse .*'Seçilen'/],
  ['hesaplanmış tablonun sıralama sütunu', ['Seçilen[Sıralı]', 'Seçilen[Sıra]'], ['"Sıra"'], /Atlandı: Seçilen\[Sıra\] silinirse Seçilen\[Sıralı\] bozulur; onu betik silemez/],
  ['alan parametresi', ['Satış[Seçenek]', 'Eksen[Eksen]', 'Eksen[Eksen Alanları]', 'Eksen[Eksen Sırası]'], ['"Seçenek"'], /Atlandı: Satış\[Seçenek\] silinirse .*'Eksen'/],
  ['hesaplama grubu: ölçü ve grubun sütunları', ['Satış[Çarpan]', 'Grup[Ad]', 'Grup[Sıra No]'], ['"Çarpan"', '"Name"', '"Ordinal"', '"Ad"'], /Atlandı: Grup\[Ad\] silinirse Grup bozulur; onu betik silemez/],
  ['görselde kullanılan hiyerarşinin düzeyi', ['Satış[Etiket]', 'Satış[Kod]'], ['"Etiket"', '"Kod"'], /Atlandı: Satış\[Etiket\] .*Yer/],
  ['rapor ölçüsünün kullandığı ölçü', ['Satış[Oran]', 'Satış[Rapor Oranı]'], ['"Oran"'], /Atlandı: Satış\[Oran\] silinirse .*Rapor Oranı.* bozulur; onu betik silemez/]
];
const temizle = s => s.split('\n').filter(l => !l.startsWith('//')).join('\n');

for (const [konu, secim, kalmali, neden] of DURUM) test(`betik, Power Query ve kopya: ${konu}`, async () => {
  const r = await yukle(), s = sec(r, secim);
  for (const sira of [s, [...s].reverse()]) for (const dil of ['tr', 'en']) {
    const sc = teScript(r, removalPlan(r, sira), makeT(dil)), kod = temizle(sc.script) + '\n' + temizle(sc.powerQuery);
    for (const k of kalmali) assert.ok(!kod.includes(k), `${dil}: ${k} silinmemeli\n${sc.script}\n${sc.powerQuery}`);
    if (dil === 'tr') assert.match(sc.script, neden);
    assert.doesNotMatch(sc.script, /\{\w+\}|script\.\w+/);
  }
  const kp = cleanupPlan(r, s);
  assert.deepEqual(kp.removed.filter(x => secim.includes(x)), [], 'kopyadan hiçbiri çıkmaz');
});

test('tablonun kendisi de seçilirse hepsi silinir, önce tablo', async () => {
  const r = await yukle(), sc = teScript(r, removalPlan(r, sec(r, ['Satış[Alt]', "'Seçilen'", 'Satış[Şehir]'])), makeT('tr'));
  const a = sc.script.indexOf('Model.Tables["Seçilen"].Delete();'), b = sc.script.indexOf('Measures["Alt"].Delete();');
  assert.ok(a > 0 && b > a, sc.script); assert.match(sc.powerQuery, /"Şehir"/);
  const kp = cleanupPlan(r, sec(r, ['Satış[Alt]', "'Seçilen'"])); assert.deepEqual([...kp.removed].sort(), ["'Seçilen'", 'Satış[Alt]'].sort());
});

test('MCP silme planı aynı kuralı uygular', async () => {
  const iste = createRequire(new URL('../mcp/package.json', import.meta.url)), al = async s => import(pathToFileURL(iste.resolve(s)).href);
  const { Client } = await al('@modelcontextprotocol/client'), { StdioClientTransport } = await al('@modelcontextprotocol/client/stdio');
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ms-kalan-')));
  const c = new Client({ name: 'test', version: '1' });
  try {
    for (const [p, s] of Object.entries(DOSYA)) { const y = path.join(d, p); fs.mkdirSync(path.dirname(y), { recursive: true }); fs.writeFileSync(y, enc(s)); }
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [new URL('../mcp/server.mjs', import.meta.url).pathname, d] }));
    for (const [konu, ogeler, kalmali, neden] of DURUM) {
      const m = (await c.callTool({ name: 'silme_plani', arguments: { yollar: [d], ogeler } })).content[0].text;
      const kod = [...m.matchAll(/```\w+\n([\s\S]*?)\n```/g)].map(x => temizle(x[1])).join('\n');
      for (const k of kalmali) assert.ok(!kod.includes(k), `${konu}: ${k}\n${m}`);
      assert.match(m, neden, konu);
    }
    // Elle seçim gerekmez: tablo kapsamı istenmeyince kullanılmayan tablo kalır, formülünün kullandıkları da kalmalı
    const plan = async kapsam => { const m = (await c.callTool({ name: 'silme_plani', arguments: { yollar: [d], ...(kapsam ? { kapsam } : {}) } })).content[0].text; return [m, [...m.matchAll(/```\w+\n([\s\S]*?)\n```/g)].map(x => temizle(x[1])).join('\n')]; };
    for (const kapsam of [['measure', 'sutun'], ['measure'], undefined]) {
      const [m, kod] = await plan(kapsam);
      for (const k of ['"Alt"', '"Eşik"', '"Seçenek"', '"Şehir"']) assert.ok(!kod.includes(k), `${kapsam}: ${k}\n${m}`);
      assert.match(m, /Atlandı: Satış\[Seçenek\] silinirse .*'Eksen'/);
    }
    const [m, kod] = await plan(['measure', 'sutun', 'tablo']);
    for (const k of ['Tables["Seçilen"].Delete', 'Tables["Eksen"].Delete', '"Alt"', '"Seçenek"']) assert.ok(kod.includes(k), `üç kapsam: ${k}\n${m}`);
  } finally { await c.close(); fs.rmSync(d, { recursive: true, force: true }); }
});
