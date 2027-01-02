// Measure Sieve · Ölçüyü adım adım sınayan DAX sorguları (1.11.0).
// Sorguyu kurar, çalıştırmaz: kullanıcı Power BI Desktop'ın DAX sorgu görünümüne yapıştırır ya da MCP aracı açık Desktop'a gönderir.
// Sorgudaki ölçüler yalnız o sorgu için tanımlanır (DEFINE MEASURE); model değişmez.
import { tokenizeDax, norm } from './core.js';
import { visualFilters, filteredQuery } from './suzgec.js';

const qt = s => "'" + String(s).replace(/'/g, "''") + "'", br = s => '[' + String(s).replace(/]/g, ']]') + ']', str = s => '"' + String(s).replace(/"/g, '""') + '"';
const colRef = n => qt(n.table) + br(n.name);
const KEY = /^(?:VAR|RETURN|IN|NOT|AND|OR)$/i;

/** Formül → yerleriyle parçalar: w (sözcük/sayı), op, ref, tbl, str. Yorum atlanır. */
function parts(src) {
  const out = []; let at = 0;
  for (const k of tokenizeDax(src)) {
    const v = k.v, son = at + v.length;
    if (k.t === 'ref' && k.table != null && !k.quoted && KEY.test(k.table)) { const b = v.indexOf('['); out.push({ k: 'w', v: k.table, at, end: at + k.table.length }, { k: 'ref', v: v.slice(b), name: k.name, table: null, at: at + b, end: son }); }
    else if (k.t === 'ref') out.push({ k: 'ref', v, name: k.name, table: k.table, at, end: son });
    else if (k.t === 'table') out.push({ k: 'tbl', v, at, end: son });
    else if (k.t === 'string') out.push({ k: 'str', v, at, end: son });
    else if (k.t === 'text') for (const m of v.matchAll(/[\p{L}_][\p{L}\p{N}_.]*|\d+(?:\.\d+)?|&&|\|\||<>|<=|>=|==|[^\s]/gu)) out.push({ k: /^[\p{L}\p{N}_]/u.test(m[0]) ? 'w' : 'op', v: m[0], at: at + m.index, end: at + m.index + m[0].length });
    at = son;
  }
  return out;
}
const OPEN = /^[({]$/, CLOSE = /^[)}]$/;
const same = (x, re) => !!x && x.k === 'w' && re.test(x.v);
/** Baştaki VAR bölümü: { vars: [{ name, from, to, at }], ret } ; ret: RETURN'den sonraki ilk yer (VAR yoksa 0) */
function readVars(src) {
  const a = parts(src), vars = []; let d = 0, ret = 0;
  if (!same(a[0], /^VAR$/i)) return { vars, ret: 0 };
  for (let i = 0; i < a.length; i++) {
    const x = a[i]; if (x.k === 'op') { if (OPEN.test(x.v)) d++; else if (CLOSE.test(x.v)) d--; continue; } if (d) continue;
    if (same(x, /^(?:VAR|RETURN)$/i) && vars.length) vars[vars.length - 1].to = x.at;
    if (same(x, /^VAR$/i)) { const n = a[i + 1], e = a[i + 2]; if (!n || n.k !== 'w' || !e || e.v !== '=') return null; vars.push({ name: n.v, at: x.at, from: e.end, to: src.length }); i += 2; }
    if (same(x, /^RETURN$/i)) { ret = x.end; break; }
  }
  return ret && !d ? { vars, ret } : null;
}
/** Tablo döndüren işlevler: değeri değil satır sayısı gösterilir */
const TABLE_FN = /^(?:ADDCOLUMNS|ADDMISSINGITEMS|ALL|ALLCROSSFILTERED|ALLEXCEPT|ALLNOBLANKROW|ALLSELECTED|CALCULATETABLE|CALENDAR|CALENDARAUTO|CROSSJOIN|CURRENTGROUP|DATATABLE|DATEADD|DATESBETWEEN|DATESINPERIOD|DATES[YQMW]TD|DETAILROWS|DISTINCT|EXCEPT|FILTER|FILTERS|GENERATE|GENERATEALL|GENERATESERIES|GROUPBY|INDEX|INTERSECT|KEEPFILTERS|NATURALINNERJOIN|NATURALLEFTOUTERJOIN|NEXT(?:DAY|WEEK|MONTH|QUARTER|YEAR)|OFFSET|PARALLELPERIOD|PREVIOUS(?:DAY|WEEK|MONTH|QUARTER|YEAR)|RELATEDTABLE|REMOVEFILTERS|ROW|SAMEPERIODLASTYEAR|SELECTCOLUMNS|SUBSTITUTEWITHINDEX|SUMMARIZE|SUMMARIZECOLUMNS|TOPN|TOPNSKIP|TREATAS|UNION|VALUES|WINDOW|INFO\..+)$/i;
function strip(src) { let s = src, kay = 0; for (;;) { const a = parts(s); if (a.length < 3 || a[0].v !== '(' || a[0].k !== 'op') return { s: s.trim(), a: parts(s.trim()), kay }; let d = 0, i = 0; for (; i < a.length; i++) if (a[i].k === 'op') { if (OPEN.test(a[i].v)) d++; else if (CLOSE.test(a[i].v) && !--d) break; } if (i !== a.length - 1) return { s: s.trim(), a: parts(s.trim()), kay }; s = s.slice(a[0].end, a[i].at); } }
/** Bütünü tek işlev çağrısıysa: { fn, args: [metin] } */
function whole(src) {
  const { s, a } = strip(src); if (!a.length || a[0].k !== 'w' || !a[1] || a[1].v !== '(' || a[1].k !== 'op') return null;
  let d = 0, from = a[1].end; const args = [];
  for (let i = 1; i < a.length; i++) { const x = a[i]; if (x.k !== 'op') continue; if (OPEN.test(x.v)) d++; else if (CLOSE.test(x.v)) { if (!--d) { if (i !== a.length - 1) return null; args.push(s.slice(from, x.at)); break; } } else if (d === 1 && x.v === ',') { args.push(s.slice(from, x.at)); from = x.end; } }
  return d ? null : { fn: a[0].v.toUpperCase(), args: args.map(x => x.trim()).filter((x, i, l) => x || l.length > 1) };
}
/** En dıştaki toplama/çıkarma ya da çarpma/bölme: { op, sides: [metin] } */
function operands(src) {
  const { s, a } = strip(src), at = []; let d = 0;
  a.forEach((x, i) => { if (x.k !== 'op') return; if (OPEN.test(x.v)) d++; else if (CLOSE.test(x.v)) d--; else if (!d && /^(?:[-+*/&]|&&|\|\||=|==|<>|<|>|<=|>=)$/.test(x.v) && i && !(a[i - 1].k === 'op' && !CLOSE.test(a[i - 1].v))) at.push(x); });
  if (!at.length || at.some(x => !/^[-+*/]$/.test(x.v))) return null;
  const use = at.some(x => /^[-+]$/.test(x.v)) ? at.filter(x => /^[-+]$/.test(x.v)) : at; let from = 0; const sides = []; use.forEach(x => { sides.push(s.slice(from, x.at).trim()); from = x.end; }); sides.push(s.slice(from).trim());
  return { ops: use.map(x => x.v), sides };
}
/** Adım adı hem ölçü hem sütun adı olur: köşeli ayraç ve çift tırnak taşımaz */
const plainName = x => short(x).replace(/\[([^\]]*)\]?/g, '.$1').replace(/^\./, '').replace(/[\[\]]/g, '').replace(/"/g, "'");
const short = x => { const y = String(x).replace(/\s+/g, ' ').trim(); return y.length > 48 ? y.slice(0, 47) + '…' : y; };

/** Ölçüyle aynı görselde kullanılan sütunlar: raporda en sık görülen kırılımlar, [[sütun], …] */
export function breakdowns(R, id) {
  const n = R.nodes[id], key = u => [u.report, u.page, JSON.stringify(u.visual)].join('|'), field = m => m.usages.filter(u => u.kind === 'field' && u.visual && typeof u.visual === 'object');
  const wanted = new Set(field(n).map(key)), by = new Map(); if (!wanted.size) return [];
  R.nodes.forEach(c => { if (c.kind !== 'column' || c.origin !== 'model') return; field(c).forEach(u => { const k = key(u); if (!wanted.has(k)) return; if (!by.has(k)) by.set(k, []); if (!by.get(k).includes(c)) by.get(k).push(c); }); });
  const say = new Map(); by.forEach(l => { const k = l.slice(0, 2).map(c => c.id).join(','), o = say.get(k) || { cols: l.slice(0, 2), n: 0 }; o.n++; say.set(k, o); });
  return [...say.values()].sort((a, b) => b.n - a.n || a.cols.length - b.cols.length).slice(0, 6).map(o => o.cols);
}

/** Ölçünün adımları: [{ label, dax, kind }]. kind: var, rows (tablo: satır sayısı), part, nofilter, ref */
export function stepsOf(R, id, t) {
  const n = R.nodes[id], src = String(n.expr || '').trim(), out = [], seen = new Set([src.replace(/\s+/g, '')]); if (!src) return out;
  const V = readVars(src), tables = new Set(R.tables.map(x => norm(x.name))), fns = new Set((R.functions || []).map(f => norm(f.name))), isTbl = new Map();
  const table = s => { const { a } = strip(s); if (!a.length) return null; if (a.length === 1) return a[0].k === 'tbl' || (a[0].k === 'w' && (isTbl.has(norm(a[0].v)) ? isTbl.get(norm(a[0].v)) : tables.has(norm(a[0].v)))); if (a[0].v === '{') return a[a.length - 1].v === '}'; const w = whole(s); if (!w) return false; if (fns.has(norm(w.fn))) return null; if (w.fn === 'EVALUATEANDLOG') return table(w.args[0] || ''); return TABLE_FN.test(w.fn); };
  const put = (label, dax, kind) => { const k = dax.replace(/\s+/g, ''); const eski = out.find(o => o.k === k); if (eski) { if (kind === 'den') eski.kind = 'den'; return; } if (out.length >= 20 || seen.has(k)) return; seen.add(k); out.push({ label: kind === 'ref' ? label : plainName(label), dax, kind, k }); };
  /** head: önündeki VAR bölümü ('' ya da "VAR … "), s: ifade */
  const wrap = (head, s) => (head ? `${head.trimEnd()}\nRETURN\n    ${s}` : s);
  const split = (head, s) => {
    const w = whole(s), o = w ? null : operands(s);
    const value = (label, x, kind = 'part') => {
      const a = strip(x || '').a; if (!a.length || /^-?\d+(?:\.\d+)?$/.test(x)) return;
      const v = a.length === 1 && a[0].k === 'w' && out.find(q => q.ad && norm(q.ad) === norm(a[0].v)); if (v) { if (kind === 'den') v.kind = 'den'; return; } // değişkenin kendisi zaten listede
      if (table(x) === false) put(label, a.length === 1 && a[0].k === 'ref' ? a[0].v : wrap(head, x), kind);
    };
    if (w && w.fn === 'DIVIDE') { value(t('dbg.num'), w.args[0]); value(t('dbg.den'), w.args[1], 'den'); }
    else if (w && w.fn === 'IF') { value(t('dbg.cond', { x: short(w.args[0]) }), w.args[0]); }
    else if (w && w.fn === 'CALCULATE' && w.args.length > 1) { value(t('dbg.bare'), w.args[0]); w.args.slice(1).forEach((f, i) => { if (w.args.length > 2) put(t('dbg.without', { x: short(f) }), wrap(head, `CALCULATE(\n    ${w.args.filter((_, j) => j !== i + 1).join(',\n    ')}\n)`), 'nofilter'); }); }
    else if (o && o.sides.length <= 6 && o.sides.every(Boolean)) o.sides.forEach((x, i) => value(o.ops.length === 1 && o.ops[0] === '/' ? t(i ? 'dbg.den' : 'dbg.num') : x, x, i && o.ops[i - 1] === '/' ? 'den' : 'part'));
  };
  if (!parts(src).length) return out; // yalnız yorumdan oluşan ölçü
  if (V) {
    V.vars.forEach(v => { const tb = table(src.slice(v.from, v.to)); isTbl.set(norm(v.name), tb); if (tb === null) return; const head = src.slice(0, V.ret).replace(/RETURN\s*$/i, ''); put(tb ? t('dbg.rows', { x: v.name }) : v.name, wrap(head, tb ? `COUNTROWS(${v.name})` : v.name), tb ? 'rows' : 'var'); const o = out.find(q => q.label === v.name && !q.ad); if (o && !tb) o.ad = v.name; });
    const body = src.slice(V.ret).trim(), head = V.vars.length ? src.slice(0, V.ret).replace(/RETURN\s*$/i, '') : '', tek = strip(body).a, son = tek.length === 1 && tek[0].k === 'w' && V.vars.findLast(v => norm(v.name) === norm(tek[0].v));
    if (son) split(src.slice(0, son.at), src.slice(son.from, son.to).trim()); else split(head, body);
  }
  const names = new Set(R.nodes.filter(x => x.kind === 'measure').map(x => norm(x.name)));
  parts(src).filter(x => x.k === 'ref' && (x.table == null || !R.nodes.some(c => c.kind === 'column' && norm(c.name) === norm(x.name) && norm(c.table) === norm(x.table))) && names.has(norm(x.name)) && norm(x.name) !== norm(n.name)).forEach(x => put(br(x.name), br(x.name), 'ref'));
  return out;
}

/** Yalnız raporda tanımlı ölçüler modelde yoktur: sorguda tanımlanır (kullandıklarıyla birlikte) */
function reportDefs(R, ids) {
  const out = new Map(), gorulen = new Set(), gez = i => { const n = R.nodes[i]; if (!n || n.kind !== 'measure' || gorulen.has(i)) return; gorulen.add(i); // ölçüler birbirini çağırabilir (sideways recursion)
    if (n.origin !== 'model' && n.expr) out.set(i, n); [...(n.uses || [])].forEach(gez); };
  ids.forEach(gez); return [...out.values()].map(n => `    MEASURE ${qt(n.table)}${br(n.name)} =\n${indent(n.expr)}`);
}
/** Girinti yalnız metin dışındaki satırlara: çok satırlı metnin içine boşluk eklemek ölçünün sonucunu değiştirir */
const indent = s => '        ' + tokenizeDax(String(s).trim()).map(k => (k.t === 'string' ? k.v : k.v.replace(/\n/g, '\n        '))).join('');
const grouped = (cols, pairs) => `EVALUATE\nTOPN(\n    200,\n    SUMMARIZECOLUMNS(\n        ${[...cols.map(colRef), ...pairs].join(',\n        ')}\n    ),\n    ${cols.map(c => colRef(c) + ', 1').join(', ')}\n)\nORDER BY ${cols.map(colRef).join(', ')}`;

const measureByName = (R, ad) => R.nodes.find(n => n.kind === 'measure' && norm(n.name) === norm(ad));
/** Adımlar ve (deep > 0 ise) çağrılan ölçülerin kendi adımları: [{ …adım, no, level, of }]. of: adımın ait olduğu ölçü */
export function stepTree(R, id, t, deep = 0) {
  const out = [], seen = new Set([id]);
  const gez = (i, on, level) => stepsOf(R, i, t).forEach((s, k) => {
    if (out.length >= 80) return; const no = on + (k + 1); out.push({ ...s, no, level, of: i, name: `${no}. ${s.label}` });
    const m = /^\[((?:[^\]]|\]\])+)\]$/.exec(s.dax), c = m && measureByName(R, m[1].replace(/\]\]/g, ']')); if (c && c.expr && level < deep && !seen.has(c.id)) { seen.add(c.id); gez(c.id, no + '.', level + 1); }
  });
  gez(id, '', 0); return out;
}
/** Hücre süzgeci: [[sütun, değer | [değerler]]] → DAX koşulları */
export const cellFilter = list => (list || []).map(([c, v]) => (v === null || v === undefined ? `ISBLANK(${colRef(c)})` : Array.isArray(v) ? `${colRef(c)} IN { ${v.map(lit).join(', ')} }` : `${colRef(c)} = ${lit(v)}`));
/** "Tablo[Sütun]" yazan süzgeç nesnesi → [[sütun, değer]]; modelde olmayan ad: { bad } */
export function readFilters(R, o) {
  const out = []; for (const [k, v] of Object.entries(o || {})) { const q = /^'?(.+?)'?\[(.+)\]$/.exec(k.trim()), c = q && R.nodes.find(n => n.kind === 'column' && norm(n.table) === norm(q[1]) && norm(n.name) === norm(q[2])); if (!c) return { bad: k }; out.push([c, v]); }
  return { list: out };
}

