// Zor veri turu, dördüncü tur ve yarış (27 Aralık 2026). Beklenen değerler aşağıdaki modelin elle sayımından gelir, kodun çıktısından değil:
//   F: ölçü Toplam (raporda; Tutar'ı toplar), Atil (hiçbir yerde), Oran (hiçbir yerde). Sütun Tutar, Key (ilişki), Bos (hiçbir yerde). D: Id (ilişki). Aday: Atil, Oran, F[Bos].
//   olcu-elegi-4-01 "ref role" · 4-02 tümden bozuk ikinci rapor · 4-03 gömülü JSON metni · 4-04 başlık · 4-05 (n4, n9) mutasyon boşluğu
//   yarış g144: iki raporda aynı adlı rapor ölçüsü · yarış "sonsatir": satır sonu kullanmayan sağlam model
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { extractGroup, buildProjects, analyze, CANDIDATE, modelFromTmdl, tmdlOdd, tmdlLines, removalPlan, teScript, notFullyRead, lostFile } from '../web/js/core.js';
import { cleanupPlan } from '../web/js/clean.js';
import { makeT, noteText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(s);
const col = n => `\tcolumn ${n}\n\t\tdataType: int64\n\t\tlineageTag: ${n}\n\t\tsourceColumn: ${n}\n\n`;
const bolum = n => `\tpartition ${n} = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\tlet\n\t\t\t\t    K = 1\n\t\t\t\tin\n\t\t\t\t    K\n\n`, SON = '\tannotation PBI_ResultType = Table\n\n';
const F = 'table F\n\tlineageTag: f\n\n\tmeasure Toplam = SUM ( F[Tutar] )\n\n\tmeasure Atil = 1\n\n\tmeasure Oran = 2\n\n' + ['Tutar', 'Key', 'Bos'].map(col).join('') + bolum('F') + SON, D = 'table D\n\n' + col('Id') + bolum('D') + SON;
const REL = 'relationship r1\n\tfromColumn: F.Key\n\ttoColumn: D.Id\n\n', MODEL = 'model Model\n\tculture: tr-TR\n\nref table F\nref table D\n\n', DB = 'database\n\tcompatibilityLevel: 1604\n\n';
const M = (o = {}, ad = 'M') => Object.fromEntries(Object.entries({ 'database.tmdl': DB, 'model.tmdl': MODEL, 'relationships.tmdl': REL, 'tables/F.tmdl': F, 'tables/D.tmdl': D, ...o }).filter(x => x[1] != null).map(([p, t]) => [`${ad}.SemanticModel/definition/${p}`, t]));
const bag = (r, m = 'M') => ({ [`${r}.Report/definition.pbir`]: JSON.stringify({ datasetReference: { byPath: { path: `../${m}.SemanticModel` } } }) });
const olcu = (p, e = 'F') => ({ Measure: { Expression: { SourceRef: { Entity: e } }, Property: p } }), sutun = p => ({ Column: { Expression: { SourceRef: { Entity: 'F' } }, Property: p } });
const gor = (f, o = {}) => ({ config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { Select: [f] } } }), filters: '[]', ...o });
const eski = (v = [gor(olcu('Toplam'))], o = {}, s = {}) => JSON.stringify({ config: '{}', filters: '[]', sections: [{ name: 's1', displayName: 'S', config: '{}', filters: '[]', visualContainers: v, ...s }], ...o });
const oku = async (...gruplar) => buildProjects(await Promise.all(gruplar.map((f, i) => (f.lostReports ? f : extractGroup({ label: 'g' + i, kind: 'zip', entries: Object.entries(f).map(([p, t]) => ({ path: p, read: async () => enc(t) })) })))));
const tek = async (...g) => analyze((await oku(...g)).projects.find(p => p.model));
const aday = r => r.items.filter(n => CANDIDATE(n.status)).map(n => (n.kind === 'column' ? `${n.table}[${n.name}]` : n.name)).sort();
const SAGLAM = ['Atil', 'F[Bos]', 'Oran'];
const kapali = (r, ne, ad) => {
  assert.deepEqual(aday(r), [], ad); assert.equal(notFullyRead(r), 'report', ad); assert.ok(r.reportUnread.some(x => x.includes(ne)), `${ad}: ${r.reportUnread}`);
  const sec = [{ kind: 'node', id: r.items.find(n => n.name === 'Atil').id }]; assert.ok(!/Delete/.test(teScript(r, removalPlan(r, sec), makeT('tr')).script), ad); assert.equal(cleanupPlan(r, sec).removed.length, 0, ad);
};
const A = { ...bag('A'), 'A.Report/report.json': eski() };

