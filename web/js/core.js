// Measure Sieve · analiz çekirdeği
// Bu dosya hem tarayıcıda (web/js/app.js) hem de MCP sunucusunda (mcp/server.mjs) aynen kullanılır.
// DOM'a, ağa ya da dosya sistemine dokunmaz. Girdi olarak "giriş" (entry) listesi alır:
//   { path: "Report/Layout", read: async () => Uint8Array }
// Böylece ZIP içindeki dosya, klasördeki dosya ya da örnek veri aynı yoldan geçer.
//
// Akış:  dosyalar → extractGroup() → buildProjects() → analyze() → removalPlan() / teScript()
//
// Durum kodları (kötüden iyiye):
//   unused   Hiçbir yerde kullanımı bulunamadı
//   chain    Yalnızca kullanılmayan başka öğelerde kullanılıyor
//   review   Yalnızca gizli sayfada, yer iminde ya da metin olarak geçiyor; insan bakmalı
//   indirect Kullanılan bir measure'ın/sütunun formülünde, ilişkide, güvenlik rolünde vb.
//   used     Raporda doğrudan kullanılıyor
//   unknown  Rapor yüklenmedi, karar verilemiyor

import { modelFromPbix } from './pbix.js';
import { faintText, tabOrderPages, pickTheme } from './okunurluk.js';

export const STATUS_ORDER = ['unused', 'chain', 'review', 'indirect', 'used', 'unknown'];
export const CANDIDATE = s => s === 'unused' || s === 'chain';

export const norm = s => String(s == null ? '' : s).trim().toLowerCase();
/**
 * DAX başvurusu için gevşek ad anahtarı. Türkçe dil ayarlı modelde İ/i ve I/ı, öbür dillerde I/i aynı harftir.
 * Motorun hangi eşlemeyi kullanacağı dosyadan kesin bilinemez; bu yüzden dört harf de aynı sayılır ve her eşleşme
 * "kullanılıyor" demektir. Ad AYNEN yazılmışsa yalnız o öğe alınır (nameIndex).
 */
export const foldName = s => norm(s).normalize('NFC').replace(/i\u0307/g, 'i').replace(/ı/g, 'i').replace(/ς/g, 'σ');
/** Ad dizini: aynen yazılmış ad varsa onu, yoksa gevşek eşleşenlerin hepsini verir. */
function nameIndex() {
  const m = new Map();
  return {
    add(name, x) { const k = foldName(name); if (!m.has(k)) m.set(k, []); m.get(k).push({ name: String(name == null ? '' : name), x }); },
    get(name) {
      const a = m.get(foldName(name)); if (!a) return [];
      const same = a.filter(y => y.name === String(name)); return (same.length ? same : a).map(y => y.x);
    }
  };
}
const joinExpr = e => Array.isArray(e) ? e.join('\n') : (e == null ? '' : String(e));

/* ---------------------------------------------------------------- Bayt ve JSON */

export function decode(b) {
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b);
  if (b.length > 3 && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder('utf-8').decode(b);
}
export const parseJson = text => JSON.parse(String(text).replace(/^﻿/, ''));
function tryParse(v) {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch (e) { return null; }
}

/** Boyut sınırları (zip bombası ve sekmenin kilitlenmesine karşı). Sınır, beyana değil açılırken sayılan bayta uygulanır. */
export const LIMITS = { modelBytes: 1024 * 1024 * 1024, entryBytes: 200 * 1024 * 1024, fileBytes: 2 * 1024 * 1024 * 1024 };

/**
 * JSZip girdisini akışla okur ve sayar; sınır aşılınca okumayı durdurur.
 * Zip başlığındaki "açılmış boyut" beyanına güvenilmez.
 */
export function readZipEntry(entry, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let total = 0, done = false;
    const stop = err => { if (done) return; done = true; try { h.pause(); } catch (e) { /* zaten durdu */ } reject(err); };
    const h = entry.internalStream('uint8array');
    h.on('data', d => { if (done) return; total += d.length; if (total > max) { stop(Object.assign(new Error('tooLarge'), { code: 'tooLarge' })); return; } parts.push(d); })
      .on('error', e => stop(e))
      .on('end', () => { if (done) return; done = true; const out = new Uint8Array(total); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; }); resolve(out); })
      .resume();
  });
}
export const entryLimit = path => (/(^|\/)datamodel$/i.test(path) ? LIMITS.modelBytes : LIMITS.entryBytes);

/** Dosyanın ilk baytlarına bakıp ne olduğunu söyler: zip, korumalı (MIP/OLE) ya da bilinmiyor. */
export function sniff(head) {
  if (head[0] === 0x50 && head[1] === 0x4B) return 'zip';
  if (head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0) return 'protected';
  const txt = String.fromCharCode(...head.slice(0, 8));
  if (txt.startsWith('.pfile')) return 'protected';
  return 'unknown';
}

/* ---------------------------------------------------------------- DAX ayrıştırıcı */

/**
 * DAX metnini parçalara ayırır. Yalnızca bizim için önemli olanları tanır:
 * yorumlar, "metinler", 'Tablo'[Ad], Tablo[Ad] ve [Ad] başvuruları. Gerisi düz metin kalır.
 * Metin ve yorum içindeki [Ad] başvuru sayılmaz; bu, yanlış "kullanılıyor" sonucunu önler.
 */
export function tokenizeDax(s) {
  s = String(s == null ? '' : s);
  const out = []; let i = 0, buf = ''; const n = s.length;
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  const readBracket = start => {
    let j = start + 1, name = '';
    while (j < n) { if (s[j] === ']') { if (s[j + 1] === ']') { name += ']'; j += 2; continue; } break; } name += s[j++]; }
    return { name, end: j + 1 };
  };
  const skipWs = j => { while (j < n && /\s/.test(s[j])) j++; return j; };
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if ((c === '/' && d === '/') || (c === '-' && d === '-')) { let j = s.indexOf('\n', i); if (j < 0) j = n; flush(); out.push({ t: 'comment', v: s.slice(i, j) }); i = j; continue; }
    if (c === '/' && d === '*') { let j = s.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; flush(); out.push({ t: 'comment', v: s.slice(i, j) }); i = j; continue; }
    if (c === '"') {
      let j = i + 1, val = '';
      while (j < n) { if (s[j] === '"') { if (s[j + 1] === '"') { val += '"'; j += 2; continue; } break; } val += s[j++]; }
      j = Math.min(n, j + 1); flush(); out.push({ t: 'string', v: s.slice(i, j), val }); i = j; continue;
    }
    if (c === "'") {
      let j = i + 1, val = '';
      while (j < n && s[j] !== '\n') { if (s[j] === "'") { if (s[j + 1] === "'") { val += "'"; j += 2; continue; } break; } val += s[j++]; }
      j = Math.min(n, j + 1);
      const k = skipWs(j);
      if (s[k] === '[') { const r = readBracket(k); flush(); out.push({ t: 'ref', v: s.slice(i, r.end), table: val, name: r.name, spaced: false, quoted: true }); i = r.end; continue; }
      flush(); out.push({ t: 'table', v: s.slice(i, j), table: val }); i = j; continue;
    }
    if (c === '[') { const r = readBracket(i); flush(); out.push({ t: 'ref', v: s.slice(i, r.end), table: null, name: r.name }); i = r.end; continue; }
    if (/[\p{L}_]/u.test(c)) {
      let j = i + 1; while (j < n && /[\p{L}\p{N}_]/u.test(s[j])) j++;
      const id = s.slice(i, j), k = skipWs(j);
      if (s[k] === '[') { const r = readBracket(k); flush(); out.push({ t: 'ref', v: s.slice(i, r.end), table: id, name: r.name, spaced: k > j }); i = r.end; continue; }
      buf += id; i = j; continue;
    }
    buf += c; i++;
  }
  flush();
  return out;
}

/** Aynı formül tespiti için: yorumları ve anlamsız boşlukları atar, metin dışını küçük harfe çevirir.
 *  [Ad], 'Tablo' ve "metin" içindeki boşluğa dokunulmaz: "0 %" ile "0%" ya da [a b] ile [ab] aynı şey değildir. */
export function normalizeDax(s) {
  const id = x => "'" + norm(x).replace(/'/g, "''") + "'", keep = [];
  const put = v => '\uE000' + (keep.push(v) - 1) + '\uE001'; // dokunulmayacak parça; boşluk temizliği bittikten sonra geri konur
  return tokenizeDax(s).map(t => {
    if (t.t === 'comment') return ' ';
    if (t.t === 'string') return put(t.v);
    if (t.t === 'table') return put(id(t.table));
    if (t.t === 'ref') return put((t.table != null ? id(t.table) : '') + '[' + norm(t.name).replace(/]/g, ']]') + ']');
    return t.v.toLowerCase();
  }).join('')
    // Boşluk yalnız iki sözcüğü ayırıyorsa anlamlıdır ("var x"); ötekiler atılır
    .replace(/\s+/g, ' ').replace(/ ?([^\p{L}\p{N}_ ]) ?/gu, '$1').trim()
    .replace(/\uE000(\d+)\uE001/g, (m, i) => keep[+i]);
}

/** Excel'e yapıştırılacak hücre: sekme, satır sonu ya da tırnak varsa hücre tırnaklanır ve iç tırnak ikilenir;
 *  böylece metinle başlayan formül tırnağını, // yorumlu formül satır sonunu kaybetmez.
 *  Formül enjeksiyonuna karşı =, +, -, @ ile başlayan metne ' eklenir; sayılar olduğu gibi kalır. */
