// Raporunda veri gösteren görsel olmayan dosya, raporların bağlandığı ortak modeldir: "kullanılmıyor" denmez, temiz kopya ölçüleri silmez (1 Ocak 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os'; import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(path.join(here, '../mcp/package.json')), yukle = ad => import(pathToFileURL(req.resolve(ad)).href);
const { Client } = await yukle('@modelcontextprotocol/client'), { StdioClientTransport } = await yukle('@modelcontextprotocol/client/stdio'), JSZip = (await yukle('jszip')).default;

const MODEL = { model: { tables: [{ name: 'Satis', columns: [{ name: 'Tutar', sourceColumn: 'Tutar' }], measures: [{ name: 'Ciro', expression: 'SUM(Satis[Tutar])' }, { name: 'Eski', expression: '1' }], partitions: [] }] } };
const kart = olcu => ({ config: JSON.stringify({ name: 'v' + olcu, singleVisual: { visualType: 'card', prototypeQuery: { From: [], Select: [{ Measure: { Expression: { SourceRef: { Entity: 'Satis' } }, Property: olcu }, Name: olcu }] } } }) });
const yazi = { config: JSON.stringify({ name: 'y', singleVisual: { visualType: 'textbox', objects: {} } }) };
const sayfa = (...v) => ({ config: '{}', sections: [{ name: 'S', displayName: 'S', visualContainers: v }] });
async function pbit(rapor, model = true) {
  const z = new JSZip();
  if (model) z.file('DataModelSchema', Buffer.from(JSON.stringify(MODEL), 'utf16le')); else z.file('Connections', '{}');
  z.file('Report/Layout', Buffer.from(JSON.stringify(rapor), 'utf16le'));
  return z.generateAsync({ type: 'nodebuffer' });
}
async function dene(dosyalar, is) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ortak-')), yol = {};
  for (const [ad, b] of Object.entries(dosyalar)) await writeFile(yol[ad] = path.join(dir, ad), b);
  const c = new Client({ name: 'test', version: '1.0.0' });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try { await is((name, a) => c.callTool({ name, arguments: a }).then(r => r.content[0].text), yol, dir); } finally { await c.close(); await rm(dir, { recursive: true, force: true }); }
}

for (const [ad, rapor] of [['boş sayfa', sayfa()], ['yalnız açıklama yazısı', sayfa(yazi)]])
  test(`ortak model (${ad}): aday yok, temiz kopya yazılmaz, neden söylenir`, () => pbit(rapor).then(b => dene({ 'ortak.pbit': b }, async (call, yol, dir) => {
    const tara = await call('modeli_tara', { yollar: [yol['ortak.pbit']] });
    assert.doesNotMatch(tara, /kullanılmıyor gibi/i); assert.match(tara, /veri gösteren görsel yok/);
    const kopya = await call('temiz_kopya_olustur', { yol: yol['ortak.pbit'] });
    assert.match(kopya, /veri gösteren görsel yok/); assert.deepEqual(await readdir(dir), ['ortak.pbit']);
    assert.match(await call('silme_plani', { yollar: [yol['ortak.pbit']], dil: 'en' }), /No visual in this file shows data/);
  })));

test('ortak modele bağlı rapor verilince kullanılan kalır, kullanılmayan aday olur', async () => dene({ 'ortak.pbit': await pbit(sayfa()), 'ince.pbix': await pbit(sayfa(kart('Ciro')), false) }, async (call, yol) => {
  const s = await call('temiz_kopya_olustur', { yol: yol['ortak.pbit'], raporlar: [yol['ince.pbix']] });
  assert.match(s, /removed \(1\): Satis\[Eski\]/);
}));

test('görseli olan tek raporda sonuç değişmez; kopya çıktısı başka rapor olabileceğini söyler', async () => dene({ 'tek.pbit': await pbit(sayfa(kart('Ciro'))) }, async (call, yol) => {
  const s = await call('temiz_kopya_olustur', { yol: yol['tek.pbit'] });
  assert.match(s, /removed \(1\): Satis\[Eski\]/); assert.match(s, /Yalnız 1 rapor okundu/);
}));

test('soyagaci: boş ya da yalnız boşluk olan ad reddedilir, dolu ad çalışır', async () => dene({ 'tek.pbit': await pbit(sayfa(kart('Ciro'))) }, async (call, yol) => {
  for (const ad of ['', '   ']) assert.match(await call('soyagaci', { yollar: [yol['tek.pbit']], ad }), /^Ad verilmedi/);
  assert.match(await call('soyagaci', { yollar: [yol['tek.pbit']], ad: '[]' }), /bulunamadı/);
  assert.match(await call('soyagaci', { yollar: [yol['tek.pbit']], ad: 'Ciro' }), /Ciro/);
}));
