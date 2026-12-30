// Measure Sieve · Model sağlığı: modelin tanımından kesin anlaşılan ve ne yapılacağı belli olan 15 kural.
// Kural eklerken: yargı isteyen (ad biçimi, sayı biçimi) kural girmez; bulgu "şu öğede şunu yap" diye bitmelidir.
// Veri satırı okunmaz. Metinler i18n.js'de: hl.<kod> (ne), hl.<kod>.why (neden, ne yapmalı).
import { norm, tokenizeDax, scanM } from './core.js';

export const HEALTH_GROUPS = ['number', 'size', 'dax', 'report'];
export const HEALTH_RULES = [
  ['relType', 'number'], ['inactiveNever', 'number'], ['userelRls', 'number'], ['sumId', 'number'], ['monthSort', 'number'],
  ['autoDate', 'size'], ['relatedCol', 'size'], ['doubleCol', 'size'], ['unusedQuery', 'size'],
  ['divide', 'dax'], ['iferror', 'dax'], ['wrapper', 'dax'], ['evalLog', 'dax'],
  ['offPage', 'report'], ['noDesc', 'report']
];
const NUMERIC = new Set(['int64', 'double', 'decimal']);
// Son sözcüğü bunlardan biri olan sayı bir kimlik ya da dönemdir: toplamı anlamsızdır
const ID_WORD = /^(?:id|key|no|nr|number|code|zip|postcode|year|month|quarter|week|yıl|yil|ay|çeyrek|hafta|kod|kodu|numara|numarası|anahtar)$/i;
const MONTH = /^(?:(?:calendar|fiscal|order|short|long)\s+)?month(?:\s*(?:name|short|long))?$|^ay(?:\s*ad[ıi])?$/i;
const ALWAYS_TRUE = /^(?:TRUE\s*(?:\(\s*\))?|1\s*=\s*1)$/i;
const words = s => String(s).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[\s_\-.]+/).filter(Boolean);
const label = n => (n.kind === 'column' ? `${n.table}[${n.name}]` : n.name);
const code = expr => tokenizeDax(expr || '').filter(k => k.t !== 'comment');
const calls = (toks, re) => toks.some(k => k.t === 'text' && re.test(k.v));

