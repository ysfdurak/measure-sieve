// Diskteki bir yolu (PBIT/PBIX/ZIP dosyası, PBIP klasörü, model.bim, .tmdl) çekirdeğin
// anladığı "giriş" listesine çevirir. Yalnızca okur; hiçbir dosyaya yazmaz.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { parseSettings, mergeSettings, SETTINGS_FILE } from '../web/js/settings.js';
import { ruleFileNames, extractGroup, buildProjects, analyze, sniff, readZipEntry, entryLimit, lostFile, LIMITS } from '../web/js/core.js';

const MAX_FILES = 20000;
const MAX_BYTES = 300 * 1024 * 1024;
const SKIP = new Set(['.git', 'node_modules', '.pbi']);

async function walkDir(root) {
  const out = []; let bytes = 0;
  async function rec(dir) {
    for (const d of await fs.readdir(dir, { withFileTypes: true })) {
      if (SKIP.has(d.name)) continue;
      const full = path.join(dir, d.name);
      if (d.isDirectory()) { if (/(^|[\\/])StaticResources[\\/](?!SharedResources$|RegisteredResources$|SharedResources[\\/]BaseThemes$)[^\\/]+/i.test(path.relative(root, full))) continue; await rec(full); continue; }
      if (!d.isFile()) continue;
      if (!/\.(json|tmdl|bim|pbir|pbism|pbip)$/i.test(d.name)) continue;
      const st = await fs.stat(full); bytes += st.size;
      if (out.length >= MAX_FILES || bytes > MAX_BYTES) throw new Error('tooLarge');
      out.push({ path: path.relative(root, full).split(path.sep).join('/'), read: async () => new Uint8Array(await fs.readFile(full)) });
    }
  }
  await rec(root);
  return out;
}

/** Bir yolu okur ve { label, extraction } ya da { label, error } döndürür. */
export async function readPath(p) {
  const st = await fs.stat(p);
  const label = path.basename(p);
  if (st.isDirectory()) {
    // .pbip dosyasının kendisi yalnızca işaretçidir; klasörün tamamı okunur
    let entries; try { entries = await walkDir(p); } catch (e) { if (e.message !== 'tooLarge') throw e; return { label, error: 'tooLarge' }; } // sınır aşıldı: kod değil cümle gösterilir
    return { label, extraction: await extractGroup({ label, kind: 'folder', entries }) };
  }
  if (/\.pbip$/i.test(p)) return readPath(path.dirname(p));
  if (st.size > LIMITS.fileBytes) return { label, error: 'tooLarge' };
  const buf = await fs.readFile(p);
  if (/\.(pbit|pbix|zip)$/i.test(p)) {
    const kind = sniff(buf.subarray(0, 8));
    if (kind === 'protected') return { label, error: 'protected' };
    if (kind !== 'zip') return { label, error: 'notZip' };
    const zip = await JSZip.loadAsync(buf); const entries = [];
    zip.forEach((rel, e) => { if (!e.dir) entries.push({ path: rel, read: () => readZipEntry(e, entryLimit(rel)) }); });
    return { label, extraction: await extractGroup({ label, kind: 'zip', entries }) };
  }
  if (/\.(bim|json|tmdl)$/i.test(p)) {
    return { label, extraction: await extractGroup({ label, kind: 'folder', entries: [{ path: label, read: async () => new Uint8Array(buf) }] }) };
  }
  return { label, error: 'unsupported' };
}

/** Bir ya da birden çok yolu okuyup analiz sonuçlarını döndürür. */
// Klasörün içindeki .pbit/.pbix dosyaları (PBIP klasörü değil) ayrı ayrı okunur; yoksa klasör boş sonuç verirdi.
async function packedIn(dir) {
  const out = [];
  async function rec(d) {
    for (const x of await fs.readdir(d, { withFileTypes: true })) {
      if (SKIP.has(x.name)) continue;
      const full = path.join(d, x.name);
      if (x.isDirectory()) { if (!/\.(semanticmodel|dataset|report)$/i.test(x.name)) await rec(full); }
      else if (x.isFile() && /\.(pbit|pbix)$/i.test(x.name)) out.push(full);
      if (out.length >= MAX_FILES) return;
    }
  }
  await rec(dir); return out;
}

