// Rapor bağlantıları ve sayfa kuralları (1.9.0): yeni (PBIR) ve eski (report.json) biçimde bulur, en yakın doğru örnekte susar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth } from '../web/js/health.js'; import { healthItems } from '../web/js/docview.js'; import { makeT } from '../web/js/i18n.js';

const YIL = new Date().getFullYear(), BAK = ['deadButton', 'deadBookmark', 'openPage', 'pinnedYear', 'emptyVisual', 'cutVisual', 'offPage', 'privacyOff', 'dynSource'];
const model = (o = {}) => ({ model: { ...o, tables: [{ name: 'T', columns: [{ name: 'Yıl', dataType: 'int64', sourceColumn: 'Yıl', summarizeBy: 'none' }], partitions: [{ mode: 'import', source: { type: 'm', expression: o.q || '#table({}, {})' } }] }] } });
const L = v => ({ expr: { Literal: { Value: v } } }), SR = { Expression: { SourceRef: { Entity: 'T' } } }, alan = { Column: { ...SR, Property: 'Yıl' } };
const bag = p => ({ visualLink: [{ properties: { show: L('true'), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? L(`'${v}'`) : v])) } }] });
const oku = async (dosya, m = model()) => {
  const entries = Object.entries({ 'M.SemanticModel/model.bim': m, ...dosya }).map(([p, v]) => ({ path: p, read: async () => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v)) }));
  return modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries })]).projects[0])).filter(f => BAK.includes(f.code));
};
const K = 'M.Report/definition/';
const pbir = (o = {}) => ({ 'M.Report/definition.pbir': { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } }, [K + 'report.json']: { filterConfig: o.rapor || {} },
  [K + 'pages/pages.json']: { pageOrder: ['a', 'b'], activePageName: 'a', ...o.sira }, [K + 'pages/a/page.json']: { name: 'a', displayName: 'Özet', width: 1280, height: 720, ...o.a }, [K + 'pages/b/page.json']: { name: 'b', displayName: 'Ayrıntı', width: 1280, height: 720, ...o.b },
  [K + 'pages/a/visuals/v1/visual.json']: { name: 'v1', position: { x: 0, y: 0, width: 200, height: 100, ...o.yer }, visual: { visualType: 'tableEx', query: { queryState: { Values: { projections: [{ field: alan, queryRef: 'T.Yıl' }] } } }, ...o.v } },
  [K + 'pages/a/visuals/d/visual.json']: { name: 'd', position: { x: 0, y: 0, width: 50, height: 50 }, visual: { visualType: 'actionButton', visualContainerObjects: o.dugme || {} } },
  ...(o.imler || []).reduce((s, b, i) => ({ ...s, [`${K}bookmarks/${i}.bookmark.json`]: { name: 'im' + i, displayName: 'İm ' + i, ...b } }), {}) });
const kod = async (...x) => (await oku(...x)).map(f => f.code);
const yilSuz = (yillar, sutun = alan) => ({ filters: [{ name: 'f', field: sutun, type: 'Categorical', filter: { Version: 2, From: [{ Name: 't', Entity: 'T', Type: 0 }], Where: [{ Condition: { In: { Expressions: [{ Column: { Expression: { SourceRef: { Source: 't' } }, Property: sutun.Column.Property } }], Values: yillar.map(y => [{ Literal: { Value: y + 'L' } }]) } } }] } }] });

