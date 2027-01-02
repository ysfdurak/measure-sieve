// MCP protokol denetimi: sunucuyu gerçekten başlatır ve araçları çağırır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { sampleEntries } from '../web/js/sample.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(path.join(here, '../mcp/package.json'));
const { Client } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href);
const { StdioClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')).href);
const JSZip = (await import(pathToFileURL(req.resolve('jszip')).href)).default;

test('MCP: araçlar listelenir ve örnek PBIT taranır', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-'));
  const zip = new JSZip();
  for (const e of sampleEntries('tr')) zip.file(e.path, await e.read());
  const file = path.join(dir, 'Satış Raporu.pbit');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try {
    const tools = (await client.listTools()).tools.map(t => t.name).sort();
    assert.deepEqual(tools, ['degerleri_karsilastir', 'degerleri_olc', 'desktop_listele', 'devir_belgesi', 'gorsel_sureleri', 'modeli_tara', 'oge_detayi', 'olcu_adimlari', 'olcu_adini_degistir', 'olcu_testleri', 'silme_plani', 'soyagaci', 'temiz_kopya_olustur']);
    // Belgele: soyağacı (görselden kaynağa, kaynaktan görsele) ve devir belgesi
    const up = (await client.callTool({ name: 'soyagaci', arguments: { yollar: [file], ad: 'Genel Bakış › Ürün Tablosu' } })).content[0].text;
    assert.match(up, /2 kaynaktan/); assert.match(up, /Excel dosyası: C:\\Ortak\\Satış\\Ürün Listesi\.xlsx/); assert.match(up, /SQL Server: sql-satis-01/);
    const down = (await client.callTool({ name: 'soyagaci', arguments: { yollar: [file], ad: 'Ürün Listesi.xlsx' } })).content[0].text;
    assert.match(down, /değişirse 2 görsel/);
    const doc = (await client.callTool({ name: 'devir_belgesi', arguments: { yollar: [file], hazirlayan: 'Test' } })).content[0].text;
    assert.match(doc, /^# Devir belgesi: Satış Raporu\.pbit/); assert.match(doc, /\| Hazırlayan \| Test \|/); assert.match(doc, /Çift yönlü filtre/); assert.match(doc, /## Devralan kontrol listesi/); assert.match(doc, /- \[ \] Yenileme zamanı ve sıklığı: ______/); assert.match(doc, /Ağ geçidi/);
    const yaz = await client.callTool({ name: 'devir_belgesi', arguments: { yollar: [file], kaydet: path.join(dir, 'devir.md') } });
    assert.match(yaz.content[0].text, /İndirildi|devir\.md/);
    const dis = await client.callTool({ name: 'devir_belgesi', arguments: { yollar: [file], kaydet: path.join(os.tmpdir(), '..', 'x.md') } });
    assert.ok(dis.isError || /dışına|outside/.test(dis.content[0].text), 'izinli klasör dışına yazılmaz');
    const scan = (await client.callTool({ name: 'modeli_tara', arguments: { yollar: [file] } })).content[0].text;
    assert.match(scan, /\[Kullanılmıyor gibi\] Satış\[Hedefe Uzaklık\]/);
    assert.match(scan, /Toplam Satış = Ciro|Ciro = Toplam Satış/);
    const det = (await client.callTool({ name: 'oge_detayi', arguments: { yollar: [file], ad: 'Toplam Maliyet' } })).content[0].text;
    assert.match(det, /Brüt Kâr/);
    const plan = (await client.callTool({ name: 'silme_plani', arguments: { yollar: [file], dil: 'en' } })).content[0].text;
    assert.match(plan, /Measures\["Hedefe Uzaklık"\]\.Delete\(\);/);
    // Adım adım sınama: sorgu döner, model değişmez; yeni formül verilirse eski ile karşılaştırır
    const adim = async a => (await client.callTool({ name: 'olcu_adimlari', arguments: { yollar: [file], calistir: false, ...a } })).content[0].text;
    assert.match(await adim({ olcu: 'Hedefe Uzaklık' }), /```dax[\s\S]*EVALUATE\nROW\(/); assert.match(await adim({ olcu: 'Hedefe Uzaklık', yeni_formul: '1 + 1' }), /NOT \( \[Eski\] == \[Yeni\] \)/); assert.match(await adim({ olcu: 'Böyle Bir Ölçü Yok' }), /böyle bir ölçü yok/);
    assert.match((await client.callTool({ name: 'olcu_testleri', arguments: { yollar: [file] } })).content[0].text, /"tests" yazılmamış/);
    const outside = await client.callTool({ name: 'modeli_tara', arguments: { yollar: [os.homedir() === dir ? '/' : path.join(os.tmpdir(), '..')] } });
    assert.equal(outside.isError, true, 'izinli klasör dışı reddedilir');
  } finally { await client.close(); await rm(dir, { recursive: true, force: true }); }
});

test('MCP: temizlenmiş kopya ve sayısal doğrulama (sahte motor)', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-'));
  const zip = new JSZip();
  for (const e of sampleEntries('tr')) zip.file(e.path, await e.read());
  const file = path.join(dir, 'Satis.pbit');
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  const pwsh = process.env.MEASURE_SIEVE_PWSH;
  const env = { ...process.env, ...(pwsh ? { MEASURE_SIEVE_MOCK: '1' } : {}) };
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir], env }));
  try {
    const res = (await client.callTool({ name: 'temiz_kopya_olustur', arguments: { yol: file } })).content[0].text;
    assert.match(res, /Doğrulama geçti/);
    assert.match(res, /Satis\.temiz\.pbit/);
    const again = await client.callTool({ name: 'temiz_kopya_olustur', arguments: { yol: file } });
    assert.match(again.content[0].text, /zaten var|exists/, 'üzerine yazmaz');
    // Kopya yeniden taranınca kaldırılan measure'lar yok
    const scan = (await client.callTool({ name: 'modeli_tara', arguments: { yollar: [path.join(dir, 'Satis.temiz.pbit')] } })).content[0].text;
    assert.doesNotMatch(scan, /Hedefe Uzaklık/);
    if (pwsh) {
      const snap = (await client.callTool({ name: 'degerleri_olc', arguments: { yollar: [file], port: 1 } })).content[0].text;
      const id = /olcum-\d+/.exec(snap)[0];
      const cmp = (await client.callTool({ name: 'degerleri_karsilastir', arguments: { olcum: id } })).content[0].text;
      assert.match(cmp, /Rakamlar aynı/);
    }
  } finally { await client.close(); await rm(dir, { recursive: true, force: true }); }
});

test('MCP: temiz_kopya_olustur ayrı raporları da sayar; raporda kullanılan ölçü kopyada kalır, rapor olmayan dosya reddedilir (M9)', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-')), model = path.join(dir, 'm.bim'), thin = path.join(dir, 'ince.pbix');
  await writeFile(model, JSON.stringify({ model: { tables: [{ name: 'Sales', columns: [{ name: 'Amt', sourceColumn: 'Amt' }], measures: [{ name: 'Rev', expression: 'SUM(Sales[Amt])' }, { name: 'Old', expression: '1' }] }] } }));
  const z = new JSZip(); z.file('Connections', '{}');
  z.file('Report/Layout', JSON.stringify({ sections: [{ displayName: 'S', visualContainers: [{ config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', prototypeQuery: { From: [], Select: [{ Measure: { Expression: { SourceRef: { Entity: 'Sales' } }, Property: 'Rev' }, Name: 'Rev' }] } } }) }] }] }));
  await writeFile(thin, await z.generateAsync({ type: 'nodebuffer' }));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try {
    const call = a => client.callTool({ name: 'temiz_kopya_olustur', arguments: { yol: model, dil: 'en', ...a } }).then(r => r.content[0].text);
    assert.match(await call({ raporlar: [model] }), /no copy was made/);
    const out = await call({ raporlar: [thin] });
    assert.match(out, /Verification passed/); assert.match(out, /removed \(1\): Sales\[Old\]/);
    const { readFile } = await import('node:fs/promises');
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'm.clean.bim'), 'utf8')).model.tables[0].measures.map(m => m.name), ['Rev']);
  } finally { await client.close(); await rm(dir, { recursive: true, force: true }); }
});

// Yanlış yazılan alan sessizce yok sayılırsa araç başka bir işi yapıp başarılı görünür (MCP turu, 24 Aralık 2026).
test('MCP: her araç tanınmayan alanı reddeder ve geçerli alanları söyler', async () => {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), os.tmpdir()] }));
  try {
    for (const { name } of (await client.listTools()).tools) {
      const r = await client.callTool({ name, arguments: { boyle_bir_alan_yok: 1 } });
      assert.ok(r.isError && /boyle_bir_alan_yok/.test(r.content[0].text) && /Geçerli alanlar/.test(r.content[0].text), name + ': ' + r.content[0].text.slice(0, 200));
    }
  } finally { await client.close(); }
});
