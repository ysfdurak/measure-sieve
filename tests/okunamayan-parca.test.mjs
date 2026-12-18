// Ön test (18 Aralık 2026): raporun okunamayan bir parçası (git birleştirme çakışması kalmış visual.json, bozuk görsel
// ayarı) sessizce atlanıyordu; o görselin ölçüsü "kullanılmıyor" görünüyor, hiçbir uyarı çıkmıyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, CANDIDATE } from '../web/js/core.js';
import { makeT, reasonText, noteText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (path, data) => ({ path, read: async () => enc(data) });
const meas = n => ({ Measure: { Expression: { SourceRef: { Entity: 'Sales' } }, Property: n } });
const model = { tables: [{ name: 'Sales', columns: [{ name: 'Amt', sourceColumn: 'Amt' }, { name: 'Eski', sourceColumn: 'Eski' }], measures: [{ name: 'A', expression: 'SUM(Sales[Amt])' }, { name: 'B', expression: '[A]*2' }, { name: 'C', expression: '[A]*3' }] }, { name: 'Bos', columns: [{ name: 'X', sourceColumn: 'X' }], measures: [] }] };
const card = (n, name) => ({ name, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: meas(n) }] } } } } });
const P = 'R.Report/definition/pages/p1/';
const load = async entries => { const g = await extractGroup({ label: 'r', kind: 'zip', entries }); return analyze(buildProjects([g]).projects[0]); };
const pbir = v2 => [entry('R.SemanticModel/model.bim', { model }), entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../R.SemanticModel' } } }),
  entry(P + 'page.json', { name: 'p1', displayName: 'Ana' }), entry(P + 'visuals/v1/visual.json', card('A', 'v1')), entry(P + 'visuals/v2/visual.json', v2)];

test('PBIR: çakışma işaretli visual.json varken hiçbir öğe aday olmaz, uyarı dosyayı adıyla söyler', async () => {
  const r = await load(pbir('<<<<<<< HEAD\n' + JSON.stringify(card('B', 'v2')) + '\n=======\n{}\n>>>>>>> dal\n'));
  const cand = [...r.items, ...r.tableItems].filter(n => CANDIDATE(n.status)).map(n => n.name);
  assert.deepEqual(cand, [], 'okunamayan görselde kullanılıyor olabilir');
  assert.equal(r.items.find(n => n.name === 'B').status, 'review');
  const note = r.notes.find(n => n.code === 'reportPartUnreadable');
  assert.ok(note && note.err, 'uyarı var'); assert.match(note.args.name, /visuals\/v2\/visual\.json/);
  for (const lang of ['tr', 'en']) {
    const t = makeT(lang), txt = reasonText(t, r.items.find(n => n.name === 'B').reason), nt = noteText(t, note);
    assert.ok(txt && !/r\.partUnread|undefined/.test(txt), lang + ' neden: ' + txt);
    assert.ok(nt.title && !/^n\./.test(nt.title) && nt.text.includes('visual.json'), lang + ' not');
  }
});

test('PBIR: bütün parçalar okunduğunda sonuç değişmez (B ve C aday)', async () => {
  const r = await load(pbir(card('A', 'v2')));
  assert.equal(r.items.find(n => n.name === 'B').status, 'unused'); assert.equal(r.items.find(n => n.name === 'C').status, 'unused');
  assert.ok(!r.notes.some(n => n.code === 'reportPartUnreadable'));
});

test('Eski biçim: görselin ayarı çözümlenemiyorsa adaylar "kontrol et"e iner', async () => {
  const ok = { config: JSON.stringify({ name: 'v1', singleVisual: { visualType: 'card', prototypeQuery: { Select: [meas('A')] } } }) };
  const bad = { config: '{"name":"v9","singleVisual":{"visualType":"card","prototypeQuery":{"Select":[' + JSON.stringify(meas('B')) + ']}}' };
  const r = await load([entry('DataModelSchema', { model }), entry('Report/Layout', { sections: [{ name: 's1', displayName: 'Ana', visualContainers: [ok, bad] }] })]);
  assert.equal(r.items.find(n => n.name === 'B').status, 'review');
  assert.ok(r.notes.some(n => n.code === 'reportPartUnreadable'));
});
