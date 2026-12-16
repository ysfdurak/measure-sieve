// Temizle ekranının davranışı, ilişki diyagramı, ölçü açıklamaları ve devir belgesinin içeriği.
// Kimlikler (M29 …) 16 Aralık 2026 çok gözlü denetimindeki bulgulardır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { buildLineage, sourcesOfM } from '../web/js/lineage.js';
import { explainAll, explainDax } from '../web/js/explain.js';
import { modelHtml, measuresHtml, pagesHtml, lineageHtml, docHeadHtml, sourcesHtml, listed, sieveHtml, mapStep, docFileName, sameExtraction, missingNames } from '../web/js/docview.js';
import { relationshipLayout, relationshipSvg } from '../web/js/diagram.js';
import { handoverMarkdown, handoverHtml } from '../web/js/docgen.js';
import { makeT, reasonText, noteText } from '../web/js/i18n.js';
import { sampleEntries } from '../web/js/sample.js';

const file = p => readFileSync(new URL('../web/' + p, import.meta.url), 'utf8'), HTML = file('index.html'), CSS = file('app.css'), APP = file('js/app.js');
const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (p, data) => ({ path: p, read: async () => enc(data) });
const t = makeT('en'), tr = makeT('tr'), META = { date: '2026-12-16', file: 'x.pbit' };
const mp = (expression, n = 'p') => [{ name: n, mode: 'import', source: { type: 'm', expression } }];
const T = (name, cols, meas = {}, x = {}) => ({ name, columns: cols.map(c => (typeof c === 'string' ? { name: c, sourceColumn: c } : c)), measures: Object.entries(meas).map(([n, e]) => (typeof e === 'string' ? { name: n, expression: e } : { name: n, ...e })), ...x });
const R = (a, b, c, d, x = {}) => ({ fromTable: a, fromColumn: b, toTable: c, toColumn: d, ...x });
const vis = (i, ents, type = 'card', title = null) => ({ config: JSON.stringify({ name: 'v' + i, singleVisual: { visualType: type, ...(ents.length ? { prototypeQuery: { From: ents.map(([, e], k) => ({ Name: 'a' + k, Entity: e })), Select: ents.map(([kind, , n], k) => ({ [kind]: { Expression: { SourceRef: { Source: 'a' + k } }, Property: n }, Name: n })) } } : {}), ...(title ? { vcObjects: { title: [{ properties: { text: { expr: { Literal: { Value: `'${title}'` } } } } }] } } : {}) } }) });
const page = (name, ...v) => ({ name, displayName: name, visualContainers: v });
const M = (e, n) => ['Measure', e, n], C = (e, n) => ['Column', e, n];
async function load(entries, label = 'x.pbit') { const g = await extractGroup({ label, kind: 'zip', entries }), p = buildProjects([g]), r = analyze(p.projects[0]); return { g, p, r, L: buildLineage(r), EX: explainAll(r, 'en') }; }
const model = (m, ...pages) => load([entry('DataModelSchema', { model: m }), ...(pages.length ? [entry('Report/Layout', { sections: pages })] : [])]);
const status = (r, k, n) => (k === 'table' ? r.tableItems.find(x => x.name === n) : r.items.find(x => x.kind === k && (k === 'column' ? `${x.table}[${x.name}]` : x.name) === n)).status;

