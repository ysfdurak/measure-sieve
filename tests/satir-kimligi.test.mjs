// 31 Aralık 2026, Measure Killer ile altı raporda karşılaştırma: iki sessiz boşluk. SK: satır satır çağrılan ölçü, anahtarsız tabloda satırı
// bütün sütunlarıyla tanır. TB: rapor ölçüyü başka tablonun adıyla arıyorsa başvuru kopuktur, "kullanılıyor" kesin değildir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { makeT, reasonText } from '../web/js/i18n.js';

const enc = s => new TextEncoder().encode(JSON.stringify(s));
const entry = (path, data) => ({ path, read: async () => enc(data) });
const col = f => { const [, t, n] = /^(.*)\[(.+)\]$/.exec(f); return { Column: { Expression: { SourceRef: { Entity: t } }, Property: n }, Name: f }; };
const mea = (n, t = 'Satis') => ({ Measure: { Expression: { SourceRef: { Entity: t } }, Property: n }, Name: `${t}.${n}` });
const report = (...sel) => ({ sections: [{ name: 's', displayName: 'Ana', visualContainers: [{ config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'tableEx', prototypeQuery: { From: [], Select: sel } } }) }] }] });
async function load(tables, rep, relationships = []) {
  const g = await extractGroup({ label: 't', kind: 'zip', entries: [entry('DataModelSchema', { model: { tables, relationships } }), entry('Report/Layout', rep)] });
  return analyze(buildProjects([g]).projects[0]);
}
const src = n => ({ name: n, sourceColumn: n });
const satis = (calc, measures = []) => ({ name: 'Satis', columns: [src('Adet'), src('Fiyat'), src('Not'), ...(calc ? [{ type: 'calculated', name: 'Fark', expression: calc }] : [])], measures: [{ name: 'Ciro', expression: 'SUMX(Satis, Satis[Adet] * Satis[Fiyat])' }, ...measures] });
const st = (r, n) => r.items.find(x => x.name === n);

