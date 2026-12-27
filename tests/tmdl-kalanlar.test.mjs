// Zor veri turu, üçüncü tur (27 Aralık 2026): denetimin PR 59'dan sonra bulduğu kalanlar (ortak kural K5).
//   olcu-elegi-3-01: başlığı silinmiş ya da kaymış ilişki, önceki ilişkinin üstüne yazılıyor, anahtarı uyarısız "kullanılmıyor" çıkıyordu
//   olcu-elegi-3-02: rolle aynı dosyadaki tablo uyarısız okunmuyordu
//   olcu-elegi-3-03: araç, ilişkileri boşalan kendi temiz kopyasını "tam okunamadı" sayıyordu
//   olcu-elegi-3-04: model tam okunamamışken plan "bozulan bir şey yok" diyor ve silme betiği veriyordu
//   olcu-elegi-3-05 ve son satır kuralı: sağlam dosya boş yere kapanıyordu · olcu-elegi-3-06: not nedeni ve yapılacağı söylemiyordu
// Beklenen değerler aşağıdaki modelin elle sayımından gelir, kodun çıktısından değil:
//   F: ölçü Toplam (raporda; F[Tutar]'ı toplar), Atil (hiçbir yerde). Sütun Tutar, KeyA (r1), KeyB (r2), Bos (hiçbir yerde).
//   D: IdA (r1), IdB (r2). Aday yalnız: Atil, F[Bos].
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { extractGroup, buildProjects, analyze, CANDIDATE, modelFromTmdl, tmdlOdd, tmdlLines, removalPlan, teScript, notFullyRead } from '../web/js/core.js';
import { cleanupPlan, buildCleanFiles } from '../web/js/clean.js';
import { makeT, noteText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder().decode(b);
const col = n => [`\tcolumn ${n}`, '\t\tdataType: int64', `\t\tlineageTag: ${n}`, `\t\tsourceColumn: ${n}`, ''];
const bolum = n => [`\tpartition ${n} = m`, '\t\tmode: import', '\t\tsource =', '\t\t\t\tlet', '\t\t\t\t    K = 1', '\t\t\t\tin', '\t\t\t\t    K', ''];
const SON = ['\tannotation PBI_ResultType = Table', ''];
const F = ['table F', '\tlineageTag: f', '', '\tmeasure Toplam = SUM ( F[Tutar] )', '\t\tformatString: 0', '', '\tmeasure Atil = 1', '', ...col('Tutar'), ...col('KeyA'), ...col('KeyB'), ...col('Bos'), ...bolum('F'), ...SON];
const D = ['table D', '\tlineageTag: d', '', ...col('IdA'), ...col('IdB'), ...bolum('D'), ...SON];
const REL = ['relationship r1', '\tfromColumn: F.KeyA', '\ttoColumn: D.IdA', '', 'relationship r2', '\tisActive: false', '\tfromColumn: F.KeyB', '\ttoColumn: D.IdB', ''];
const MODEL = ['model Model', '\tculture: tr-TR', '', 'ref table F', 'ref table D', ''];
const dosyalar = (o = {}) => ({ 'model.tmdl': MODEL.join('\n'), 'relationships.tmdl': REL.join('\n'), 'tables/F.tmdl': F.join('\n'), 'tables/D.tmdl': D.join('\n'), ...o });
const rapor = (gorsel = { name: 'v', visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Measure: { Expression: { SourceRef: { Entity: 'F' } }, Property: 'Toplam' } } }] } } } } }) => ({
  'R.Report/definition.pbir': JSON.stringify({ datasetReference: { byPath: { path: '../M.SemanticModel' } } }), 'R.Report/definition/pages/p1/page.json': JSON.stringify({ name: 'p1', displayName: 'S' }),
  'R.Report/definition/pages/p1/visuals/v/visual.json': typeof gorsel === 'string' ? gorsel : JSON.stringify(gorsel) });
const hepsi = (f, r = rapor()) => ({ ...Object.fromEntries(Object.entries(f).map(([p, t]) => ['M.SemanticModel/definition/' + p, t])), ...r });
const oku = async all => { const g = await extractGroup({ label: 'x', kind: 'zip', entries: Object.entries(all).map(([p, t]) => ({ path: p, read: async () => (typeof t === 'string' ? enc(t) : t) })) }); return analyze(buildProjects([g]).projects.find(p => p.model)); };
const yukle = (f, r) => oku(hepsi(f, r));
const ad = n => (n.kind === 'column' ? `${n.table}[${n.name}]` : n.name);
const aday = r => r.items.filter(n => CANDIDATE(n.status)).map(ad).sort();
const nedenler = f => tmdlOdd(tmdlLines(f.join('\n'))).map(o => [o.line, o.why]);