test('Aşırı ihtiyat denetimi: gerçekçi modelde gerçekten kullanılmayanların tamamı, yalnız onlar aday olur', async () => {
  const { r } = await model({ tables: [
    T('Sales', ['DateKey', 'ProductKey', 'StoreKey', 'CustomerKey', 'OrderKey', 'Net', 'Cost', 'Discount', 'Promo Code', 'Load Time', { name: 'Margin Line', type: 'calculated', expression: 'Sales[Net] - Sales[Cost]' }, { name: 'Old Bucket', type: 'calculated', expression: 'IF(Sales[Net] > 10, "Big", "Small")' }],
      { 'Net Sales': 'SUM(Sales[Net])', 'Total Cost': 'SUM(Sales[Cost])', 'Margin %': 'DIVIDE([Net Sales] - [Total Cost], [Net Sales])', Orders: 'DISTINCTCOUNT(Sales[OrderKey])', 'Net Sales LY': "CALCULATE([Net Sales], SAMEPERIODLASTYEAR('Date'[Date]))",
        'Old Margin': 'SUMX(Sales, Sales[Margin Line])', 'Old Margin %': 'DIVIDE([Old Margin], [Net Sales])', 'Discount Rate': 'DIVIDE(SUM(Sales[Discount]), [Net Sales])', 'zz temp': '1' }, { partitions: mp('let S = Sql.Database("dw", "D"), T = S{[Item="Sales"]}[Data] in T') }),
    T('Inventory', ['DateKey', 'ProductKey', 'On Hand', 'In Transit'], { Stock: 'SUM(Inventory[On Hand])', Transit: 'SUM(Inventory[In Transit])' }, { partitions: mp('let S = Sql.Database("dw", "D"), T = S{[Item="Inventory"]}[Data] in T') }),
    T('Date', ['DateKey', 'Date', 'Year', { name: 'Month', sortByColumn: 'Month No' }, 'Month No', 'Week No', 'Is Holiday']), T('Product', ['ProductKey', 'SubKey', 'Product Name', 'Color']), T('Subcategory', ['SubKey', 'Category', 'Sort Order']),
    T('Store', ['StoreKey', 'Region', 'Manager', 'Fax']), T('Customer', ['CustomerKey', 'Segment', 'Phone']), T('Old Targets', ['Month', 'Target'], { 'Old Target': "SUM('Old Targets'[Target])" }), T('Campaign', ['Id', 'Name'])
  ], relationships: [R('Sales', 'DateKey', 'Date', 'DateKey'), R('Sales', 'ProductKey', 'Product', 'ProductKey'), R('Sales', 'StoreKey', 'Store', 'StoreKey'), R('Sales', 'CustomerKey', 'Customer', 'CustomerKey'), R('Inventory', 'DateKey', 'Date', 'DateKey'), R('Inventory', 'ProductKey', 'Product', 'ProductKey'), R('Product', 'SubKey', 'Subcategory', 'SubKey')],
  roles: [{ name: 'Mgr', tablePermissions: [{ name: 'Store', filterExpression: 'Store[Manager] = USERNAME()' }] }] },
  page('A', vis(1, [M('Sales', 'Margin %'), M('Sales', 'Net Sales LY'), C('Date', 'Month'), C('Date', 'Year')], 'tableEx'), vis(2, [C('Store', 'Region')], 'slicer')), page('B', vis(3, [C('Subcategory', 'Category'), C('Product', 'Product Name'), M('Inventory', 'Stock'), M('Sales', 'Orders'), C('Customer', 'Segment')], 'pivotTable')));
  const cand = k => r.items.filter(n => n.kind === k && /^(unused|chain)$/.test(n.status)).map(n => (k === 'column' ? `${n.table}[${n.name}]` : n.name)).sort();
  assert.deepEqual(cand('measure'), ['Discount Rate', 'Old Margin', 'Old Margin %', 'Old Target', 'Transit', 'zz temp']);
  assert.deepEqual(cand('column'), ['Campaign[Id]', 'Campaign[Name]', 'Customer[Phone]', 'Date[Is Holiday]', 'Date[Week No]', 'Inventory[In Transit]', 'Old Targets[Month]', 'Old Targets[Target]', 'Product[Color]', 'Sales[Discount]', 'Sales[Load Time]', 'Sales[Margin Line]', 'Sales[Old Bucket]', 'Sales[Promo Code]', 'Store[Fax]', 'Subcategory[Sort Order]']);
  assert.deepEqual(r.tableItems.filter(x => /^(unused|chain)$/.test(x.status)).map(x => x.name).sort(), ['Campaign', 'Old Targets']);
  const ex = (await load(sampleEntries('en'))).r, cnt = l => l.filter(x => /^(unused|chain)$/.test(x.status)).length;
  assert.deepEqual([cnt(ex.items.filter(n => n.kind === 'measure')), cnt(ex.items.filter(n => n.kind === 'column')), cnt(ex.tableItems)], [5, 10, 2], 'hazır örnek');
});

