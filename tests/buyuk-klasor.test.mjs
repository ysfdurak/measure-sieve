// 20.000'den fazla dosyalı klasör: komut satırı çökmez, MCP kod göstermez; ne yapılacağı cümleyle yazılır (2 Ocak 2027)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { readPath } from '../mcp/files.mjs';
test('dosya sınırını aşan klasör: cümle ve çıkış kodu 2', async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'msb-')), k = path.join(d, 'a.SemanticModel'); await fs.mkdir(k);
  try {
    for (let i = 0; i < 20001; i += 500) await Promise.all(Array.from({ length: Math.min(500, 20001 - i) }, (_, j) => fs.writeFile(path.join(k, `f${i + j}.json`), '{}')));
    assert.equal((await readPath(d)).error, 'tooLarge');
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../mcp/cli.mjs', import.meta.url)), d], { encoding: 'utf8' }); assert.equal(r.status, 2); assert.match(r.stdout + r.stderr, /20\.000'den fazla dosya/); assert.doesNotMatch(r.stderr, /at async/);
  } finally { await fs.rm(d, { recursive: true, force: true }); }
});
