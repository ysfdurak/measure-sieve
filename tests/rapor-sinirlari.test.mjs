// Rapor sınırları (1.10.0): PBI Inspector'ın varsayılan eşikleri, yeni (PBIR) ve eski (report.json) biçimde; en yakın doğru örnekte susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth } from '../web/js/health.js'; import { healthItems } from '../web/js/docview.js'; import { makeT } from '../web/js/i18n.js';

const BAK = ['manyPages', 'crowdedVisual', 'manyTopN', 'manyAdvanced', 'tallPage', 'ownColor', 'manyVisuals'];
const model = { model: { tables: [{ name: 'T', columns: [{ name: 'A', dataType: 'string', sourceColumn: 'A' }], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }] }] } };
const alan = { Column: { Expression: { SourceRef: { Entity: 'T' } }, Property: 'A' } }, hex = v => ({ dataPoint: [{ properties: { fill: { solid: { color: { expr: v } } } } }] });
const oku = async dosya => modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'M.SemanticModel/model.bim': model, ...dosya }).map(([p, v]) => ({ path: p, read: async () => new TextEncoder().encode(JSON.stringify(v)) })) })]).projects[0])).filter(f => BAK.includes(f.code));
const suz = (tip, dolu = true) => ({ filters: [{ name: 'f', field: alan, type: tip, ...(dolu ? { filter: { Version: 2, From: [], Where: [] } } : {}) }] });
// sayfalar: [{ ad, n: görsel sayısı, g: görsel alanları, s: sayfa alanları }]
const yeni = sayfalar => { const K = 'M.Report/definition/', o = { 'M.Report/definition.pbir': { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } }, [K + 'report.json']: {} };
  sayfalar.forEach((p, i) => { o[`${K}pages/p${i}/page.json`] = { name: 'p' + i, displayName: p.ad || 'S' + i, width: 1280, height: 720, displayOption: 'FitToPage', ...p.s };
    for (let k = 0; k < (p.n || 1); k++) o[`${K}pages/p${i}/visuals/v${k}/visual.json`] = { name: `v${i}_${k}`, position: { x: 0, y: 0, width: 100, height: 100 }, visual: { visualType: p.tip || 'barChart', query: { queryState: { Y: { projections: Array.from({ length: p.alan || 1 }, () => ({ field: alan, queryRef: 'T.A' })) } } }, ...(p.o ? { objects: p.o } : {}) }, ...(p.f ? { filterConfig: p.f } : {}), ...p.g }; }); return o; };
const eski = sayfalar => ({ 'M.Report/definition.pbir': { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } }, 'M.Report/report.json': { config: '{}', sections: sayfalar.map((p, i) => ({ name: 'p' + i, displayName: p.ad || 'S' + i, width: 1280, height: (p.s || {}).height || 720, displayOption: (p.s || {}).displayOption === 'ActualSize' ? 2 : 0, config: JSON.stringify((p.s || {}).visibility ? { visibility: 1 } : {}), filters: '[]',
  visualContainers: Array.from({ length: p.n || 1 }, (_, k) => ({ x: 0, y: 0, width: 100, height: 100, filters: JSON.stringify(p.f ? p.f.filters : []), config: JSON.stringify({ name: `v${i}_${k}`, singleVisual: { visualType: p.tip || 'barChart', projections: { Y: Array.from({ length: p.alan || 1 }, () => ({ queryRef: 'T.A' })) }, ...(p.o ? { objects: p.o } : {}), ...(p.g && p.g.isHidden ? { display: { mode: 'hidden' } } : {}) } }) })) })) } });

for (const [ad, yap] of [['PBIR', yeni], ['eski biçim', eski]]) test(`Rapor sınırları: ${ad}`, async () => {
  const kod = async s => (await oku(yap(s))).map(f => f.code), L = v => ({ Literal: { Value: v } });
  assert.deepEqual(await kod([{}]), []);
  assert.deepEqual(await kod(Array.from({ length: 11 }, () => ({}))), ['manyPages']); assert.deepEqual(await kod([...Array.from({ length: 10 }, () => ({})), { s: { visibility: 'HiddenInViewMode' } }]), [], 'gizli sayfa sayılmaz');
  assert.deepEqual(await kod([{ alan: 7 }]), ['crowdedVisual']); assert.deepEqual(await kod([{ alan: 6 }]), []); assert.deepEqual(await kod([{ alan: 12, tip: 'tableEx' }]), [], 'tablo çok sütunlu olabilir');
  assert.deepEqual(await kod([{ n: 5, f: suz('TopN') }]), ['manyTopN']); assert.deepEqual(await kod([{ n: 4, f: suz('TopN') }]), []);
  assert.deepEqual(await kod([{ n: 5, f: suz('Advanced') }]), ['manyAdvanced']); assert.deepEqual(await kod([{ n: 9, f: suz('Advanced', false) }]), [], 'boş süzgeç kartı');
  assert.deepEqual(await kod([{ s: { height: 1000, displayOption: 'ActualSize' } }]), ['tallPage']); assert.deepEqual(await kod([{ s: { height: 1600 } }]), ['tallPage']); assert.deepEqual(await kod([{ s: { height: 1000 } }]), [], 'ekrana sığdırılan yatay sayfa');
  assert.deepEqual(await kod([{ o: hex(L("'#FF0000'")) }]), ['ownColor']); assert.deepEqual(await kod([{ o: hex({ ThemeDataColor: { ColorId: 2, Percent: 0 } }) }]), []); assert.deepEqual(await kod([{ tip: 'textbox', o: hex(L("'#FF0000'")) }]), []);
  assert.deepEqual(await kod([{ n: 21 }]), ['manyVisuals']); assert.deepEqual(await kod([{ n: 21, g: { isHidden: true } }]), [], 'gizli görsel sorgu göndermez');
});
test('Rapor sınırları: metinler iki dilde', async () => {
  const H = await oku(yeni([...Array.from({ length: 11 }, () => ({})), { ad: 'Kalabalık', n: 5, alan: 7, f: suz('TopN'), o: hex({ Literal: { Value: "'#FF0000'" } }), s: { height: 1000, displayOption: 'ActualSize' } }]));
  assert.deepEqual(H.map(f => f.code).sort(), ['crowdedVisual', 'manyPages', 'manyTopN', 'ownColor', 'tallPage']);
  for (const d of ['tr', 'en']) for (const f of H) { const t = makeT(d); for (const m of [t('hl.' + f.code), t(`hl.${f.code}.why`), ...healthItems(t, f)]) assert.doesNotMatch(m, /hl\.|undefined|[{}]/, m); }
  assert.deepEqual(healthItems(makeT('tr'), H.find(f => f.code === 'tallPage')), ['Kalabalık: 1000 piksel, okuyucu kaydırmak zorunda']);
});
