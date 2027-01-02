// Rapor süzgeçleri → DAX (2 Ocak 2027). Çevrilemeyen süzgeç sessizce atlanmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { literalDax, visualFilters } from '../web/js/suzgec.js';
import { visualQueries } from '../web/js/sorgu-uret.js';

const kol = (name, dataType = 'string') => ({ name, dataType, sourceColumn: name }), MODEL = { tables: [
  { name: "Ürün'ler", columns: [kol('Ad'), kol('Renk'), kol('Yıl', 'int64'), kol('Gün', 'dateTime')], measures: [{ name: 'Ciro', expression: '1' }], hierarchies: [{ name: 'H', levels: [{ name: 'Düzey', column: 'Renk', ordinal: 0 }] }], partitions: [{ name: 'p', source: { type: 'm', expression: 'X' } }] },
  { name: 'Öteki', columns: [kol('a')], partitions: [{ name: 'p', source: { type: 'm', expression: 'Y' } }] }] };
const E = { From: [{ Name: 'u', Entity: "Ürün'ler" }, { Name: 'o', Entity: 'Öteki' }] }, sr = s => ({ Expression: { SourceRef: { Source: s } } }), c = (p, s = 'u') => ({ Column: { ...sr(s), Property: p } }), m = p => ({ Measure: { ...sr('u'), Property: p } }), l = v => ({ Literal: { Value: v } });
const suz = (Condition, type = 'Advanced') => ({ type, filter: { ...E, Where: [{ Condition }] } }), In = (v, ...k) => ({ In: { Expressions: k, Values: v.map(r => r.map(l)) } });
const ent = (kind, p) => ({ [kind]: { Expression: { SourceRef: { Entity: "Ürün'ler" } }, Property: p } });
const gorsel = (id, tur, alanlar, o = {}) => ({ x: 0, y: 0, width: 9, height: 9, filters: JSON.stringify(o.filters || []), config: JSON.stringify({ name: id, singleVisual: { visualType: tur, objects: o.objects, prototypeQuery: { Select: alanlar } } }) });
async function kur({ rapor = [], sayfa = [], gorselF = [], dilim = null, off = [] }) {
  const R = { filters: JSON.stringify(rapor), sections: [{ name: 's1', displayName: 'Sayfa', filters: JSON.stringify(sayfa), config: JSON.stringify({ relationships: off }), visualContainers: [gorsel('v1', 'tableEx', [ent('Column', 'Ad'), ent('Measure', 'Ciro')], { filters: gorselF }), ...(dilim ? [gorsel('d1', 'slicer', [ent('Column', 'Renk')], { objects: { general: [{ properties: { filter: { filter: { ...E, Where: [{ Condition: dilim }] } } } }] } })] : [])] }] };
  const enc = s => new TextEncoder().encode(JSON.stringify(s)); return analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'model.bim': { model: MODEL }, 'report.json': R }).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]);
}
const F = async o => { const R = await kur(o); return visualFilters(R, R.reports[0].name, 'Sayfa', 'v1'); }, tek = async k => (await F({ gorselF: [suz(k)] })), A = "'Ürün''ler'[Ad]", Y = "'Ürün''ler'[Yıl]", G = "'Ürün''ler'[Gün]";