test('Sağlam model: elle sayılan iki aday, not yok', async () => {
  const r = await yukle(dosyalar()); assert.deepEqual(r.modelUnread, []); assert.deepEqual(aday(r), ['Atil', 'F[Bos]']); assert.equal(notFullyRead(r), null);
});

test('3-01: başlığı girintili ya da silinmiş ilişki, yinelenen ayarla bildirilir; önceki ilişkinin anahtarı aday olmaz', async () => {
  const girintili = REL.map(l => (l === 'relationship r2' ? '\t' + l : l)), silinmis = REL.filter(l => l !== 'relationship r2');
  for (const [adi, rel, satir] of [['girintili', girintili, 7], ['silinmiş', silinmis, 6]]) {
    const r = await yukle(dosyalar({ 'relationships.tmdl': rel.join('\n') }));
    assert.ok(r.modelUnread[0].startsWith(`relationships.tmdl:${satir} «fromColumn`), adi + ': ' + JSON.stringify(r.modelUnread)); assert.deepEqual(aday(r), [], adi);
  }
  // Sütun başlığı silinirse de aynı: ikinci dataType bir önceki sütunun altında kalır (F'nin 25. satırı)
  assert.deepEqual(nedenler(F.filter(l => l !== '\tcolumn Bos'))[0], [F.indexOf('\tcolumn Bos') + 1, 'repeat']);
});
test('3-01: yinelenebilen ayarlar ve ayrı nesnelerin aynı adlı ayarları bildirilmez', () => {
  const s = ['table T', '\tlineageTag: t', '', '\tcolumn A', '\t\tdataType: string', '\t\tlineageTag: a', '', '\t\trelatedColumnDetails', '\t\t\tgroupByColumn: B', '\t\t\tgroupByColumn: C', '', '\tcolumn B', '\t\tdataType: string', '\t\tlineageTag: b', '',
    "\tcalendar 'C'", '\t\tlineageTag: c', '', '\t\tcalendarColumnGroup = date', '\t\t\tprimaryColumn: A', '\t\t\tassociatedColumn: B', '\t\t\tassociatedColumn: C', '', '\t\tcalendarColumnGroup', '\t\t\tcolumn: B', '\t\t\tcolumn: C', '',
    '\thierarchy H', '\t\tlineageTag: h', '', '\t\tlevel X', '\t\t\tlineageTag: x', '\t\t\tcolumn: A', '', '\t\tlevel Y', '\t\t\tlineageTag: y', '\t\t\tcolumn: B', ''];
  assert.deepEqual(nedenler(s), []);
});

test('3-02: tablo ile rol aynı dosyadaysa tablo da rol de okunur; temiz kopya üretilmez', async () => {
  // G[Ara] raporda; F[Bos] yalnız Ara içinde. Beklenen aday: yalnız Atil ve G[Z].
  const G = ['table G', '', '\tmeasure Ara = SUM ( F[Bos] )', '', ...col('Z'), ...bolum('G'), ...SON, 'role R1', '\tmodelPermission: read', '', '\ttablePermission D = [IdA] > 0', '', 'role R2', '\tmodelPermission: read', '', '\ttablePermission F = [Tutar] > 0', ''];
  const r = await yukle(dosyalar({ 'tables/G.tmdl': G.join('\n') }), rapor({ name: 'v', visual: { visualType: 'card', query: { queryState: { Values: { projections: ['F|Toplam', 'G|Ara'].map(x => ({ field: { Measure: { Expression: { SourceRef: { Entity: x.split('|')[0] } }, Property: x.split('|')[1] } } })) } } } } }));
  assert.deepEqual(r.modelUnread, []); assert.deepEqual(aday(r), ['Atil', 'G[Z]']);
  assert.deepEqual(r.roleDefs.map(x => [x.name, x.permission, x.tables.map(y => y.table)]), [['R1', 'read', ['D']], ['R2', 'read', ['F']]]);
  assert.equal(r.splitLayout, true, 'rolün durduğu dosya kopyada düzenlenmez');
});
test('3-02: olağan rol dosyası eskisi gibi okunur; model.tmdl içindeki rol ilişkiyi götürmez', () => {
  const rol = ['role R', '\tmodelPermission: read', '', '\ttablePermission D = [IdA] > 0', ''];
  const a = modelFromTmdl([{ path: 'definition/roles/R.tmdl', text: rol.join('\n') }]);
  assert.deepEqual([a.split, a.unread, a.roles, a.roleDefs.length], [false, [], [{ name: 'R › D', table: 'D', expr: '[IdA] > 0' }], 1]);
  const b = modelFromTmdl([{ path: 'definition/model.tmdl', text: [...MODEL, ...rol, ...REL].join('\n') }]);
  assert.deepEqual([b.roles.length, b.relationships.length, b.split], [1, 2, true]);
});

