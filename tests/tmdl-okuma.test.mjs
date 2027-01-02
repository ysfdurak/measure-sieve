// Zor veri turu, ikinci tur (27 Aralık 2026), ortak kural K5: okuyucunun anlamadığı bir satır tablonun KALANINI götürmez.
//   olcu-elegi-2-01: tablo içinde girintisiz, harfle başlamayan satırdan sonrası uyarısız okunmuyordu (PR 59'un ilk hâliyle geldi)
//   olcu-elegi-2-D1: çözülmemiş git çakışma işaretinden sonrası uyarısız okunmuyordu
//   olcu-elegi-2-D2: 1-3 boşlukla girintili satır üst düzey nesne sayılıyordu
//   olcu-elegi-2-02: yalnız CR satır sonlu dosya tek satır sayılıyor, tablo kayboluyordu
//   olcu-elegi-2-03: boş ya da yarıda kesilmiş dosya uyarısız okunuyordu
// Beklenen değerler kodun çıktısından değil, aşağıdaki modelin elle sayımından gelir:
//   S tablosu: 3 ölçü (Ana, Yardimci, Bos) + 1 sütun (Tutar); U tablosu: 2 sütun (Oran, Atil). Toplam 6 öğe.
//   Raporda yalnız Ana var. Ana → Yardimci → U[Oran]. Kullanılmayan (aday): Bos, S[Tutar], U[Atil]. Kullanılan: Ana, Yardimci, U[Oran].
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, CANDIDATE, modelFromTmdl, tmdlOdd, tmdlLines } from '../web/js/core.js';
import { cleanupPlan, applyTmdlFile } from '../web/js/clean.js';
import { makeT, noteText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(s);
const entry = (path, data) => ({ path, read: async () => enc(typeof data === 'string' ? data : JSON.stringify(data)) });
const P = 'R.Report/definition/pages/p1/';
const report = [entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry(P + 'page.json', { name: 'p1', displayName: 'Sayfa' }),
  entry(P + 'visuals/v1/visual.json', { name: 'v1', visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Measure: { Expression: { SourceRef: { Entity: 'S' } }, Property: 'Ana' } } }] } } } } })];
const load = async files => { const g = await extractGroup({ label: 'r', kind: 'zip', entries: [...Object.entries(files).map(([p, t]) => entry('M.SemanticModel/definition/' + p, t)), ...report] }); return analyze(buildProjects([g]).projects[0]); };
const label = n => n.kind === 'column' ? `${n.table}[${n.name}]` : n.name;
const status = r => Object.fromEntries(r.items.map(n => [label(n), n.status]));
const candidates = r => [...r.items, ...r.tableItems].filter(n => CANDIDATE(n.status)).map(label).sort();

const S = ['table S', '\tlineageTag: a1', '', '\tmeasure Ana = [Yardimci] + 1', '\t\tformatString: 0', '', '\tmeasure Yardimci =', '\t\t\tSUM ( U[Oran] )', '\t\t\t\t* 2', '\t\tlineageTag: a2', '',
  '\tmeasure Bos = 1', '', '\tcolumn Tutar', '\t\tdataType: double', '\t\tsourceColumn: Tutar', '', '\tpartition S = m', '\t\tmode: import', '\t\tsource =', '\t\t\t\tlet', '\t\t\t\t    K = 1', '\t\t\t\tin', '\t\t\t\t    K', '', ''];
const U = ['table U', '', '\tcolumn Oran', '\t\tdataType: double', '\t\tsourceColumn: Oran', '', '\tcolumn Atil', '\t\tdataType: string', '\t\tsourceColumn: Atil', '', ''];
const files = (s = S, u = U, nl = '\n') => ({ 'tables/S.tmdl': s.join(nl), 'tables/U.tmdl': u.join(nl) });
const ELLE = { Ana: 'used', Yardimci: 'indirect', Bos: 'unused', 'S[Tutar]': 'unused', 'U[Oran]': 'indirect', 'U[Atil]': 'unused' };
const at = (arr, i, ...extra) => [...arr.slice(0, i), ...extra, ...arr.slice(i)];

/** Model tam okunamadı: bütün öğeler yerinde, kullanılan kullanılıyor, hiçbir şey aday değil, not iki dilde, temiz kopya silmiyor. */
function tamOkunamadi(r, where, n = 6) {
  assert.equal(r.items.length, n, 'tablonun kalanı okunmalı: ' + JSON.stringify(status(r)));
  assert.equal(status(r)['U[Oran]'], 'indirect'); assert.equal(status(r).Yardimci, 'indirect'); assert.equal(status(r).Ana, 'used');
  assert.ok(r.modelUnread.some(x => x.startsWith(where)), `${where} bildirilmeli: ${JSON.stringify(r.modelUnread)}`);
  assert.deepEqual(candidates(r), []);
  for (const lang of ['tr', 'en']) { const nt = noteText(makeT(lang), r.notes.find(x => x.code === 'modelPartUnreadable')); assert.ok(nt.title && nt.text.includes(where) && !nt.text.includes('{name}'), lang); }
  const plan = cleanupPlan(r, r.items.map(x => ({ kind: 'node', id: x.id })));
  assert.equal(plan.removed.length, 0); assert.ok(plan.skipped.every(x => x.code === 'modelUnread'));
}

