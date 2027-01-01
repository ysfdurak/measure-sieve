// Hazır Best Practice Analyzer kural dosyası: ifade doğru yorumlanır, bilinmeyen özellik "temiz" sayılmaz, kod çalışmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { extractGroup, buildProjects, analyze, modelFromBim, modelFromTmdl, ruleFileNames } from '../web/js/core.js';
import { readBpaRules, runBpa, bpaList } from '../web/js/bpa.js'; import { parseSettings, mergeSettings, settingsText, checkedHealth, skipText, problemNote } from '../web/js/settings.js';
import { healthHtml } from '../web/js/docview.js'; import { makeT, noteText } from '../web/js/i18n.js'; import { analyzePaths, stampOf } from '../mcp/files.mjs';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s)), CLI = fileURLToPath(new URL('../mcp/cli.mjs', import.meta.url));
const kolon = (name, dataType, o) => ({ name, dataType, sourceColumn: name, ...o }), m = (name, expression, o) => ({ name, expression, ...o });
const BIM = { model: { culture: 'tr-TR', cultures: [{ name: 'tr-TR' }], annotations: [], tables: [
  { name: 'Satış', columns: [kolon('Tutar', 'double'), kolon('MüşteriID', 'int64', { isHidden: true, summarizeBy: 'none' }), kolon('Tarih', 'dateTime', { formatString: 'dd.MM.yyyy' }), kolon('Ay', 'string', { sortByColumn: 'AyNo' }), kolon('AyNo', 'int64', { isHidden: true }), { type: 'calculated', name: 'Oran', dataType: 'double', expression: '[Tutar] / 2', isHidden: true }],
    measures: [m('Ciro', 'SUM(Satış[Tutar])', { formatString: '#,0', description: 'Toplam' }), m('Ciro 2', ' SUM( Satış[Tutar] )', { isHidden: true }), m('Pay', '[Ciro] / Satış[Ciro]', { displayFolder: 'Oran', annotations: [{ name: 'BestPracticeAnalyzer_IgnoreRules', value: '{"RuleIDs":["ACIKLAMA"]}' }] }), m('Yarım', '[Ciro] / 2 // TODO')],
    partitions: [{ name: 'Satış', mode: 'import', source: { type: 'm', expression: 'let a = Table.AddColumn(x, "y", each 1) in a' } }] },
  { name: 'Müşteri', columns: [kolon('ID', 'int64', { isKey: true }), kolon('Ad', 'string'), kolon('tip', 'string')], hierarchies: [{ name: 'H', levels: [{ name: 'Ad', column: 'Ad' }] }], partitions: [{ name: 'P1', mode: 'directQuery', source: { type: 'm', expression: 'let b = 1 in b' } }] },
  { name: 'Hesap', columns: [{ type: 'calculatedTableColumn', name: 'K', sourceColumn: '[K]' }], partitions: [{ name: 'Hesap', source: { type: 'calculated', expression: 'DISTINCT(Müşteri[Ad])' } }] }],
  relationships: [{ name: 'r', fromTable: 'Satış', fromColumn: 'MüşteriID', toTable: 'Müşteri', toColumn: 'ID', crossFilteringBehavior: 'bothDirections' }], roles: [{ name: 'Bölge', tablePermissions: [{ name: 'Müşteri', filterExpression: '[Ad] = USERNAME()' }] }] } };
const MODEL = modelFromBim(BIM), kural = (Scope, Expression, ek) => ({ ID: 'K', Name: 'K', Severity: 2, Scope, Expression, ...ek });
const kos = (scope, ifade, model = MODEL) => { const r = runBpa(model, readBpaRules([kural(scope, ifade)])); return r.skipped.length && r.skipped[0].code !== 'partial' ? 'ATLA ' + r.skipped[0].code : r.hits.flatMap(h => h.items.map(i => i.key)); };
const COL = 'DataColumn, CalculatedColumn, CalculatedTableColumn';