test('3-03: bütün ilişkileri kaldıran temiz kopya yeniden yüklenince tam okunur', async () => {
  const K = ['table K', '', ...col('Kod'), '\tpartition K = calculated', '\t\tmode: import', '\t\tsource = ROW ( "Kod", 1 )', '', ...SON];
  const f = hepsi(dosyalar({ 'tables/K.tmdl': K.join('\n'), 'relationships.tmdl': 'relationship r1\n\tfromColumn: F.Bos\n\ttoColumn: K.Kod\n\n' })), r = await oku(f);
  const k = r.tableItems.find(t => t.name === 'K'); assert.ok(CANDIDATE(k.status), 'K hiçbir yerde kullanılmıyor');
  const plan = cleanupPlan(r, [{ kind: 'table', id: k.id }]), out = await buildCleanFiles(r, plan.rm), rel = 'M.SemanticModel/definition/relationships.tmdl';
  assert.equal(dec(out.changed.get(rel)).trim(), '', 'kopyada ilişki kalmadı');
  const kopya = { ...f, ...Object.fromEntries(out.changed) }; out.deleted.forEach(p => delete kopya[p]);
  const r2 = await oku(kopya); assert.deepEqual(r2.modelUnread, []); assert.ok(aday(r2).includes('Atil')); assert.ok(!r2.items.some(n => n.table === 'K'));
  // 0 bayt dosya aracın çıktısı değildir: içeriği gelmemiştir, bildirilir. Boş satırlık tablo dosyası da bildirilir.
  assert.deepEqual(tmdlOdd(tmdlLines(''), 'definition/relationships.tmdl', false).map(o => o.why), ['empty']);
  assert.deepEqual(tmdlOdd(tmdlLines('\n'), 'definition/tables/f.tmdl').map(o => o.why), ['empty']);
});

const CAKISMA = F.flatMap(l => (l === '\tcolumn KeyB' ? ['<<<<<<< HEAD', l] : [l]));
test('3-04: model ya da rapor tam okunamadıysa betik ve Power Query adımı verilmez, kopya silmez', async () => {
  const saglam = await yukle(dosyalar()), sec = r => [{ kind: 'node', id: r.items.find(n => n.name === 'Atil').id }];
  assert.match(teScript(saglam, removalPlan(saglam, sec(saglam)), makeT('tr')).script, /Measures\["Atil"\]\.Delete\(\);/, 'denetim: sağlam modelde betik var');
  for (const [adi, r, neden, kod] of [['model', await yukle(dosyalar({ 'tables/F.tmdl': CAKISMA.join('\n') })), 'model', 'modelUnread'], ['rapor', await yukle(dosyalar(), { ...rapor(), 'R.Report/definition/pages/p1/visuals/w/visual.json': '{"name": "w", <<<<<<< HEAD' }), 'report', 'reportUnread']]) {
    assert.equal(notFullyRead(r), neden, adi);
    for (const dil of ['tr', 'en']) { const t = makeT(dil), s = teScript(r, removalPlan(r, sec(r)), t); assert.ok(!/Delete/.test(s.script) && s.script.startsWith('// ' + t('stop.' + neden)), adi + dil); assert.equal(s.powerQuery, ''); assert.ok(!/^(stop|sk)\./.test(t('stop.' + neden) + t('sk.' + kod)), dil); }
    const p = cleanupPlan(r, sec(r)); assert.equal(p.removed.length, 0, adi); assert.deepEqual(p.skipped.map(s => s.code), [kod]);
  }
});
test('3-04: MCP silme_plani okunamayan yer varken "bozulan yok" demez, betik vermez, nedeni yazar', async () => {
  const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(path.join(here, '../mcp/package.json'));
  const { Client } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href), { StdioClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')).href);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-')), client = new Client({ name: 'test', version: '1.0.0' });
  for (const [p, t] of Object.entries(hepsi(dosyalar({ 'tables/F.tmdl': CAKISMA.join('\n') })))) { await mkdir(path.dirname(path.join(dir, p)), { recursive: true }); await writeFile(path.join(dir, p), t); }
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try {
    for (const [dil, yok, var_] of [['tr', /bozulan bir şey yok/, /çakışması çözülmemiş/], ['en', /Nothing breaks|breaks in the loaded/i, /merge conflict is unresolved/]]) for (const ek of [{}, { ogeler: ['Atil'] }]) {
      const s = (await client.callTool({ name: 'silme_plani', arguments: { yollar: [dir], dil, ...ek } })).content[0].text;
      assert.ok(!/Delete|csharp/.test(s) && !yok.test(s) && !s.includes(makeT(dil)('panel.safe')), s); assert.match(s, var_); assert.match(s, /F\.tmdl:\d+/);
    }
  } finally { await client.close(); await rm(dir, { recursive: true, force: true }); }
});