/** { dax, total, by, steps }: total ve by tek EVALUATE'li (motora ayrı gönderilir), dax ikisi birden (yapıştırmak için).
 *  deep: çağrılan ölçülerin de adımları (kaç kat) · filters: görselin bir hücresi, [[sütun, değer]] */
export function stepQuery(R, id, t, cols = breakdowns(R, id)[0] || [], { deep = 0, filters = [], skip = null } = {}) {
  const n = R.nodes[id], all = stepTree(R, id, t, deep), steps = skip ? all.filter(s => !skip.has(s.no)) : all, plain = s => /^\[(?:[^\]]|\]\])+\]$/.test(s.dax);
  const defs = [...reportDefs(R, [id]), ...steps.filter(s => !plain(s)).map(s => `    MEASURE ${qt(R.nodes[s.of].table)}${br(s.name)} =\n${indent(s.dax)}`)], define = defs.length ? `DEFINE\n${defs.join('\n')}\n` : '';
  const pairs = [`${str(t('dbg.result'))}, ${br(n.name)}`, ...steps.map(s => `${str(s.name)}, ${plain(s) ? s.dax : br(s.name)}`)];
  // Hücre: görselin sorgusu aynen kurulur, yalnız o satır alınır. Süzgeçle taklit etmek ALLSELECTED, ISINSCOPE ve yıl başından bugüne hesaplarında başka sayı verir (gerçek motorda görüldü). Liste verilen sütun dilimleyici sayılır.
  const axis = filters.filter(([, v]) => !Array.isArray(v)), slicer = filters.filter(([, v]) => Array.isArray(v)).map(([c, v]) => `TREATAS({ ${v.map(lit).join(', ')} }, ${colRef(c)})`);
  const cellOf = l => `SELECTCOLUMNS(\n    FILTER(\n        SUMMARIZECOLUMNS(\n            ${[...axis.map(([c]) => colRef(c)), ...slicer, ...l].join(',\n            ')}\n        ),\n        ${cellFilter(axis).join(' && ')}\n    ),\n    ${l.map(x => { const ad = x.slice(0, x.indexOf('", ') + 1); return `${ad}, ${br(ad.slice(1, -1).replace(/""/g, '"'))}`; }).join(',\n    ')}\n)`;
  const table = l => (axis.length ? cellOf(l) : slicer.length ? `CALCULATETABLE(\n    ROW(${l.join(', ')}),\n    ${slicer.join(',\n    ')}\n)` : `ROW(\n    ${l.join(',\n    ')}\n)`);
  const row = `EVALUATE\n${table(pairs)}`, by = cols.length && !filters.length ? grouped(cols, pairs) : '';
  // Süre ölçümü: her adım tek başına, görselin kırılımıyla
  const each = [br(n.name), ...steps.map(s => (plain(s) ? s.dax : br(s.name)))].map(x => define + (by ? `EVALUATE\nSUMMARIZECOLUMNS(${[...cols.map(colRef), `"v", ${x}`].join(', ')})` : `EVALUATE\n${table([`"v", ${x}`])}`));
  return { steps, cols, each, total: define + row, by: by ? define + by : '', dax: `// ${t('dbg.head', { name: n.name }).replace(/[\r\n]+/g, ' ')}\n${define}${row}${by ? '\n\n' + by : ''}\n` };
}
/**
 * Adımları çalıştırır: run(dax) → { error, rows }. Bir adım tek başına hata veriyorsa (ör. yalnız satır içinde anlamlı bir ölçü) bütün sorgu düşer;
 * o zaman adımlar tek tek denenir, hata verenler ayrılır ve kalanı birlikte çalışır. → { q, total, by, bad: [{ name, why }], error }
 */