test('Özellik, karşılaştırma ve mantık: öncelik sırası, büyük küçük harf, enum ve metin', () => {
  assert.deepEqual(kos(COL, 'DataType = "Double"'), ['Satış[Tutar]', 'Satış[Oran]']); assert.deepEqual(kos(COL, 'datatype == DataType.double && !ishidden'), ['Satış[Tutar]']);
  assert.deepEqual(kos('DataColumn', 'Name = "Ad" or Name = "tip" and IsHidden'), ['Müşteri[Ad]'], 'and, or\'dan önce'); assert.deepEqual(kos('DataColumn', '(Name = "Ad" or Name = "tip") and IsHidden'), []);
  assert.deepEqual(kos('DataColumn', 'Name = "ad"'), [], 'metin karşılaştırması harfe duyarlı'); assert.deepEqual(kos('Model', '1 + 2 * 3 = 7 and -2 < 0 and 7 mod 4 = 3 and (true ? 1 : 2) = 1 and iif(1 > 2, false, true)'), ['Model']);
  assert.deepEqual(kos('Measure', 'string.IsNullOrWhitespace(Description) and not IsHidden'), ['Pay', 'Yarım']); assert.deepEqual(kos('DataColumn', 'char.IsLower(Name[0]) and Name.Substring(0,1).ToUpper() != Name.Substring(0,1)'), ['Müşteri[tip]']);
  assert.deepEqual(kos('DataColumn', 'SummarizeBy <> "None" and DataType = "Int64"'), ['Satış[AyNo]', 'Müşteri[ID]']); assert.deepEqual(kos('DataColumn', 'SortByColumn != null'), ['Satış[Ay]']);
});
test('İç içe aramalar: it, outerIt ve current', () => {
  assert.deepEqual(kos('DataColumn', 'UsedInRelationships.Any(FromColumn.Name == current.Name and FromCardinality == "Many")'), ['Satış[MüşteriID]']); assert.deepEqual(kos('DataColumn', 'Model.Relationships.Any(ToColumn = outerIt)'), ['Müşteri[ID]']);
  assert.deepEqual(kos('Table', 'Columns.Any(Table.Measures.Any(it.Name = "Ciro" and outerIt.Name = "Tutar" and current.Name = "Satış"))'), ['Satış']); assert.deepEqual(kos('Table', 'Columns.Count(IsHidden) = 3 and Measures.Count = 4'), ['Satış']);
  assert.deepEqual(kos('Measure', 'Model.AllMeasures.Any(Expression.Replace(" ","").Replace("\\n","") = outerIt.Expression.Replace(" ","").Replace("\\n","") and it <> outerIt)'), ['Ciro', 'Ciro 2']);
  assert.deepEqual(kos('DataColumn', 'UsedInHierarchies.Any() or UsedInSortBy.Any()'), ['Satış[AyNo]', 'Müşteri[Ad]']); assert.deepEqual(kos('Model', 'Relationships.Where(CrossFilteringBehavior == CrossFilteringBehavior.BothDirections).Count() / Math.Max(Convert.ToDecimal(Relationships.Count), 1) > 0.3'), ['Model']);
});
test('DAX bağımlılıkları: nitelikli ve yalın yazım, ReferencedBy, sözcükler', () => {
  assert.deepEqual(kos('Measure', 'DependsOn.Any(Key.ObjectType = "Measure" and Value.Any(FullyQualified))'), ['Pay']); assert.deepEqual(kos('CalculatedColumn, TablePermission, Measure', 'DependsOn.Any(Key.ObjectType = "Column" and Value.Any(not FullyQualified))'), ['Satış[Oran]', 'Bölge › Müşteri']);
  assert.deepEqual(kos('Measure', '(Table.IsHidden or IsHidden) and ReferencedBy.Count = 0'), ['Ciro 2']); assert.deepEqual(kos('DataColumn', 'ReferencedBy.AllMeasures.Any(Name = "Ciro")'), ['Satış[Tutar]']);
  assert.deepEqual(kos('Measure', 'Tokenize().Any(Type = DIV and Next.Type <> INTEGER_LITERAL and Next.Type <> REAL_LITERAL)'), ['Pay'], 'sayıya bölme sayılmaz'); assert.deepEqual(kos('Measure, Partition', 'Expression.IndexOf("todo", StringComparison.OrdinalIgnoreCase) >= 0'), ['Yarım']);
});
test('Tablo türü, bölüm, rol, düzenli ifade', () => {
  assert.deepEqual(kos('Model', 'Tables.Any(ObjectTypeName == "Table (DirectQuery)")'), ['Model']); assert.deepEqual(kos('Table, CalculatedTable', 'ObjectTypeName = "Calculated Table"'), ['Hesap']); assert.deepEqual(kos('Partition', 'SourceType.ToString() = "M" and Query.Contains("Table.AddColumn(")'), ['Satış › Satış']);
  assert.deepEqual(kos('Table', 'Partitions.Count = 1 and Partitions[0].Name <> Name'), ['Müşteri']); assert.deepEqual(kos('Table', 'RowLevelSecurity.Any(it <> null)'), ['Müşteri']); assert.deepEqual(kos('ModelRole', 'Members.Count() == 0'), ['Bölge']);
  assert.deepEqual(kos('Measure', 'RegEx.IsMatch(Expression,"(?i)sum\\s*\\(\\s*\'*" + Table.Name + "\'*\\[")'), ['Ciro', 'Ciro 2']); assert.deepEqual(kos('Measure', 'RegEx.IsMatch(Expression,"sum")'), []); assert.deepEqual(kos('Measure', 'RegEx.IsMatch(Expression,"[0-9]+\\s*(?i)// todo")'), ['Yarım']);
});
test('Bilinmeyen her şey söylenir: özellik, işlev, kapsam, yazım, desteklenmeyen düzenli ifade', () => {
  for (const [s, e, k] of [['Measure', 'Lineage = "x"', 'prop'], ['Measure', 'Name.Normalize() = "x"', 'func'], ['Variation', 'true', 'scope'], ['Measure', 'Name = ', 'syntax'], ['Measure', 'Name = "a', 'syntax'], ['Measure', 'new (Name)', 'feature'], ['Measure', 'Name', 'type'], ['Measure', 'RegEx.IsMatch(Name, "ab(?i)c")', 'regex'], ['Measure', 'RegEx.IsMatch(Name, "(a+)+$")', 'regex'], ['Measure', 'outerIt.Name = "x"', 'syntax'], ['Measure', '('.repeat(500) + '1', 'syntax']]) assert.equal(kos(s, e), 'ATLA ' + k, e.slice(0, 40));
  for (const d of ['tr', 'en']) for (const code of ['syntax', 'feature', 'scope', 'prop', 'func', 'regex', 'type', 'time', 'partial']) { const x = skipText(makeT(d), { code, arg: 'X', n: 2 }); assert.ok(x && !/bpa\.|\{[an]\}/.test(x), x); }
  const r = runBpa(MODEL, readBpaRules([kural(COL, 'DataType = "Double"')])); assert.deepEqual(r.skipped.map(x => [x.code, x.n]), [['partial', 1]], 'hesaplanmış tablonun sütununda veri türü yazmıyor');
});
test('Kod çalışmaz: JavaScript nesnelerine ulaşılamaz, sonsuz iş durur', () => {
  for (const e of ['constructor = null', 'it.constructor.constructor("return 1")() = 1', '__proto__ = null', 'Name.constructor = null', 'process.exit(1) = 1', 'globalThis = null', 'Model.Tables.constructor = null', 'char.constructor("x") = 1', 'Math.random() = 1']) assert.match(String(kos('Measure', e)), /^ATLA /, e);
  assert.equal(kos('constructor', 'true'), 'ATLA scope');
  const cok = { ...MODEL, tables: [{ ...MODEL.tables[0], measures: Array.from({ length: 1500 }, (_, i) => ({ ...MODEL.tables[0].measures[0], name: 'M' + i })) }] }, t0 = Date.now(); assert.equal(kos('Measure', 'Model.AllMeasures.Any(Model.AllMeasures.Any(Name = "yok" + outerIt.Name and current.Name = "x"))', cok), 'ATLA time'); assert.ok(Date.now() - t0 < 20000);
});
test('Hızlı arama yavaş aramayla aynı sonucu verir', () => {
  const ad = i => ({ ...MODEL.tables[0].measures[0], name: 'M' + i, expr: 'X' + (i % 70 === 0 ? 0 : i) }), cok = { ...MODEL, tables: [{ ...MODEL.tables[0], measures: Array.from({ length: 200 }, (_, i) => ad(i)) }] };
  const a = kos('Measure', 'Model.AllMeasures.Any(Expression = outerIt.Expression and it <> outerIt)', cok), b = kos('Measure', 'Model.AllMeasures.Any(it <> outerIt and Expression = outerIt.Expression)', cok); assert.deepEqual(a, ['M0', 'M70', 'M140']); assert.deepEqual(a, b);
});
test('Alan parametresinin arkasındaki sütun "kullanılmıyor" sayılmaz', () => {
  const t = { ...MODEL.tables[1], columns: [{ ...MODEL.tables[1].columns[1], name: 'Seçim', groupBy: ['Seçim Alanları'] }, { ...MODEL.tables[1].columns[1], name: 'Seçim Alanları', hidden: true }, { ...MODEL.tables[1].columns[1], name: 'Boşta', hidden: true }] };
  assert.deepEqual(kos('DataColumn', 'IsHidden and ReferencedBy.Count = 0 and not UsedInSortBy.Any()', { ...MODEL, tables: [t], relationships: [], roleDefs: [] }), ['Müşteri[Boşta]']);
});
test('TMDL ile BIM aynı nesneleri verir', () => {
  const tm = modelFromTmdl([{ path: 'definition/model.tmdl', text: 'model Model\n\tculture: tr-TR\n\nannotation BestPracticeAnalyzer_IgnoreRules = {"RuleIDs":["X"]}\n\nref table T\n' }, { path: 'definition/cultures/tr-TR.tmdl', text: 'cultureInfo tr-TR\n\n\tlinguisticMetadata = {"a": 1}\n' }, { path: 'definition/perspectives/Satis.tmdl', text: "perspective 'Satış Ekibi'\n" },
    { path: 'definition/roles/R.tmdl', text: 'role R\n\tmodelPermission: read\n\n\ttablePermission T = [A] = 1\n\n\tmember a@b.c\n' },
    { path: 'definition/tables/T.tmdl', text: 'table T\n\n\tmeasure M = 1\n\t\tannotation N = 5\n\n\tcolumn A\n\t\tdataType: int64\n\t\tisAvailableInMdx: false\n\t\tformatString: 0\n\t\tdisplayFolder: Kls\n\t\tsourceColumn: A\n\n\t\tannotation Vertipaq_Cardinality = 200000\n\n\thierarchy H\n\t\tisHidden\n\t\tlevel A\n\t\t\tcolumn: A\n\n\tpartition T = calculated\n\t\tmode: import\n\t\tsource = ROW("A", 1)\n' }]);
  const k = (s, e) => kos(s, e, tm); assert.deepEqual(k(COL, 'not IsAvailableInMDX and DisplayFolder = "Kls" and FormatString = "0" and Convert.ToInt64(GetAnnotation("Vertipaq_Cardinality")) > 100000'), ['T[A]']); assert.deepEqual(k('Hierarchy', 'IsHidden'), ['T › H']); assert.deepEqual(k('ModelRole', 'Members.Count() = 1'), ['R']); assert.deepEqual(k('Perspective', 'Name.Contains(" ")'), ['Satış Ekibi']); assert.deepEqual(k('Model, Perspective', 'Model.Cultures.Any(string.IsNullOrEmpty(outerIt.TranslatedNames[it]))'), ['Model', 'Satış Ekibi']);
  assert.deepEqual(k('Model', 'Cultures.Count = 1 and Model.Cultures.Any(it.Name = Model.Culture)'), ['Model']); assert.deepEqual(k('Measure', 'HasAnnotation("N") and not HasAnnotation("Y") and GetAnnotation("N") = "5"'), ['M']); assert.equal(runBpa(tm, readBpaRules([kural('Measure', 'true', { ID: 'X' })])).hits[0].items[0].ignored, true);
});