test('3-05: son ifadenin adı ASCII dışı harf, "(", "//" ya da tırnak içerse de ifade açık sayılmaz', () => {
  const son = s => tmdlOdd(tmdlLines(s), 'definition/functions.tmdl').map(o => o.why);
  for (const e of ['table K\n\n\tpartition K = calculated\n\t\tmode: import\n\t\tsource = Satış\n', 'function F = (x) => x + SUM ( Satış[Tutar (net] )\n', 'function F = () => ( [a // b] )\n', "function F = () => COUNTROWS ( 'Ali''nin \"tablosu' )\n", 'expression E =\n\t\tlet\n\t\t    K = 1 // 5" boru\n\t\tin\n\t\t    K\n'])
    assert.deepEqual(son(e), [], e);
  // Gerçekten açık kalanlar yine bildirilir
  for (const e of ['function F = () => SUM ( Satış[Tutar (net]\n', 'function F = () => [Satış] +\n', 'function F = () => "açık\n', 'function F = ```\n\t\t1\n']) assert.deepEqual(son(e), ['open'], e);
});

test('Son satır sonu: tam olduğu kesin iki biçim açık, ötekiler kesik sayılır', async () => {
  const r = await yukle(Object.fromEntries(Object.entries(dosyalar()).map(([p, t]) => [p, p === 'relationships.tmdl' ? t : t.trimEnd()])));
  assert.deepEqual(r.modelUnread, []); assert.deepEqual(aday(r), ['Atil', 'F[Bos]']);
  const kesik = (s, yol) => tmdlOdd(tmdlLines(s), 'definition/' + yol, false).map(o => o.why), tablo = F.join('\n').trimEnd();
  for (const [adi, s, yol] of [['ilişki', REL.join('\n').trimEnd(), 'relationships.tmdl'], ['bölümün içinde', tablo.slice(0, tablo.lastIndexOf('K') + 1), 'tables/f.tmdl'],
    ['bölümden önceki sütunun ek açıklaması', 'table F\n\n\tcolumn A\n\t\tdataType: int64\n\n\t\tannotation X = 1', 'tables/f.tmdl'], ['bölümsüz tablo ek açıklaması', 'table F\n\n\tannotation X = 1', 'tables/f.tmdl'],
    ['iki tablolu dosya', D.join('\n') + '\n' + tablo, 'tables/f.tmdl'], ['içinde ilişki olan model.tmdl', [...REL, 'ref table F'].join('\n'), 'model.tmdl'], ['adlı ifade', 'expression E = 1\n\n\tannotation PBI_ResultType = Table', 'expressions.tmdl']])
    assert.deepEqual(kesik(s, yol), ['cut'], adi);
});
test('Son satır sonu: tablo dosyası her karakterinde kesilse de kullanılan öğe uyarısız aday olmaz', async () => {
  // Toplam yalnız raporda, F[Tutar] yalnız Toplam'da, G hesaplanmış tablosu yalnız bölümünde F[Bos]'u okur ve raporda kullanılır
  const G = ['table G', '', '\tcolumn X', '\t\tdataType: int64', '\t\tsourceColumn: [X]', '', '\tpartition G = calculated', '\t\tmode: import', '\t\tsource = SELECTCOLUMNS ( F, "X", F[Bos] )', '', '\tannotation PBI_Id = 1', ''].join('\n');
  const r0 = rapor({ name: 'v', visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Column: { Expression: { SourceRef: { Entity: 'G' } }, Property: 'X' } } }, { field: { Measure: { Expression: { SourceRef: { Entity: 'F' } }, Property: 'Toplam' } } }] } } } } });
  let acik = 0;
  for (let n = 1; n <= G.length; n++) { if (G[n - 1] === '\n') continue; const r = await yukle(dosyalar({ 'tables/G.tmdl': G.slice(0, n) }), r0); if (!r.modelUnread.length) { acik++; assert.ok(!aday(r).includes('F[Bos]'), JSON.stringify(G.slice(0, n).slice(-40))); } }
  assert.ok(acik > 0 && acik <= 'annotation PBI_Id = 1'.length, 'yalnız son ek açıklama satırında kesilen dosya açık: ' + acik);
});

