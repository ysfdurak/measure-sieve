// Ekip ayarları (measure-sieve.json): bilerek kabul, kapalı kural, önem, kuruma özel kural. Ekran, komut satırı ve MCP aynı dosyayı okur.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { parseSettings, mergeSettings, settingsText, checkedHealth, itemKey, problemNote, emptySettings } from '../web/js/settings.js';
import { proposeFixes } from '../web/js/fixes.js'; import { healthHtml } from '../web/js/docview.js'; import { makeT, noteText } from '../web/js/i18n.js'; import { analyzePaths, stampOf } from '../mcp/files.mjs';

const CLI = fileURLToPath(new URL('../mcp/cli.mjs', import.meta.url)), enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const MODEL = { model: { tables: [{ name: 'Satış', columns: [{ name: 'Tutar', dataType: 'double', sourceColumn: 'Tutar', summarizeBy: 'sum' }, { name: 'Sipariş ID', dataType: 'int64', sourceColumn: 'ID', summarizeBy: 'sum' }],
  measures: [{ name: 'Oran A', expression: 'SUM(Satış[Tutar]) / COUNTROWS(Satış)', formatString: '0.0' }, { name: 'Oran B', expression: 'SUM(Satış[Tutar]) / DISTINCTCOUNT(Satış[Sipariş ID])', formatString: '0.0', description: 'Sepet' }, { name: '_eski', expression: 'SUM(Satış[Tutar])', formatString: '0' }], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }] }] } };
const kutu = (name, alt) => ({ x: 0, y: 0, width: 100, height: 100, config: JSON.stringify({ name, singleVisual: { visualType: 'card', ...(alt !== undefined ? { vcObjects: { general: [{ properties: { altText: { expr: { Literal: { Value: `'${alt}'` } } } } }] } } : {}), prototypeQuery: { From: [{ Name: 's', Entity: 'Satış' }], Select: ['Oran A', 'Oran B', '_eski'].map(p => ({ Measure: { Expression: { SourceRef: { Source: 's' } }, Property: p } })) } } }) });
const RAPOR = (...v) => ({ sections: [{ name: 'a', displayName: 'Özet', width: 1280, height: 720, visualContainers: v.length ? v : [kutu('v', 'Satış özeti')] }] });
const coz = async (rapor = RAPOR(), ek = {}) => { const x = await extractGroup({ label: 'Model', kind: 'folder', entries: Object.entries({ 'model.bim': MODEL, 'report.json': rapor, ...ek }).map(([p, v]) => ({ path: p, read: async () => enc(v) })) }); return { R: analyze(buildProjects([x]).projects[0]), x }; };
const ayar = j => parseSettings(JSON.stringify(j)), bul = (R, c) => checkedHealth(R).found.find(f => f.code === c);

