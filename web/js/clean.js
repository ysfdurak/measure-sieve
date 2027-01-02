// Measure Sieve · temizlenmiş kopya ve yapısal doğrulama
// Aslına hiç dokunmaz: seçilen öğeleri çıkarılmış YENİ dosyalar üretir, sonra bu kopyayı yeniden
// analiz edip aslıyla karşılaştırır. Yalnızca güvenle kaldırılabilecek öğeler kaldırılır:
//   - model measure'ları
//   - hesaplanmış sütunlar
//   - hesaplanmış tablolar (alan parametreleri dahil)
// Kaldırılmayanlar (gerekçesiyle listelenir): veri sütunları ve içe aktarılan tablolar (Power Query'de
// kaldırılmalı), rapor measure'ları, raporda/güvenlik rolünde/ilişkide kullanılanlar, kalan bir öğeyi bozacaklar.
import { removalPlan, blockedUnits, extractGroup, buildProjects, analyze, decode, parseJson, norm, nodeLabel, modelFromBim, modelFromTmdl, tmdlLines, notFullyRead, tailClosed } from './core.js';

/* ---------------------------------------------------------------- 1. Ne kaldırılabilir? */

/** Tabloyla birlikte giden yapısal kullanımlar; tek başına silmeyi engellemez (Power Query kullanıcıları ayrıca denetlenir). */
const OWN = new Set(['relationship', 'key', 'calendar', 'refresh', 'mquery']);

export function cleanupPlan(res, selection) {
  const N = res.nodes, T = res.tables;
  // Yalnızca hesaplanmış tablolar bütün olarak silinebilir; diğer tablo seçimleri ayrıca not edilir
  // ve içlerindeki tek tek seçilmiş öğeler kendi başına değerlendirilir.
  const pre = [];
  selection = selection.filter(s => {
    if (tailClosed(res, s)) { pre.push({ label: s.kind === 'table' ? `'${T[s.id].name}'` : nodeLabel(N[s.id]), code: 'bareTail' }); return false; }
    if (s.kind !== 'table') return true;
    const t = T[s.id]; if (t.calculated && !t.calcGroup) return true;
    pre.push({ label: `'${t.name}'`, code: t.calcGroup ? 'calcGroup' : 'importTable' }); return false;
  });
  const plan = removalPlan(res, selection);
  const skipped = new Map(); // unit index → {code, detail}
  const units = plan.units;
  const label = u => u.kind === 'table' ? `'${T[u.id].name}'` : nodeLabel(N[u.id]);
  // Modelin tanınmayan bir parçası varsa (K5) ya da nesneler olağan dosyaların dışına dağılmışsa kopyadan hiçbir şey silinmez:
  // ilkinde orada neyin kullanıldığı bilinmez, ikincisinde silinecek blok bu aracın düzenlediği dosyada değildir.
  // Raporun bir parçası okunamadıysa da aynı.
  const nf = notFullyRead(res), stop = nf ? nf + 'Unread' : res.splitLayout ? 'splitLayout' : null;
  // Önce türe göre ele
  units.forEach((u, i) => {
    if (stop) return skipped.set(i, { code: stop });
    if (u.kind === 'table') {
      const t = T[u.id];
      if (!t.calculated || t.calcGroup) return skipped.set(i, { code: t.calcGroup ? 'calcGroup' : 'importTable' });
    } else {
      const n = N[u.id];
      if (n.origin !== 'model') return skipped.set(i, { code: 'reportMeasure' });
      if (n.kind === 'column' && !n.calculated) return skipped.set(i, { code: n.tableId != null && T[n.tableId].calculated ? 'calcTableCol' : 'dataColumn' });
      if ((n.hierarchies || []).some(h => h.used)) return skipped.set(i, { code: 'structural', detail: 'hierarchy' });
      // Yalnız büyük/küçük harfi farklı kardeşi kalıyorsa dosyada hangisinin silineceği karışmasın
      if (N.some(x => x !== n && x.kind === n.kind && norm(x.name) === norm(n.name) && norm(x.table) === norm(n.table) && !units.some(y => y.members.has(x.id)))) return skipped.set(i, { code: 'sameName' });
    }
    const members = [...u.members].map(m => N[m]);
    if (members.some(m => m.usages.length)) return skipped.set(i, { code: 'inReport' });
    const st = members.flatMap(m => m.structural).concat(u.kind === 'table' ? T[u.id].structural : []).filter(s => !(u.kind === 'table' && OWN.has(s.what)));
    if (st.length) return skipped.set(i, { code: 'structural', detail: st[0].what });
  });
  // Sonra bağımlılık: kalan bir öğe bunu kullanıyorsa kaldırma. Atlanan her öğe başkalarını da etkileyebilir.
  const first = new Map([...skipped.keys()].map(i => [units[i], []]));
  blockedUnits(res, units, first).forEach((names, u) => { const i = units.indexOf(u); if (!skipped.has(i)) skipped.set(i, { code: 'breaks', detail: names.join(', ') }); });
  const keep = units.filter((u, i) => !skipped.has(i));
  const rm = { tables: new Set(), measures: new Set(), columns: new Set(), hierarchies: new Set(), levels: new Set() }; // anahtar: tablo|ad (küçük harf)
  keep.forEach(u => {
    if (u.kind === 'table') rm.tables.add(norm(T[u.id].name));
    else { const n = N[u.id]; (n.kind === 'measure' ? rm.measures : rm.columns).add(norm(n.table) + '|' + norm(n.name)); }
  });
  // Sütunu giden hiyerarşi düzeyleri ve boşalan hiyerarşiler: perspektif ve çeviri kayıtları da bunlara bakar
  T.forEach(t => (t.hierarchies || []).forEach(h => {
    const gone = h.levels.filter(l => rm.columns.has(norm(t.name) + '|' + norm(l.column)));
    gone.forEach(l => rm.levels.add([t.name, h.name, l.name].map(norm).join('|')));
    if (gone.length && gone.length === h.levels.length) rm.hierarchies.add(norm(t.name) + '|' + norm(h.name));
  }));
  return {
    rm, removed: keep.map(label),
    removedUnits: keep,
    skipped: pre.concat(units.map((u, i) => skipped.has(i) ? { label: label(u), ...skipped.get(i) } : null).filter(Boolean))
  };
}

