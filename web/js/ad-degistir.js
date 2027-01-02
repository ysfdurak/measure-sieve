// Measure Sieve · Görselde kullanılan ölçünün adını dosyada değiştirme.
// Aslına dokunmaz: model ve rapor dosyalarının birlikte değiştiği YENİ bir kopya üretir, sonra kopyayı baştan okuyup aslıyla karşılaştırır.
// Açık Power BI Desktop'ta yapılmaz: dışarıdan değişen ad görsellere taşınmaz, görsel kırılır. Kopya PBIP, PBIT ve model.bim'den çıkar.
import { analyze, buildProjects, decode, extractGroup, foldName, nodeLabel, norm, notFullyRead, parseJson, tmdlLines } from './core.js';
import { encodeLike, patchedEntries } from './clean.js';
import { renameRefs } from './edit.js';

const sameNorm = (a, b) => norm(a) === norm(b), tmdlQuote = s => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
const tmdlUnquote = s => (/^'/.test(s) ? s.slice(1, -1).replace(/''/g, "'") : s);

/** Kopya üretmeyi engelleyen neden { code, names } ya da null */
export function copyRenameBlock(res, n, name) {
  const src = res.source, ad = String(name || '').trim(), no = (code, names = []) => ({ code, names });
  if (!n || n.kind !== 'measure' || n.origin !== 'model') return no('kind');
  if (!src || !['tmdl', 'pbit', 'bim'].includes(src.format)) return no('format');
  const nf = notFullyRead(res); if (nf) return no(nf + 'Unread'); if (res.splitLayout) return no('splitLayout');
  if (!ad || ad.length > 100 || /[\u0000-\u001f]/.test(ad) || ad === n.name) return no('badName');
  const cak = res.nodes.filter(x => x !== n && foldName(x.name) === foldName(ad) && (x.kind === 'measure' || x.table === n.table)); if (cak.length) return no('exists', cak.map(nodeLabel));
  const ayni = res.nodes.filter(x => x !== n && x.kind === 'measure' && foldName(x.name) === foldName(n.name)); if (ayni.length) return no('twin', ayni.map(nodeLabel));
  // Ayrı yüklenen PBIX raporu bu kopyanın içinde değil: orada kullanılıyorsa o rapor kırılırdı
  const ayri = [...new Set((src.extraReports || []).filter(r => n.usages.some(u => u.report === r.name)).map(r => r.name))]; if (ayri.length) return no('otherReport', ayri);
  return null;
}

/* ---------------------------------------------------------------- Model */

const DAX_HEAD = /^(\t*)(measure|column|calculationItem|function|tablePermission|formatStringDefinition|detailRowsDefinition|targetExpression|statusExpression|trendExpression|noSelectionExpression|multipleOrEmptySelectionExpression|source)\b((?:\s+(?:'(?:[^']|'')*'|[^\s='][^\s=]*))?)\s*=(.*)$/;
const tabCount = l => /^\t*/.exec(l)[0].length;

