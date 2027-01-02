// İş hatası kuralları (1.11.0): her kural hatalı yazımda konuşur, hemen yanındaki doğru yazımda susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth, HEALTH_RULES } from '../web/js/health.js';
import { proofHtml, healthHtml } from '../web/js/docview.js';
import { parseSettings, checkedHealth } from '../web/js/settings.js';
import { makeT } from '../web/js/i18n.js';
import { readPbirTexts } from '../web/js/core.js';
import { contrast } from '../web/js/okunurluk.js';
import { ORNEK, ornekModel } from '../tools/kural-ornekleri.mjs';

const enc = s => new TextEncoder().encode(JSON.stringify(s));
const oku = async bim => analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: [{ path: 'model.bim', read: async () => enc(bim) }] })]).projects[0]);
const kodlar = async o => modelHealth(await oku(ornekModel(o))).map(f => f.code);

test('Örnek model temiz: yalnız kurulan hata bulunur', async () => { assert.deepEqual(await kodlar({}), []); });
for (const [code, o] of Object.entries(ORNEK)) test(`${code}: hatalı yazımda bulur, düzelmişinde susar`, async () => {
  assert.ok((await kodlar({ ...o, x: o.kotu })).includes(code), 'bulmalıydı');
  const k = await kodlar({ ...o, x: o.iyi }); assert.deepEqual(k.filter(c => !(o.yan || []).includes(c)), [], 'düzelmiş yazımda başka uyarı da çıkmamalı');
});

