// Model sağlığı: 15 kuralın her biri bulduğunda yazar, doğru modelde susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth, modelSize, HEALTH_RULES } from '../web/js/health.js';
import { columnSizes } from '../web/js/pbix.js';
import { healthHtml, healthItems, sizeLine } from '../web/js/docview.js';
import { makeT } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(JSON.stringify(s));
const col = (name, dataType = 'string', o = {}) => ({ name, dataType, sourceColumn: name, summarizeBy: 'none', ...o });
const m1 = (name, expression, o = {}) => ({ name, expression, description: 'x', ...o });
const m = src => [{ mode: 'import', source: { type: 'm', expression: src } }];
const base = () => ({ model: {
  tables: [
    { name: 'Satış', columns: [col('Tarih', 'dateTime'), col('Teslim', 'dateTime'), col('ÜrünKodu', 'int64'), col('Tutar', 'decimal', { summarizeBy: 'sum' })], measures: [m1('Ciro', 'SUM(Satış[Tutar])')], partitions: m('let K = Kaynak in K') },
    { name: 'Takvim', columns: [col('Gün', 'dateTime'), col('Yıl', 'int64'), col('Ay', 'string', { sortByColumn: 'AyNo' }), col('AyNo', 'int64')], partitions: m('#table({}, {})') },
    { name: 'Ürün', columns: [col('Kod', 'int64'), col('Ad')], partitions: m('#table({}, {})') }],
  relationships: [{ name: 'a', fromTable: 'Satış', fromColumn: 'Tarih', toTable: 'Takvim', toColumn: 'Gün' }, { name: 'b', fromTable: 'Satış', fromColumn: 'ÜrünKodu', toTable: 'Ürün', toColumn: 'Kod' }],
  expressions: [{ name: 'Kaynak', kind: 'm', expression: '1' }], roles: [] } });
const sel = (kind, t, n) => ({ [kind]: { Expression: { SourceRef: { Entity: t } }, Property: n }, Name: t + '.' + n });
const layout = (fields, pos = {}) => ({ sections: [{ name: 's', displayName: 'Özet', width: 1280, height: 720, visualContainers: [{ x: 0, y: 0, width: 200, height: 100, ...pos, config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { From: [], Select: fields } } }) }] }] });
const run = async (change = () => {}, extra = [], pos) => {
  const b = base(); change(b.model);
  const fields = [sel('Measure', 'Satış', 'Ciro'), sel('Column', 'Takvim', 'Yıl'), sel('Column', 'Takvim', 'Ay'), sel('Column', 'Ürün', 'Ad'), ...extra];
  const files = { 'model.bim': b, 'report.json': layout(fields, pos) };
  const R = analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries(files).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]);
  return { R, H: modelHealth(R), codes: modelHealth(R).map(f => f.code) };
};
const T = (md, n) => md.tables.find(t => t.name === n), C = (md, t, c) => T(md, t).columns.find(x => x.name === c);
const measure = (name, expr) => [md => T(md, 'Satış').measures.push(m1(name, expr)), [sel('Measure', 'Satış', name)]];

test('Doğru kurulmuş model: hiçbir kural bulgu vermez', async () => { assert.deepEqual((await run()).codes, []); });

const HITS = {
  relType: [md => { C(md, 'Ürün', 'Kod').dataType = 'string'; }],
  inactiveNever: [md => md.relationships.push({ name: 'c', fromTable: 'Satış', fromColumn: 'Teslim', toTable: 'Takvim', toColumn: 'Gün', isActive: false })],
  sumId: [md => { C(md, 'Takvim', 'Yıl').summarizeBy = 'sum'; }],
  monthSort: [md => { delete C(md, 'Takvim', 'Ay').sortByColumn; }],
  relatedCol: [md => T(md, 'Satış').columns.push({ type: 'calculated', name: 'ÜrünAdı', dataType: 'string', expression: 'RELATED(Ürün[Ad])' }), [sel('Column', 'Satış', 'ÜrünAdı')]],
  doubleCol: [md => { C(md, 'Satış', 'Tutar').dataType = 'double'; }],
  unusedQuery: [md => md.expressions.push({ name: 'Eski Sorgu', kind: 'm', expression: 'Kaynak' })],
  divide: measure('Oran', 'SUM(Satış[Tutar]) / COUNTROWS(Satış)'),
  iferror: measure('Oran', 'IFERROR(DIVIDE([Ciro], 2), 0)'),
  wrapper: measure('Toplam', ' [Ciro] '),
  evalLog: measure('Oran', 'EVALUATEANDLOG([Ciro] * 2)'),
  noDesc: [md => { T(md, 'Satış').measures[0].description = ''; }]
};
for (const [code, [change, extra]] of Object.entries(HITS)) test(`Kural ${code}: bulur, başka kuralı tetiklemez`, async () => { assert.deepEqual((await run(change, extra)).codes, [code]); });