/** Bir .tmdl dosyası: ölçünün kendi başlığı, adı kullanan DAX, perspektif ve çeviri kayıtları. Değişmediyse null. Power Query koduna bakılmaz. */
export function renameTmdl(text, n, name) {
  const nl = /\r\n/.test(text) ? '\r\n' : '\n', L = tmdlLines(text), out = [...L]; let tablo = null, bolum = '', dil = null;
  const baslik = (i, kw) => { const m = new RegExp(`^(\\t*${kw}\\s+)('(?:[^']|'')*'|[^\\s=]+)(.*)$`).exec(out[i]); if (m && sameNorm(tmdlUnquote(m[2]), n.name)) out[i] = m[1] + tmdlQuote(name) + m[3]; };
  for (let i = 0; i < L.length; i++) {
    const l = L[i], d = tabCount(l), s = l.trim(); if (!s || s.startsWith('///')) continue;
    const kap = /^(?:ref\s+)?(table|perspectiveTable)\s+('(?:[^']|'')*'|[^\s=]+)\s*$/.exec(s); if (kap) { tablo = tmdlUnquote(kap[2]); continue; }
    const p = /^partition\b.*=\s*(\S+)\s*$/.exec(s); if (p) { bolum = p[1].toLowerCase(); continue; }
    if (/^linguisticMetadata\s*=/.test(s)) { dil = [i + 1, d]; continue; }
    if (/^expression\b/.test(s) || /^annotation\b|^extendedProperty\b/.test(s)) { while (i + 1 < L.length && (!L[i + 1].trim() || tabCount(L[i + 1]) > d)) i++; continue; }
    if (sameNorm(tablo, n.table) && /^measure\b/.test(s)) baslik(i, 'measure');
    if (sameNorm(tablo, n.table) && /^perspectiveMeasure\b/.test(s)) baslik(i, 'perspectiveMeasure');
    const h = DAX_HEAD.exec(l); if (!h || (h[2] === 'source' && bolum !== 'calculated')) continue;
    let j = i + 1; while (j < L.length && (!L[j].trim() || tabCount(L[j]) >= (/^(?:measure|column|calculationItem|function|tablePermission)$/.test(h[2]) ? d + 2 : d + 1))) j++;
    const ilk = out[i], esit = ilk.length - h[4].length, govde = [ilk.slice(esit), ...L.slice(i + 1, j)].join('\n'), yeni = renameRefs(govde, n, name, null, n.sutunlu);
    if (yeni !== govde) { const g = yeni.split('\n'); out[i] = ilk.slice(0, esit) + g[0]; for (let k = 1; k < g.length; k++) out[i + k] = g[k]; }
    i = j - 1;
  }
  if (dil) { // Soru-cevap dil verisi: girintili JSON
    const [a, d] = dil; let b = a; while (b < L.length && (!L[b].trim() || tabCount(L[b]) > d)) b++;
    const y = linguisticRename(L.slice(a, b).join('\n'), n, name); if (y != null) y.split('\n').forEach((x, k) => { out[a + k] = x; });
  }
  const yeni = out.join(nl), eski = L.join(nl); return yeni === eski ? null : yeni;
}
/** { "ConceptualEntity": "Sales", "ConceptualProperty": "Revenue" } bağlarını metin düzeni bozulmadan değiştirir */
function linguisticRename(text, n, name) {
  const q = s => JSON.stringify(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), r = new RegExp(`("ConceptualEntity"\\s*:\\s*${q(n.table)}\\s*,\\s*"ConceptualProperty"\\s*:\\s*)${q(n.name)}`, 'g');
  const y = text.replace(r, (_, a) => a + JSON.stringify(name)); return y === text ? null : y;
}

/** model.bim / DataModelSchema: yerinde değiştirir, değişen yer sayısını verir */
export function renameBim(json, n, name) {
  const m = json.model || json; let say = 0;
  const dax = (o, k) => { const v = o && o[k]; if (v == null) return; const e = Array.isArray(v) ? v.join('\n') : String(v), y = renameRefs(e, n, name, null, n.sutunlu); if (y !== e) { o[k] = Array.isArray(v) ? y.split('\n') : y; say++; } };
  const olcu = (list, t) => (list || []).forEach(x => { if (sameNorm(t, n.table) && sameNorm(x.name, n.name)) { x.name = name; say++; } });
  (m.tables || []).forEach(t => {
    (t.measures || []).forEach(x => { dax(x, 'expression'); dax(x.detailRowsDefinition, 'expression'); dax(x.formatStringDefinition, 'expression'); ['targetExpression', 'statusExpression', 'trendExpression'].forEach(k => dax(x.kpi, k)); });
    olcu(t.measures, t.name); (t.columns || []).forEach(x => dax(x, 'expression')); dax(t.defaultDetailRowsDefinition, 'expression');
    (t.partitions || []).forEach(p => { if (p.source && p.source.type === 'calculated') dax(p.source, 'expression'); });
    const g = t.calculationGroup; if (g) { (g.calculationItems || []).forEach(x => { dax(x, 'expression'); dax(x.formatStringDefinition, 'expression'); }); [g.noSelectionExpression, g.multipleOrEmptySelectionExpression].forEach(x => { dax(x, 'expression'); dax(x && x.formatStringDefinition, 'expression'); }); }
  });
  (m.roles || []).forEach(r => (r.tablePermissions || []).forEach(p => dax(p, 'filterExpression'))); (m.functions || []).forEach(f => dax(f, 'expression'));
  (m.perspectives || []).forEach(p => (p.tables || []).forEach(t => olcu(t.measures, t.name)));
  (m.cultures || []).forEach(c => {
    (((c.translations || {}).model || {}).tables || []).forEach(t => olcu(t.measures, t.name));
    const lm = c.linguisticMetadata; if (!lm || lm.content == null) return; const metin = typeof lm.content === 'string', y = linguisticRename(metin ? lm.content : JSON.stringify(lm.content), n, name); if (y != null) { lm.content = metin ? y : JSON.parse(y); say++; }
  });
  return say;
}

