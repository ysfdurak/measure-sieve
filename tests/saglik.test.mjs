// Model sağlığı: 121 kuralın her biri bulduğunda yazar, doğru modelde susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth as tumSaglik, modelSize, HEALTH_RULES } from '../web/js/health.js';
import { columnSizes } from '../web/js/pbix.js';
import { healthHtml, healthItems, sizeLine } from '../web/js/docview.js';
import { makeT } from '../web/js/i18n.js';

// Deneme raporlarında alternatif metin yoktur; noAlt ayrı testte (ayarlar.test.mjs)
const modelHealth = R => tumSaglik(R).filter(f => f.code !== 'noAlt');
const enc = s => new TextEncoder().encode(JSON.stringify(s));
const col = (name, dataType = 'string', o = {}) => ({ name, dataType, sourceColumn: name, summarizeBy: 'none', ...o });
const m1 = (name, expression, o = {}) => ({ name, expression, description: 'x', formatString: '0.0', ...o });
const m = src => [{ mode: 'import', source: { type: 'm', expression: src } }];
const key = (name, type) => col(name, type, { isHidden: true });
const base = () => ({ model: {
  tables: [
    { name: 'Satış', columns: [key('Tarih', 'dateTime'), key('Teslim', 'dateTime'), key('ÜrünKodu', 'int64'), col('Tutar', 'decimal', { summarizeBy: 'sum' })], measures: [m1('Ciro', 'SUM(Satış[Tutar])')], partitions: m('let K = Kaynak in K') },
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
  switchOrder: measure('Sınıf', 'SWITCH(TRUE(), [Ciro] > 10, "Orta", [Ciro] > 100, "Yüksek", "Düşük")'),
  sameBranch: measure('Prim', 'IF([Ciro] > 10, [Ciro], [Ciro])'),
  rankTable: measure('Sıra', "RANKX('Ürün', [Ciro])"),
  eqBlank: measure('Boş mu', 'IF([Ciro] = BLANK(), 1, 2)'),
  avgRatio: [md => { T(md, 'Satış').columns.push(col('İade Oranı', 'decimal')); measure('Ort İade', 'AVERAGE(Satış[İade Oranı])')[0](md); }, [sel('Measure', 'Satış', 'Ort İade')]],
  tiFactDate: measure('YBB', 'TOTALYTD([Ciro], Satış[Tarih])'),
  hardYear: measure('Bu Yıl', 'CALCULATE([Ciro], Takvim[Yıl] = 2026)'),
  dateText: measure('Açılıştan', 'CALCULATE([Ciro], Takvim[Gün] >= DATEVALUE("03/04/2026"))'),
  todayCol: [md => T(md, 'Satış').columns.push({ type: 'calculated', name: 'Kalan', dataType: 'int64', summarizeBy: 'none', expression: 'DATEDIFF(TODAY(), Satış[Teslim], DAY)' }), [sel('Column', 'Satış', 'Kalan')]],
  m2m: [md => { Object.assign(md.relationships[1], { fromCardinality: 'many', toCardinality: 'many' }); }],
  bidi: [md => { md.relationships[1].crossFilteringBehavior = 'bothDirections'; }],
  rlsUser: [md => md.roles.push({ name: 'Bölge', modelPermission: 'read', tablePermissions: [{ name: 'Ürün', filterExpression: 'USERPRINCIPALNAME() = "ali@ornek.com"' }] })],
  firstN: [md => { T(md, 'Satış').partitions = m('let K = Kaynak, S = Table.FirstN(K, 1000) in S'); }],
  dropErrors: [md => { T(md, 'Satış').partitions = m('let K = Kaynak, S = Table.RemoveRowsWithErrors(K) in S'); }],
  localPath: [md => { T(md, 'Ürün').partitions = m('let K = Excel.Workbook(File.Contents("C:\\Users\\ali\\Desktop\\urun.xlsx")) in K'); }],
  devSource: [md => { T(md, 'Ürün').partitions = m('let K = Sql.Database("localhost", "Depo") in K'); }],
  searchNoAlt: measure('Kırmızı', 'SUMX(Ürün, IF(SEARCH("kırmızı", Ürün[Ad]) > 0, [Ciro]))'),
  filterTable: measure('Kırmızı', 'CALCULATE([Ciro], FILTER(Ürün, Ürün[Ad] = "Kırmızı"))'),
  summarizeExt: measure('Ürün Ort', 'AVERAGEX(SUMMARIZE(Satış, Satış[ÜrünKodu], "t", SUM(Satış[Tutar])), [t])'),
  repeatRef: measure('Renk', 'SWITCH(TRUE(), [Ciro] > 100, "a", [Ciro] > 50, "b", [Ciro] > 20, "c", [Ciro] > 5, "d")'),
  formatMeasure: measure('Biçimli Ciro', 'FORMAT([Ciro], "#,0")'),
  plusZero: measure('Sıfırlı', '[Ciro] + 0'),
  calcColMeasure: [md => T(md, 'Ürün').columns.push({ type: 'calculated', name: 'Toplam', dataType: 'decimal', summarizeBy: 'none', expression: '[Ciro]' }), [sel('Column', 'Ürün', 'Toplam')]],
  visibleKey: [md => { delete C(md, 'Satış', 'ÜrünKodu').isHidden; }],
  noDesc: [md => { T(md, 'Satış').measures[0].description = ''; }],
  oneMinus: measure('Kayıp', '1 - DIVIDE([Ciro], CALCULATE([Ciro], ALL(Ürün)))'),
  dateMark: [md => { C(md, 'Takvim', 'AyNo').isHidden = true; md.relationships[0].toColumn = 'AyNo'; C(md, 'Satış', 'Tarih').dataType = 'int64'; measure('Geçen Yıl', 'CALCULATE([Ciro], SAMEPERIODLASTYEAR(Takvim[Gün]))')[0](md); }, [sel('Measure', 'Satış', 'Geçen Yıl')]],
  pivotMonths: [md => T(md, 'Satış').columns.push(...['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran'].map(x => col(x, 'decimal')))],
  filterMeasure: measure('Büyük', 'CALCULATE([Ciro], FILTER(Satış, [Ciro] > 100))'),
  intersectRel: measure('Ortak', 'CALCULATE([Ciro], INTERSECT(VALUES(Ürün[Ad]), VALUES(Takvim[Ay])))'),
  sameColumn: [md => { T(md, 'Satış').columns.push(col('Marka')); T(md, 'Ürün').columns.push(col('Marka')); }, [sel('Column', 'Satış', 'Marka'), sel('Column', 'Ürün', 'Marka')]],
  noFormat: [md => T(md, 'Satış').measures.push(m1('Pay', 'DIVIDE([Ciro], 3)', { formatString: '' })), [sel('Measure', 'Satış', 'Pay')]],
  hiddenSpace: measure('Net ', '[Ciro] * 2')
};
for (const [code, [change, extra]] of Object.entries(HITS)) test(`Kural ${code}: bulur, başka kuralı tetiklemez`, async () => { assert.deepEqual((await run(change, extra)).codes, [code]); });

test('Kural manyVisuals: 21 veri görseli yazılır; metin kutusu, düğme ve 20 görsel yazılmaz', async () => {
  const pg = types => { const l = layout([sel('Measure', 'Satış', 'Ciro'), sel('Column', 'Takvim', 'Yıl'), sel('Column', 'Takvim', 'Ay'), sel('Column', 'Ürün', 'Ad')]);
    types.forEach((visualType, i) => l.sections[0].visualContainers.push({ x: 0, y: 0, width: 9, height: 9, config: JSON.stringify({ name: 'g' + i, singleVisual: { visualType } }) })); return l; };
  const h = async types => { const files = { 'model.bim': base(), 'report.json': pg(types) };
    return modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries(files).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0])).filter(f => f.code !== 'emptyVisual'); }; // doldurma kutularının alanı yok
  assert.deepEqual(await h([...Array(19).fill('card'), 'textbox', 'actionButton', 'image']), []);
  const H = await h(Array(20).fill('card')); assert.deepEqual(H.map(f => f.code), ['manyVisuals']);
  assert.deepEqual(healthItems(makeT('en'), H[0]), ['Özet: 21 visuals']); assert.deepEqual(healthItems(makeT('tr'), H[0]), ['Özet: 21 görsel']);
});
test('Yeni kuralların susması gereken yerler', async () => {
  const quiet = [
    'SWITCH(TRUE(), [Ciro] > 100, "Yüksek", [Ciro] > 10, "Orta", "Düşük")', 'SWITCH(TRUE(), [Ciro] < 10, 1, [Ciro] > 100, 2, [Ciro] < 50, 3)', 'SWITCH(TRUE(), [Ciro] > 10 && [Ciro] < 20, 1, [Ciro] > 30, 2)',
    'IF([Ciro] > 10, "a", "A b")', "RANKX(ALL('Ürün'), [Ciro])", "RANKX(ALLSELECTED('Ürün'[Ad]), [Ciro])", "CALCULATE(RANKX('Ürün', [Ciro]), ALLSELECTED('Ürün'))",
    'IF([Ciro] == BLANK(), 1, 2)', 'IF(ISBLANK([Ciro]), 1, 2)', 'CALCULATE([Ciro], Ürün[Ad] <> BLANK())', 'AVERAGE(Satış[Tutar])', 'TOTALYTD([Ciro], Takvim[Gün])',
    'CALCULATE([Ciro], Takvim[Yıl] = YEAR(TODAY()))', 'CALCULATE([Ciro], Takvim[Gün] >= DATE(2026, 4, 3))', 'CALCULATE([Ciro], Takvim[Gün] >= DATEVALUE("2026-04-03"))',
    'SUMX(Ürün, IF(SEARCH("k", Ürün[Ad], 1, 0) > 0, [Ciro]))', 'CALCULATE([Ciro], Ürün[Ad] = "K")', 'CALCULATE([Ciro], FILTER(Ürün, [Ciro] > 5))', 'CALCULATE([Ciro], FILTER(ALL(Ürün), Ürün[Ad] = "K"))',
    'ADDCOLUMNS(SUMMARIZE(Satış, Satış[ÜrünKodu]), "t", 1)', 'CALCULATE([Ciro], Ürün[Ad] = "a") - CALCULATE([Ciro], Ürün[Ad] = "b") + CALCULATE([Ciro], Ürün[Ad] = "c") * CALCULATE([Ciro], Ürün[Ad] = "d")',
    '"Toplam " & FORMAT([Ciro], "#,0")', '[Ciro] + 10', '[Ciro] * 2 // + 0',
    // 31 Aralık 2026: 853 açık kaynak depodaki 2.227 gerçek modelde çıkan yanlış alarmlar
    'VAR h = [Ciro] RETURN IF(h = 0, BLANK(), 1 / h)', '[Ciro] / MONTH(TODAY())', 'IF([Ciro] <> 0, 5 / [Ciro])', 'IF([Ciro] = BLANK() || [Ciro] = 0, "beyaz", "yeşil")',
    'SUMX(Ürün, LEN(LEFT(Ürün[Ad], FIND("_", Ürün[Ad] & "_") - 1)))', 'FORMAT([Ciro], "mmm yyyy", "en-US")', 'FORMAT([Ciro], "Short Date")',
    'CALCULATE([Ciro], REMOVEFILTERS(Takvim), DATESINPERIOD(Satış[Tarih], MAX(Satış[Tarih]), -7, DAY))',
    'COUNTROWS(FILTER(Ürün, [Ciro] > 1 && [Ciro] < 9)) + MAXX(Ürün, [Ciro]) + SUMX(Ürün, [Ciro])'];
  for (const e of quiet) assert.deepEqual((await run(...measure('X', e))).codes, [], e);
  assert.deepEqual((await run(...measure('Ciro FY26', 'CALCULATE([Ciro], Takvim[Yıl] = 2026)'))).codes, []);
  assert.deepEqual((await run(...measure('Ciro etiketi', 'FORMAT([Ciro], "#,0")'))).codes, [], 'etiket metin olmak için yazılır');
  for (const [e, c] of [['1 / [Ciro]', 'divide'], ['1 / SUM(Satış[Tutar])', 'divide'], ['VAR h = [Ciro] RETURN IF(h > -5, 1 / h)', 'divide'], ['IF([Ciro] = BLANK(), 1, 2)', 'eqBlank'], ['SUMX(Ürün, FIND("_", Ürün[Ad] & "-"))', 'searchNoAlt']]) assert.deepEqual((await run(...measure('X', e))).codes, [c], e);
  assert.deepEqual((await run(...measure('Ciro 2026', 'CALCULATE([Ciro], Takvim[Yıl] = 2026)'))).codes, [], 'yıl adında yazıyorsa bilerek sabittir');
  for (const q of ['let K = Kaynak, S = Table.FirstN(K, 0) in S', 'let K = Kaynak, S = Table.FirstN(K, 1) in S', 'let K = Web.Contents("https://firma.sharepoint.com/personal/dev1_firma/a.xlsx"), X = Kaynak in K', 'let K = Kaynak /* Table.FirstN(K, 5) */ in K', 'let K = Sql.Database("srv-latest.firma.com", "Depo"), X = Kaynak in K', 'let K = Web.Contents("https://devices.firma.com/a"), X = Kaynak in K', 'let K = File.Contents("\\\\sunucu\\ortak\\a.xlsx"), X = Kaynak in K'])
    assert.deepEqual((await run(md => { T(md, 'Satış').partitions = m(q); })).codes, [], q);
  const auto = md => { md.tables.push({ name: 'LocalDateTable_1', columns: [col('Date', 'dateTime')], partitions: [{ source: { type: 'calculated', expression: 'CALENDAR(1,2)' } }] }); md.relationships.push({ name: 'z', fromTable: 'Takvim', fromColumn: 'Gün', toTable: 'LocalDateTable_1', toColumn: 'Date' }); };
  const [add, extra] = measure('YBB', 'TOTALYTD([Ciro], Takvim[Gün])');
  assert.deepEqual((await run(md => { auto(md); add(md); }, extra)).codes, ['autoDate'], 'gizli tarih tablosuna bağlı takvim, işlem tablosu değildir');
});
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
test('Kural offPage: tamamen dışarıdaki görsel yazılır, kenardan taşan ayrı kuraldır', async () => {
  assert.deepEqual((await run(() => {}, [], { x: 1300 })).codes, ['offPage']);
  assert.deepEqual((await run(() => {}, [], { x: 1200 })).codes, ['cutVisual']);
  assert.deepEqual((await run(() => {}, [], { x: -200 })).codes, ['offPage']);
});
test('Susması gereken yerler: sayıya bölme, yorum ve metindeki "/", silme adayı ölçü, gizli kimlik, artımlı yenileme', async () => {
  for (const e of ['[Ciro] / 1000', '[Ciro] * 2 // a / b', '"Oran: " & FORMAT([Ciro], "0/0")']) assert.deepEqual((await run(...measure('X', e))).codes, [], e);
  assert.deepEqual((await run(measure('Boşta', '[Ciro] / [Ciro]')[0])).codes, [], 'kullanılmayan ölçü önce silinir');
  assert.deepEqual((await run(md => { Object.assign(C(md, 'Takvim', 'Yıl'), { summarizeBy: 'sum', isHidden: true }); })).codes, []);
  assert.deepEqual((await run(md => md.expressions.push({ name: 'RangeStart', kind: 'm', expression: '1' }))).codes, []);
});
test('Model okunamadıysa boş; her kuralın iki dilde metni var; ekran adları kaçışlar', async () => {
  assert.deepEqual(modelHealth({ hasModel: false }), []); assert.equal(HEALTH_RULES.length, 127);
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

// Üçüncü grup: her kuralın yanında susması gereken en yakın komşusu
test('Üçüncü grup susar: boşluk sınanmış, işaretli takvim, tarih ilişkisi, küçük tablo, tek tarafta kullanılan sütun, biçimli ya da görselde olmayan oran', async () => {
  const bos = async (c, e) => assert.deepEqual((await run(c, e)).codes, []);
  await bos(...measure('Kayıp', 'IF(ISBLANK([Ciro]), BLANK(), 1 - DIVIDE([Ciro], 5))')); await bos(...measure('Kayıp', '10 - DIVIDE([Ciro], 5)'));
  const [ek, alan] = HITS.dateMark; await bos(md => { ek(md); T(md, 'Takvim').dataCategory = 'Time'; }, alan); await bos(...measure('Geçen Yıl', 'CALCULATE([Ciro], SAMEPERIODLASTYEAR(Takvim[Gün]))'));
  await bos(md => { ek(md); T(md, 'Satış').measures.pop(); measure('Geçen Yıl', 'CALCULATE([Ciro], SAMEPERIODLASTYEAR(Takvim[Gün]), ALL(Takvim))')[0](md); }, alan);
  await bos(...measure('Büyük', 'CALCULATE([Ciro], FILTER(VALUES(Satış[ÜrünKodu]), [Ciro] > 100))')); await bos(...measure('Büyük', 'CALCULATE([Ciro], FILTER(Ürün, [Ciro] > 100))'));
  await bos(md => { T(md, 'Satış').columns.push(col('Marka')); T(md, 'Ürün').columns.push(col('Marka')); }, [sel('Column', 'Ürün', 'Marka')]);
  await bos(md => T(md, 'Satış').measures.push(m1('Pay', 'DIVIDE([Ciro], 3)', { formatString: '0%' })), [sel('Measure', 'Satış', 'Pay')]); await bos(md => T(md, 'Satış').measures.push(m1('Adet', 'SUM(Satış[Tutar]) * 2', { formatString: '' })), [sel('Measure', 'Satış', 'Adet')]);
  await bos(md => T(md, 'Satış').columns.push(col('Ocak', 'decimal'), col('Mart', 'decimal')));
});
const raporla = async (degis, gorseller, kok = {}, sayfa = {}) => {
  const b = base(); degis(b.model); const l = layout([sel('Measure', 'Satış', 'Ciro'), sel('Column', 'Takvim', 'Yıl'), sel('Column', 'Takvim', 'Ay'), sel('Column', 'Ürün', 'Ad')]);
  gorseller.forEach((g, i) => l.sections[0].visualContainers.push({ x: 0, y: 0, width: 9, height: 9, config: JSON.stringify({ name: 'y' + i, singleVisual: { visualType: g.tur, ...(g.ek || {}), prototypeQuery: { Select: g.alan || [] } } }) }));
  Object.assign(l, kok); Object.assign(l.sections[0], sayfa);
  return modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'model.bim': b, 'report.json': l }).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]));
};
const kod = H => H.map(f => f.code);
test('Kural deadSlicer: bağsız ve okunmayan tablonun dilimleyicisi; ölçü okuyorsa ya da kendi görseli varsa susar', async () => {
  const bagsiz = md => md.tables.push({ name: 'Senaryo', columns: [col('Seçim')], partitions: m('#table({}, {})') }), dilim = { tur: 'slicer', alan: [sel('Column', 'Senaryo', 'Seçim')] };
  assert.deepEqual(kod(await raporla(bagsiz, [dilim])), ['deadSlicer']);
  assert.deepEqual(kod(await raporla(md => { bagsiz(md); measure('S', 'IF(SELECTEDVALUE(Senaryo[Seçim]) = "a", [Ciro], 0)')[0](md); }, [dilim, { tur: 'card', alan: [sel('Measure', 'Satış', 'S')] }])), []);
  assert.deepEqual(kod(await raporla(bagsiz, [dilim, { tur: 'tableEx', alan: [sel('Column', 'Senaryo', 'Seçim')] }])), []);
});
test('Kural mapCategory: haritadaki şehir; türü yazılmışsa ya da haritada değilse susar', async () => {
  const s = o => md => T(md, 'Ürün').columns.push(col('Şehir', 'string', o)), h = tur => [{ tur, alan: [sel('Column', 'Ürün', 'Şehir')] }];
  assert.deepEqual(kod(await raporla(s({}), h('map'))), ['mapCategory']); assert.deepEqual(kod(await raporla(s({ dataCategory: 'City' }), h('map'))), []); assert.deepEqual(kod(await raporla(s({}), h('tableEx'))), []);
});
test('Kural unusedVisual, noData, popupPage: eski rapor biçimi', async () => {
  const ozel = 'ChicletSlicer1448559807354', bos = () => {};
  assert.deepEqual(kod(await raporla(bos, [], { publicCustomVisuals: [ozel] })), ['unusedVisual']); assert.deepEqual(kod(await raporla(bos, [{ tur: ozel }], { publicCustomVisuals: [ozel] })), []);
  assert.deepEqual(kod(await raporla(bos, [{ tur: 'tableEx', ek: { showAllRoles: ['Values'] } }])), ['emptyVisual', 'noData']);
  assert.deepEqual(kod(await raporla(bos, [], {}, { config: JSON.stringify({ type: 1, pageBinding: { type: 'Tooltip' } }) })), ['popupPage']); assert.deepEqual(kod(await raporla(bos, [], {}, { config: JSON.stringify({ visibility: 1, pageBinding: { type: 'Tooltip' } }) })), []);
});
test('Aynı üç kural yeni rapor biçiminde (PBIR); özel görsel definition/report.json’dan okunur', async () => {
  const oku = async (gor, sayfa, ana) => { const f = { 'M.SemanticModel/model.bim': base(), 'M.Report/definition.pbir': { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } }, 'M.Report/definition/report.json': ana, 'M.Report/definition/pages/pages.json': { pageOrder: ['p'] }, 'M.Report/definition/pages/p/page.json': { name: 'p', displayName: 'Özet', width: 1280, height: 720, ...sayfa }, 'M.Report/definition/pages/p/visuals/v/visual.json': { name: 'v', position: { x: 0, y: 0, width: 9, height: 9 }, visual: gor } };
    return kod(modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries(f).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]))).filter(c => ['unusedVisual', 'noData', 'popupPage'].includes(c)); };
  assert.deepEqual(await oku({ visualType: 'tableEx', query: { queryState: { Values: { projections: [], showAll: true } } } }, { pageBinding: { type: 'Drillthrough', name: 'b' } }, { publicCustomVisuals: ['Ozel123'] }), ['popupPage', 'noData', 'unusedVisual']);
  assert.deepEqual(await oku({ visualType: 'Ozel123', query: { queryState: { Values: { projections: [] } } } }, { visibility: 'HiddenInViewMode', pageBinding: { type: 'Drillthrough', name: 'b' } }, { publicCustomVisuals: ['Ozel123'] }), []);
});
test('Düzen önerileri en sonda: önceliği düşük kurallar asıl bulguların önüne geçmez', () => {
  const g = HEALTH_RULES.map(r => r[1]), ilk = g.indexOf('tidy'); assert.ok(ilk > 0 && g.slice(ilk).every(x => x === 'tidy'));
  assert.deepEqual(HEALTH_RULES.slice(ilk).map(r => r[0]), ['unusedVar', 'countRows', 'refStyle', 'unusedFunc', 'doubleCol', 'wrapper', 'plusZero', 'visibleKey', 'hiddenSpace', 'sameFormula', 'extCase', 'snowflake', 'emptyCalcGroup', 'noDesc', 'noAlt', 'manyPages', 'crowdedVisual', 'manyTopN', 'manyAdvanced', 'tallPage', 'ownColor', 'hiddenData', 'tabOrder', 'savedPage', 'savedPick', 'pageName', 'reportMeasure', 'fixedServer']);
});
test('Tarih tablosu olarak işaretli tablo okunur: başka tabloya bağlı takvimde tiFactDate susar (31 Aralık 2026)', async () => {
  const kur = isaret => md => { md.tables.push({ name: 'Dönem', columns: [key('Gün', 'dateTime')], partitions: m('#table({}, {})') }); md.relationships.push({ name: 'd', fromTable: 'Takvim', fromColumn: 'Gün', toTable: 'Dönem', toColumn: 'Gün' }); C(md, 'Takvim', 'Gün').isHidden = true; if (isaret) T(md, 'Takvim').dataCategory = 'Time'; measure('YBB', 'TOTALYTD([Ciro], Takvim[Gün])')[0](md); };
  const alan = [sel('Measure', 'Satış', 'YBB')];
  assert.deepEqual((await run(kur(false), alan)).codes, ['tiFactDate']); assert.deepEqual((await run(kur(true), alan)).codes, []);
});