/** Ekip ayarları: verilen klasörün içinde, dosyanın yanında, bir üst klasörde ya da (git deposundaysa) deponun köküne kadar yukarıda. */
async function settingsNear(p, allow) {
  const out = [], isDir = (await fs.stat(p)).isDirectory(); let d = path.dirname(p); const yol = [];
  const repo = await (async () => { for (let x = isDir ? p : d, k = 0; k < 12; k++) { if (await fs.stat(path.join(x, '.git')).catch(() => null)) return x; const u = path.dirname(x); if (u === x) break; x = u; } return null; })();
  if (repo === p) return out;
  for (;;) { yol.push(d); const u = path.dirname(d); if (u === d || d === repo || !repo) break; d = u; }
  for (const k of yol) { const f = path.join(k, SETTINGS_FILE); if (allow && !allow(k)) break; const text = await fs.readFile(f, 'utf8').catch(() => null); if (text !== null) out.push({ name: f, text, files: await ruleFiles(k, text, allow) }); }
  return out;
}
/** Ayar dosyasında adı geçen hazır kural dosyaları; ayar dosyasının klasörüne göre okunur */
export async function ruleFiles(dir, text, allow) { const out = []; for (const n of ruleFileNames(text)) { const f = path.join(dir, n), st = await fs.stat(f).catch(() => null); out.push({ name: n, text: st && st.isFile() && st.size < 2e7 && (!allow || allow(path.dirname(await fs.realpath(f)))) ? await fs.readFile(f, 'utf8') : null }); } return out; }
/** Klasörün içindeki her okunan dosyanın değişme zamanı: MCP önbelleği, içerik değişince yeniden okur. */
export async function stampOf(p, allow) {
  const st = await fs.stat(p), yakin = (await settingsNear(p, allow)).map(s => s.name + ':' + s.text.length + ':' + s.text + s.files.map(f => f.text).join('|')).join('|'); if (!st.isDirectory()) return `${p}:${st.mtimeMs}:${st.size}|${yakin}`;
  let n = 0, son = 0, boy = 0; const rec = async d => { for (const x of await fs.readdir(d, { withFileTypes: true })) { if (SKIP.has(x.name)) continue; const f = path.join(d, x.name); if (x.isDirectory()) await rec(f); else if (/\.(json|tmdl|bim|pbir|pbism|pbip|pbix|pbit)$/i.test(x.name)) { const s = await fs.stat(f); n++; boy += s.size; son = Math.max(son, s.mtimeMs); } } };
  await rec(p); return `${p}:${n}:${boy}:${son}|${yakin}`;
}
/** settings: elle verilen ayar dosyası { name, text }; verilirse yakındakiler aranmaz. allow: okunabilecek klasör mü (MCP'nin izinli klasörleri). */
export async function analyzePaths(paths, { settings = null, allow = null, bpa = [] } = {}) {
  const extractions = [], errors = [], roots = [];
  const expanded = [], given = new Set(paths);
  for (const p of paths) {
    expanded.push(p);
    try { if ((await fs.stat(p)).isDirectory()) expanded.push(...await packedIn(p)); } catch (e) { /* readPath hatayı bildirir */ }
  }
  paths = expanded;
  for (const p of paths) {
    const r = await readPath(p);
    // Adıyla verilen ama açılamayan rapor dosyası: o modelde neyin kullanıldığı bilinmez (olcu-elegi-4-02). Klasörde rastlanan dosya sayılmaz.
    if (r.error) { errors.push({ label: r.label, error: r.error }); if (given.has(p) && /\.(pbit|pbix|zip)$/i.test(p)) extractions.push({ ...lostFile(r.label, r.error), notes: [] }); }
    else extractions.push(r.extraction);
    if (extractions.length > roots.length) roots.push(/\.pbip$/i.test(p) ? path.dirname(p) : p);
  }
  const { projects, notes } = buildProjects(extractions);
  const files = new Map(); if (settings) files.set(settings.name, settings);
  else { for (const p of given) for (const s of await settingsNear(p, allow).catch(() => [])) files.set(path.resolve(s.name), s); extractions.forEach((x, i) => (x.settings || []).forEach(s => files.set(path.resolve(roots[i], s.name), s))); }
  // Elle verilen kural dosyaları (--bpa) ayar dosyasında yazılmış gibi eklenir
  const ek = bpa.map(b => ({ name: path.basename(b.name), failed: false, ...parseSettings(JSON.stringify({ bpaFiles: [path.basename(b.name)] }), path.basename(b.name), [{ name: path.basename(b.name), text: b.text }]) }));
  const read = [...files].map(([name, s]) => ({ name, ...parseSettings(s.text, name, s.files || []) })).concat(ek), ayar = read.some(x => !x.failed) ? mergeSettings(read.map(x => x.settings)) : null;
  return { results: projects.map(p => Object.assign(analyze(p), { settings: ayar })), notes, errors, settingsFiles: read.filter(x => !x.failed).map(x => x.name), settingsProblems: read.flatMap(x => x.problems) };
}