/* ---------------------------------------------------------------- 2. TMSL (PBIT, model.bim) */

const hasKey = (set, ...parts) => !!set && set.has(parts.map(norm).join('|'));

export function applyBim(json, rm) {
  const m = json.model || json;
  const tGone = n => rm.tables.has(norm(n));
  const cGone = (t, c) => tGone(t) || rm.columns.has(norm(t) + '|' + norm(c));
  m.tables = (m.tables || []).filter(t => !tGone(t.name));
  m.tables.forEach(t => {
    if (t.measures) t.measures = t.measures.filter(x => !rm.measures.has(norm(t.name) + '|' + norm(x.name)));
    if (t.columns) {
      t.columns = t.columns.filter(c => !cGone(t.name, c.name));
      t.columns.forEach(c => {
        if (c.sortByColumn && cGone(t.name, c.sortByColumn)) delete c.sortByColumn;
        const g = c.relatedColumnDetails; if (g && g.groupByColumns) { g.groupByColumns = g.groupByColumns.filter(x => !cGone(t.name, typeof x === 'string' ? x : x.groupingColumn)); if (!g.groupByColumns.length) delete c.relatedColumnDetails; }
      });
    }
    if (t.hierarchies) {
      t.hierarchies.forEach(h => { h.levels = (h.levels || []).filter(l => !cGone(t.name, l.column)); h.levels.forEach((l, i) => { l.ordinal = i; }); });
      t.hierarchies = t.hierarchies.filter(h => h.levels.length);
    }
  });
  if (m.relationships) m.relationships = m.relationships.filter(r => !cGone(r.fromTable, r.fromColumn) && !cGone(r.toTable, r.toColumn));
  // Perspektif ve çeviri: silinen tablo, ölçü, sütun, hiyerarşi ve düzeyin kaydı da gider
  const prune = owner => {
    if (!owner || !owner.tables) return;
    owner.tables = owner.tables.filter(pt => !tGone(pt.name));
    owner.tables.forEach(pt => {
      if (pt.measures) pt.measures = pt.measures.filter(x => !rm.measures.has(norm(pt.name) + '|' + norm(x.name)));
      if (pt.columns) pt.columns = pt.columns.filter(x => !cGone(pt.name, x.name));
      if (pt.hierarchies) {
        pt.hierarchies = pt.hierarchies.filter(x => !hasKey(rm.hierarchies, pt.name, x.name));
        pt.hierarchies.forEach(h => { if (h.levels) h.levels = h.levels.filter(l => !hasKey(rm.levels, pt.name, h.name, l.name)); });
      }
    });
  };
  (m.perspectives || []).forEach(prune);
  (m.roles || []).forEach(r => {
    if (!r.tablePermissions) return;
    r.tablePermissions = r.tablePermissions.filter(tp => !tGone(tp.name));
    r.tablePermissions.forEach(tp => { if (tp.columnPermissions) { tp.columnPermissions = tp.columnPermissions.filter(cp => !cGone(tp.name, cp.name)); if (!tp.columnPermissions.length) delete tp.columnPermissions; } });
  });
  (m.cultures || []).forEach(c => {
    if (c.translations) prune(c.translations.model);
    const lm = c.linguisticMetadata; if (!lm || lm.content == null) return;
    if (typeof lm.content === 'string') { try { const o = JSON.parse(lm.content); if (cleanLinguistic(o, rm)) lm.content = JSON.stringify(o); } catch (e) { /* dokunma */ } }
    else cleanLinguistic(lm.content, rm);
  });
  return json;
}