test('Doğru kurulmuş rapor: hiçbiri çıkmaz', async () => {
  assert.deepEqual(await kod(pbir({ imler: [{ explorationState: { activeSection: 'b' }, options: { applyOnlyToTargetVisuals: true, targetVisualNames: ['v1', 'silinmis'] } }], dugme: bag({ type: 'PageNavigation', navigationSection: 'b' }) })), []);
  assert.deepEqual(await kod(pbir({ imler: [{ explorationState: { activeSection: 'a' } }], dugme: bag({ type: 'Bookmark', bookmark: 'im0' }) })), []);
});
test('Düğme: hedef boş ya da silinmiş; eylem kapalı, geri, ölçüye bağlı adres susar', async () => {
  const f = await oku(pbir({ dugme: bag({ type: 'PageNavigation' }) })); assert.deepEqual(f.map(x => x.code), ['deadButton']);
  assert.deepEqual(healthItems(makeT('tr'), f[0]), ['Özet: düğme (sayfaya git, hedef seçilmemiş)']); assert.deepEqual(healthItems(makeT('en'), f[0]), ['Özet: button (page navigation, no destination)']);
  for (const d of [bag({ type: 'PageNavigation', navigationSection: 'yok' }), bag({ type: 'Bookmark', bookmark: 'yok' }), bag({ type: 'WebUrl' })]) assert.deepEqual(await kod(pbir({ dugme: d })), ['deadButton']);
  for (const d of [bag({ type: 'Back' }), bag({ type: 'PageNavigation', show: L('false') }), bag({ type: 'WebUrl', webUrl: { expr: { Measure: { ...SR, Property: 'Adres' } } } })]) assert.deepEqual(await kod(pbir({ dugme: d })), []);
});
test('Yer imi: sayfası ya da seçili görsellerinin hepsi silinmiş', async () => {
  assert.deepEqual(await kod(pbir({ imler: [{ explorationState: { activeSection: 'yok' } }] })), ['deadBookmark']);
  assert.deepEqual(await kod(pbir({ imler: [{ explorationState: { activeSection: 'a' }, options: { applyOnlyToTargetVisuals: true, targetVisualNames: ['x', 'y'] } }] })), ['deadBookmark']);
  assert.deepEqual(await kod(pbir({ imler: [{ explorationState: { activeSection: 'yok' }, options: { suppressActiveSection: true } }] })), [], 'sayfa değiştirmeyen yer imi');
});
test('Açılış sayfası gizli ya da yok; görünen detaya inme sayfası gizli sayılmaz', async () => {
  assert.deepEqual(await kod(pbir({ a: { visibility: 'HiddenInViewMode' } })), ['openPage']); assert.deepEqual(await kod(pbir({ sira: { activePageName: 'yok' } })), ['openPage']);
  assert.deepEqual(await kod(pbir({ a: { pageBinding: { type: 'Drillthrough', name: 'p' } } })), []); assert.deepEqual(await kod(pbir({ sira: { activePageName: undefined } })), []);
});
test('Raporun bir parçası okunamadıysa "silinmiş" denmez', async () => {
  const r = pbir({ dugme: bag({ type: 'PageNavigation', navigationSection: 'c' }), imler: [{ explorationState: { activeSection: 'c' } }] }); r[K + 'pages/c/page.json'] = '<<<<<<< HEAD';
  assert.deepEqual(await kod(r), []);
});
test('Sabit yıl: yalnız süzgeç bölmesi ve yakın yıl; gelecek yıl ya da eski veri susar', async () => {
  const f = await oku(pbir({ a: { filterConfig: yilSuz([YIL - 2, YIL - 1]) } })); assert.deepEqual(f.map(x => x.code), ['pinnedYear']); assert.deepEqual(healthItems(makeT('en'), f[0]), [`Özet: Yıl, latest year ${YIL - 1}`]);
  assert.deepEqual(healthItems(makeT('tr'), (await oku(pbir({ rapor: yilSuz([YIL]) })))[0]), [`Rapor süzgeci: Yıl, son yıl ${YIL}`]);
  assert.deepEqual(await kod(pbir({ a: { filterConfig: yilSuz([YIL, YIL + 1]) } })), []); assert.deepEqual(await kod(pbir({ a: { filterConfig: yilSuz([2013]) } })), []);
  assert.deepEqual(await kod(pbir({ a: { filterConfig: yilSuz([YIL], { Column: { ...SR, Property: 'Şube No' } }) } })), [], 'yıl olmayan sütun');
  assert.deepEqual(await kod(pbir({ v: { objects: { general: [{ properties: { filter: { filter: yilSuz([YIL]).filters[0].filter } } }] } } })), [], 'dilimleyicideki seçim okuyucunundur');
});
test('Alansız görsel ve kenardan taşan görsel', async () => {
  assert.deepEqual(await kod(pbir({ v: { query: undefined } })), ['emptyVisual']); assert.deepEqual(await kod(pbir({ v: { query: undefined, visualType: 'textbox' } })), []); assert.deepEqual(await kod(pbir({ v: { query: undefined, visualType: 'Ozel123' } })), []);
  const f = await oku(pbir({ yer: { x: 1130 } })); assert.deepEqual(f.map(x => x.code), ['cutVisual']); assert.match(healthItems(makeT('tr'), f[0])[0], /%25 dışarıda/);
  assert.deepEqual(await kod(pbir({ yer: { x: 1082 } })), [], 'iki piksel taşma söylenmez'); assert.deepEqual(await kod(pbir({ yer: { x: 1300 } })), ['offPage']);
});
test('Eski biçim (report.json): düğme, yer imi, açılış sayfası, sabit yıl, alansız görsel', async () => {
  const kutu = (name, sv) => ({ x: 0, y: 0, width: 100, height: 100, config: JSON.stringify({ name, singleVisual: sv }) }), dolu = { visualType: 'card', projections: { Values: [{ queryRef: 'T.Yıl' }] }, prototypeQuery: { Version: 2, From: [{ Name: 't', Entity: 'T' }], Select: [{ Column: { Expression: { SourceRef: { Source: 't' } }, Property: 'Yıl' } }] } };
  const rapor = (o = {}) => ({ 'M.Report/definition.pbir': { version: '1.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } }, 'M.Report/report.json': { config: JSON.stringify({ activeSectionIndex: o.ac || 0, bookmarks: o.im || [] }), sections: [
    { name: 'a', displayName: 'Özet', ordinal: 0, width: 1280, height: 720, filters: JSON.stringify(o.suz ? yilSuz([YIL]).filters : []), visualContainers: [kutu('v1', o.v || dolu), kutu('d', { visualType: 'actionButton', vcObjects: o.dugme || {} })] },
    { name: 'b', displayName: 'Gizli', ordinal: 1, width: 1280, height: 720, config: JSON.stringify({ visibility: 1 }), visualContainers: [] }] } });
  assert.deepEqual(await kod(rapor({ im: [{ name: 'i', displayName: 'İ', explorationState: { activeSection: 'b' } }], dugme: bag({ type: 'Bookmark', bookmark: 'i' }) })), []);
  assert.deepEqual(await kod(rapor({ im: [{ displayName: 'Grup', children: [{ name: 'i', displayName: 'İ', explorationState: { activeSection: 'yok' } }] }], dugme: bag({ type: 'Bookmark', bookmark: 'j' }), ac: 1, suz: true, v: { visualType: 'card' } })), ['deadButton', 'deadBookmark', 'openPage', 'pinnedYear', 'emptyVisual']);
});
test('Gizlilik düzeyi ayarı iki model biçiminde okunur', async () => {
  const f = await oku({}, model({ dataAccessOptions: { fastCombine: true } })); assert.deepEqual(f.map(x => x.code), ['privacyOff']); assert.deepEqual(healthItems(makeT('en'), f[0]), ['On in this file']);
  assert.deepEqual(await kod({}, model({ dataAccessOptions: { legacyRedirects: true } })), []);
  const tmdl = async s => { const e = Object.entries({ 'M.SemanticModel/definition/model.tmdl': `model Model\n\tculture: tr-TR\n\tdataAccessOptions\n${s}\t\tlegacyRedirects\n\nref table T\n`, 'M.SemanticModel/definition/tables/T.tmdl': 'table T\n\n\tcolumn A\n\t\tsourceColumn: A\n' }).map(([p, v]) => ({ path: p, read: async () => new TextEncoder().encode(v) })); return modelHealth(analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: e })]).projects[0])).map(x => x.code).includes('privacyOff'); };
  assert.equal(await tmdl('\t\tfastCombine\n'), true); assert.equal(await tmdl(''), false);
});
test('Komut satırı 3.000 ölçülü modelde saniyeler içinde biter ve satırı doğru yazar', async () => {
  const kok = await fs.mkdtemp(path.join(os.tmpdir(), 'ms-buyuk-')), d = path.join(kok, 'M.SemanticModel', 'definition', 'tables'); await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(d, '..', 'model.tmdl'), 'model Model\n\tculture: tr-TR\n\nref table T\n');
  const govde = Array.from({ length: 3000 }, (_, i) => `\tmeasure 'Ö ${i}' =\n\t\t\tVAR a = SUM(T[A])\n${'\t\t\tVAR b = 1\n'.repeat(20)}\t\t\tRETURN a / COUNTROWS(T) + ${i}\n\t\tformatString: 0.0\n`).join('\n');
  await fs.writeFile(path.join(d, 'T.tmdl'), `table T\n\n${govde}\n\tcolumn A\n\t\tdataType: int64\n\t\tsourceColumn: A\n`);
  const json = path.join(kok, 'c.json'), t0 = Date.now(), r = spawnSync(process.execPath, [fileURLToPath(new URL('../mcp/cli.mjs', import.meta.url)), path.join(kok, 'M.SemanticModel'), '--esik', 'yok', '--json', json], { encoding: 'utf8', timeout: 60000 });
  const sure = Date.now() - t0; assert.equal(r.status, 0, r.stderr); const b = JSON.parse(await fs.readFile(json, 'utf8')).findings.find(x => x.rule === 'divide' && x.item === 'Ö 2999');
  assert.ok(b && b.line > 2999 * 24, JSON.stringify(b)); assert.ok(sure < 30000, `${sure} ms`); await fs.rm(kok, { recursive: true, force: true });
});
