// İş hatası kuralları (1.11.0): her kural hatalı yazımda konuşur, hemen yanındaki doğru yazımda susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth, HEALTH_RULES } from '../web/js/health.js';
import { proofHtml, healthHtml } from '../web/js/docview.js';
import { parseSettings, checkedHealth } from '../web/js/settings.js';
import { makeT } from '../web/js/i18n.js';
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
test('Her iş hatası kuralının örneği ve iki dilde metni var', () => {
  const yeni = ['neverTrue', 'alwaysTrue', 'deadBranch', 'sameResult', 'sameSides', 'growthBase', 'varInCalc', 'sumInIter', 'sumProduct', 'wrongReturn', 'periodName', 'countFact', 'pctTwice', 'rangeGap', 'sortWrong', 'fixedDays', 'skippedStep', 'sameQuery', 'lookupRel', 'unusedVar'];
  yeni.forEach(c => { assert.ok(HEALTH_RULES.some(([k]) => k === c), c); assert.ok(ORNEK[c], c + ': örnek yok'); });
});
