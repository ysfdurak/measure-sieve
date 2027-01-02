// Ölçüyü adım adım sınayan sorgular, beklenen değer sınamaları ve rapor görünümü kuralları (1.11.0)
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelFromBim, analyze, readPbirTexts, tokenizeDax } from '../web/js/core.js';
import { ornekModel } from '../tools/kural-ornekleri.mjs';
import { stepsOf, stepQuery, compareQuery, testQuery, readSteps, readFilters, runStepQuery, runTestQuery, visualQueries } from '../web/js/sorgu-uret.js';
import { parseSettings, mergeSettings, checkedHealth, settingsText } from '../web/js/settings.js';
import { modelHealth } from '../web/js/health.js';
import { makeT } from '../web/js/i18n.js';
import { MS_RULES } from '../web/js/bpa-microsoft.js';

const t = makeT('tr'), R = x => analyze({ label: 'm', model: modelFromBim(ornekModel({ x })), reports: [] }), id = r => r.nodes.find(n => n.name === 'Example').id;
const say = x => { const r = R(x); return stepsOf(r, id(r), t).map(s => [s.label, s.kind, s.dax.replace(/\s+/g, ' ')]); };

test('Değişkenler: tablo satır sayısıyla, sayı kendisiyle; yorum ve RETURN [Ölçü] bozmaz', () => {
  const l = say("VAR Prev = CALCULATE([Revenue], SAMEPERIODLASTYEAR('Date'[Date]))\nVAR T = FILTER(Sales, Sales[Qty] > 0) -- RETURN burada değil\nRETURN [Revenue] - Prev");
  assert.deepEqual(l.map(x => x.slice(0, 2)), [['Prev', 'var'], ['T (satır sayısı)', 'rows'], ['Revenue', 'part']]);
  assert.match(l[1][2], /RETURN COUNTROWS\(T\)$/); assert.match(stepsOf(R('VAR A = 1\nRETURN A + 1'), id(R('1')), t)[0].dax, /RETURN\s+A$/);
});
test('Son değişkene dönen formülde o değişkenin kendisi açılır; önündeki değişkenler durur', () => {
  const l = say('VAR A = [Revenue]\nVAR B = DIVIDE(A, [Cost])\nRETURN B');
  assert.deepEqual(l.map(x => x[0]), ['A', 'Payda', '[Revenue]']); assert.equal(l[1][2], '[Cost]');
});
test('Bölme: pay ve payda; payda bir değişkense ikinci kez yazılmaz ama payda sayılır', () => {
  assert.deepEqual(say('[Revenue] / ([Cost] + 1)').map(x => x[1]), ['part', 'den', 'ref']);
  assert.deepEqual(say('VAR P = [Cost]\nRETURN DIVIDE([Revenue], P)').map(x => [x[0], x[1]]), [['P', 'den'], ['Pay', 'part'], ['[Cost]', 'ref']]);
});
test('CALCULATE: her süzgeç tek tek çıkarılır, metindeki virgül süzgeci bölmez', () => {
  const l = say('CALCULATE([Revenue], Sales[Kind] = "A, B", ALL(\'Date\'))'); assert.equal(l.length, 3);
  assert.equal(l[1][0], "Şu süzgeç olmadan: Sales.Kind = 'A, B'"); assert.match(l[1][2], /CALCULATE\( \[Revenue\], ALL\('Date'\) \)/); assert.match(l[2][2], /Sales\[Kind\] = "A, B"/);
});
test('Sorgu: ayraçlar dengeli, adım adları tekil, kırılımla birlikte iki EVALUATE', () => {
  for (const x of ["VAR T = TOPN(3, VALUES(Sales[Kind]), [Revenue])\nRETURN SUMX(T, [Revenue]) / COUNTROWS(T)", 'IF(HASONEVALUE(Sales[Kind]), [Revenue], [Cost] - 1)', 'SWITCH(TRUE(), [Revenue] > 1, "a", "b")', '{ 1 }', '']) {
    const r = R(x), q = stepQuery(r, id(r), t, [r.nodes.find(n => n.kind === 'column' && n.name === 'Year')]); let d = 0; tokenizeDax(q.dax).filter(k => k.t === 'text').forEach(k => { for (const c of k.v) d += '({'.includes(c) ? 1 : ')}'.includes(c) ? -1 : 0; });
    assert.equal(d, 0, x); assert.equal(new Set(q.steps.map(s => s.name)).size, q.steps.length); assert.equal(q.dax.match(/^EVALUATE$/gm).length, 2); assert.ok(q.steps.every(s => s.kind === 'ref' || !/[[\]"]/.test(s.name)));
  }
});
test('Birbirini çağıran ölçüler sonsuz döngüye girmez', () => { const M = ornekModel({ x: '[Loop] + 1' }); M.model.tables[0].measures.push({ name: 'Loop', expression: '[Example] - 1' }); const r = analyze({ label: 'm', model: modelFromBim(M), reports: [] }); assert.match(stepQuery(r, id(r), t).dax, /\[Loop\]/); });
test('Çok satırlı metin girintilenmez, büyük sayıda pay gevşemez (gerçek motorda bulundu)', () => {
  const r = R('"bir\n  iki" & "üç"'); assert.ok(compareQuery(r, id(r), '"bir\n  iki"\n& "üç"', t, []).dax.includes('        "bir\n  iki"\n        & "üç"'));
  assert.ok(testQuery(R('1'), [{ measure: 'Example', expect: 28201540116 }], t).rows[0].tol < 100);
});
test('Yorumlama: sonucu silen süzgeç ve sıfır payda söylenir', () => {
  const r = R('CALCULATE([Revenue], Sales[Kind] = "X", ALL(\'Date\'))'), q = stepQuery(r, id(r), t, []); assert.deepEqual(readSteps(q, [null, 5, 9, null], t), ["Değeri silen süzgeç: bu kaldırılınca sonuç geliyor. 2. Şu süzgeç olmadan: Sales.Kind = 'X'"]);
  const r2 = R('DIVIDE([Revenue], [Cost])'), q2 = stepQuery(r2, id(r2), t, []); assert.match(readSteps(q2, [null, 5, 0], t)[0], /Payda sıfır ya da boş/); assert.deepEqual(readSteps(q2, [2, 4, 2], t), []);
});
test('Eski ve yeni formül: yalnız farklı satırlar istenir', () => { const r = R('[Revenue] / [Cost]'), q = compareQuery(r, id(r), 'DIVIDE([Revenue], [Cost])', t, []); assert.match(q.dax, /MEASURE 'Sales'\[Yeni · Example\] =\s+DIVIDE/); assert.match(q.dax, /NOT \( \[Eski\] == \[Yeni\] \)/); });
test('Ölçü sınamaları: ayar dosyasından okunur, modelde olmayan söylenir, kaydedince kaybolmaz', () => {
  const metin = JSON.stringify({ version: 1, tests: [{ measure: 'Revenue', filters: { "Date[Year]": 2025, 'Sales[Kind]': ['Online', 'Store'] }, expect: 10 }, { measure: 'Cost', expect: null }, { measure: 'Yok', expect: 1 }, { measure: 'Cost', filters: { 'Date[Yok]': 1 }, expect: 1 }, { measure: 'Cost', expect: 'on' }, { expect: 1 }, { measure: 'Cost', expect: 1, filters: { Year: 1 } }] });
  const p = parseSettings(metin); assert.deepEqual(p.problems.map(x => x.code), ['testExpect', 'testMeasure', 'testFilter']); const S = mergeSettings([p.settings]); assert.equal(S.tests.length, 4); assert.equal(JSON.parse(settingsText(S)).tests.length, 7);
  const q = testQuery(R('1'), S.tests, t); assert.equal(q.rows.length, 2); assert.deepEqual(q.bad.map(b => b.why), ['Yok', 'Date[Yok]']);
  assert.match(q.dax, /CALCULATE\(\[Revenue\], 'Date'\[Year\] = 2025, 'Sales'\[Kind\] IN \{ "Online", "Store" \}\)/); assert.match(q.dax, /UNION\(/); assert.match(q.dax, /"Beklenen", BLANK\(\)/);
});
test('Ölçü sınamaları: hesaplanamayan bir ölçü ötekilerin sonucunu götürmez', async () => {
  const r = R('1'), q = testQuery(r, [{ measure: 'Revenue', expect: 10 }, { measure: 'Cost', expect: 5 }], t), z = await runTestQuery(async dax => (/\[Cost\]/.test(dax) ? { error: 'motor hatası', rows: [] } : { error: '', rows: [['1. Revenue', 10, 10, 0, t('tst.ok')]] }), r, q, t);
  assert.equal(z.error, ''); assert.deepEqual(z.failed.map(b => b.name), ['2. Cost']); assert.deepEqual(z.rows.map(k => k[4]), [t('tst.ok'), t('tst.fail')]);
});
test('Microsoft kuralları: adı yazılınca dosyasız açılır, bizim söylediğimiz tekrar edilmez', () => {
  assert.equal(JSON.parse(MS_RULES).length, 71); const p = parseSettings('{"version":1,"bpaFiles":["microsoft"]}'); assert.deepEqual(p.problems, []); assert.equal(p.settings.rules.length, 71);
  const r = R('[Revenue] / [Cost]'), H = checkedHealth(r, mergeSettings([p.settings])).found; assert.ok(H.some(f => f.group === 'bpa')); assert.ok(H.some(f => f.code === 'divide')); assert.ok(!H.some(f => /DIVIDE_FUNCTION/.test(f.code)));
  const kapali = parseSettings('{"version":1,"bpaFiles":["microsoft"],"off":["divide"]}').settings; assert.ok(checkedHealth(r, kapali).found.some(f => /DIVIDE_FUNCTION/.test(f.code)), 'bizimki kapalıysa hazır kural konuşur');
});

test('Hücre ve derinlik: süzgeç bütün satıra uygulanır, çağrılan ölçünün adımları altına yazılır', () => {
  const r = R('DIVIDE([Revenue], [Cost])'), F = readFilters(r, { 'Date[Year]': 2025, 'Sales[Kind]': ['A', 'B'], "'Date'[Date]": '2025-01-31T00:00:00' }); assert.equal(readFilters(r, { 'Date[Yok]': 1 }).bad, 'Date[Yok]');
  const q = stepQuery(r, id(r), t, [r.nodes.find(n => n.name === 'Year')], { deep: 3, filters: F.list }); assert.equal(q.by, '', 'tek hücrede kırılım yok');
  assert.match(q.total, /FILTER\(\s*SUMMARIZECOLUMNS\(\s*'Date'\[Year\],\s*'Date'\[Date\],\s*TREATAS\(\{ "A", "B" \}, 'Sales'\[Kind\]\)/); assert.match(q.total, /'Date'\[Year\] = 2025 && /); assert.match(q.total, /'Date'\[Date\] = DATE\(2025, 1, 31\)/);
  assert.match(stepQuery(r, id(r), t, [], { filters: [[r.nodes.find(n => n.name === 'Kind'), null]] }).total, /ISBLANK\('Sales'\[Kind\]\)/); assert.equal(q.each.length, q.steps.length + 1);
  const M = ornekModel({ x: '[Ara] * 2' }); M.model.tables[0].measures.push({ name: 'Ara', expression: 'DIVIDE([Revenue], [Cost])' }); const r2 = analyze({ label: 'm', model: modelFromBim(M), reports: [] }), q2 = stepQuery(r2, id(r2), t, [], { deep: 3 });
  const no = q2.steps.map(s => s.no); assert.ok(no.includes('1.1') && no.includes('1.2'), no.join()); const satir = [null, ...q2.steps.map(s => (s.no === '1.1' ? 5 : s.no.startsWith('1') ? null : 3))];
  const l = readSteps(q2, satir, t); assert.ok(l.some(x => /Boşalan ilk adım: 1\. /.test(x)) && l.some(x => /Payda sıfır ya da boş: 1\.2\. /.test(x)), l.join(' | '));
});
test('Tek başına çalışmayan adım ayrılır, kalanı görünür; yalnız yorumdan oluşan ölçü bozmaz', async () => {
  const r = R('DIVIDE([Revenue], [Cost])'), c = [r.nodes.find(n => n.name === 'Year')], z = await runStepQuery(async dax => (/\[Cost\]/.test(dax) ? { error: 'tek değer bekleniyordu', rows: [] } : { error: '', rows: [[1, 2]] }), skip => stepQuery(r, id(r), t, c, { skip }));
  assert.deepEqual(z.bad.map(b => b.name), ['2. Payda']); assert.deepEqual(z.total, [1, 2]); assert.deepEqual(z.q.steps.map(s => s.name), ['1. Pay']);
  const y = R('// yalnız not'); assert.deepEqual(stepsOf(y, id(y), t), []); assert.match(compareQuery(y, id(y), '// not', t, []).total, /=\s+BLANK\(\)/);
});
/* --- Rapor görünümü --- */
const L = v => ({ expr: { Literal: { Value: v } } }), renk = h => ({ solid: { color: L(`'${h}'`) } }), T = (i, p = 0) => ({ solid: { color: { expr: { ThemeDataColor: { ColorId: i, Percent: p } } } } });
const BASE = { path: 'StaticResources/SharedResources/BaseThemes/Ana.json', json: { foreground: '#252423', background: '#FFFFFF', dataColors: ['#118DFF'], visualStyles: { '*': { '*': { background: [{ show: true, transparency: 0 }] } }, page: { '*': { background: [{ transparency: 100 }] } } } } };
function rapor(visuals, { tema = [BASE], ozel = null, sayfa = {}, sayfalar = ['P1'], acik = null } = {}) {
  const f = [{ path: 'definition/report.json', text: JSON.stringify({ themeCollection: { baseTheme: { name: 'Ana' }, ...(ozel ? { customTheme: { name: ozel } } : {}) } }) }, { path: 'definition/pages/pages.json', text: JSON.stringify({ pageOrder: sayfalar, activePageName: acik || sayfalar[0] }) }];
  sayfalar.forEach((p, i) => { f.push({ path: `definition/pages/${p}/page.json`, text: JSON.stringify({ name: p, displayName: p, width: 1280, height: 720, ...(i ? {} : sayfa) }) }); if (!i) visuals.forEach((v, j) => f.push({ path: `definition/pages/${p}/visuals/v${j}/visual.json`, text: JSON.stringify({ name: 'v' + j, position: { x: j * 100, y: 0, width: 90, height: 90, tabOrder: j, ...(v.pos || {}) }, ...(v.ust || {}), visual: { visualType: v.tip || 'textbox', objects: v.objects, visualContainerObjects: v.kutu } }) })); });
  return analyze({ label: 'r', model: null, reports: [readPbirTexts(f, 'r', tema)] });
}
const yazi = (color, o = {}) => ({ objects: { general: [{ properties: { paragraphs: [{ textRuns: [{ value: 'Ag', textStyle: { fontSize: '10pt', color } }] }] } }] }, ...o }), kod = (r, c) => (modelHealth(r).find(f => f.code === c) || { items: [] }).items;
test('Karşıtlık: renk temadan, tondan ve sayfa zemininden de bulunur', () => {
  assert.equal(kod(rapor([yazi('#BBBBBB')]), 'lowContrast').length, 1, 'beyaz zemin ana temadan'); assert.equal(kod(rapor([yazi('#252423')]), 'lowContrast').length, 0);
  assert.equal(kod(rapor([yazi(T(1), { kutu: { background: [{ properties: { color: T(0, -0.6) } }] } })]), 'lowContrast')[0].c, '#000000 / #666666');
  const sayfa = { objects: { background: [{ properties: { color: renk('#202020'), transparency: L('0D') } }] } }, kutu = { background: [{ properties: { show: L('false') } }] };
  assert.equal(kod(rapor([yazi('#252423', { kutu })], { sayfa }), 'lowContrast').length, 1, 'saydam kutuda sayfa görünür');
});
test('Karşıtlık: zemin kesin değilse susar', () => {
  const kutu = { background: [{ properties: { show: L('false') } }] }, altta = { tip: 'image', pos: { x: 0, y: 0, width: 400, height: 400 } };
  assert.equal(kod(rapor([yazi('#BBBBBB', { kutu }), altta]), 'lowContrast').length, 0, 'altında resim var'); assert.equal(kod(rapor([yazi('#BBBBBB')], { tema: [] }), 'lowContrast').length, 0, 'tema dosyası yok');
  assert.equal(kod(rapor([yazi('#BBBBBB')], { ozel: 'Kurum' }), 'lowContrast').length, 0, 'kurum teması okunamadı, zemin değişmiş olabilir');
  assert.equal(kod(rapor([yazi('#BBBBBB', { kutu: { background: [{ properties: { color: { solid: { color: { expr: { Measure: {} } } } } } }] } })]), 'lowContrast').length, 0, 'zemin ölçüye bağlı');
  assert.equal(kod(rapor([yazi('#BBBBBB', { ust: { isHidden: true } })]), 'lowContrast').length, 0, 'gizli görsel');
});
test('Karşıtlık: düğme yazısı bakılır, boş başlık ve alt başlık sayılmaz', () => {
  const dugme = { tip: 'actionButton', objects: { text: [{ properties: { show: L('true') } }, { selector: { id: 'default' }, properties: { text: L("'Git'"), fontColor: renk('#FFFFFF') } }], fill: [{ properties: { show: L('true') } }, { selector: { id: 'default' }, properties: { fillColor: renk('#E9ECF0') } }] } };
  assert.equal(kod(rapor([dugme]), 'lowContrast').length, 1);
  const bos = JSON.parse(JSON.stringify(dugme)); bos.objects.text[1].properties.text = L("''"); assert.equal(kod(rapor([bos]), 'lowContrast').length, 0, 'üzerinde yazı yok'); delete bos.objects.text[1].properties.text; assert.equal(kod(rapor([bos]), 'lowContrast').length, 0);
  const uzeri = JSON.parse(JSON.stringify(dugme)); uzeri.objects.fill[1].properties.fillColor = renk('#202020'); assert.equal(kod(rapor([uzeri]), 'lowContrast').length, 0); uzeri.objects.fill.push({ selector: { id: 'hover' }, properties: { fillColor: renk('#F5F5F5') } }); assert.equal(kod(rapor([uzeri]), 'lowContrast').length, 1, 'fare üzerindeyken okunmuyor');
  const baslik = text => ({ tip: 'card', kutu: { title: [{ properties: { show: L('true'), text: L(text), fontColor: renk('#FFFFFF') } }], subTitle: [{ properties: { show: L('true'), fontColor: renk('#FFFFFF') } }] } });
  assert.equal(kod(rapor([baslik("' '")]), 'lowContrast').length, 0); assert.equal(kod(rapor([baslik("'Ciro'")]), 'lowContrast').length, 1);
});
test('Klavye sırası, açılış sayfası, seçili dilimleyici, adsız sayfa: model olmadan da söylenir', () => {
  const g = (x, y, tab) => ({ tip: 'barChart', pos: { x, y, width: 90, height: 90, tabOrder: tab } });
  assert.equal(kod(rapor([g(0, 0, 2), g(200, 0, 1), g(0, 300, 3)]), 'tabOrder').length, 1); assert.equal(kod(rapor([g(0, 0, 1), g(200, 0, 3), g(0, 300, 2)]), 'tabOrder').length, 0);
  assert.equal(kod(rapor([], { sayfalar: ['Özet', 'Ayrıntı'], acik: 'Ayrıntı' }), 'savedPage')[0].page, 'Ayrıntı'); assert.equal(kod(rapor([], { sayfalar: ['Özet', 'Ayrıntı'] }), 'savedPage').length, 0);
  const dilim = { tip: 'slicer', objects: { general: [{ properties: { filter: { filter: { Where: [{ Condition: {} }] } } } }] } }; assert.equal(kod(rapor([dilim]), 'savedPick')[0].n, 1);
  assert.deepEqual(kod(rapor([], { sayfalar: ['Sayfa 2', 'Duplicate of Özet', 'Page Views', 'Özet'] }), 'pageName').map(x => x.page), ['Sayfa 2', 'Duplicate of Özet']);
});
test('Sunucu adı: aynı ad üç ve daha çok sorguda elle yazılıysa bir satır', () => {
  const M = ornekModel({}), q = M.model.tables[2].partitions[0]; assert.deepEqual(kod(analyze({ label: 'm', model: modelFromBim(M), reports: [] }), 'fixedServer'), []);
  M.model.tables.push({ name: 'Third', columns: [{ name: 'A', dataType: 'string', sourceColumn: 'A' }], partitions: [{ ...q, name: 'Third' }] }); assert.deepEqual(kod(analyze({ label: 'm', model: modelFromBim(M), reports: [] }), 'fixedServer'), [{ k: 'srv01', n: 3 }]);
});