export async function runStepQuery(run, make) {
  let q = make(null), a = await run(q.total), b = q.by && !a.error ? await run(q.by) : null; const bad = [];
  if ((a.error || (b && b.error)) && q.steps.length) {
    const say = async list => { const skip = new Set(bad.map(x => x.no)); for (let i = 0; i < q.steps.length && i < 80; i++) { if (skip.has(q.steps[i].no)) continue; const r = await run(list(i)); if (r.error) bad.push({ no: q.steps[i].no, name: q.steps[i].name, why: r.error }); } };
    const ilk = q; await say(i => ilk.each[i + 1]);
    if (bad.length) { q = make(new Set(bad.map(x => x.no))); a = await run(q.total); b = q.by && !a.error ? await run(q.by) : null; }
  }
  return { q, total: a.error ? null : a.rows[0] || [null, ...q.steps.map(() => null)], by: b && !b.error ? b.rows : null, bad, error: a.error || (b && b.error) || '' };
}
/** Görsellerin sorguları: [{ id, label, dax, plain, skipped }]. dax görselin süzgeçleriyle, plain süzgeçsiz; skipped: çevrilemeyen süzgeçler */
export function visualQueries(res) {
  const visuals = new Map();
  res.items.forEach(n => n.usages.forEach(u => {
    if (u.kind !== 'field' || !u.visual || typeof u.visual === 'string') return;
    const k = [u.report, u.page, JSON.stringify(u.visual)].join('|');
    if (!visuals.has(k)) visuals.set(k, { label: [u.report, u.page, u.visual.title || u.visual.type].filter(Boolean).join(' › '), report: u.report, page: u.page, visual: u.visual, cols: [], meas: [] });
    const v = visuals.get(k); if (n.kind === 'column' && !v.cols.includes(n)) v.cols.push(n); if (n.kind === 'measure' && n.expr != null && !v.meas.includes(n)) v.meas.push(n);
  }));
  const out = []; let i = 0;
  visuals.forEach(v => {
    i++; if (!v.cols.length && !v.meas.length) return; const ms = v.meas.map((m, j) => `${str('m' + (j + 1))}, ${br(m.name)}`), cs = v.cols.map(colRef), F = v.visual.id ? visualFilters(res, v.report, v.page, v.visual.id) : { tables: [], having: [], skipped: [], n: 0 };
    const plain = cs.length ? `EVALUATE TOPN(500, SUMMARIZECOLUMNS(${[...cs, ...ms].join(', ')}), ${cs.map(c => c + ', 1').join(', ')}) ORDER BY ${cs.join(', ')}` : `EVALUATE ROW(${ms.join(', ')})`, suzuldu = F.tables.length + F.having.length > 0;
    out.push({ id: 'v' + i, label: v.label, page: v.page, visual: v.visual, meas: v.meas, cols: v.cols, dax: suzuldu ? filteredQuery(cs, v.meas.map(m => br(m.name)), F) : plain, plain, filters: F.n, skipped: F.skipped });
  });
  return out;
}

