// Tur 2 (19 Aralık 2026, kötü niyetli klasör): izinli klasördeki, dışarıyı gösteren kırık bağlantı (symlink)
// "hedef yok" denetimini geçiyor, temiz kopya izinli klasörün dışına yazılıyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, symlink, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { sampleEntries } from '../web/js/sample.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(path.join(here, '../mcp/package.json'));
const JSZip = req('jszip');
const { Client } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href);
const { StdioClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')).href);

test('MCP temiz_kopya_olustur: hedef kırık bağlantıysa izinli klasörün dışına yazılmaz', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'olcu-ic-')), dis = await mkdtemp(path.join(os.tmpdir(), 'olcu-dis-'));
  const zip = new JSZip(); for (const e of sampleEntries('tr')) zip.file(e.path, await e.read());
  const file = path.join(dir, 'Satis.pbit'); await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }));
  await symlink(path.join(dis, 'kacti.pbit'), path.join(dir, 'Satis.temiz.pbit'));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir], env: { ...process.env } }));
  try {
    const r = await client.callTool({ name: 'temiz_kopya_olustur', arguments: { yol: file } });
    await assert.rejects(access(path.join(dis, 'kacti.pbit')), 'dışarıda dosya oluşmamalı');
    assert.match(r.content[0].text, /zaten var|exists/);
  } finally { await client.close(); }
});