test('SK1: hesaplanmış sütun ölçü çağırıyorsa anahtarsız tablonun boş sütunu aday değildir', async () => {
  for (const f of ['Satis[Adet] - [Ciro]', 'Satis[Adet] - Satis[Ciro]', 'CALCULATE(SUM(Satis[Adet]))', 'CALCULATE(SUM(Satis[Adet]), Satis[Fiyat] > 5)', 'VAR a = [Ciro] RETURN a', 'CALCULATE(COUNTROWS(Satis))', 'CALCULATE(SUM(Satis[Adet]), KEEPFILTERS(FILTER(Satis, Satis[Adet] > 1)))', 'CALCULATE(COUNTROWS(Satis), ALL(Satis)) + [Ciro]']) {
    const n = st(await load([satis(f)], report(col('Satis[Fark]'))), 'Not');
    assert.equal(n.status, 'review', f); assert.equal(n.reason.code, 'rowIdentity', f); assert.deepEqual(n.reason.names, ['Satis[Fark]']);
  }
});
test('SK2: ölçü tabloyu satır satır gezip ölçü çağırıyorsa aynı kural', async () => {
  for (const f of ['SUMX(Satis, [Ciro])', "SUMX('Satis', IF([Ciro] > 5, 1))", 'COUNTROWS(FILTER(Satis, [Ciro] > 0))', 'SUMX(FILTER(Satis, Satis[Adet] > 1), [Ciro])', 'MAXX(TOPN(3, Satis, [Ciro]), Satis[Adet])', 'SUMX(Satis, CALCULATE(SUM(Satis[Adet])))', 'RANKX(ALL(Satis), [Ciro])']) {
    const n = st(await load([satis('', [{ name: 'M', expression: f }])], report(mea('M'))), 'Not');
    assert.equal(n.status, 'review', f); assert.equal(n.reason.code, 'rowIdentity', f);
  }
});
test('SK3: riskin olmadığı yerde sütun yine aday kalır', async () => {
  const bos = async (tables, rep, rel) => st(await load(tables, rep, rel), 'Not').status;
  for (const f of ['Satis[Adet] * Satis[Fiyat]', 'CALCULATE(SUM(Satis[Adet]), ALL(Satis))', "CALCULATE([Ciro], ALLEXCEPT('Satis', Satis[Fiyat]))", 'CALCULATE([Ciro], REMOVEFILTERS())', 'CALCULATE(MAX(Satis[Adet]), FILTER(Satis, Satis[Fiyat] = EARLIER(Satis[Fiyat]) - 1))', 'CALCULATE(MAX(Satis[Adet]), FILTER(ALL(Satis), Satis[Fiyat] > 1))', '"[Ciro]" & Satis[Adet]', 'Satis[Adet] // [Ciro]'])
    assert.equal(await bos([satis(f)], report(col('Satis[Fark]'))), 'unused', f);
  for (const f of ['SUMX(Satis, Satis[Adet])', 'SUMX(VALUES(Satis[Fiyat]), [Ciro])', '[Ciro] * 2', 'COUNTROWS(FILTER(Satis, Satis[Adet] > 1))'])
    assert.equal(await bos([satis('', [{ name: 'M', expression: f }])], report(mea('M'))), 'unused', f);
  // Formülün kendisi kullanılmıyorsa risk de yok
  assert.equal(await bos([satis('Satis[Adet] - [Ciro]')], report(col('Satis[Adet]'))), 'unused');
  // Anahtarı olan tablo: ilişkinin "bir" ucu ya da anahtar işareti
  const olgu = { name: 'Olgu', columns: [src('No'), src('Tutar')] };
  assert.equal(await bos([satis('Satis[Adet] - [Ciro]'), olgu], report(col('Satis[Fark]'), col('Olgu[Tutar]')), [{ name: 'r', fromTable: 'Olgu', fromColumn: 'No', toTable: 'Satis', toColumn: 'Adet' }]), 'unused');
  const k = satis('Satis[Adet] - [Ciro]'); k.columns[0].isKey = true;
  assert.equal(await bos([k], report(col('Satis[Fark]'))), 'unused');
  // Ölçü başka, bağsız bir tabloya bakıyor
  const baska = { name: 'Baska', columns: [src('X')], measures: [{ name: 'B', expression: 'SUM(Baska[X])' }] };
  assert.equal(await bos([satis('Satis[Adet] - [B]'), baska], report(col('Satis[Fark]'))), 'unused');
  assert.equal(await bos([satis('CALCULATE(SUM(Baska[X]), FILTER(Baska, Baska[X] = Satis[Adet]))'), baska], report(col('Satis[Fark]'))), 'unused');
});
test('SK4: hesaplanmış sütun öteki sütunlardan türer, silinmesi satırı değiştirmez', async () => {
  const t = satis('Satis[Adet] - [Ciro]'); t.columns.push({ type: 'calculated', name: 'Turev', expression: 'Satis[Adet] * 2' });
  assert.equal(st(await load([t], report(col('Satis[Fark]'))), 'Turev').status, 'unused');
});
test('TB1: başka tablonun adıyla yazılmış ölçü başvurusu "kontrol et" olur; doğru yazılan bir tane varsa kullanılıyordur', async () => {
  const t = [satis(''), { name: 'Takvim', columns: [src('Gun')] }];
  const r = await load(t, report(mea('Ciro', 'Takvim'))), n = st(r, 'Ciro');
  assert.equal(n.status, 'review'); assert.equal(n.reason.code, 'movedRef'); assert.deepEqual(n.reason.names, ['Takvim']);
  assert.equal(st(r, 'Adet').status, 'review'); // dayandığı sütun da aday olmaz
  assert.match(reasonText(makeT('tr'), n.reason), /Takvim/); assert.match(reasonText(makeT('en'), n.reason), /Takvim/);
  assert.equal(st(await load(t, report(mea('Ciro', 'Takvim'), mea('Ciro'))), 'Ciro').status, 'used');
  assert.equal(st(await load(t, report(mea('Ciro', 'satis'))), 'Ciro').status, 'used');
});