test('M45: Tablolar sekmesindeki "n/m öğe kullanılıyor" öbür sekmelerdeki durumların toplamıdır', async () => {
  const { r } = await load(sampleEntries('en')); let seen = 0;
  r.tableItems.filter(x => x.reason.code === 'tableUsed').forEach(x => { seen++; const used = x.nodes.map(i => r.nodes[i]).filter(n => /^(used|indirect)$/.test(n.status)).length; assert.equal(x.reason.n, used, x.name); });
  // Anahtar sütun ve kullanılmayan tabloya giden ilişki: Sütunlar'da "dolaylı kullanım", burada da sayılır
  const b = (await model({ tables: [T('Sales', [{ name: 'Id', isKey: true }, 'DeadKey', 'Amt', 'Note'], { Rev: 'SUM(Sales[Amt])' }), T('Dead', ['DeadKey', 'x'])], relationships: [R('Sales', 'DeadKey', 'Dead', 'DeadKey')] }, page('A', vis(1, [M('Sales', 'Rev')])))).r;
  assert.equal(reasonText(t, b.tableItems.find(x => x.name === 'Sales').reason), '4/5 items used');
  assert.equal(seen, 4); assert.equal(reasonText(t, r.tableItems.find(x => x.name === 'Sales').reason), '16/25 items used');
});

test('M49: yaşayan hesaplanmış tablonun dayandığı tablo, sütunları kullanılırken "kullanılmıyor" görünmez', async () => {
  const { r } = await model({ tables: [T('Sales', ['CustKey', 'Amt'], { Rev: 'SUM(Sales[Amt])' }), T('Customer', ['CustKey', 'Name']), T('Raw', ['AcctKey', 'CustKey']),
    { name: 'Bridge', columns: [{ name: 'CustKey', type: 'calculatedTableColumn', sourceColumn: 'Raw[CustKey]' }], partitions: [{ name: 'b', source: { type: 'calculated', expression: 'SUMMARIZE(Raw, Raw[CustKey])' } }] }],
  relationships: [R('Bridge', 'CustKey', 'Customer', 'CustKey'), R('Sales', 'CustKey', 'Bridge', 'CustKey', { toCardinality: 'many', crossFilteringBehavior: 'bothDirections' })] }, page('A', vis(1, [M('Sales', 'Rev'), C('Customer', 'Name')], 'tableEx')));
  assert.equal(status(r, 'column', 'Raw[CustKey]'), 'indirect'); assert.equal(status(r, 'table', 'Raw'), 'indirect');
});