/** Ölçünün eski ve yeni yazımı aynı sayıyı veriyor mu: yalnız farklı satırlar döner, boş sonuç "fark yok" demektir */
export function compareQuery(R, id, expr, t, cols = breakdowns(R, id)[0] || []) {
  if (!parts(expr).length) expr = 'BLANK()'; // yalnız yorum ya da boş
  const n = R.nodes[id], a = t('dbg.old'), b = t('dbg.new'), pairs = [`${str(a)}, ${br(n.name)}`, `${str(b)}, ${br(b + ' · ' + n.name)}`];
  const define = `DEFINE\n${[...reportDefs(R, [id]), `    MEASURE ${qt(n.table)}${br(b + ' · ' + n.name)} =\n${indent(expr)}`].join('\n')}\n`, fark = `NOT ( ${br(a)} == ${br(b)} )`;
  const total = `EVALUATE\nFILTER(\n    ROW(${pairs.join(', ')}),\n    ${fark}\n)`, by = cols.length ? `EVALUATE\nFILTER(\n    SUMMARIZECOLUMNS(\n        ${[...cols.map(colRef), ...pairs].join(',\n        ')}\n    ),\n    ${fark}\n)` : '';
  return { cols, total: define + total, by: by ? define + by : '', dax: `// ${t('dbg.cmpHead', { name: n.name }).replace(/[\r\n]+/g, ' ')}\n${define}${total}${by ? '\n\n' + by : ''}\n` };
}