/** Q&A dil verisinden (linguistic metadata) kaldırılan öğelere bağlı kayıtları çıkarır. */
export function cleanLinguistic(obj, rm) {
  if (!obj || typeof obj !== 'object' || !obj.Entities) return false;
  let changed = false;
  for (const [k, e] of Object.entries(obj.Entities)) {
    const b = e && e.Definition && e.Definition.Binding; if (!b || !b.ConceptualEntity) continue;
    const t = norm(b.ConceptualEntity), p = b.ConceptualProperty != null ? norm(b.ConceptualProperty) : null;
    if (rm.tables.has(t) || (p && (rm.measures.has(t + '|' + p) || rm.columns.has(t + '|' + p)))) { delete obj.Entities[k]; changed = true; }
  }
  return changed;
}
/** Model diyagramından kaldırılan tabloların kutularını çıkarır. */
export function cleanDiagram(obj, rm) {
  let changed = false;
  (obj && obj.diagrams || []).forEach(d => {
    const before = (d.nodes || []).length;
    d.nodes = (d.nodes || []).filter(n => !rm.tables.has(norm(n.nodeIndex)));
    if (d.nodes.length !== before) changed = true;
  });
  return changed;
}

/* ---------------------------------------------------------------- 3. TMDL (PBIP) */