test('M46 + M71: arama İ/I/ı/i ayırmaz; "Adayları seç" yalnız listede duranlara uygulanır', async () => {
  const x = (name, table, st = 'unused') => ({ name, table, status: st, expr: '' }), rows = [x('Satış İadesi', 'Satış'), x('Ciro', 'Satış', 'used'), x('Kâr', 'Finans')];
  for (const q of ['SATIŞ', 'satış', 'Satış', ' satiş ']) assert.equal(listed(rows, 'all', q).length, 2, q);
  for (const q of ['İADESİ', 'iadesi', 'IADESI']) assert.deepEqual(listed(rows, 'all', q).map(r => r.name), ['Satış İadesi'], q);
  assert.equal(listed(rows, 'all', '').length, 3); assert.equal(listed(rows, 'used', 'satış').length, 1); assert.equal(listed(rows, 'all', 'zzz').length, 0);
  assert.match(APP, /listed\(sorted\(\), state\.filter, state\.q\)\.filter\(x => CANDIDATE/, 'düğme listeyle aynı süzgeci kullanır');
  const { r, L, EX } = await model({ tables: [T('Satış', ['a'], { 'Satış İadesi': 'SUM(Satış[a])', Ciro: '1' })] }, page('A', vis(1, [M('Satış', 'Ciro')])));
  assert.match(measuresHtml(tr, r, L, EX, { q: 'İADESİ' }), /<b>Satış İadesi<\/b>/);
});

test('M78: elek haritası klavyede tek duraktır; ok tuşları kareler arasında gezer', () => {
  const html = sieveHtml(Array.from({ length: 600 }, (_, i) => ({ status: 'unused', name: 'm' + i })), x => 'n:' + x.name, x => x.name, () => 'boş');
  assert.equal(html.match(/tabindex="0"/g).length, 1); assert.equal(html.match(/tabindex="-1"/g).length, 599);
  assert.deepEqual([mapStep('ArrowRight', 0, 600, 40), mapStep('ArrowLeft', 0, 600, 40), mapStep('ArrowDown', 5, 600, 40), mapStep('ArrowUp', 5, 600, 40), mapStep('End', 5, 600, 40), mapStep('Home', 5, 600, 40), mapStep('a', 5, 600, 40)], [1, 0, 45, 5, 599, 0, -1]);
});

test('Sayfa iskeleti: M40 model seçici iki modda da durur, M47 uzun formül sayfayı genişletmez, M70 düğme bütün seçimi kaldırdığını söyler, M80-M82 erişilebilirlik', () => {
  const at = s => { const i = HTML.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('id="modelpick"') > at('class="modebar"') && at('id="modelpick"') < at('id="docmode"'), 'seçici mod bölümlerinin dışında');
  assert.match(CSS, /\.detail \{[^}]*grid-template-columns: minmax\(0, 1fr\)/); assert.match(CSS, /pre\.dax \{[^}]*overflow-x: auto/);
  assert.equal(t('selNone'), 'Clear all selections'); assert.equal(tr('selNone'), 'Tüm seçimi kaldır');
  for (const m of HTML.matchAll(/<section[^>]*>/g)) assert.doesNotMatch(m[0], /aria-live/, 'bütün bölüm canlı bölge olmaz');
  assert.match(HTML, /<h2 id="headline" aria-live="polite">/); assert.match(HTML, /class="bar"[^>]*data-i18n-attr="aria-label:bar\.label"/); assert.equal(t('bar.label'), 'Links');
  assert.match(CSS, /\.pick \{[^}]*width: 32px; height: 32px/);
});

test('M40: iki model yüklüyken devir belgesi yalnız belgelenen modelin dosyasını anar', async () => {
  const g = async (label, name) => extractGroup({ label, kind: 'zip', entries: [entry('DataModelSchema', { model: { tables: [T(name, ['a'])] } })] });
  const xs = [await g('Bir.pbit', 'A'), await g('İki.pbit', 'B')], { projects } = buildProjects(xs);
  assert.equal(docFileName(projects, 0, xs), 'Bir.pbit'); assert.equal(docFileName(projects, 1, xs), 'İki.pbit'); assert.equal(docFileName(buildProjects([xs[0]]).projects, 0, [xs[0]]), 'Bir.pbit');
});

test('M68: aynı adla aynı içerik ikinci model olmaz; içeriği değişen dosya ayrı sayılır', async () => {
  const g = async (label, c) => extractGroup({ label, kind: 'zip', entries: [entry('DataModelSchema', { model: { tables: [T('A', [c])] } })] });
  assert.ok(sameExtraction(await g('m.pbit', 'a'), await g('m.pbit', 'a'))); assert.ok(!sameExtraction(await g('m.pbit', 'a'), await g('m.pbit', 'b'))); assert.ok(!sameExtraction(await g('m.pbit', 'a'), await g('n.pbit', 'a')));
});

const rich = () => ({ tables: [
  T('Sales', [{ name: 'Qty', dataType: 'int64', sourceColumn: 'Qty', description: 'Adet' }, { name: 'Margin Calc', dataType: 'double', type: 'calculated', expression: 'Sales[Qty] * 2' }], { Rev: 'SUM(Sales[Qty])', Goal: { expression: '[Rev]', kpi: { targetExpression: '[Target HC]', statusExpression: ['// eşik', 'IF([Rev] > 1, 1, -1)'] } }, Dyn: { expression: '[Rev]', formatStringDefinition: { expression: '[Fmt]' } }, 'Target HC': '5', Fmt: '"0"' }),
  { name: 'Picker', columns: [{ name: 'Fields' }], partitions: [{ name: 'x', source: { type: 'calculated', expression: '{("Rev", NAMEOF(Sales[Rev]), 0)}' } }] },
  { name: 'Time', columns: [{ name: 'Calc' }], calculationGroup: { calculationItems: [{ name: 'YTD', expression: 'CALCULATE(SELECTEDMEASURE(), 1 = 1)', formatStringDefinition: { expression: '"0.0"' } }] } }] });
test('M29: devir belgesinde sütun listesi (tür, durum, açıklama) ve hesaplanan her şeyin formülü var', async () => {
  const { r, L, EX } = await model(rich(), page('A', vis(1, [M('Sales', 'Rev')])));
  const md = handoverMarkdown(t, r, L, EX, META), html = handoverHtml(t, r, L, EX, META, 'en');
  assert.match(md, /\| Qty \| whole number \| Indirect use \| Adet \|/); assert.match(md, /\| Margin Calc \| decimal number \| Looks unused \| calculated \|/);
  for (const [k, v] of [['md', md], ['html', html]]) for (const x of ['Sales[Qty] * 2', 'NAMEOF(Sales[Rev])', 'CALCULATE(SELECTEDMEASURE(), 1 = 1)', 'YTD']) assert.ok(v.includes(x), k + ': ' + x);
  const nums = [...md.matchAll(/^## (\d+)\./gm)].map(m => +m[1]); assert.deepEqual(nums, nums.map((_, i) => i + 1), 'bölüm numaraları ardışık');
  assert.match(handoverMarkdown(tr, r, L, EX, META), /\| Qty \| tam sayı \|/);
});

test('M62: KPI hedefi, durumu ve dinamik biçim açıklamanın yanında yazar (TMSL ve TMDL)', async () => {
  const { r, L, EX } = await model(rich(), page('A', vis(1, [M('Sales', 'Goal')])));
  for (const out of [measuresHtml(t, r, L, EX, {}).replace(/&gt;/g, '>'), handoverMarkdown(t, r, L, EX, META).replace(/\\/g, '')]) for (const x of ['KPI target: [Target HC]', 'KPI status: IF([Rev] > 1, 1, -1)', 'Format comes from a formula: [Fmt]']) assert.ok(out.includes(x), x);
  const tmdl = 'table Sales\n\tmeasure Goal = [Rev]\n\t\tformatStringDefinition = [Fmt]\n\t\tkpi\n\t\t\ttargetExpression = [Target HC]\n\t\t\tstatusExpression = ```\n\t\t\t\t\tIF([Rev] > 1, 1, -1)\n\t\t\t\t\t```\n\tcolumn Qty\n\t\tdataType: int64\n\t\tsourceColumn: Qty\n';
  const g = await extractGroup({ label: 'm', kind: 'folder', entries: [entry('M.SemanticModel/definition/tables/Sales.tmdl', tmdl)] }), tb = g.models[0].model.tables[0];
  assert.deepEqual(tb.measures[0].more, { target: '[Target HC]', status: 'IF([Rev] > 1, 1, -1)', format: '[Fmt]' }); assert.equal(tb.columns[0].dataType, 'int64');
});

test('M39: diyagram çizilemeyen büyük modelde ilişkiler liste olarak gelir; M56: otomatik tarih tablosu sessizce düşmez', async () => {
  const n = 45, tables = Array.from({ length: n }, (_, i) => T('T' + i, ['a', 'b'])), rels = Array.from({ length: n - 1 }, (_, i) => R('T' + (i + 1), 'a', 'T' + i, 'b'));
  let x = await model({ tables, relationships: rels }, page('A')); let h = modelHtml(t, x.r, x.L);
  assert.doesNotMatch(h, /<svg/); assert.equal((h.split('id="relList"')[1].split('</table>')[0].match(/<tr>/g) || []).length - 1, n - 1); assert.match(h, /T1\[a\] → T0\[b\]/);
  x = await model({ tables: [T('Fact', ['d', 'k'], { R1: 'COUNTROWS(Fact)' }), T('Dim', ['k']), T('LocalDateTable_1', ['Date'])], relationships: [R('Fact', 'k', 'Dim', 'k'), R('Fact', 'd', 'LocalDateTable_1', 'Date')] }, page('A', vis(1, [M('Fact', 'R1')])));
  const md = handoverMarkdown(t, x.r, x.L, x.EX, META); h = modelHtml(t, x.r, x.L);
  for (const o of [md, h]) { assert.doesNotMatch(o, /LocalDateTable/); assert.match(o, /The model has 1 auto date table\./); }
});

test('M52 + M53: alanı modelde olmayan görsel listede kalır, eksik alan sayfa ve görsel adıyla yazılır', async () => {
  const { r, L, EX } = await model({ tables: [T('Sales', ['a'], { Rev: 'SUM(Sales[a])' })] }, page('Main', vis(1, [M('Sales', 'Rev')]), vis(2, [M('Sales', 'Gone')], 'card', 'Ghost'), vis(3, [], 'textbox')));
  assert.match(docHeadHtml(t, r, L), /2 visuals in the report \(\+1 text box, image or shape that uses no model data\)/);
  assert.match(pagesHtml(t, r, L), /Ghost \(card\)<\/button> <span[^>]*>field missing from the model: Gone</); assert.match(handoverMarkdown(t, r, L, EX, META), /\*\*Ghost \(card\)\*\*: field missing from the model: Gone/);
  assert.deepEqual(missingNames(t, r), ['Gone (Main › Ghost (card))']);
  const id = L.visuals.find(v => v.title === 'Ghost').id; assert.match(lineageHtml(t, r, L, { start: { kind: 'visual', id } }), /the field it uses is not in the model \(Gone\)/);
  assert.ok(!HTML.includes('id="missing"'), 'uyarı listenin altında değil, üstteki notlarda');
});

/** Çizgi üzerinde örneklenen noktalar uçları dışındaki kutulara girmez. */
const crossings = l => [...new Set(l.edges.flatMap(g => g.segs.flatMap(s => Array.from({ length: 41 }, (_, i) => { const v = i / 40, u = 1 - v, q = k => u * u * u * s[k] + 3 * u * u * v * s[k + 2] + 3 * u * v * v * s[k + 4] + v * v * v * s[k + 6], x = q(0), y = q(1); return l.nodes.filter(n => n !== g.a && n !== g.b && x > n.x - 1 && x < n.x + 177 && y > n.y - 1 && y < n.y + 47).map(n => `${g.a.name}-${g.b.name}/${n.name}`); }).flat())))];
test('M64: ilişki çizgisi üçüncü bir kutunun arkasından geçmez; aynı iki tablonun pasif ilişkisi aktifin altında kalmaz', async () => {
  const { r } = await model({ tables: ['Param', 'Api', 'Folder', 'Native', 'E', 'F'].map(n => T(n, ['id', 'v'])), relationships: [R('Folder', 'id', 'Api', 'id', { isActive: false }), R('Folder', 'id', 'Native', 'id'), R('Api', 'id', 'Native', 'id', { toCardinality: 'many', crossFilteringBehavior: 'bothDirections' }), R('Api', 'v', 'Param', 'v', { fromCardinality: 'one' }), R('E', 'id', 'Param', 'id'), R('E', 'v', 'F', 'v')] });
  const l = relationshipLayout(r); assert.ok(l.edges.some(e => Math.abs(e.a.x - e.b.x) > 250), 'arada sütun olan bir ilişki var'); assert.deepEqual(crossings(l), []);
  const two = relationshipLayout((await model({ tables: [T('Fact', ['d1', 'd2']), T('Date', ['d'])], relationships: [R('Fact', 'd1', 'Date', 'd'), R('Fact', 'd2', 'Date', 'd', { isActive: false })] })).r);
  const d = [...relationshipSvg(two, { title: 'x', cols: () => '' }).matchAll(/<path class="rel[^"]*" d="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(d).size, 2);
});

test('M66: ilişkisiz tablolar tek satırda, kullanılmayanlar ayrı; tek tablolu modelde satır yok', async () => {
  const lines = x => [...modelHtml(t, x.r, x.L).matchAll(/<li data-kind="isolated\w*">([^<]*)/g)].map(m => m[1]);
  const x = await model({ tables: [T('Sales', ['k'], { Rev: 'COUNTROWS(Sales)' }), T('Dim', ['k', 'n']), T('Slicer', ['v']), T('Old A', ['v']), T('Old B', ['v'])], relationships: [R('Sales', 'k', 'Dim', 'k')] }, page('A', vis(1, [M('Sales', 'Rev')]), vis(2, [C('Slicer', 'v')], 'slicer')));
  assert.deepEqual(lines(x), ['1 table without a relationship: Slicer. Normal for slicer or parameter tables.', '2 tables without a relationship that also look unused: Old A, Old B. See the reason in Clean up.']);
  assert.deepEqual(lines(await model({ tables: [T('Sales', ['k'], { Rev: 'COUNTROWS(Sales)' })] }, page('A', vis(1, [M('Sales', 'Rev')])))), []);
});

test('M41 + M51 + M63: "Return" adlı sütun, COUNT ve SWITCH açıklaması', () => {
  assert.equal(explainDax('DISTINCTCOUNT(Orders[Return Reason])', 'en'), 'The number of distinct values in Orders[Return Reason].');
  assert.equal(explainDax('COUNT(Sales[Code])', 'en'), 'The number of non-blank values in Sales[Code].'); assert.equal(explainDax('COUNT(Sales[Code])', 'tr'), 'Sales[Code] sütunundaki dolu değer sayısı.');
  const N = new Set(['orders']); assert.equal(explainDax('SWITCH(TRUE(),[Orders]>100,"High",[Orders]>10,"Mid","Low")', 'en', N), 'The first condition that holds: if the [Orders] measure > 100 then "High"; if the [Orders] measure > 10 then "Mid"; otherwise "Low".');
  assert.equal(explainDax('SWITCH(TRUE(), [Orders] > 1, "a")', 'tr', N), 'İlk uyan koşula göre: [Orders] ölçüsü > 1 ise "a"; hiçbiri uymazsa boş.'); assert.equal(explainDax('SWITCH(TRUE(), RANKX(A, [Orders]) = 1, "a", "b")', 'en', N), null);
});

test('M42: sayfalar raporun kendi sırasındadır (PBIR pageOrder ve eski biçimde ordinal)', async () => {
  const q = n => ({ visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Measure: { Expression: { SourceRef: { Entity: 'A' } }, Property: n } } }] } } } } }), P = 'R.Report/definition/pages/';
  const x = await load([entry('R.SemanticModel/model.bim', { model: { tables: [T('A', ['a'], { X: '1', Y: '2' })] } }), entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../R.SemanticModel' } } }), entry(P + 'pages.json', { pageOrder: ['p2', 'p1'] }),
    entry(P + 'a/page.json', { name: 'p1', displayName: 'Son' }), entry(P + 'a/visuals/v/visual.json', { name: 'v', ...q('X') }), entry(P + 'b/page.json', { name: 'p2', displayName: 'Baş' }), entry(P + 'b/visuals/w/visual.json', { name: 'w', ...q('Y') })]);
  const order = y => [...pagesHtml(t, y.r, y.L).matchAll(/<h3>([^<]*)/g)].map(m => m[1].trim()); assert.deepEqual(order(x), ['Baş', 'Son']);
  const y = await model({ tables: [T('A', ['a'], { X: '1', Y: '2' })] }, { ...page('İki', vis(1, [M('A', 'X')])), ordinal: 1 }, { ...page('Bir', vis(2, [M('A', 'Y')])), ordinal: 0 }); assert.deepEqual(order(y), ['Bir', 'İki']);
});