export function tsvCell(v) {
  let x = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
  if (/^[=+\-@]/.test(x) && !/^[+-]?\d[\d.,]*$/.test(x)) x = "'" + x;
  return /["\t\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
}

/* ---------------------------------------------------------------- M (Power Query) metni */

/** Yorumları atar; "metin" içindeki // ya da /* dokunulmadan kalır. */
export function stripM(s) {
  s = String(s == null ? '' : s); let out = '', i = 0; const n = s.length;
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === '"') { let j = i + 1; while (j < n) { if (s[j] === '"') { if (s[j + 1] === '"') { j += 2; continue; } break; } j++; } out += s.slice(i, j + 1); i = j + 1; continue; }
    if (c === '/' && d === '/') { while (i < n && s[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const j = s.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; out += ' '; continue; }
    out += c; i++;
  }
  return out;
}

/**
 * M sorgusunun başvurduğu adlar ve andığı sütunlar. Kod çalıştırılmaz.
 *   refs   let içinde adım olarak tanımlanmamış adlar (başka sorgu, parametre ya da işlev olabilir; M büyük/küçük harfe duyarlıdır)
 *   words  metinler ve [Alan] erişimleri: birleştirme ve genişletme sütunları burada geçer
 */
export function scanM(expr) {
  const s = stripM(expr), n = s.length, ids = [], words = new Set(), stack = [];
  let i = 0, prev = null, prev2 = null;
  const set = t => { prev2 = prev; prev = t; };
  const top = () => stack[stack.length - 1];
  const str = j => { let k = j + 1, v = ''; while (k < n) { if (s[k] === '"') { if (s[k + 1] === '"') { v += '"'; k += 2; continue; } break; } v += s[k++]; } return { v, end: k + 1 }; };
  // [ … ] içeriği: "=" yoksa alan erişimi ya da [[a],[b]] seçimi, varsa kayıt
  const closing = j => { let d = 0, eq = false; for (let k = j; k < n; k++) { const c = s[k]; if (c === '"') { k = str(k).end - 1; continue; } if (c === '[') d++; else if (c === ']') { if (--d === 0) return { end: k, eq }; } else if (c === '=') eq = true; } return { end: n, eq }; };
  while (i < n) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') { const r = str(i); words.add(r.v); i = r.end; set({ t: 'str' }); continue; }
    if (c === '[') {
      const r = closing(i);
      if (!r.eq) {
        const inner = s.slice(i + 1, r.end);
        (inner.includes('[') ? [...inner.matchAll(/\[([^\[\]]*)\]/g)].map(m => m[1]) : [inner]).map(x => x.trim()).filter(Boolean)
          .forEach(x => words.add(/^#".*"$/s.test(x) ? x.slice(2, -1).replace(/""/g, '"') : x));
        i = r.end + 1; set({ t: ']' }); continue;
      }
      stack.push({ ch: '[' }); i++; set({ t: '[' }); continue;
    }
    if (c === '(' || c === '{') { stack.push({ ch: c }); i++; set({ t: c }); continue; }
    if (c === ')' || c === '}' || c === ']') {
      const open = { ')': '(', '}': '{', ']': '[' }[c];
      if (stack.some(x => x.ch === open)) while (stack.length && stack.pop().ch !== open) { /* içteki let/in kapanır */ }
      i++; set({ t: c }); continue;
    }
    if (c === ',') { if (top() && top().ch === 'in') stack.pop(); i++; set({ t: ',' }); continue; }
    let name = null, j = i, quoted = false;
    if (c === '#' && s[i + 1] === '"') { const r = str(i + 1); name = r.v; j = r.end; quoted = true; }
    else if (c === '#') { j = i + 1; while (j < n && /\w/.test(s[j])) j++; i = j; set({ t: 'sym' }); continue; }
    else if (/[\p{L}_]/u.test(c)) { j = i + 1; while (j < n && /[\p{L}\p{N}_.]/u.test(s[j])) j++; name = s.slice(i, j); }
    if (name == null) { i++; set({ t: 'op', v: c }); continue; }
    i = j;
    if (!quoted && name === 'let') { stack.push({ ch: 'let', defs: new Set() }); set({ t: 'let' }); continue; }
    if (!quoted && name === 'in') { while (stack.length && top().ch === 'in') stack.pop(); if (top() && top().ch === 'let') top().ch = 'in'; set({ t: 'in' }); continue; }
    const assigns = /^\s*=(?!>)/.test(s.slice(j, j + 200));
    const f = top();
    // Adım tanımı: let'ten, virgülden ya da (eksik virgülde) biten bir ifadeden sonra "Ad ="
    if (assigns && f && f.ch === 'let' && prev && ['let', ',', ')', ']', '}', 'str'].includes(prev.t)) { f.defs.add(name); set({ t: 'id', v: name }); continue; }
    if (assigns && f && f.ch === '[') { set({ t: 'id', v: name }); continue; } // kayıt alanı: [Item="…"]
    if (!(prev && prev.t === 'id' && /^(type|as|is|nullable)$/.test(prev.v))) ids.push({ name, frames: stack.filter(x => x.defs) });
    set({ t: 'id', v: name });
  }
  const refs = new Set(ids.filter(x => !x.frames.some(f => f.defs.has(x.name))).map(x => x.name));
  return { refs, words };
}

/* ---------------------------------------------------------------- Model okuyucular */

const AUTO_DATE = /^(LocalDateTable|DateTableTemplate)_/i;
// unread: aracın tanımadığı nesne ya da ifade (K5: varken hiçbir öğe aday olmaz). split: nesneler olağan dosyaların dışına dağılmış (temiz kopya üretilmez).
function emptyModel() { return { tables: [], relationships: [], roles: [], roleDefs: [], functions: [], expressions: [], dataSources: [], perspectives: [], perspectiveOf: {}, cultures: [], culture: '', ann: {}, unread: [], unreadWhy: {}, split: false }; }
function newTable(name) {
  return { name, hidden: false, system: AUTO_DATE.test(name), dataCategory: '', calculated: false, expr: '', calcGroup: false, calcItems: [], columns: [], measures: [], hierarchies: [], queries: [], parts: [], calendars: [], selectionExprs: [], others: [], refresh: '', description: '', calcParts: [], ann: {} };
}
/** Model dosyasındaki ek açıklamalar { ad: değer } (BPA kuralları ve yok sayma listesi için) */
const bimAnn = o => Object.fromEntries((o.annotations || []).filter(a => a && a.name).map(a => [a.name, joinExpr(a.value)]));
const tmdlAnn = (lines, lv) => { const o = {}; lines.forEach(l => { const m = /^(\s*)annotation\s+('(?:[^']|'')*'|[^\s=]+)\s*=\s*(.*)$/.exec(l); if (m && indentOf(l) === lv) o[tmdlName(m[2]).name] = m[3].trim(); }); return o; };

/** Toplama tablosu sütununun ayrıntı karşılığı: { table, column|null } */
const baseOf = a => { if (!a) return null; const c = a.baseColumn; return c && typeof c === 'object' ? { table: c.table, column: c.column } : { table: a.baseTable || null, column: c || null }; };
/** Dinamik M parametresinin değer sütunu: { table, column } */
const paramColumn = p => (p && typeof p === 'object' ? { table: p.table, column: p.column || p.name } : null);
/** Eski tarz (provider/structured) veri kaynağı: { name, type, location, database } */
export function dataSourceOf(d) {
  const a = (d.connectionDetails && d.connectionDetails.address) || {}, proto = norm(d.connectionDetails && d.connectionDetails.protocol);
  const cs = String(d.connectionString || ''), get = re => { const m = re.exec(cs); return m ? m[1].trim() : null; };
  const loc = a.server || a.url || a.path || get(/(?:^|;)\s*(?:data source|server|address|dsn)\s*=\s*([^;]+)/i);
  const type = proto === 'tds' || /SQLNCLI|SQLOLEDB|MSOLEDBSQL|SqlClient/i.test(cs + (d.provider || '')) ? 'sql' : proto === 'file' ? 'file' : /^https?$/.test(proto) ? 'web' : 'oledb';
  return { name: d.name, structured: d.type === 'structured' || !!d.connectionDetails, type, location: loc || null, database: a.database || get(/(?:^|;)\s*(?:initial catalog|database)\s*=\s*([^;]+)/i) };
}

/** Ayar dosyasındaki "bpaFiles": aynı klasöre göre yazılmış kural dosyası adları. Üst klasöre ve tam yola çıkılmaz. */
export function ruleFileNames(text) { try { const a = JSON.parse(String(text).replace(/^\uFEFF/, '')).bpaFiles; return (Array.isArray(a) ? a : []).filter(x => typeof x === 'string').map(x => x.trim().replace(/\\/g, '/').replace(/^\.\//, '')).filter(x => x && !/^\/|^[a-z]+:|(^|\/)\.\.(\/|$)/i.test(x)).slice(0, 10); } catch { return []; } }
/** Ölçünün formülü dışındaki ifadeleri: { target, status, trend, format, detail }; yalnız dolu olanlar. */
const measureMore = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, joinExpr(v).trim()]).filter(([, v]) => v));

/* TMSL'de ifade taşıyan ve bu okuyucunun okuduğu yerler. Adı "expression" ya da "definition" ile biten başka bir alan
   bulunursa (yeni bir model özelliği) içinde kullanılan öğe bilinmez: model.unread'e yazılır, hiçbir öğe aday olmaz. */
const SEL = ['', '.expression', '.formatStringDefinition', '.formatStringDefinition.expression'];
const BIM_EXPR = new Set(['tables.columns.expression', 'tables.measures.expression', 'tables.measures.formatStringDefinition', 'tables.measures.formatStringDefinition.expression',
  'tables.measures.detailRowsDefinition', 'tables.measures.detailRowsDefinition.expression', 'tables.measures.kpi.targetExpression', 'tables.measures.kpi.statusExpression', 'tables.measures.kpi.trendExpression',
  'tables.defaultDetailRowsDefinition', 'tables.defaultDetailRowsDefinition.expression', 'tables.partitions.source.expression', 'tables.partitions.dataCoverageDefinition', 'tables.partitions.dataCoverageDefinition.expression',
  'tables.refreshPolicy.sourceExpression', 'tables.refreshPolicy.pollingExpression', ...SEL.slice(1).map(x => 'tables.calculationGroup.calculationItems' + x),
  ...SEL.map(x => 'tables.calculationGroup.noSelectionExpression' + x), ...SEL.map(x => 'tables.calculationGroup.multipleOrEmptySelectionExpression' + x),
  'expressions.expression', 'roles.tablePermissions.filterExpression', 'functions.expression']);
const BIM_NO_DAX = new Set(['annotations', 'extendedProperties', 'changedProperties', 'cultures', 'perspectives', 'linguisticMetadata', 'queryGroups', 'dataSources']);
function bimUnread(m) {
  const out = new Set();
  const walk = (v, path) => {
    if (Array.isArray(v)) { v.forEach(x => walk(x, path)); return; }
    if (!v || typeof v !== 'object') return;
    Object.entries(v).forEach(([k, x]) => {
      if (BIM_NO_DAX.has(k)) return;
      const p = path ? path + '.' + k : k;
      if (/(expression|definition)$/i.test(k) && x != null && x !== '' && !BIM_EXPR.has(p)) { out.add(p); return; }
      walk(x, p);
    });
  };
  walk(m, ''); return [...out];
}

/** TMSL biçimi: PBIT içindeki DataModelSchema ve PBIP içindeki model.bim. */
export function modelFromBim(json) {
  const m = json.model || json, out = emptyModel();
  out.unread.push(...bimUnread(m));
  (m.tables || []).forEach(t => {
    const tbl = newTable(t.name);
    tbl.hidden = !!t.isHidden;
    if (t.showAsVariationsOnly) tbl.system = true;
    tbl.dataCategory = t.dataCategory || '';
    tbl.description = joinExpr(t.description); tbl.ann = bimAnn(t);
    // Tablonun varsayılan ayrıntı satırları ifadesi: yalnız burada geçen sütun ve ölçü silinirse ifade bozulur
    if (t.defaultDetailRowsDefinition && t.defaultDetailRowsDefinition.expression) tbl.others.push({ what: 'detailRows', label: t.name + ' › defaultDetailRowsDefinition', expr: joinExpr(t.defaultDetailRowsDefinition.expression) });
    (t.columns || []).forEach(c => {
      if (c.type === 'rowNumber' || /^RowNumber-/.test(c.name)) return;
      tbl.columns.push({
        name: c.name, hidden: !!c.isHidden, calculated: c.type === 'calculated', expr: c.type === 'calculated' ? joinExpr(c.expression) : '',
        sortBy: c.sortByColumn || null, isKey: !!c.isKey, source: c.type === 'calculated' ? '' : (c.sourceColumn || ''),
        variationTables: (c.variations || []).map(v => v.defaultHierarchy && v.defaultHierarchy.table).filter(Boolean), description: joinExpr(c.description), dataType: c.dataType || '', summarizeBy: c.summarizeBy || '', dataCategory: c.dataCategory || '',
        groupBy: ((c.relatedColumnDetails && c.relatedColumnDetails.groupByColumns) || []).map(g => (typeof g === 'string' ? g : g && g.groupingColumn)).filter(Boolean),
        paramMeta: (c.extendedProperties || []).some(x => x.name === 'ParameterMetadata'), alternateOf: baseOf(c.alternateOf),
        mdx: c.isAvailableInMdx !== false, format: c.formatString || '', folder: c.displayFolder || '', ann: bimAnn(c)
      });
    });
    (t.measures || []).forEach(me => {
      const extras = [me.formatStringDefinition && me.formatStringDefinition.expression, me.detailRowsDefinition && me.detailRowsDefinition.expression,
        me.kpi && me.kpi.targetExpression, me.kpi && me.kpi.statusExpression, me.kpi && me.kpi.trendExpression].filter(Boolean).map(joinExpr).join('\n');
      tbl.measures.push({ name: me.name, expr: joinExpr(me.expression), extras, format: me.formatString || '', hidden: !!me.isHidden, folder: me.displayFolder || '', description: joinExpr(me.description), ann: bimAnn(me),
        more: measureMore({ target: me.kpi && me.kpi.targetExpression, status: me.kpi && me.kpi.statusExpression, trend: me.kpi && me.kpi.trendExpression, format: me.formatStringDefinition && me.formatStringDefinition.expression, detail: me.detailRowsDefinition && me.detailRowsDefinition.expression }) });
    });
    (t.calendars || []).forEach(k => tbl.calendars.push({ name: k.name, columns: (k.calendarColumnGroups || []).flatMap(g => [g.primaryColumn, ...(g.associatedColumns || []), ...(g.columns || [])])
      .map(x => (typeof x === 'string' ? x : x && (x.column || x.name))).filter(Boolean) }));
    if (t.refreshPolicy) tbl.refresh = [t.refreshPolicy.sourceExpression, t.refreshPolicy.pollingExpression].filter(Boolean).map(joinExpr).join('\n');
    (t.hierarchies || []).forEach(h => tbl.hierarchies.push({ name: h.name, hidden: !!h.isHidden, folder: h.displayFolder || '', description: joinExpr(h.description), levels: (h.levels || []).map(l => ({ name: l.name, column: l.column, description: joinExpr(l.description) })) }));
    (t.partitions || []).forEach(p => {
      // Karma tabloda DirectQuery bölümünün kapsadığı veri (DAX)
      if (p.dataCoverageDefinition && p.dataCoverageDefinition.expression) tbl.others.push({ what: 'coverage', label: `${t.name} › ${p.name || t.name} › dataCoverageDefinition`, expr: joinExpr(p.dataCoverageDefinition.expression) });
      if (p.source && p.source.expression && p.source.type !== 'calculated' && p.source.type !== 'm') out.unread.push(`tables.partitions.source.expression (${t.name} › ${p.name || t.name}, ${p.source.type || '?'})`);
      if (p.source && p.source.type === 'calculated') { tbl.calculated = true; tbl.expr += joinExpr(p.source.expression) + '\n'; tbl.calcParts.push({ name: p.name || t.name, expr: joinExpr(p.source.expression) }); }
      else if (p.source && p.source.type === 'm') tbl.queries.push({ name: p.name || t.name, expr: joinExpr(p.source.expression), mode: p.mode || 'import' });
      else if (p.source && p.source.type === 'entity') tbl.parts.push({ name: p.name || t.name, kind: 'entity', source: p.source.expressionSource || p.source.dataSource || '', entity: p.source.entityName || '', mode: p.mode || 'import' });
      else if (p.source && (p.source.type === 'query' || p.source.dataSource)) tbl.parts.push({ name: p.name || t.name, kind: 'query', source: p.source.dataSource || '', entity: '', mode: p.mode || 'import' });
    });
    if (t.calculationGroup) {
      tbl.calcGroup = true;
      ['noSelectionExpression', 'multipleOrEmptySelectionExpression'].forEach(k => { const x = t.calculationGroup[k]; if (x) tbl.selectionExprs.push({ name: k, expr: joinExpr(x.expression) + '\n' + (x.formatStringDefinition ? joinExpr(x.formatStringDefinition.expression) : '') }); });
      (t.calculationGroup.calculationItems || []).forEach(ci => tbl.calcItems.push({ name: ci.name, expr: joinExpr(ci.expression) + '\n' + (ci.formatStringDefinition ? joinExpr(ci.formatStringDefinition.expression) : ''), dax: joinExpr(ci.expression), formatExpr: ci.formatStringDefinition ? joinExpr(ci.formatStringDefinition.expression) : '' }));
    }
    out.tables.push(tbl);
  });
  if (m.dataAccessOptions && m.dataAccessOptions.fastCombine) out.fastCombine = true;
  out.ann = bimAnn(m); out.culture = m.culture || ''; out.perspectives = (m.perspectives || []).map(p => p.name); (m.perspectives || []).forEach(p => { out.perspectiveOf[p.name] = new Set((p.tables || []).flatMap(t => [`t|${norm(t.name)}`, ...(t.includeAll ? ['*|' + norm(t.name)] : []), ...[['m', t.measures], ['c', t.columns], ['h', t.hierarchies]].flatMap(([k, l]) => (l || []).map(x => `${k}|${norm(t.name)}|${norm(x.name)}`))])); }); out.cultures = (m.cultures || []).map(c => ({ name: c.name, translated: !!(c.translations && Object.keys((c.translations.model) || {}).some(k => k !== 'name')) }));
  (m.relationships || []).forEach(r => out.relationships.push({ fromTable: r.fromTable, fromColumn: r.fromColumn, toTable: r.toTable, toColumn: r.toColumn, active: r.isActive !== false,
    crossFilter: r.crossFilteringBehavior === 'bothDirections' ? 'both' : 'single', fromCard: r.fromCardinality || 'many', toCard: r.toCardinality || 'one', name: r.name || '', ann: bimAnn(r) }));
  (m.expressions || []).forEach(e => { if (!(e.kind === undefined || e.kind === 'm') && e.expression) out.unread.push(`expressions (${e.name}, ${e.kind})`); });
  (m.expressions || []).forEach(e => { if (e.kind === undefined || e.kind === 'm') out.expressions.push({ name: e.name, expr: joinExpr(e.expression), description: joinExpr(e.description), valuesColumn: paramColumn(e.parameterValuesColumn) }); });
  (m.dataSources || []).forEach(d => out.dataSources.push(dataSourceOf(d)));
  (m.roles || []).forEach(r => (r.tablePermissions || []).forEach(tp => { if (tp.filterExpression) out.roles.push({ name: r.name + ' › ' + tp.name, table: tp.name, expr: joinExpr(tp.filterExpression) }); }));
  (m.roles || []).forEach(r => out.roleDefs.push({ name: r.name, permission: r.modelPermission || 'read', members: (r.members || []).length, description: joinExpr(r.description),
    tables: (r.tablePermissions || []).map(tp => ({ table: tp.name, expr: joinExpr(tp.filterExpression), ols: !!(tp.metadataPermission && tp.metadataPermission !== 'default') || (tp.columnPermissions || []).length > 0,
      olsTable: tp.metadataPermission && tp.metadataPermission !== 'default' ? tp.metadataPermission : '', olsColumns: (tp.columnPermissions || []).map(cp => ({ column: cp.name, permission: cp.metadataPermission || 'default' })) })) }));
  (m.functions || []).forEach(f => { if (f.expression) out.functions.push({ name: f.name, expr: joinExpr(f.expression) }); });
  return out;
}

/* TMDL: girintili metin biçimi (PBIP'nin yeni model biçimi). Tam bir ayrıştırıcı değil;
   yalnızca measure, sütun, hiyerarşi, ilişki, rol ve hesaplama grubu bilgisini okur. */
const indentOf = l => { let i = 0, n = 0; while (l[i] === '\t' || l[i] === ' ') { n += l[i] === '\t' ? 1 : .25; i++; } return Math.floor(n); };
function tmdlName(s) {
  s = s.trim();
  if (s[0] === "'") {
    let j = 1, v = '';
    while (j < s.length) { if (s[j] === "'") { if (s[j + 1] === "'") { v += "'"; j += 2; continue; } break; } v += s[j++]; }
    return { name: v, rest: s.slice(j + 1).trim() };
  }
  const m = /^([^\s=.]+)\s*(.*)$/s.exec(s) || [null, s, ''];
  return { name: m[1], rest: m[2].trim() };
}
/** "Sales.'Order Date'" → ["Sales", "Order Date"] */
function tmdlDotted(s) {
  const a = tmdlName(s); const rest = a.rest.replace(/^\./, '');
  const b = tmdlName(rest);
  return [a.name, b.name];
}
/** "anahtar = ifade" bloğunun ifadesi (adı olmayan nesne: formatStringDefinition, targetExpression …) */
const tmdlExpr = (block, level) => { const m = /^\w+\s*(=[\s\S]*)$/.exec(block[0].trim()); return m ? tmdlObject(['\t'.repeat(level) + 'x y ' + m[1], ...block.slice(1)], level).expr : ''; };
/** Ölçü bloğundaki KPI, dinamik biçim ve ayrıntı satırı ifadeleri */
function tmdlMeasureMore(rest) {
  const o = {}, KEY = { targetExpression: 'target', statusExpression: 'status', trendExpression: 'trend' };
  tmdlBlocks(rest, 2).forEach(b => {
    const kw = /^\w*/.exec(b[0].trim())[0];
    if (kw === 'formatStringDefinition') o.format = tmdlExpr(b, 2);
    else if (kw === 'detailRowsDefinition') o.detail = tmdlExpr(b, 2);
    else if (kw === 'kpi') tmdlBlocks(b.slice(1), 3).forEach(x => { const k = KEY[/^\w*/.exec(x[0].trim())[0]]; if (k) o[k] = tmdlExpr(x, 3); });
  });
  return measureMore(o);
}
const stripFence = s => s.replace(/```/g, '');
function tmdlObject(block, base) {
  const head = block[0].trim().replace(/^\S+\s*/, ''); const nm = tmdlName(head);
  const hasExpr = nm.rest.startsWith('=');
  const after = hasExpr ? nm.rest.slice(1).trim() : '';
  let fence = after.startsWith('```') && !/```.*```/.test(after), k = 1; const expr = [after];
  while (k < block.length) {
    const line = block[k];
    if (fence) { if (line.trim() === '```') { fence = false; k++; break; } expr.push(line); k++; continue; }
    if (!line.trim()) { expr.push(''); k++; continue; }
    if (indentOf(line) >= base + 2) { expr.push(line); k++; continue; }
    break;
  }
  // Ortak girintiyi kaldır: formül ekranda Power BI'daki gibi görünsün
  const body = expr.slice(1), ind = body.filter(l => l.trim()).map(l => /^[\t ]*/.exec(l)[0].length);
  const cut = ind.length ? Math.min(...ind) : 0;
  const text = [expr[0], ...body.map(l => l.slice(Math.min(cut, /^[\t ]*/.exec(l)[0].length)))].join('\n');
  return { name: nm.name, hasExpr, expr: stripFence(text).trim(), rest: block.slice(k) };
}
function tmdlBlocks(lines, level) {
  const out = []; let cur = null, fence = false;
  lines.forEach(l => {
    const t = l.trim(), ind = indentOf(l), ticks = (l.match(/```/g) || []).length;
    if (!fence && t && ind === level && !t.startsWith('///')) { cur = [l]; out.push(cur); }
    else if (!fence && t && ind < level) { cur = null; }
    else if (cur) cur.push(l);
    if (ticks % 2 === 1) fence = !fence;
  });
  return out;
}
const TMDL_SKIP = /^(annotation|extendedProperty|changedProperty)\b/;
/** Bir bloğun içinden DAX olabilecek satırları toplar (ayar satırlarını atar). */
function tmdlDaxLines(rest) {
  const keep = []; let skipUntil = -1;
  rest.forEach(l => {
    const t = l.trim(); if (!t) return; const ind = indentOf(l);
    if (skipUntil >= 0) { if (ind > skipUntil) return; skipUntil = -1; }
    if (TMDL_SKIP.test(t)) { skipUntil = ind; return; }
    if (/^[A-Za-z]\w*\s*:/.test(t)) return;
    keep.push(t);
  });
  return stripFence(keep.join('\n'));
}
const tmdlProps = (lines, level) => {
  const p = {};
  lines.forEach(l => {
    if (indentOf(l) !== level) return;
    const t = l.trim(); const m = /^([A-Za-z]\w*)\s*(?::\s*(.*))?$/.exec(t);
    if (m) p[m[1]] = m[2] === undefined ? true : m[2].trim();
  });
  return p;
};

/** Ortak girintiyi kaldırır (M kodu ekranda Power Query'deki gibi görünsün). */
function dedent(text) {
  const ls = String(text).replace(/\r/g, '').split('\n');
  while (ls.length && !ls[0].trim()) ls.shift();
  while (ls.length && !ls[ls.length - 1].trim()) ls.pop();
  const ind = ls.filter(l => l.trim()).map(l => /^[\t ]*/.exec(l)[0].length);
  const cut = ind.length ? Math.min(...ind) : 0;
  return ls.map(l => l.slice(Math.min(cut, /^[\t ]*/.exec(l)[0].length))).join('\n');
}
/** TMDL'de bir nesnenin hemen üstündeki /// satırları onun açıklamasıdır. */
function tmdlDesc(lines, header) {
  const i = lines.indexOf(header); if (i < 0) return '';
  const out = []; let j = i - 1;
  while (j >= 0 && lines[j].trim().startsWith('///')) { out.unshift(lines[j].trim().replace(/^\/\/\/\s?/, '')); j--; }
  return out.join('\n').trim();
}
/** Bölümün "source =" satırından sonraki M kodu. */
function tmdlSource(rest) {
  const txt = stripFence(rest.join('\n')), m = /(^|\n)[\t ]*source[\t ]*=[\t ]*([\s\S]*)$/.exec(txt);
  if (!m) return '';
  return dedent(m[2].split('\n').filter(l => !TMDL_SKIP.test(l.trim()) && !/^[\t ]*[A-Za-z]\w*\s*:/.test(l)).join('\n'));
}

/** Özellik satırı: "ad: değer" ya da tek başına bayrak (isHidden). */
const TMDL_PROP = /^[A-Za-z]\w*(\s*:.*)?$/;
/** İfade taşıyan satır: "ad = …" ya da "tür Ad = …" */
const TMDL_ASSIGN = /^[A-Za-z]\w*(\s+('(?:[^']|'')*'|[^\s=]+))?\s*=/;
/** Üst düzeyde DAX taşımayan, bilerek okunmayan nesneler ("ref …" sıra satırları dahil) */
const TMDL_TOP_KNOWN = /^(model|database|cultureInfo|perspective|queryGroup|ref|annotation|extendedProperty|changedProperty)\b/;
/** "ad = ifade" bloğunun metni, girinti düzeyine bakmadan (yalnız başvuru taraması için) */
const tmdlLoose = block => { const m = /^\w+\s*=([\s\S]*)$/.exec(block[0].trim()); return stripFence((m ? m[1] : '') + '\n' + tmdlDaxLines(block.slice(1))).trim(); };

/** Satır sonu: LF, CRLF ve yalnız CR (eski Mac düzeni) üçü de satır sonudur. */
export const tmdlLines = text => String(text == null ? '' : text).split(/\r\n|\r|\n/);
/** Çözülmemiş git birleştirme çakışması işareti (satır başında, çit içinde de) */
const TMDL_CONFLICT = /^(<{7}|={7}|>{7}|\|{7})(\s|$)/;
/** Üst düzey (girintisiz) satır nesne başlığı olabilir mi: harfle başlar. "///" açıklama satırıdır. */
const tmdlTopLine = l => /^[A-Za-z]/.test(l);
const tmdlOddLine = (l, fence) => TMDL_CONFLICT.test(l) || (!fence && !!l.trim() && indentOf(l) === 0 && !tmdlTopLine(l) && !l.startsWith('///'));
/** Dosyayı üst düzey nesnelere böler. Yalnız harfle başlayan girintisiz satır yeni nesne açar; anlaşılmayan girintisiz satır
    (çakışma işareti, yer tutucu, alt satıra kaymış ayraç, 1-3 boşlukla girintili satır) içinde bulunduğu nesnenin parçası kalır.
    Böylece o satır tablonun KALANINI götürmez (27 Aralık 2026, olcu-elegi-2-01): alt düzey okuyucu o satırda yalnız o anki
    bloğu kapatır, sonraki ölçü ve sütunlar okunmaya devam eder. Satırın kendisi tmdlOdd ile bildirilir. */
function tmdlTop(lines) {
  const out = []; let cur = null, fence = false;
  lines.forEach(l => {
    const ticks = (l.match(/```/g) || []).length;
    if (!fence && tmdlTopLine(l) && !TMDL_CONFLICT.test(l)) { cur = [l]; out.push(cur); }
    else if (cur) cur.push(l);
    if (ticks % 2 === 1) fence = !fence;
  });
  return out;
}
/** İfadenin yarıda kaldığını gösteren izler: kapanmamış parantez ya da tırnak, sonda işleç. Yorumlar ve metinler sayılmaz. */
function tmdlOpenExpr(text) {
  // Soldan sağa tek geçiş: metin, köşeli ya da tırnaklı ad ve yorum hangisi önce başlıyorsa odur (addaki "(", "//" ya da tırnak ayraç sayılmaz)
  const bare = text.replace(/"(?:[^"]|"")*"|'(?:[^'\n]|'')*'|\[[^\]\n]*\]|(?:\/\/|--).*|\/\*[\s\S]*?\*\//g, m => (m[0] === '"' ? '""' : m[0] === "'" || m[0] === '[' ? 'x' : ''));
  const n = ch => bare.split(ch).length - 1;
  return n('(') > n(')') || n('"') % 2 === 1 || /(^|[^\p{L}\p{N}_\s\])}"'%.#!?;`])\s*$/u.test(bare);
}
/** Aynı nesnede birden çok kez yazılabilen ayarlar. Ötekiler bir nesnede bir kez olur: ikincisi, arada bir nesne başlığının silindiğini ya da
    kaydığını gösterir (ikinci ilişkinin fromColumn'u ilkinin üstüne yazılıyor, ilk ilişkinin anahtarı "kullanılmıyor" çıkıyordu: olcu-elegi-3-01). */
const TMDL_MULTI = /^(groupByColumn|associatedColumn|column)$/;
/** Satır sonuyla bitmeyen dosya yine de tam mı? Yalnız iki biçimde kesindir; ikisinde de dosyanın devamında öğe kullanan bir şey olamaz:
    - tek tablolu dosya, bölümden (partition) SONRA gelen tablo düzeyinde ek açıklamayla bitiyor (ölçü, sütun ve bölümler ek açıklamadan önce yazılır),
    - içinde tablo, ilişki, rol, ifade bulunmayan model.tmdl, "ref …" satırıyla bitiyor.
    ctx (modelin öteki dosyalarından, tmdlContext) verilirse dört biçim daha kesindir (27 Aralık 2026, sonda satır sonu olmayan sağlam model):
    - yalnız database ya da dataSource taşıyan dosya: öğe kullanmaz, kesik olsa bile bir kullanım kaybolmaz,
    - tek rollü dosya, tablo izinlerinden SONRA gelen rol düzeyinde ek açıklamayla bitiyor,
    - tek tablolu dosya, varlık (entity) bölümünün "expressionSource: Ad" satırıyla bitiyor ve Ad modelde aynen var (yarım ad bulunmaz),
    - expressions.tmdl ek açıklamayla bitiyor ve model.tmdl'deki PBI_QueryOrder listesinin bütün sorguları modelde var (eksik sorgu yok).
    İlişki dosyası hiçbir zaman kesin değildir: sonraki ilişkinin kaybolduğu metinden anlaşılamaz. */
function tmdlWholeTail(lines, last, lowerPath, ctx) {
  const top = tmdlTop(lines).map(b => b[0].trim()), t = lines[last].trim(), ind = indentOf(lines[last]);
  const before = re => lines.some((l, i) => i < last && indentOf(l) === 1 && re.test(l.trim()));
  if (ctx) {
    if (/(^|\/)databases?\.tmdl$/.test(lowerPath) && top.length && top.every(h => /^database\b/.test(h))) return true;
    if (/(^|\/)datasources\.tmdl$/.test(lowerPath) && top.length && top.every(h => /^dataSource\s/.test(h))) return true;
    if (top.length === 1 && /^role\s/.test(top[0]) && ind === 1 && /^annotation\s+\S/.test(t) && before(/^tablePermission\s/)) return true;
    if (top.length === 1 && TMDL_TABLE.test(top[0]) && ind === 3) {
      const m = /^expressionSource:\s*(.+)$/.exec(t), modes = lines.filter(l => indentOf(l) === 2 && /^\s*mode:/.test(l)).map(l => l.split(':')[1].trim());
      const parts = lines.filter(l => indentOf(l) === 1 && /^partition\s/.test(l.trim()));
      // Karma tabloda (içe aktarma ve DirectQuery bir arada) sonraki bölüm veri kapsamı ifadesi taşıyabilir: orada kesin denmez
      if (m && parts.length && parts.every(l => /=\s*entity$/i.test(l.trim())) && (modes.every(x => x === 'directLake') || (parts.length === 1 && modes[0] === 'directQuery')) && modes.length === parts.length) { const n = tmdlName(m[1]); return !n.rest && ctx.expressions.has(n.name); }
    }
    if (/(^|\/)expressions\.tmdl$/.test(lowerPath) && ind === 1 && /^annotation\s+\S/.test(t) && top.every(h => /^expression\s/.test(h))) return !!ctx.queryOrder && ctx.queryOrder.every(q => ctx.expressions.has(q) || ctx.tables.has(q));
  }
  if (/(^|\/)model\.tmdl$/.test(lowerPath)) return /^ref\s+\w+\s+\S/.test(lines[last]) && top.every(h => TMDL_TOP_KNOWN.test(h));
  if (top.length !== 1 || !TMDL_TABLE.test(top[0]) || indentOf(lines[last]) !== 1 || !/^annotation\s+\S/.test(t)) return false;
  return before(/^partition\s/);
}
/** Hiçbir dosyası satır sonuyla bitmeyen modelde (düzenleyici ya da biçimleyici sondaki boş satırı atmış) satır sonunun yokluğu kesik izi değildir:
    kesik kopya tek bir dosyada olur. O modelde son satırın kendisine bakılır: yarım ad, açık ifade, bitmemiş bölüm, ucu eksik ilişki yine kesik sayılır.
    Tam satır sonunda kesilen dosya metinden anlaşılamaz ve kaybolan ilişkinin ya da filtrenin sütunu bilinmez: böyle modelde sütun ve tablo aday olmaz,
    ölçüler olur (model.bareTail; ikinci yarış, 217 kesiğin 200'ünde sütun ya da tablo yanlış aday çıkıyordu, ölçü hiç çıkmadı). */
function tmdlBareTail(lines, last, lowerPath, ctx) {
  const blocks = tmdlTop(lines), top = blocks.map(b => b[0].trim()), t = lines[last].trim(), ind = indentOf(lines[last]), all = re => top.length > 0 && top.every(h => re.test(h));
  const tag = /^lineageTag:\s*(\S+)$/.exec(t), closing = ind === 1 && (/^annotation\s+\S+\s*=\s*\S/.test(t) || (!!tag && (!ctx.guid || tag[1].length === 36)));
  if (/(^|\/)model\.tmdl$/.test(lowerPath)) return all(TMDL_TOP_KNOWN);
  if (all(/^relationship\s/)) {
    const p = tmdlProps(blocks[blocks.length - 1].slice(1), 1), has = v => typeof v === 'string' && ctx.columns.has(tmdlDotted(v).map(norm).join('\u0001'));
    return has(p.fromColumn) && has(p.toColumn);   // sonraki ilişki kaybolmuş olabilir: sütun ve tablo bu yüzden aday olmaz (model.bareTail)
  }
  if (all(/^expression\s/)) return closing && (!ctx.queryOrder || ctx.queryOrder.every(q => ctx.expressions.has(q) || ctx.tables.has(q)));
  if (all(/^function\s/)) return closing;
  if (top.length !== 1) return false;
  if (/^role\s/.test(top[0])) return tmdlBlocks(blocks[0], 1).some(b => /^tablePermission\s[^=]*=\s*\S/.test(b[0].trim()) && b.includes(lines[last]) && !tmdlOpenText(tmdlObject(b, 1).expr));
  if (!TMDL_TABLE.test(top[0])) return false;
  if (ind === 1) return closing && !tag && lines.some((l, i) => i < last && indentOf(l) === 1 && /^(measure|column|partition)\s/.test(l.trim()));   // tablo düzeyindeki ek açıklama ölçü, sütun ve bölümlerden sonra yazılır
  const own = tmdlBlocks(blocks[0].slice(1), 1), end = own[own.length - 1];
  if (!end || !/^partition\s/.test(end[0].trim())) return false;
  const kind = tmdlObject(end, 1).expr, at = end.findIndex(l => /^\s*source\s*=/.test(l)), src = at < 0 ? '' : end.slice(at).join('\n').replace(/^\s*source\s*=/, '').trim();
  if (!src || indentOf(lines[last]) < 2 || tmdlOpenText(src)) return false;
  if (/^calculated$/i.test(kind)) return /[)}]$/.test(src) && (!/\bVAR\b/i.test(src) || /\bRETURN\b/i.test(src));
  if (!/^m$/i.test(kind)) return false;
  const m = stripM(src).replace(/"(?:[^"]|"")*"/g, x => (/^"[\p{L}_][^"]*"$/u.test(x) ? x.replace(/\s/g, '_') : '""')).trim(), n = re => (m.match(re) || []).length, step = /\bin\s+(#?"?)([^\s"]+)"?$/.exec(m);
  return /^let\b/.test(m) && n(/\blet\b/g) === n(/\bin\b/g) && !!step && new RegExp('(^|[\\s,"])' + step[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"?\\s*=').test(m);
}
/** tmdlOpenExpr'e ek olarak süslü ve köşeli ayraçlar da kapanmış mı */
const tmdlOpenText = s => { if (tmdlOpenExpr(s)) return true; const x = s.replace(/"(?:[^"]|"")*"|'(?:[^'\n]|'')*'/g, ''), n = ch => x.split(ch).length; return n('{') !== n('}') || n('[') !== n(']'); };
/** Son satır kararı için modelin bütününden gerekenler: ifade ve tablo adları, Power Query'deki sorgu listesi (PBI_QueryOrder). */
function tmdlContext(files) {
  const full = files.filter(f => String(f.text).trim()), ctx = { expressions: new Set(), tables: new Set(), columns: new Set(), queryOrder: null, bare: full.length > 2 && full.every(f => !/[\r\n]$/.test(f.text)), guid: full.some(f => /lineageTag:\s*[0-9a-f]{8}-[0-9a-f-]{27}\s/i.test(f.text)) };
  files.forEach(f => tmdlTop(tmdlLines(String(f.text).replace(/^\uFEFF/, ''))).forEach(b => {
    const tb = ctx.bare && /^(?:createOrReplace\s+)?(?:ref\s+)?table\s+(.*)$/.exec(b[0].trim());
    if (tb) { const tn = tmdlName(tb[1]).name; b.forEach(l => { const c = indentOf(l) === 1 && /^column\s+(.*)$/.exec(l.trim()); if (c) ctx.columns.add([tn, tmdlName(c[1]).name].map(norm).join('\u0001')); }); }
    const m = /^(?:ref\s+)?(table|expression)\s+(.*)$/.exec(b[0].trim());
    if (m && !(/^ref\s/.test(b[0]) && !b.slice(1).some(l => l.trim()))) (m[1] === 'table' ? ctx.tables : ctx.expressions).add(tmdlName(m[2]).name);
    if (/^model\b/.test(b[0]) || /^annotation\s/.test(b[0])) b.forEach(l => { const q = /^\s*annotation\s+PBI_QueryOrder\s*=\s*(\[.*\])\s*$/.exec(l), a = q && tryParse(q[1]); if (Array.isArray(a)) ctx.queryOrder = a.map(String); });
  }));
  return ctx;
}
/** Dosyada okuyucunun anlamadığı yerler: [{ line, text, why }] (line 1'den başlar). Boş liste: dosya baştan sona okundu.
    why: conflict (çakışma işareti) · line (anlaşılmayan ya da yeri kaymış satır) · repeat (yinelenen ayar) · empty (boş dosya) ·
    cut (son satırı tamamlanmamış) · open (parantez, tırnak ya da çit açık kalmış).
    Bunlardan biri varken o modelde hiçbir öğe "kullanılmıyor" sayılmaz ve temiz kopyadan bir şey silinmez (K5). */
const TMDL_TABLE = /^(createOrReplace\s+)?(ref\s+)?table\s+[^:=\s]/;
export function tmdlOdd(lines, lowerPath = '', endsWithNewline = true, ctx = null) {
  const odd = [], cut = s => { s = s.trim(); return s.length > 28 ? s.slice(0, 28) + '…' : s; };
  // prev: bir önceki dolu satırın düzeyi (-1: henüz nesne açılmadı). expr: içinde bulunulan "ad = ifade" başlığının düzeyi;
  // ifadenin devam satırları başlıktan en az iki düzey içeridedir ve girintileri serbesttir. "source =" gibi ayarın altında başka ayar olmaz: orada bir düzey yeter
  // (Microsoft'un TMDL belgesindeki örnek böyle yazılmıştır; 2 Ocak 2027).
  // leaf: önceki satır "ad: değer" ayar satırı ya da ek açıklamaydı (annotation); bunların çocuğu olmaz.
  // props: her düzeyde, içinde bulunulan nesnenin o ana kadar görülen ayarları.
  const props = [];
  let fence = false, last = -1, prev = -1, expr = null, pay = 1, leaf = false, inTable = false;
  lines.forEach((l, i) => {
    const t = l.trim(), ticks = (l.match(/```/g) || []).length;
    if (t) last = i;
    if (tmdlOddLine(l, fence)) odd.push({ line: i + 1, text: cut(l), why: TMDL_CONFLICT.test(l) ? 'conflict' : 'line' });
    else if (!fence && t && !t.startsWith('///')) {
      const ind = indentOf(l);
      if (expr !== null && ind <= expr + pay) expr = null;
      if (ind === 0) inTable = TMDL_TABLE.test(t);   // çeviri ve perspektif dosyalarında "table", "column" başka düzeylerde olur
      const lv = expr !== null || !inTable ? null : /^(measure|column|partition|hierarchy|calculationGroup)(\s+[^:=\s]|$)/.test(t) ? 1 : TMDL_TABLE.test(t) ? 0 : null;
      // Sahipsiz ya da yeri kaymış satır: çocuğu olamayacak bir satırın altında, ya da tablo nesnesi (ölçü, sütun, bölüm) yanlış düzeyde
      if (expr === null && (ind > prev + (leaf ? 0 : 1) || (lv !== null && ind !== lv))) odd.push({ line: i + 1, text: cut(l), why: 'line' });
      if (expr === null) {
        props.length = Math.min(props.length, ind + 1);   // bu satırın altındaki eski nesne kapandı
        const p = /^([A-Za-z]\w*)\s*:/.exec(t);
        if (p && !TMDL_MULTI.test(p[1])) { const seen = props[ind] = props[ind] || new Set(); if (seen.has(p[1])) odd.push({ line: i + 1, text: cut(l), why: 'repeat' }); seen.add(p[1]); }
      }
      if (expr === null) { prev = ind; leaf = /^[A-Za-z]\w*\s*:/.test(t) || TMDL_SKIP.test(t); if (TMDL_ASSIGN.test(t) || /=\s*(```.*)?$/.test(t)) { expr = ind; pay = /^source\s*=\s*$/.test(t) ? 0 : 1; } }
    }
    if (ticks % 2 === 1) fence = !fence;
  });
  // Boş (0 bayt ya da yalnız boşluk) model dosyası: içeriği gelmemiş. TMDLScripts klasörü modelin parçası değildir, boş olabilir.
  // İçinde yalnız boş satır kalmış relationships.tmdl de sağlamdır: temizlenmiş kopya son ilişkiyi kaldırınca dosyayı böyle bırakır (0 bayt ise bildirilir).
  if (last < 0) { if (!/(^|\/)tmdlscripts\//.test(lowerPath) && !(/(^|\/)relationships\.tmdl$/.test(lowerPath) && lines.length > 1)) odd.push({ line: 1, text: '', why: 'empty' }); return odd; }
  // Yarıda kesilmiş dosya: çit kapanmamış ya da son ifade açık kalmış (kapanmamış parantez, tırnak, sonda işleç).
  // Satır sonunda kesilen dosya metinden anlaşılamaz.
  // Son satırı satır sonuyla bitmeyen dosya da kesik sayılır: Power BI Desktop ve Tabular Editor her dosyayı satır sonuyla bitirir
  // (515 gerçek dosyanın 515'i), yarıda kalan kopyalama ise neredeyse hep satır ortasında biter. Tam olduğu kesin biçimler: tmdlWholeTail.
  if (fence || (!endsWithNewline && !tmdlWholeTail(lines, last, lowerPath, ctx) && !(ctx && ctx.bare && tmdlBareTail(lines, last, lowerPath, ctx)))) { odd.push({ line: last + 1, text: cut(lines[last]), why: endsWithNewline ? 'open' : 'cut' }); return odd; }
  const ind = indentOf(lines[last]); let h = last;
  for (let j = last - 1; j >= 0; j--) { if (lines[j].trim() && indentOf(lines[j]) < ind) { h = j; break; } }
  const head = [h, last].find(j => TMDL_ASSIGN.test(lines[j].trim()) && !TMDL_SKIP.test(lines[j].trim()));
  if (head !== undefined) {
    const lvl = indentOf(lines[head]);   // ifadenin altındaki ayar satırları ("ad: değer") ifadenin parçası değildir
    const txt = lines.slice(head, last + 1).filter((l, k) => !k || !(indentOf(l) === lvl + 1 && (TMDL_SKIP.test(l.trim()) || /^[A-Za-z]\w*\s*:/.test(l.trim())))).join('\n');
    if (tmdlOpenExpr(txt.slice(txt.indexOf('=') + 1)) && !odd.some(o => o.line === last + 1)) odd.push({ line: last + 1, text: cut(lines[last]), why: 'open' });
  }
  return odd;
}

export function modelFromTmdl(files) {
  const out = emptyModel(), byName = new Map(), refRoles = new Set(), whole = t => /[\r\n]$/.test(t);
  // Perspektif ve çeviri dosyası hiçbir öğe kullanmaz: kesik ya da bozuk olması modelin okunurluğunu değiştirmez (1 Ocak 2027, yarış yakaladı)
  const ana = files.filter(f => !f.yan), ctx = ana.some(f => f.text && !whole(f.text)) ? tmdlContext(ana) : null;
  files.forEach(f => {
    const lines = tmdlLines(String(f.text).replace(/^\uFEFF/, '')), lp = f.path.toLowerCase(), base = f.path.split('/').pop();
    const miss = what => { if (!f.yan) out.unread.push(`${base}: ${what}`); };
    // Okuyucunun anlamadığı satır, çakışma işareti, boş ya da kesik dosya (K5): okuma sürer, ama model "tam okunamadı" sayılır
    if (!f.yan) tmdlOdd(lines, lp, whole(f.text), ctx).forEach(o => { const k = `${base}:${o.line}${o.text ? ' «' + o.text + '»' : ''}`; out.unread.push(k); out.unreadWhy[k] = o.why; });
    // Rol da öteki nesneler gibi içeriğinden tanınır ve yalnız kendi bloğu okunur: aynı dosyadaki tablo, ilişki ve öbür roller de okunur
    // (önceden dosyanın tamamı tek rol sayılıyor, tablo uyarısız kayboluyordu: olcu-elegi-3-02).
    const top = tmdlTop(lines), hasBody = b => b.slice(1).some(l => l.trim() && !l.trim().startsWith('///'));
    const roleBlocks = top.filter(b => /^role\s/.test(b[0]) || (/^ref\s+role\s/.test(b[0]) && hasBody(b))), alone = roleBlocks.length === 1 && top.length === 1;
    const readRole = b => {
      const file = base.replace(/\.tmdl$/i, ''), def = { name: file, permission: 'read', tables: [], members: b.filter(l => indentOf(l) === 1 && /^member\s/.test(l.trim())).length };
      const isRef = /^ref\s/.test(b[0]);
      if (isRef || /^role\s/.test(b[0])) def.name = tmdlName(b[0].trim().replace(/^(ref\s+)?role\s+/, '')).name;
      const from = !isRef && (alone || !roleBlocks.length) ? file : def.name, rp = tmdlProps(b, 1); if (typeof rp.modelPermission === 'string') def.permission = rp.modelPermission;
      tmdlBlocks(b, 1).forEach(b => {
        if (!/^tablePermission\b/.test(b[0].trim())) return;
        const o = tmdlObject(b, 1), tp = tmdlProps(o.rest, 2);
        const olsTable = typeof tp.metadataPermission === 'string' && tp.metadataPermission !== 'default' ? tp.metadataPermission : '';
        const olsColumns = tmdlBlocks(o.rest, 2).filter(cb => /^columnPermission\b/.test(cb[0].trim())).map(cb => {
          const co = tmdlObject(cb, 2), cp = tmdlProps(co.rest, 3);
          return { column: co.name, permission: co.hasExpr && co.expr ? co.expr : (typeof cp.metadataPermission === 'string' ? cp.metadataPermission : 'default') };
        });
        def.tables.push({ table: o.name, expr: o.hasExpr ? o.expr : '', ols: !!olsTable || olsColumns.length > 0, olsTable, olsColumns });
        if (o.hasExpr && o.expr) out.roles.push({ name: from + ' › ' + o.name, table: o.name, expr: o.expr });
      });
      // "ref role R": başka yerde tanımlı role eklenen izinler. Hangi sırayla okunursa okunsun tek rol olarak birleşir (olcu-elegi-4-01).
      const k = norm(def.name), old = isRef || refRoles.has(k) ? out.roleDefs.find(x => norm(x.name) === k) : null; if (isRef) refRoles.add(k);
      if (!old) { out.roleDefs.push(def); return; }
      old.tables.push(...def.tables); old.members += def.members; if (typeof rp.modelPermission === 'string') old.permission = def.permission;
    };
    if (!top.length && /(^|\/)roles\//.test(lp)) { readRole(lines); return; }   // "role" başlığı silinmiş rol dosyası
    if (roleBlocks.some(b => /^ref\s/.test(b[0])) || (roleBlocks.length && top.length > roleBlocks.length)) out.split = true;          // rol, başka nesneyle aynı dosyada: temiz kopya üretilmez
    // Dosya adına değil içeriğe bakılır: nesne hangi dosyada olursa olsun okunur (Tabular Editor'ın "nesne başına dosya" düzeni,
    // model.tmdl içindeki ilişki, tek dosyada iki tablo). Tanınmayan nesne türü sessizce atlanmaz, model.unread'e yazılır.
    const tableBlocks = top.filter(b => /^(createOrReplace\s+)?table\s/.test(b[0].trim())).length;
    top.forEach(b => {
      const h = b[0].trim(), kw = h.split(/\s/)[0];
      if (kw === 'role') { readRole(b); return; }
      if (kw === 'model') { out.ann = { ...out.ann, ...tmdlAnn(b, 1) }; const mp = tmdlProps(b.slice(1), 1); if (typeof mp.culture === 'string') out.culture = mp.culture; }
      if (kw === 'annotation') out.ann = { ...out.ann, ...tmdlAnn([b[0]], 0) };
      if (kw === 'perspective') {
        const ad = tmdlName(h.slice(12)).name, icinde = new Set(); let tab = ''; // perspectiveTable X [includeAll] › perspectiveMeasure|Column|Hierarchy Y
        for (const l of b.slice(1)) { const m = /^perspective(Table|Measure|Column|Hierarchy)\s+(.+)$/.exec(l.trim()); if (m) { const n = norm(tmdlName(m[2]).name); if (m[1] === 'Table') { tab = n; icinde.add('t|' + n); } else icinde.add(`${m[1][0].toLowerCase()}|${tab}|${n}`); } else if (/^includeAll(?:\s*:\s*true)?$/.test(l.trim())) icinde.add('*|' + tab); }
        out.perspectives.push(ad); out.perspectiveOf[ad] = icinde;
      }
      if (kw === 'cultureInfo') out.cultures.push({ name: tmdlName(h.slice(12)).name, translated: b.some(l => /^(?:translations?|translated\w+|caption)\b/.test(l.trim())) });
      if (kw === 'model' && b.some(l => /^fastCombine(?:\s*:\s*true)?$/.test(l.trim()))) out.fastCombine = true;
      if (kw === 'ref' && hasBody(b)) {
        if (roleBlocks.includes(b)) { readRole(b); return; }
        // Çocuğu olan başka "ref <tür>" bloğu (ref relationship, ref function …) okunmuyor: bildirilir. Öğe kullanmayan türler sayılmaz.
        if (!/^ref\s+(table|cultureInfo|perspective|queryGroup|dataSource|annotation)\s/.test(h)) { miss(h.split(/\s+/).slice(0, 2).join(' ')); return; }
      }
      if (kw === 'function') { const o = tmdlObject(b, 0); out.functions.push({ name: o.name, expr: tmdlDaxLines(b) }); return; }
      if (kw === 'expression') {
        const o = tmdlObject(b, 0);
        const vc = tmdlProps(o.rest, 1).parameterValuesColumn, pc = typeof vc === 'string' ? tmdlDotted(vc) : null;
        out.expressions.push({ name: o.name, expr: dedent(o.expr), description: tmdlDesc(lines, b[0]), valuesColumn: pc ? { table: pc[0], column: pc[1] } : null });
        return;
      }
      if (kw === 'dataSource') {
        const o = tmdlObject(b, 0), dp = tmdlProps(o.rest, 1), str = v => (typeof v === 'string' ? v.replace(/^"(.*)"$/, '$1') : null);
        out.dataSources.push(dataSourceOf({ name: o.name, type: str(dp.type), provider: str(dp.provider), connectionString: str(dp.connectionString) || o.rest.map(l => l.trim()).filter(l => /^(server|database)\s*[:=]/.test(l)).map(l => l.replace(/\s*[:=]\s*/, '=')).join(';') }));
        return;
      }
      if (kw === 'relationship') {
        if (!/(^|\/)relationships\.tmdl$/.test(lp)) out.split = true;
        const p = tmdlProps(b.slice(1), 1); if (typeof p.fromColumn !== 'string' || typeof p.toColumn !== 'string') { miss('relationship'); return; }
        const [ft, fc] = tmdlDotted(p.fromColumn), [tt, tc] = tmdlDotted(p.toColumn);
        out.relationships.push({ fromTable: ft, fromColumn: fc, toTable: tt, toColumn: tc, active: p.isActive !== 'false',
          crossFilter: p.crossFilteringBehavior === 'bothDirections' ? 'both' : 'single', fromCard: typeof p.fromCardinality === 'string' ? p.fromCardinality : 'many', toCard: typeof p.toCardinality === 'string' ? p.toCardinality : 'one', name: tmdlName(h.slice(13)).name, ann: tmdlAnn(b.slice(1), 1) });
        return;
      }
      const tm = /^(?:createOrReplace\s+)?(ref\s+)?table\s+(.*)$/.exec(h);
      // Üst düzey blok hep harfle başlar (tmdlTop); tanınmayan nesne türü bildirilir
      if (!tm) { if (!TMDL_TOP_KNOWN.test(h)) miss(kw); return; }
      const tname = tmdlName(tm[2]).name, body = b.slice(1), isRef = !!tm[1];
      if (isRef && !body.some(l => l.trim())) return;                    // model.tmdl içindeki "ref table X" sıra satırı
      if (isRef || tableBlocks > 1 || /(^|\/)(model|relationships|expressions|functions|datasources)\.tmdl$/.test(lp)) out.split = true;
      let tbl = byName.get(norm(tname));
      if (!tbl) { tbl = newTable(tname); byName.set(norm(tname), tbl); out.tables.push(tbl); }
    if (!isRef) {
      const tp = tmdlProps(body, 1);
      tbl.hidden = !!tp.isHidden && tp.isHidden !== 'false';
      if (tp.showAsVariationsOnly) tbl.system = true;
      tbl.dataCategory = typeof tp.dataCategory === 'string' ? tp.dataCategory : '';
      tbl.description = tmdlDesc(lines, b[0]); tbl.ann = tmdlAnn(body, 1);
    }
    tmdlBlocks(body, 1).forEach(block => {
      const kw = block[0].trim().split(/\s/)[0], bh = block[0].trim();
      if (kw === 'defaultDetailRowsDefinition') {
        // Tablonun varsayılan ayrıntı satırları ifadesi: yalnız burada geçen sütun ve ölçü silinirse ifade bozulur
        tbl.others.push({ what: 'detailRows', label: tname + ' › defaultDetailRowsDefinition', expr: tmdlLoose(block) });
      } else if (kw === 'measure') {
        const o = tmdlObject(block, 1), p = tmdlProps(o.rest, 2);
        tbl.measures.push({ name: o.name, expr: o.expr, extras: tmdlDaxLines(o.rest), format: typeof p.formatString === 'string' ? p.formatString : '', hidden: !!p.isHidden && p.isHidden !== 'false', folder: typeof p.displayFolder === 'string' ? p.displayFolder : '', description: tmdlDesc(lines, block[0]), ann: tmdlAnn(o.rest, 2), more: tmdlMeasureMore(o.rest) });
      } else if (kw === 'column') {
        const o = tmdlObject(block, 1), p = tmdlProps(o.rest, 2);
        const vt = [], groupBy = []; let paramMeta = false, alternateOf = null;
        tmdlBlocks(o.rest, 2).forEach(sb => {
          const h = sb[0].trim();
          if (TMDL_ASSIGN.test(h) && !TMDL_SKIP.test(h)) miss(`${tname}[${o.name}] › ${/^\w*/.exec(h)[0]}`);
          if (/^relatedColumnDetails\b/.test(h)) sb.slice(1).forEach(l => { const g = /^\s*groupByColumn\s*:\s*(.+)$/.exec(l); if (g) groupBy.push(tmdlName(g[1]).name); });
          if (/^extendedProperty\s+'?ParameterMetadata\b/.test(h)) paramMeta = true;
          if (/^alternateOf\b/.test(h)) {
            const ap = tmdlProps(sb.slice(1), 3);
            if (typeof ap.baseColumn === 'string') { const d = /^('(?:[^']|'')*'|[^.]+)\./.test(ap.baseColumn) ? tmdlDotted(ap.baseColumn) : [ap.baseTable ? tmdlName(String(ap.baseTable)).name : null, tmdlName(ap.baseColumn).name]; alternateOf = { table: d[0], column: d[1] }; }
            else if (typeof ap.baseTable === 'string') alternateOf = { table: tmdlName(ap.baseTable).name, column: null };
          }
          if (!/^variation\b/.test(h)) return;
          const vp = tmdlProps(sb.slice(1), 3); if (typeof vp.defaultHierarchy === 'string') vt.push(tmdlDotted(vp.defaultHierarchy)[0]);
        });
        tbl.columns.push({
          name: o.name, hidden: !!p.isHidden && p.isHidden !== 'false', calculated: o.hasExpr && !!o.expr, expr: o.hasExpr ? o.expr : '',
          sortBy: typeof p.sortByColumn === 'string' ? tmdlName(p.sortByColumn).name : null, isKey: !!p.isKey && p.isKey !== 'false', variationTables: vt, groupBy, paramMeta, alternateOf,
          source: typeof p.sourceColumn === 'string' ? p.sourceColumn.trim().replace(/^'((?:[^']|'')*)'$/, (m, v) => v.replace(/''/g, "'")).replace(/^\[(.*)\]$/, '$1') : '',
          description: tmdlDesc(lines, block[0]), dataType: typeof p.dataType === 'string' ? p.dataType : '', summarizeBy: typeof p.summarizeBy === 'string' ? p.summarizeBy : '', dataCategory: typeof p.dataCategory === 'string' ? p.dataCategory : '',
          mdx: p.isAvailableInMdx !== 'false', format: typeof p.formatString === 'string' ? p.formatString : '', folder: typeof p.displayFolder === 'string' ? p.displayFolder : '', ann: tmdlAnn(o.rest, 2)
        });
      } else if (kw === 'partition') {
        const o = tmdlObject(block, 1);
        tmdlBlocks(o.rest, 2).forEach(pb => {
          const ph = pb[0].trim(), pk = /^\w*/.exec(ph)[0];
          // Karma tabloda DirectQuery bölümünün kapsadığı veri (DAX)
          if (pk === 'dataCoverageDefinition') tbl.others.push({ what: 'coverage', label: `${tname} › ${o.name} › dataCoverageDefinition`, expr: tmdlLoose(pb) });
          else if (pk !== 'source' && TMDL_ASSIGN.test(ph) && !TMDL_SKIP.test(ph)) miss(`${tname} › ${o.name} › ${pk}`);
        });
        if (/^calculated/i.test(o.expr)) {
          const txt = stripFence(o.rest.join('\n')), m = /source\s*=\s*([\s\S]*)$/.exec(txt);
          if (m) { tbl.calculated = true; tbl.expr += m[1].split('\n').filter(l => !TMDL_SKIP.test(l.trim())).join('\n') + '\n'; tbl.calcParts.push({ name: o.name, expr: m[1] }); }
        } else if (/^m\b/i.test(o.expr)) {
          const src = tmdlSource(o.rest), mp = tmdlProps(o.rest, 2);
          if (src) tbl.queries.push({ name: o.name, expr: src, mode: typeof mp.mode === 'string' ? mp.mode : 'import' });
        } else if (/^(entity|query)\b/i.test(o.expr)) {
          const line = k => { const l = o.rest.map(x => new RegExp('^\\s*' + k + '\\s*[:=]\\s*(.+)$').exec(x)).find(Boolean); return l ? tmdlName(l[1]).name : ''; };
          tbl.parts.push({ name: o.name, kind: /^entity/i.test(o.expr) ? 'entity' : 'query', source: line('expressionSource') || line('dataSource'), entity: line('entityName'), mode: line('mode') || 'import' });
        }
      } else if (kw === 'hierarchy') {
        const o = tmdlObject(block, 1), levels = [];
        tmdlBlocks(o.rest, 2).forEach(lb => { if (!/^level\b/.test(lb[0].trim())) return; const lo = tmdlObject(lb, 2), lp2 = tmdlProps(lo.rest, 3); levels.push({ name: lo.name, column: typeof lp2.column === 'string' ? tmdlName(lp2.column).name : lo.name, description: tmdlDesc(lines, lb[0]) }); });
        const hp = tmdlProps(o.rest, 2); tbl.hierarchies.push({ name: o.name, hidden: !!hp.isHidden && hp.isHidden !== 'false', folder: typeof hp.displayFolder === 'string' ? hp.displayFolder : '', description: tmdlDesc(lines, block[0]), levels });
      } else if (kw === 'calendar') {
        const o = tmdlObject(block, 1);
        tbl.calendars.push({ name: o.name, columns: o.rest.map(l => /^\s*(?:primaryColumn|associatedColumns?|columns?)\s*[:=]\s*(.+)$/.exec(l)).filter(Boolean).map(m => tmdlName(m[1]).name) });
      } else if (kw === 'refreshPolicy') {
        tbl.refresh = stripFence(block.slice(1).map(l => l.replace(/^(\s*(?:pollingExpression|sourceExpression))\s*=/, '')).filter(l => !/^\s*[A-Za-z]\w*\s*:/.test(l)).join('\n'));
      } else if (kw === 'calculationGroup') {
        tbl.calcGroup = true;
        tmdlBlocks(block.slice(1), 2).forEach(ib => { const ih = ib[0].trim(); if (TMDL_ASSIGN.test(ih) && !TMDL_SKIP.test(ih) && !/^(noSelectionExpression|multipleOrEmptySelectionExpression|calculationItem)\b/.test(ih)) miss(`${tname} › calculationGroup › ${/^\w*/.exec(ih)[0]}`); });
        tmdlBlocks(block.slice(1), 2).forEach(ib => {
          const sm = /^(noSelectionExpression|multipleOrEmptySelectionExpression)\b\s*(=.*)?$/.exec(ib[0].trim());
          if (sm) { const o = tmdlObject(["\t\tx " + sm[1] + ' ' + (sm[2] || '='), ...ib.slice(1)], 2); tbl.selectionExprs.push({ name: sm[1], expr: o.expr + '\n' + tmdlDaxLines(o.rest) }); }
        });
        tmdlBlocks(block.slice(1), 2).forEach(ib => { if (/^calculationItem\b/.test(ib[0].trim())) { const o = tmdlObject(ib, 2); const f = tmdlBlocks(o.rest, 3).find(b => /^formatStringDefinition\b/.test(b[0].trim())); tbl.calcItems.push({ name: o.name, expr: o.expr + '\n' + tmdlDaxLines(o.rest), dax: o.expr, formatExpr: f ? tmdlExpr(f, 3) : '' }); } });
      } else if (!TMDL_SKIP.test(bh) && !TMDL_PROP.test(bh)) miss(`${tname} › ${kw}`);   // tablo altında tanınmayan nesne ya da ifade
    });
    });
  });
  out.unread = [...new Set(out.unread)]; out.bareTail = !!(ctx && ctx.bare);
  return out;
}

/* ---------------------------------------------------------------- Rapor okuyucular */

// Kullanım türleri (kind): field = görsel alanı, filter, format = koşullu biçimlendirme,
// title = dinamik başlık, bookmark = yer imi, viscalc = görsel hesaplama
// Sayfa durumu (state): normal, hidden, tooltip, drill
function visualInfo(type, objs, id) {
  let title = null;
  try { const v = objs && objs.title && objs.title[0].properties.text.expr.Literal.Value; if (v) title = v.replace(/^'|'$/g, ''); } catch (e) { /* başlık yok */ }
  // id: görselin rapordaki adı; aynı sayfada aynı tür ve başlıktaki iki görsel (ör. başlıksız iki kart) ayrı sayılsın
  return id ? { type: type || 'visual', title, id: String(id) } : { type: type || 'visual', title };
}
function pageStateOf(cfg, sec) {
  const b = (cfg && cfg.pageBinding) || (sec && sec.pageBinding), type = String((b && b.type) || (cfg && cfg.type) || '').toLowerCase();
  if (type.includes('tooltip')) return 'tooltip';
  if (type.includes('drill') || (b && b.type !== 'Default')) return 'drill';
  const v = cfg && cfg.visibility; if (v === 1 || v === 'HiddenInViewMode') return 'hidden';
  return 'normal';
}
/** Süzgeçlerin ham tanımı (suzgec.js DAX'a çevirir): rapor, sayfa, görsel ve dilimleyicinin kayıtlı seçimi; off: dilimleyicinin etkilemediği görsel [kaynak, hedef] */
const filterList = x => { const l = typeof x === 'string' ? tryParse(x) : x; return (Array.isArray(l) ? l : []).filter(f => f && f.filter && typeof f.filter === 'object'); };
const slicerPick = objs => { for (const g of Array.isArray(objs && objs.general) ? objs.general : []) { const f = g && g.properties && g.properties.filter && g.properties.filter.filter; if (f) return f; } return null; };
const offPairs = l => (Array.isArray(l) ? l : []).filter(x => x && (x.type === 'NoFilter' || x.type === 3)).map(x => [x.source, x.target]);
function newReport(name) { return { filters: { report: [], pages: [], visuals: [] }, name, refs: [], ext: [], pages: 0, visuals: 0, modelRef: null, pageOrder: [], unread: [], offPage: [], pageVisuals: {}, custom: [], types: [], popups: [], noData: [], nav: { secs: new Map(), names: new Set(), marks: [], buttons: [], active: null, hid: [], seen: new Set(), groups: new Map() }, navBad: [], pinned: [], bare: [], cut: [], search: [], picked: [], faint: [], tabs: [], look: { pages: [], visuals: [] }, hid: [], alt: {}, lim: {} }; }
const DECOR = /^(?:visual|textbox|shape|basicShape|image|actionButton|group|bookmarkNavigator|pageNavigator|)$/i;
/** Yerleşik veri görselinde hiç alan yok: okuyucu boş çerçeve görür. Özel görsel ve düğme türleri alan istemeyebilir, sayılmaz. */
const NEEDS_FIELD = /^(?:card|multiRowCard|kpi|gauge|tableEx|pivotTable|slicer|listSlicer|textSlicer|advancedSlicerVisual|cardVisual|pieChart|donutChart|funnel|treemap|map|filledMap|azureMap|ribbonChart|waterfallChart|scatterChart|lineChart|areaChart|stackedAreaChart|barChart|columnChart|(?:clustered|stacked|hundredPercentStacked)(?:Bar|Column)Chart|line(?:Clustered|Stacked)ColumnComboChart)$/;
const bare = (rep, page, visual, n0) => { if (NEEDS_FIELD.test(visual.type || '') && rep.refs.length === n0) rep.bare.push({ page, type: visual.type, title: visual.title }); };
/** Süzgeç bölmesinde elle seçilmiş yıl: { ad, yıllar }. Dilimleyicideki seçim okuyucunundur, sayılmaz. */
const YEAR_COL = /^(?:(?:calendar|fiscal|order|sales|takvim|mali)[ _]?)?(?:year|yıl|yil|année|annee|ano|año|anio|jahr|anno)$/i;
function pinnedYear(cond, ctx, rep) {
  const lits = [], adlar = new Set(), col = e => { const p = e && (e.Column || e.HierarchyLevel); const n = p && (p.Property || p.Level); if (n) adlar.add(n); return n; };
  const lit = v => { const m = /^'?(\d{4})(?:L|D|M)?'?$/.exec(String((v && v.Literal && v.Literal.Value) || '')); lits.push(m ? +m[1] : NaN); };
  const gez = c => {
    if (!c) return; if (c.And) { gez(c.And.Left); gez(c.And.Right); return; }
    if (c.In) { if ((c.In.Expressions || []).length === 1 && col(c.In.Expressions[0])) (c.In.Values || []).forEach(v => lit(v[0])); return; }
    if (c.Comparison && [0, 3, 4].includes(c.Comparison.ComparisonKind) && col(c.Comparison.Left)) lit(c.Comparison.Right);
  };
  gez(cond); const ad = [...adlar]; if (ad.length !== 1 || !YEAR_COL.test(ad[0].trim()) || !lits.length || lits.some(Number.isNaN)) return;
  const son = Math.max(...lits); if (!rep.pinned.some(o => o.page === ctx.page && o.col === ad[0] && o.year === son)) rep.pinned.push({ page: ctx.page || '', col: ad[0], year: son });
}
/** Veri görselinin alternatif metni (ekran okuyucunun okuduğu açıklama): sayfa başına { n, yazılı } */
const noteAlt = (rep, page, type, objs) => { if (DECOR.test(type || '')) return; const s = rep.alt[page] || (rep.alt[page] = { n: 0, ok: 0 }); s.n++; if ((Array.isArray(objs && objs.general) ? objs.general : []).some(g => { const a = g && g.properties && g.properties.altText; if (!a) return false; const l = literalOf(a); return l == null || !!l.trim(); })) s.ok++; };
/** Sayfa sınırları: elle yazılmış renk, süzgeçli görsel, çok alanlı grafik, kaydırılan sayfa. Uygulanmamış (filter'ı boş) süzgeç kartı sayılmaz; tablo ve matris çok sütunlu olabilir. */
const TABLO = /^(?:tableEx|pivotTable)$/;
const sayfaSinir = (rep, page) => rep.lim[page] || (rep.lim[page] = { topN: 0, adv: 0, renk: 0, cok: [] });
const sayfaBilgi = (rep, page, j, gizli) => { const s = sayfaSinir(rep, page), o = j && j.displayOption; s.gizli = gizli; s.h = +(j && j.height) || 0; s.w = +(j && j.width) || 0; s.sigar = o == null || o === 0 || o === 'FitToPage'; };
function gorselSinir(rep, page, visual, roller, suzgec, nesneler) {
  const s = sayfaSinir(rep, page), F = (Array.isArray(suzgec) ? suzgec : []).filter(f => f && f.filter);
  if (F.some(f => f.type === 'TopN')) s.topN++; if (F.some(f => f.type === 'Advanced')) s.adv++;
  const n = Object.values(roller || {}).reduce((a, r) => a + ((Array.isArray(r) ? r : r && r.projections) || []).length, 0);
  if (n > 6 && !TABLO.test(visual.type || '')) s.cok.push({ type: visual.type, title: visual.title, n });
  if (!DECOR.test(visual.type || '') && nesneler.some(o => o && /"'#[0-9a-f]{6}(?:[0-9a-f]{2})?'"/i.test(JSON.stringify(o)))) s.renk++;
}
/** Sayfadaki veri görseli sayısı; metin kutusu, şekil, resim ve düğme veri sorgulamaz. */
const countVisual = (rep, page, type, gizli) => { rep.visuals++; if (type && !rep.types.includes(type)) rep.types.push(type); if (!gizli /* seçim bölmesinde gizlenmiş görsel sorgu göndermez */ && !/^(?:textbox|shape|basicShape|image|actionButton|group|bookmarkNavigator|pageNavigator|)$/i.test(type || '')) rep.pageVisuals[page] = (rep.pageVisuals[page] || 0) + 1; };
/** Sayfa alanının tamamen dışında kalan görsel: okuyucu göremez ama rapor onu yükler. Gruptaki görselin konumu gruba göredir, bakılmaz. */
function offPage(rep, page, w, h, v, visual) {
  const x = +v.x, y = +v.y, vw = +v.width, vh = +v.height;
  if (![x, y, vw, vh, w, h].every(Number.isFinite) || !(w > 0) || !(h > 0)) return;
  if (x >= w || y >= h || x + vw <= 0 || y + vh <= 0) rep.offPage.push({ page, type: visual.type, title: visual.title });
  // Kenardan taşan veri görseli: genişliğinin ya da yüksekliğinin onda birinden çoğu sayfada yok
  else if (!DECOR.test(visual.type || '') || visual.type === 'textbox') { const pay = Math.max((Math.max(0, -x) + Math.max(0, x + vw - w)) / vw, (Math.max(0, -y) + Math.max(0, y + vh - h)) / vh); if (pay >= 0.1) rep.cut.push({ page, type: visual.type, title: visual.title, pct: Math.round(pay * 100) }); }
}
/** Sayfa görünümü için not: yazı karşıtlığı ve klavye sırası rapor bitince, tema bilinince hesaplanır (okunurluk.js). */
const lookPage = (rep, page, objects, gizli) => rep.look.pages.push({ page, objects, gizli });
const lookVisual = (rep, page, visual, id, group, o, hidden, objects, boxes) => { const p = o || {}; rep.look.visuals.push({ page, id, group: group || '', type: visual.type || '', title: visual.title, x: +p.x, y: +p.y, w: +p.width, h: +p.height, tab: p.tabOrder == null ? NaN : +p.tabOrder, hidden, objects: objects || {}, boxes: boxes || {} }); };
function lookDone(rep, collection, themes) { rep.faint = faintText(rep.look.pages, rep.look.visuals, pickTheme(collection, themes)); rep.tabs = tabOrderPages(rep.look.pages, rep.look.visuals); delete rep.look; }
/** Dilimleyicinin arama kutusunda unutulmuş sözcük: okuyucu listenin yalnız bir bölümünü görür. Sözcüğün kendisi yazılmaz. */
const searched = (rep, page, visual, v) => { if (/slicer/i.test(visual.type || '') && (Array.isArray(v && v.objects && v.objects.general) ? v.objects.general : []).some(g => { const s = g && g.properties && g.properties.selfFilter, q = s && (s.filter || s); return !!(q && Array.isArray(q.Where) && q.Where.length) && literalOf(g.properties.selfFilterEnabled) !== 'false'; })) rep.search.push({ page, type: visual.type, title: visual.title }); };
/** Dilimleyici bir seçimle kaydedilmiş: rapor herkese o seçimle açılır */
const pickedIn = (rep, page, visual, v) => { if (/slicer/i.test(visual.type || '') && (Array.isArray(v && v.objects && v.objects.general) ? v.objects.general : []).some(g => { const f = g && g.properties && g.properties.filter, q = f && (f.filter || f); return !!(q && Array.isArray(q.Where) && q.Where.length); }) && !rep.picked.includes(page)) rep.picked.push(page); };
/** Gizli ama alanı olan görsel; hiçbir yer iminin durumunda geçmiyorsa okuyucu onu açamaz. */
const hideNote = (rep, page, visual, id, group) => rep.nav.hid.push({ page, type: visual.type, title: visual.title, id, group });
/** Araç ipucu ya da detaya inme sayfası okuyucunun sekmelerinde duruyor: tek başına açılınca süzgeçsiz görünür. */
const popup = (rep, page, state, cfg) => { const v = cfg && cfg.visibility; if ((state === 'tooltip' || state === 'drill') && v !== 1 && v !== 'HiddenInViewMode') rep.popups.push({ page, state }); };
/** "Verisi olmayan öğeleri göster" açık görsel */
const noData = (rep, page, visual, v) => { if (v && ((Array.isArray(v.showAllRoles) && v.showAllRoles.length) || Object.values((v.query && v.query.queryState) || {}).some(r => r && r.showAll === true))) rep.noData.push({ page, type: visual.type, title: visual.title }); };
/** Okunamayan rapor parçası (bozuk JSON, çakışma işareti): içindeki kullanım bilinmez, sonuç "kullanılmıyor" diyemez. */
const unreadable = (rep, where) => { if (!rep.unread.includes(where)) rep.unread.push(where); };
/** Eski rapor biçiminde JSON metni olarak saklanan alan (config, filters, query, dataTransforms …). Dolu metin nesne ya da dizi vermiyorsa
    o alan okunamamıştır: içinde kullanılan öğe bilinmez, bildirilir (K5, olcu-elegi-4-03). */
function embedded(v, rep, where) {
  if (typeof v !== 'string' || !v.trim()) return v;
  const j = tryParse(v.trim()); if (j && typeof j === 'object') return j;
  if (v.trim() !== 'null') unreadable(rep, where);
  return null;
}
/** Bu adlar altındaki metin raporun başka yerlerinde de gömülü JSON'dur; "{" ya da "[" ile başlayıp çözülemiyorsa bildirilir. */
const JSON_KEY = /^(config|filters|query|dataTransforms|explorationState|bookmarks|modelExtensions)$/;
const literalOf = p => { const e = p && (p.expr || p), v = e && e.Literal && e.Literal.Value; return typeof v === 'string' ? v.replace(/^'|'$/g, '').replace(/''/g, "'") : null; };
/** Düğmenin açtığı ya da görselin araç ipucu olarak gösterdiği sayfa: gizli olsa da okuyucu oraya ulaşır. */
function pageLinks(node, ctx, links) {
  const each = (o, f) => (Array.isArray(o) ? o : o ? [o] : []).forEach(x => x && x.properties && f(x.properties));
  each(node.visualLink, p => { const s = literalOf(p.navigationSection) || literalOf(p.drillthroughSection); if (s) links.push({ section: s, state: 'linked', from: ctx.sec }); });
  each(node.visualTooltip, p => { const s = literalOf(p.section); if (s) links.push({ section: s, state: 'tooltip', from: ctx.sec }); });
}
/** Düğmenin eylemi: sayfaya git, yer imi, web adresi. hedef: yazılı değer · '' boş · null ölçüye bağlı, bilinmez */
function buttonAction(node, ctx, rep) {
  (Array.isArray(node.visualLink) ? node.visualLink : [node.visualLink]).forEach(x => {
    const p = x && x.properties, type = p && literalOf(p.type); if (!type || literalOf(p.show) !== 'true') return;
    const key = { PageNavigation: 'navigationSection', Bookmark: 'bookmark', WebUrl: 'webUrl' }[type]; if (!key) return;
    const v = p[key], lit = v == null ? '' : literalOf(v); rep.nav.buttons.push({ page: ctx.page, visual: ctx.visual, type, target: lit == null ? null : lit.trim() });
  });
}
const isHid = cfg => { const v = cfg && cfg.visibility; return v === 1 || v === 'HiddenInViewMode'; };
function noteBookmark(rep, b) { const e = b.explorationState || {}, o = b.options || {}; Object.values(e.sections || {}).forEach(s => ['visualContainers', 'visualContainerGroups'].forEach(k => (function gez(z) { Object.entries(z || {}).forEach(([n, y]) => { const g = y && y.singleVisual && y.singleVisual.display && y.singleVisual.display.mode === 'hidden'; if (!o.suppressDisplay && !g && !(y && y.isHidden === true)) rep.nav.seen.add(n); if (y && y.children) gez(y.children); }); })(s && s[k]))); rep.nav.marks.push({ name: b.name, title: b.displayName || b.name || '', section: o.suppressActiveSection ? null : e.activeSection || null, targets: o.applyOnlyToTargetVisuals && Array.isArray(o.targetVisualNames) ? o.targetVisualNames : [] }); }
/** Hedefi olmayan düğme, silinmiş sayfayı ya da görseli arayan yer imi, gizli açılış sayfası. Raporun bir parçası okunamadıysa "yok" denmez. */
function navProblems(rep) {
  if (!rep.unread.length) rep.hid = rep.nav.hid.filter(h => { let gizli = !h.group; if (rep.nav.seen.has(h.id)) return false; for (let g = h.group, n = 0; g && n < 20; n++) { const o = rep.nav.groups.get(g) || {}; if (rep.nav.seen.has(g)) return false; if (o.hid) gizli = true; g = o.up; } return gizli; }).map(({ page, type, title }) => ({ page, type, title }));
  const { secs, names, marks, buttons, active } = rep.nav, tam = !rep.unread.length && secs.size > 0, ids = new Set(marks.map(m => m.name));
  buttons.forEach(b => { if (b.target === null) return; const yok = b.target && tam && (b.type === 'PageNavigation' ? !secs.has(b.target) : b.type === 'Bookmark' && !ids.has(b.target)); if (!b.target || yok) rep.navBad.push({ code: 'deadButton', page: b.page, visual: b.visual, type: b.type, why: b.target ? 'gone' : 'empty' }); });
  if (!tam) return;
  marks.forEach(m => { if (m.section && !secs.has(m.section)) rep.navBad.push({ code: 'deadBookmark', title: m.title, why: 'page' }); else if (m.targets.length && !m.targets.some(t => names.has(t))) rep.navBad.push({ code: 'deadBookmark', title: m.title, why: 'visuals' }); });
  if (active && !secs.has(active)) rep.navBad.push({ code: 'openPage', why: 'gone', page: '' }); else if (active && secs.size > 1 && secs.get(active).hid) rep.navBad.push({ code: 'openPage', why: 'hidden', page: secs.get(active).name });
  if (active && secs.has(active) && !secs.get(active).hid) { const ilk = rep.pageOrder.find(p => [...secs.values()].some(x => x.name === p && !x.hid)); if (ilk && ilk !== secs.get(active).name) rep.opens = secs.get(active).name; }
}
/** Gizli sayfalardan, görünen bir sayfadan (dolaylı da olsa) ulaşılanların durumunu düzeltir. */
function reachPages(rep, links, hidden) {
  const open = new Map();
  for (let more = true; more;) {
    more = false;
    links.forEach(l => { if (hidden.has(l.section) && !open.has(l.section) && (!hidden.has(l.from) || open.has(l.from))) { open.set(l.section, l.state); more = true; } });
  }
  rep.refs.forEach(r => { if (r.state === 'hidden' && open.has(r.sec)) r.state = open.get(r.sec); });
  rep.refs.forEach(r => { delete r.sec; });
}
function childCtx(ctx, key) {
  if (ctx.locked) return ctx;
  if (key === 'filters' || key === 'filterConfig' || key === 'Where') return ctx.kind === 'filter' ? ctx : { ...ctx, kind: 'filter', sel: key === 'Where' };
  if (key === 'objects' || key === 'vcObjects' || key === 'visualContainerObjects') return { ...ctx, kind: 'format' };
  if (ctx.kind === 'format' && (key === 'title' || key === 'subTitle')) return { ...ctx, kind: 'title' };
  return ctx;
}
function walk(node, ctx, rep, aliases) {
  if (node == null) return;
  if (typeof node === 'string') {
    const s = node.trim();
    if (s.length > 1 && (s[0] === '{' || s[0] === '[')) { const j = tryParse(s); if (j && typeof j === 'object') walk(j, ctx, rep, aliases); }
    return;
  }
  if (typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(x => walk(x, ctx, rep, aliases)); return; }
  let al = aliases;
  if (Array.isArray(node.From)) { al = { ...aliases }; node.From.forEach(f => { if (f && f.Name && f.Entity) al[f.Name] = f.Entity; }); }
  const entity = x => { const sr = x && x.Expression && x.Expression.SourceRef; return sr ? (sr.Entity || al[sr.Source] || null) : null; };
  const push = r => rep.refs.push({ ...r, kind: ctx.kind || 'field', page: ctx.page, state: ctx.state, visual: ctx.visual, report: rep.name, ...(ctx.sec ? { sec: ctx.sec } : {}) });
  if (ctx.links && (node.visualLink || node.visualTooltip)) pageLinks(node, ctx, ctx.links);
  if (ctx.links && node.visualLink) buttonAction(node, ctx, rep);
  if (ctx.kind === 'filter' && !ctx.sel && node.Condition) pinnedYear(node.Condition, ctx, rep);
  if (node.Measure && typeof node.Measure === 'object' && node.Measure.Property) push({ type: 'measure', name: node.Measure.Property, table: entity(node.Measure) });
  if (node.Column && typeof node.Column === 'object' && node.Column.Property) push({ type: 'column', name: node.Column.Property, table: entity(node.Column) });
  // GroupRef: gruplar ve kümeler (ör. "Ay adı (kümeler)") hesaplanmış bir sütuna başvurur
  if (node.GroupRef && node.GroupRef.Property) push({ type: 'column', name: node.GroupRef.Property, table: entity(node.GroupRef) });
  if (node.PropertyVariationSource && node.PropertyVariationSource.Property) push({ type: 'column', name: node.PropertyVariationSource.Property, table: entity(node.PropertyVariationSource) });
  if (node.HierarchyLevel && node.HierarchyLevel.Level) {
    const h = node.HierarchyLevel.Expression && node.HierarchyLevel.Expression.Hierarchy;
    if (h) {
      const pv = h.Expression && h.Expression.PropertyVariationSource;
      if (pv) push({ type: 'column', name: pv.Property, table: entity(pv) });
      else push({ type: 'level', name: node.HierarchyLevel.Level, hierarchy: h.Hierarchy, table: entity(h) });
    }
  }
  if (node.Hierarchy && typeof node.Hierarchy === 'object' && typeof node.Hierarchy.Hierarchy === 'string' && !(node.Hierarchy.Expression && node.Hierarchy.Expression.PropertyVariationSource)) push({ type: 'hierarchy', name: node.Hierarchy.Hierarchy, hierarchy: node.Hierarchy.Hierarchy, table: entity(node.Hierarchy) });
  if (node.NativeVisualCalculation && node.NativeVisualCalculation.Expression) {
    tokenizeDax(joinExpr(node.NativeVisualCalculation.Expression)).filter(t => t.t === 'ref').forEach(t => rep.refs.push({ type: 'measure', name: t.name, table: t.table, kind: 'viscalc', page: ctx.page, state: ctx.state, visual: ctx.visual, report: rep.name, ...(ctx.sec ? { sec: ctx.sec } : {}), soft: true }));
  }
  for (const key of Object.keys(node)) {
    if (key === 'NativeVisualCalculation') continue;
    let val = node[key];
    if (typeof val === 'string' && JSON_KEY.test(key) && /^\s*[{[]/.test(val)) val = embedded(val, rep, [ctx.page || rep.name, ctx.visual && (typeof ctx.visual === 'string' ? ctx.visual : ctx.visual.id), key].filter(Boolean).join(' › '));
    if (key === 'modelExtensions') { readExtensions(embedded(val, rep, `${rep.name} › modelExtensions`), rep); continue; }
    if (key === 'bookmarks' && Array.isArray(val)) {
      const bm = arr => arr.forEach(b => { if (!b) return; const at = `${rep.name} › ${b.displayName || b.name || 'bookmark'}`; if (!Array.isArray(b.children)) noteBookmark(rep, { ...b, explorationState: typeof b.explorationState === 'string' ? tryParse(b.explorationState) : b.explorationState, options: typeof b.options === 'string' ? tryParse(b.options) : b.options }); walk(embedded(b.explorationState, rep, at) || embedded(b.options, rep, at) || b, { page: null, state: 'normal', visual: b.displayName || b.name || '', kind: 'bookmark', locked: true }, rep, al); if (Array.isArray(b.children)) bm(b.children); });
      bm(val); continue;
    }
    walk(val, childCtx(ctx, key), rep, al);
  }
}
function readExtensions(list, rep) {
  const arr = Array.isArray(list) ? list : (list ? [list] : []);
  arr.forEach(x => (x.entities || []).forEach(en => (en.measures || []).forEach(me => {
    rep.ext.push({ name: me.name, table: en.name, expr: joinExpr(me.expression), extras: '', hidden: !!me.hidden, folder: '', report: rep.name });
  })));
}
/** Sorgusu yazılmamış eski görselde alan yalnız "Tablo.Ad" metnidir. Tablo adında da nokta olabildiği için her bölünme denenir;
 *  modelde karşılığı olmayan deneme sessizce atlanır. */
function queryRefs(projections, ctx, rep) {
  Object.values(projections).flat().forEach(p => {
    const q = p && typeof p.queryRef === 'string' ? p.queryRef.replace(/^\w+\((.*)\)$/s, '$1') : ''; let i = -1;
    while ((i = q.indexOf('.', i + 1)) > 0) ['measure', 'column'].forEach(type => rep.refs.push({ type, table: q.slice(0, i), name: q.slice(i + 1), kind: 'field', page: ctx.page, state: ctx.state, visual: ctx.visual, report: rep.name, ...(ctx.sec ? { sec: ctx.sec } : {}), soft: true }));
  });
}
/** Eski rapor biçimi: PBIT/PBIX içindeki Report/Layout ve PBIP'de X.Report/report.json */
export function readLegacyReport(json, name, themes = []) {
  const rep = newReport(name), links = [], hidden = new Set(), root = { page: null, state: 'normal', visual: null, kind: null };
  walk(embedded(json.filters, rep, `${name} › filters`), { ...root, kind: 'filter', visual: { type: 'reportFilter' } }, rep, {});
  walk(embedded(json.config, rep, `${name} › config`), root, rep, {});
  rep.filters.report = filterList(json.filters);
  rep.custom = (json.publicCustomVisuals || []).filter(x => typeof x === 'string');
  const kok = typeof json.config === 'string' ? tryParse(json.config) : json.config, secs = json.sections || [], at = s => (typeof s.ordinal === 'number' ? s.ordinal : secs.indexOf(s));
  rep.pageOrder = [...secs].sort((a, b) => at(a) - at(b)).map(s => s.displayName || s.name);
  const acik = kok && Number.isInteger(kok.activeSectionIndex) ? [...secs].sort((a, b) => at(a) - at(b))[kok.activeSectionIndex] : null; if (acik) rep.nav.active = acik.name;
  secs.forEach(sec => {
    rep.pages++;
    const page = sec.displayName || sec.name, cfg = embedded(sec.config, rep, page) || {}, state = pageStateOf(cfg, sec), pc = { page, state, visual: null, kind: null, sec: sec.name, links };
    rep.filters.pages.push({ page, sec: sec.name, filters: filterList(sec.filters), off: offPairs(cfg.relationships) }); rep.nav.secs.set(sec.name, { name: page, hid: isHid(cfg) }); if (state === 'hidden') hidden.add(sec.name); popup(rep, page, state, cfg); sayfaBilgi(rep, page, sec, isHid(cfg) || state !== 'normal'); lookPage(rep, page, cfg.objects, isHid(cfg) || state !== 'normal');
    walk(embedded(sec.filters, rep, `${page} › filters`), { ...pc, kind: 'filter', visual: { type: 'pageFilter' } }, rep, {}); walk(cfg, pc, rep, {}); walk(sec.pageBinding, { ...pc, kind: 'filter' }, rep, {});
    (sec.visualContainers || []).forEach(v => {
      const at = `${page} › #${(sec.visualContainers || []).indexOf(v) + 1}`, vc0 = embedded(v.config, rep, at);
      const vc = vc0 || {}, sv = vc.singleVisual || (vc.singleVisualGroup ? { visualType: 'group' } : {}), visual = visualInfo(sv.visualType, sv.vcObjects, vc.name), c = { ...pc, visual }; if (vc.name) { rep.nav.names.add(vc.name); rep.filters.visuals.push({ id: String(vc.name), page, sec: sec.name, filters: filterList(v.filters), slicer: slicerPick(sv.objects) }); } const n0 = rep.refs.length;
      if (!vc.singleVisualGroup && !vc.parentGroupName) offPage(rep, page, sec.width, sec.height, v, visual);
      { const g = vc.singleVisualGroup; lookVisual(rep, page, visual, vc.name || at, vc.parentGroupName, { ...(((vc.layouts || [])[0] || {}).position || {}), ...v }, (sv.display && sv.display.mode === 'hidden') || (!!g && g.isHidden === true), g ? g.objects : sv.objects, g ? g.objects : sv.vcObjects); }
      if (!vc.singleVisualGroup) { countVisual(rep, page, sv.visualType, sv.display && sv.display.mode === 'hidden'); searched(rep, page, visual, sv); pickedIn(rep, page, visual, sv); noData(rep, page, visual, sv); noteAlt(rep, page, sv.visualType, sv.vcObjects); gorselSinir(rep, page, visual, sv.projections, tryParse(v.filters) || v.filters, [sv.objects, sv.vcObjects]); } // grup bir görsel değil, içindekileri toplayan çerçevedir
      if (sv.projections && !sv.prototypeQuery) queryRefs(sv.projections, c, rep);
      walk(vc, c, rep, {}); walk(embedded(v.filters, rep, `${at} › filters`), { ...c, kind: 'filter' }, rep, {}); walk(embedded(v.query, rep, `${at} › query`), c, rep, {}); walk(embedded(v.dataTransforms, rep, `${at} › dataTransforms`), c, rep, {}); if (!sv.projections || !Object.values(sv.projections).some(x => x && x.length)) bare(rep, page, visual, n0); { const g = vc.singleVisualGroup, gizli = (sv.display && sv.display.mode === 'hidden') || (g && g.isHidden === true); if (g) rep.nav.groups.set(vc.name, { up: vc.parentGroupName, hid: gizli === true }); else if (!DECOR.test(sv.visualType || '') && rep.refs.length > n0 && (gizli || vc.parentGroupName)) hideNote(rep, page, visual, vc.name, gizli ? null : vc.parentGroupName); }
    });
  });
  // Detaya inme (drillthrough) ve araç ipucu parametreleri: alan çoğunlukla sayfa süzgecinde de yazar; yalnız burada geçen de kullanılıyordur
  (Array.isArray(json.pods) ? json.pods : []).forEach(p => {
    if (!p) return;
    const sec = secs.find(x => x.name === p.boundSection), page = sec ? sec.displayName || sec.name : null, tmp = newReport(name);
    walk(embedded(p.parameters, rep, `${page || name} › parameters`), { page, state: sec ? pageStateOf(tryParse(sec.config) || {}, sec) : 'normal', visual: { type: 'pageFilter' }, kind: 'filter' }, tmp, {});
    tmp.unread.forEach(x => unreadable(rep, x));
    rep.refs.push(...tmp.refs.filter(x => !rep.refs.some(y => y.type === x.type && y.name === x.name && y.table === x.table)));
  });
  lookDone(rep, kok && kok.themeCollection, themes); navProblems(rep); reachPages(rep, links, hidden);
  return rep;
}
/** Çeviri dosyasından yalnız ad ve "çeviri var mı" bilgisi gerekir; dil modeli (linguisticMetadata) megabaytlarca olabilir */
const cultureHead = t => { const ad = /^(?:cultureInfo|culture)\s+(.+)$/m.exec(t), c = /^\s*(?:translations?|translated\w+|caption)\b.*$/m.exec(t); return ad ? `cultureInfo ${ad[1].trim()}\n${c ? '\n\ttranslations\n' : ''}` : ''; }; // ilk TMDL önizlemesi "culture en-US" yazardı
/** Yeni rapor biçimi (PBIR): definition/pages/<sayfa>/visuals/<görsel>/visual.json
 *  readPbirTexts eşzamanlıdır ve metin alır: Sorgu Haritası aynı işlevi kendi (eşzamanlı) taramasında kullanır.
 *  Sayfa bir alt klasörde de olabilir (pages/<sayfa>/<alt>/page.json); görsel kendi klasörünün sayfasına bağlanır. */
const PBIR_FILE = /(\/pages\/.+\/page\.json|\/pages\/pages\.json|\/visuals\/[^/]+\/(?:visual|mobile)\.json|\/bookmarks\/[^/]+\.bookmark\.json|(^|\/)definition\/report\.json|(^|\/)reportextensions\.json)$/;
export function readPbirTexts(files, name, themes = []) {
  const rep = newReport(name), pages = {}, links = [], hidden = new Set(), lp = f => f.path.toLowerCase();
  const get = f => { try { return parseJson(f.text); } catch (err) { unreadable(rep, f.path); return null; } };
  for (const f of files.filter(f => /\/pages\/.+\/page\.json$/.test('/' + lp(f)))) {
    const j = get(f); if (!j) continue; rep.pages++;
    const dir = f.path.replace(/page\.json$/i, '').toLowerCase(), st = pageStateOf(j, null);
    const sec = j.name || dir.split('/').filter(Boolean).pop();
    pages[dir] = { name: j.displayName || j.name, state: st, sec, w: j.width, h: j.height }; rep.filters.pages.push({ page: j.displayName || j.name, sec, filters: filterList(j.filterConfig && j.filterConfig.filters), off: offPairs(j.visualInteractions) }); rep.nav.secs.set(sec, { name: j.displayName || j.name, hid: isHid(j) }); if (st === 'hidden') hidden.add(sec); popup(rep, j.displayName || j.name, st, j); sayfaBilgi(rep, j.displayName || j.name, j, isHid(j) || st !== 'normal'); lookPage(rep, j.displayName || j.name, j.objects, isHid(j) || st !== 'normal');
    const pc = { page: j.displayName || j.name, state: st, visual: null, kind: null, sec, links };
    walk(j.filterConfig, { ...pc, kind: 'filter', visual: { type: 'pageFilter' } }, rep, {}); walk(j.objects, pc, rep, {}); walk(j.visualInteractions, pc, rep, {}); walk(j.pageBinding, { ...pc, kind: 'filter' }, rep, {});
  }
  // Raporun sayfa sırası klasör adında değil pages.json'dadır; orada geçmeyen sayfa sona kalır
  const idx = files.find(f => /\/pages\/pages\.json$/.test('/' + lp(f))), sira = (idx && get(idx)) || {}, order = sira.pageOrder || [], rank = p => { const i = order.indexOf(p.sec); return i < 0 ? order.length : i; };
  rep.pageOrder = Object.values(pages).sort((a, b) => rank(a) - rank(b)).map(p => p.name);
  for (const f of files.filter(f => /\/visuals\/[^/]+\/visual\.json$/.test('/' + lp(f)))) {
    const j = get(f); if (!j) continue; if (j.name) rep.nav.names.add(j.name);
    const pdir = f.path.replace(/visuals\/[^/]+\/visual\.json$/i, '').toLowerCase(), p = pages[pdir] || { name: '?', state: 'normal' }, v = j.visual || {}; if (j.name) rep.filters.visuals.push({ id: String(j.name), page: p.name, sec: p.sec, filters: filterList(j.filterConfig && j.filterConfig.filters), slicer: slicerPick(v.objects) });
    const visual = visualInfo(v.visualType || (j.visualGroup ? 'group' : ''), v.visualContainerObjects, j.name); if (!j.visualGroup) { countVisual(rep, p.name, v.visualType, j.isHidden === true); searched(rep, p.name, visual, v); pickedIn(rep, p.name, visual, v); noData(rep, p.name, visual, v); noteAlt(rep, p.name, v.visualType, v.visualContainerObjects); gorselSinir(rep, p.name, visual, v.query && v.query.queryState, j.filterConfig && j.filterConfig.filters, [v.objects, v.visualContainerObjects]); }
    lookVisual(rep, p.name, visual, j.name, j.parentGroupName, j.position, j.isHidden === true, j.visualGroup ? j.visualGroup.objects : v.objects, j.visualGroup ? j.visualGroup.objects : v.visualContainerObjects);
    const ctx = { page: p.name, state: p.state, visual, kind: null, sec: p.sec, links };
    if (!j.visualGroup && !j.parentGroupName && j.position) offPage(rep, p.name, p.w, p.h, j.position, visual);
    if (j.visualGroup) rep.nav.groups.set(j.name, { up: j.parentGroupName, hid: j.isHidden === true });
    const n0 = rep.refs.length; walk(j, ctx, rep, {}); bare(rep, p.name, visual, n0); if (!j.visualGroup && !DECOR.test(v.visualType || '') && rep.refs.length > n0 && (j.isHidden === true || j.parentGroupName)) hideNote(rep, p.name, visual, j.name, j.isHidden === true ? null : j.parentGroupName);
    // Telefon düzeni kendi biçimlendirmesini ayrı dosyada tutar (renk, başlık bir ölçüye bağlı olabilir)
    const mob = files.find(x => lp(x) === lp(f).replace(/visual\.json$/, 'mobile.json')), mj = mob && get(mob);
    if (mj) walk(mj, ctx, rep, {});
  }
  for (const f of files.filter(f => /\/bookmarks\/[^/]+\.bookmark\.json$/.test('/' + lp(f)))) {
    const j = get(f); if (!j) continue; noteBookmark(rep, j);
    walk(j.explorationState || j, { page: null, state: 'normal', visual: j.displayName || j.name || '', kind: 'bookmark', locked: true }, rep, {});
  }
  const main = files.find(f => /(^|\/)definition\/report\.json$/.test(lp(f))); let tema = null;
  if (main) { const j = get(main); if (j) { rep.filters.report = filterList(j.filterConfig && j.filterConfig.filters); tema = j.themeCollection; rep.custom = (j.publicCustomVisuals || []).filter(x => typeof x === 'string'); walk(j.filterConfig, { page: null, state: 'normal', visual: { type: 'reportFilter' }, kind: 'filter' }, rep, {}); walk(j.objects, { page: null, state: 'normal', visual: null, kind: 'format' }, rep, {}); } }
  const ext = files.find(f => /(^|\/)reportextensions\.json$/.test(lp(f)));
  if (ext) { const j = get(ext); if (j) readExtensions(j, rep); }
  rep.nav.active = sira.activePageName || null; lookDone(rep, tema, themes); navProblems(rep);
  reachPages(rep, links, hidden);
  return rep;
}
/** Tema dosyaları (StaticResources): yalnız yazı karşıtlığı için. Okunamayan tema bulgu üretmez, hata da değildir. */
const THEME_FILE = /(^|\/)staticresources\/(?:sharedresources\/basethemes|registeredresources)\/[^/]+\.json$/i;
async function readThemes(entries) { const out = []; for (const e of entries.filter(e => THEME_FILE.test(e.path))) { try { const json = parseJson(decode(await e.read())); if (json && typeof json === 'object') out.push({ path: e.path, json }); } catch { /* tema bilinmiyor sayılır */ } } return out; }
export async function readPbir(entries, name, themes = []) {
  const files = [];
  const lost = [];
  for (const e of entries.filter(e => PBIR_FILE.test('/' + e.path.toLowerCase()))) { try { files.push({ path: e.path, text: decode(await e.read()) }); } catch (err) { lost.push(e.path); } }
  const rep = readPbirTexts(files, name, themes); lost.forEach(x => unreadable(rep, x));
  return rep;
}

/* ---------------------------------------------------------------- Dosya grupları */

const SKIP_DIR = /(^|\/)(\.pbi|\.git|node_modules|staticresources|cultures|perspectives|tmdlscripts|diagramlayout)(\/|$)/i;
/** Perspektif ve çeviri dosyaları: öğe kullanmazlar ama hazır kural dosyası (Best Practice Analyzer) bunlara bakar. Okunmayınca kural "temiz" görünüyordu (1 Ocak 2027). */
const YAN_TMDL = /(^|\/)definition\/(?:perspectives|cultures)\/[^/]+\.tmdl$/i;
const MODEL_ROOT = /^(.*?)([^/]+\.(?:semanticmodel|dataset))\//i;
const REPORT_ROOT = /^(.*?)([^/]+\.report)\//i;
const stem = s => s.replace(/\.(semanticmodel|dataset|report|pbix|pbit|pbip|zip|bim)$/i, '');

/** Copilot/VerifiedAnswers altındaki görsel tanımları. Okunamayan dosya "kullanılmıyor" dedirtmez: modelin okunmayan parçası sayılır. */
async function readCopilot(model, key, es) {
  const dir = (key ? key + '/' : '') + 'copilot/verifiedanswers/', files = [];
  for (const e of es.filter(e => e.path.toLowerCase().startsWith(dir) && /\.json$/i.test(e.path))) { let text = null; try { text = decode(await e.read()); } catch (err) { text = null; } files.push({ rest: e.path.slice(dir.length), path: e.path.slice(key ? key.length + 1 : 0), text }); }
  copilotFromTexts(model, files);
}
/** Metni elde olan dosyalardan aynı okuma (Sorgu Haritası da bunu kullanır). files: [{ rest: 'verifiedanswers' altındaki yol, path, text | null }] */
export function copilotFromTexts(model, files) {
  const byAnswer = new Map(); model.copilot = []; model.unread = model.unread || [];
  for (const f of files) {
    const rest = f.rest.split('/'), id = rest.length > 2 ? rest[1] : rest[0];
    let j = null; try { j = parseJson(f.text); } catch (err) { j = null; } if (f.text == null || j == null) { model.unread.push(f.path); continue; }
    if (!byAnswer.has(id)) byAnswer.set(id, { name: '', reps: [] });
    const a = byAnswer.get(id), rep = newReport('Copilot'); walk(j, { page: null, state: 'normal', visual: null, kind: null }, rep, {}); a.reps.push(rep);
    if (!a.name && j && typeof j === 'object') a.name = [j.displayName, j.name, Array.isArray(j.triggers) && (typeof j.triggers[0] === 'string' ? j.triggers[0] : null)].find(x => typeof x === 'string' && x.trim()) || '';
    if (rep.unread.length) model.unread.push(f.path);
  }
  byAnswer.forEach((a, id) => { const refs = a.reps.flatMap(r => r.refs); if (refs.length) model.copilot.push({ name: a.name || id, refs }); });
}

/**
 * Bir dosya grubunu (bir ZIP ya da bir klasör) okur.
 * Dönen yapı: { label, models:[{key,label,model}], reports:[rapor + modelRef], notes:[], binaryModel, live }
 * Bir klasörde birden çok model ve rapor olabilir; raporun hangi modele bağlı olduğu
 * definition.pbir içindeki datasetReference.byPath'ten okunur.
 */
export async function extractGroup(g) {
  const res = { label: g.label, kind: g.kind || 'folder', models: [], reports: [], lostReports: [], notes: [], binaryModel: false, live: false, source: g, settings: [] };
  const es = g.entries.filter(e => !SKIP_DIR.test(e.path) || YAN_TMDL.test(e.path));
  const base = e => e.path.split('/').pop().toLowerCase();
  for (const e of es.filter(e => base(e) === 'measure-sieve.json')) { try { const text = decode(await e.read()), dir = e.path.slice(0, -base(e).length), files = []; for (const n of ruleFileNames(text)) { const k = es.find(x => norm(x.path) === norm(dir + n)); files.push({ name: n, text: k ? decode(await k.read()) : null }); } res.settings.push({ name: e.path, text, files }); } catch { res.settings.push({ name: e.path, text: '' }); } }   // ekip ayarları (settings.js)
  res.binaryModel = es.some(e => base(e) === 'datamodel');
  res.live = es.some(e => base(e) === 'connections');

  // Modeller: önce .SemanticModel klasörlerine göre grupla
  const roots = new Map();
  es.forEach(e => {
    const m = MODEL_ROOT.exec(e.path); const key = m ? (m[1] + m[2]).toLowerCase() : '';
    const isModelFile = base(e) === 'datamodelschema' || /\.bim$/i.test(e.path) || /\.tmdl$/i.test(e.path) || (base(e) === 'datamodel' && !m);
    if (!isModelFile) return;
    if (!m && REPORT_ROOT.test(e.path)) return;
    if (!roots.has(key)) roots.set(key, { key, label: m ? stem(m[2]) : stem(g.label), files: [] });
    roots.get(key).files.push(e);
  });
  for (const r of roots.values()) {
    try {
      const dms = r.files.find(e => base(e) === 'datamodelschema') || r.files.find(e => /\.bim$/i.test(e.path));
      let model = null, format = null;
      const pbixModel = r.files.find(e => base(e) === 'datamodel');
      if (dms) { const text = decode(await dms.read()); res.lastText = text.slice(-64); model = modelFromBim(parseJson(text)); format = base(dms) === 'datamodelschema' ? 'pbit' : 'bim'; }
      else if (pbixModel) {
        // PBIX: sıkıştırılmış modeli aç (pbix.js). Olmazsa yalnızca rapor tarafıyla devam edilir.
        try { model = modelFromPbix(await pbixModel.read()); res.pbixModel = true; format = 'pbix'; }
        catch (err) { res.unreadableModel = true; res.notes.push({ code: 'pbixModelFailed', args: { name: g.label, why: String(err && err.message || err) } }); continue; }
      }
      else { const files = []; for (const e of r.files.filter(e => /\.tmdl$/i.test(e.path))) { const text = decode(await e.read()); files.push({ path: e.path, yan: YAN_TMDL.test(e.path), text: YAN_TMDL.test(e.path) && /(^|\/)cultures\//i.test(e.path) ? cultureHead(text) : text }); } model = modelFromTmdl(files); format = 'tmdl'; }
      if (model && model.tables.length) await readCopilot(model, r.key, es);
      if (model && model.tables.length) res.models.push({ key: r.key, label: r.label, model, format, files: r.files });
      else { res.unreadableModel = true; res.notes.push({ code: 'emptyModel', err: true, args: { name: r.label } }); }
    } catch (err) {
      const bim = r.files.find(e => base(e) === 'datamodelschema') || r.files.find(e => /\.bim$/i.test(e.path)), why = String(err && err.message || err);
      // JSON hatası ile "model yok" karışmasın: dosya adı ve ne olduğu söylenir (yarıda kesilmiş dosya en sık nedendir)
      const code = !(err instanceof SyntaxError) || !bim ? 'modelUnreadable' : /end of (?:JSON )?input|unterminated|after property (?:name|value)|after array element/i.test(why) && !/[}\]]\s*$/.test(res.lastText || '') ? 'modelCut' : 'modelJson';
      res.unreadableModel = true;
      res.notes.push({ code, err: true, args: { name: code === 'modelUnreadable' || /datamodelschema$/i.test(bim.path) ? (bim ? g.label : r.label) : bim.path.split('/').pop() } });
    }
  }

  // Raporlar
  // Adı ne olursa olsun kökteki .json dosyasına içeriğinden bakılır: "sections" varsa eski biçim rapordur; yoksa atlandığı söylenir
  const temalar = await readThemes(g.entries), temaOf = root => temalar.filter(x => x.path.toLowerCase().startsWith(root.toLowerCase()));
  const known = /^(report|layout|version|page|pages|visual|mobile|bookmarks|reportextensions|definition|diagramlayout|.*\.bookmark|localsettings|editorsettings|metadata|settings|measure-sieve)(\.json)?$/i, otherReports = [];
  for (const e of es.filter(e => !e.path.includes('/') && /\.json$/i.test(e.path) && !known.test(e.path) && !/^\[/.test(e.path))) {
    let j = null, s = ''; try { s = decode(await e.read()); j = parseJson(s); } catch (err) { /* aşağıda bildirilir */ }
    if ((j && Array.isArray(j.sections)) || (!j && /"sections"\s*:/.test(s))) otherReports.push(e); // bozuk ama rapor olduğu belli dosya da aşağıda "okunamadı" sayılır
    else res.notes.push({ code: 'ignoredFile', args: { name: e.path } });
  }
  const reportRootOf = p => { const m = REPORT_ROOT.exec(p); return m ? m[1] + m[2] : ''; };
  const bindingOf = async root => {
    const pbir = es.find(e => e.path.toLowerCase() === (root + '/definition.pbir').toLowerCase());
    if (!pbir) return root ? null : (res.models.length === 1 ? res.models[0].key : null);
    try {
      const j = parseJson(decode(await pbir.read())), bp = j.datasetReference && j.datasetReference.byPath && j.datasetReference.byPath.path;
      if (!bp) return null;
      // byPath, rapor klasörüne göredir: "X.Report" + "/../Model.SemanticModel" → "Model.SemanticModel"
      const parts = (root + '/' + bp.replace(/\\/g, '/')).split('/'), stack = [];
      parts.forEach(p => { if (p === '..') stack.pop(); else if (p && p !== '.') stack.push(p); });
      return stack.join('/').toLowerCase();
    } catch (e) { brokenBinding.add(root); return null; }
  };
  const brokenBinding = new Set();
  const legacy = es.filter(e => base(e) === 'layout' || (base(e) === 'report.json' && !/(^|\/)definition\//i.test(e.path))).concat(otherReports);
  // Tümden okunamayan rapor: hangi modele bağlıysa orada neyin kullanıldığı bilinmez (olcu-elegi-4-02); buildProjects modele bağlar
  const hasPages = root => es.some(e => e.path.toLowerCase().startsWith((root + '/definition/pages/').toLowerCase()));
  const lose = async (p, root) => {
    const note = { code: 'reportUnreadable', err: true, args: { name: p } }, modelRef = await bindingOf(root);
    res.notes.push(note); res.lostReports.push({ name: p, modelRef, note });
  };
  for (const e of legacy) {
    try {
      const j = parseJson(decode(await e.read())), root = reportRootOf(e.path); if (!j.sections) { if (root && !hasPages(root)) await lose(e.path, root); continue; }
      const rep = readLegacyReport(j, root ? stem(root.split('/').pop()) : stem(otherReports.includes(e) ? e.path : g.label), temaOf(root));
      rep.modelRef = await bindingOf(root); if (brokenBinding.has(root)) rep.bindingUnread = root + '/definition.pbir'; res.reports.push(rep);
    } catch (err) { await lose(e.path, reportRootOf(e.path)); }
  }
  const pbirRoots = new Set();
  es.forEach(e => { const m = /^(.*?)definition\/pages\//i.exec(e.path); if (m) pbirRoots.add(m[1]); });
  for (const r of pbirRoots) {
    const sub = es.filter(e => e.path.startsWith(r) && !MODEL_ROOT.test(e.path.slice(r.length)));
    const root = r.replace(/\/$/, ''), rep = await readPbir(sub, root ? stem(root.split('/').pop()) : stem(g.label), temaOf(r));
    rep.modelRef = await bindingOf(REPORT_ROOT.test(r) ? root : ''); if (brokenBinding.has(root)) rep.bindingUnread = root + '/definition.pbir';
    if (rep.modelRef == null && !REPORT_ROOT.test(r) && res.models.length === 1) rep.modelRef = res.models[0].key;
    res.reports.push(rep);
  }
  return res;
}

/**
 * Okunan grupları "projelere" böler: her model bir proje, ona bağlı raporlarla birlikte.
 * Bağlantısı çözülemeyen raporlar, tek model varsa ona bağlanır; yoksa ayrı bir "yalnız rapor" projesi olur.
 */
export function buildProjects(extractions) {
  const models = [], reports = [], notes = [], lost = [];
  extractions.forEach((x, gi) => {
    notes.push(...x.notes);
    x.models.forEach(m => models.push({ id: gi + '|' + m.key, key: m.key, label: m.label, model: m.model, format: m.format, files: m.files, group: x }));
    x.reports.forEach(r => reports.push({ rep: r, modelId: r.modelRef != null && x.models.some(m => m.key === r.modelRef) ? gi + '|' + r.modelRef : null, group: x }));
    (x.lostReports || []).forEach(l => lost.push({ ...l, group: x, modelId: l.modelRef != null && x.models.some(m => m.key === l.modelRef) ? gi + '|' + l.modelRef : null }));
  });
  // source: temizlenmiş kopya üretmek için modelin hangi dosyalardan okunduğu
  const projects = models.map(m => ({ id: m.id, label: m.label, model: m.model, reports: [], notes: [], binary: false, live: false, source: { format: m.format, key: m.key, files: m.files, group: m.group.source } }));
  const loose = [];
  // Kendi modeli olan ama modeli okunamayan dosyanın raporu başka modele bağlanmaz: sayı ve "kullanılıyor" kararı yanlış olurdu
  const own = reports.filter(r => !r.modelId && r.group.unreadableModel && !r.group.models.length);
  reports.forEach(r => {
    if (own.includes(r)) return;
    const p = r.modelId && projects.find(x => x.id === r.modelId);
    if (p) p.reports.push(r.rep); else loose.push(r);
  });
  if (loose.length) {
    if (projects.length === 1) {
      projects[0].reports.push(...loose.map(r => r.rep));
      // Ayrı dosyadan gelen raporlar: temizlenmiş kopya doğrulanırken yeniden bu raporlarla taranır
      projects[0].source.extraReports = loose.filter(r => r.group !== models[0].group).map(r => r.rep);
      if (loose.some(r => r.group !== models[0].group)) projects[0].notes.push({ code: 'assumedBinding', args: { model: projects[0].label, reports: loose.map(r => r.rep.name) } });
    } else {
      const lp = { id: 'loose', label: loose.map(r => r.rep.name).join(', '), model: null, reports: loose.map(r => r.rep), notes: [], binary: loose.some(r => r.group.binaryModel), live: loose.some(r => r.group.live) };
      if (projects.length > 1) lp.notes.push({ code: 'unboundReports', args: { reports: loose.map(r => r.rep.name) } });
      projects.push(lp);
    }
  }
  [...new Set(own.map(r => r.group))].forEach(g => {
    const rs = own.filter(r => r.group === g).map(r => r.rep);
    projects.push({ id: 'own|' + g.label, label: stem(g.label), model: null, reports: rs, notes: [], binary: !!g.binaryModel, live: false });
    if (models.length) projects.filter(p => p.model).forEach(p => p.notes.push({ code: 'ownModel', args: { name: g.label } }));
  });
  // Tümden okunamayan rapor bağlı olduğu modeli "tam okunamadı" yapar. Bağı bilinmiyorsa (bağlantı dosyası yok ya da bozuk, ayrı dosya) her modelin raporu olabilir.
  // Yüklü olmayan bir modele bağlıysa ya da kendi modeli de okunamadıysa başka modeli etkilemez. Notu projeye taşınır, iki kez yazılmaz.
  const withModel = projects.filter(p => p.model), block = (p, name) => { (p.lost = p.lost || []).push(name); };
  lost.forEach(l => {
    if (!l.modelId && l.group.unreadableModel && !l.group.models.length) return;
    const to = l.modelId ? withModel.filter(p => p.id === l.modelId) : withModel.length === 1 || l.modelRef == null ? withModel : [];
    to.forEach(p => block(p, l.name)); if (to.length && l.note) notes.splice(notes.indexOf(l.note), 1);
  });
  // Bağlantı dosyası bozuk rapor hangi modelinse bilinmez: birden çok model varken hepsi için sonuç eksiktir
  if (withModel.length > 1) reports.filter(r => !r.modelId && r.rep.bindingUnread).forEach(r => withModel.filter(p => models.some(m => m.id === p.id && m.group === r.group)).forEach(p => block(p, r.rep.bindingUnread)));
  return { projects, notes };
}
/** Açılamayan dosya (kesik PBIX, korumalı PBIT …): kullanıcı onu modelin raporu diye verdi, içi bilinmiyor. */
export const lostFile = (label, code) => ({ label, kind: 'zip', models: [], reports: [], lostReports: [{ name: label, modelRef: null }], notes: [{ code, err: true, args: { name: label } }], binaryModel: false, live: false, source: null });

/** Az önce yüklenen dosyaların (fresh) projesi: önce modelli ve raporlu, sonra modelli olan. Yoksa -1. */
export function newestProject(projects, fresh) {
  const reps = new Set(fresh.flatMap(x => x.reports)), mine = projects.filter(p => fresh.some(x => p.source && p.source.group === x.source) || p.reports.some(r => reps.has(r)));
  return projects.indexOf(mine.find(p => p.model && p.reports.length) || mine.find(p => p.model) || mine[0]);
}
/** Klasörsüz seçilen dosyalarda gerçekten kaybolan parça var mı? model.bim + report.json gibi desteklenen seçimde uyarı çıkmaz. */
export const flatPartsLost = (names, hasReport) => !hasReport || names.some(n => /^(visual|page|pages|mobile|bookmarks|reportExtensions)\.json$|\.bookmark\.json$/i.test(n));

/* ---------------------------------------------------------------- Analiz */

/** Öğeyi korur ama tabloyu tek başına "kullanılıyor" yapmaz: tablo silinirse bunlar da onunla gider. */
const SOFT_STRUCT = new Set(['relationship', 'key', 'calendar', 'refresh', 'mquery']);
const COLUMN_SET_FN = /\b(?:DISTINCT|VALUES|UNION|INTERSECT|EXCEPT|NATURALINNERJOIN|NATURALLEFTOUTERJOIN|TREATAS)\s*\((?:[^()]*,)?\s*$/i;
const INTERVAL = /^(?:DAY|WEEK|MONTH|QUARTER|YEAR|HOUR|MINUTE|SECOND)$/i;
const DAX_WORD = /^(?:RETURN|IN|NOT|AND|OR|VAR|ASC|DESC|TRUE|FALSE|ORDER|BY|DEFINE|MEASURE)$/i;

/** Başka sorguların Power Query'de kullandığı tablolar ve sütunlar (birleştirme, genişletme, artımlı yenileme). */
function powerQueryUse(model, tables, nodes, mark) {
  const qs = []; // { name, table|null, refs, words }
  tables.forEach(t => {
    (t.queries || []).forEach(q => qs.push({ name: t.name, table: t, ...scanM(q.expr) }));
    if (t.refresh) {
      const r = scanM(t.refresh), hit = new Set([...r.words].map(norm));
      t.nodes.map(i => nodes[i]).filter(n => n.kind === 'column' && !n.calculated && (hit.has(norm(n.source)) || hit.has(norm(n.name)))).forEach(n => mark(n, 'refresh', t.name));
    }
  });
  (model.expressions || []).forEach(e => qs.push({ name: e.name, table: null, ...scanM(e.expr) }));
  const users = name => qs.filter(q => q.refs.has(name) && q.name !== name);
  tables.forEach(a => {
    if (!(a.queries || []).length && !(a.parts || []).length) return;
    const seen = new Set(), todo = [a.name]; let first = true;
    while (todo.length) {
      const name = todo.pop();
      users(name).forEach(q => {
        if (first) { if (q.table) { if (q.table !== a) { a.mUsedBy.add(q.table.id); q.table.mUses.add(a.id); } } else a.mUsedByExprs.add(q.name); }
        if (seen.has(q)) return; seen.add(q); todo.push(q.name);
      });
      first = false;
    }
    if (!seen.size) return;
    const cols = a.nodes.map(i => nodes[i]).filter(n => n.kind === 'column' && !n.calculated);
    seen.forEach(q => {
      if (q.table === a) return;
      const words = new Set([...q.words].map(norm));
      if (q.table) q.table.nodes.forEach(i => { const c = nodes[i]; if (c.kind === 'column' && !c.calculated) words.add(norm(c.source || c.name)); });
      // Tek sütunlu tablo: sütun çıkınca geriye hiçbir şey kalmaz. Sorgu tek değer de döndürebilir (if BayrakSorgusu then …); o zaman üretilen
      // Table.RemoveColumns adımı onu kullanan bütün sorguları bozar.
      cols.forEach(n => { if (cols.length === 1 || words.has(norm(n.source)) || words.has(norm(n.name))) mark(n, 'mquery', q.name); });
    });
  });
}

const CALL = /([\p{L}_][\p{L}\p{N}_.]*)\s*\(/gu;
const ROW_ITER = /^(?:FILTER|ADDCOLUMNS|SELECTCOLUMNS|GENERATE|GENERATEALL|TOPN|RANKX|CONCATENATEX|(?:SUM|AVERAGE|MIN|MAX|COUNT|COUNTA|PRODUCT|MEDIAN|GEOMEAN|XIRR|XNPV|STDEV|VAR|PERCENTILE)X?(?:\.(?:S|P|INC|EXC))?X?)$/i;
/** Parantezin içi, en üst düzey virgüllerden bölünmüş. from: açılış parantezinden sonraki yer. */
function callArgs(s, from) {
  const args = []; let depth = 0, start = from;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '{') depth++;
    else if (c === '}' || (c === ')' && depth)) depth--;
    else if (c === ')') { args.push(s.slice(start, i)); return { args, end: i + 1 }; }
    else if (c === ',' && !depth) { args.push(s.slice(start, i)); start = i + 1; }
  }
  args.push(s.slice(start)); return { args, end: s.length };
}
/**
 * Satır kimliği (bağlam geçişi): bir ölçü ya da CALCULATE satır satır çağrılırsa motor o satırı tablonun BÜTÜN sütunlarının değeriyle
 * tanır. Anahtarı olmayan tabloda bir sütun silinince iki satır birbirinin aynı olabilir; ikisi de toplamı iki kez sayar ve rakam sessizce
 * değişir. Dönüş: satırları böyle gezilen tabloların kimlikleri.
 *   own      formül hesaplanmış sütunsa kendi tablosu (satır satır çalışır)
 *   tableId  ad → tablo kimlikleri; touches(başvuru, kimlik) → o başvurunun sonucu tablonun süzgecine bağlı mı
 * ALL(T), ALLEXCEPT(T, …), REMOVEFILTERS(T) ve FILTER(T, …) satırdan gelen süzgecin yerine geçer; o çağrı sayılmaz. VAR'da saklanan tablo izlenmez.
 */
function rowContexts(expr, own, tableId, touches) {
  const refs = [], tbls = [];
  const s = tokenizeDax(expr).map(k => (k.t === 'ref' ? `\uE000${refs.push(k) - 1}\uE001` : k.t === 'table' ? `\uE002${tbls.push(k.table) - 1}\uE001` : k.t === 'text' ? k.v : ' ')).join('');
  const idOf = a => { const m = /^\s*(?:\uE002(\d+)\uE001|([\p{L}_][\p{L}\p{N}_]*))\s*$/u.exec(a || ''); return m ? tableId(m[1] ? tbls[+m[1]] : m[2]) : []; };
  const hits = (t, id, any) => [...t.matchAll(/\uE000(\d+)\uE001/g)].some(m => touches(refs[+m[1]], id, any));
  const source = a => { // bir tablo ifadesinin gezdiği tablo: T, FILTER(T, …), ALL(T) …
    const m = /^\s*(FILTER|CALCULATETABLE|KEEPFILTERS|ALL|ALLSELECTED|ALLNOBLANKROW|RELATEDTABLE|TOPN)\s*\(/i.exec(a || ''); if (!m) return idOf(a);
    return source(callArgs(a, m[0].length).args[/^TOPN$/i.test(m[1]) ? 1 : 0]);
  };
  const names = (t, id) => [...t.matchAll(/\uE002\d+\uE001|[\p{L}_][\p{L}\p{N}_]*(?!\s*\()/gu)].some(m => idOf(m[0]).includes(id));
  // Bu süzgeç satırdan gelenin yerine geçer: ALL(), ALL(T), ALLEXCEPT(T, …), REMOVEFILTERS(T) ya da bütün tabloyu veren FILTER(T, …)
  const clears = (a, id) => { const m = /^\s*(ALL|ALLNOBLANKROW|ALLEXCEPT|REMOVEFILTERS)\s*\(/i.exec(a), f = m && callArgs(a, m[0].length).args[0]; return m ? !f.trim() || idOf(f).includes(id) : !/^\s*KEEPFILTERS\b/i.test(a) && source(a).includes(id); };
  const moves = (t, id) => {
    let rest = '', at = 0;
    for (const m of t.matchAll(/\bCALCULATE(?:TABLE)?\s*\(/gi)) {
      if (m.index < at) continue;
      const { args, end } = callArgs(t, m.index + m[0].length);
      rest += t.slice(at, m.index) + ' ' + args.slice(1).join(' ') + ' '; at = end; // süzgeçler geçişten önce, satırın kendi bağlamında hesaplanır
      if (!args.slice(1).some(a => clears(a, id)) && (hits(args[0], id, true) || names(args[0], id))) return true;
    }
    return hits(rest + t.slice(at), id, false);
  };
  const out = new Set();
  if (own != null && moves(s, own)) out.add(own);
  for (const m of s.matchAll(CALL)) {
    if (!ROW_ITER.test(m[1])) continue;
    const { args } = callArgs(s, m.index + m[0].length), k = /^TOPN$/i.test(m[1]) ? 1 : 0;
    source(args[k]).forEach(id => { if (!out.has(id) && args.slice(k + 1).some(a => moves(a, id))) out.add(id); });
  }
  return out;
}

/**
 * Tablo, kullanılan iki tablo arasında filtre taşıyor mu? Dönüş: { ends: [uç tablo kimlikleri], sure } ya da null.
 * sure: filtre bir uçtan girip öbüründen çıkabiliyor; tablo silinirse kalan görsellerin rakamı sessizce değişir.
 * Bir adımlık köprüde yön aranmaz (ihtiyatlı), yalnız sure false kalır. Daha uzun yolda yön şarttır; yoksa kullanılmayan
 * bir olgu tablosunun çevresindeki her boyut "gerekli" görünürdü.
 */
function carriesFilter(id, ends, rels) {
  const near = new Set(), next = new Map(), prev = new Map(), both = new Map();
  const put = (m, a, b) => { if (!m.has(a)) m.set(a, new Set()); m.get(a).add(b); };
  rels.forEach(r => {
    const f = r.from.id, t = r.to.id; if (f === id && ends.has(t)) near.add(t); if (t === id && ends.has(f)) near.add(f);
    put(next, t, f); put(prev, f, t); if (r.both) { put(next, f, t); put(prev, t, f); }
    put(both, f, t); put(both, t, f);
  });
  const reach = (m, start, without) => { const out = new Set(), seen = new Set([start, without]), q = [start]; while (q.length) (m.get(q.pop()) || []).forEach(x => { if (seen.has(x)) return; seen.add(x); if (ends.has(x)) out.add(x); else q.push(x); }); return out; };
  const from = reach(prev, id), to = reach(next, id);
  for (const x of from) for (const y of to) if (x !== y && twoWays(id, x, y, both)) return { ends: near.size >= 2 ? [...near] : [x, y], sure: true };
  return near.size >= 2 ? { ends: [...near], sure: false } : null;
}
/** id'den x'e ve y'ye, ortak tablosu olmayan iki ayrı yol var mı? (çıkmaz dal köprü değildir) */
function twoWays(id, x, y, adj) {
  const path = (goal, ban) => { const p = new Map([[id, null]]), q = [id]; while (q.length) { const c = q.shift(); if (c === goal) { const out = []; for (let k = c; k != null; k = p.get(k)) out.push(k); return out; } (adj.get(c) || []).forEach(n => { if (!p.has(n) && !ban.has(n)) { p.set(n, c); q.push(n); } }); } return null; };
  const a = path(x, new Set([y])); if (a && path(y, new Set(a.filter(k => k !== id)))) return true;
  const b = path(y, new Set([x])); return !!(b && path(x, new Set(b.filter(k => k !== id))));
}

/**
 * Bir modeli ve ona bağlı raporları analiz eder.
 * Model yoksa (PBIX) yalnızca rapordaki kullanımları listeler; aday önermez.
 */
export function analyze(project) {
  const model = project.model, reports = project.reports || [];
  const nodes = [], tables = [];
  const measureIdx = nameIndex(), tableIdx = nameIndex(), colsByName = nameIndex(), calendarIdx = nameIndex(), colIdx = new Map(), systemOwner = new Map();
  const newSets = t => Object.assign(t, { usesNodes: new Set(), usesTables: new Set(), usedByNodes: new Set(), usedByTables: new Set(), mUses: new Set(), mUsedBy: new Set(), mUsedByExprs: new Set(), structural: [], carries: null });
  const addTable = (name, info) => { const t = newSets({ id: tables.length, name, ...info, nodes: [] }); tables.push(t); tableIdx.add(name, t); colIdx.set(t.id, nameIndex()); return t; };
  const mkNode = (kind, d, table, origin) => {
    const n = {
      id: nodes.length, kind, name: d.name, table: table ? table.name : (d.table || ''), tableId: table ? table.id : null, origin,
      expr: d.expr == null ? null : d.expr, extras: d.extras || '', format: d.format || '', hidden: !!d.hidden, folder: d.folder || '', calculated: !!d.calculated, source: d.source || '', description: d.description || '', tag: (d.ann && d.ann.MeasureSieve_Bekliyor) || '', dataType: d.dataType || '', summarizeBy: d.summarizeBy || '', size: d.size || 0, more: d.more || {},
      usages: [], uses: new Set(), usedBy: new Set(), usesTables: new Set(), structural: [], hierarchies: [], textRefs: [], duplicates: [], sameExpr: [], unresolved: [], status: 'used', reason: null
    };
    nodes.push(n); if (table) table.nodes.push(n.id); return n;
  };
  if (model) {
    model.tables.forEach(t => {
      const tbl = addTable(t.name, { tag: (t.ann && t.ann.MeasureSieve_Bekliyor) || '', hidden: t.hidden, system: t.system, calculated: t.calculated, calcGroup: t.calcGroup, expr: t.expr, isParam: t.calculated && /NAMEOF\s*\(/i.test(t.expr), dataCategory: t.dataCategory || '', rows: t.rows || 0, missingKeys: t.missingKeys || 0, status: 'used', reason: null, queries: t.queries || [], parts: t.parts || [], refresh: t.refresh || '', description: t.description || '' });
      const cmap = colIdx.get(tbl.id);
      t.columns.forEach(c => {
        const n = mkNode('column', c, tbl, 'model'); n.sortByName = c.sortBy; n.isKey = c.isKey; n.groupBy = c.groupBy || []; n.paramMeta = !!c.paramMeta; n.alternateOf = c.alternateOf || null; n.dataCategory = c.dataCategory || ''; n.distinct = c.distinct || 0; cmap.add(c.name, n);
        colsByName.add(c.name, n);
        (c.variationTables || []).forEach(vt => systemOwner.set(norm(vt), n));
      });
      tbl.hierarchies = t.hierarchies; tbl.others = t.others || []; tbl.calcItems = t.calcItems; tbl.selectionExprs = t.selectionExprs || []; tbl.refresh = t.refresh || '';
      t.measures.forEach(me => { measureIdx.add(me.name, mkNode('measure', me, tbl, 'model')); });
      (t.calendars || []).forEach(k => calendarIdx.add(k.name, { table: tbl, name: k.name, columns: k.columns || [] }));
      tbl.calendars = t.calendars || [];
    });
  }
  const tableOf = name => tableIdx.get(name)[0] || null;
  // Aynı adlı rapor ölçüsü başka raporda başka formül taşıyabilir: formülü farklı olan her rapor için ayrı öğe tutulur (yarış, g144).
  // Adı modeldeki ölçüyle aynıysa hangisinin geçerli olduğu dosyadan bilinmez: formülü farklıysa ikisi de kullanılmış sayılır.
  const extOf = new Map(); // rapor ölçüsü düğümü → onu taşıyan raporların sırası
  reports.forEach((r, ri) => r.ext.forEach(me => {
    const twin = measureIdx.get(me.name).filter(n => norm(n.name) === norm(me.name)).find(n => normalizeDax(n.expr) === normalizeDax(me.expr) && normalizeDax(n.extras) === normalizeDax(me.extras));
    if (twin) { if (extOf.has(twin)) extOf.get(twin).add(ri); return; }
    const n = mkNode('measure', me, tableOf(me.table), 'report'); n.report = me.report; extOf.set(n, new Set([ri])); measureIdx.add(me.name, n);
  }));
  /** Bulunan ölçülerden, aynı adlı kardeşi bu raporda (raporlarda) tanımlı olan başka raporun ölçüsünü çıkarır. */
  const ownExt = (list, ris) => list.filter(n => !extOf.has(n) || ris.some(i => extOf.get(n).has(i)) || !list.some(o => o !== n && extOf.has(o) && norm(o.name) === norm(n.name) && ris.some(i => extOf.get(o).has(i))));

  const colsOf = (table, name) => colIdx.get(table.id).get(name);
  const colOf = (table, name) => tableIdx.get(table).flatMap(t => colsOf(t, name))[0] || null;
  /**
   * Bir DAX metninin dokunduğu her şey: sütun/ölçü düğümleri, bütün olarak anılan tablolar ve modelde bulunamayan başvurular.
   * Belirsizlikte ihtiyatlıdır: ad birden çok öğeye uyuyorsa hepsi kullanılmış sayılır.
   */
  const scanDax = (text, own, ownFirst) => {
    const toks = tokenizeDax(text), hit = new Set(), whole = new Set(), broken = [], vars = new Set(), made = new Set(), near = new Set(), loose = [];
    const addAll = a => a.forEach(n => hit.add(n));
    const timeFn = toks.some(k => k.t === 'text' && /\b(DATEADD|DATESINPERIOD|PARALLELPERIOD|DATEDIFF|DATESBETWEEN|STARTOF\w+|ENDOF\w+|LASTNONBLANK|CALENDAR\w*|CLOSINGBALANCE\w+|OPENINGBALANCE\w+|WINDOW|OFFSET|INDEX)\s*\(/i.test(k.v));
    let before = '';
    const wholeTable = t => {
      whole.add(t.id); near.add(t);
      // Sonucu tablonun sütunlarına bağlı olan işlevler: sütunlardan biri silinirse satır sayısı ya da eşleşme değişir
      if (COLUMN_SET_FN.test(before.slice(-300))) addAll(t.nodes.map(i => nodes[i]).filter(n => n.kind === 'column'));
    };
    toks.forEach((k, i) => {
      if (k.t === 'string') made.add(foldName(k.val));
      else if (k.t === 'table') {
        const ts = tableIdx.get(k.table), cs = calendarIdx.get(k.table);
        ts.forEach(wholeTable); cs.forEach(c => { near.add(c.table); c.columns.forEach(x => addAll(colsOf(c.table, x))); });
        if (!ts.length && !cs.length) broken.push(k.v.trim());
      } else if (k.t === 'text') {
        for (const m of k.v.matchAll(/(?:^|[^\p{L}\p{N}_])VAR\s+([\p{L}_][\p{L}\p{N}_]*)/giu)) vars.add(foldName(m[1]));
        const base = before;
        for (const m of k.v.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)) {
          const rest = k.v.slice(m.index + m[0].length), pre = k.v.slice(0, m.index);
          if (/^\s*\(/.test(rest) || /^\./.test(rest) || /\.$/.test(pre)) continue;            // işlev adı ya da noktalı işlev
          if (INTERVAL.test(m[0]) && timeFn && /,\s*$/.test(pre)) continue;                       // DATEADD(…, -1, MONTH)
          before = base + pre; tableIdx.get(m[0]).forEach(wholeTable);
          calendarIdx.get(m[0]).forEach(c => { near.add(c.table); c.columns.forEach(x => addAll(colsOf(c.table, x))); });
        }
        before = base;
      } else if (k.t === 'ref') {
        // 'T'[Tarih].[Yıl]: ikinci parça otomatik tarih tablosunun düzeyidir, ayrı bir öğe değil
        if (k.table == null && i > 1 && toks[i - 1].t === 'text' && toks[i - 1].v.trim() === '.' && toks[i - 2].t === 'ref') { before += k.v; return; }
        const ts = k.table == null ? [] : tableIdx.get(k.table);
        if (ts.length) {
          ts.forEach(t => near.add(t));
          const cs = ts.flatMap(t => colsOf(t, k.name)), ms = cs.length ? [] : measureIdx.get(k.name);
          addAll(cs.length ? cs : ms); if (!cs.length && !ms.length) broken.push(k.v.replace(/\s+/g, ' ').trim());
        } else loose.push(k);
      }
      before += k.v;
    });
    loose.forEach(k => {
      const word = k.table != null && !k.quoted && (k.spaced || DAX_WORD.test(k.table) || vars.has(foldName(k.table))); // RETURN[x], t[x]: önündeki sözcük tablo adı değil
      const ms = measureIdx.get(k.name), mine = own ? tableIdx.get(own).flatMap(t => colsOf(t, k.name)) : [];
      const around = [...near].flatMap(t => colsOf(t, k.name)), found = new Set([...ms, ...(ownFirst || !ms.length ? mine : []), ...around]);
      const any = found.size ? [...found] : colsByName.get(k.name);
      addAll(any);
      const free = made.has(foldName(k.name)) || /^(value\d*|date)$/i.test(k.name.trim()) || /\bINFO\.|\bEVALUATE\b/i.test(text); // formülün kendi ürettiği sütun
      if ((k.table != null && !word) || (!any.length && !free)) broken.push(k.v.replace(/\s+/g, ' ').trim());
    });
    return { nodes: [...hit], tables: [...whole], broken: [...new Set(broken)] };
  };
  const link = (from, to) => { if (from !== to) { from.uses.add(to.id); to.usedBy.add(from.id); } };
  const broken = [];

  // Formül bağımlılıkları
  nodes.forEach(n => {
    if (n.expr == null) return;
    const text = n.expr + '\n' + n.extras, r = scanDax(text, n.table || null, n.kind === 'column'); if (extOf.has(n)) r.nodes = new Set(ownExt([...r.nodes], [...extOf.get(n)]));
    r.nodes.forEach(d => link(n, d)); r.tables.forEach(i => { n.usesTables.add(i); tables[i].usedByNodes.add(n.id); });
    n.unresolved = r.broken;
    // Tırnak içindeki ad DAX'ta başvuru değildir; yalnız SELECTEDMEASURENAME() ile karşılaştırılıyorsa insan baksın
    if (n.kind === 'measure' && /\bSELECTEDMEASURENAME\b/i.test(text)) tokenizeDax(text).forEach(t => { if (t.t === 'string' && t.val.trim()) measureIdx.get(t.val).forEach(d => { if (d !== n) d.textRefs.push({ where: 'measure', name: n.name }); }); });
  });
  // Sıralama ve gruplama sütunu, alan parametresi ve hesaplanmış tablo bağımlılıkları
  tables.forEach(t => {
    const own = t.nodes.map(i => nodes[i]), cols = own.filter(n => n.kind === 'column');
    cols.forEach(n => {
      if (n.sortByName) { const s = colsOf(t, n.sortByName)[0]; if (s) { link(n, s); s.sortTarget = true; } }
      (n.groupBy || []).forEach(g => colsOf(t, g).forEach(x => link(n, x)));
      if (n.paramMeta) cols.forEach(x => link(x, n));
    });
    if (t.calculated && t.expr) {
      const r = scanDax(t.expr, null, false); t.unresolved = r.broken;
      r.nodes.forEach(d => { t.usesNodes.add(d.id); own.forEach(n => link(n, d)); });
      r.tables.forEach(i => { if (i !== t.id) { t.usesTables.add(i); tables[i].usedByTables.add(t.id); } });
      // Bütün olarak alınan tablonun sütunu, hesaplanmış tablodaki karşılığı durdukça gereklidir
      cols.forEach(n => {
        const m = /^(?:'?(.*?)'?\[)?([^\[\]]+)\]?$/.exec(String(n.source || '').trim()); if (!m) return;
        r.tables.forEach(i => { if (!m[1] || foldName(m[1]) === foldName(tables[i].name)) colsOf(tables[i], m[2]).forEach(x => link(n, x)); });
      });
    }
  });
  // Yapısal kullanımlar: bunlar silinirse model bozulur, bu yüzden "kullanılıyor" sayılır
  const structural = [];
  const mark = (n, what, label, extra) => { if (n.structural.some(s => s.what === what && s.label === label)) return; n.structural.push({ what, label, ...extra }); structural.push(n); };
  const markTable = (t, what, label) => { if (t && !t.structural.some(s => s.what === what && s.label === label)) t.structural.push({ what, label }); };
  const markDax = (expr, own, what, label) => {
    const r = scanDax(expr, own, !!own); r.nodes.forEach(d => mark(d, what, label)); r.tables.forEach(i => markTable(tables[i], what, label));
    if (r.broken.length && what !== 'function') broken.push({ from: label, refs: r.broken, what });
  };
  if (model) {
    model.relationships.forEach((r, rel) => {
      const a = colOf(r.fromTable, r.fromColumn), b = colOf(r.toTable, r.toColumn), label = `${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`;
      if (a) mark(a, 'relationship', label, { rel });
      if (b) mark(b, 'relationship', label, { rel });
    });
    model.roles.forEach(r => { markDax(r.expr, r.table, 'role', r.name); if (!ALWAYS_TRUE.test(String(r.expr || '').trim())) markTable(tableOf(r.table), 'role', r.name); });
    // Nesne güvenliği (OLS): adı bir rolde geçen öğe silinirse rol olmayan bir öğeye işaret eder
    (model.roleDefs || []).forEach(r => (r.tables || []).forEach(x => {
      if (x.olsTable) markTable(tableOf(x.table), 'role', `${r.name} › ${x.table} (OLS)`);
      (x.olsColumns || []).forEach(c => { const n = colOf(x.table, c.column); if (n) mark(n, 'role', `${r.name} › ${x.table} (OLS)`); });
    }));
    model.functions.forEach(f => markDax(f.expr, null, 'function', f.name));
    // Tablonun varsayılan ayrıntı satırları ve bölümün veri kapsamı ifadeleri: içlerinde geçen öğe silinirse ifade bozulur
    tables.forEach(t => (t.others || []).forEach(o => markDax(o.expr, t.name, o.what, o.label)));
    // Hesaplama grubunun kendi sütunları grubun parçasıdır, tek başına silinemez
    tables.filter(t => t.calcGroup).forEach(t => t.nodes.map(i => nodes[i]).filter(n => n.kind === 'column').forEach(n => mark(n, 'calcGroup', t.name)));
    tables.forEach(t => [...(t.calcItems || []), ...(t.selectionExprs || [])].forEach(ci => {
      const label = t.name + ' › ' + ci.name; markDax(ci.expr, null, 'calcGroup', label);
      tokenizeDax(ci.expr).forEach(tok => { if (tok.t === 'string') measureIdx.get(tok.val).forEach(d => d.textRefs.push({ where: 'calcGroup', name: label })); });
    }));
    nodes.forEach(n => {
      if (n.kind === 'column' && n.isKey) mark(n, 'key', n.table);
      if (n.alternateOf) {
        const bt = tableOf(n.alternateOf.table), label = `${n.table}[${n.name}]`, bc = bt && n.alternateOf.column ? colsOf(bt, n.alternateOf.column)[0] : null;
        mark(n, 'agg', label); if (bc) mark(bc, 'agg', label); if (bt) markTable(bt, 'agg', label);
      }
    });
    tables.forEach(t => (t.calendars || []).forEach(k => k.columns.forEach(c => colsOf(t, c).forEach(n => mark(n, 'calendar', k.name)))));
    (model.expressions || []).forEach(e => { if (!e.valuesColumn) return; const n = colOf(e.valuesColumn.table, e.valuesColumn.column); if (n) mark(n, 'mparam', e.name); });
    powerQueryUse(model, tables, nodes, mark);
  }

  // Rapor kullanımları
  const missing = new Map();
  const hierOf = (table, h) => tableIdx.get(table).flatMap(t => (t.hierarchies || []).filter(x => norm(x.name) === norm(h)).map(x => ({ t, h: x })));
  const hierLevelCol = (table, h, lvl) => { for (const x of hierOf(table, h)) { const l = x.h.levels.find(y => norm(y.name) === norm(lvl)); if (l) { const c = colsOf(x.t, l.column)[0]; if (c) return c; } } return null; };
  const measureOf = name => measureIdx.get(name)[0] || null;
  const twinsOf = (n, ri) => (n.kind === 'measure' && extOf.size ? ownExt(measureIdx.get(n.name).filter(x => x === n || extOf.has(x)), [ri]) : [n]);
  reports.forEach((r, ri) => r.refs.forEach(ref => {
    let n = null;
    if (ref.type === 'hierarchy' || ref.type === 'level') hierOf(ref.table, ref.hierarchy).forEach(x => { x.h.used = true; });
    if (ref.type === 'hierarchy') return;
    if (ref.type === 'measure') {
      n = measureOf(ref.name); if (n && ref.soft && ref.kind === 'field' && norm(n.table) !== norm(ref.table)) return;
      if (!n && !model && !ref.soft) { n = mkNode('measure', { name: ref.name, table: ref.table, expr: null }, null, 'reportOnly'); measureIdx.add(ref.name, n); }
    } else if (ref.type === 'column' || ref.type === 'level') {
      if (ref.table && AUTO_DATE.test(ref.table)) { n = systemOwner.get(norm(ref.table)) || null; if (!n) return; }
      else n = ref.type === 'level' ? (hierLevelCol(ref.table, ref.hierarchy, ref.name) || colOf(ref.table, ref.name)) : colOf(ref.table, ref.name);
      if (!n && ref.type === 'column' && !ref.soft && model && tableOf(ref.table)) n = measureOf(ref.name);
      if (!n && !model && !ref.soft && ref.type === 'column') {
        const t = tableOf(ref.table || '?') || addTable(ref.table || '?', { hidden: false, system: false, calculated: false, calcGroup: false, expr: '', status: 'unknown' });
        n = colsOf(t, ref.name)[0]; if (!n) { n = mkNode('column', { name: ref.name }, t, 'reportOnly'); colIdx.get(t.id).add(ref.name, n); }
      }
    }
    if (!n) {
      // Tablo adı çözülemeyen başvurular (alt sorgu, tahmin çizgisi gibi analiz çıktıları) modelde aranmaz
      if (ref.soft || !model || !ref.table) return;
      if (tableOf(ref.table) && tableOf(ref.table).system) return;
      const k = ref.type + '|' + norm(ref.table) + '|' + norm(ref.name);
      if (!missing.has(k)) missing.set(k, { type: ref.type === 'measure' ? 'measure' : 'column', name: ref.name, table: ref.table, where: [] });
      missing.get(k).where.push(ref); return;
    }
    const k = [ref.report, ref.page, JSON.stringify(ref.visual), ref.kind].join('|');
    twinsOf(n, ri).forEach(n => {
    const old = n.usages.find(u => u.key === k);
    // Rapor ölçüyü başka bir tablonun adıyla yazmış (ölçü Desktop dışında taşınmış): Power BI onu orada arar, başvuru büyük olasılıkla kopuktur
    const moved = ref.type === 'measure' && n.origin === 'model' && ref.table && tableOf(ref.table) && norm(ref.table) !== norm(n.table) ? tableOf(ref.table).name : null;
    if (!old) n.usages.push({ report: ref.report, page: ref.page, visual: ref.visual, kind: ref.kind, state: ref.state, key: k, ...(moved ? { moved } : {}) });
    else { if (old.moved && !moved) delete old.moved; if (old.state === 'hidden' && ref.state !== 'hidden') old.state = ref.state; } // aynı adlı iki sayfa: görünen sayfa geçerli
    });
  }));
  // Copilot'un doğrulanmış yanıtları (Prep data for AI): görsel raporda değil modelin Copilot klasöründe durur
  if (model) (model.copilot || []).forEach(c => c.refs.forEach(ref => {
    if (ref.type === 'hierarchy' || ref.type === 'level') hierOf(ref.table, ref.hierarchy).forEach(x => { x.h.used = true; });
    const n = ref.type === 'measure' ? measureOf(ref.name) : ref.type === 'column' ? colOf(ref.table, ref.name) || (ref.soft ? null : measureOf(ref.name)) : ref.type === 'level' ? hierLevelCol(ref.table, ref.hierarchy, ref.name) : null;
    if (n && !(ref.type === 'measure' && ref.soft && norm(n.table) !== norm(ref.table))) mark(n, 'copilot', c.name);
  }));
  // Görselde kullanılan bir hiyerarşinin öbür düzeyleri: okuyucu oraya inebilir
  tables.forEach(t => (t.hierarchies || []).forEach(h => h.levels.forEach(l => colsOf(t, l.column).forEach(n => n.hierarchies.push({ name: h.name, used: !!h.used })))));

  // Veri gösteren görseli olmayan rapor, raporların bağlandığı ortak model dosyasıdır (boş ya da yalnız açıklama yazılı sayfa): ölçüleri başka raporlar
  // kullanır. Rapor yok sayılır, silme adayı çıkmaz. Okunamayan parçası olan rapor buraya girmez; onu reportPartUnread kuralı kapatır.
  const blankReport = reports.length > 0 && reports.every(r => !(r.unread || []).length && (!r.visuals || !(r.refs || []).length && !(r.ext || []).length));
  const hasReport = reports.length > 0 && !blankReport, hasModel = !!model;
  const liveUsage = u => u.kind !== 'bookmark' && u.state !== 'hidden' && !u.moved;
  const directLive = n => n.usages.some(liveUsage);
  const items = nodes.filter(n => !(n.tableId != null && tables[n.tableId].system));

  // Canlılık yayılımı: kullanılan bir öğenin kullandığı her şey de kullanılıyordur. Bütün olarak anılan tablo da (COUNTROWS(T))
  // bir duraktır: tablo yaşıyorsa DAX formülünün ve Power Query kaynağının dayandıkları da yaşar.
  const flow = (seeds, tableSeeds, N, T, blocked) => {
    const q = [], addN = id => { if (!N.has(id) && !(blocked && blocked.has(id))) { N.add(id); q.push([0, id]); } }, addT = id => { if (!T.has(id)) { T.add(id); q.push([1, id]); } };
    seeds.forEach(n => addN(n.id)); tableSeeds.forEach(addT);
    while (q.length) {
      const [isT, id] = q.pop();
      if (isT) { const t = tables[id]; t.usesNodes.forEach(addN); t.usesTables.forEach(addT); t.mUses.forEach(addT); }
      else { const n = nodes[id]; n.uses.forEach(addN); n.usesTables.forEach(addT); if (n.tableId != null) addT(n.tableId); }
    }
  };
  const live = new Set(), liveT = new Set(), content = new Set(), contentT = new Set(), review = new Set(), reviewT = new Set();
  const hard = s => !SOFT_STRUCT.has(s.what), hierUsed = n => n.hierarchies.some(h => h.used);
  const tSeeds = tables.filter(t => t.structural.some(hard) || (t.calcGroup && ((t.calcItems || []).length || (t.selectionExprs || []).length))).map(t => t.id);
  flow(nodes.filter(n => directLive(n) || n.structural.some(hard)), tSeeds, content, contentT);
  // Filtreyi taşıyan ara tablolar (kar tanesi, köprü): iki kullanılan tablo arasındaki ilişki yolundaki her tablo gereklidir
  const carries = new Map(), rels = model ? model.relationships.map(r => ({ from: tableOf(r.fromTable), to: tableOf(r.toTable), a: colOf(r.fromTable, r.fromColumn), b: colOf(r.toTable, r.toColumn),
    both: r.crossFilter === 'both' || r.fromCard === r.toCard })).filter(r => r.from && r.to && r.from !== r.to) : [];
  if (hasReport && model) for (let more = true; more;) {
    more = false;
    const isEnd = t => t.nodes.some(i => nodes[i].kind === 'column' && content.has(i)) || (contentT.has(t.id) && (t.structural.some(hard) || [...t.usedByNodes].some(i => content.has(i)) || [...t.usedByTables].some(i => contentT.has(i))));
    const ends = new Set(tables.filter(t => !t.system && isEnd(t)).map(t => t.id)), grown = new Set([...ends, ...carries.keys()]);
    tables.forEach(t => {
      if (t.system || grown.has(t.id)) return;
      const p = carriesFilter(t.id, ends, rels); if (!p) return;
      carries.set(t.id, p.ends); if (p.sure) t.carries = p.ends; more = true;
    });
    const before = content.size + contentT.size, on = new Set([...ends, ...carries.keys()]);
    flow(rels.filter(r => on.has(r.from.id) && on.has(r.to.id)).flatMap(r => [r.a, r.b]).filter(Boolean), [...carries.keys()], content, contentT);
    if (content.size + contentT.size !== before) more = true;
  }
  flow(nodes.filter(n => directLive(n) || n.structural.length || content.has(n.id)), [...contentT], live, liveT);
  // Yalnız bütün olarak anılan tablo (COUNTROWS(T)): hangi sütununun kalacağına insan karar verir, hepsi birden silinemez
  const countedOnly = t => ([...t.usedByNodes].some(i => live.has(i)) || [...t.usedByTables].some(i => liveT.has(i)) || t.structural.some(hard)) && !t.nodes.some(i => nodes[i].kind === 'column' && live.has(i));
  const counted = new Set(tables.filter(countedOnly).map(t => t.id));
  // Satır kimliği: canlı bir formül tablonun satırlarını tek tek çağırıyorsa ve tablonun anahtarı yoksa, silinen her kaynak sütun toplamı değiştirebilir
  const rowId = new Map();
  if (hasReport && model) {
    const keyed = new Set(tables.filter(t => t.system || t.nodes.some(i => nodes[i].isKey)).map(t => t.id));
    model.relationships.forEach(r => { if (r.toCard === 'one' && tableOf(r.toTable)) keyed.add(tableOf(r.toTable).id); if (r.fromCard === 'one' && tableOf(r.fromTable)) keyed.add(tableOf(r.fromTable).id); });
    const reach = new Map(); // ölçü → formül zincirinde dokunduğu tablolar
    const touched = id => {
      if (reach.has(id)) return reach.get(id);
      const out = new Set(), seen = new Set([id]), q = [id];
      while (q.length) { const n = nodes[q.pop()]; if (n.kind === 'column') { if (n.tableId != null) out.add(n.tableId); continue; } n.usesTables.forEach(i => out.add(i)); n.uses.forEach(i => { if (!seen.has(i)) { seen.add(i); q.push(i); } }); }
      reach.set(id, out); return out;
    };
    const open = tables.filter(t => !keyed.has(t.id) && !t.calcGroup && t.nodes.some(i => nodes[i].kind === 'column' && !nodes[i].calculated && !live.has(i)));
    if (open.length) nodes.forEach(n => {
      if (n.expr == null || !live.has(n.id)) return;
      const own = n.kind === 'column' && n.tableId != null ? n.tableId : null;
      const touches = (k, id, any) => {
        const cols = k.table != null ? tableIdx.get(k.table).flatMap(t => colsOf(t, k.name)) : own != null ? colsOf(tables[own], k.name) : [];
        if (cols.length) return any && cols.some(c => c.tableId === id); // düz sütun başvurusu geçiş yapmaz; CALCULATE içindeyse yapar
        return measureIdx.get(k.name).some(x => touched(x.id).has(id));
      };
      rowContexts(n.expr, own, name => tableIdx.get(name).map(t => t.id), touches).forEach(id => {
        const t = tables[id]; if (!open.includes(t)) return;
        t.nodes.forEach(i => { const c = nodes[i]; if (c.kind === 'column' && !c.calculated && !live.has(i)) { if (!rowId.has(i)) rowId.set(i, new Set()); rowId.get(i).add(n.id); } });
      });
    });
  }
  const needsLook = n => n.usages.length || n.textRefs.length || hierUsed(n) || rowId.has(n.id) || (n.kind === 'column' && counted.has(n.tableId));
  flow(nodes.filter(n => !live.has(n.id) && needsLook(n)), [], review, reviewT, live);

  const isSys = n => n.tableId != null && tables[n.tableId].system;
  const tnames = ids => [...new Set([...ids].map(i => tables[i].name))];
  const names = ids => { const a = [...ids].map(i => nodes[i]).filter(Boolean); const out = a.filter(n => !isSys(n)).map(n => n.kind === 'column' ? `${n.table}[${n.name}]` : n.name); if (a.some(isSys)) out.push('@autoDate'); return [...new Set(out)]; };
  items.forEach(n => {
    if (!hasReport) { n.status = 'unknown'; n.reason = { code: n.usedBy.size ? 'formulaOnly' : 'noReport', names: names(n.usedBy) }; return; }
    if (!hasModel) { n.status = 'used'; n.reason = { code: 'direct', counts: countKinds(n.usages.filter(liveUsage)), extra: [] }; if (!directLive(n)) { n.status = 'review'; n.reason = reviewReason(n); } return; }
    if (live.has(n.id)) {
      if (directLive(n)) { n.status = 'used'; n.reason = { code: 'direct', counts: countKinds(n.usages.filter(liveUsage)), extra: [...new Set(n.structural.map(s => s.what))] }; }
      else {
        n.status = 'indirect';
        const lv = [...n.usedBy].filter(i => live.has(i));
        const sorters = lv.filter(i => nodes[i].kind === 'column' && norm(nodes[i].sortByName) === norm(n.name) && nodes[i].tableId === n.tableId);
        if (sorters.length && sorters.length === lv.length) n.reason = { code: 'sortFor', names: names(sorters) };
        else if (lv.length) n.reason = { code: 'via', names: names(lv), extra: [...new Set(n.structural.map(s => s.what))] };
        else if (!n.structural.length) n.reason = { code: 'via', names: tnames(tables.filter(t => liveT.has(t.id) && t.usesNodes.has(n.id)).map(t => t.id)), extra: [] };
        else n.reason = { code: 'structural', what: n.structural[0] ? n.structural[0].what : 'relationship', label: n.structural[0] ? n.structural[0].label : '' };
      }
      return;
    }
    if (review.has(n.id)) { n.status = 'review'; n.reason = needsLook(n) ? reviewReason(n, () => (rowId.has(n.id) ? { code: 'rowIdentity', names: names(rowId.get(n.id)) } : { code: 'wholeTable', names: [...names([...tables[n.tableId].usedByNodes].filter(i => live.has(i))), ...tnames([...tables[n.tableId].usedByTables].filter(i => liveT.has(i))), ...tables[n.tableId].structural.map(s => s.label)] })) : { code: 'viaReview', names: names([...n.usedBy].filter(i => review.has(i))) }; return; }
    if (n.usedBy.size) {
      const users = [...n.usedBy].map(i => nodes[i]);
      const param = users.find(u => u.tableId != null && tables[u.tableId].isParam);
      n.status = 'chain'; n.reason = param ? { code: 'onlyParam', names: [tables[param.tableId].name] } : { code: 'onlyUnused', names: names(n.usedBy) };
    } else { n.status = 'unused'; n.reason = { code: 'none' }; }
  });

  // Tablo düzeyi
  const tableItems = tables.filter(t => !t.system && t.nodes.length);
  tableItems.forEach(t => {
    if (!hasModel) { t.status = 'unknown'; t.reason = { code: 'noModel' }; return; }
    if (!hasReport) { t.status = 'unknown'; t.reason = { code: 'noReport' }; return; }
    const tn = t.nodes.map(i => nodes[i]);
    const contentLive = tn.filter(n => content.has(n.id));
    // Köprü ya da kar tanesi ara tablosu: kendi alanı kullanılmıyor ama filtreyi taşıyor
    if (carries.has(t.id)) { t.status = 'indirect'; t.reason = { code: 'bridge', names: tnames(carries.get(t.id)) }; return; }
    if (t.calcGroup && ((t.calcItems || []).length || (t.selectionExprs || []).length) && !tn.some(directLive)) { t.status = 'indirect'; t.reason = { code: 'calcGroupTable' }; return; }
    if (contentLive.length) { t.status = tn.some(n => directLive(n)) ? 'used' : 'indirect'; t.reason = { code: 'tableUsed', n: tn.filter(n => live.has(n.id)).length, total: tn.length }; return; } // sayı öbür sekmelerdekiyle aynı: ilişki anahtarı da kullanılan öğedir
    const st = t.structural.find(hard); if (st) { t.status = 'indirect'; t.reason = { code: 'structural', what: st.what, label: st.label }; return; }
    // Bütün olarak anılan tablo: COUNTROWS(T), TOPN(5, T), ALL(T) ya da başka bir hesaplanmış tablonun formülü
    const whole = [...t.usedByNodes].filter(i => live.has(i) && nodes[i].tableId !== t.id), wholeT = [...t.usedByTables].filter(i => contentT.has(i));
    if (whole.length || wholeT.length) { t.status = 'indirect'; t.reason = { code: 'via', names: [...names(whole), ...tnames(wholeT)] }; return; }
    const pq = [...t.mUsedBy].filter(i => contentT.has(i));
    if (pq.length || t.mUsedByExprs.size) { t.status = 'indirect'; t.reason = { code: 'pqSource', names: [...tnames(pq), ...t.mUsedByExprs] }; return; }
    const linked = new Set(rels.filter(r => r.from === t || r.to === t).map(r => (r.from === t ? r.to.id : r.from.id)));
    const outside = new Set(); tn.forEach(n => n.usedBy.forEach(i => { if (nodes[i].tableId !== t.id) outside.add(i); }));
    if (tn.some(n => n.status === 'review') || reviewT.has(t.id)) { t.status = 'review'; t.reason = { code: tn.some(n => n.status === 'review') ? 'tableReview' : 'viaReview', names: names([...t.usedByNodes].filter(i => review.has(i))) }; return; }
    if ([...outside].some(i => live.has(i) && !nodes[i].structural.length)) { t.status = 'indirect'; t.reason = { code: 'via', names: names([...outside].filter(i => live.has(i))) }; return; }
    const users = [...tnames([...t.usedByTables, ...t.mUsedBy, ...[...outside].filter(i => live.has(i)).map(i => nodes[i].tableId).filter(i => i != null)]), ...names([...t.usedByNodes].filter(i => nodes[i].tableId !== t.id))];
    if (users.length) { t.status = 'chain'; t.reason = { code: 'onlyUnused', names: [...new Set(users)] }; return; }
    t.status = 'unused'; t.reason = { code: 'tableNone', relationships: linked.size };
  });

  // Raporun bir parçası okunamadıysa (bozuk JSON, çakışma işareti) orada kullanılan öğe bilinmez: hiçbir şey aday olmaz
  const unread = [...new Set([...reports.flatMap(r => r.unread || []), ...(model ? project.lost || [] : [])])];
  if (unread.length) [...items, ...tableItems].forEach(n => { if (CANDIDATE(n.status)) { n.status = 'review'; n.reason = { code: 'partUnread', names: unread }; } });
  // Modelin tanınmayan bir parçası (yeni nesne türü, yeni ifade özelliği) için de aynı kural (K5): orada kullanılan öğe bilinmez
  const modelUnread = model ? [...new Set(model.unread || [])] : [], splitLayout = !!(model && model.split && project.source && project.source.format === 'tmdl');
  if (modelUnread.length) [...items, ...tableItems].forEach(n => { if (CANDIDATE(n.status)) { n.status = 'review'; n.reason = { code: 'modelPartUnread', names: modelUnread }; } });

  // Hiçbir TMDL dosyası satır sonuyla bitmiyorsa dosyaların sonu belirsizdir: ilişki ya da rol filtresi kaybolmuş olabilir, sütun ve tablo aday olmaz.
  // Aday olmayan sütunun ya da hesaplanmış tablonun formülünde geçen ölçü de (zincirle) aday olmaz; silinirse o formül bozulurdu.
  const bareTail = !!(model && model.bareTail);
  if (bareTail) {
    const close = n => { n.status = 'review'; n.reason = { code: 'bareTail' }; }, todo = [];
    items.forEach(n => { if (n.kind !== 'column') return; if (CANDIDATE(n.status)) close(n); todo.push(n); });
    tableItems.forEach(x => { if (CANDIDATE(x.status)) close(x); x.usesNodes.forEach(i => { if (nodes[i].kind === 'measure' && CANDIDATE(nodes[i].status)) { close(nodes[i]); todo.push(nodes[i]); } }); });
    while (todo.length) todo.pop().uses.forEach(i => { const m = nodes[i]; if (m.kind === 'measure' && CANDIDATE(m.status)) { close(m); todo.push(m); } });
  }

  // Aynı formüle sahip measure'lar (kafa karışıklığının en sık kaynağı)
  const byFormula = new Map();
  items.filter(n => n.kind === 'measure' && n.expr && n.expr.trim().length > 3).forEach(n => {
    const k = normalizeDax(n.expr); if (!byFormula.has(k)) byFormula.set(k, []); byFormula.get(k).push(n.id);
  });
  // Biçimi, KPI'sı ya da detay satırı farklı ölçü aynı ölçü değildir: "birini tut" önerisi bunlara verilmez
  const duplicates = [], sameExpr = [], look = n => normalizeDax(n.extras) + '\u0001' + String(n.format || '').trim();
  byFormula.forEach(g => {
    const by = new Map(); g.forEach(id => { const k = look(nodes[id]); if (!by.has(k)) by.set(k, []); by.get(k).push(id); });
    by.forEach(x => { if (x.length > 1) duplicates.push(x); });
    if (by.size > 1) sameExpr.push(g);
  });
  duplicates.forEach(g => g.forEach(id => { nodes[id].duplicates = g.filter(x => x !== id); }));
  sameExpr.forEach(g => g.forEach(id => { nodes[id].sameExpr = g.filter(x => x !== id && !nodes[id].duplicates.includes(x)); }));
  // Modelde bulunmayan öğeye başvuran formüller
  items.forEach(n => { if (hasModel && n.unresolved.length) broken.push({ from: nodeLabel(n), refs: n.unresolved, id: n.id, what: n.kind }); });
  tables.forEach(t => { if (!t.system && (t.unresolved || []).length) broken.push({ from: `'${t.name}'`, refs: t.unresolved, table: t.id, what: 'table' }); });

  const autoDate = tables.filter(t => t.system).length;
  const roleFindings = roleAudit(model);
  return {
    label: project.label, source: project.source || null, hasModel, hasReport, blankReport, modelUnread, reportUnread: unread, splitLayout, bareTail, nodes, items, tables, tableItems, duplicates, sameExpr, broken, autoDate,
    reports: reports.map(r => ({ name: r.name, filters: r.filters || null, pages: r.pages, visuals: r.visuals, pageOrder: r.pageOrder || [], offPage: r.offPage || [], pageVisuals: r.pageVisuals || {}, custom: r.custom || [], types: r.types || [], popups: r.popups || [], noData: r.noData || [], navBad: r.navBad || [], pinned: r.pinned || [], bare: r.bare || [], cut: r.cut || [], search: r.search || [], faint: r.faint || [], picked: r.picked || [], tabs: r.tabs || [], opens: r.opens || '', ext: (r.ext || []).map(x => x.name), hid: r.hid || [], alt: r.alt || {}, lim: r.lim || {} })), fastCombine: !!(model && model.fastCombine), raw: model || null, functions: model ? (model.functions || []) : [],
    missing: [...missing.values()], notes: [...(project.notes || []), ...(unread.length ? [{ code: 'reportPartUnreadable', err: true, args: { name: unread.join(', ') } }] : []), ...(modelUnread.length ? [{ code: 'modelPartUnreadable', err: true, args: { name: modelUnread.join(', '), items: modelUnread, why: modelUnread.map(x => (model.unreadWhy || {})[x] || 'unknown') } }] : []), ...(bareTail && !modelUnread.length ? [{ code: 'bareTail', args: {} }] : []), ...(splitLayout ? [{ code: 'splitLayout', args: { name: project.label } }] : []), ...roleFindings.map(roleNote)], binary: !!project.binary, live: !!project.live, roleFindings,
    relationships: model ? model.relationships : [], roles: model ? model.roles : [], roleDefs: model ? (model.roleDefs || []) : [], expressions: model ? (model.expressions || []) : [], dataSources: model ? (model.dataSources || []).map(d => (d.type ? d : dataSourceOf(d))) : []
  };
}
function countKinds(us) { const c = {}; us.forEach(u => { c[u.kind] = (c[u.kind] || 0) + 1; }); return c; }
function reviewReason(n, whole) {
  const mv = n.usages.filter(u => u.moved && u.kind !== 'bookmark' && u.state !== 'hidden'); if (mv.length) return { code: 'movedRef', names: [...new Set(mv.map(u => u.moved))], table: n.table };
  const hid = n.usages.filter(u => u.state === 'hidden'), bm = n.usages.filter(u => u.kind === 'bookmark');
  if (hid.length) return { code: 'hiddenPage', names: [...new Set(hid.map(u => u.page))] };
  if (bm.length) return { code: 'bookmarkOnly', names: [...new Set(bm.map(u => typeof u.visual === 'string' ? u.visual : ''))].filter(Boolean) };
  if (n.textRefs.length) return { code: 'text', names: [...new Set(n.textRefs.map(t => t.name))] };
  const h = n.hierarchies.filter(x => x.used); if (h.length) return { code: 'hierLevel', names: h.map(x => x.name) };
  return whole ? whole() : { code: 'none' };
}

/* ---------------------------------------------------------------- Güvenlik rolü denetimi */

/** Her zaman doğru olan RLS filtresi: satır süzmez. */
const ALWAYS_TRUE = /^(?:TRUE\s*\(\s*\)|TRUE|1\s*=\s*1|NOT\s*\(?\s*FALSE\s*\(\s*\)\s*\)?)$/i;

/**
 * Etkisiz ya da riskli güvenlik rolleri (Tabular Editor 3 v28'in Best Practice Analyzer güvenlik kurallarından esinlenildi):
 *   noFilter    rolün hiç RLS filtresi ve OLS'si yok: üyesi bütün veriyi görür, rol bir şey kısıtlamaz
 *   alwaysTrue  filtre her zaman doğru (TRUE(), 1=1): o tabloda satır süzülmez
 *   isolated    filtrelenen tablonun hiç ilişkisi yok: filtre yalnız o tabloyu süzer, olgu tablosuna yayılmaz
 *   permission  rolün izni Read değil (Power BI rollerinde Read dışı izin desteklenmez ya da gereksiz yetki verir)
 * Model yoksa boş liste döner.
 */
export function roleAudit(model) {
  if (!model || !(model.roleDefs || []).length) return [];
  const linked = new Set(); (model.relationships || []).forEach(r => { linked.add(norm(r.fromTable)); linked.add(norm(r.toTable)); });
  const multiTable = (model.tables || []).filter(t => !t.system).length > 1;
  const out = [];
  model.roleDefs.forEach(r => {
    const perm = norm(r.permission || 'read');
    if (perm && perm !== 'read' && perm !== 'none') out.push({ role: r.name, code: 'permission', value: r.permission });
    const filters = r.tables.filter(x => x.expr && x.expr.trim());
    if (perm !== 'none' && !filters.length && !r.tables.some(x => x.ols)) out.push({ role: r.name, code: 'noFilter' });
    filters.forEach(x => {
      if (ALWAYS_TRUE.test(x.expr.trim())) out.push({ role: r.name, code: 'alwaysTrue', table: x.table });
      else if (multiTable && !linked.has(norm(x.table))) out.push({ role: r.name, code: 'isolated', table: x.table });
    });
  });
  return out;
}
const roleNote = f => ({ code: 'role.' + f.code, args: { role: f.role, table: f.table || '', value: f.value || '' } });

/* ---------------------------------------------------------------- Silme planı */

/** Bir silme biriminin (öğe ya da tablo) modelde kalan kullanıcıları: anahtar → etiket. Anahtar "n:kimlik", "t:kimlik" ya da "x:ad". */
export function unitUsers(res, u) {
  const N = res.nodes, T = res.tables, out = new Map();
  u.members.forEach(m => {
    N[m].usedBy.forEach(d => { if (!u.members.has(d)) out.set('n:' + d, nodeLabel(N[d])); });
    if (u.kind === 'node') N[m].structural.forEach(s => {
      if (s.what === 'relationship') { // ilişkinin öbür ucundaki tablo da siliniyorsa ilişki zaten gider
        const r = (res.relationships || [])[s.rel], other = r && T.find(t => norm(t.name) === norm(norm(r.fromTable) === norm(N[m].table) ? r.toTable : r.fromTable));
        out.set(other ? 't:' + other.id : 'x:' + s.label, s.label);
      } else if (s.what !== 'key') out.set('x:' + s.what + s.label, s.label);
    });
  });
  // Hesaplanmış tablonun formülü: kullanan tablodur. Yalnız sütunları silinince formül yerinde kalır, bu yüzden sütunlar kullanan sayılmaz.
  T.forEach(t => {
    if (!t.usesNodes.size || (u.kind === 'table' && t.id === u.id) || ![...u.members].some(m => t.usesNodes.has(m))) return;
    t.nodes.forEach(i => { if (N[i].kind === 'column' && !N[i].calculated && ![...u.members].some(m => N[m].tableId === t.id)) out.delete('n:' + i); });
    out.set('t:' + t.id, `'${t.name}'`);
  });
  if (u.kind === 'table') {
    const t = T[u.id];
    t.usedByNodes.forEach(d => { if (!u.members.has(d)) out.set('n:' + d, nodeLabel(N[d])); });
    [...t.usedByTables, ...t.mUsedBy].forEach(i => { if (i !== u.id) out.set('t:' + i, `'${T[i].name}'`); });
    t.mUsedByExprs.forEach(x => out.set('x:' + x, x));
    // Filtreyi taşıyan tablo silinirse hata çıkmaz ama rakamlar değişir: uçlar kaldıkça bu da kalır
    if (t.carries && t.carries.every(i => i !== u.id)) t.carries.slice(0, 2).forEach(i => out.set('t:' + i, `'${T[i].name}'`));
    t.structural.forEach(s => out.set('x:' + s.what + s.label, s.label));
    u.members.forEach(m => N[m].structural.forEach(s => { if (!SOFT_STRUCT.has(s.what)) out.set('x:' + s.what + s.label, s.label); }));
  }
  return out;
}
const unitKeys = u => [...u.members].map(m => 'n:' + m).concat(u.kind === 'table' ? ['t:' + u.id] : []);
/**
 * Silinirse kalan bir öğeyi bozacak birimler: birim → kullanıcı etiketleri. Bir birim elenince onun kullandıkları da elenir.
 * Betik ve temizlenmiş kopya aynı kuralı kullanır. out: baştan elenmiş birimler.
 */
export function blockedUnits(res, units, out = new Map()) {
  for (let changed = true; changed;) {
    changed = false;
    const gone = new Set(units.filter(u => !out.has(u)).flatMap(unitKeys));
    units.forEach(u => {
      if (out.has(u)) return;
      const keep = [...unitUsers(res, u)].filter(([k]) => !gone.has(k)).map(([, label]) => label);
      if (keep.length) { out.set(u, [...new Set(keep)]); changed = true; }
    });
  }
  return out;
}

/**
 * Seçilen öğeler için güvenli silme sırası ve etkisi.
 * selection: [{kind:'node', id}] ve/veya [{kind:'table', id}]
 * Bir tablo seçildiyse içindeki measure ve sütunlar ayrıca silinmez.
 * Sıra: bir öğeyi kullanan öğe, ondan önce silinir.
 */
/** Dosyalarının sonu belirsiz modelde (res.bareTail) sütun ve tablo silinmez. */
export const tailClosed = (res, s) => !!res.bareTail && (s.kind === 'table' || (!!res.nodes[s.id] && res.nodes[s.id].kind === 'column'));
export function removalPlan(res, selection) {
  const N = res.nodes, T = res.tables, all = selection.length;
  selection = selection.filter(s => !tailClosed(res, s));   // elle seçilse de plana, betiğe, listeye ve kopyaya girmez
  const tablesSel = new Set(selection.filter(s => s.kind === 'table').map(s => s.id));
  const units = [];
  tablesSel.forEach(id => units.push({ kind: 'table', id, members: new Set(T[id].nodes) }));
  selection.filter(s => s.kind === 'node').forEach(s => { const n = N[s.id]; if (n && !(n.tableId != null && tablesSel.has(n.tableId))) units.push({ kind: 'node', id: s.id, members: new Set([s.id]) }); });
  const unitOf = new Map(); units.forEach((u, i) => unitKeys(u).forEach(k => unitOf.set(k, i)));
  const users = units.map(u => unitUsers(res, u));
  const seen = new Set(), order = [];
  const visit = i => {
    if (seen.has(i)) return; seen.add(i);
    users[i].forEach((label, k) => { const j = unitOf.get(k); if (j != null && j !== i) visit(j); });
    order.push(i);
  };
  units.map((u, i) => i).sort((a, b) => labelOf(res, units[a]).localeCompare(labelOf(res, units[b]), 'tr')).forEach(visit);
  const warnings = selection.length < all ? [{ code: 'bareTail', n: all - selection.length }] : [];
  order.forEach(i => {
    const u = units[i], label = labelOf(res, u);
    const rel = new Set([...u.members].flatMap(m => N[m].structural.filter(x => x.what === 'relationship').map(x => x.label)));
    const breaks = [...new Set([...users[i]].filter(([k, l]) => !unitOf.has(k) && k[0] !== 'x' && !rel.has(l)).map(([, l]) => l))], usages = [], structural = [];
    if (u.kind === 'table') { T[u.id].mUsedByExprs.forEach(x => breaks.push(x)); T[u.id].structural.forEach(s => structural.push(s)); }
    u.members.forEach(m => {
      const n = N[m];
      n.usages.forEach(x => usages.push(x));
      n.structural.forEach(s => structural.push(s));
      (n.hierarchies || []).filter(h => h.used && u.kind === 'node').forEach(h => structural.push({ what: 'hierarchy', label: h.name }));
    });
    if (breaks.length) warnings.push({ code: 'breaks', label, names: breaks });
    if (usages.length) warnings.push({ code: 'inReport', label, n: usages.length });
    const st = structural.filter(s => !(u.kind === 'table' && SOFT_STRUCT.has(s.what) && s.what !== 'relationship'));
    if (st.length) warnings.push({ code: 'structural', label, what: st[0].what, detail: st[0].label });
  });
  return { units: order.map(i => units[i]), warnings, labels: order.map(i => labelOf(res, units[i])) };
}
export const nodeLabel = n => n.kind === 'column' ? `${n.table}[${n.name}]` : (n.table ? `${n.table}[${n.name}]` : `[${n.name}]`);
function labelOf(res, u) { return u.kind === 'table' ? `'${res.tables[u.id].name}'` : nodeLabel(res.nodes[u.id]); }

/** Model ya da rapor tam okunamadıysa 'model' / 'report', okunduysa null. Okunamayan yerde neyin kullanıldığı bilinmez:
    bu durumda "bozulan bir şey yok" denmez, silme betiği ve Power Query adımı verilmez (K5, olcu-elegi-3-04). */
export const notFullyRead = res => ((res.modelUnread || []).length ? 'model' : (res.reportUnread || []).length ? 'report' : null);

/** Tabular Editor (2 ya da 3) için C# betiği ve Power Query'de kaldırılacak sütunlar. */
export function teScript(res, plan, t) {
  const oneLine = s => String(s).replace(/\s+/g, ' '); // ad içindeki satır sonu yorumdan koda taşmasın
  const cs = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t');
  const stop = notFullyRead(res); if (stop) return { script: '// ' + t('stop.' + stop) + ' ' + t('stop.why'), powerQuery: '' };
  const lines = [t('script.head1'), t('script.head2')];
  const pq = new Map();
  // Silinmeyecek bir öğenin kullandığı öğe betiğe girmez (aksi halde kalan öğe kırık formülle kalır).
  // Bir öğe atlanınca, onun kullandığı öğeler de atlanır (temizlenmiş kopyadaki kuralın aynısı).
  // Betiğin silemediği öğe (hesaplanmış tablonun sütunu, rapor ölçüsü) seçilse de modelde kalır; kullandıkları da kalır.
  const kept = new Map(), usedHier = n => n.hierarchies.filter(h => h.used).map(h => h.name);
  plan.units.forEach(u => {
    if (u.kind === 'table') return;
    const n = res.nodes[u.id], hier = usedHier(n);
    if (n.origin === 'report' || hier.length || (n.kind === 'column' && !n.calculated && n.tableId != null && res.tables[n.tableId] && res.tables[n.tableId].calculated)) kept.set(u, [...new Set(hier)]);
  });
  const stuck = new Set([...kept.keys()].flatMap(unitKeys)), blocked = blockedUnits(res, plan.units, new Map(kept));
  const cannot = u => kept.has(u) || [...unitUsers(res, u).keys()].some(k => k[0] === 'x' || stuck.has(k)); // kullananı seçmek yetmez
  plan.units.forEach(u => {
    if (blocked.has(u) && blocked.get(u).length) { lines.push('// ' + oneLine(t(cannot(u) ? 'script.skipStuck' : 'script.skipBreaks', { name: labelOf(res, u), names: blocked.get(u).join(', ') }))); return; }
    if (u.kind === 'table') { const tb = res.tables[u.id]; lines.push(`Model.Tables["${cs(tb.name)}"].Delete();`); return; }
    const n = res.nodes[u.id];
    if (n.origin === 'report') { lines.push('// ' + oneLine(t('script.skipReport', { name: n.name }))); return; }
    if (n.origin === 'reportOnly') return;
    if (n.kind === 'measure') lines.push(`Model.Tables["${cs(n.table)}"].Measures["${cs(n.name)}"].Delete();`);
    else if (n.calculated) lines.push(`Model.Tables["${cs(n.table)}"].Columns["${cs(n.name)}"].Delete();`);
    else if (n.tableId != null && res.tables[n.tableId] && res.tables[n.tableId].calculated) lines.push('// ' + oneLine(t('script.calcTableCol', { name: `${n.table}[${n.name}]` })));
    else { if (!pq.has(n.table)) pq.set(n.table, []); pq.get(n.table).push(n.source || n.name); } // Power Query'deki ad (sourceColumn); modelde yeniden adlandırılmış olabilir
  });
  let mtext = '';
  if (pq.size) {
    lines.push('', '// ' + t('script.pqNote'));
    pq.forEach((cols, table) => lines.push('//   ' + oneLine(`${table}: ${cols.join(', ')}`)));
    // Tabloyu okuyan başka sorgu varsa söylenir: sütun orada adıyla geçmese bile sonucu değişebilir
    const also = name => { const tb = res.tables.find(x => x.name === name), by = tb ? [...[...tb.mUsedBy].map(i => res.tables[i].name), ...tb.mUsedByExprs] : []; return by.length ? '\n// ' + oneLine(t('script.pqShared', { names: by.join(', ') })) : ''; };
    mtext = [...pq.entries()].map(([table, cols]) => `// ${oneLine(table)}${also(table)}\n= Table.RemoveColumns(#"${t('script.prevStep')}", {${cols.map(c => '"' + c.replace(/"/g, '""') + '"').join(', ')}})`).join('\n\n');
  }
  return { script: lines.join('\n'), powerQuery: mtext };
}