const indentOf = l => { let i = 0, n = 0; while (l[i] === '\t' || l[i] === ' ') { n += l[i] === '\t' ? 1 : .25; i++; } return Math.floor(n); };
function nameOf(s) {
  s = s.trim();
  if (s[0] === "'") { let j = 1, v = ''; while (j < s.length) { if (s[j] === "'") { if (s[j + 1] === "'") { v += "'"; j += 2; continue; } break; } v += s[j++]; } return { name: v, rest: s.slice(j + 1) }; }
  const m = /^([^\s=.:]+)(.*)$/s.exec(s) || [null, s, '']; return { name: m[1], rest: m[2] };
}
const dotted = s => { const a = nameOf(s); const b = nameOf(a.rest.replace(/^\./, '')); return [a.name, b.name]; };
/** Belirli girinti düzeyindeki blokları satır aralıklarıyla döndürür (``` çitlerini dikkate alır). */
function blocks(lines, level, from = 0, to = lines.length) {
  const out = []; let cur = null, fence = false;
  for (let i = from; i < to; i++) {
    const l = lines[i], t = l.trim(), ind = indentOf(l), ticks = (l.match(/```/g) || []).length;
    if (!fence && t && ind === level && !t.startsWith('///')) {
      if (cur) cur.end = i;
      const kw = t.split(/\s/)[0], nm = nameOf(t.slice(kw.length));
      let start = i; while (start > from && lines[start - 1].trim().startsWith('///') && indentOf(lines[start - 1]) === level) start--;
      if (cur && cur.end > start) cur.end = start;
      cur = { kw, name: nm.name, start, head: i, end: to }; out.push(cur);
    } else if (!fence && t && ind < level) { if (cur) { cur.end = i; cur = null; } }
    if (ticks % 2 === 1) fence = !fence;
  }
  return out;
}
/** Satır aralıklarını siler; bloğun ardından gelen tek boş satırı da alır. */
function cut(lines, ranges) {
  const del = new Set();
  ranges.forEach(r => { for (let i = r.start; i < r.end; i++) del.add(i); });
  return lines.filter((l, i) => !del.has(i));
}
/** Çeviri dosyasındaki tablo, ölçü, sütun, hiyerarşi ve düzey blokları: { kind, table, hierarchy, name, start, end } */
export function translationBlocks(lines) {
  const out = [], open = []; let inJson = -1;
  lines.forEach((l, i) => {
    const t = l.trim(); if (!t) return;
    const ind = indentOf(l);
    if (inJson >= 0) { if (ind > inJson) return; inJson = -1; }
    if (/^linguisticMetadata\b/.test(t)) { inJson = ind; }
    while (open.length && ind <= open[open.length - 1].ind) open.pop().end = i;
    const m = /^(table|measure|column|hierarchy|level)\s+(.+)$/.exec(t); if (!m) return;
    const up = k => { const x = [...open].reverse().find(o => o.kind === k); return x ? x.name : null; };
    const b = { kind: m[1], name: nameOf(m[2]).name, start: i, end: lines.length, ind };
    b.table = b.kind === 'table' ? b.name : up('table'); b.hierarchy = b.kind === 'level' ? up('hierarchy') : null;
    open.push(b); out.push(b);
  });
  // Bloktan sonraki boş satırlar bloğa ait değildir
  return out.filter(b => b.table != null);
}
const tidy = lines => lines.join('\n').replace(/\n{3,}/g, '\n\n');

export function applyTmdlFile(path, text, rm) {
  const lp = path.toLowerCase(), nl = text.includes('\r\n') ? '\r\n' : text.includes('\n') || !text.includes('\r') ? '\n' : '\r';
  let lines = tmdlLines(text);
  const tGone = n => rm.tables.has(norm(n));
  const cGone = (t, c) => tGone(t) || rm.columns.has(norm(t) + '|' + norm(c));
  const out = s => { if (/[\r\n]$/.test(text) && !s.endsWith('\n')) s += '\n'; return s.replace(/\n/g, nl); };
  if (/(^|\/)relationships\.tmdl$/.test(lp)) {
    const ranges = blocks(lines, 0).filter(b => {
      if (b.kw !== 'relationship') return false;
      const body = lines.slice(b.head + 1, b.end).map(l => l.trim());
      const f = body.find(l => l.startsWith('fromColumn:')), t = body.find(l => l.startsWith('toColumn:'));
      const [ft, fc] = f ? dotted(f.slice(11)) : [null, null], [tt, tc] = t ? dotted(t.slice(9)) : [null, null];
      return (ft && cGone(ft, fc)) || (tt && cGone(tt, tc));
    });
    return ranges.length ? out(tidy(cut(lines, ranges))) : null;
  }
  if (/(^|\/)model\.tmdl$/.test(lp)) {
    const before = lines.length;
    lines = lines.filter(l => { const m = /^\s*ref\s+table\s+(.+)$/.exec(l); return !(m && tGone(nameOf(m[1]).name)); });
    return lines.length !== before ? out(tidy(lines)) : null;
  }
  if (/(^|\/)perspectives\//.test(lp)) {
    const ranges = [];
    blocks(lines, 1).forEach(pt => {
      if (pt.kw !== 'perspectiveTable') return;
      if (tGone(pt.name)) { ranges.push(pt); return; }
      blocks(lines, 2, pt.head + 1, pt.end).forEach(x => {
        if ((x.kw === 'perspectiveMeasure' && rm.measures.has(norm(pt.name) + '|' + norm(x.name))) || (x.kw === 'perspectiveColumn' && cGone(pt.name, x.name)) || (x.kw === 'perspectiveHierarchy' && hasKey(rm.hierarchies, pt.name, x.name))) ranges.push(x);
      });
    });
    return ranges.length ? out(tidy(cut(lines, ranges))) : null;
  }
  if (/(^|\/)cultures\//.test(lp)) {
    // Çeviriler: silinen öğenin bloğu (başlığı ve altındaki satırlar) çıkarılır
    const gone = translationBlocks(lines).filter(b => (b.kind === 'table' ? tGone(b.table) : b.kind === 'measure' ? tGone(b.table) || rm.measures.has(norm(b.table) + '|' + norm(b.name))
      : b.kind === 'column' ? cGone(b.table, b.name) : b.kind === 'hierarchy' ? hasKey(rm.hierarchies, b.table, b.name) : hasKey(rm.levels, b.table, b.hierarchy, b.name)));
    const trimmed = gone.length ? tidy(cut(lines, gone)) : null;
    if (trimmed != null) lines = trimmed.split('\n');
    // linguisticMetadata = ardından girintili (ya da ``` içinde) JSON gelir
    const only = () => (trimmed == null ? null : out(trimmed));
    const i = lines.findIndex(l => /^\s*linguisticMetadata\s*=/.test(l)); if (i < 0) return only();
    const base = indentOf(lines[i]); let j = i + 1; const body = [];
    let fenced = false;
    for (; j < lines.length; j++) {
      const l = lines[j], tt = l.trim();
      if (tt === '```') { if (fenced) { j++; break; } fenced = true; continue; }
      if (!fenced && tt && indentOf(l) <= base + 1) break; // ayar satırları (contentType) bir alt düzeydedir
      body.push(l);
    }
    const ind = body.filter(l => l.trim()).map(l => /^[\t ]*/.exec(l)[0]);
    const prefix = ind.reduce((a, x) => x.length < a.length ? x : a, ind[0] || '');
    let obj; try { obj = JSON.parse(body.map(l => l.startsWith(prefix) ? l.slice(prefix.length) : l).join('\n')); } catch (e) { return only(); }
    if (!cleanLinguistic(obj, rm)) return only();
    const start = i + 1 + (lines[i + 1] && lines[i + 1].trim() === '```' ? 1 : 0);
    const end = start + body.length;
    const neu = JSON.stringify(obj, null, 2).split('\n').map(l => prefix + l);
    return out(lines.slice(0, start).concat(neu, lines.slice(end)).join('\n'));
  }
  if (/(^|\/)roles\//.test(lp)) {
    const ranges = [];
    blocks(lines, 1).forEach(b => {
      if (b.kw !== 'tablePermission') return;
      if (tGone(b.name)) ranges.push(b);
      else blocks(lines, 2, b.head + 1, b.end).forEach(x => { if (x.kw === 'columnPermission' && cGone(b.name, x.name)) ranges.push(x); });
    });
    return ranges.length ? out(tidy(cut(lines, ranges))) : null;
  }
  const hdr = lines.findIndex(l => /^(createOrReplace\s+)?table\s/.test(l.trim()) && indentOf(l) === 0);
  if (hdr < 0) return null;
  const tname = nameOf(lines[hdr].trim().replace(/^(createOrReplace\s+)?table\s+/, '')).name;
  if (tGone(tname)) return { delete: true };
  const ranges = [], edits = new Map();
  blocks(lines, 1, hdr + 1).forEach(b => {
    if (b.kw === 'measure' && rm.measures.has(norm(tname) + '|' + norm(b.name))) ranges.push(b);
    else if (b.kw === 'column') {
      if (cGone(tname, b.name)) { ranges.push(b); return; }
      for (let i = b.head + 1; i < b.end; i++) { const m = /^\s*(?:sortByColumn|groupByColumn):\s*(.+)$/.exec(lines[i]); if (m && cGone(tname, nameOf(m[1]).name)) edits.set(i, null); }
    } else if (b.kw === 'hierarchy') {
      const lv = blocks(lines, 2, b.head + 1, b.end).filter(x => x.kw === 'level');
      const gone = lv.filter(x => { const c = lines.slice(x.head + 1, x.end).map(l => /^\s*column:\s*(.+)$/.exec(l)).find(Boolean); return cGone(tname, c ? nameOf(c[1]).name : x.name); });
      if (gone.length && gone.length === lv.length) ranges.push(b); else ranges.push(...gone);
    }
  });
  if (!ranges.length && !edits.size) return null;
  edits.forEach((v, i) => ranges.push({ start: i, end: i + 1 }));
  return out(tidy(cut(lines, ranges)));
}

/* ---------------------------------------------------------------- 4. Kopyayı üret */

const enc16 = s => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 * i] = c & 255; b[2 * i + 1] = c >> 8; } return b; };
const enc8 = s => new TextEncoder().encode(s);
export function encodeLike(orig, text) {
  if (orig[0] === 0xFF && orig[1] === 0xFE) { const b = enc16(text), o = new Uint8Array(b.length + 2); o.set([0xFF, 0xFE]); o.set(b, 2); return o; }
  if (orig[0] === 0xEF && orig[1] === 0xBB && orig[2] === 0xBF) { const b = enc8(text), o = new Uint8Array(b.length + 3); o.set([0xEF, 0xBB, 0xBF]); o.set(b, 3); return o; }
  if (orig.length > 3 && orig[1] === 0 && orig[3] === 0) return enc16(text);
  return enc8(text);
}