test('M55: özet ve tablo listesi aynı ölçü sayısını verir; raporda tanımlı ölçü ayrı yazılır', async () => {
  const ext = { modelExtensions: [{ name: 'e', entities: [{ name: 'Sales', measures: [{ name: 'RepM', expression: '1' }] }] }] };
  const { r, L, EX } = await load([entry('DataModelSchema', { model: { tables: [T('Sales', ['a'], { Rev: 'SUM(Sales[a])', B: '2' })] } }), entry('Report/Layout', { config: JSON.stringify(ext), sections: [page('A', vis(1, [M('Sales', 'Rev'), M('Sales', 'RepM')]))] })]);
  const md = handoverMarkdown(t, r, L, EX, META); assert.match(md, /1 table, 2 measures \\?\+ 1 report measure, 0 data sources/); assert.match(md, /\| Sales \| 1 \| 2 \| \+ 1 report measure \|/);
});

test('M57 + M59 + M60 + M61: kaynak tekilleşir, sorgu tablonun adıyla görünür, elle girilen veri için hesap sorulmaz', async () => {
  const S = 'let S = Sql.Database("srv-01", "DW"), T = S{[Item="A"]}[Data] in T';
  assert.equal(sourcesOfM('let S = Sql.Databases("srv"), D = S{[Name="DW"]}[Data], T = D{[Schema="dbo",Item="x"]}[Data] in T').sources[0].database, 'DW');
  assert.equal(sourcesOfM('let S = Sql.Databases("srv"), A = S{[Name="X"]}[Data], B = S{[Name="Y"]}[Data] in A').sources[0].database, null, 'iki veritabanı: biri seçilmez');
  const { r, L, EX } = await model({ tables: [T('Orders', ['a'], { Rev: 'SUM(Orders[a])' }, { partitions: mp(S, 'Orders-p') }), T('Two', ['a'], {}, { partitions: [...mp(S, 'p1'), ...mp(S, 'p2')] }), T('Up', ['a'], {}, { partitions: mp('let S = Sql.Databases("SRV-01"){[Name="DW"]}[Data] in S') }), T('Man', ['a'], {}, { partitions: mp('#table({"a"}, {{1}})') })] }, page('A', vis(1, [M('Orders', 'Rev')])));
  assert.deepEqual(L.sources.map(s => s.type), ['sql', 'entered'], 'srv-01 ve SRV-01 tek kaynak');
  const lin = lineageHtml(t, r, L, { start: { kind: 'node', id: r.nodes.find(n => n.name === 'Rev').id } }); assert.doesNotMatch(lin, /Orders-p/); assert.match(lin, /comes from 1 source; if it changes, 1 visual is affected/);
  const src = sourcesHtml(t, r, L); assert.match(src, /Two \(p1\) · M code/); assert.match(src, /Two \(p2\) · M code/);
  const md = handoverMarkdown(t, r, L, EX, META); assert.match(md, /- \[ \] Access to SQL Server/); assert.doesNotMatch(md, /- \[ \] Access to Entered data/);
});

