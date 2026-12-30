// Rakip araçlarla aynı dosyalarda karşılaştırmada çıkan kurallar (30 Aralık 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';

const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const run = async files => analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries(files).map(([path, v]) => ({ path, read: async () => enc(v) })) })]).projects[0]);
const get = (r, name, kind = 'measure') => r.items.find(n => n.name === name && n.kind === kind);
const field = (kind, table, name) => ({ [kind]: { Expression: { SourceRef: { Entity: table } }, Property: name } });
const visual = f => ({ name: 'v1', visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: f, queryRef: 'q' }] } } } } });
const S = 'M.SemanticModel/', R = 'M.Report/';
const base = (tables, extra = {}) => ({
  [S + 'definition/model.tmdl']: 'model Model\n',
  ...Object.fromEntries(Object.entries(tables).map(([k, v]) => [`${S}definition/tables/${k}.tmdl`, v])),
  [R + 'definition.pbir']: { version: '4.0', datasetReference: { byPath: { path: '../M.SemanticModel' } } },
  [R + 'definition/pages/p1/page.json']: { name: 'p1', displayName: 'P' },
  [R + 'definition/pages/p1/visuals/v1/visual.json']: visual(field('Measure', 'Sales', 'Used')),
  ...extra
});
const sales = "table Sales\n\n\tmeasure Used = 1\n\n\tmeasure 'Only Copilot' = SUM(Sales[Amount])\n\n\tmeasure Free = 2\n\n\tcolumn Amount\n\t\tdataType: int64\n\t\tsourceColumn: Amount\n\n\tcolumn Region\n\t\tdataType: string\n\t\tsourceColumn: Region\n\n\tpartition Sales = m\n\t\tmode: import\n\t\tsource = #table({\"Amount\",\"Region\"}, {})\n";
const VA = S + 'Copilot/VerifiedAnswers/definitions/a1/';

test('Copilot doğrulanmış yanıtında kullanılan ölçü ve sütun silme adayı olmaz', async () => {
  const r = await run(base({ Sales: sales }, { [VA + 'definition.json']: { displayName: 'Toplam satış' }, [VA + 'visualSource.json']: visual(field('Measure', 'Sales', 'Only Copilot')), [VA + 'filters.json']: { filters: [{ field: field('Column', 'Sales', 'Region') }] } }));
  for (const n of [get(r, 'Only Copilot'), get(r, 'Region', 'column')]) assert.deepEqual([n.status, n.reason.what, n.reason.label], ['indirect', 'copilot', 'Toplam satış']);
  assert.equal(get(r, 'Amount', 'column').status, 'indirect', 'ölçünün dayandığı sütun da yaşar');
  assert.equal(get(r, 'Free').status, 'unused');
});

test('Copilot klasörü yoksa aynı ölçü adaydır; okunamayan yanıt varsa hüküm verilmez', async () => {
  assert.equal(get(await run(base({ Sales: sales })), 'Only Copilot').status, 'unused');
  const r = await run(base({ Sales: sales }, { [VA + 'visualSource.json']: '{"visual": ' }));
  assert.deepEqual([get(r, 'Only Copilot').status, get(r, 'Free').status], ['review', 'review']);
});

test('Copilot şema seçimi kullanım sayılmaz (bütün modeli listeler)', async () => {
  const r = await run(base({ Sales: sales }, { [S + 'Copilot/schema.json']: { tables: [{ name: 'Sales', measures: ['Free'], x: field('Measure', 'Sales', 'Free') }] } }));
  assert.equal(get(r, 'Free').status, 'unused');
});

test('Başka sorgunun kullandığı tek sütunlu tablonun sütunu aday olmaz', async () => {
  const flag = "table Flag\n\n\tcolumn Flag\n\t\tdataType: boolean\n\t\tsourceColumn: Flag\n\n\tpartition Flag = m\n\t\tmode: import\n\t\tsource = 1 = 1\n";
  const r = await run(base({ Sales: sales.replace('#table({"Amount","Region"}, {})', 'if Flag then #table({"Amount","Region"}, {}) else null'), Flag: flag }));
  const n = get(r, 'Flag', 'column'); assert.equal(n.status, 'indirect'); assert.equal(n.reason.what, 'mquery');
  assert.equal(get(await run(base({ Sales: sales, Flag: flag })), 'Flag', 'column').status, 'unused', 'kimse kullanmıyorsa aday kalır');
});

test('Ölçü adının tırnak içinde geçmesi kullanım değildir; SELECTEDMEASURENAME ile karşılaştırılıyorsa "Kontrol et"', async () => {
  const t = x => sales.replace("measure Used = 1", `measure Used = ${x}`);
  assert.equal(get(await run(base({ Sales: t('SWITCH(USERCULTURE(), "en-US", "Free", "x")') })), 'Free').status, 'unused');
  assert.equal(get(await run(base({ Sales: t('IF(SELECTEDMEASURENAME() = "Free", 1, 2)') })), 'Free').status, 'review');
});