/**
 * Temizlenmiş kopyanın dosyalarını üretir. Dönüş: { format, changed: Map(path→bytes), deleted: Set(path) }
 * PBIX desteklenmez (model ikili ve sıkıştırılmış; içine yazmak Microsoft tarafından desteklenmiyor).
 */
export async function buildCleanFiles(res, rm) {
  const src = res.source;
  if (!src || !src.format) throw new Error('noSource');
  if (src.format === 'pbix') throw new Error('pbixNotWritable');
  const changed = new Map(), deleted = new Set();
  if (!rm.tables.size && !rm.measures.size && !rm.columns.size) return { format: src.format, changed, deleted };
  if (src.format === 'pbit' || src.format === 'bim') {
    const e = src.files.find(f => /(^|\/)(datamodelschema|[^/]*\.bim)$/i.test(f.path));
    const bytes = await e.read();
    const json = applyBim(parseJson(decode(bytes)), rm);
    changed.set(e.path, encodeLike(bytes, JSON.stringify(json, null, src.format === 'bim' ? 2 : undefined)));
    await cleanDiagramFile(src, rm, changed);
    if (src.format === 'pbit' && src.group) {
      // İçeriği değişen pakette SecurityBindings (bu bilgisayara bağlı kimlik bilgisi bağı) geçersiz kalır:
      // dosya bozuk görünmesin diye çıkarılır; Desktop gerekirse kimlik bilgisini yeniden sorar.
      const sb = src.group.entries.find(x => x.path === 'SecurityBindings');
      if (sb) {
        deleted.add(sb.path);
        const ct = src.group.entries.find(x => x.path === '[Content_Types].xml');
        if (ct) { const b = await ct.read(), t = decode(b); const t2 = t.replace(/<Override[^>]*PartName="\/SecurityBindings"[^>]*\/>/g, ''); if (t2 !== t) changed.set(ct.path, encodeLike(b, t2)); }
      }
    }
  } else {
    // Modelin klasöründeki TÜM .tmdl dosyaları (perspektifler, roller dahil; okuma sırasında atlananlar da)
    const root = (src.key || '').toLowerCase();
    const all = (src.group ? src.group.entries : src.files).filter(f => /\.tmdl$/i.test(f.path) && (!root || f.path.toLowerCase().startsWith(root + '/')));
    for (const f of all) {
      const bytes = await f.read(), r = applyTmdlFile(f.path, decode(bytes), rm);
      if (r == null) continue;
      if (typeof r === 'object' && r.delete) deleted.add(f.path); else changed.set(f.path, encodeLike(bytes, r));
    }
    await cleanDiagramFile(src, rm, changed);
  }
  return { format: src.format, changed, deleted };
}

