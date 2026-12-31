// Düzeltme önerileri ve komut satırı (31 Aralık 2026)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { modelHealth } from '../web/js/health.js';
import { divideFormula, proposeFixes, fixText, FIXABLE } from '../web/js/fixes.js';
import { healthHtml } from '../web/js/docview.js';
import { makeT } from '../web/js/i18n.js';

for (const [e, y] of [
  ['SUM(S[a]) / SUM(S[b])', 'DIVIDE(SUM(S[a]), SUM(S[b]))'], ['[A]/[B] * 100', 'DIVIDE([A], [B]) * 100'], ['100 * [A] / [B]', 'DIVIDE(100 * [A], [B])'],
  ['([A] - [B]) / [B]', 'DIVIDE([A] - [B], [B])'], ['[A / B] / [C]', 'DIVIDE([A / B], [C])'], ["CALCULATE([A]) / CALCULATE([A], ALL('T/x'))\n", "DIVIDE(CALCULATE([A]), CALCULATE([A], ALL('T/x')))"], ['(1 + 2) * ([A]) / ([B] + [C])', 'DIVIDE((1 + 2) * ([A]), [B] + [C])'],
  // Emin olunamayan formül yeniden yazılmaz
  ['[A]/[B] + 1', null], ['VAR x = 1 RETURN [A] / x', null], ['[A] / 1000', null], ['[A]/[B]/[C]', null], ['IF([B] = 0, 0, [A]/[B])', null], ['"x/y" & [A]', null], ['[A] / -[B]', null], ['[A] // not\n / [B]', null], ['NOT [A]/[B]', null], ['[A]', null], ['', null], ['([A] / [B]', null]
]) test(`DIVIDE önerisi: ${e.replace(/\s+/g, ' ')}`, () => assert.equal(divideFormula(e), y));

const col = (name, dataType, o = {}) => ({ name, dataType, sourceColumn: name, summarizeBy: 'none', ...o });
const MODEL = { tables: [
  { name: 'Satış', columns: [col('Sipariş No', 'int64', { summarizeBy: 'sum' }), col('MüşteriId', 'int64'), col('Tutar', 'decimal', { summarizeBy: 'sum' }), col('Adet', 'int64', { summarizeBy: 'sum' })],
    measures: [{ name: 'Ortalama', expression: 'SUM(Satış[Tutar]) / SUM(Satış[Adet])', formatString: '0.0' }, { name: 'Marj Oranı', expression: 'DIVIDE(SUM(Satış[Tutar]), SUM(Satış[Adet]))' }, { name: 'Birim', expression: 'DIVIDE(SUM(Satış[Tutar]), SUM(Satış[Adet]))' }], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }] },
  { name: 'Müşteri', columns: [col('Id', 'int64'), col('Ad', 'string')], partitions: [{ mode: 'import', source: { type: 'm', expression: '#table({}, {})' } }] }],
  relationships: [{ name: 'r', fromTable: 'Satış', fromColumn: 'MüşteriId', toTable: 'Müşteri', toColumn: 'Id' }] };
const sel = (kind, t, n) => ({ [kind]: { Expression: { SourceRef: { Entity: t } }, Property: n }, Name: t + '.' + n });
const rapor = (...f) => ({ sections: [{ name: 's', displayName: 'Özet', width: 1280, height: 720, visualContainers: [{ x: 0, y: 0, width: 9, height: 9, config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { From: [], Select: f } } }) }] }] });
const ALANLAR = [sel('Measure', 'Satış', 'Ortalama'), sel('Measure', 'Satış', 'Marj Oranı'), sel('Measure', 'Satış', 'Birim'), sel('Column', 'Satış', 'Sipariş No'), sel('Column', 'Müşteri', 'Ad')];
const enc = s => new TextEncoder().encode(JSON.stringify(s));
const coz = async () => analyze(buildProjects([await extractGroup({ label: 'x', kind: 'folder', entries: Object.entries({ 'model.bim': { model: MODEL }, 'report.json': rapor(...ALANLAR) }).map(([p, v]) => ({ path: p, read: async () => enc(v) })) })]).projects[0]);