test('Denetim: sağlam model ve rapor, elle sayılan üç aday, not yok', async () => { const r = await tek({ ...M(), ...A }); assert.deepEqual(aday(r), SAGLAM); assert.equal(notFullyRead(r), null); });

test('4-01: "ref role" filtresi konumu ne olursa olsun okunur', async () => {
  const rol = 'role R\n\tmodelPermission: read\n\n', ek = 'ref role R\n\n\ttablePermission F = [Bos] > 0\n\n';
  for (const [ad, o] of [['roles/ ayrı dosya', { 'roles/R.tmdl': rol, 'roles/R-ek.tmdl': ek }], ['rolden önce okunan dosya', { 'roles/A.tmdl': ek, 'roles/R.tmdl': rol }], ['aynı dosyada', { 'roles/R.tmdl': rol + ek }], ['tablo dosyasında', { 'roles/R.tmdl': rol, 'tables/F.tmdl': F + ek }],
    ['model.tmdl içinde', { 'roles/R.tmdl': rol, 'model.tmdl': MODEL + ek }], ['yalnız ref', { 'roles/R.tmdl': ek }]]) {
    const r = await tek({ ...M(o), ...A }); assert.deepEqual(aday(r), ['Atil', 'Oran'], ad); assert.deepEqual(r.modelUnread, [], ad); assert.equal(r.splitLayout, true, ad);
    assert.deepEqual(r.roleDefs.map(x => [x.name, x.permission, x.tables.length]), [['R', 'read', 1]], ad); assert.deepEqual(r.roleFindings.filter(x => /empty|none|nothing/i.test(x.code)), [], ad);
  }
  // Gövdesiz "ref role R" yalnız sıra satırıdır
  const r = await tek({ ...M({ 'roles/R.tmdl': rol, 'model.tmdl': MODEL + 'ref role R\n' }), ...A }); assert.deepEqual([aday(r), r.splitLayout, r.roleDefs.length], [SAGLAM, false, 1]);
  // Okunmayan başka "ref" bloğu susulmaz
  const x = await tek({ ...M({ 'ek.tmdl': 'ref relationship r1\n\n\tisActive: false\n\n' }), ...A }); assert.deepEqual([aday(x), x.modelUnread], [[], ['ek.tmdl: ref relationship']]);
});