test('M74 + M75: tablosuz model ve açılamayan PBIX kullanıcı diliyle anlatılır', async () => {
  const g = await extractGroup({ label: 'boş.pbit', kind: 'zip', entries: [entry('DataModelSchema', { model: { tables: [] } }), entry('Report/Layout', { sections: [page('A')] })] });
  assert.deepEqual(g.notes.map(n => n.code), ['emptyModel']); assert.match(noteText(tr, g.notes[0]).title, /modelde tablo yok/);
  for (const x of [t, tr]) { const n = noteText(x, { code: 'pbixModelFailed', args: { name: 'a', why: 'unknownCompression' } }); assert.doesNotMatch(n.title + n.text, /unknownCompression|\{why\}/); }
});

test('M83: İngilizcede tekil ve çoğul ayrılır, hiçbir metinde "(s)" kalmaz', () => {
  assert.equal(t('scope.files', { r: 1, p: 1, v: 2 }).split('.')[0], 'Based on the 1 report you loaded (1 page, 2 visuals)'); assert.equal(t('panel.count', { n: 1 }), '1 item selected. Remove it.'); assert.match(t('mdl.cols', { c: 1, m: 0 }), /^1 column · 0 measures$/);
  assert.doesNotMatch(file('js/i18n.js'), /\w\(s\)/);
});