/** USERELATIONSHIP(a, b) çiftleri. Tablo adı yazılmamışsa null. */
function userels(expr) {
  const t = code(expr), out = [];
  t.forEach((k, i) => {
    if (k.t !== 'text' || !/\bUSERELATIONSHIP\s*\(\s*$/i.test(k.v)) return;
    const r = t.slice(i + 1, i + 5).filter(x => x.t === 'ref').slice(0, 2); if (r.length === 2) out.push(r);
  });
  return out;
}
/** Sabit olmayan bir değere "/" ile bölme. 100, 1000 gibi sayıya bölmek güvenlidir. */
const dividesByValue = toks => toks.some((k, i) => k.t === 'text' && [...k.v.matchAll(/\//g)].some(m => {
  const rest = k.v.slice(m.index + 1).trimStart();
  return rest ? !/^\d/.test(rest) : !!toks[i + 1];
}));

/**
 * R: analyze() sonucu. Dönüş: [{ code, group, n, items: [metin], nodes: [kimlik] }], yalnız bulgusu olan kurallar, HEALTH_RULES sırasıyla.
 * Silme adayı olan öğeler formül ve açıklama kurallarına girmez: önce silinip silinmeyeceğine karar verilir.
 */
export function modelHealth(R) {
  if (!R || !R.hasModel) return [];
  const got = new Map(), add = (c, text, node) => { if (!got.has(c)) got.set(c, { items: [], nodes: [] }); const g = got.get(c); g.items.push(text); if (node != null) g.nodes.push(node); };
  const user = R.tables.filter(t => !t.system), sys = new Set(R.tables.filter(t => t.system).map(t => norm(t.name)));
  const keep = n => n.status !== 'unused' && n.status !== 'chain';
  const nodes = R.nodes.filter(n => n.origin !== 'reportOnly' && !(n.tableId != null && R.tables[n.tableId].system));
  const measures = nodes.filter(n => n.kind === 'measure' && keep(n)), columns = nodes.filter(n => n.kind === 'column');
  const at = new Map(columns.map(c => [norm(c.table) + '\u0001' + norm(c.name), c])), col = (t, c) => at.get(norm(t) + '\u0001' + norm(c));

  const dax = [...nodes.map(n => ({ n, x: n.expr + '\n' + n.extras })), ...user.flatMap(t => [t.expr, ...[...(t.calcItems || []), ...(t.selectionExprs || [])].map(c => c.expr)].map(x => ({ n: null, x }))),
    ...(R.functions || []).map(f => ({ n: null, x: f.expr }))].filter(d => d.x && /USERELATIONSHIP/i.test(d.x)).map(d => ({ n: d.n, pairs: userels(d.x) })).filter(d => d.pairs.length);
  const same = (ref, t, c) => norm(ref.name) === norm(c) && (!ref.table || norm(ref.table) === norm(t));
  (R.relationships || []).forEach(r => {
    if (sys.has(norm(r.fromTable)) || sys.has(norm(r.toTable))) return;
    const a = col(r.fromTable, r.fromColumn), b = col(r.toTable, r.toColumn), text = `${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`;
    if (a && b && a.dataType && b.dataType && norm(a.dataType) !== norm(b.dataType)) add('relType', { rel: text, from: a.dataType, to: b.dataType });
    if (!r.active && !dax.some(d => d.pairs.some(([x, y]) => (same(x, r.fromTable, r.fromColumn) && same(y, r.toTable, r.toColumn)) || (same(y, r.fromTable, r.fromColumn) && same(x, r.toTable, r.toColumn))))) add('inactiveNever', text);
  });
  const secured = new Set((R.roles || []).filter(r => r.table && !ALWAYS_TRUE.test(String(r.expr || '').trim())).map(r => norm(r.table)));
  dax.forEach(d => { if (d.n && d.n.kind === 'measure' && keep(d.n) && d.pairs.some(p => p.some(x => x.table && secured.has(norm(x.table))))) add('userelRls', label(d.n), d.n.id); });

  columns.forEach(c => {
    if (!keep(c)) return;
    if (!c.hidden && NUMERIC.has(c.dataType) && c.summarizeBy && norm(c.summarizeBy) !== 'none' && ID_WORD.test(words(c.name).pop() || '')) add('sumId', label(c), c.id);
    if (c.dataType === 'string' && !c.sortByName && MONTH.test(words(c.name).join(' ')) && c.usages.length) add('monthSort', label(c), c.id);
    if (c.calculated && calls(code(c.expr), /\bRELATED\s*\(\s*$/i)) add('relatedCol', label(c), c.id);
    if (c.dataType === 'double' && !c.calculated && !R.tables[c.tableId].calculated) add('doubleCol', label(c), c.id);
  });
  if (R.autoDate) got.set('autoDate', { items: [], nodes: [], n: R.autoDate });

  // Hiçbir tablonun ve sorgunun başvurmadığı sorgu, parametre ya da işlev. Artımlı yenileme aralığı ve M parametresi motorca kullanılır.
  const refs = new Set(), read = x => { if (x) scanM(x).refs.forEach(v => refs.add(v)); };
  const ex = R.expressions || [];
  R.tables.forEach(t => { (t.queries || []).forEach(q => read(q.expr)); (t.parts || []).forEach(p => p.source && refs.add(p.source)); read(t.refresh); });
  ex.forEach(e => { const own = scanM(e.expr || '').refs; own.forEach(v => { if (v !== e.name) refs.add(v); }); });
  ex.forEach(e => { if (!refs.has(e.name) && !e.valuesColumn && !/^Range(?:Start|End)$/.test(e.name)) add('unusedQuery', e.name); });

  measures.forEach(m => {
    if (!m.expr) return;
    const t = code(m.expr);
    if (dividesByValue(t)) add('divide', label(m), m.id);
    if (calls(t, /\bIFERROR\s*\(/i)) add('iferror', label(m), m.id);
    if (calls(t, /\bEVALUATEANDLOG\s*\(/i)) add('evalLog', label(m), m.id);
    const solid = t.filter(k => k.t !== 'text' || k.v.trim());
    if (solid.length === 1 && solid[0].t === 'ref' && [...m.uses].some(i => R.nodes[i].kind === 'measure')) add('wrapper', `${label(m)} = [${solid[0].name}]`, m.id);
  });
  (R.reports || []).forEach(r => (r.offPage || []).forEach(o => add('offPage', { page: o.page, type: o.type, title: o.title })));
  measures.filter(m => m.origin === 'model' && !m.hidden && !String(m.description || '').trim()).forEach(m => add('noDesc', label(m), m.id));

  return HEALTH_RULES.filter(([c]) => got.has(c)).map(([c, group]) => { const g = got.get(c); return { code: c, group, n: g.n || g.items.length, items: g.items, nodes: g.nodes }; });
}

/** PBIX'te sütunların boyutu. Yoksa null. Yuvarlama ekranda yapılır; bayt döner. */
export function modelSize(R) {
  const cols = R ? R.nodes.filter(n => n.kind === 'column' && n.size > 0) : [];
  if (!cols.length) return null;
  const sum = a => a.reduce((s, n) => s + n.size, 0), sys = n => n.tableId != null && R.tables[n.tableId].system;
  const removable = cols.filter(n => !sys(n) && (n.status === 'unused' || n.status === 'chain'));
  return { total: sum(cols), removable: sum(removable), removableN: removable.length, auto: sum(cols.filter(sys)), top: cols.filter(n => !sys(n)).sort((a, b) => b.size - a.size).slice(0, 10).map(n => n.id) };
}