test('Öneriler: dört tür, eski ve yeni değer; biçim ada göre', async () => {
  const R = await coz(), f = proposeFixes(R), bul = (c, ad) => f.find(x => x.code === c && x.ad === ad);
  assert.deepEqual(new Set(f.map(x => x.code)), new Set(FIXABLE));
  assert.deepEqual([bul('divide', 'Ortalama').eski, bul('divide', 'Ortalama').yeni], ['SUM(Satış[Tutar]) / SUM(Satış[Adet])', 'DIVIDE(SUM(Satış[Tutar]), SUM(Satış[Adet]))']);
  assert.equal(bul('noFormat', 'Marj Oranı').yeni, '0.0%'); assert.equal(bul('noFormat', 'Birim').yeni, '#,0.00');
  assert.equal(bul('sumId', 'Sipariş No').yeni, 'none'); assert.equal(bul('visibleKey', 'MüşteriId').tur, 'gizle');
  for (const d of ['tr', 'en']) for (const x of f) assert.ok(!/\{|undefined|^fix\./.test(fixText(makeT(d), x)), fixText(makeT(d), x));
});
test('Düzelt düğmesi yalnız Desktop penceresinde; onayda her değişiklik yazar', async () => {
  const R = await coz(), t = makeT('tr'); assert.ok(!healthHtml(t, R).includes('data-fix'));
  assert.ok(healthHtml(t, R, {}).includes('data-fix="divide"')); const h = healthHtml(t, R, { ask: 'divide' });
  assert.ok(h.includes('id="fixYes"') && h.includes('DIVIDE(SUM(Satış[Tutar]), SUM(Satış[Adet]))'));
  assert.ok(healthHtml(t, R, { undo: 2, undoKind: 'duzelt' }).includes('fixUndo')); assert.ok(!healthHtml(t, R, { undo: 2, undoKind: 'sil' }).includes('fixUndo'));
});

// ---- Komut satırı
const CLI = fileURLToPath(new URL('../mcp/cli.mjs', import.meta.url)), kok = mkdtempSync(path.join(os.tmpdir(), 'ms-cli-')), P = path.join(kok, 'Depo.SemanticModel'), T = path.join(P, 'definition', 'tables');
mkdirSync(T, { recursive: true }); mkdirSync(path.join(kok, 'Depo.Report'), { recursive: true });
writeFileSync(path.join(P, 'definition.pbism'), '{"version":"4.0"}'); writeFileSync(path.join(P, 'definition', 'model.tmdl'), 'model Model\n\tculture: tr-TR\n');
writeFileSync(path.join(P, 'definition', 'relationships.tmdl'), "relationship r\n\tfromColumn: 'Satış Kaydı'.MusteriId\n\ttoColumn: Musteri.Id\n");
writeFileSync(path.join(T, 'Satış Kaydı.tmdl'), "table 'Satış Kaydı'\n\n\tmeasure Ortalama = SUM('Satış Kaydı'[Tutar]) / SUM('Satış Kaydı'[Adet])\n\t\tformatString: 0.0\n\n\tcolumn 'Sipariş No'\n\t\tdataType: int64\n\t\tsummarizeBy: sum\n\t\tsourceColumn: No\n\n\tcolumn MusteriId\n\t\tdataType: int64\n\t\tsummarizeBy: none\n\t\tsourceColumn: M\n\n\tcolumn Tutar\n\t\tdataType: decimal\n\t\tsummarizeBy: sum\n\t\tsourceColumn: T\n\n\tcolumn Adet\n\t\tdataType: int64\n\t\tsummarizeBy: sum\n\t\tsourceColumn: A\n\n\tpartition p = m\n\t\tmode: import\n\t\tsource = #table({}, {})\n");
writeFileSync(path.join(T, 'Musteri.tmdl'), 'table Musteri\n\n\tcolumn Id\n\t\tdataType: int64\n\t\tsummarizeBy: none\n\t\tsourceColumn: Id\n\n\tcolumn Ad\n\t\tdataType: string\n\t\tsummarizeBy: none\n\t\tsourceColumn: Ad\n\n\tpartition p = m\n\t\tmode: import\n\t\tsource = #table({}, {})\n');
const raporYaz = (...f) => writeFileSync(path.join(kok, 'Depo.Report', 'report.json'), JSON.stringify(rapor(...f)));
writeFileSync(path.join(kok, 'Depo.Report', 'definition.pbir'), JSON.stringify({ version: '4.0', datasetReference: { byPath: { path: '../Depo.SemanticModel' } } }));
const S = 'Satış Kaydı', TEMIZ = [sel('Measure', S, 'Ortalama'), sel('Column', S, 'Sipariş No'), sel('Column', 'Musteri', 'Ad')];
const kos = (args, env = {}) => { try { return { kod: 0, y: execFileSync(process.execPath, [CLI, ...args], { cwd: kok, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env }, stdio: 'pipe' }) }; } catch (e) { return { kod: e.status, y: e.stdout + e.stderr }; } };
test.after(() => rmSync(kok, { recursive: true, force: true }));