const olcu = (x, ad = 'Ölçü', f) => kodlar({ x, ad, format: f });
test('Koşul mantığı: uç değerler, ters yazım, ayraç, NOT, değişken, rol süzgeci', async () => {
  for (const x of ['IF ( [Revenue] = 0 && [Revenue] < 4, 1 )', 'IF ( [Revenue] >= 5 && [Revenue] <= 5, 1 )', 'IF ( [Revenue] > 1 || [Revenue] < 0, 1 )', "CALCULATE ( [Revenue], Sales[Kind] = \"A\" || Sales[Kind] = \"B\" )", "CALCULATE ( [Revenue], Sales[Kind] <> \"A\" && Sales[Kind] <> \"B\" )", "CALCULATE ( [Revenue], Sales[Kind] = \"A\", 'Product'[Name] = \"B\" )", "CALCULATE ( [Revenue], NOT Sales[Kind] = \"A\" && NOT Sales[Kind] = \"B\" )", 'VAR s = [Revenue] RETURN IF ( s > 10 && s < 20, 1 )', 'IF ( MAX ( 2, [Revenue] ) = 1 && MAX ( 3, [Revenue] ) > 2, 1 )']) assert.deepEqual(await olcu(x), [], x);
  for (const x of ['IF ( [Revenue] > 5 && [Revenue] < 5, 1 )', 'IF ( [Revenue] > 5 && 5 > [Revenue], 1 )', 'IF ( ( [Revenue] >= 9 ) && ( [Revenue] <= 3 ), 1 )', 'IF ( [Revenue] = 1 && [Revenue] <> 1, 1 )', 'CALCULATE ( [Revenue], KEEPFILTERS ( Sales[Kind] = "A" ), Sales[Kind] = "B" )', 'CALCULATE ( [Revenue], FILTER ( ALL ( Sales[Kind] ), Sales[Kind] = "A" && Sales[Kind] = "B" ) )']) assert.deepEqual(await olcu(x), ['neverTrue'], x);
  for (const x of ['IF ( [Revenue] > 5 || [Revenue] <= 5, 1 )', 'IF ( [Units] > 1 && [Revenue] <> 1 || [Revenue] <> 2, 1 )', 'CALCULATE ( [Revenue], FILTER ( ALL ( Sales[Kind] ), Sales[Kind] = Sales[Kind] ) )']) assert.deepEqual(await olcu(x), ['alwaysTrue'], x);
  assert.deepEqual(await kodlar({ rol: 'Product[Name] = "A" && Product[Name] = "B"' }), ['neverTrue']);
});
test('Susması gereken yakın yazımlar', async () => {
  for (const [x, ad, f] of [
    ['VAR SmartMin = [Revenue] VAR SmartMax = SmartMin * 2 RETURN SmartMin + SmartMax - SmartMax', 'X'],
    ['DIVIDE ( [Revenue] - [Cost], [Revenue] )', 'Margin', '0%'],                       // marj: payda doğru
    ['SUMX ( Sales, DIVIDE ( Sales[Qty], SUM ( Sales[Qty] ) ) )', 'Pay'],                            // satırın payı
    ['SUMX ( VALUES ( Sales[Kind] ), CALCULATE ( SUM ( Sales[Qty] ) ) )', 'T'],
    ['DIVIDE ( [Revenue], [Cost] ) * 100', 'Endeks', '0.0'], ['DIVIDE ( [Revenue], [Cost] ) * 100', 'Endeks', '0.0"%"'],
    ["CALCULATE ( [Revenue], DATEADD ( 'Date'[Date], -1, YEAR ) )", 'Revenue PY'], ["CALCULATE ( [Revenue], DATEADD ( 'Date'[Date], -12, MONTH ) )", 'Revenue LY'], ["CALCULATE ( [Revenue], DATEADD ( 'Date'[Date], 1, YEAR ) )", 'Next Year Revenue'],
    ["TOTALYTD ( [Revenue], 'Date'[Date] ) - TOTALMTD ( [Revenue], 'Date'[Date] )", 'YTD before this month'],
    ['COUNT ( Sales[ProductID] )', 'Sales rows'], ['CALCULATE ( [Revenue], DATESINPERIOD ( \'Date\'[Date], MAX ( \'Date\'[Date] ), -365, DAY ) )', 'Rolling 365'],
    ['SWITCH ( SELECTEDVALUE ( Sales[Kind] ), "Revenue", [Revenue], "Turnover", [Revenue], "Cost", [Cost], "Units", [Units] )', 'Seçilen']
  ]) assert.deepEqual(await olcu(x, ad, f), [], ad + ': ' + x);
  assert.deepEqual(await olcu('VAR SmartMin = [Revenue] VAR SmartMax = SmartMin * 2 RETURN SmartMin', 'Axis Smart Min'), ['unusedVar'], 'ad döndürülen değişkeni söylüyor');
});
test('Uzun girdi: derin ayraç ve binlerce dal takılmaz', async () => {
  const derin = '('.repeat(3000) + '[Revenue] > 1' + ')'.repeat(3000), dallar = 'SWITCH ( TRUE (), ' + Array.from({ length: 3000 }, (_, i) => `[Revenue] = ${i}, ${i}`).join(', ') + ', 0 )', t0 = Date.now();
  await olcu(`IF ( ${derin}, 1 )`); await olcu(dallar); await olcu('IF ( ' + Array.from({ length: 800 }, (_, i) => `[Revenue] <> ${i}`).join(' && ') + ', 1 )');
  assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
});
test('Ekran: formül hatalı yeri boyar, arama ve konu özeti çıkar', async () => {
  assert.equal(proofHtml('CALCULATE(\n  [A],\n  T[c]="x",\n  T[c] = "y")', 'T[c] = "x", T[c] = "y"'), 'CALCULATE(\n  [A],\n  <mark>T[c]=&quot;x&quot;</mark>,\n  <mark>T[c] = &quot;y&quot;</mark>)');
  assert.equal(proofHtml('<b>', ''), '&lt;b&gt;'); assert.equal(proofHtml('DIVIDE ( [İade], [İade] )', 'DIVIDE([İade], [İade])').replace(/<\/?mark>/g, ''), 'DIVIDE ( [İade], [İade] )');
  const bim = ornekModel({ x: 'DIVIDE ( [Revenue], [Revenue] )' }); bim.model.tables[0].measures.push({ name: 'İkinci', description: 'x', formatString: '0', expression: '[Revenue] / [Cost]' });
  const R = await oku(bim), t = makeT('tr'), ui = q => ({ ask: '', open: '', msg: '', err: '', names: [], dirty: 0, q });
  const hepsi = healthHtml(t, R, null, ui('')); assert.match(hepsi, /id="hFind"/); assert.match(hepsi, /data-hg="number"/); assert.match(hepsi, /data-fx="\d+" data-p="DIVIDE\(\[Revenue\], \[Revenue\]\)"/);
  const az = healthHtml(t, R, null, ui('ikinci')); assert.ok(az.includes('data-rule="divide"') && !az.includes('data-rule="sameSides"')); assert.match(healthHtml(t, R, null, ui('yokböyle')), new RegExp(t('hl.findNone')));
  assert.ok(!healthHtml(t, R).includes('hFind'), 'belgede düğme yok');
});
test('Ölçü ile sorgu aynı kuralda: satırın öğesi kaymaz, ölçü adıyla kabul edilir', async () => {
  const bim = ornekModel({ ...ORNEK.neverTrue, ad: 'Çelişen', x: ORNEK.neverTrue.kotu }); bim.model.tables[2].partitions[0].source.expression = 'let S = Sql.Database("a", "b"), T = Table.SelectRows(S, each [Name] = "A" and [Name] = "B") in T';
  const R = await oku(bim), f = modelHealth(R).find(x => x.code === 'neverTrue'); assert.equal(f.items.length, 2); assert.deepEqual(f.at.map(i => (i == null ? null : R.nodes[i].name)), ['Çelişen', null]);
  const { settings } = parseSettings(JSON.stringify({ accepted: [{ rule: 'neverTrue', item: 'Çelişen' }] })), c = checkedHealth(R, settings);
  assert.equal(c.accepted.length, 1); assert.deepEqual(c.found.find(x => x.code === 'neverTrue').at, [null]);
});
test('Bölme: paydası sıfır olamayan ya da sınanmış yazımda susar, sınama işe yaramıyorsa konuşur', async () => {
  const divide = async x => (await olcu(x)).includes('divide');
  for (const x of ['VAR n = 60 RETURN [Revenue] / n', 'VAR n = IF ( [Units] > 1, 6, 2 ) RETURN 1 / n', '1 / SWITCH ( [Units], 0, 6, 1, 2, 3 )', '[Revenue] / MAX ( [Units], 1 )', 'IF ( [Units] <> 0, [Revenue] / [Units] )', 'IF ( [Units] = 0, 1, [Revenue] / [Units] )', 'IF ( ISBLANK ( [Units] ), 1, [Revenue] / [Units] )', 'VAR n = [Units] RETURN IF ( n > 0, CALCULATE ( [Revenue] / n, Sales[Kind] = "A" ) )', 'IF ( [Units] > 0 && [Revenue] / [Units] < 20, 1 )', 'SWITCH ( TRUE (), [Units] = 0, 1, [Revenue] / [Units] )', '[Revenue] / ( -2.5 )']) assert.equal(await divide(x), false, x);
  for (const x of ['[Revenue] / [Units]', 'IF ( [Units] > 0, 1, [Revenue] / [Units] )', 'VAR n = 0 RETURN 1 / n', '1 / SWITCH ( [Units], 0, 6, 1, 2 )', 'IF ( [Units] <> 0, CALCULATE ( [Revenue] / [Units], Sales[Kind] = "A" ) )', 'IF ( [Units] > 0 || [Cost] > 0, [Revenue] / [Units] )', 'VAR n = [Units] RETURN [Revenue] / n']) assert.equal(await divide(x), true, x);
});
test('Tarih: pencere, sıra numarası ve ay başı sayılmaz', async () => {
  const d = "'Date'[Date]"; for (const x of [`MAX ( 'Date'[MonthNo] ) - 365`, `DATE ( YEAR ( TODAY () ) - 1, MONTH ( TODAY () ), 1 )`, `COUNTROWS ( FILTER ( ALL ( ${d} ), ${d} >= TODAY () - 365 ) )`, `CALCULATE ( [Revenue], DATESINPERIOD ( ${d}, TODAY (), -365, DAY ) )`, `TODAY () - 30`, `CALCULATE ( [Revenue], ${d} = DATE ( 2024, 2, 29 ) )`]) assert.deepEqual((await olcu(x)).filter(c => /fixedDays|leapDay/.test(c)), [], x);
  for (const [x, k] of [[`MAX ( ${d} ) - 365`, 'fixedDays'], [`VAR g = MAX ( ${d} ) RETURN g + 366`, 'fixedDays'], [`IF ( MOD ( YEAR ( TODAY () ), 4 ) = 0, 366, 365 )`, 'leapDay'], [`IF ( MONTH ( TODAY () ) = 2 && DAY ( TODAY () ) = 29, 1 )`, 'leapDay'], [`DATE ( YEAR ( TODAY () ), 2, 28 )`, 'leapDay']]) assert.ok((await olcu(x)).includes(k), x);
});
test('Değişken kapsamı: içteki aynı adlı değişken dıştakini örter; RETURN [Ölçü] tablo sanılmaz', async () => {
  assert.deepEqual(await olcu('VAR x = 1 RETURN ( VAR x = 2 RETURN x )'), ['unusedVar']); assert.deepEqual(await olcu('VAR a = 2 RETURN [Revenue] * a'), []); assert.deepEqual(await olcu('VAR a = VAR b = 1 RETURN b + 1 RETURN a + [Units]'), []);
});
test('Çağrılmayan işlev, DirectQuery sütununda LOOKUPVALUE', async () => {
  const b = ornekModel({ x: 'Kdv.Ekle ( [Revenue] )' }); b.model.functions = [{ name: 'Kdv.Ekle', expression: '( x ) => x * 1.2' }, { name: 'Eski.Hesap', expression: '( x ) => x' }]; assert.deepEqual(modelHealth(await oku(b)).find(f => f.code === 'unusedFunc')?.items, ['Eski.Hesap']);
  const q = ornekModel({ tur: 'sutun', ad: 'Ürün', x: "LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], 1 )" }); q.model.tables[0].partitions[0].mode = 'directQuery'; assert.ok(modelHealth(await oku(q)).some(f => f.code === 'lookupDq'));
});
test('Rapor: unutulan arama, okunmayan yazı, açılamayan gizli görsel', () => {
  const L = v => ({ expr: { Literal: { Value: v } } }), renk = h => ({ solid: { color: L(`'${h}'`) } }), alan = { queryState: { Values: { projections: [{ field: { Column: { Expression: { SourceRef: { Entity: 'S' } }, Property: 'C' } } }] } } };
  const g = (name, visual, ek = {}) => ({ path: `definition/pages/p/visuals/${name}/visual.json`, text: JSON.stringify({ name, position: { x: 0, y: 0, width: 100, height: 100 }, ...ek, ...(visual ? { visual } : {}) }) });
  const dil = on => ({ visualType: 'slicer', query: alan, objects: { general: [{ properties: { selfFilterEnabled: L(String(on)), selfFilter: { filter: { Where: [{ Condition: {} }] } } } }] } });
  const metin = (c, bg, boy = '10pt') => ({ visualType: 'textbox', objects: { general: [{ properties: { paragraphs: [{ textRuns: [{ value: 'Not', textStyle: { color: c, fontSize: boy } }] }] } }] }, visualContainerObjects: { background: [{ properties: { show: L('true'), color: renk(bg), transparency: L('0D') } }] } });
  const rapor = mark => readPbirTexts([{ path: 'definition/pages/p/page.json', text: '{"name":"p","displayName":"P","width":1280,"height":720}' }, g('a', dil(true)), g('b', dil(false)), g('c', metin('#B3B0AD', '#FFFFFF')), g('d', metin('#767676', '#FFFFFF')), g('e', metin('#8A8A8A', '#FFFFFF', '24pt')), g('grup', null, { visualGroup: { displayName: 'G' }, isHidden: true }), g('f', { visualType: 'card', query: alan }, { parentGroupName: 'grup' }), g('h', { visualType: 'card', query: alan }, { isHidden: true }), g('i', { visualType: 'card', query: alan }),
    { path: 'definition/bookmarks/m.bookmark.json', text: JSON.stringify({ name: 'm', displayName: 'M', explorationState: { activeSection: 'p', sections: { p: mark } } }) }], 'r');
  const r = rapor({}); assert.equal(r.search.length, 1); assert.deepEqual(r.faint.map(x => x.r), ['2.1']); assert.equal(r.hid.length, 2);
  assert.equal(rapor({ visualContainers: { h: { singleVisual: {} } }, visualContainerGroups: { grup: { isHidden: false } } }).hid.length, 0, 'yer imi açıyor'); assert.equal(rapor({ visualContainers: { h: { singleVisual: { display: { mode: 'hidden' } } } } }).hid.length, 2, 'yer imi de gizli tutuyor');
  assert.equal(contrast('#000000', '#FFFFFF').toFixed(1), '21.0');
});
test('Her iş hatası kuralının örneği ve iki dilde metni var', () => {
  const yeni = ['neverTrue', 'alwaysTrue', 'deadBranch', 'sameResult', 'sameSides', 'growthBase', 'varInCalc', 'sumInIter', 'sumProduct', 'wrongReturn', 'periodName', 'countFact', 'pctTwice', 'rangeGap', 'sortWrong', 'fixedDays', 'skippedStep', 'sameQuery', 'lookupRel', 'unusedVar', 'leapDay', 'lookupBidi', 'lookupIferror', 'countRows', 'refStyle'];
  yeni.forEach(c => { assert.ok(HEALTH_RULES.some(([k]) => k === c), c); assert.ok(ORNEK[c], c + ': örnek yok'); });
});
