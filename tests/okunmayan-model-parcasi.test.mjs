// Zor veri turu (27 Aralık 2026), ortak kural K5: modelin okunmayan bir parçası "kullanılmıyor" sonucu doğurmaz.
//   olcu-elegi-01: tablonun defaultDetailRowsDefinition ifadesi (TMDL, model.bim, PBIX) okunmuyordu
//   olcu-elegi-02: bölümün dataCoverageDefinition ifadesi okunmuyordu
//   olcu-elegi-05: relationships.tmdl dışındaki dosyada tanımlı ilişki okunmuyordu
//   olcu-elegi-D1: "nesne başına dosya" TMDL düzeninde (ref table …) ayrı dosyadaki ölçü, sütun, bölüm, işlev okunmuyordu
//   Genel güvence: aracın tanımadığı nesne ya da ifade varsa hiçbir öğe aday olmaz, uyarı çıkar, temiz kopya hiçbir şey silmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, CANDIDATE, modelFromBim, modelFromTmdl } from '../web/js/core.js';
import { modelFromMetadata } from '../web/js/pbix.js';
import { cleanupPlan, buildCleanFiles, verifyCopy } from '../web/js/clean.js';
import { makeT, reasonText, noteText } from '../web/js/i18n.js';
import { sampleEntries } from '../web/js/sample.js';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (path, data) => ({ path, read: async () => enc(data) });
const meas = (n, e = 'S') => ({ Measure: { Expression: { SourceRef: { Entity: e } }, Property: n } });
const card = (n, e) => ({ name: 'v1', visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: meas(n, e) }] } } } } });
const P = 'R.Report/definition/pages/p1/';
const report = (n = 'Ana', e = 'S') => [entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry(P + 'page.json', { name: 'p1', displayName: 'Sayfa' }), entry(P + 'visuals/v1/visual.json', card(n, e))];
const D = 'M.SemanticModel/definition/';
const load = async entries => { const g = await extractGroup({ label: 'r', kind: 'zip', entries }); return analyze(buildProjects([g]).projects[0]); };
const tmdl = (files, rep) => load([...Object.entries(files).map(([p, t]) => entry(D + p, t)), ...(rep || report())]);
const bim = (model, rep) => load([entry('M.SemanticModel/model.bim', { model }), ...(rep || report())]);
const st = (r, label) => { const n = r.items.find(x => (x.kind === 'column' ? `${x.table}[${x.name}]` : x.name) === label); assert.ok(n, label + ' modelde yok'); return n; };
const candidates = r => [...r.items, ...r.tableItems].filter(n => CANDIDATE(n.status)).map(n => n.name).sort();
const pick = (r, ...labels) => labels.map(l => ({ kind: 'node', id: st(r, l).id }));
const kept = (r, ...labels) => labels.forEach(l => assert.ok(['used', 'indirect'].includes(st(r, l).status), `${l}: ${st(r, l).status}`));
const bothLangs = (r, node, noteCode) => {
  for (const lang of ['tr', 'en']) {
    const t = makeT(lang), txt = reasonText(t, node.reason);
    assert.ok(txt && !/^r\.|undefined|\{/.test(txt), lang + ' neden: ' + txt);
    if (noteCode) { const nt = noteText(t, r.notes.find(n => n.code === noteCode)); assert.ok(nt.title && !/^n\./.test(nt.title) && nt.text && !/\{\w+\}/.test(nt.text), lang + ' not: ' + JSON.stringify(nt)); }
  }
};

/* ---------------------------------------------------------------- olcu-elegi-01 */

const S1_TMDL = `table S
	defaultDetailRowsDefinition =
			SELECTCOLUMNS ( S, "a", S[YalnizDetay], "b", S[HesapDetay], "c", [OlcuDetay] )

	measure Ana = SUM ( S[Tutar] )

	measure OlcuDetay = 1

	measure Bos = 2

	column Tutar
		dataType: double
		sourceColumn: Tutar

	column YalnizDetay
		dataType: string
		sourceColumn: YalnizDetay

	column HesapDetay = S[Tutar] * 2
		dataType: double

	column HesapBos = S[Tutar] * 3
		dataType: double

	partition S = m
		mode: import
		source =
				let x = 1 in x
`;
const S1_BIM = { tables: [{ name: 'S', defaultDetailRowsDefinition: { expression: 'SELECTCOLUMNS ( S, "a", S[YalnizDetay], "b", S[HesapDetay], "c", [OlcuDetay] )' },
  columns: [{ name: 'Tutar', sourceColumn: 'Tutar' }, { name: 'YalnizDetay', sourceColumn: 'YalnizDetay' }, { name: 'HesapDetay', type: 'calculated', expression: 'S[Tutar] * 2' }, { name: 'HesapBos', type: 'calculated', expression: 'S[Tutar] * 3' }],
  measures: [{ name: 'Ana', expression: 'SUM ( S[Tutar] )' }, { name: 'OlcuDetay', expression: '1' }, { name: 'Bos', expression: '2' }],
  partitions: [{ name: 'S', source: { type: 'm', expression: 'let x = 1 in x' } }] }] };

const check01 = async (r, name) => {
  kept(r, 'S[YalnizDetay]', 'S[HesapDetay]', 'OlcuDetay');
  assert.deepEqual(candidates(r), ['Bos', 'HesapBos'], name + ': yalnız hiçbir yerde geçmeyen ikisi aday');
  assert.equal(st(r, 'OlcuDetay').reason.code, 'structural'); assert.equal(st(r, 'OlcuDetay').reason.what, 'detailRows');
  bothLangs(r, st(r, 'OlcuDetay'));
  assert.ok(!r.notes.some(n => n.code === 'modelPartUnreadable'), name + ': tanınan ifade uyarı doğurmaz');
  // Temiz kopya: kullanıcı elle seçse bile ayrıntı ifadesinin kullandığı ölçü ve hesaplanmış sütun silinmez
  const plan = cleanupPlan(r, pick(r, 'OlcuDetay', 'S[HesapDetay]', 'Bos', 'S[HesapBos]'));
  assert.deepEqual(plan.removed.sort(), ['S[Bos]', 'S[HesapBos]']);
  assert.deepEqual(plan.skipped.map(s => [s.label, s.code, s.detail]).sort(), [['S[HesapDetay]', 'structural', 'detailRows'], ['S[OlcuDetay]', 'structural', 'detailRows']]);
  const out = await buildCleanFiles(r, plan.rm), text = new TextDecoder().decode([...out.changed.values()][0]);
  assert.match(text, /OlcuDetay/); assert.match(text, /HesapDetay/); assert.doesNotMatch(text, /HesapBos/);
  const v = await verifyCopy(r, r.source.group, out, plan); assert.ok(v.ok, JSON.stringify(v.checks.filter(c => !c.ok)));
};
test('01 TMDL: tablonun defaultDetailRowsDefinition ifadesindeki sütun ve ölçü kullanılıyor sayılır, temiz kopya silmez', async () => check01(await tmdl({ 'tables/S.tmdl': S1_TMDL }), 'tmdl'));
test('01 model.bim: tablonun defaultDetailRowsDefinition ifadesindeki sütun ve ölçü kullanılıyor sayılır, temiz kopya silmez', async () => check01(await bim(S1_BIM), 'bim'));

const fakeDb = t => ({ has: n => n in t, rows: n => t[n] });
const PBIX = extra => ({
  Table: [{ ID: 1, Name: 'S', DefaultDetailRowsDefinitionID: 70 }],
  Column: [{ ID: 10, TableID: 1, ExplicitName: 'Tutar', Type: 1, SourceColumn: 'Tutar' }, { ID: 11, TableID: 1, ExplicitName: 'YalnizDetay', Type: 1, SourceColumn: 'YalnizDetay' }, { ID: 12, TableID: 1, ExplicitName: 'Yil', Type: 1, SourceColumn: 'Yil' },
    { ID: 13, TableID: 1, ExplicitName: 'Bos', Type: 1, SourceColumn: 'Bos' }],
  Measure: [{ ID: 20, TableID: 1, Name: 'Ana', Expression: 'SUM ( S[Tutar] )', DetailRowsDefinitionID: 71 }, { ID: 21, TableID: 1, Name: 'OlcuDetay', Expression: '1' }, { ID: 22, TableID: 1, Name: 'OlcuBos', Expression: '2' }],
  DetailRowsDefinition: [{ ID: 70, ObjectID: 1, Expression: 'SELECTCOLUMNS ( S, "a", S[YalnizDetay], "c", [OlcuDetay] )' }, { ID: 71, ObjectID: 20, Expression: 'S' }],
  Partition: [{ ID: 30, TableID: 1, Name: 'Soguk', Type: 4, Mode: 1, QueryDefinition: 'let y = 1 in y', DataCoverageDefinitionID: 80 }],
  DataCoverageDefinition: [{ ID: 80, PartitionID: 30, Expression: 'S[Yil] IN { 2025, 2026 }' }],
  ...extra
});
const pbixRes = extra => analyze({ id: 'p', label: 'p', model: modelFromMetadata(fakeDb(PBIX(extra))), reports: [{ name: 'R', refs: [{ type: 'measure', table: 'S', name: 'Ana', report: 'R', page: 'p', visual: { id: 'v' }, kind: 'field', state: 'visible' }], ext: [], pages: 1, visuals: 1, unread: [] }], notes: [] });
test('01/02 PBIX meta verisi: tablo ayrıntı ifadesi ve bölüm kapsam ifadesi okunur', () => {
  const r = pbixRes();
  kept(r, 'S[YalnizDetay]', 'OlcuDetay', 'S[Yil]');
  assert.deepEqual(candidates(r), ['Bos', 'OlcuBos']);
  assert.ok(!r.notes.some(n => n.code === 'modelPartUnreadable'));
});
test('Genel güvence, PBIX: sahibi tanınmayan ifade satırı varken hiçbir öğe aday olmaz', () => {
  const r = pbixRes({ DetailRowsDefinition: [...PBIX().DetailRowsDefinition, { ID: 72, ObjectID: 99, Expression: 'S[Bos]' }] });
  assert.deepEqual(candidates(r), []); assert.equal(st(r, 'OlcuBos').status, 'review');
  assert.ok(r.notes.some(n => n.code === 'modelPartUnreadable' && n.err));
});

/* ---------------------------------------------------------------- olcu-elegi-02 */

const S2_TMDL = `table S

	measure Ana = SUM ( S[Tutar] )

	column Tutar
		dataType: double
		sourceColumn: Tutar

	column Yil
		dataType: int64
		sourceColumn: Yil

	column Bos
		dataType: int64
		sourceColumn: Bos

	partition Sicak = m
		mode: import
		source =
				let x = 1 in x

	partition Soguk = m
		mode: directQuery
		dataCoverageDefinition = S[Yil] IN { 2025, 2026 }
		source =
				let y = 1 in y
`;
const check02 = (r, name) => {
  kept(r, 'S[Yil]'); assert.deepEqual(candidates(r), ['Bos'], name);
  assert.equal(st(r, 'S[Yil]').reason.what, 'coverage'); bothLangs(r, st(r, 'S[Yil]'));
  assert.ok(!r.notes.some(n => n.code === 'modelPartUnreadable'));
};
test('02 TMDL: bölümün dataCoverageDefinition ifadesindeki sütun kullanılıyor sayılır', async () => {
  check02(await tmdl({ 'tables/S.tmdl': S2_TMDL }), 'tmdl');
  // İfade source satırından sonra ve çok satırlı yazılsa da okunur
  check02(await tmdl({ 'tables/S.tmdl': S2_TMDL.replace('\t\tdataCoverageDefinition = S[Yil] IN { 2025, 2026 }\n', '') + '\t\tdataCoverageDefinition =\n\t\t\t\tS[Yil] IN { 2025, 2026 }\n' }), 'tmdl, sonda');
});
test('02 model.bim: bölümün dataCoverageDefinition ifadesindeki sütun kullanılıyor sayılır', async () => {
  check02(await bim({ tables: [{ name: 'S', columns: ['Tutar', 'Yil', 'Bos'].map(n => ({ name: n, sourceColumn: n })), measures: [{ name: 'Ana', expression: 'SUM ( S[Tutar] )' }],
    partitions: [{ name: 'Sicak', mode: 'import', source: { type: 'm', expression: 'let x = 1 in x' } }, { name: 'Soguk', mode: 'directQuery', dataCoverageDefinition: { expression: 'S[Yil] IN { 2025, 2026 }' }, source: { type: 'm', expression: 'let y = 1 in y' } }] }] }), 'bim');
});

/* ---------------------------------------------------------------- olcu-elegi-05 */

const tbl = (name, extra = '') => `table ${name}\n${extra}\n\tcolumn Anahtar\n\t\tdataType: int64\n\t\tsourceColumn: Anahtar\n\n\tcolumn Bos\n\t\tdataType: int64\n\t\tsourceColumn: Bos\n\n\tpartition ${name} = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\tlet x = 1 in x\n`;
const REL = 'relationship r1\n\tfromColumn: S.Anahtar\n\ttoColumn: U.Anahtar\n';
const S5 = { 'tables/S.tmdl': tbl('S', '\n\tmeasure Ana = COUNTROWS ( S )\n'), 'tables/U.tmdl': tbl('U') };
const check05 = (r, name) => {
  assert.equal(r.relationships.length, 1, name + ': ilişki okundu');
  for (const c of ['S[Anahtar]', 'U[Anahtar]']) { assert.equal(st(r, c).status, 'indirect', name + ' ' + c); assert.equal(st(r, c).reason.what, 'relationship'); }
  assert.ok(!r.notes.some(n => n.code === 'modelPartUnreadable'));
};
test('05: ilişki relationships.tmdl, model.tmdl ya da relationships/<kimlik>.tmdl içinde olsa da okunur', async () => {
  check05(await tmdl({ ...S5, 'model.tmdl': 'model Model\n\tculture: tr-TR\n\nref table S\nref table U\n', 'relationships.tmdl': REL }), 'olağan');
  check05(await tmdl({ ...S5, 'model.tmdl': 'model Model\n\tculture: tr-TR\n\n' + REL + '\nref table S\nref table U\n' }), 'model.tmdl');
  check05(await tmdl({ ...S5, 'model.tmdl': 'model Model\n\tculture: tr-TR\n\nref table S\nref table U\n', 'relationships/r1.tmdl': REL }), 'alt klasör');
});

/* ---------------------------------------------------------------- olcu-elegi-D1 */

const P0 = { 'model.tmdl': 'model Model\n\tculture: en-US\n\nref table Sales\n',
  'tables/Sales.tmdl': "table Sales\n\tlineageTag: a1\n\n\tmeasure 'Total Amount' = SUM(Sales[Amount])\n\t\tformatString: #,0.00\n\n\tmeasure Bos = 1\n\n\tcolumn Amount\n\t\tdataType: double\n\t\tsourceColumn: Amount\n\n\tcolumn Cost\n\t\tdataType: double\n\t\tsourceColumn: Cost\n\n\tcolumn Ek = Sales[Amount] + 1\n\t\tdataType: double\n\n\tpartition Sales = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\tlet x = 1 in x\n",
  'functions.tmdl': 'function Marj = () => SUM(Sales[Cost])\n' };
const P2 = { 'model.tmdl': P0['model.tmdl'], 'tables/Sales.tmdl': 'table Sales\n\tlineageTag: a1\n',
  'tables/Sales/measures/Total Amount.tmdl': "ref table Sales\n\n\tmeasure 'Total Amount' = SUM(Sales[Amount])\n\t\tformatString: #,0.00\n",
  'tables/Sales/measures/Bos.tmdl': 'ref table Sales\n\n\tmeasure Bos = 1\n',
  'tables/Sales/columns/Amount.tmdl': 'ref table Sales\n\n\tcolumn Amount\n\t\tdataType: double\n\t\tsourceColumn: Amount\n',
  'tables/Sales/columns/Cost.tmdl': 'ref table Sales\n\n\tcolumn Cost\n\t\tdataType: double\n\t\tsourceColumn: Cost\n',
  'tables/Sales/columns/Ek.tmdl': 'ref table Sales\n\n\tcolumn Ek = Sales[Amount] + 1\n\t\tdataType: double\n',
  'tables/Sales/partitions/Sales.tmdl': 'ref table Sales\n\n\tpartition Sales = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\tlet x = 1 in x\n',
  'functions/Marj.tmdl': 'function Marj = () => SUM(Sales[Cost])\n' };
const rep1 = () => report('Total Amount', 'Sales');
const shape = r => ({ items: r.items.map(n => `${n.kind}:${n.table}[${n.name}]=${n.status}`).sort(), tables: r.tableItems.map(t => `${t.name}=${t.status}`), missing: r.missing.length });
test('D1: "nesne başına dosya" TMDL düzeni olağan düzenle aynı sonucu verir', async () => {
  const a = await tmdl(P0, rep1()), b = await tmdl(P2, rep1());
  assert.deepEqual(shape(a), { items: ['column:Sales[Amount]=indirect', 'column:Sales[Cost]=indirect', 'column:Sales[Ek]=unused', 'measure:Sales[Bos]=unused', 'measure:Sales[Total Amount]=used'], tables: ['Sales=used'], missing: 0 });
  assert.deepEqual(shape(b), shape(a));
  assert.equal(st(b, 'Sales[Cost]').reason.what, 'function');
  assert.equal(b.tables.find(t => t.name === 'Sales').queries.length, 1, 'ayrı dosyadaki bölüm okundu');
  assert.ok(!b.notes.some(n => n.code === 'modelPartUnreadable'));
});
test('D1: dağınık düzende temiz kopya hiçbir şey silmez ve nedenini söyler (olağan düzende siler)', async () => {
  const a = await tmdl(P0, rep1()), pa = cleanupPlan(a, pick(a, 'Bos', 'Sales[Ek]'));
  assert.deepEqual(pa.removed.sort(), ['Sales[Bos]', 'Sales[Ek]']);
  const b = await tmdl(P2, rep1()), pb = cleanupPlan(b, pick(b, 'Bos', 'Sales[Ek]'));
  assert.deepEqual(pb.removed, []); assert.deepEqual(pb.skipped.map(s => s.code), ['splitLayout', 'splitLayout']);
  assert.equal(pb.rm.measures.size + pb.rm.columns.size + pb.rm.tables.size, 0);
  const note = b.notes.find(n => n.code === 'splitLayout'); assert.ok(note);
  for (const lang of ['tr', 'en']) { const t = makeT(lang), nt = noteText(t, note); assert.ok(nt.title && !/^n\./.test(nt.title) && nt.text, lang); assert.ok(!/^sk\./.test(t('sk.splitLayout')), lang); }
});

/* ---------------------------------------------------------------- Genel güvence (K5) */

const checkUnread = (r, name, where) => {
  assert.deepEqual(candidates(r), [], name + ': okunamayan parça varken aday yok');
  const bos = st(r, 'Bos'); assert.equal(bos.status, 'review'); assert.equal(bos.reason.code, 'modelPartUnread');
  const note = r.notes.find(n => n.code === 'modelPartUnreadable'); assert.ok(note && note.err, name + ': uyarı var');
  assert.match(note.args.name, where); bothLangs(r, bos, 'modelPartUnreadable');
  const plan = cleanupPlan(r, pick(r, 'Bos', 'S[HesapBos]'));
  assert.deepEqual(plan.removed, [], name + ': temiz kopya silmez'); assert.deepEqual([...new Set(plan.skipped.map(s => s.code))], ['modelUnread']);
  for (const lang of ['tr', 'en']) assert.ok(!/^sk\./.test(makeT(lang)('sk.modelUnread')), lang);
};
test('Genel güvence, TMDL: tanınmayan ifade özelliği (tablo, sütun, bölüm) ve tanınmayan nesne türü', async () => {
  const plain = S1_TMDL.replace(/\tdefaultDetailRowsDefinition =\n.*\n/, '');
  assert.deepEqual(candidates(await tmdl({ 'tables/S.tmdl': plain })), ['Bos', 'HesapBos', 'HesapDetay', 'OlcuDetay', 'YalnizDetay'], 'denetim: sorunsuz modelde adaylar çıkar');
  checkUnread(await tmdl({ 'tables/S.tmdl': plain.replace('table S\n', 'table S\n\tyeniTanim =\n\t\t\tS[YalnizDetay]\n') }), 'tablo ifadesi', /S\.tmdl.*yeniTanim/);
  checkUnread(await tmdl({ 'tables/S.tmdl': plain.replace('\t\tmode: import\n', '\t\tmode: import\n\t\tyeniKapsam = S[YalnizDetay] > 0\n') }), 'bölüm ifadesi', /yeniKapsam/);
  checkUnread(await tmdl({ 'tables/S.tmdl': plain.replace('\t\tsourceColumn: YalnizDetay\n', '\t\tsourceColumn: YalnizDetay\n\t\tyeniKural = S[Tutar] > 0\n') }), 'sütun ifadesi', /yeniKural/);
  checkUnread(await tmdl({ 'tables/S.tmdl': plain.replace('\n\tpartition', '\n\tyeniNesne X = S[YalnizDetay]\n\n\tpartition') }), 'tablo altı nesne', /yeniNesne/);
  checkUnread(await tmdl({ 'tables/S.tmdl': plain, 'yeni/x.tmdl': 'yeniNesne X = S[YalnizDetay]\n' }), 'üst düzey nesne', /x\.tmdl.*yeniNesne/);
  checkUnread(await tmdl({ 'tables/S.tmdl': plain, 'betik.tmdl': 'createOrReplace\n\n\ttable Z\n\n\t\tmeasure Zm = [OlcuDetay]\n' }), 'TMDL betiği', /betik\.tmdl.*createOrReplace/);
});
test('Genel güvence, model.bim: tanınmayan yerde ifade varsa hiçbir öğe aday olmaz', async () => {
  const plain = () => { const m = structuredClone(S1_BIM); delete m.tables[0].defaultDetailRowsDefinition; return m; };
  assert.deepEqual(candidates(await bim(plain())), ['Bos', 'HesapBos', 'HesapDetay', 'OlcuDetay', 'YalnizDetay']);
  let m = plain(); m.tables[0].yeniDefinition = { expression: 'S[YalnizDetay]' }; checkUnread(await bim(m), 'tablo', /tables\.yeniDefinition/);
  m = plain(); m.tables[0].partitions[0].yeniExpression = 'S[YalnizDetay]'; checkUnread(await bim(m), 'bölüm', /tables\.partitions\.yeniExpression/);
  m = plain(); m.yeniNesneler = [{ name: 'x', expression: 'S[YalnizDetay]' }]; checkUnread(await bim(m), 'model', /yeniNesneler\.expression/);
  m = plain(); m.expressions = [{ name: 'x', kind: 'dax', expression: 'S[YalnizDetay]' }]; checkUnread(await bim(m), 'DAX türünde adlı ifade', /expressions/);
});
test('Genel güvence: olağan modellerde (örnek dosya, iki dil) yanlış alarm yok', async () => {
  for (const lang of ['tr', 'en']) {
    const g = await extractGroup({ label: 'ornek', kind: 'zip', entries: sampleEntries(lang) });
    for (const p of buildProjects([g]).projects) { const r = analyze(p); assert.ok(!r.notes.some(n => /modelPartUnreadable|splitLayout/.test(n.code)), lang); assert.ok(candidates(r).length > 0, lang + ': adaylar duruyor'); }
  }
  const tam = { model: { tables: [{ name: 'T', defaultDetailRowsDefinition: { expression: 'T' }, refreshPolicy: { sourceExpression: 'let a = 1 in a', pollingExpression: 'let b = 1 in b' }, columns: [{ name: 'c', type: 'calculated', expression: '1' }],
    measures: [{ name: 'm', expression: '1', formatStringDefinition: { expression: '"0"' }, detailRowsDefinition: { expression: 'T' }, kpi: { targetExpression: '1', statusExpression: '1', trendExpression: '1' } }],
    partitions: [{ name: 'p', dataCoverageDefinition: { expression: 'TRUE()' }, source: { type: 'm', expression: 'let a = 1 in a' } }],
    calculationGroup: { noSelectionExpression: { expression: '1', formatStringDefinition: { expression: '"0"' } }, multipleOrEmptySelectionExpression: { expression: '1' }, calculationItems: [{ name: 'i', expression: 'SELECTEDMEASURE()', formatStringDefinition: { expression: '"0"' } }] } }],
    expressions: [{ name: 'e', kind: 'm', expression: '1' }], roles: [{ name: 'r', tablePermissions: [{ name: 'T', filterExpression: 'TRUE()' }] }], functions: [{ name: 'f', expression: '() => 1' }],
    annotations: [{ name: 'a', value: 'x' }], cultures: [{ name: 'tr-TR', linguisticMetadata: { content: { Entities: { e: { Definition: { Binding: { ConceptualEntity: 'T' } } } } } } }] } };
  assert.deepEqual(modelFromBim(tam).unread, [], 'bilinen bütün ifade yerleri tanınır');
  assert.deepEqual(modelFromTmdl([{ path: 'definition/tables/S.tmdl', text: S1_TMDL }, { path: 'definition/database.tmdl', text: 'database X\n\tcompatibilityLevel: 1600\n' }, { path: 'definition/model.tmdl', text: 'model Model\n\tculture: tr-TR\n\nannotation PBI_QueryOrder = ["S"]\n\nqueryGroup G\n\nref table S\nref cultureInfo tr-TR\n' }]).unread, []);
});