test('Kural userelRls: satır güvenliği olan tabloda USERELATIONSHIP; ilişkiyi açan formül varsa inactiveNever susar', async () => {
  const [add, extra] = measure('Teslim Ciro', 'CALCULATE([Ciro], USERELATIONSHIP(Satış[Teslim], Takvim[Gün]))');
  const change = md => { HITS.inactiveNever[0](md); add(md); };
  assert.deepEqual((await run(change, extra)).codes, []);
  assert.deepEqual((await run(md => { change(md); md.roles.push({ name: 'Bölge', modelPermission: 'read', tablePermissions: [{ name: 'Satış', filterExpression: '[Tutar] > 0' }] }); }, extra)).codes, ['userelRls']);
  assert.deepEqual((await run(md => { change(md); md.roles.push({ name: 'Hepsi', modelPermission: 'read', tablePermissions: [{ name: 'Satış', filterExpression: 'TRUE()' }] }); }, extra)).codes, [], 'her zaman doğru süzgeç güvenlik değildir');
});
test('Kural autoDate: gizli tarih tablosu sayılır', async () => {
  const { H } = await run(md => md.tables.push({ name: 'LocalDateTable_1', columns: [col('Date', 'dateTime')], partitions: [{ source: { type: 'calculated', expression: 'CALENDAR(1,2)' } }] }));
  assert.deepEqual(H.map(f => [f.code, f.n]), [['autoDate', 1]]);
});
test('Kural offPage: tamamen dışarıdaki görsel yazılır, kenardan taşan yazılmaz', async () => {
  assert.deepEqual((await run(() => {}, [], { x: 1300 })).codes, ['offPage']);
  assert.deepEqual((await run(() => {}, [], { x: 1200 })).codes, []);
  assert.deepEqual((await run(() => {}, [], { x: -200 })).codes, ['offPage']);
});
test('Susması gereken yerler: sayıya bölme, yorum ve metindeki "/", silme adayı ölçü, gizli kimlik, artımlı yenileme', async () => {
  for (const e of ['[Ciro] / 1000', '[Ciro] * 2 // a / b', 'FORMAT([Ciro], "0/0")']) assert.deepEqual((await run(...measure('X', e))).codes, [], e);
  assert.deepEqual((await run(measure('Boşta', '[Ciro] / [Ciro]')[0])).codes, [], 'kullanılmayan ölçü önce silinir');
  assert.deepEqual((await run(md => { Object.assign(C(md, 'Takvim', 'Yıl'), { summarizeBy: 'sum', isHidden: true }); })).codes, []);
  assert.deepEqual((await run(md => md.expressions.push({ name: 'RangeStart', kind: 'm', expression: '1' }))).codes, []);
});
test('Model okunamadıysa boş; her kuralın iki dilde metni var; ekran adları kaçışlar', async () => {
  assert.deepEqual(modelHealth({ hasModel: false }), []); assert.equal(HEALTH_RULES.length, 15);
  for (const l of ['tr', 'en']) { const t = makeT(l); HEALTH_RULES.forEach(([c, g]) => ['hl.' + c, `hl.${c}.why`, 'hl.g.' + g].forEach(k => assert.notEqual(t(k), k))); }
  assert.ok(HEALTH_RULES.every(([c]) => makeT('tr')('hl.' + c) !== makeT('en')('hl.' + c)));
  const { R, H } = await run(...measure('<img src=x>', '[Ciro] / [Ciro]')), html = healthHtml(makeT('en'), R);
  assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;img')); assert.deepEqual(healthItems(makeT('en'), H[0]), ['<img src=x>']);
  assert.ok(html.includes(makeT('en')('hl.sizeNone')));
});
test('Boyut: PBIX dosya adlarından sütun toplamı; ilişki ve hiyerarşi dosyaları sayılmaz', async () => {
  const f = (name, size) => ({ name, size }), z = columnSizes([f('2.Item (10).Ad (247).dictionary', 100), f('2.Item (10).Ad (247).0.idf', 50), f('0.H$Item (10)$Ad (247).POS_TO_ID.0.idf', 7), f('3.H$Item (10)$Ad (247).hidx', 3), f('0.R$Item (10)$abc (99).INDEX.0.idf', 999), f('metadata.sqlitedb', 999)]);
  assert.deepEqual([...z], [[247, 160]]);
  const { R } = await run(); assert.equal(modelSize(R), null);
  R.nodes.forEach(n => { if (n.kind === 'column') n.size = 1048576; });
  const s = modelSize(R), dead = R.items.filter(n => n.kind === 'column' && (n.status === 'unused' || n.status === 'chain')).length;
  assert.deepEqual([s.total, s.removableN], [10 * 1048576, dead]); assert.match(sizeLine(makeT('tr'), s), /10 MB/);
});