test('Sağlam model: elle sayımla aynı sonuç, uyarı yok (LF, CRLF, yalnız CR, karışık, BOM)', async () => {
  for (const [ad, f] of [['LF', files()], ['CRLF', files(S, U, '\r\n')], ['CR', files(S, U, '\r')], ['karışık', { 'tables/S.tmdl': S.join('\r\n'), 'tables/U.tmdl': U.join('\r') }], ['BOM', { 'tables/S.tmdl': '\uFEFF' + S.join('\n'), 'tables/U.tmdl': U.join('\n') }]]) {
    const r = await load(f);
    assert.deepEqual(status(r), ELLE, ad); assert.deepEqual(r.modelUnread, [], ad); assert.deepEqual(candidates(r), ['Bos', 'S[Tutar]', 'U[Atil]'], ad);
  }
});

test('Sağlam yazımlar uyarı doğurmaz: /// açıklama, çit içinde girintisiz satır, 4 boşlukla girinti, ifadeden sonra parantezli biçim', async () => {
  const cit = at(S.slice(0, 6), 6, '\tmeasure Yardimci = ```', 'SUM ( U[Oran] )', '  * 2', '}', '\t\t```', '\t\tlineageTag: a2', '', ...S.slice(11));
  const bicimler = {
    aciklama: at(at(S, 3, '\t/// Ana ölçü', '\t/// iki satır'), 0, '/// tablo açıklaması'),
    cit,
    dortBosluk: S.map(l => l.replace(/^\t+/, m => '    '.repeat(m.length))),
    sondaBicim: [...S.slice(0, 17), '\tcolumn Hesap = [Tutar] * 2', '\t\tformatString: #,0;(#,0', '\t\tannotation Not = {"a": "("}', ''],
  };
  for (const [ad, s] of Object.entries(bicimler)) {
    const r = await load(files(s));
    assert.deepEqual(r.modelUnread, [], ad + ': ' + JSON.stringify(r.modelUnread));
    assert.equal(status(r)['U[Oran]'], 'indirect', ad); assert.ok(candidates(r).includes('Bos'), ad);
  }
});

test('2-01: girintisiz ve harfle başlamayan satır tablonun kalanını götürmez; satır bildirilir, aday çıkmaz', async () => {
  for (const satir of ['{{KAYNAK_M}}', '}', ')', '// elle yazılmış yorum', '1', '[ a = 1 ]', '"abc"', '#"x"']) tamOkunamadi(await load(files(at(S, 2, satir))), 'S.tmdl:3');
  // İfadenin ortasında: sonraki ölçü ve sütunlar yine okunur
  tamOkunamadi(await load(files(at(S, 8, ')'))), 'S.tmdl:9');
});

test('2-D1: git çakışma işareti (çit içinde de) bildirilir, işaretten sonrası okunur', async () => {
  const c = [...S.slice(0, 6), '<<<<<<< HEAD', ...S.slice(6, 11), '=======', '\tmeasure Yardimci = SUM ( U[Oran] ) * 3', '', '>>>>>>> dal', ...S.slice(11)];
  const r = await load(files(c)); tamOkunamadi(r, 'S.tmdl:7', 7);
  assert.deepEqual(r.modelUnread.map(x => x.split(' ')[0]), ['S.tmdl:7', 'S.tmdl:13', 'S.tmdl:16']);
  const cit = [...S.slice(0, 6), '\tmeasure Yardimci = ```', '<<<<<<< HEAD', '\t\tSUM ( U[Oran] )', '=======', '\t\tSUM ( U[Oran] ) * 3', '>>>>>>> dal', '\t\t```', '', ...S.slice(11)];
  tamOkunamadi(await load(files(cit)), 'S.tmdl:8');
});

test('2-D2: 1-3 boşlukla girintili satır üst düzey nesne sayılmaz; bildirilir', async () => {
  for (const satir of [' )', '  measure Kayik = 1', '   // yorum']) tamOkunamadi(await load(files(at(S, 11, satir))), 'S.tmdl:12');
});

test('Sahipsiz satır: başlığı silinmiş tablo ya da ölçünün kalanı bildirilir', async () => {
  const r = await load(files(S.slice(1)));      // "table S" satırı yok: S tablosu okunamaz, ama U[Oran] aday olmaz
  assert.ok(r.modelUnread.some(x => x.startsWith('S.tmdl:1 ')), JSON.stringify(r.modelUnread)); assert.deepEqual(candidates(r), []);
  // Başlığı silinen ölçünün ifade satırları bir üstteki ölçünün altında kalır: başvuru yine sayılır, U[Oran] aday olmaz
  const r2 = await load(files(S.filter(l => l !== '\tmeasure Yardimci =')));
  assert.ok(!candidates(r2).includes('U[Oran]'), JSON.stringify(status(r2)));
});

