// "Güvenle silinebilir" sözünün testleri: kullanılan bir şeye hiçbir yoldan "kullanılmıyor" denmez, kopya ve betik onu silmez,
// doğrulama yalnız kendi kanıtladığını söyler. Kimlikler (M1 …) 16 Aralık 2026 çok gözlü denetimindeki bulgulardır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, removalPlan, teScript, normalizeDax, tsvCell, scanM, readPbirTexts, newestProject, flatPartsLost, STATUS_ORDER, CANDIDATE, decode, nodeLabel } from '../web/js/core.js';
import { cleanupPlan, buildCleanFiles, verifyCopy } from '../web/js/clean.js';
import { sampleByStatus, cleanResultHtml } from '../web/js/docview.js';
import { makeT, reasonText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (path, data) => ({ path, read: async () => enc(data) });
const T = (name, columns = [], measures = [], extra = {}) => ({ name, columns: columns.map(c => (typeof c === 'string' ? { name: c, sourceColumn: c } : c)), measures: Object.entries(measures).map(([n, e]) => (typeof e === 'string' ? { name: n, expression: e } : { name: n, ...e })), ...extra });
const calc = expression => ({ partitions: [{ name: 'p', source: { type: 'calculated', expression } }] });
const m = expression => ({ partitions: [{ name: 'p', mode: 'import', source: { type: 'm', expression } }] });
const SQL = 'let S = Sql.Database("s", "d") in S';
const field = f => { const [, t, n] = /^(.*)\[(.+)\]$/.exec(f); return { Column: { Expression: { SourceRef: { Entity: t } }, Property: n }, Name: f }; };
const meas = n => ({ Measure: { Expression: { SourceRef: { Entity: 'Sales' } }, Property: n }, Name: n });
const visual = (fields, extra = {}) => ({ config: JSON.stringify({ name: 'v' + Math.abs(JSON.stringify(fields).length), singleVisual: { visualType: 'tableEx', prototypeQuery: { From: [], Select: fields.map(f => (typeof f !== 'string' ? f : f.includes('[') ? field(f) : meas(f))) }, ...extra } }) });
const layout = (...fields) => ({ sections: [{ name: 's1', displayName: 'Ana', visualContainers: [visual(fields)] }] });
async function load(model, report, label = 'test') {
  const entries = Array.isArray(model) ? model : [entry('DataModelSchema', { model })];
  if (report) entries.push(entry('Report/Layout', report));
  const g = await extractGroup({ label, kind: 'zip', entries });
  return analyze(buildProjects([g]).projects[0]);
}
const item = (r, label) => r.items.find(n => nodeLabel(n) === label) || r.items.find(n => n.name === label);
const st = (r, label) => item(r, label).status;
const tb = (r, name) => r.tableItems.find(t => t.name === name);
const pick = (r, ...labels) => labels.map(l => { const t = /^'(.+)'$/.exec(l); return t ? { kind: 'table', id: tb(r, t[1]).id } : { kind: 'node', id: item(r, l).id }; });
async function clean(r, ...labels) {
  const plan = cleanupPlan(r, pick(r, ...labels)), out = await buildCleanFiles(r, plan.rm), v = await verifyCopy(r, r.source.group, out, plan);
  const e = out.changed.get('DataModelSchema');
  return { plan, out, v, json: e ? JSON.parse(decode(e)).model : null };
}
const script = (r, ...labels) => teScript(r, removalPlan(r, pick(r, ...labels)), makeT('en'));

/* ---------- Bütün olarak anılan tablo ---------- */

test('M1: bütün olarak anılan tablo (COUNTROWS, TOPN, ALL, tırnaksız ad) kullanılmış sayılır; betik ve kopya silmez', async () => {
  const r = await load({ tables: [
    T('Sales', ['Amt', 'Cust'], { Rows: "COUNTROWS('Scenario')", Top: "CALCULATE(SUM(Sales[Amt]), TOPN(5, 'Customer List'))", All: 'CALCULATE([Rows], ALL(Channels))', Dead: 'COUNTROWS(Old)' }),
    T('Scenario', [{ name: 'S', type: 'calculatedTableColumn', sourceColumn: '[S]' }], {}, calc('FILTER(Src, Src[K] > 1)')), T('Customer List', [{ name: 'C', type: 'calculatedTableColumn' }], {}, calc('DISTINCT(Sales)')),
    T('Channels', ['Ch']), T('Src', ['K', 'Z']), T('Old', ['X'])
  ] }, layout('Rows', 'Top', 'All'));
  for (const n of ['Scenario', 'Customer List', 'Channels']) assert.equal(tb(r, n).status, 'indirect', n);
  assert.deepEqual(tb(r, 'Scenario').reason, { code: 'via', names: ['Rows'] });
  assert.equal(st(r, 'Src[K]'), 'indirect', 'yaşayan hesaplanmış tablonun dayandığı sütun');
  assert.equal(st(r, 'Sales[Cust]'), 'indirect', 'DISTINCT(Sales) bütün sütunlara bağlıdır');
  assert.equal(st(r, 'Channels[Ch]'), 'review', 'yalnız bütün olarak anılan tablonun sütunları aday değildir');
  assert.equal(tb(r, 'Old').status, 'chain', 'yalnız kullanılmayan ölçüde anılan tablo zincirlemedir');
  const s = script(r, "'Scenario'");
  assert.doesNotMatch(s.script, /Tables\["Scenario"\]\.Delete/); assert.match(s.script, /Skipped: removing 'Scenario' would break Sales\[Rows\]/);
  assert.ok(removalPlan(r, pick(r, "'Channels'")).warnings.some(w => w.code === 'breaks' && w.names.includes('Sales[All]')));
  const c = await clean(r, "'Scenario'", 'Sales[Dead]');
  assert.deepEqual(c.plan.removed, ['Sales[Dead]']); assert.ok(c.json.tables.some(t => t.name === 'Scenario'));
});

test('M1: doğrulama, kopyada karşılığı kalmayan tablo başvurusunu yakalar', async () => {
  const r = await load({ tables: [T('Sales', ['Amt'], { Rows: "COUNTROWS('Days')" }), T('Days', [{ name: 'D', type: 'calculatedTableColumn' }], {}, calc('GENERATESERIES(1,31)'))] }, layout('Rows'));
  const plan = cleanupPlan(r, pick(r, "'Days'")); plan.rm.tables.add('days'); plan.removedUnits = [{ kind: 'table', id: tb(r, 'Days').id, members: new Set() }]; plan.removed = ["'Days'"]; plan.skipped = [];
  const out = await buildCleanFiles(r, plan.rm), v = await verifyCopy(r, r.source.group, out, plan);
  assert.equal(v.ok, false);
  assert.deepEqual(v.checks.find(c => c.code === 'formulas').items, ["Sales[Rows] → 'Days'"]);
  assert.deepEqual(v.suspects, ["'Days'"], 'hangi işaretin kaldırılacağı bilinir');
  // M19: sorunlu kopyada indirme birincil düğme değildir, sonraki adım yerine ne yapılacağı yazar
  const html = cleanResultHtml(makeT('en'), { v, plan, url: 'blob:x', name: 'a.pbit' });
  assert.match(html, /Download a\.pbit anyway/); assert.doesNotMatch(html, /btn primary/); assert.match(html, /Untick these items.*&#39;Days&#39;/); assert.doesNotMatch(html, /Next: open the copy/);
});

test('M2: filtreyi iki adımdan uzağa taşıyan ara tablolar kullanılıyor; filtre taşımayan çıkmaz dal kullanılmıyor', async () => {
  const rel = (ft, fc, tt, tc, x = {}) => ({ name: ft + tt, fromTable: ft, fromColumn: fc, toTable: tt, toColumn: tc, ...x });
  const r = await load({ tables: [T('Sales', ['Amt', 'P', 'A'], { Rev: 'SUM(Sales[Amt])' }), T('Product', ['P', 'S']), T('Sub', ['S', 'C']), T('Cat', ['C', 'Name']), T('Account', ['A']), T('Bridge', ['A', 'U']), T('Customer', ['U', 'Name']),
    T('Dead Dim', ['D']), T('Dead Fact', ['D', 'P'])],
  relationships: [rel('Sales', 'P', 'Product', 'P'), rel('Product', 'S', 'Sub', 'S'), rel('Sub', 'C', 'Cat', 'C'), rel('Sales', 'A', 'Account', 'A'), rel('Bridge', 'A', 'Account', 'A', { crossFilteringBehavior: 'bothDirections' }), rel('Bridge', 'U', 'Customer', 'U'),
    rel('Dead Fact', 'D', 'Dead Dim', 'D'), rel('Dead Fact', 'P', 'Product', 'P')] }, layout('Rev', 'Cat[Name]', 'Customer[Name]'));
  for (const n of ['Product', 'Sub', 'Account', 'Bridge']) { assert.equal(tb(r, n).status, 'indirect', n); assert.equal(tb(r, n).reason.code, 'bridge', n); }
  for (const n of ['Dead Dim', 'Dead Fact']) assert.equal(tb(r, n).status, 'unused', n);
  assert.doesNotMatch(script(r, "'Product'", "'Sub'", "'Account'", "'Bridge'").script, /\.Delete\(\)/);
  assert.match(script(r, "'Dead Dim'", "'Dead Fact'").script, /Tables\["Dead Dim"\]\.Delete\(\);/);
});

/* ---------- Ad eşleme ---------- */

test('M3: İ/i ve I/ı farkıyla yazılmış başvuru kullanım sayılır (PBIT ve TMDL); aynen yazılan ad komşusunu kurtarmaz', async () => {
  const r = await load({ culture: 'tr-TR', tables: [T('Satış', ['Tutar'], { 'Satış İadesi': '1', 'Iskonto Oranı': '1', V1: '[satış iadesi]', V2: '[ıskonto oranı]', V3: "SUM('SATIŞ'[tutar])", ışık: '1', işik: '2', V4: '[ışık]' })] },
    { sections: [{ displayName: 'A', visualContainers: [visual(['V1', 'V2', 'V3', 'V4'])] }] });
  assert.equal(st(r, 'Satış İadesi'), 'indirect'); assert.equal(st(r, 'Iskonto Oranı'), 'indirect'); assert.equal(st(r, 'Satış[Tutar]'), 'indirect');
  assert.equal(st(r, 'ışık'), 'indirect'); assert.equal(st(r, 'işik'), 'unused');
  const c = await clean(r, 'Satış[Satış İadesi]'); assert.deepEqual(c.plan.removed, []);
  const t = await load([entry('M.SemanticModel/definition/tables/Satış.tmdl', "table Satış\n\tmeasure 'v büyük' = [U İNDİRİM ORANI] + [u iskonto]\n\n\tmeasure 'u indirim oranı' = 1\n\n\tmeasure 'u İSKONTO' = 1\n\n\tcolumn A\n\t\tsourceColumn: A\n"),
    entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry('R.Report/report.json', { sections: [{ displayName: 'A', visualContainers: [visual(['v büyük'])] }] })]);
  assert.equal(st(t, 'u indirim oranı'), 'indirect'); assert.equal(st(t, 'u İSKONTO'), 'indirect');
});

test('M3: yalnız harf büyüklüğü farklı iki öğe dosyada karışmaz: ikisi de listelenir, biri kalıyorsa kopyadan silinmez', async () => {
  const r = await load({ tables: [T('Sales', ['A'], { Işık: '1', işık: '2', V: '[Işık]' })] }, layout('V'));
  assert.equal(r.items.filter(n => n.kind === 'measure').length, 3);
  const c = cleanupPlan(r, pick(r, 'işık')); assert.equal(c.removed.length, 0); assert.equal(c.skipped[0].code, 'sameName');
});

test('DAX: RETURN[x], köşeli parantezden önceki sözcük ve tablo adı içeren formül sütunu kaçmaz', async () => {
  const r = await load({ tables: [T('Sales', ['Amt'], { A: '1', B: '2', V: 'VAR x = 1 RETURN[A] + x', W: 'SUMX(Other, [B] + [Q])' }), T('Other', ['B', 'Q'])] }, layout('V', 'W'));
  for (const n of ['Sales[A]', 'Sales[B]', 'Other[B]', 'Other[Q]']) assert.equal(st(r, n), 'indirect', n);
  assert.deepEqual(r.broken, []);
});

/* ---------- Modelin öbür köşeleri ---------- */

test('M4 + M5 + M11 + M13: seçim ifadesi, takvim, gruplama sütunu, artımlı yenileme, dinamik M parametresi, toplama tablosu', async () => {
  const r = await load({ tables: [
    T('Sales', ['Amt', 'Changed', 'Range', { name: 'Bucket', type: 'calculated', expression: '"a"', relatedColumnDetails: { groupByColumns: [{ groupingColumn: 'Bucket Key' }] } }, { name: 'Bucket Key', type: 'calculated', expression: '1' }],
      { Fallback: '"x"', None: '"y"', YTD: "TOTALYTD(SUM(Sales[Amt]), 'Fiscal')" }, { ...m(SQL), refreshPolicy: { sourceExpression: 'let F = Table.SelectRows(S, each [Range] >= RangeStart) in F', pollingExpression: 'List.Max(Sales[Changed])' } }),
    T('Cal', ['Date', 'FY', 'FM', 'FMN', 'Free'], {}, { calendars: [{ name: 'Fiscal', calendarColumnGroups: [{ timeUnit: 'year', primaryColumn: 'FY' }, { timeUnit: 'monthOfYear', primaryColumn: 'FM', associatedColumns: ['FMN'] }] }] }),
    T('CG', ['Item'], {}, { calculationGroup: { multipleOrEmptySelectionExpression: { expression: '[Fallback]' }, noSelectionExpression: { expression: '[None]' }, calculationItems: [{ name: 'a', expression: 'SELECTEDMEASURE()' }] } }),
    T('FP', [{ name: 'Pick', type: 'calculatedTableColumn', relatedColumnDetails: { groupByColumns: [{ groupingColumn: 'Fields' }] } }, { name: 'Fields', type: 'calculatedTableColumn', extendedProperties: [{ name: 'ParameterMetadata', value: {} }] }], {}, calc("{(\"A\", NAMEOF('Sales'[Amt]), 0)}")),
    T('Params', ['P']), T('Agg', [{ name: 'B', sourceColumn: 'B', alternateOf: { baseColumn: { table: 'Detail', column: 'Brand' }, summarization: 'groupBy' } }]), T('Detail', ['Brand', 'v'])
  ], expressions: [{ name: 'pCity', kind: 'm', expression: '"A" meta [IsParameterQuery=true]', parameterValuesColumn: { table: 'Params', column: 'P' } }] }, layout('YTD', 'Sales[Bucket]', 'FP[Pick]'));
  for (const n of ['Fallback', 'None', 'Cal[FY]', 'Cal[FM]', 'Cal[FMN]', 'Sales[Bucket Key]', 'FP[Fields]', 'Sales[Changed]', 'Sales[Range]', 'Params[P]', 'Detail[Brand]', 'Agg[B]', 'CG[Item]']) assert.equal(st(r, n), 'indirect', n);
  assert.equal(st(r, 'Cal[Free]'), 'unused'); assert.equal(st(r, 'Detail[v]'), 'unused');
  assert.equal(tb(r, 'Params').status, 'indirect'); assert.equal(tb(r, 'Detail').status, 'indirect');
  const t = makeT('en'); r.items.forEach(n => assert.doesNotMatch(reasonText(t, n.reason), /^(r|what)\./, n.name));
  assert.equal(script(r, 'Sales[Changed]').powerQuery, '', 'yenileme kuralındaki sütun Power Query adımına girmez');
});

test('M4 + M5 + M11 + M13: aynı kurallar TMDL okuyucusunda', async () => {
  const p = 'M.SemanticModel/definition/';
  const r = await load([
    entry(p + 'tables/Sales.tmdl', "table Sales\n\tmeasure Fallback = \"x\"\n\n\tmeasure V = 1\n\n\tcolumn Changed\n\t\tsourceColumn: Changed\n\n\tcolumn Bucket\n\t\tsourceColumn: Bucket\n\n\t\trelatedColumnDetails\n\t\t\tgroupByColumn: 'Bucket Key'\n\n\tcolumn 'Bucket Key'\n\t\tsourceColumn: bk\n\n\tcolumn Brand\n\t\tsourceColumn: Brand\n\n\t\talternateOf\n\t\t\tsummarization: groupBy\n\t\t\tbaseColumn: Detail.Brand\n\n\trefreshPolicy\n\t\tpolicyType: basic\n\t\tpollingExpression =\n\t\t\t\tlet x = List.Max(Sales[Changed]) in x\n\n\tpartition Sales = m\n\t\tmode: import\n\t\tsource = Sql.Database(\"s\", \"d\")\n"),
    entry(p + 'tables/Cal.tmdl', "table Cal\n\tcolumn FY\n\t\tsourceColumn: FY\n\n\tcolumn FM\n\t\tsourceColumn: FM\n\n\tcalendar Fiscal\n\t\tcalendarColumnGroup = year\n\t\t\tprimaryColumn: FY\n\n\t\tcalendarColumnGroup = monthOfYear\n\t\t\tprimaryColumn: FM\n"),
    entry(p + 'tables/CG.tmdl', 'table CG\n\tcalculationGroup\n\n\t\tmultipleOrEmptySelectionExpression = [Fallback]\n\n\t\tcalculationItem a = SELECTEDMEASURE()\n\n\tcolumn Item\n\t\tsourceColumn: Name\n'),
    entry(p + 'tables/Detail.tmdl', 'table Detail\n\tcolumn Brand\n\t\tsourceColumn: Brand\n'), entry(p + 'tables/Params.tmdl', 'table Params\n\tcolumn P\n\t\tsourceColumn: P\n'),
    entry(p + 'expressions.tmdl', 'expression pCity = "A" meta [IsParameterQuery=true]\n\tparameterValuesColumn: Params.P\n'),
    entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry('R.Report/report.json', layout('V', 'Sales[Bucket]'))]);
  for (const n of ['Fallback', 'Sales[Changed]', 'Sales[Bucket Key]', 'Cal[FY]', 'Cal[FM]', 'Detail[Brand]', 'Params[P]']) assert.equal(st(r, n), 'indirect', n);
});

test('M6 + M7: başka sorgunun kaynağı olan tablo ve orada birleştirilen/genişletilen sütun kullanılıyor', async () => {
  const r = await load({ tables: [
    T('Orders', ['Amt', 'Segment'], { Rev: 'SUM(Orders[Amt])' }, m('let o = Sql.Database("s","d"), j = Table.NestedJoin(o, {"Cust Key"}, Customers, {"Cust Key"}, "c"), x = Table.ExpandTableColumn(j, "c", {"Segment Code"}, {"Segment"}) in x')),
    T('Customers', ['Cust Key', 'Segment Code', 'City', 'Name'], {}, m(SQL)), T('Old Targets', ['Year', 'Free'], {}, m(SQL)), T('Merged', ['T2'], {}, m('let Source = #"Old Targets", F = Table.SelectRows(Source, each [Year] > 1) in F')),
    T('Date', ['D'], {}, m('let t = #table(type table [x = date], {}), Date = 1 in t')), T('Lonely', ['Z'], {}, m('let Orders = Sql.Database("s","d") in Orders'))
  ] }, layout(meas('Rev'), 'Merged[T2]'));
  assert.equal(st(r, 'Customers[Cust Key]'), 'indirect'); assert.equal(st(r, 'Customers[Segment Code]'), 'indirect'); assert.equal(st(r, 'Customers[City]'), 'unused');
  assert.equal(tb(r, 'Old Targets').status, 'indirect'); assert.equal(tb(r, 'Old Targets').reason.code, 'pqSource'); assert.equal(st(r, 'Old Targets[Year]'), 'indirect');
  assert.equal(tb(r, 'Date').status, 'unused', '"type date" ve aynı adlı yerel adım başvuru değildir'); assert.equal(tb(r, 'Lonely').status, 'unused');
  const s = script(r, "'Old Targets'", 'Customers[City]', 'Customers[Cust Key]');
  assert.doesNotMatch(s.script, /Tables\["Old Targets"\]\.Delete/); assert.match(s.powerQuery, /\{"City"\}/); assert.match(s.powerQuery, /Other queries read this one: Orders/);
  const q = scanM('let a = 1, b = Table.Join(a, "k", #"Öbür Sorgu", "k"), c = [Alan Adı], d = [Item=Kayıt] in (let Dış = 2 in Dış) & Dış');
  assert.ok(q.refs.has('Öbür Sorgu') && q.refs.has('Kayıt') && q.refs.has('Dış'), 'iç let dışarıdaki başvuruyu gizlemez'); assert.ok(!q.refs.has('a') && !q.refs.has('Item')); assert.ok(q.words.has('Alan Adı') && q.words.has('k'));
});

test('M6: kullanılmayan tabloyu okuyan da kullanılmıyorsa ikisi zincirleme silinir, sıra korunur', async () => {
  const r = await load({ tables: [T('Sales', ['Amt'], { Rev: 'SUM(Sales[Amt])' }), T('A', ['x'], {}, m(SQL)), T('B', ['y'], {}, m('let S = A in S')), T('ct1', [{ name: 'k', type: 'calculatedTableColumn', sourceColumn: 'Sales[Amt]' }], {}, calc('DISTINCT(Sales[Amt])')), T('ct2', [{ name: 'k', type: 'calculatedTableColumn', sourceColumn: 'ct1[k]' }], {}, calc("'ct1'"))] }, layout('Rev'));
  assert.equal(tb(r, 'A').status, 'chain'); assert.deepEqual(tb(r, 'A').reason.names, ['B']);
  const s = script(r, "'A'", "'B'", "'ct1'", "'ct2'").script;
  assert.ok(s.indexOf('["B"].Delete') < s.indexOf('["A"].Delete')); assert.ok(s.indexOf('["ct2"].Delete') < s.indexOf('["ct1"].Delete'), 'M25');
});

/* ---------- Kopyada artık kayıt ---------- */

const dangling = () => ({ tables: [T('Sales', ['Amt', { name: 'Band', type: 'calculated', expression: '1' }, { name: 'Secret', type: 'calculated', expression: '2' }], { Rev: 'SUM(Sales[Amt])', Old: '1' }, { hierarchies: [{ name: 'Band H', levels: [{ name: 'L', column: 'Band' }] }] }),
  T('Orphan', [{ name: 'k', type: 'calculatedTableColumn' }], {}, calc('{1}'))],
roles: [{ name: 'R', modelPermission: 'read', tablePermissions: [{ name: 'Sales', columnPermissions: [{ name: 'Secret', metadataPermission: 'none' }] }] }],
perspectives: [{ name: 'P', tables: [{ name: 'Sales', columns: [{ name: 'Band' }], hierarchies: [{ name: 'Band H' }] }, { name: 'Orphan' }] }],
cultures: [{ name: 'tr-TR', translations: { model: { name: 'M', tables: [{ name: 'Sales', measures: [{ name: 'Old', translatedCaption: 'Eski' }, { name: 'Rev', translatedCaption: 'Ciro' }], columns: [{ name: 'Band' }], hierarchies: [{ name: 'Band H', levels: [{ name: 'L' }] }] }, { name: 'Orphan', translatedCaption: 'Yetim' }] } } }] });

test('M8: kopyada silinen öğeye işaret eden perspektif, hiyerarşi ve çeviri kaydı kalmaz; güvenlik rolündeki sütun silinmez (PBIT)', async () => {
  const r = await load(dangling(), layout('Rev'));
  assert.equal(st(r, 'Sales[Secret]'), 'indirect', 'nesne güvenliği bir kullanımdır'); assert.equal(item(r, 'Sales[Secret]').reason.what, 'role');
  const c = await clean(r, 'Sales[Band]', 'Sales[Old]', 'Sales[Secret]', "'Orphan'");
  assert.equal(c.v.ok, true, JSON.stringify(c.v.checks)); assert.deepEqual(c.plan.skipped.map(s => s.label), ['Sales[Secret]']);
  const text = JSON.stringify({ p: c.json.perspectives, c: c.json.cultures, h: c.json.tables[0].hierarchies });
  assert.doesNotMatch(text, /Band|Old|Orphan|Eski/); assert.match(text, /Ciro/); assert.match(JSON.stringify(c.json.roles), /Secret/);
});

test('M8: doğrulama, kopyada kalan artık kaydı yakalar', async () => {
  const r = await load(dangling(), layout('Rev')), plan = cleanupPlan(r, pick(r, 'Sales[Old]'));
  const out = await buildCleanFiles(r, plan.rm), j = JSON.parse(decode(out.changed.get('DataModelSchema')));
  j.model.cultures[0].translations.model.tables[0].measures.push({ name: 'Old', translatedCaption: 'Eski' }); out.changed.set('DataModelSchema', enc(j));
  const v = await verifyCopy(r, r.source.group, out, plan);
  assert.equal(v.ok, false); assert.deepEqual(v.checks.find(c => c.code === 'metadata').items, ['tr-TR → Sales[Old]']);
});

test('M8: TMDL çeviri, perspektif ve rol dosyaları', async () => {
  const p = 'M.SemanticModel/definition/';
  const es = [entry(p + 'tables/Sales.tmdl', "table Sales\n\tmeasure Rev = SUM(Sales[Amt])\n\n\tmeasure 'It''s unused' = 1\n\n\tcolumn Amt\n\t\tsourceColumn: Amt\n\n\tcolumn Band = 1\n\n\tcolumn Secret = 2\n\n\thierarchy 'Band H'\n\t\tlevel L\n\t\t\tcolumn: Band\n"),
    entry(p + 'cultures/tr-TR.tmdl', "cultureInfo tr-TR\n\n\ttranslations\n\t\tmodel Model\n\t\t\ttable Sales\n\t\t\t\tcaption: Satış\n\n\t\t\t\tmeasure 'It''s unused'\n\t\t\t\t\tcaption: Kullanılmayan\n\n\t\t\t\tmeasure Rev\n\t\t\t\t\tcaption: Ciro\n\n\t\t\t\thierarchy 'Band H'\n\t\t\t\t\tcaption: Bant\n\n\t\t\t\t\tlevel L\n\t\t\t\t\t\tcaption: D\n"),
    entry(p + 'perspectives/P.tmdl', "perspective P\n\tperspectiveTable Sales\n\t\tperspectiveMeasure Rev\n\t\tperspectiveHierarchy 'Band H'\n"),
    entry(p + 'roles/R.tmdl', 'role R\n\tmodelPermission: read\n\n\ttablePermission Sales\n\n\t\tcolumnPermission Secret\n\t\t\tmetadataPermission: none\n'),
    entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry('R.Report/report.json', layout('Rev'))];
  const r = await load(es); assert.equal(st(r, 'Sales[Secret]'), 'indirect');
  const c = await clean(r, "Sales[It's unused]", 'Sales[Band]', 'Sales[Secret]');
  assert.equal(c.v.ok, true, JSON.stringify(c.v.checks)); assert.equal(c.v.checks.find(x => x.code === 'metadata').ok, true);
  const tr = decode(c.out.changed.get(p + 'cultures/tr-TR.tmdl')); assert.doesNotMatch(tr, /unused|Kullanılmayan|Band H|Bant|level L/); assert.match(tr, /measure Rev\n\t\t\t\t\tcaption: Ciro/);
  assert.doesNotMatch(decode(c.out.changed.get(p + 'perspectives/P.tmdl')), /Band H/); assert.ok(!c.out.changed.has(p + 'roles/R.tmdl'));
});

/* ---------- Doğrulama ne kadarını söyleyebilir ---------- */

test('M9: ayrı yüklenen rapor kopya doğrulanırken yeniden katılır', async () => {
  const model = await extractGroup({ label: 'model.bim', kind: 'folder', entries: [entry('model.bim', { model: { tables: [T('Sales', ['Amt'], { Rev: 'SUM(Sales[Amt])', Old: '1' })] } })] });
  const thin = await extractGroup({ label: 'ince.pbix', kind: 'zip', entries: [entry('Connections', '{}'), entry('Report/Layout', layout('Rev'))] });
  const r = analyze(buildProjects([model, thin]).projects[0]); assert.equal(r.reports.length, 1);
  const plan = cleanupPlan(r, pick(r, 'Sales[Old]')), v = await verifyCopy(r, r.source.group, await buildCleanFiles(r, plan.rm), plan);
  assert.equal(v.ok, true, JSON.stringify(v.checks)); assert.equal(v.after.reports.length, 1);
});

test('M15 + M16: aslında da kırık olan başvurular söylenir, temizliğin eseri sayılmaz; eklenen sütun adı kırık sanılmaz', async () => {
  const r = await load({ tables: [T('Sales', ['Amt'], { Broken: '[No Measure] + SUM(Sales[Gone]) + COUNTROWS(\'Nope\')', Ok: 'SUMX(ADDCOLUMNS(VALUES(Sales[Amt]), "Sanal", 1), [Sanal]) + SUMX({1}, [Value]) + MAX(Sales[Amt].[Yıl])', Old: '1' })] }, layout('Broken', 'Ok', 'Silinmiş'));
  assert.deepEqual(r.broken.map(b => [b.from, b.refs]), [['Sales[Broken]', ['Sales[Gone]', "'Nope'", '[No Measure]']]]);
  const c = await clean(r, 'Sales[Old]'), chk = k => c.v.checks.find(x => x.code === k);
  assert.equal(c.v.ok, true); assert.equal(chk('formulas').already.length, 3); assert.deepEqual(chk('reportFields').already, ['[Silinmiş]']);
  const html = cleanResultHtml(makeT('en'), { v: c.v, plan: c.plan, url: 'b', name: 'n' });
  assert.match(html, /No new broken references.*already in the original: Sales\[Broken\]/); assert.match(html, /went missing because of the cleanup.*already in the original/);
});

test('M17 + M24: kaldırılamayan öğe varken "geçti" denmez; hesaplanmış tablonun sütunu için doğru yol yazılır', async () => {
  const r = await load({ tables: [T('Sales', ['Amt', 'Old Col'], { Rev: 'SUM(Sales[Amt])', Old: '1' }), T('CT', [{ name: 'a', type: 'calculatedTableColumn' }, { name: 'b', type: 'calculatedTableColumn' }], {}, calc('ROW("a",1,"b",2)'))] }, layout('Rev', 'CT[a]'));
  const c = await clean(r, 'Sales[Old]', 'Sales[Old Col]', 'CT[b]');
  assert.equal(c.v.ok, true); assert.equal(c.v.partial, true);
  assert.deepEqual(c.plan.skipped.map(s => s.code).sort(), ['calcTableCol', 'dataColumn']);
  const html = cleanResultHtml(makeT('en'), { v: c.v, plan: c.plan, url: 'b', name: 'n' });
  assert.match(html, /1 removed and verified, 2 left for you/); assert.doesNotMatch(html, /Verification passed/); assert.match(html, /1 item\(s\) removed from the copy/);
});

test('M18: silinen tablonun ilişki anahtarı "kaybolan kullanılan öğe" değildir', async () => {
  const r = await load({ tables: [T('Sales', ['Amt', 'D'], { Rev: 'SUM(Sales[Amt])' }), T('Cal', [{ name: 'Date', type: 'calculatedTableColumn' }], {}, calc('CALENDARAUTO()'))], relationships: [{ fromTable: 'Sales', fromColumn: 'D', toTable: 'Cal', toColumn: 'Date' }] }, layout('Rev'));
  const c = await clean(r, "'Cal'"); assert.deepEqual(c.plan.removed, ["'Cal'"]); assert.equal(c.v.ok, true, JSON.stringify(c.v.checks));
  assert.equal(c.json.relationships.length, 0); assert.ok(c.json.tables[0].columns.some(x => x.name === 'D'));
});

/* ---------- Rapor tarafı ---------- */

test('M12: telefon düzenindeki (mobile.json) biçimlendirme taranır', async () => {
  const vis = { name: 'v1', visual: { visualType: 'card', query: { queryState: { V: { projections: [{ field: meas('Rev') }] } } } } };
  const rep = readPbirTexts([{ path: 'definition/pages/p/page.json', text: JSON.stringify({ name: 'p', displayName: 'P' }) }, { path: 'definition/pages/p/visuals/v1/visual.json', text: JSON.stringify(vis) },
    { path: 'definition/pages/p/visuals/v1/mobile.json', text: JSON.stringify({ objects: { labels: [{ properties: { color: { solid: { color: { expr: { Measure: meas('Mobil Renk').Measure } } } } } }] } }) }], 'R');
  const f = rep.refs.find(x => x.name === 'Mobil Renk'); assert.ok(f); assert.equal(f.kind, 'format'); assert.equal(f.visual.type, 'card'); assert.equal(rep.visuals, 1);
  const g = await extractGroup({ label: 'x', kind: 'folder', entries: [entry('R.Report/definition/pages/p/page.json', { name: 'p' }), entry('R.Report/definition/pages/p/visuals/v1/visual.json', vis), entry('R.Report/definition/pages/p/visuals/v1/mobile.json', { objects: { a: [{ properties: { c: { expr: meas('Mobil Renk') } } }] } })] });
  assert.ok(g.reports[0].refs.some(x => x.name === 'Mobil Renk'), 'dosya süzgecinden de geçer');
});

test('M14: görselde kullanılan hiyerarşinin öbür düzeyi "kontrol et" olur, kopyadan silinmez; kullanılmayan hiyerarşi engel değildir', async () => {
  const lvl = l => ({ HierarchyLevel: { Expression: { Hierarchy: { Expression: { SourceRef: { Entity: 'Product' } }, Hierarchy: 'H' } }, Level: l } });
  const r = await load({ tables: [T('Sales', ['Amt'], { Rev: 'SUM(Sales[Amt])' }), T('Product', ['Cat', { name: 'Sub', type: 'calculated', expression: 'Product[Cat]' }, 'Old'], {}, { hierarchies: [{ name: 'H', levels: [{ name: 'C', column: 'Cat' }, { name: 'S', column: 'Sub' }] }, { name: 'Unused', levels: [{ name: 'O', column: 'Old' }] }] })] }, layout('Rev', lvl('C')));
  assert.equal(st(r, 'Product[Cat]'), 'used'); assert.equal(st(r, 'Product[Sub]'), 'review'); assert.deepEqual(item(r, 'Product[Sub]').reason, { code: 'hierLevel', names: ['H'] });
  assert.equal(st(r, 'Product[Old]'), 'unused'); assert.equal(cleanupPlan(r, pick(r, 'Product[Sub]')).skipped[0].detail, 'hierarchy');
});

test('M21: düğmenin açtığı ya da araç ipucu olan gizli sayfa okuyucuya açıktır; kimsenin açmadığı gizli sayfa değildir', async () => {
  const lit = v => ({ expr: { Literal: { Value: `'${v}'` } } }), hid = JSON.stringify({ visibility: 1 });
  const btn = s => ({ config: JSON.stringify({ name: 'b' + s, singleVisual: { visualType: 'actionButton', vcObjects: { visualLink: [{ properties: { type: lit('PageNavigation'), navigationSection: lit(s) } }] } } }) });
  const r = await load({ tables: [T('Sales', ['Amt'], { A: '1', Nav: '1', Tip: '1', Deep: '1', Lost: '1', Lost2: '1' })] }, { sections: [
    { name: 's0', displayName: 'Ana', visualContainers: [btn('s1'), visual(['A'], { vcObjects: { visualTooltip: [{ properties: { section: lit('s2') } }] } })] },
    { name: 's1', displayName: 'Nav', config: hid, visualContainers: [visual(['Nav']), btn('s3')] }, { name: 's2', displayName: 'VT', config: hid, visualContainers: [visual(['Tip'])] }, { name: 's3', displayName: 'Derin', config: hid, visualContainers: [visual(['Deep'])] },
    { name: 's4', displayName: 'Kayıp', config: hid, visualContainers: [visual(['Lost']), btn('s5')] }, { name: 's5', displayName: 'Kayıp 2', config: hid, visualContainers: [visual(['Lost2'])] }] });
  for (const n of ['Nav', 'Tip', 'Deep']) assert.equal(st(r, n), 'used', n);
  assert.equal(st(r, 'Lost'), 'review'); assert.equal(st(r, 'Lost2'), 'review', 'ulaşılamayan sayfadaki düğme sayfa açmış sayılmaz');
  assert.equal(item(r, 'Nav').usages[0].state, 'linked'); assert.equal(item(r, 'Tip').usages[0].state, 'tooltip');
});

/* ---------- Aynı formül ---------- */

test('M22: [..], \'..\' ve ".." içindeki boşluk anlamlıdır', () => {
  const same = (a, b) => normalizeDax(a) === normalizeDax(b);
  assert.ok(!same('SUM(Sales[a b])', 'SUM(Sales[ab])')); assert.ok(!same('FORMAT([T],"0 %")', 'FORMAT([T],"0%")')); assert.ok(!same("COUNTROWS('a b')", "COUNTROWS('ab')")); assert.ok(!same('VAR ab = 1 RETURN ab', 'VAR a b = 1 RETURN ab'));
  assert.ok(same("SUM( 'Sales'[A] )\n + 1", 'sum(Sales[a])+1'), 'yalnız yazım farkı'); assert.ok(same('VAR x = [A]\nRETURN   x', 'var x=[a] return x -- son')); assert.ok(!same('[A]&"Ab"', '[A]&"aB"'));
});

test('M23: biçimi, KPI\'sı ya da detay satırı farklı ölçüler "aynı" diye birleştirilmez, ayrı listelenir', async () => {
  const r = await load({ tables: [T('Sales', ['Amt'], { Net: 'SUM(Sales[Amt])', Kpi: { expression: '[Net]', kpi: { targetExpression: '1' } }, Fmt: { expression: '[Net]', formatString: '#,0' }, Plain: '[Net]', Plain2: ' [Net] ' })] }, layout('Net', 'Kpi', 'Fmt', 'Plain', 'Plain2'));
  const names = g => g.map(i => r.nodes[i].name).sort();
  assert.deepEqual(r.duplicates.map(names), [['Plain', 'Plain2']]); assert.deepEqual(r.sameExpr.map(names), [['Fmt', 'Kpi', 'Plain', 'Plain2']]);
});

/* ---------- Yükleme ve dışa aktarma ---------- */

test('M20: harita sınırında kareler durumlara orantılı dağılır', () => {
  const list = [...Array(1800).fill({ status: 'unused' }), ...Array(597).fill({ status: 'used' }), ...Array(3).fill({ status: 'review' })], s = sampleByStatus(list, 600, STATUS_ORDER), n = k => s.filter(x => x.status === k).length;
  assert.ok(s.length <= 601); assert.equal(n('unused'), 450); assert.equal(n('used'), 149); assert.equal(n('review'), 1, 'az olan durum da görünür');
});

test('M26 + M54: son yüklenen dosya seçilir; kendi modeli okunamayan PBIX başka modele bağlanmaz', async () => {
  const a = await extractGroup({ label: 'a.bim', kind: 'folder', entries: [entry('a.bim', { model: { tables: [T('Sales', ['Amt'], { Rev: '1' })] } })] });
  const b = await extractGroup({ label: 'b.pbit', kind: 'zip', entries: [entry('DataModelSchema', { model: { tables: [T('X', ['Y'], { Z: '1' })] } })] });
  const bad = await extractGroup({ label: 'bozuk.pbix', kind: 'zip', entries: [entry('DataModel', 'bozuk'), entry('Report/Layout', layout('Rev'))] });
  const p = buildProjects([a, b]).projects; assert.equal(newestProject(p, [b]), 1); assert.equal(newestProject(p, []), -1);
  const q = buildProjects([a, bad]).projects; assert.equal(q.length, 2); assert.equal(q[0].reports.length, 0); assert.ok(q[0].notes.some(n => n.code === 'ownModel')); assert.ok(!q[0].notes.some(n => n.code === 'assumedBinding'));
  assert.equal(newestProject(q, [bad]), 1);
});

test('M27 + M72 + M73: desteklenen seçimde uyarı yok; rapor içeriğinden tanınır; bozuk JSON adıyla söylenir', async () => {
  assert.equal(flatPartsLost(['model.bim', 'report.json'], true), false); assert.equal(flatPartsLost(['model.bim', 'report.json'], false), true); assert.equal(flatPartsLost(['model.bim', 'report.json', 'visual.json'], true), true);
  const g = await extractGroup({ label: 'm', kind: 'folder', entries: [entry('model.bim', { model: { tables: [T('Sales', ['Amt'], { Rev: '1' })] } }), entry('02_report.json', layout('Rev')), entry('foo.json', { a: 1 })] });
  assert.equal(g.reports.length, 1); assert.deepEqual(g.notes, [{ code: 'ignoredFile', args: { name: 'foo.json' } }]);
  const cut = await extractGroup({ label: 'k', kind: 'folder', entries: [entry('kesik.bim', '{"model": {"tables": [{"name": "A", "colu')] }); assert.deepEqual([cut.notes[0].code, cut.notes[0].args.name], ['modelCut', 'kesik.bim']);
  const bad = await extractGroup({ label: 'k', kind: 'folder', entries: [entry('bozuk.bim', '{"model": {,}}')] }); assert.equal(bad.notes[0].code, 'modelJson');
});

test('Klasörsüz seçilen rol dosyası okunur: yalnız güvenlik kuralında geçen sütun aday olmaz', async () => {
  const r = await load([entry('Sales.tmdl', 'table Sales\n\tmeasure Rev = 1\n\n\tcolumn Mail\n\t\tsourceColumn: Mail\n'), entry('R.tmdl', 'role R\n\tmodelPermission: read\n\n\ttablePermission Sales = [Mail] = USERNAME()\n')], layout('Rev'));
  assert.equal(st(r, 'Sales[Mail]'), 'indirect');
});

test('M43 + M44: Excel hücresi tırnağı ve satır sonunu korur, formül enjeksiyonuna kapalıdır', () => {
  // Excel'in sekmeli yapıştırma kuralı: tırnakla başlayan hücre kapanan tırnağa kadar tek hücredir, "" bir tırnaktır
  const read = c => (c[0] === '"' ? c.slice(1, -1).replace(/""/g, '"') : c);
  for (const f of ['"Region: " & SELECTEDVALUE(Store[Region], "All")', '// 2023 bütçesinden kaldı\n[Total] - [Old]', 'a\tb']) assert.equal(read(tsvCell(f)), f);
  assert.equal(tsvCell('düz metin'), 'düz metin'); assert.equal(tsvCell('-1.5'), '-1.5'); assert.equal(tsvCell('\r\nVAR x = 1\r\nRETURN x'), '"VAR x = 1\nRETURN x"');
  for (const f of ['=1+1', '-[Returns]', '+A1', '@x', '  =HYPERLINK("x")']) assert.match(tsvCell(f), /^"?'/);
});

test('Kullanılmayan yine bulunur: yeni kurallar aday listesini boşaltmaz', async () => {
  const r = await load({ tables: [T('Sales', ['Amt', 'Dead Col'], { Rev: 'SUMX(Sales, Sales[Amt])', Dead: '1' }, m(SQL)), T('Dead Dim', ['K', 'N'], {}, m(SQL)), T('Month', ['M'], {}, m(SQL))] }, layout('Rev'));
  assert.deepEqual(r.items.filter(n => CANDIDATE(n.status)).map(nodeLabel).sort(), ['Dead Dim[K]', 'Dead Dim[N]', 'Month[M]', 'Sales[Dead Col]', 'Sales[Dead]']);
});
