// Düzenle sekmesi (1 Ocak 2027): plan uygulanınca model bozulmaz. Doğrulama: değişiklik modele yazılır ve model baştan çözümlenir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { renameRefs, renamePlan, mergePlans, propPlan, editText, blockText } from '../web/js/edit.js';
import { editHtml, docTabsHtml, pendingEdits } from '../web/js/docview.js';
import { makeT } from '../web/js/i18n.js';

const kol = (name, o = {}) => ({ name, dataType: 'int64', sourceColumn: name, summarizeBy: 'none', ...o });
const MODEL = () => ({ tables: [
  { name: 'Satış', columns: [kol('Tutar'), kol('Bölge')], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }], measures: [
    { name: 'Ciro', expression: 'SUM(Satış[Tutar])', formatString: '#,0' }, { name: 'Gelir', expression: 'SUM( Satış[Tutar] )', formatString: '#,0' }, { name: 'Gelir 2', expression: 'SUM(Satış[Tutar])', formatString: '#,0' },
    { name: 'Artış', expression: "// [Gelir] eski\nVAR x = [Gelir] RETURN DIVIDE('Satış'[Gelir] - [Gelir 2], x) & \"[Gelir]\"" }, { name: 'Görselde', expression: '[Gelir] + 1' },
    { name: 'Bölge', expression: '1' }, { name: 'Dinamik', expression: '2', formatStringDefinition: { expression: 'IF([Ciro] > 0, "0", "0.0")' } }, { name: 'Kendi', expression: '6', formatStringDefinition: { expression: 'IF([Kendi] > 1, "0", "0.0")' } }, { name: 'Tablodaki', expression: '3' }, { name: 'Roldeki', expression: '4' }, { name: 'Sütundaki', expression: '5' }] },
  { name: 'Liste', columns: [kol('a', { type: 'calculatedTableColumn', sourceColumn: '[a]' })], partitions: [{ mode: 'import', source: { type: 'calculated', expression: 'ROW("a", [Tablodaki])' } }] },
  { name: 'Ek', columns: [kol('z'), { type: 'calculated', name: 'h', dataType: 'int64', expression: '[Sütundaki] * 2' }], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }] }],
  roles: [{ name: 'R', modelPermission: 'read', tablePermissions: [{ name: 'Satış', filterExpression: '[Roldeki] > 0' }] }] });
const alan = n => ({ Measure: { Expression: { SourceRef: { Entity: 'Satış' } }, Property: n }, Name: 'Satış.' + n });
const RAPOR = { sections: [{ name: 's', displayName: 'Özet', width: 1280, height: 720, visualContainers: [{ x: 0, y: 0, width: 9, height: 9, config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { From: [], Select: [alan('Görselde'), alan('Artış')] } } }) }] }] };
const coz = async model => { const enc = s => new TextEncoder().encode(JSON.stringify(s)); return analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'model.bim': { model }, 'report.json': RAPOR }).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]); };
const bul = (R, ad) => R.nodes.find(n => n.kind === 'measure' && n.name === ad);
const uygula = (m, edits) => { for (const e of edits) { const t = m.tables.find(x => x.name === e.tablo), i = t.measures.findIndex(x => x.name === e.ad), me = t.measures[i];
  if (e.tur === 'formul') { assert.equal(me.expression, e.eski); me.expression = e.yeni; } else if (e.tur === 'ad') me.name = e.yeni; else if (e.tur === 'sil') t.measures.splice(i, 1); } return m; };
const bagli = (R, ad) => [...bul(R, ad).usedBy].map(i => R.nodes[i].name).sort();