test('4-02: iki rapordan biri tümden okunamıyorsa aday, betik ve temiz kopya verilmez', async () => {
  const kesik = eski([gor(olcu('Atil'))]).slice(0, 90);
  const { projects, notes } = await oku({ ...M(), ...A, ...bag('B'), 'B.Report/report.json': kesik }), r = analyze(projects[0]);
  kapali(r, 'B.Report/report.json', 'kesik'); assert.deepEqual(notes, [], 'not iki kez yazılmaz'); assert.equal(projects.length, 1);
  kapali(await tek({ ...M(), ...A, ...bag('B'), 'B.Report/report.json': '' }), 'B.Report', 'boş dosya');
  kapali(await tek({ ...M(), ...A, ...bag('B'), 'B.Report/report.json': '{}' }), 'B.Report', 'içeriksiz');
  kapali(await tek({ ...M(), ...A }, { 'Report/Layout': kesik }), 'Layout', 'ayrı PBIX'); kapali(await tek({ ...M(), ...A }, lostFile('B.pbix', 'notZip')), 'B.pbix', 'açılamayan PBIX');
  const adli = await tek({ 'model.bim': JSON.stringify({ model: { tables: [{ name: 'F', measures: [{ name: 'Atil', expression: '1' }] }] } }), 'Satis.json': eski().slice(0, 200) }); assert.equal(notFullyRead(adli), 'report');
});
test('4-02: okunamayan rapor yalnız kendi modelini kapatır; bağı bilinmiyorsa hepsini', async () => {
  const iki = { ...M(), ...M({}, 'N'), ...A, ...bag('C', 'N'), 'C.Report/report.json': eski() }, sonuc = async (...g) => (await oku(...g)).projects.filter(p => p.model).map(p => notFullyRead(analyze(p)));
  assert.deepEqual(await sonuc(iki), [null, null]);
  assert.deepEqual(await sonuc({ ...iki, ...bag('B', 'N'), 'B.Report/report.json': '{' }), [null, 'report']);
  assert.deepEqual(await sonuc({ ...iki, ...bag('B', 'Baska'), 'B.Report/report.json': '{' }), [null, null], 'yüklü olmayan modelin raporu');
  assert.deepEqual(await sonuc({ ...iki, 'B.Report/definition.pbir': '{"dataset', 'B.Report/report.json': eski() }), ['report', 'report'], 'bağlantı dosyası bozuk');
  assert.deepEqual((await oku({ 'Report/Layout': '{' })).projects.length, 0); assert.deepEqual((await oku({ 'Report/Layout': '{' })).notes.map(n => n.code), ['reportUnreadable']);
});
test('4-02: MCP yolu, açılamayan PBIX adıyla verildiyse modeli kapatır', async () => {
  const { analyzePaths } = await import('../mcp/files.mjs'), dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-'));
  try {
    const bim = path.join(dir, 'model.bim'), px = path.join(dir, 'B.pbix'); await writeFile(px, 'bozuk'); await writeFile(bim, JSON.stringify({ model: { tables: [{ name: 'F', measures: [{ name: 'Atil', expression: '1' }] }] } }));
    const r = await analyzePaths([bim, px]); assert.deepEqual([r.errors.length, notFullyRead(r.results[0])], [1, 'report']); assert.equal(notFullyRead((await analyzePaths([bim])).results[0]), null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('4-03: gömülü JSON metni çözülemiyorsa bildirilir, aday çıkmaz (rapor, sayfa, görsel, yer imi, detaya inme)', async () => {
  const boz = JSON.stringify([{ expression: sutun('Bos') }]).slice(0, -3), V = [gor(olcu('Toplam'))];
  for (const [ad, j] of [['rapor filters', eski(V, { filters: boz })], ['rapor config', eski(V, { config: boz })], ['sayfa filters', eski(V, {}, { filters: boz })], ['sayfa config', eski(V, {}, { config: boz })],
    ...['config', 'filters', 'query', 'dataTransforms'].map(k => ['görsel ' + k, eski([...V, gor(olcu('Toplam'), { [k]: boz })])]),
    ['yer imi', eski(V, { config: JSON.stringify({ bookmarks: [{ displayName: 'Y', explorationState: boz }] }) })], ['uzantı ölçüsü', eski(V, { config: JSON.stringify({ modelExtensions: boz }) })], ['pods', eski(V, { pods: [{ boundSection: 's1', parameters: boz }] })]])
    kapali(await tek({ ...M(), ...bag('A'), 'A.Report/report.json': j }), '', ad);
  // Sağlam metin okunur; boş, "null" ve köşeli ayraçla başlayan düz yazı uyarı değildir
  const sag = JSON.stringify([{ expression: sutun('Bos') }]);
  for (const j of [eski(V, { filters: sag }), eski([gor(olcu('Toplam'), { query: sag })]), eski(V, { pods: [{ boundSection: 's1', parameters: sag }] })]) assert.deepEqual(aday(await tek({ ...M(), ...bag('A'), 'A.Report/report.json': j })), ['Atil', 'Oran']);
  const duz = await tek({ ...M(), ...bag('A'), 'A.Report/report.json': eski([gor(olcu('Toplam'), { filters: '', query: 'null', title: '[Toplam] tutarı' })]) }); assert.deepEqual([aday(duz), duz.reportUnread], [SAGLAM, []]);
});

test('4-04: rapor okunamadığında başlık da "silme önerilmiyor" der (iki dil)', () => {
  for (const [dil, re] of [['tr', /silme önerilmiyor$/], ['en', /no removals suggested$/]]) for (const code of ['reportPartUnreadable', 'modelPartUnreadable']) assert.match(noteText(makeT(dil), { code, args: { name: 'x', items: ['x'], why: ['cut'] } }).title, re);
});

test('Yarış g144: iki raporda aynı adlı rapor ölçüsü ayrı formüldür, ikisinin kullandığı da kullanılıyordur', async () => {
  // A: Pay = [Atil], kartta. B: Pay = [Oran], kartta. Beklenen aday: yalnız F[Bos].
  const ext = f => eski([gor(olcu('Pay'))], { config: JSON.stringify({ modelExtensions: [{ entities: [{ name: 'F', measures: [{ name: 'Pay', expression: f }] }] }] }) });
  const kur = (a, b) => ({ ...M(), ...bag('A'), 'A.Report/report.json': a, ...bag('B'), 'B.Report/report.json': b }), T = '[Toplam] + ';
  const r = await tek(kur(ext(T + '[Atil]'), ext(T + '[Oran]'))); assert.deepEqual(aday(r), ['F[Bos]']); assert.equal(r.items.filter(n => n.origin === 'report').length, 2);
  // Aynı formül tek öğedir; B'de yazılı ama kullanılmayan ölçü A'nın kullanımıyla "kullanılıyor" olmaz
  assert.equal((await tek(kur(ext(T + '[Atil]'), ext(T + '[Atil]')))).items.filter(n => n.origin === 'report').length, 1);
  const bos = JSON.parse(ext(T + '[Oran]')); bos.sections[0].visualContainers = []; assert.deepEqual(aday(await tek(kur(ext(T + '[Atil]'), JSON.stringify(bos)))), ['F[Bos]', 'Oran', 'Pay']);
  // Modeldeki ölçüyle aynı adlı rapor ölçüsü: hangisinin geçerli olduğu bilinmez, ikisi de korunur
  const cak = eski([gor(olcu('Atil'))], { config: JSON.stringify({ modelExtensions: [{ entities: [{ name: 'F', measures: [{ name: 'Atil', expression: T + '[Oran]' }] }] }] }) }); assert.deepEqual(aday(await tek(kur(eski(), cak))), ['F[Bos]']);
});

const kirp = f => Object.fromEntries(Object.entries(f).map(([p, t]) => [p, t.trimEnd()]));
test('Satır sonu kullanmayan sağlam model: ölçüler aday kalır, sütun ve tablo olmaz, neden ve çare tek notta', async () => {
  const ek = { 'roles/R.tmdl': 'role R\n\tmodelPermission: read\n\n\ttablePermission D = [Id] > 0\n\n', 'expressions.tmdl': 'expression P = 1\n\tlineageTag: p\n\n\tannotation PBI_ResultType = Number\n\n', 'functions.tmdl': 'function G = (x) => x + 1\n\tlineageTag: g\n\n', 'tables/D.tmdl': D.replace(SON, '') };
  for (const o of [{}, ek]) { const r = await tek({ ...kirp(M(o)), ...A }); assert.deepEqual([aday(r), r.modelUnread, r.tableItems.filter(t => CANDIDATE(t.status)).length], [['Atil', 'Oran'], [], 0]); assert.equal(r.items.find(n => n.name === 'Bos').reason.code, 'bareTail');
    const n = r.notes.filter(x => x.code === 'bareTail'); assert.equal(n.length, 1); for (const d of ['tr', 'en']) { const y = noteText(makeT(d), n[0]); assert.ok(/sütun|columns/.test(y.title) && /Power BI Desktop/.test(y.text), d); assert.ok(!/^(r|w|sk)\./.test(makeT(d)('r.bareTail') + makeT(d)('w.bareTail') + makeT(d)('sk.bareTail'))); } }
  // Tek dosyası satır sonsuz olan ve olağan modelde değişiklik yok
  for (const o of [{}, { 'tables/F.tmdl': F.trimEnd() }, { 'database.tmdl': DB.trimEnd() }]) { const r = await tek({ ...M(o), ...A }); assert.deepEqual([aday(r), r.bareTail], [SAGLAM, false]); assert.ok(!r.notes.some(x => x.code === 'bareTail')); }
});
test('Satır sonu kullanmayan model: ilişkisi, rol filtresi ya da izni kaybolan dosyada yanlış aday çıkmaz', async () => {
  // Bos ikinci ilişkinin anahtarı, sonra rolün filtresi: dosya tam ondan önce kesiliyor
  for (const o of [{ 'relationships.tmdl': 'relationship r1\n\tfromColumn: F.Key\n\ttoColumn: D.Id' }, { 'roles/R.tmdl': 'role R\n\tmodelPermission: read\n\n\ttablePermission F = [Tutar]' }]) assert.deepEqual(aday(await tek({ ...kirp(M(o)), ...A })), ['Atil', 'Oran']);
});
test('Satır sonu kullanmayan model: elle seçilen sütun ve tablo betiğe, Power Query adımına ve kopyaya girmez; formülünde geçen ölçü de aday olmaz', async () => {
  // Ara yalnız Hesap sütununda, Dip yalnız Ara'da geçer. Beklenen aday: Atil, Oran.
  const f = F.replace('\tmeasure Atil', '\tmeasure Dip = 3\n\n\tmeasure Ara = [Dip] + 1\n\n\tmeasure Atil').replace('\tcolumn Bos\n', '\tcolumn Hesap = [Ara] * 2\n\t\tdataType: int64\n\t\tlineageTag: h\n\n\tcolumn Bos\n');
  const once = await tek({ ...M({ 'tables/F.tmdl': f }), ...A }); assert.deepEqual(aday(once), ['Ara', 'Atil', 'Dip', 'F[Bos]', 'F[Hesap]', 'Oran']);
  const r = await tek({ ...kirp(M({ 'tables/F.tmdl': f })), ...A }); assert.deepEqual(aday(r), ['Atil', 'Oran']);
  const sec = [...r.items.filter(n => ['Atil', 'Bos', 'Hesap', 'Ara'].includes(n.name)).map(n => ({ kind: 'node', id: n.id })), { kind: 'table', id: r.tableItems.find(t => t.name === 'D').id }], plan = removalPlan(r, sec), b = teScript(r, plan, makeT('tr'));
  assert.deepEqual(plan.warnings[0], { code: 'bareTail', n: 3 }); assert.match(b.script, /Measures\["Atil"\]\.Delete/); assert.equal((b.script.match(/\.Delete\(\)/g) || []).length, 1); assert.equal(b.powerQuery, '');
  const c = cleanupPlan(r, sec); assert.deepEqual(c.removed, ['F[Atil]']); assert.deepEqual(c.skipped.filter(x => x.code === 'bareTail').map(x => x.label).sort(), ["'D'", 'F[Bos]', 'F[Hesap]']);
});
test('Satır sonu kullanmayan modelde yarım kalan son satır yine bildirilir', async () => {
  for (const [ad, p, s] of [['yarım sütun adı', 'relationships.tmdl', REL.trimEnd().slice(0, -1)], ['ucu eksik ilişki', 'relationships.tmdl', REL + 'relationship r2\n\tfromColumn: F.Bos'], ['bölümsüz tablo', 'tables/D.tmdl', 'table D\n\n' + col('Id')], ['açık let', 'tables/D.tmdl', D.slice(0, D.indexOf('\t\t\t\tin'))],
    ['yarım adım adı', 'tables/D.tmdl', D.slice(0, D.indexOf('in\n')) + 'in\n\t\t\t\t    Kay'], ['açık filtre', 'roles/R.tmdl', 'role R\n\n\ttablePermission D = MAX ( D[Id]'], ['yarım ek açıklama', 'expressions.tmdl', 'expression P = 1\n\n\tannotation PBI_Res'], ['ölçünün ortası', 'tables/F.tmdl', F.slice(0, F.indexOf('\tmeasure Oran'))]]) {
    const r = await tek({ ...kirp(M({ [p]: s })), ...A }); assert.deepEqual([aday(r), r.modelUnread.length > 0], [[], true], ad);
  }
});
test('Yalnız bir dosyanın sonunda satır sonu yoksa: kesin biçimler açık, ötekiler kesik', async () => {
  const ENT = 'table E\n\n' + col('X') + "\tpartition E = entity\n\t\tmode: directLake\n\t\tsource\n\t\t\tentityName: e\n\t\t\texpressionSource: 'Direct Lake'\n\n", EX = "expression 'Direct Lake' = 1\n\n\tannotation PBI_ResultType = Table\n\n", ROL = 'role R\n\tmodelPermission: read\n\n\ttablePermission D = [Id] > 0\n\n\tannotation PBI_Id = 1\n\n';
  const Q = q => MODEL.replace('ref table F', `annotation PBI_QueryOrder = ${JSON.stringify(q)}\n\nref table F`), taban = { 'expressions.tmdl': EX, 'tables/E.tmdl': ENT, 'roles/R.tmdl': ROL };
  const not = async o => (await tek({ ...M({ ...taban, ...o }), ...A })).modelUnread.length, k = s => s.trimEnd();
  for (const [ad, o] of [['database', { 'database.tmdl': k(DB) }], ['varlık bölümü', { 'tables/E.tmdl': k(ENT) }], ['rol', { 'roles/R.tmdl': k(ROL) }], ['ifade, sorgu listesi tam', { 'expressions.tmdl': k(EX), 'model.tmdl': Q(['F', 'D', 'E', 'Direct Lake']) }]]) assert.equal(await not(o), 0, ad);
  for (const [ad, o] of [['ilişki', { 'relationships.tmdl': k(REL) }], ['yarım kaynak adı', { 'tables/E.tmdl': k(ENT).slice(0, -3) }], ['izinsiz rol', { 'roles/R.tmdl': 'role R\n\tmodelPermission: read' }], ['ifade, sorgu listesi yok', { 'expressions.tmdl': k(EX) }], ['ifade, listede eksik sorgu', { 'expressions.tmdl': k(EX), 'model.tmdl': Q(['F', 'Kayıp']) }],
    ['karma tablo', { 'tables/E.tmdl': k(ENT.replace('directLake', 'import')) }]]) assert.equal(await not(o), 1, ad);
});

test('Mutasyon n4: bölümden ÖNCEKİ tablo düzeyi ek açıklamada kesilen dosya tam sayılmaz', () => {
  assert.deepEqual(tmdlOdd(tmdlLines('table F\n\n' + col('A') + '\tannotation X = 1'), 'definition/tables/f.tmdl', false).map(o => o.why), ['cut']);
});
test('Mutasyon n9: "role" başlığı silinmiş rol dosyasının filtresi yine okunur', () => {
  assert.deepEqual(modelFromTmdl([{ path: 'definition/roles/R.tmdl', text: '\tmodelPermission: read\n\n\ttablePermission D = [Id] > 0\n' }]).roles, [{ name: 'R › D', table: 'D', expr: '[Id] > 0' }]);
});