/* ---------------------------------------------------------------- Rapor */

/** Rapor JSON'unu (görsel, sayfa, yer imi, eski Layout) gezer ve ölçüye giden bağları değiştirir. İçine metin olarak yazılmış JSON da açılır. Dönüş: değişen yer sayısı */
export function renameReport(json, n, name) {
  let say = 0; const eski = `${n.table}.${n.name}`, yeni = `${n.table}.${name}`;
  const ref = s => s === eski ? yeni : /^\w+\(.*\)$/s.test(s) && s.slice(s.indexOf('(') + 1, -1) === eski ? s.slice(0, s.indexOf('(') + 1) + yeni + ')' : s;
  const gez = (o, al) => {
    if (Array.isArray(o)) { o.forEach((v, i) => { if (typeof v === 'string') o[i] = metin(v, al, ''); else gez(v, al); }); return; }
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.From)) { al = { ...al }; o.From.forEach(f => { if (f && f.Name && f.Entity) al[f.Name] = f.Entity; }); }
    const m = o.Measure, sr = m && m.Expression && m.Expression.SourceRef, tb = sr && (sr.Entity || al[sr.Source]);
    const bizim = m && typeof m === 'object' && sameNorm(m.Property, n.name) && (tb ? sameNorm(tb, n.table) : !!sr);
    if (bizim) { m.Property = name; say++; }
    // Gösterilen ad alanla aynıysa birlikte değişir; kullanıcının görselde verdiği ad (displayName) durur
    const alan = o.field && o.field.Measure && o.field.Measure.Property, once = alan && sameNorm(alan, n.name);
    if ((once || bizim) && typeof o.nativeQueryRef === 'string' && sameNorm(o.nativeQueryRef, n.name)) { o.nativeQueryRef = name; say++; }
    if (bizim && typeof o.NativeReferenceName === 'string' && sameNorm(o.NativeReferenceName, n.name)) { o.NativeReferenceName = name; say++; }
    // Rapor ölçüleri: { entity, name } başvuruları ve DAX
    if (o.references && Array.isArray(o.references.measures)) o.references.measures.forEach(r => { if (r && sameNorm(r.name, n.name) && (r.entity == null || sameNorm(r.entity, n.table)) && !r.schema) { r.name = name; say++; } });
    for (const k of Object.keys(o)) {
      const v = o[k], k2 = ref(k); if (typeof v === 'string') o[k] = metin(v, al, k); else gez(v, al);
      if (k2 !== k) { const ciftler = Object.entries(o).map(([a, b]) => [a === k ? k2 : a, b]); Object.keys(o).forEach(a => delete o[a]); ciftler.forEach(([a, b]) => { o[a] = b; }); say++; }
    }
  };
  const metin = (v, al, k) => {
    if (/^\s*[{[]/.test(v) && v.includes(n.name.slice(0, 1))) { try { const x = JSON.parse(v), once = say; gez(x, al); return say > once ? JSON.stringify(x) : v; } catch { /* düz metin */ } }
    const r = ref(v); if (r !== v) { say++; return r; }
    if (/^expression$/i.test(k) && v.includes('[')) { const y = renameRefs(v, n, name, null, n.sutunlu); if (y !== v) { say++; return y; } }
    return v;
  };
  gez(json, {}); return say;
}

/* ---------------------------------------------------------------- Kopya ve doğrulama */

const underRoot = (p, root) => !root || p.toLowerCase().startsWith(root.toLowerCase() + '/');
const jsonIndent = t => (/\n {2}\S/.test(t) ? 2 : /\n\t\S/.test(t) ? '\t' : undefined);

/** → { changed: Map(path → bytes), deleted: Set, places: { model, report } } */
export async function buildRename(res, n, name) {
  n = { ...n, sutunlu: new Set(res.nodes.filter(x => x.kind === 'column' && foldName(x.name) === foldName(n.name)).map(x => foldName(x.table))) };
  const src = res.source, changed = new Map(), places = { model: 0, report: 0 }, files = src.group ? src.group.entries : src.files;
  for (const e of files) {
    const p = e.path; let y = null, b;
    if (src.format === 'tmdl' ? /\.tmdl$/i.test(p) && underRoot(p, src.key) : src.files.some(f => f.path === p) && /(^|\/)(datamodelschema|[^/]*\.bim)$/i.test(p)) {
      b = await e.read(); const t = decode(b);
      if (src.format === 'tmdl') y = renameTmdl(t, n, name); else { const j = parseJson(t); if (renameBim(j, n, name)) y = JSON.stringify(j, null, jsonIndent(t)); }
      if (y != null) places.model++;
    } else if (/\.json$|(^|\/)Report\/Layout$|\.pbir$/i.test(p) && !/(^|\/)(StaticResources|CustomVisuals|\.pbi)\//i.test(p) && !/diagramlayout/i.test(p)) {
      b = await e.read(); const t = decode(b); if (!t.includes(JSON.stringify(n.name).slice(1, -1)) && !/\\u/.test(t)) continue; let j; try { j = parseJson(t); } catch { continue; }
      if (renameReport(j, n, name)) { y = JSON.stringify(j, null, jsonIndent(t)); if (/\r\n/.test(t)) y = y.replace(/\n/g, '\r\n'); places.report++; }
    }
    if (y != null) changed.set(p, encodeLike(b, y));
  }
  return { format: src.format, changed, deleted: new Set(), places };
}

/** Kopya baştan okunur: her öğenin durumu ve kullanım yeri sayısı aynı, kırık alan ve formül yok. → { ok, problems: [metin], after } */
export async function verifyRename(before, n, name, out) {
  const src = before.source, grup = src.group || { label: src.key, kind: 'folder', entries: src.files }, x = await extractGroup({ ...grup, entries: patchedEntries(grup, out) });
  const { projects } = buildProjects([x]), p = projects.find(q => q.source && q.source.key === src.key) || projects[0]; (src.extraReports || []).forEach(r => { if (!p.reports.includes(r)) p.reports.push(r); });
  const after = analyze(p), ad = (k, v) => `${v.kind}|${norm(v.table)}|${norm(k)}`, sonra = new Map(after.items.map(v => [ad(v.name, v), v])), sorun = [];
  before.items.forEach(v => {
    const k = sonra.get(ad(v === n ? name : v.name, v)); if (!k) { sorun.push(nodeLabel(v)); return; }
    if (k.status !== v.status || k.usages.length !== v.usages.length || k.usedBy.size !== v.usedBy.size) sorun.push(`${nodeLabel(k)}: ${v.usages.length}/${v.usedBy.size} → ${k.usages.length}/${k.usedBy.size}`);
  });
  if (after.items.length !== before.items.length) sorun.push(`${before.items.length} → ${after.items.length}`);
  const eksik = r => new Set(r.missing.map(m => `${m.table || ''}[${m.name}]`)), e0 = eksik(before); eksik(after).forEach(m => { if (!e0.has(m)) sorun.push(m); });
  const kirik = r => (r.broken || []).reduce((s, b) => s + b.refs.length, 0); if (kirik(after) > kirik(before)) sorun.push((after.broken || []).map(b => `${b.from} → ${b.refs.join(', ')}`).join('; '));
  return { ok: !sorun.length, problems: [...new Set(sorun)].slice(0, 20), after };
}