test('3-06: not tek satırda nerede, neden ve ne yapılacağını söyler (iki dil, altı neden)', async () => {
  const kes = F.join('\n'), D1 = [['conflict', CAKISMA.join('\n')], ['empty', ''], ['cut', kes.slice(0, kes.indexOf('KeyB'))], ['open', F.slice(0, 3).join('\n') + '\n\tmeasure Toplam = SUM ( F[Tutar]\n'], ['repeat', F.filter(l => l !== '\tcolumn Bos').join('\n')], ['line', F.toSpliced(2, 0, '{{X}}').join('\n')], ['unknown', F.toSpliced(2, 0, '\tyeniNesne X = 1').join('\n')]];
  for (const [neden, s] of D1) {
    const r = await yukle(dosyalar({ 'tables/F.tmdl': s })), not = r.notes.find(x => x.code === 'modelPartUnreadable');
    for (const dil of ['tr', 'en']) { const t = makeT(dil), n = noteText(t, not); assert.ok(n.text.startsWith('F.tmdl') && n.text.endsWith(t('mu.' + neden)) && !/[{}]name|^mu\./.test(t('mu.' + neden)), `${neden} ${dil}: ${n.text}`); assert.ok(n.text.length < 220, `${neden} ${dil}: ${n.text.length}`); }
  }
  // "|||||||" işareti notu kesmez
  const n = noteText(makeT('tr'), { code: 'modelPartUnreadable', args: { items: ['F.tmdl:3 «||||||| ata»'], why: ['conflict'] } });
  assert.ok(n.text.includes('||||||| ata»: birleştirme çakışması'), n.text);
});

// Denetimde yakalanmayan 5 mutasyon: her satır, ilgili kural kaldırılınca kırmızı olur
test('Mutasyon: çit içinde yalnız "|||||||" işareti bildirilir', () => assert.deepEqual(nedenler(['table T', '\tmeasure A = ```', '||||||| ata', '\t\t1', '\t\t```', '']), [[3, 'conflict']]));
test('Mutasyon: ayar satırının altına kaymış satır bildirilir', () => assert.deepEqual(nedenler(['table T', '\tmeasure A = 1', '\t\tformatString: 0', '\t\t\tdisplayFolder: x', '']), [[4, 'line']]));
test('Mutasyon: tablo nesnesi yanlış düzeydeyse bildirilir', () => assert.deepEqual(nedenler(['table T', '\tcolumn A', '\t\tcolumn B', '']), [[3, 'line']]));
test('Mutasyon: ucu eksik ilişki bildirilir, aday çıkmaz', async () => {
  for (const uc of ['\tfromColumn: F.KeyB', '\ttoColumn: D.IdB']) { const r = await yukle(dosyalar({ 'relationships.tmdl': REL.filter(l => l !== uc).join('\n') })); assert.deepEqual(r.modelUnread, ['relationships.tmdl: relationship']); assert.deepEqual(aday(r), []); }
});
test('Mutasyon: sonda işleçle biten ifade bildirilir', () => assert.deepEqual(nedenler(['table T', '\tmeasure A = [B] *', '']), [[2, 'open']]));
