// Sorgu Haritası ile ortak yapı: eşzamanlı PBIR okuyucu, alt klasördeki sayfa, klasördeki .pbit/.pbix (MCP)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readPbir, readPbirTexts } from '../web/js/core.js';
import { analyzePaths } from '../mcp/files.mjs';

const vis = (e, p) => JSON.stringify({ name: 'v', visual: { visualType: 'tableEx', query: { queryState: { Values: { projections: [{ field: { Column: { Expression: { SourceRef: { Entity: e } }, Property: p } } }] } } } } });
const FILES = [
  { path: 'R.Report/definition/pages/p1/page.json', text: JSON.stringify({ displayName: 'Ana' }) },
  { path: 'R.Report/definition/pages/p1/visuals/v1/visual.json', text: vis('Urun', 'Ad') },
  { path: 'R.Report/definition/pages/p1/alt/page.json', text: JSON.stringify({ displayName: 'Ayrıntı' }) },
  { path: 'R.Report/definition/pages/p1/alt/visuals/v2/visual.json', text: vis('Urun', 'Resim') }
];

test('ORT-MS-01 readPbirTexts eşzamanlıdır ve readPbir ile aynı sonucu verir', async () => {
  const a = readPbirTexts(FILES, 'R');
  assert.ok(!(a instanceof Promise));
  const b = await readPbir(FILES.map(f => ({ path: f.path, read: async () => new TextEncoder().encode(f.text) })), 'R');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('ORT-MS-02 Alt klasördeki PBIR sayfası adıyla okunur (Sorgu Haritası karşılaştırması)', () => {
  const r = readPbirTexts(FILES, 'R');
  assert.equal(r.pages, 2);
  const pages = new Set(r.refs.map(u => u.page));
  assert.ok(pages.has('Ayrıntı'), 'alt sayfa adı "?" değil');
});

test('ORT-MS-03 MCP: klasör verilince içindeki .pbit ve .pbix dosyaları da okunur (boş sonuç dönmez)', async () => {
  const JSZip = createRequire(new URL('../mcp/package.json', import.meta.url))('jszip');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ms-klasor-'));
  const bim = { model: { tables: [{ name: 'T', columns: [{ name: 'A', sourceColumn: 'A' }], measures: [{ name: 'Kullanilmayan', expression: 'SUM(T[A])' }, { name: 'Kart', expression: 'COUNTROWS(T)' }] }] } };
  const layout = { sections: [{ displayName: 'S', visualContainers: [{ config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { From: [{ Name: 't', Entity: 'T' }], Select: [{ Measure: { Expression: { SourceRef: { Source: 't' } }, Property: 'Kart' }, Name: 'T.Kart' }] } } }) }] }] };
  const z = new JSZip();
  z.file('DataModelSchema', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(bim), 'utf16le')]));
  z.file('Report/Layout', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(layout), 'utf16le')]));
  await mkdir(path.join(dir, 'alt'));
  await writeFile(path.join(dir, 'alt', 'Rapor.pbit'), await z.generateAsync({ type: 'nodebuffer' }));
  try {
    const r = await analyzePaths([dir]);
    assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
    const items = r.results.flatMap(x => x.items).filter(n => n.kind === 'measure');
    assert.equal(items.length, 2, 'klasördeki .pbit okunur');
    assert.equal(items.find(n => n.name === 'Kullanilmayan').status, 'unused');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