// Dördüncü grup: önceki karşılaştırmada "sırada" ve "canlı veri ister" denen kurallar. Sayımlar PBIX'in kendi tablosundan ya da açık Desktop'tan gelir
const rolEkle = (tablo, filterExpression) => md => md.roles.push({ name: 'Bölge', modelPermission: 'read', tablePermissions: [{ name: tablo, filterExpression }] });
const DQ = q => [{ mode: 'directQuery', source: { type: 'm', expression: q } }];
test('Dördüncü grup, tanımdan anlaşılanlar: bulur ve en yakın komşusunda susar', async () => {
  const E = async (kod, degis, alan) => assert.deepEqual((await run(degis, alan)).codes, kod);
  const cok = md => { HITS.m2m[0](md); };
  await E(['m2m', 'm2mRls'], md => { cok(md); rolEkle('Ürün', 'Ürün[Kod] = 1')(md); }); await E(['m2m'], md => { cok(md); rolEkle('Takvim', 'Takvim[AyNo] = 1')(md); });
  await E(['rlsText'], rolEkle('Ürün', 'LOWER(Ürün[Ad]) = "a"')); await E([], rolEkle('Ürün', 'Ürün[Ad] = LOWER(USERPRINCIPALNAME())'));
  const [ek, alan] = measure('Geçen Yıl', 'CALCULATE([Ciro], SAMEPERIODLASTYEAR(Takvim[Gün]))');
  await E(['dqTime'], md => { ek(md); T(md, 'Takvim').partitions = DQ('#table({}, {})'); }, alan); await E([], ek, alan);
  await E(['dqNoAgg'], md => { T(md, 'Satış').partitions = DQ('let K = Kaynak in K'); }); await E([], md => { T(md, 'Ürün').partitions = DQ('#table({}, {})'); });
  const hes = n => [md => { for (let i = 0; i < n; i++) T(md, 'Satış').columns.push({ type: 'calculated', name: 'H' + i, dataType: 'decimal', summarizeBy: 'none', expression: 'Satış[Tutar] * ' + i }); }, Array.from({ length: n }, (_, i) => sel('Column', 'Satış', 'H' + i))];
  await E(['manyCalcCols'], ...hes(11)); await E([], ...hes(10));
  const alt = md => { T(md, 'Ürün').columns.push(key('GrupNo', 'int64')); md.tables.push({ name: 'Grup', columns: [col('No', 'int64'), col('GrupAdı')], partitions: m('#table({}, {})') }); md.relationships.push({ name: 'g', fromTable: 'Ürün', fromColumn: 'GrupNo', toTable: 'Grup', toColumn: 'No' }); };
  await E(['snowflake'], alt, [sel('Column', 'Grup', 'GrupAdı')]);
  const takvimsiz = md => { md.relationships.shift(); Object.assign(C(md, 'Takvim', 'Gün'), { dataType: 'string' }); };
  assert.ok((await run(takvimsiz, [sel('Column', 'Satış', 'Tarih')])).codes.includes('noCalendar')); assert.ok(!(await run(takvimsiz)).codes.includes('noCalendar'), 'tarih görselde değil'); await E([], () => {}, [sel('Column', 'Satış', 'Tarih')]);
  const grup = items => md => md.tables.push({ name: 'Hesap', calculationGroup: { calculationItems: items }, columns: [{ name: 'Ad', dataType: 'string', sourceColumn: 'Name' }], partitions: [{ source: { type: 'calculationGroup' } }] });
  assert.ok((await run(grup([]))).codes.includes('emptyCalcGroup')); assert.ok(!(await run(grup([{ name: 'a', expression: 'SELECTEDMEASURE()' }]))).codes.includes('emptyCalcGroup'));
});
test('Dördüncü grup, sayımdan anlaşılanlar: eşiğin iki yanı; sayım yoksa susar', async () => {
  const say = async (f, degis = () => {}) => { const { R } = await run(degis); f({ t: n => R.tables.find(t => t.name === n), c: (t, n) => R.nodes.find(x => x.kind === 'column' && x.table === t && x.name === n) }); return modelHealth(R); };
  const kodlar = async (...a) => (await say(...a)).map(f => f.code);
  assert.deepEqual(await kodlar(() => {}), []);
  const H = await say(({ t }) => { t('Ürün').missingKeys = 1; }); assert.deepEqual(healthItems(makeT('tr'), H[0]), ['Ürün (bağlanan: Satış)']); assert.equal(H[0].code, 'missingKey');
  const iki = md => { md.relationships[1].crossFilteringBehavior = 'bothDirections'; };
  assert.deepEqual(await kodlar(({ c }) => { c('Satış', 'ÜrünKodu').distinct = 100001; }, iki), ['bidi', 'bidiLarge']); assert.deepEqual(await kodlar(({ c }) => { c('Satış', 'ÜrünKodu').distinct = 100000; }, iki), ['bidi']);
  assert.deepEqual(await kodlar(({ c }) => Object.assign(c('Ürün', 'Ad'), { distinct: 200000, size: 200000 * 101 })), ['longText']); assert.deepEqual(await kodlar(({ c }) => Object.assign(c('Ürün', 'Ad'), { distinct: 200000, size: 200000 * 60 })), []);
  assert.deepEqual(await kodlar(({ c }) => { c('Satış', 'Tarih').distinct = 20001; }), ['dateAndTime']); assert.deepEqual(await kodlar(({ c }) => { c('Satış', 'Tarih').distinct = 11000; }), []);
  const B = await say(({ t }) => { t('Satış').rows = 25000001; }); assert.deepEqual(B.map(f => f.code), ['bigTable']); assert.deepEqual(healthItems(makeT('tr'), B[0]), ['Satış: 25.000.001 satır']); assert.deepEqual(healthItems(makeT('en'), B[0]), ['Satış: 25,000,001 rows']);
  assert.deepEqual(await kodlar(({ t }) => { t('Satış').rows = 25000001; t('Satış').refresh = 'x'; }), [], 'artımlı yenileme var');
  const metin = md => { C(md, 'Satış', 'ÜrünKodu').dataType = 'string'; C(md, 'Ürün', 'Kod').dataType = 'string'; };
  assert.deepEqual(await kodlar(({ c }) => { c('Ürün', 'Kod').distinct = 10001; }, metin), ['textKey']); assert.deepEqual(await kodlar(() => {}, metin), []);
  const oto = md => { md.tables.push({ name: 'LocalDateTable_1', columns: [col('Date', 'dateTime')], partitions: [{ source: { type: 'calculated', expression: 'CALENDAR(1,2)' } }] }); md.relationships.push({ name: 'z', fromTable: 'Takvim', fromColumn: 'Gün', toTable: 'LocalDateTable_1', toColumn: 'Date' }); };
  assert.deepEqual(await kodlar(({ t }) => { t('LocalDateTable_1').rows = 369260; }, oto), ['autoDate', 'wildDate']); assert.deepEqual(await kodlar(({ t }) => { t('LocalDateTable_1').rows = 7300; }, oto), ['autoDate']);
});