test('değerler: metin, sayı, tarih, boş; bilinmeyen biçim çevrilmez', () => {
  assert.equal(literalDax("'O''Neil \"x\"'"), '"O\'Neil ""x"""'); assert.equal(literalDax('2015L'), '2015'); assert.equal(literalDax('1.25D'), '1.25'); assert.equal(literalDax('null'), 'BLANK()'); assert.equal(literalDax('true'), 'TRUE()');
  assert.equal(literalDax("datetime'2024-01-31T00:00:00'"), 'DATE(2024, 1, 31)'); assert.equal(literalDax("datetime'2024-01-31T08:05:09.0000000'"), 'DATE(2024, 1, 31) + TIME(8, 5, 9)'); assert.throws(() => literalDax("guid'1'"));
});
test('koşullar: liste, boşla karışık liste, hariç tutma, aralık, içerir, iki sütunlu seçim', async () => {
  const d = async k => (await tek(k)).tables.join();
  assert.equal(await d(In([["'a'"], ["'b'"]], c('Ad'))), `FILTER(KEEPFILTERS(VALUES(${A})), (${A} IN {"a", "b"}))`);
  assert.match(await d({ Not: { Expression: In([["'a'"], ['null']], c('Ad')) } }), /NOT \(\('Ürün''ler'\[Ad\] IN \{"a"\} \|\| ISBLANK\('Ürün''ler'\[Ad\]\)\)\)/);
  assert.match(await d({ And: { Left: { Comparison: { ComparisonKind: 2, Left: c('Yıl'), Right: l('2020L') } }, Right: { Comparison: { ComparisonKind: 3, Left: c('Yıl'), Right: l('2024L') } } } }), /\('Ürün''ler'\[Yıl\] >= 2020 && 'Ürün''ler'\[Yıl\] < 2024\)/);
  assert.ok((await d({ Between: { Expression: c('Yıl'), LowerBound: l('1L'), UpperBound: l('5L') } })).includes(`(${Y} >= 1 && ${Y} <= 5)`)); assert.ok((await d({ Contains: { Left: c('Ad'), Right: l("'x'") } })).includes(`SEARCH("x", ${A}, 1, 0) > 0`));
  assert.match(await d(In([["'a'", '3L']], c('Ad'), c('Yıl'))), /ALL\('Ürün''ler'\[Ad\], 'Ürün''ler'\[Yıl\]\)/); assert.match(await d({ Comparison: { ComparisonKind: 0, Left: { HierarchyLevel: { Expression: { Hierarchy: { ...sr('u'), Hierarchy: 'H' } }, Level: 'Düzey' } }, Right: l("'k'") } }), /\[Renk\] = "k"/);
});
test('tarih: gün aralığı gece yarısını kapsar, göreli tarih bugüne göre', async () => {
  const g = async k => (await tek(k)).tables.join(), gun = v => ({ DateSpan: { Expression: l(v), TimeUnit: 0 } });
  assert.ok((await g({ Comparison: { ComparisonKind: 4, Left: c('Gün'), Right: gun("datetime'2024-01-31T00:00:00'") } })).includes(`${G} < (TRUNC(DATE(2024, 1, 31))) + 1`));
  const r = await g({ Between: { Expression: c('Gün'), LowerBound: { DateSpan: { Expression: { DateAdd: { Expression: { Now: {} }, Amount: -3, TimeUnit: 2 } }, TimeUnit: 0 } }, UpperBound: { DateSpan: { Expression: { Now: {} }, TimeUnit: 0 } } } }); assert.ok(r.includes('EDATE(NOW(), -3)') && r.includes(`${G} < (TRUNC(NOW())) + 1`), r);
  const son = { ScopedEval: { Expression: { Aggregation: { Expression: c('Gün'), Function: 4 } }, Scope: [] } }, s = await g({ Between: { Expression: c('Gün'), LowerBound: { DateSpan: { Expression: { DateAdd: { Expression: son, Amount: -2, TimeUnit: 1 } }, TimeUnit: 0 } }, UpperBound: { DateSpan: { Expression: son, TimeUnit: 0 } } } }); assert.ok(s.includes(`(CALCULATE(MAX(${G}), REMOVEFILTERS())) + -14`), s);
  const h = await tek({ Comparison: { ComparisonKind: 0, Left: c('Gün'), Right: { DateSpan: { Expression: l("datetime'2024-01-31T00:00:00'"), TimeUnit: 1 } } } }); assert.deepEqual(h.skipped.map(x => x.why), ['unit']); assert.equal(h.tables.length, 0);
});
test('ölçü süzgeci satırlara sonradan uygulanır; ilk N öteki süzgeçlerle sıralanır', async () => {
  const R = await kur({ sayfa: [suz(In([["'a'"]], c('Renk')))], gorselF: [suz({ Comparison: { ComparisonKind: 1, Left: m('Ciro'), Right: l('5L') } }), { type: 'TopN', filter: { From: [...E.From, { Name: 'subquery', Expression: { Subquery: { Query: { From: E.From, Select: [{ ...c('Ad'), Name: 'field' }], OrderBy: [{ Direction: 2, Expression: m('Ciro') }], Top: 3 } } } }], Where: [{ Condition: { In: { Expressions: [c('Ad')], Table: { SourceRef: { Source: 'subquery' } } } } }] } }] }), q = visualQueries(R).find(v => v.visual.id === 'v1');
  assert.match(q.dax, /FILTER\(SUMMARIZECOLUMNS\(.*"m1", \[Ciro\], "__h1", \[Ciro\]\), \[__h1\] > 5\)/); assert.match(q.dax, /TOPN\(3, SUMMARIZECOLUMNS\('Ürün''ler'\[Ad\], FILTER\(KEEPFILTERS\(VALUES\('Ürün''ler'\[Renk\]\)\).*?"__o", \[Ciro\]\), \[__o\], 0\)/); assert.ok(!q.plain.includes('KEEPFILTERS')); assert.deepEqual(q.skipped, []);
});
test('kapsam: rapor, sayfa, görsel ve dilimleyici birlikte; etkileşimi kapalı dilimleyici ve dilimleyicinin kendi seçimi uygulanmaz', async () => {
  const o = { rapor: [suz(In([['1L']], c('Yıl')))], sayfa: [suz(In([["'s'"]], c('Renk')))], gorselF: [suz(In([["'g'"]], c('Ad')))], dilim: In([["'kırmızı'"]], c('Renk')) };
  assert.equal((await F(o)).tables.length, 4); assert.equal((await F({ ...o, off: [{ source: 'd1', target: 'v1', type: 3 }] })).tables.length, 3);
  const R = await kur(o); assert.ok(!visualFilters(R, R.reports[0].name, 'Sayfa', 'd1').tables.join().includes('kırmızı'));
});
test('çevrilemeyen süzgeç söylenir, çevrilenler yine uygulanır', async () => {
  const k = await F({ gorselF: [suz({ VisualTopN: { ItemCount: 5 } }), suz(In([["'g'"]], c('Ad'))), suz(In([["'g'"]], c('Yok'))), suz({ And: { Left: In([["'g'"]], c('Ad')), Right: In([["'g'"]], c('a', 'o')) } })] });
  assert.equal(k.n, 4); assert.equal(k.tables.length, 1); assert.deepEqual(k.skipped.map(x => x.why), ['VisualTopN', 'field', 'tables']);
});