test('ad değişince yalnız başvurular değişir: yorum, metin ve öteki ölçü durur', async () => {
  const R = await coz(MODEL()), p = renamePlan(R, bul(R, 'Gelir').id, 'Net ]Gelir'); assert.equal(p.blocked, null);
  const y = p.edits.find(x => x.ad === 'Artış').yeni;
  assert.equal(y, "// [Gelir] eski\nVAR x = [Net ]]Gelir] RETURN DIVIDE('Satış'[Net ]]Gelir] - [Gelir 2], x) & \"[Gelir]\"");
  const Y = await coz(uygula(MODEL(), p.edits)); assert.equal(Y.broken.length, 0); assert.deepEqual(bagli(Y, 'Net ]Gelir'), ['Artış', 'Görselde']);
  assert.equal(renameRefs('RETURN [a]+T[A]+U[a]', { name: 'a', table: 'T' }, 'b'), 'RETURN [b]+T[b]+U[b]');
  assert.equal(renameRefs("'U x'[a] + 'T'[a]", { name: 'a', table: 'T' }, 'b', "K'x"), "'U x'[b] + 'K''x'[b]");
});
test('etkisi görülemeyen ad değişikliği yapılmaz, nedeni söylenir', async () => {
  const R = await coz(MODEL()), n = (ad, y = 'Yeni') => (renamePlan(R, bul(R, ad).id, y).blocked || {}).code;
  assert.deepEqual([n('Görselde'), n('Tablodaki'), n('Roldeki'), n('Sütundaki'), n('Bölge'), n('Ciro'), n('Kendi')], ['visual', 'table', 'struct', 'column', 'sameCol', 'more', 'more']);
  assert.deepEqual([n('Gelir', ' '), n('Gelir', 'Gelir'), n('Gelir', 'cİRO'), n('Gelir', 'Tutar'), n('Gelir', 'x\ny')], ['badName', 'same', 'taken', 'taken', 'badName']);
  for (const d of ['tr', 'en']) for (const c of ['kind', 'badName', 'same', 'taken', 'visual', 'text', 'struct', 'table', 'report', 'column', 'more', 'sameCol']) assert.ok(!/^ed\.|\{|undefined/.test(blockText(makeT(d), { code: c, names: ['x'] })), c);
});
test('birebir aynı ölçüler birleşir, kullananlar kalana bağlanır', async () => {
  const R = await coz(MODEL()), M = mergePlans(R); assert.equal(M.length, 1);
  const Y = await coz(uygula(MODEL(), M[0].edits)); assert.equal(Y.broken.length, 0); assert.equal(Y.duplicates.length, 0);
  assert.equal(Y.nodes.filter(x => x.kind === 'measure').length, R.nodes.filter(x => x.kind === 'measure').length - M[0].drop.length);
  assert.ok(['Artış', 'Görselde'].every(x => bagli(Y, M[0].keep.name).includes(x)));
});
test('toplu özellik: boş alan ve aynı değer değişiklik sayılmaz; dinamik biçim ellenmez', async () => {
  const R = await coz(MODEL()), id = ['Ciro', 'Bölge', 'Dinamik'].map(x => bul(R, x).id);
  assert.deepEqual(propPlan(R, id, { folder: '', format: '#,0', description: '', hidden: '' }).map(x => [x.tur, x.ad]), [['bicim', 'Bölge']]);
  assert.deepEqual(propPlan(R, id.slice(0, 1), { folder: ' Satış\\Ana ', description: 'Net tutar', hidden: 'true' }).map(x => [x.tur, x.eski, x.yeni]), [['klasor', '', 'Satış\\Ana'], ['aciklama', '', 'Net tutar'], ['gizleolcu', 'false', 'true']]);
});
test('sekme yalnız Desktop penceresinde; ekranda görünen plan gönderilenle aynı, adlar kaçışlı', async () => {
  const t = makeT('tr'); assert.ok(!docTabsHtml(t, { tab: 'health' }).includes('edit')); assert.ok(docTabsHtml(t, { tab: 'edit', live: {} }).includes('data-dtab="edit"'));
  const m = MODEL(); m.tables[0].measures[8].name = '<img src=x>'; m.tables[1].partitions[0].source.expression = 'ROW("a", 1)'; const R = await coz(m);
  for (const d of ['tr', 'en']) for (const ask of ['', 'ren', 'prop', 'm0']) {
    const e = { ask, id: bul(R, 'Gelir').id, name: 'Net', sel: new Set([bul(R, 'Ciro').id]), q: '', folder: 'K', format: '', description: '', hidden: 'true' }, h = editHtml(makeT(d), R, {}, e);
    assert.ok(!/undefined|\bed\.[a-z]|\{[a-z]+\}|<img/.test(h), ask); const n = pendingEdits(R, e).edits.length; assert.equal((h.match(/<ul class="warnlist fixlist">(.*?)<\/ul>/s) || ['', ''])[1].split('<li>').length - 1, n); if (ask) assert.ok(n > 0);
    for (const x of pendingEdits(R, e).edits) assert.ok(!/undefined|\{/.test(editText(makeT(d), x)));
  }
});