test('Kabul edilen bulgu sayılmaz ama kaybolmaz; yanındaki bulgu kalır', async () => {
  const { R } = await coz(); assert.deepEqual(bul(R, 'divide').items, ['Oran A', 'Oran B']);
  R.settings = ayar({ accepted: [{ rule: 'divide', item: 'oran a', reason: 'Satır sayısı hiç sıfır olmaz' }] }).settings; const c = checkedHealth(R);
  assert.deepEqual(c.found.find(f => f.code === 'divide').items, ['Oran B']); assert.equal(c.found.find(f => f.code === 'divide').n, 1); assert.equal(c.accepted.length, 1); assert.deepEqual(c.stale, []);
  assert.deepEqual(proposeFixes(R).filter(d => d.code === 'divide').map(d => d.ad), ['Oran B'], 'bilerek bırakılan formülü düzeltme önermez');
  R.settings.accepted.push({ rule: 'divide', item: 'Oran*', model: '', reason: '', until: '' }); assert.equal(bul(R, 'divide'), undefined, 'yıldız birden çok öğeyi tutar');
  R.settings = ayar({ accepted: [{ rule: 'divide', item: 'Satış[Oran A]' }, { rule: 'divide', item: '[Oran B]' }] }).settings; assert.equal(bul(R, 'divide'), undefined, 'tablolu ve köşeli yazılan ölçü adı');
});
test('Süre, model adı ve karşılığı kalmayan kabul', async () => {
  const { R } = await coz(), dene = (a, gun) => { R.settings = ayar({ accepted: [a] }).settings; return checkedHealth(R, R.settings, gun); };
  const a = { rule: 'divide', item: 'Oran A', until: '2027-06-30' };
  assert.equal(dene(a, '2027-06-30').accepted.length, 1, 'son gün dahil'); const d = dene(a, '2027-07-01'); assert.equal(d.accepted.length, 0); assert.equal(d.stale[0].why, 'expired');
  assert.equal(dene({ rule: 'divide', item: 'Oran A', model: 'Başka' }).accepted.length, 0); assert.equal(dene({ rule: 'divide', item: 'Oran A', model: 'Başka' }).stale.length, 0, 'başka modelin kabulü burada söylenmez');
  assert.equal(dene({ rule: 'divide', item: 'Oran A', model: 'model' }).accepted.length, 1); assert.equal(dene({ rule: 'divide', item: 'Silinen ölçü' }).stale[0].why, 'gone');
});
test('Aynı satır iki kez yazılmışsa ikincisi "karşılığı kalmadı" sayılmaz', async () => {
  const { R } = await coz(), a = { rule: 'divide', item: 'Oran A' }; R.settings = ayar({ accepted: [a, { ...a, reason: 'x' }, { rule: 'divide', item: 'Oran*' }] }).settings; assert.deepEqual(checkedHealth(R).stale, []);
});
test('Belgedeki örneklerin hepsi hatasız okunur', async () => {
  const b = [...(await fs.readFile(new URL('../docs/EKIP_AYARLARI.md', import.meta.url), 'utf8')).matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1]); assert.ok(b.length >= 4); const bpa = [{ name: 'BPARules.json', text: '[{"ID":"A","Scope":"Measure","Expression":"IsHidden"}]' }]; for (const x of b) assert.deepEqual(parseSettings(x, 'x', bpa).problems, [], x);
});
test('Kapalı kural; kuruma özel kural: ad ve koşul birlikte, iki yönde', async () => {
  const { R } = await coz(); const p = ayar({ off: ['divide'], rules: [
    { id: 'alt-cizgi', title: 'Ölçü adı alt çizgiyle başlamaz', on: 'measure', severity: 'high', must: [{ field: 'name', matches: '^_', not: true }] },
    { id: 'id-toplanmaz', title: 'ID sütunu toplanmaz', on: 'column', when: [{ field: 'name', matches: 'ID$' }, { field: 'type', in: ['int64'] }], must: { field: 'summarizeBy', equals: 'none' } },
    { id: 'aciklama', title: 'Kullanılan ölçünün açıklaması olur', on: 'measure', when: { field: 'uses', min: 1 }, must: { field: 'description', empty: false } },
    { id: 'dolu-sayfa', title: 'Sayfada en çok 5 görsel', on: 'page', must: { field: 'visuals', max: 5 } }, { id: 'tablo', title: 'Tablo adı', on: 'table', when: { field: 'measures', min: 4 } }] });
  assert.deepEqual(p.problems, []); R.settings = p.settings; const f = Object.fromEntries(checkedHealth(R).found.map(x => [x.code, x.items]));
  assert.equal(f.divide, undefined); assert.deepEqual(f['alt-cizgi'], ['_eski']); assert.deepEqual(f['id-toplanmaz'], ['Satış[Sipariş ID]']); assert.deepEqual(f.aciklama, ['Oran A', '_eski']); assert.equal(f['dolu-sayfa'], undefined); assert.equal(f.tablo, undefined);
  R.settings.accepted.push({ rule: 'alt-cizgi', item: '_eski', model: '', reason: '', until: '' }); assert.ok(!checkedHealth(R).found.some(x => x.code === 'alt-cizgi'), 'özel kuralın bulgusu da kabul edilir');
});
test('Yanlış yazılan satır söylenir, öteki satırlar çalışır; iki dilde de metni var', () => {
  const r = (id, ek) => ({ id, title: 'x', on: 'measure', must: [{ field: 'name', empty: false }], ...ek });
  const p = parseSettings(JSON.stringify({ fazla: 1, off: ['yokBoyle', 'divide'], severity: { divide: 'kritik' }, accepted: [{ rule: 'divide' }, { rule: 'nope', item: 'a' }, { rule: 'divide', item: 'a', until: '2027-02-30' }, { rule: 'divide', item: 'iyi' }, null],
    rules: [r('iyi'), r('iyi'), r('divide'), r('a b'), r('b1', { title: '' }), r('b2', { on: 'visual' }), r('b3', { must: [{ field: 'dax', empty: true }] }), r('b4', { must: [{ field: 'name' }] }), r('b5', { must: [{ field: 'name', matches: '(' }] }), r('b6', { must: [{ field: 'name', matches: '(a+)+$' }] }), r('b7', { must: [{ field: 'uses', min: '3' }] }), r('b8', { must: [] }), r('b9', { must: [{ field: 'name', matchs: 'a', equals: 'b' }] }), r('b10', { must: ['x'] }), null] }));
  assert.equal(p.failed, false); assert.deepEqual(p.settings.off, ['divide']); assert.deepEqual(p.settings.accepted.map(a => a.item), ['iyi']); assert.deepEqual(p.settings.rules.map(x => x.id), ['iyi']);
  const kod = p.problems.map(x => x.code); for (const k of ['topKey', 'unknown', 'severity', 'item', 'date', 'taken', 'id', 'title', 'on', 'field', 'op', 'regex', 'slow', 'value', 'noCheck', 'key', 'cond']) assert.ok(kod.includes(k), k);
  for (const d of ['tr', 'en']) for (const x of [...p.problems, ...parseSettings('{bozuk').problems, ...parseSettings('{"off":1}').problems]) { const n = noteText(makeT(d), problemNote(x)); assert.ok(n.title && n.text && !/\{[abc]\}|set\./.test(n.title + n.text), JSON.stringify(n)); }
  for (const k of ['{bozuk', '[]', 'null', '']) assert.equal(parseSettings(k).failed, true, k);
});
test('Ekrandan kaydedilen dosya yeniden okununca aynı; elle yazılan kural ve önem korunur', () => {
  const j = { version: 1, severity: { noDesc: 'high' }, rules: [{ id: 'k', title: 'K', on: 'table', must: [{ field: 'description', empty: false }] }], off: ['plusZero'], accepted: [{ rule: 'divide', item: 'A "1" \\ş', model: 'M', reason: 'neden', until: '2027-06-30' }] };
  const s = mergeSettings([parseSettings(JSON.stringify(j)).settings]), y = settingsText(s); assert.deepEqual(JSON.parse(y), j); assert.equal(settingsText(mergeSettings([parseSettings(y).settings])), y);
  assert.deepEqual(JSON.parse(settingsText(emptySettings())), { version: 1, accepted: [] });
});
test('Görsel bulgusunun adı dilden ve sayıdan bağımsız; tek satırlık bulgu * ile kabul edilir', async () => {
  assert.equal(itemKey({ page: 'Özet', type: 'card', title: undefined, pct: 25 }), 'Özet | card'); assert.equal(itemKey(''), '*');
  const { R } = await coz(); R.fastCombine = true; assert.ok(bul(R, 'privacyOff')); R.settings = ayar({ accepted: [{ rule: 'privacyOff', item: '*' }] }).settings; assert.equal(bul(R, 'privacyOff'), undefined);
  R.fastCombine = false; R.autoDate = 3; R.settings = ayar({}).settings; assert.ok(bul(R, 'autoDate')); R.settings = ayar({ accepted: [{ rule: 'autoDate', item: '*' }] }).settings; assert.equal(bul(R, 'autoDate'), undefined); assert.doesNotThrow(() => healthHtml(makeT('tr'), R, null, { ask: '', open: '', names: [] }));
});
test('Alternatif metin: hiç yoksa tek satır, başlanmışsa eksik sayfa, hepsi yazılıysa susar', async () => {
  const k = async (...v) => { const f = bul((await coz(RAPOR(...v))).R, 'noAlt'); return f && f.items; };
  assert.deepEqual(await k(kutu('a', 'x'), kutu('b', 'y')), undefined); assert.equal((await k(kutu('a'), kutu('b')))[0].n, 2); assert.equal((await k(kutu('a'), kutu('b')))[0].why, 'none'); assert.deepEqual(await k(kutu('a', 'x'), kutu('b', ' ')), [{ why: 'page', page: 'Özet', n: 1 }]);
});
test('Ekran: düğme ve neden kutusu, kabul listesi; ayar durumu verilmeyince düğme yok', async () => {
  const { R } = await coz(); for (const d of ['tr', 'en']) {
    const t = makeT(d), ui = { ask: 'divide|1', open: 'divide', names: [], dirty: 1 }; let h = healthHtml(t, R, null, ui); assert.ok(h.includes('id="okForm"') && h.includes('data-ok="divide"') && !/set\.\w/.test(h));
    R.settings = ayar({ accepted: [{ rule: 'divide', item: 'Oran A', reason: '<b>x</b>' }, { rule: 'divide', item: 'Yok' }] }).settings; h = healthHtml(t, R, null, { ...ui, ask: '' }); assert.ok(h.includes('data-okundo="0"') && h.includes('data-okundo="1"') && h.includes('&lt;b&gt;x') && !h.includes('<b>x</b>'));
    assert.ok(!healthHtml(t, R).includes('data-ok')); R.settings = null;
  }
});
test('Komut satırı ve MCP okuyucusu dosyayı projenin yanında bulur; kapı kabul edileni saymaz, bozuk dosyada durur', async () => {
  const kok = await fs.mkdtemp(path.join(os.tmpdir(), 'ms-ayar-')), pr = path.join(kok, 'proje'), f = path.join(pr, 'measure-sieve.json'), json = path.join(kok, 'c.json'); await fs.mkdir(pr); await fs.writeFile(path.join(pr, 'model.bim'), JSON.stringify(MODEL)); await fs.writeFile(path.join(pr, 'report.json'), JSON.stringify(RAPOR()));
  const kos = (...a) => spawnSync(process.execPath, [CLI, pr, '--json', json, ...a], { encoding: 'utf8', cwd: kok }), oku = async () => JSON.parse(await fs.readFile(json, 'utf8'));
  try {
    assert.equal(kos('--esik', 'orta').status, 1); const once = (await oku()).findings.filter(x => x.severity !== 'info'); assert.ok(once.length && once.every(x => x.id));
    const damga = await stampOf(pr), kabul = once.map(x => ({ rule: x.rule, item: x.id, reason: 'bilerek' })); await fs.writeFile(f, JSON.stringify({ accepted: kabul }));
    assert.notEqual(await stampOf(pr), damga, 'MCP önbelleği ayar değişince yenilenir');
    let r = kos('--esik', 'orta'); assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /Ekip ayarları: .*measure-sieve\.json\. Bilerek kabul edilen/); assert.equal((await oku()).accepted.length, once.length); assert.equal(kos('--esik', 'orta', '--dil', 'en').status, 0, 'kabul dile bağlı değil');
    assert.equal((await analyzePaths([pr])).results[0].settings.accepted.length, once.length);
    await fs.writeFile(f, JSON.stringify({ severity: { noDesc: 'high' } })); r = kos(); assert.equal(r.status, 1); assert.ok((await oku()).findings.some(x => x.rule === 'noDesc' && x.severity === 'high'));
    await fs.writeFile(f, '{bozuk'); r = kos(); assert.equal(r.status, 2, 'okunamayan ayar dosyası geçti sayılmaz'); assert.match(r.stderr, /okunamadı/);
    await fs.rm(f); const baska = path.join(kok, 'ekip.json'); await fs.writeFile(baska, JSON.stringify({ off: ['divide'] })); assert.equal(kos('--ayar', baska).status, 0); assert.ok(!(await oku()).findings.some(x => x.rule === 'divide')); assert.equal(kos('--ayar', path.join(kok, 'yok.json')).status, 2);
    await fs.writeFile(path.join(kok, 'measure-sieve.json'), JSON.stringify({ off: ['divide'] })); assert.deepEqual((await analyzePaths([pr])).results[0].settings.off, ['divide'], 'bir üst klasör'); assert.equal((await analyzePaths([pr], { allow: k => k === pr })).results[0].settings, null, 'MCP izinli klasörün dışına çıkmaz');
  } finally { await fs.rm(kok, { recursive: true, force: true }); }
});