async function cleanDiagramFile(src, rm, changed) {
  if (!rm.tables.size || !src.group) return;
  const root = (src.key || '').toLowerCase();
  const e = src.group.entries.find(x => { const p = x.path.toLowerCase(); return (src.format === 'pbit' ? p === 'diagramlayout' : /(^|\/)diagramlayout\.json$/.test(p) && (!root || p.startsWith(root + '/'))); });
  if (!e) return;
  try { const b = await e.read(), o = parseJson(decode(b)); if (cleanDiagram(o, rm)) changed.set(e.path, encodeLike(b, JSON.stringify(o, null, src.format === 'pbit' ? undefined : 2))); } catch (err) { /* diyagram isteğe bağlı */ }
}

/** Grubun girişlerine değişiklikleri uygular: yeni giriş listesi (doğrulama ve paketleme için) */
export function patchedEntries(group, out) {
  return group.entries.filter(e => !out.deleted.has(e.path)).map(e => out.changed.has(e.path) ? { path: e.path, read: async () => out.changed.get(e.path) } : e);
}

/** PBIT için yeni ZIP, PBIP için tüm klasörün ZIP'i (veri önbelleği .pbi/cache.abf dahil; böylece
 *  Desktop kopyayı yenilemeden açar). Girişler aslındaki sırayla yazılır. zipLib: JSZip sınıfı. */