const dosya = [kural('Measure', 'string.IsNullOrWhitespace(Description)', { ID: 'ACIKLAMA', Name: 'Açıklama <b>şart</b>', Severity: 3 }), kural('Measure', 'Bilinmeyen = 1', { ID: 'BOZUK' })];
const coz = async (ayar, ek = {}) => { const x = await extractGroup({ label: 'Model', kind: 'folder', entries: Object.entries({ 'p/model.bim': BIM, 'p/measure-sieve.json': ayar, ...ek }).map(([p, v]) => ({ path: p, read: async () => enc(v) })) }); const s = x.settings[0], p = parseSettings(s.text, s.name, s.files); return { p, R: Object.assign(analyze(buildProjects([x]).projects[0]), { settings: mergeSettings([p.settings]) }) }; };
test('Ayar dosyası kural dosyasını yanından okur; kabul, kapatma ve Tabular Editor\'ün yok sayması birlikte', async () => {
  const { p, R } = await coz({ bpaFiles: ['Kurallar/bpa.json'], accepted: [{ rule: 'ACIKLAMA', item: 'Ciro 2', reason: 'eski' }] }, { 'p/Kurallar/bpa.json': dosya }); assert.deepEqual(p.problems, []);
  const c = checkedHealth(R), f = c.found.find(x => x.code === 'ACIKLAMA'); assert.deepEqual([f.items, f.group, f.custom.sev, R.nodes[f.nodes[0]].name], [['Yarım'], 'bpa', 0, 'Yarım']); assert.deepEqual(c.accepted.filter(k => k.f.code === 'ACIKLAMA').map(k => [k.f.items[k.i], k.by.reason]), [['Ciro 2', 'eski'], ['Pay', 'Tabular Editor']]); assert.deepEqual(c.skipped.map(k => [k.id, k.code]), [['BOZUK', 'prop']]);
  for (const d of ['tr', 'en']) { const h = healthHtml(makeT(d), R, null, { ask: '', open: '', names: [], dirty: 0 }); assert.ok(h.includes('id="bpaSkip"') && h.includes('&lt;b&gt;şart') && !/bpa\.\w|data-okundo="-1"/.test(h)); }
  assert.deepEqual(JSON.parse(settingsText(R.settings)).bpaFiles, ['Kurallar/bpa.json'], 'kaydedince ad kalır'); R.settings.off.push('ACIKLAMA'); assert.ok(!checkedHealth(R).found.some(x => x.group === 'bpa'));
});
test('Kural dosyası yoksa, biçimi yanlışsa ya da klasörün dışındaysa söylenir', async () => {
  assert.deepEqual((await coz({ bpaFiles: ['yok.json'] })).p.problems.map(x => x.code), ['bpaMissing']); assert.deepEqual((await coz({ bpaFiles: ['a.json'] }, { 'p/a.json': { x: 1 } })).p.problems.map(x => x.code), ['bpaBad']);
  assert.deepEqual(ruleFileNames('{"bpaFiles":["../a.json","/etc/a","C:\\\\a.json","x/../../b.json",5,".\\\\alt\\\\b.json"]}'), ['alt/b.json']); for (const d of ['tr', 'en']) for (const code of ['bpaMissing', 'bpaBad']) assert.ok(noteText(makeT(d), problemNote({ code, name: 'x', args: ['a'] })).text.includes('a'));
  assert.equal(bpaList('[{"a":1}]'), null); assert.equal(bpaList('{bozuk'), null); assert.equal(bpaList(JSON.stringify({ Rules: dosya })).length, 2);
});
test('Komut satırı: --bpa, ayar dosyasındaki ad, eksik dosyada durma, MCP önbelleği', async () => {
  const kok = await fs.mkdtemp(path.join(os.tmpdir(), 'ms-bpa-')), bpa = path.join(kok, 'ekip.json'), json = path.join(kok, 'c.json'), pr = path.join(kok, 'p'); await fs.mkdir(pr); await fs.writeFile(path.join(pr, 'model.bim'), JSON.stringify(BIM)); await fs.writeFile(bpa, JSON.stringify(dosya));
  const kos2 = (...a) => spawnSync(process.execPath, [CLI, pr, '--json', json, ...a], { encoding: 'utf8', cwd: kok }), oku = async () => JSON.parse(await fs.readFile(json, 'utf8'));
  try {
    let r = kos2('--bpa', bpa); assert.equal(r.status, 1, r.stdout + r.stderr); assert.match(r.stdout, /Kural çalıştırılamadı: BOZUK/); const j = await oku(); assert.deepEqual(j.findings.filter(f => f.rule === 'ACIKLAMA').map(f => [f.id, f.severity]), [['Ciro 2', 'high'], ['Yarım', 'high']]); assert.deepEqual(j.skippedRules.map(x => x.rule), ['BOZUK']);
    assert.equal(kos2('--bpa', path.join(kok, 'yok.json')).status, 2); await fs.writeFile(path.join(pr, 'measure-sieve.json'), '{"bpaFiles":["k.json"]}'); assert.equal(kos2().status, 2, 'adı yazılı ama olmayan kural dosyası geçti sayılmaz');
    await fs.writeFile(path.join(pr, 'k.json'), JSON.stringify(dosya)); assert.equal(kos2().status, 1); const d1 = await stampOf(pr); await fs.writeFile(path.join(pr, 'k.json'), '[' + JSON.stringify(dosya[1]) + ']'); assert.notEqual(await stampOf(pr), d1); assert.equal((await analyzePaths([pr])).results[0].settings.rules.length, 1);
  } finally { await fs.rm(kok, { recursive: true, force: true }); }
});