/* ---------------------------------------------------------------- Beklenen değer sınamaları (measure-sieve.json → "tests") */

const lit = v => (v === null ? 'BLANK()' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE()' : 'FALSE()') : /^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0+)?)?$/.test(v) ? `DATE(${v.slice(0, 10).split('-').map(Number).join(', ')})` : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v) ? `(DATE(${v.slice(0, 10).split('-').map(Number).join(', ')}) + TIME(${v.slice(11, 19).split(':').map(Number).join(', ')}))` : str(v));
/** tests → { rows: [{ name, measure, expect, dax }], bad: [{ name, why }], dax }. Modelde olmayan ölçü ya da sütun sorguya girmez, söylenir. */
export function testQuery(R, tests, t) {
  const rows = [], bad = [];
  (tests || []).forEach((x, i) => {
    const m = R.nodes.find(n => n.kind === 'measure' && norm(n.name) === norm(String(x.measure).replace(/^\[|\]$/g, ''))), name = `${i + 1}. ${x.name || x.measure}`; if (!m) { bad.push({ name, why: x.measure }); return; }
    const q = readFilters(R, x.filters); if (q.bad) { bad.push({ name, why: q.bad }); return; } const f = cellFilter(q.list);
    rows.push({ name, id: m.id, measure: m.name, expect: x.expect, dax: f.length ? `CALCULATE(${br(m.name)}, ${f.join(', ')})` : br(m.name), tol: x.tolerance ?? Math.max(1e-6, Math.abs(x.expect || 0) * 1e-9) });
  });
  if (!rows.length) return { rows, bad, dax: '' };
  const [T, B, F, D, S] = ['name', 'expect', 'found', 'tol', 'state'].map(k => t('tst.' + k));
  const row = r => `ROW(${str(T)}, ${str(r.name)}, ${str(B)}, ${lit(r.expect)}, ${str(F)}, ${r.dax}, ${str(D)}, ${r.tol})`, birles = l => l.length > 1 ? `UNION(\n        ${l.join(',\n        ')}\n    )` : l[0];
  const esit = `IF(ISBLANK(${br(B)}) || ISBLANK(${br(F)}), ISBLANK(${br(B)}) && ISBLANK(${br(F)}), ABS(${br(F)} - ${br(B)}) <= ${br(D)})`;
  const yaz = l => { const defs = reportDefs(R, l.map(r => r.id)); return `${defs.length ? `DEFINE\n${defs.join('\n')}\n` : ''}EVALUATE\nADDCOLUMNS(\n    ${birles(l.map(row))},\n    ${str(S)}, IF(${esit}, ${str(t('tst.ok'))}, ${str(t('tst.fail'))})\n)\n`; };
  return { rows, bad, dax: yaz(rows), one: r => yaz([r]) };
}

/** Sınamaları çalıştırır: bir ölçü hesaplanamazsa sorgunun tamamı düşer, o zaman her sınama ayrı sorulur ve yalnız o kalır. → { rows, failed: [{ name, why }], error } */
export async function runTestQuery(run, R, q, t) {
  const a = await run(q.dax); if (!a.error) return { rows: a.rows, failed: [], error: '' };
  const rows = [], failed = []; for (const r of q.rows) { const k = await run(q.one(r)); if (k.error) { failed.push({ name: r.name, why: k.error }); rows.push([r.name, r.expect, null, r.tol, t('tst.fail')]); } else rows.push(...k.rows); }
  return failed.length < q.rows.length ? { rows, failed, error: '' } : { rows: [], failed, error: a.error };
}

/** Motordan dönen toplam satırını yorumlar: sonuç boşsa nerede boşaldığı, hangi süzgecin sildiği; payda sıfırsa o. Boşalan adım bir ölçüyse onun adımlarına iner. → [metin] */
export function readSteps(q, row, t) {
  row = row || []; // satır dönmediyse hepsi boştur: motor boş satırı atar
  const v = q.steps.map((s, i) => ({ ...s, v: row[i + 1] })), bos = x => x === null || x === undefined || x === '', out = [];
  const in_ = (on, level, sonuc) => {
    const l = v.filter(s => s.level === level && s.no.startsWith(on)); if (!l.length) return false;
    l.filter(s => s.kind === 'den' && (bos(s.v) || s.v === 0)).forEach(s => out.push(t('dbg.r.den', { x: s.name })));
    if (!bos(sonuc)) return true;
    l.filter(s => s.kind === 'nofilter' && !bos(s.v)).forEach(s => out.push(t('dbg.r.filter', { x: s.name })));
    const ilk = l.find(s => s.kind !== 'nofilter' && (bos(s.v) || (s.kind === 'rows' && !s.v))); if (ilk) { out.push(t('dbg.r.blank', { x: ilk.name })); in_(ilk.no + '.', level + 1, ilk.v); } return true;
  };
  in_('', 0, row[0]); if (bos(row[0]) && q.steps.length && !out.length) out.push(t('dbg.r.allFull')); return [...new Set(out)];
}