// Dördüncü grup (1 Ocak 2027): başka bir denetim aracının açık örnek modellerinde çıkıp bizde olmayan Power Query riskleri
const sorgu = async (src, ad = 'Satış') => (await run(md => { if (ad === 'Satış') T(md, 'Satış').partitions = m(src); else md.expressions.push({ name: ad, kind: 'm', expression: src }); })).codes;
test('Power Query: yanlış satırı tutan, sınırı iki kez alan ve sabit tarihte duran sorgu', async () => {
  const L = (...x) => `let\n  K = Kaynak,\n  ${x.join(',\n  ')}\nin\n  Son`, S = 'Table.Sort(K, {{"Tarih", Order.Descending}})';
  const D = [
    ['sortDistinct', L(`Sıra = ${S}`, 'Son = Table.Distinct(Sıra, {"Kod"})')], ['sortDistinct', L(`#"Sorted Rows" = ${S}`, 'T = Table.TransformColumnTypes(#"Sorted Rows", {{"Tarih", type date}})', 'Son = Table.Distinct(T, {"Kod"})')], ['sortDistinct', L(`Son = Table.Distinct(${S}, "Kod")`)],
    ['', L(`Sıra = Table.Buffer(${S})`, 'Son = Table.Distinct(Sıra, {"Kod"})')], ['', L(`Sıra = ${S}`, 'Son = Table.Distinct(Sıra)')], ['', L('Son = Table.Distinct(K, {"Kod"})')], ['', L(`Sıra = ${S}`, 'G = Table.Group(Sıra, {"Kod"}, {})', 'Son = Table.Distinct(G, {"Kod"})')], ['', L('Son = Table.Distinct(Son, {"Kod"})')],
    ['refreshRange', L('Son = Table.SelectRows(K, each [Tarih] >= RangeStart and [Tarih] <= RangeEnd)')], ['refreshRange', L('Son = Table.SelectRows(K, each RangeStart < [Tarih] and RangeEnd > [Tarih])')],
    ['', L('Son = Table.SelectRows(K, each [Tarih] >= RangeStart and [Tarih] < RangeEnd)')], ['', L('Son = Table.SelectRows(K, each [Tarih] > RangeStart and [Tarih] <= RangeEnd)')], ['', L('Son = Table.SelectRows(K, each [Gün] >= Gun(RangeStart) and [Gün] < Gun(RangeEnd))')], ['', L('RangeEnd = #date(2099, 1, 1)', 'Son = Table.SelectRows(K, each [Tarih] >= RangeStart and [Tarih] <= RangeEnd)')],
    ['fixedDate', L('Son = Table.SelectRows(K, each [Tarih] <= #date(2025, 12, 31))')], ['fixedDate', L('Son = Table.SelectRows(K, each #datetime(2025, 1, 1, 0, 0, 0) > [Tarih])')],
    ['', L('Son = Table.SelectRows(K, each not ([Tarih] < #date(2020, 1, 1)))')], ['', L('Son = Table.SelectRows(K, each [Tarih] >= #date(2020, 1, 1))')], ['', L('Son = Table.SelectRows(K, each [Tarih] < #date(2099, 12, 31))')], ['', L('Son = Table.AddColumn(K, "x", each [Tarih] < #date(2025, 1, 1))')]];
  for (const [k, src] of D) assert.deepEqual((await sorgu(src)).filter(c => /^(sortDistinct|refreshRange|fixedDate)$/.test(c)), k ? [k] : [], src);
});
test('Power Query: gizli bilgi, hizmette yenilenmeyen kaynak, eski Excel, uzantı süzgeci, sürücü harfi', async () => {
  const YENI = /^(mSecret|dynSource|scriptQuery|oldExcel|extCase|localPath)$/, D = [
    ['mSecret', 'Web.Contents("https://a.ornek.com/x", [Headers = [Authorization = "Bearer ornek-anahtar-0001"]])'], ['mSecret', 'Web.Contents("https://a.ornek.com/x?api_key=ornekanahtar0001")'], ['mSecret', '"ornek-anahtar-0001" meta [IsParameterQuery=true, Type="Text"]', 'ApiAnahtarı'],
    ['mSecret', 'Odbc.DataSource("dsn=Stok;uid=rapor;pwd=Yaz2024!", [HierarchicalNavigation=true])'], ['mSecret', 'Web.Contents("https://a.ornek.com/x", [Headers = [#"x-api-key" = "***"]])'],
    ['', 'Table.FromRows(Json.Document(Binary.Decompress(Binary.FromText("i45WMlTSUTJUitWJVjICsoyALGMgyxjIMgGyTJRiYwE=", BinaryEncoding.Base64), Compression.Deflate)))'], ['', 'Sql.Database("ra6uvi3ttf5e5kzvtpixiyxumu-5pgdmplbuqqu5iuftzacs77jay.ornek.com", "depo")'],
    ['', 'Web.Contents("https://a.ornek.com/x", [Headers = [Authorization = "Bearer " & Anahtar]])'], ['', '#table(type table [#"Service Key" = Int64.Type, Token = text], {{1, "a"}})'], ['', 'Kaynak{[Key="GetGroups"]}[Data]'], ['', '"" meta [IsParameterQuery=true, Type="Text"]', 'ApiAnahtarı'],
    ['dynSource', 'let K = Kaynak, S = Table.AddColumn(K, "B", each Web.Contents([adres])) in S'], ['dynSource', '(sayfa as text) => Json.Document(Web.Contents("https://a.ornek.com/" & sayfa))', 'SayfaAl'],
    ['', '(sayfa as text) => Json.Document(Web.Contents("https://a.ornek.com", [RelativePath = sayfa]))', 'SayfaAl'], ['', 'Json.Document(Web.Contents("https://a.ornek.com/" & Kaynak))'],
    ['scriptQuery', 'Python.Execute("dataset = 1", [dataset = Kaynak])'], ['oldExcel', 'Excel.Workbook(Web.Contents("https://a.ornek.com/Butce.xls"), null, true)'], ['', 'Excel.Workbook(Web.Contents("https://a.ornek.com/Butce.xlsx"), null, true)'],
    ['extCase', 'Table.SelectRows(Kaynak, each [Extension] = ".csv")'], ['', 'Table.SelectRows(Kaynak, each Text.Lower([Extension]) = ".csv")'], ['localPath', 'Csv.Document(File.Contents("D:\\Veri\\satis.csv"))'], ['', 'Csv.Document(File.Contents("\\\\sunucu\\ortak\\satis.csv"))'], ['', 'Kaynak /* "C:\\\\x" */']];
  for (const [k, src, ad] of D) assert.deepEqual((await sorgu(src, ad)).filter(c => YENI.test(c)), k ? [k] : [], src);
});
test('Aynı formüllü ölçüler sağlıkta da çıkar; rapor yüklenmemişken ay adı sıralaması söylenir', async () => {
  const cift = o => md => { T(md, 'Satış').measures.push(m1('Ciro 2', 'SUM( Satış[Tutar] )', o)); };
  const f = (await run(cift())).H.find(x => x.code === 'sameFormula'); assert.deepEqual(f.items, ['Ciro = Ciro 2']); assert.ok(!(await run(cift({ formatString: '0%' }))).codes.includes('sameFormula'));
  const b = { model: { tables: [{ name: 'Takvim', columns: [col('Ay'), col('AyNo', 'int64')], partitions: m('#table({}, {})') }] } };
  const R = analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: [{ path: 'model.bim', read: async () => enc(b) }] })]).projects[0]); assert.deepEqual(modelHealth(R).find(x => x.code === 'monthSort').items, ['Takvim[Ay]']);
  for (const d of ['tr', 'en']) for (const [c] of HEALTH_RULES) for (const k of ['', '.why']) assert.ok(!/^hl\./.test(makeT(d)(`hl.${c}${k}`)), c + d);
});