export async function packCopy(group, out, zipLib) {
  const zip = new zipLib();
  for (const e of patchedEntries(group, out)) {
    zip.file(e.path, await e.read(), { date: new Date(), compression: 'DEFLATE' });
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

/* ---------------------------------------------------------------- 5. Yapısal doğrulama */

/** Modelde olmayan bir öğeye işaret eden kayıtlar (güvenlik izni, perspektif, çeviri, sıralama, gruplama, takvim, ilişki). */
async function danglingMetadata(src, entries) {
  const root = (src.key || '').toLowerCase(), list = [];
  let model, extra = [];
  if (src.format === 'tmdl') {
    const files = [];
    for (const e of entries.filter(f => /\.tmdl$/i.test(f.path) && (!root || f.path.toLowerCase().startsWith(root + '/')))) files.push({ path: e.path, text: decode(await e.read()) });
    const side = f => /(^|\/)(perspectives|cultures)\//i.test(f.path);
    model = modelFromTmdl(files.filter(f => !side(f)));
    files.filter(side).forEach(f => {
      const lines = tmdlLines(f.text), where = f.path.split('/').slice(-2).join('/');
      if (/(^|\/)cultures\//i.test(f.path)) translationBlocks(lines).forEach(b => extra.push({ where, ...b }));
      else blocks(lines, 1).filter(b => b.kw === 'perspectiveTable').forEach(pt => {
        extra.push({ where, kind: 'table', table: pt.name });
        blocks(lines, 2, pt.head + 1, pt.end).forEach(x => { const k = { perspectiveMeasure: 'measure', perspectiveColumn: 'column', perspectiveHierarchy: 'hierarchy' }[x.kw]; if (k) extra.push({ where, kind: k, table: pt.name, name: x.name }); });
      });
    });
  } else {
    const e = src.files.find(f => /(^|\/)(datamodelschema|[^/]*\.bim)$/i.test(f.path)), now = entries.find(x => x.path === e.path), json = parseJson(decode(await now.read())), m = json.model || json;
    model = modelFromBim(json);
    const take = (where, owner) => ((owner && owner.tables) || []).forEach(t => {
      extra.push({ where, kind: 'table', table: t.name });
      (t.measures || []).forEach(x => extra.push({ where, kind: 'measure', table: t.name, name: x.name })); (t.columns || []).forEach(x => extra.push({ where, kind: 'column', table: t.name, name: x.name }));
      (t.hierarchies || []).forEach(h => { extra.push({ where, kind: 'hierarchy', table: t.name, name: h.name }); (h.levels || []).forEach(l => extra.push({ where, kind: 'level', table: t.name, hierarchy: h.name, name: l.name })); });
    });
    (m.perspectives || []).forEach(p => take(p.name, p)); (m.cultures || []).forEach(c => take(c.name, c.translations && c.translations.model));
  }
  const T = new Map(model.tables.map(t => [norm(t.name), t]));
  const has = x => {
    const t = T.get(norm(x.table)); if (!t) return false; if (x.kind === 'table') return true;
    if (x.kind === 'level') { const h = t.hierarchies.find(y => norm(y.name) === norm(x.hierarchy)); return !!h && h.levels.some(l => norm(l.name) === norm(x.name)); }
    return (x.kind === 'measure' ? t.measures : x.kind === 'column' ? t.columns : t.hierarchies).some(y => norm(y.name) === norm(x.name)) || /^RowNumber-/.test(x.name);
  };
  const need = (where, table, name, kind = name == null ? 'table' : 'column') => extra.push({ where, kind, table, name });
  model.tables.forEach(t => {
    const w = t.name; t.columns.forEach(c => { if (c.sortBy) need(w, t.name, c.sortBy); (c.groupBy || []).forEach(g => need(w, t.name, g)); if (c.alternateOf) need(w, c.alternateOf.table, c.alternateOf.column || null); });
    t.hierarchies.forEach(h => h.levels.forEach(l => need(w, t.name, l.column))); t.calendars.forEach(k => k.columns.forEach(c => need(w, t.name, c)));
  });
  model.relationships.forEach(r => { need('relationships', r.fromTable, r.fromColumn); need('relationships', r.toTable, r.toColumn); });
  model.roleDefs.forEach(r => r.tables.forEach(x => { need(r.name, x.table, null); (x.olsColumns || []).forEach(c => need(r.name, x.table, c.column)); }));
  model.expressions.forEach(e => { if (e.valuesColumn) need(e.name, e.valuesColumn.table, e.valuesColumn.column); });
  extra.forEach(x => { if (!has(x)) list.push(`${x.where} → ${x.kind === 'table' ? `'${x.table}'` : `${x.table}[${x.hierarchy ? x.hierarchy + ' › ' : ''}${x.name}]`}`); });
  return [...new Set(list)];
}

/**
 * Kopyayı yeniden analiz eder ve aslıyla karşılaştırır. İlk taramadaki ayrı rapor dosyaları da yeniden katılır.
 * Dönüş: { ok, partial, after, checks: [{code, ok, n, items, already}], suspects }
 *   already: aslında da var olan sorunlar (temizlikten doğmadı ama söylenir)
 *   partial: seçilen öğelerin bir bölümü kaldırılamadı; "geçti" yalnız kaldırılanlar içindir
 */
export async function verifyCopy(beforeRes, group, out, plan) {
  const g = { ...group, entries: patchedEntries(group, out) };
  const x = await extractGroup(g);
  const { projects } = buildProjects([x]);
  const src = beforeRes.source, key = src.key;
  const p = projects.find(pr => pr.source && pr.source.key === key) || projects[0];
  (src.extraReports || []).forEach(r => { if (!p.reports.includes(r)) p.reports.push(r); });
  const after = analyze(p);
  const id = n => n.kind + ':' + nodeLabel(n);
  const idx = r => new Map(r.items.map(n => [id(n), n]));
  const A = idx(after), B = idx(beforeRes), T = beforeRes.tables;
  const removedKeys = new Set(), goneTables = new Set(), goneNodes = new Set();
  plan.removedUnits.forEach(u => {
    if (u.kind === 'table') { goneTables.add(norm(T[u.id].name)); T[u.id].nodes.forEach(i => goneNodes.add(i)); }
    else goneNodes.add(u.id);
  });
  goneNodes.forEach(i => removedKeys.add(id(beforeRes.nodes[i])));
  const tableNames = r => new Set(r.tables.filter(t => !t.system).map(t => norm(t.name))), afterT = tableNames(after);
  const stillThere = [...removedKeys].filter(k => A.has(k)).map(k => nodeLabel(B.get(k))).concat(T.filter(t => goneTables.has(norm(t.name)) && afterT.has(norm(t.name))).map(t => `'${t.name}'`));
  const lost = [...B.keys()].filter(k => !removedKeys.has(k) && !A.has(k)).map(k => nodeLabel(B.get(k)))
    .concat(T.filter(t => !t.system && !goneTables.has(norm(t.name)) && !afterT.has(norm(t.name))).map(t => `'${t.name}'`));
  const live = s => s === 'used' || s === 'indirect';
  // Yalnız kaldırılan tablonun ilişki anahtarı olduğu için "kullanılıyor" görünen sütun, o tablo gidince serbest kalır: kayıp değildir
  const rels = beforeRes.relationships || [];
  const freed = (n, seen = new Set()) => {
    if (seen.has(n.id)) return true; seen.add(n.id);
    if (n.usages.length || n.textRefs.length) return false;
    if (!n.structural.every(s => s.what === 'key' || (s.what === 'relationship' && rels[s.rel] && (goneTables.has(norm(rels[s.rel].fromTable)) || goneTables.has(norm(rels[s.rel].toTable)))))) return false;
    if (n.structural.some(s => s.what === 'key') && n.structural.length === 1) return false;
    return [...n.usedBy].every(i => goneNodes.has(i) || freed(beforeRes.nodes[i], seen));
  };
  const lostLive = [...B.entries()].filter(([k, n]) => live(n.status) && A.has(k) && !live(A.get(k).status) && !freed(n)).map(([k, n]) => nodeLabel(n));
  const missKey = m => (m.type + '|' + norm(m.table) + '|' + norm(m.name)), missName = m => (m.type === 'measure' ? `[${m.name}]` : `${m.table}[${m.name}]`);
  const beforeMiss = new Set(beforeRes.missing.map(missKey));
  const newMissing = after.missing.filter(m => !beforeMiss.has(missKey(m))).map(missName);
  const refs = r => new Set((r.broken || []).flatMap(b => b.refs.map(x => `${b.from} → ${x}`)));
  const oldBroken = refs(beforeRes), newBroken = [...refs(after)].filter(x => !oldBroken.has(x));
  const oldDangling = await danglingMetadata(src, group.entries), known = new Set(oldDangling), newDangling = (await danglingMetadata(src, g.entries)).filter(x => !known.has(x));
  const checks = [
    { code: 'removed', ok: !stillThere.length, n: plan.removedUnits.length, items: stillThere },
    { code: 'noLoss', ok: !lost.length, items: lost },
    { code: 'reportFields', ok: !newMissing.length, items: newMissing, already: beforeRes.missing.map(missName) },
    { code: 'formulas', ok: !newBroken.length, items: newBroken, already: [...oldBroken] },
    { code: 'metadata', ok: !newDangling.length, items: newDangling, already: oldDangling },
    { code: 'liveKept', ok: !lostLive.length, items: lostLive }
  ];
  const ok = checks.every(c => c.ok), bad = checks.filter(c => !c.ok).flatMap(c => c.items).join('\n').toLowerCase();
  // Sorunlu satırlarda adı geçen kaldırılmış öğeler: hangi işaretin kaldırılacağı buradan söylenir
  const suspects = ok ? [] : plan.removedUnits.map((u, i) => ({ label: plan.removed[i], name: u.kind === 'table' ? T[u.id].name : beforeRes.nodes[u.id].name })).filter(x => bad.includes(String(x.name).toLowerCase())).map(x => x.label);
  return {
    ok, partial: ok && plan.skipped.length > 0, after, checks, suspects,
    counts: {
      before: { measure: beforeRes.items.filter(n => n.kind === 'measure').length, column: beforeRes.items.filter(n => n.kind === 'column').length, table: beforeRes.tableItems.length },
      after: { measure: after.items.filter(n => n.kind === 'measure').length, column: after.items.filter(n => n.kind === 'column').length, table: after.tableItems.length }
    }
  };
}