test('2-03: boş ya da yarıda kesilmiş dosya bildirilir, aday çıkmaz', async () => {
  const kes = n => S.join('\n').slice(0, S.join('\n').indexOf(n) + n.length);
  for (const [ad, s, where] of [['0 bayt', '', 'S.tmdl:1'], ['yalnız boşluk', ' \n\t\n', 'S.tmdl:1'], ['açık parantez', kes('SUM ( U[Or'), 'S.tmdl:8'], ['sonda işleç', kes('SUM ( U[Oran] )\n\t\t\t\t*'), 'S.tmdl:9'],
    ['satır ortası', kes('\tmeasure Bos'), 'S.tmdl:12'], ['kapanmamış çit', S.slice(0, 6).join('\n') + '\n\tmeasure Yardimci = ```\n\t\tSUM ( U[Oran] )\n', 'S.tmdl:8']]) {
    const r = await load({ 'tables/S.tmdl': s, 'tables/U.tmdl': U.join('\n') });
    assert.ok(r.modelUnread.some(x => x.startsWith(where)), `${ad}: ${JSON.stringify(r.modelUnread)}`);
    assert.deepEqual(candidates(r), [], ad);
    assert.ok(r.notes.some(x => x.code === 'modelPartUnreadable'), ad);
  }
  // TMDLScripts klasörü modelin parçası değildir: boş betik dosyası uyarı doğurmaz (gerçek pbi_file_formats örneğinde var)
  assert.deepEqual(tmdlOdd(tmdlLines(''), 'm.semanticmodel/tmdlscripts/script 1.tmdl'), []);
});

test('Tek tek: modelFromTmdl tablonun bütün nesnelerini okur (2-05 m12: muafiyet kalkarsa kırmızı)', () => {
  const m = modelFromTmdl([{ path: 'definition/tables/S.tmdl', text: at(S, 2, '{{KAYNAK_M}}').join('\n') }]);
  assert.deepEqual(m.tables.map(t => [t.name, t.measures.map(x => x.name), t.columns.map(x => x.name)]), [['S', ['Ana', 'Yardimci', 'Bos'], ['Tutar']]]);
  assert.deepEqual(m.unread, ['S.tmdl:3 «{{KAYNAK_M}}»']);
});

test('2-02: yalnız CR satır sonlu dosyanın temiz kopyası da CR ile yazılır, kalan içerik aynıdır', async () => {
  const r = await load(files(S, U, '\r')), bos = r.items.find(n => n.name === 'Bos');
  const plan = cleanupPlan(r, [{ kind: 'node', id: bos.id }]);
  assert.equal(plan.removed.length, 1);
  const out = applyTmdlFile('definition/tables/S.tmdl', S.join('\r'), plan.rm);
  assert.ok(!out.includes('\n') && out.includes('\r'), 'satır sonu korunmalı');
  assert.deepEqual(out.split('\r').filter(l => l.trim()), S.filter(l => l.trim() && l !== '\tmeasure Bos = 1'));
});

test('source = satırından bir düzey içerideki Power Query tam okunur (Microsoft TMDL belgesindeki yazım, 2 Ocak 2027)', () => {
  const dosya = (ic) => ['table S', '', '\tcolumn Tutar', '\t\tdataType: double', '\t\tsourceColumn: Tutar', '', '\tpartition S = m', '\t\tmode: import', '\t\tsource =', ...ic, ''].join('\n');
  for (const ic of [['\t\t\tlet', '\t\t\t\tK = Sql.Database("s", "d")', '\t\t\tin', '\t\t\t\tK'], ['\t\t\tlet', '\t\t\t\t\t\t\tK = #table(type table [A=text],', '\t\t\t\t\t\t\t{"x"})', '\t\t\tin', '\t\t\t\t\t\tK'], ['\t\t\t\tlet', '\t\t\t\t    K = 1', '\t\t\t\tin', '\t\t\t\t    K']]) {
    const t = dosya(ic); assert.deepEqual(tmdlOdd(tmdlLines(t), 's.tmdl', true), [], ic[0] + ic[1]);
    assert.match(modelFromTmdl([{ path: 's.tmdl', text: t }]).tables[0].queries[0].expr, /^\s*let[^]*K\s*$/);
  }
  // kaynak kaynağın altında değilse yine söylenir
  assert.ok(tmdlOdd(tmdlLines(['table S', '', '\tmeasure A = 1', '\t\t\t\tformatString: 0', '\t\t\t\t\t\tx', '\tcolumn T', '\t\t\tdataType: double', ''].join('\n')), 's.tmdl', true).length);
});