test('Komut satırı: varsayılan sınır yalnız yüksekte durdurur; orta sınırda durur', () => {
  raporYaz(...TEMIZ); const a = kos(['.']); assert.equal(a.kod, 0, a.y); assert.match(a.y, /Kalite kapısı geçti/);
  const b = kos(['.', '--esik', 'orta']); assert.equal(b.kod, 1, b.y); assert.equal(kos(['.', '--fail-on', 'medium', '--lang', 'en']).kod, 1); assert.match(kos(['.', '--lang=en']).y, /Quality gate passed/);
});
test('Komut satırı: modelde olmayan alan yüksek; sınır "yok" ise durdurmaz', () => {
  raporYaz(...TEMIZ, sel('Measure', S, 'Silinmiş')); const a = kos(['.']); assert.equal(a.kod, 1, a.y); assert.match(a.y, /\[yüksek\].*Silinmiş/); assert.equal(kos(['.', '--esik', 'yok']).kod, 0);
});
test('Komut satırı: bulgu .tmdl dosyasını ve satırını gösterir; düzeltme eski ve yeni değeriyle JSON\'da', () => {
  raporYaz(...TEMIZ); kos(['.', '--json', 's.json', '--sarif', 's.sarif', '--md', 's.md', '--esik', 'yok']); const j = JSON.parse(readFileSync(path.join(kok, 's.json'), 'utf8')), d = j.findings.find(f => f.rule === 'divide');
  assert.deepEqual([d.file, d.line], ['Depo.SemanticModel/definition/tables/Satış Kaydı.tmdl', 3]); assert.equal(d.fix.kind, 'expression'); assert.equal(d.fix.after, "DIVIDE(SUM('Satış Kaydı'[Tutar]), SUM('Satış Kaydı'[Adet]))");
  assert.equal(j.findings.find(f => f.rule === 'sumId').line, 6); const s = JSON.parse(readFileSync(path.join(kok, 's.sarif'), 'utf8')); assert.equal(s.version, '2.1.0');
  const r = s.runs[0].results.find(x => x.ruleId === 'divide'); assert.equal(r.level, 'warning'); assert.equal(decodeURI(r.locations[0].physicalLocation.artifactLocation.uri), d.file); assert.ok(s.runs[0].tool.driver.rules.some(x => x.id === 'divide'));
  assert.match(readFileSync(path.join(kok, 's.md'), 'utf8'), /DIVIDE\(SUM/);
});
test('Komut satırı: önceki sonuç verilince yalnız yeni bulgu durdurur', () => {
  raporYaz(...TEMIZ); kos(['.', '--json', 'once.json', '--esik', 'yok']); assert.equal(kos(['.', '--temel', 'once.json', '--esik', 'orta']).kod, 0);
  raporYaz(...TEMIZ, sel('Measure', S, 'Yok Olan')); const b = kos(['.', '--baseline', 'once.json', '--esik', 'orta']); assert.equal(b.kod, 1); assert.match(b.y, /1 yeni bulgu/); raporYaz(...TEMIZ);
});
test('Komut satırı: GitHub\'da satır notu; kapatılan kural söylenmez; yanlış kullanım 2 döner', () => {
  const g = kos(['.'], { GITHUB_ACTIONS: 'true' }).y; assert.match(g, /::warning file=Depo\.SemanticModel\/definition\/tables\/Satış Kaydı\.tmdl,line=3,title=/); assert.ok(!/divide|böl/i.test(kos(['.', '--kapali', 'divide', '--json', 'k.json']).y.match(/✗.*/g) || ''));
  assert.ok(!JSON.parse(readFileSync(path.join(kok, 'k.json'), 'utf8')).findings.some(f => f.rule === 'divide'));
  for (const a of [[], ['.', '--esikk', 'orta'], ['.', '--esik', 'cok'], ['yok-boyle'], ['.', '--temel', 'yok.json']]) assert.equal(kos(a).kod, 2, a.join(' '));
});
