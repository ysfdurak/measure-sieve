// Measure Sieve · Formül riski (1.11.0): paydası sıfır olabilen bölme, artık yıl, LOOKUPVALUE tuzakları, başvuru yazımı.
// Açık kaynak bir DAX denetleyicisinin kendi test örnekleriyle yapılan yarışta çıkan eksikler (docs/KURAL_KARSILASTIRMASI.md). Kod bizimdir.
import { norm } from './core.js';

const isOp = (x, v) => !!x && x.k === 'op' && x.v === v, isWord = (x, re) => !!x && x.k === 'word' && re.test(x.u);
const text = a => a.map(x => String(x.v)).join(' ').toLowerCase();
const OPEN = /^[({]$/, CLOSE = /^[)}]$/;
/** a[i] '(' : { args, from: [parçanın başladığı yer], end } */
function argsAt(a, i) {
  const args = [[]], from = [i + 1]; let d = 0;
  for (let j = i; j < a.length; j++) {
    const x = a[j], v = x.k === 'op' ? x.v : '';
    if (OPEN.test(v)) { if (d++) args[args.length - 1].push(x); continue; }
    if (CLOSE.test(v)) { if (!--d) return { args: args.length === 1 && !args[0].length ? [] : args, from, end: j }; args[args.length - 1].push(x); continue; }
    if (d === 1 && v === ',') { args.push([]); from.push(j + 1); } else args[args.length - 1].push(x);
  }
  return null;
}
const call = (a, i) => (a[i] && a[i].k === 'word' && isOp(a[i + 1], '(') ? argsAt(a, i + 1) : null);
const bare = a => { for (let k = 0; k < 20 && a.length > 2 && isOp(a[0], '('); k++) { const p = argsAt(a, 0); if (!p || p.end !== a.length - 1 || p.args.length !== 1) break; a = p.args[0]; } return a; };

/**
 * Değişkenler, kapsamıyla: { list: [{ k, v, expr, used }], at(i, ad) → o yerde geçerli tanım }
 * Aynı ad iç içe iki kez tanımlanabilir; içteki dıştakini örter.
 */
export function scopes(a) {
  const list = [], of = new Map(), stack = [[]], wait = []; let depth = 0;
  a.forEach((x, i) => {
    const v = x.k === 'op' ? x.v : '';
    // Tanım, ifadesi bitince geçerli olur: aynı düzeydeki sonraki VAR ya da RETURN
    if (isWord(x, /^(?:VAR|RETURN)$/)) while (wait.length && wait[wait.length - 1].depth === depth && wait[wait.length - 1].i < i) { const w = wait.pop(); w.to = i; stack[stack.length - 1].push(w); }
    if (isWord(x, /^VAR$/) && a[i + 1] && a[i + 1].k === 'word' && isOp(a[i + 2], '=')) { const o = { k: a[i + 1].u, v: a[i + 1].v, i, depth, from: i + 3, to: a.length, used: 0 }; list.push(o); wait.push(o); return; }
    if (OPEN.test(v)) { depth++; stack.push([]); return; }
    if (CLOSE.test(v)) { if (depth) { depth--; stack.pop(); } return; }
    if (v === ',') { stack[stack.length - 1] = []; return; }
    if (x.k === 'word' && !isOp(a[i + 1], '(') && !(isWord(a[i - 1], /^VAR$/) && isOp(a[i + 1], '='))) for (let s = stack.length - 1; s >= 0; s--) { const o = stack[s].findLast(y => y.k === x.u); if (o) { o.used++; of.set(i, o); break; } }
  });
  return { list, at: i => of.get(i) || null };
}
/** İfade sıfır olamaz mı: sabit, iki dalı da sıfırdan farklı IF, ELSE'i olan SWITCH, pozitif alt sınırlı MAX. env: ad → ifade */
function nonzero(e, env, n = 0) {
  e = bare(e); if (!e.length || n > 8) return false;
  if (isOp(e[0], '-')) e = bare(e.slice(1));
  if (e.length === 1) return e[0].k === 'num' ? +e[0].v !== 0 : e[0].k === 'word' && env.has(e[0].u) && nonzero(env.get(e[0].u), env, n + 1);
  const p = call(e, 0); if (!p || p.end !== e.length - 1) return false; const g = p.args, pos = y => { const b = bare(y); return b.length === 1 && b[0].k === 'num' && +b[0].v > 0; };
  if (e[0].u === 'IF') return g.length === 3 && nonzero(g[1], env, n + 1) && nonzero(g[2], env, n + 1);
  if (e[0].u === 'SWITCH') return g.length >= 4 && g.length % 2 === 0 && g.every((y, k) => (k < 2 || (k % 2 && k !== g.length - 1) ? true : nonzero(y, env, n + 1)));
  if (e[0].u === 'MAX') return g.length === 2 && g.some(pos);
  return /^(?:MONTH|YEAR|DAY|QUARTER|WEEKNUM|WEEKDAY|PI|EXP)$/.test(e[0].u);
}
/** Koşul sağlanınca sıfır olmadığı bilinen ifadeler (yes) ve sağlanmayınca bilinenler (no) */
function checks(c) {
  const yes = new Set(), no = new Set(); c = bare(c); const parts = [[]]; let d = 0, or = false;
  c.forEach(x => { if (x.k === 'op') { if (OPEN.test(x.v)) d++; else if (CLOSE.test(x.v)) d--; else if (!d && x.v === '&&') { parts.push([]); return; } else if (!d && x.v === '||') { or = true; parts.push([]); return; } } parts[parts.length - 1].push(x); });
  parts.map(bare).forEach(q => {
    const neg = isWord(q[0], /^NOT$/); if (neg) q = bare(q.slice(1)); const b = call(q, 0);
    if (isWord(q[0], /^ISBLANK$/) && b && b.end === q.length - 1) { (neg ? yes : no).add(text(bare(b.args[0] || []))); return; }
    let k = -1, e = 0; q.forEach((x, i) => { if (x.k !== 'op') return; if (OPEN.test(x.v)) e++; else if (CLOSE.test(x.v)) e--; else if (!e && /^(?:=|==|<>|>|<|>=|<=)$/.test(x.v)) k = i; });
    if (k < 1) { if (q.length === 1) (neg ? no : yes).add(text(q)); return; }
    const l = bare(q.slice(0, k)), r = bare(q.slice(k + 1)), zero = z => (z.length === 1 && z[0].k === 'num' && +z[0].v === 0) || (z.length === 3 && isWord(z[0], /^BLANK$/)), s = zero(r) ? text(l) : zero(l) ? text(r) : null, op = q[k].v; if (!s) { const num = r.length === 1 && r[0].k === 'num' ? +r[0].v : NaN; if (num > 0 && /^>=?$/.test(op) && !neg) yes.add(text(l)); return; }
    if (/^(?:<>|>|<)$/.test(op)) (neg ? no : yes).add(s); if (/^(?:=|==|<=|>=)$/.test(op)) (neg ? yes : no).add(s);
  });
  // A && B: sağlanmazsa hangisinin bozulduğu bilinmez. A || B: sağlanınca hangisinin tuttuğu bilinmez
  return { yes: or ? new Set() : yes, no: !or && parts.length > 1 ? new Set() : no };
}
const MOVES = /^(?:CALCULATE|CALCULATETABLE|SUMX|AVERAGEX|MINX|MAXX|COUNTX|PRODUCTX|RANKX|CONCATENATEX|FILTER|ADDCOLUMNS|SELECTCOLUMNS|GENERATE|TOPN)$/;
/** Paydası sıfır ya da boş olabilen "/" var mı? IF ve SWITCH ile sınanan, sabit ya da alt sınırlı payda sayılmaz. */
export function zeroDivide(a) {
  const env = new Map(); scopes(a).list.forEach(o => { env.set(o.k, env.has(o.k) ? [] : a.slice(o.from, o.to)); });
  const same = s => { const e = env.get(s.toUpperCase()); return e && e.length ? text(bare(e)) : null; };
  // moved: süzgeci ya da satırı değiştiren işlevin içinde, dışarıda sınanan ölçü artık aynı değer değildir; değişken aynıdır
  const scan = (b, e, safe) => {
    let from = b;
    for (let i = b; i < e; i++) {
      // P > 0 && S / P: && soldan sağa durur, sağ taraf yalnız sol taraf sağlanınca hesaplanır
      if (isOp(a[i], '&&') || isOp(a[i], '||')) { const c = checks(a.slice(from, i)); safe = new Set([...safe, ...(a[i].v === '&&' ? c.yes : c.no)]); from = i + 1; continue; }
      if (isOp(a[i], ',')) from = i + 1;
      if (isOp(a[i], '/')) {
        let j = i + 1; if (isOp(a[j], '-')) j++; let k = j + 1; if (isOp(a[j], '(')) { const p = argsAt(a, j); k = p ? p.end + 1 : e; } else { const p = call(a, j); if (p) k = p.end + 1; }
        const den = bare(a.slice(j, k)), s = text(den); if (den.length && !nonzero(den, env) && !safe.has(s) && !(den.length === 1 && den[0].k === 'word' && safe.has(same(s)))) return true;
      }
      const p = call(a, i); if (!p || p.end >= e) continue; const u = a[i].u, at = k => [p.from[k], p.from[k] + p.args[k].length];
      if (u === 'IF' && p.args.length > 1) { const c = checks(p.args[0]); if (scan(...at(0), safe) || scan(...at(1), new Set([...safe, ...c.yes])) || (p.args[2] && scan(...at(2), new Set([...safe, ...c.no])))) return true; }
      else if (u === 'SWITCH' && /^true/.test(text(p.args[0] || []))) { let s = safe; for (let k = 1; k < p.args.length; k += 2) { if (k + 1 >= p.args.length) { if (scan(...at(k), s)) return true; break; } const c = checks(p.args[k]); if (scan(...at(k), s) || scan(...at(k + 1), new Set([...s, ...c.yes]))) return true; s = new Set([...s, ...c.no]); } }
      else { const s = MOVES.test(u) ? new Set([...safe].filter(z => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(z))) : safe; for (let k = 0; k < p.args.length; k++) if (scan(...at(k), s)) return true; }
      i = p.end;
    }
    return false;
  };
  return scan(0, a.length, new Set());
}
/**
 * Elle yazılmış tarih hesabı. c: { isDate(başvuru) } · f(kod, kanıt)
 * Pencere (DATESBETWEEN, >= TODAY() - 90) ve takvim tablosu kuran formül sayılmaz; 30 ya da 90 gün eklemek vade hesabı olabilir, sayılmaz.
 */
export function dateMistakes(a, c, f) {
  if (a.some(x => isWord(x, /^(?:CALENDAR|CALENDARAUTO|GENERATESERIES)$/))) return;
  const S = scopes(a), dated = (e, n = 0) => { e = bare(e); if (!e.length || n > 6) return false; if (e.length === 1) return e[0].k === 'ref' ? c.isDate(e[0]) : e[0].k === 'word' && S.list.some(o => o.k === e[0].u && dated(a.slice(o.from, o.to), n + 1)); if (e.length === 2 && isWord(e[0], /^DT$/) && e[1].k === 'string') return true; const p = call(e, 0); if (!p || p.end !== e.length - 1) return false; return /^(?:TODAY|NOW|DATE|EOMONTH|EDATE|UTCTODAY|UTCNOW)$/.test(e[0].u) || (/^(?:MAX|MIN|SELECTEDVALUE|LASTDATE|FIRSTDATE|LASTNONBLANK|CALCULATE|EARLIER|COALESCE)$/.test(e[0].u) && !!p.args[0] && dated(p.args[0], n + 1)); };
  const win = a.some(x => isWord(x, /^(?:DATESBETWEEN|DATESINPERIOD)$/) || (x.k === 'op' && /^(?:<|>|<=|>=)$/.test(x.v)));
  const parts = (x, i) => { const p = call(a, i); return p && p.args.length === 1 ? text(bare(p.args[0])) : null; };
  const cmp = (re, n) => a.flatMap((x, i) => { if (!isWord(x, re)) return []; const p = call(a, i); if (!p) return []; const eq = z => isOp(z, '=') || isOp(z, '=='), num = z => z && z.k === 'num' && n.includes(+z.v); return (eq(a[p.end + 1]) && num(a[p.end + 2])) || (eq(a[i - 1]) && num(a[i - 2])) ? [parts(x, i)] : []; });
  { const m = cmp(/^MONTH$/, [2]), d = cmp(/^DAY$/, [28, 29]); if (m.some(x => x && d.includes(x))) f('leapDay', 'MONTH = 2, DAY = 28/29'); }
  a.forEach((x, i) => {
    const p = call(a, i);
    if (p && x.u === 'MOD' && p.args.length === 2 && isWord(p.args[0][0], /^YEAR$/) && p.args[1].length === 1 && +p.args[1][0].v === 4) f('leapDay', 'MOD(YEAR(…), 4)');
    if (p && x.u === 'DATE' && p.args.length === 3) {
      const g = p.args.map(bare), part = (e, re) => { const q = isWord(e[0], re) ? call(e, 0) : null; return q && q.args.length === 1 ? { of: text(bare(q.args[0])), same: q.end === e.length - 1, shift: e.slice(q.end + 1) } : null; }, y = part(g[0], /^YEAR$/), m = part(g[1], /^MONTH$/), d = part(g[2], /^DAY$/);
      if (y && g[1].length === 1 && +g[1][0].v === 2 && g[2].length === 1 && /^(?:28|29)$/.test(g[2][0].v)) f('leapDay', `DATE(YEAR(…), 2, ${g[2][0].v})`);
      // 29 Şubat 2024'ten bir yıl geri: DATE(2023, 2, 29) = 1 Mart. 31 Mart'tan bir ay geri: 3 Mart
      else if (y && m && d && d.same && y.of === m.of && y.of === d.of && (!y.same || !m.same)) f('leapDay', 'DATE(YEAR(…), MONTH(…), DAY(…))');
    }
    if (!win && x.k === 'op' && /^[+-]$/.test(x.v) && a[i + 1] && a[i + 1].k === 'num' && /^36[56]$/.test(a[i + 1].v) && !(a[i + 2] && a[i + 2].k === 'op' && /^[*/]$/.test(a[i + 2].v))) { let b = i - 1, dd = 0; if (b >= 0 && CLOSE.test(a[b].v) && a[b].k === 'op') { for (; b >= 0; b--) { if (a[b].k !== 'op') continue; if (CLOSE.test(a[b].v)) dd++; else if (OPEN.test(a[b].v) && !--dd) break; } if (b > 0 && a[b - 1].k === 'word') b--; } else if (b > 0 && a[b].k === 'string' && isWord(a[b - 1], /^DT$/)) b--; if (b >= 0 && dated(a.slice(b, i))) f('fixedDays', `${x.v} ${a[i + 1].v}`); }
  });
}
const ITER = /^(?:SUMX|AVERAGEX|MINX|MAXX|COUNTX|PRODUCTX|RANKX|CONCATENATEX|FILTER|ADDCOLUMNS|SELECTCOLUMNS)$/;
/**
 * LOOKUPVALUE. c: { own: hesaplanan sütunun tablosu | null, direct: tablo DirectQuery mi, rels: etkin ilişkiler }
 */
export function lookupMistakes(a, c, f) {
  const key = (t, k) => norm(t || '') + '\u0001' + norm(k || ''), one = y => { const b = bare(y); return b.length === 1 && b[0].k === 'ref' ? b[0] : null; };
  const go = (b, e, rows, freed) => { for (let i = b; i < e; i++) {
    const p = call(a, i); if (!p || p.end >= e) continue; const u = a[i].u, g = p.args, at = k => [p.from[k], p.from[k] + g[k].length];
    if (u === 'IFERROR' && g.length === 2) { const y = bare(g[0]), q = isWord(y[0], /^LOOKUPVALUE$/) ? call(y, 0) : null; if (q && q.end === y.length - 1) f('lookupIferror', ''); }
    if (u === 'LOOKUPVALUE' && g.length >= 3) {
      const res = one(g[0]), T = res && res.table ? norm(res.table) : null, k1 = one(g[1]), v1 = one(g[2]);
      if (c.own && c.direct) f('lookupDq', res ? res.v : '');
      const sk = k1 && key(k1.table || (res && res.table), k1.name), vk = v1 && key(v1.table || c.own, v1.name), onKey = T && g.length === 3 && v1 && rows.has(norm(v1.table || c.own || '')) && c.rels.some(r => r.fromCard === 'many' && r.toCard === 'one' && key(r.toTable, r.toColumn) === sk && key(r.fromTable, r.fromColumn) === vk);
      const allKey = T && [...Array(Math.floor((g.length - 1) / 2)).keys()].some(n => { const s = one(g[1 + 2 * n]), v = one(g[2 + 2 * n]); return s && v && rows.has(norm(v.table || c.own || '')) && c.rels.some(r => key(r.toTable, r.toColumn) === key(s.table || res.table, s.name) && key(r.fromTable, r.fromColumn) === key(v.table || c.own, v.name)); });
      if (onKey) f('lookupRel', `RELATED(${res.v})`);
      // Arama tablosuna süzgeç ters yönden ulaşır: aranan satır süzülmüşse sonuç boş gelir
      else if (T && !allKey && !freed.has('*') && c.rels.some(r => { const into = norm(r.toTable) === T && r.fromCard === 'many' && r.toCard === 'one' && r.crossFilter === 'both' ? r.fromTable : norm(r.fromTable) === T && r.fromCard === 'many' && r.toCard === 'many' ? r.toTable : r.crossFilter === 'both' && r.fromCard === 'many' && r.toCard === 'many' && norm(r.toTable) === T ? r.fromTable : null; return into && !freed.has(norm(into)) && (!c.own || norm(c.own) === norm(into)); })) f('lookupBidi', res.v);
    }
    let r2 = rows, fr = freed;
    if (ITER.test(u) && g[0]) { const t = bare(g[0]), n = t.length === 1 && (t[0].k === 'table' || t[0].k === 'word') ? norm(t[0].table || t[0].v) : null; if (n && !(u === 'RANKX' && !(g[2] && g[2].length))) r2 = new Set([...rows, n]); }
    if (/^CALCULATE(?:TABLE)?$/.test(u)) g.slice(1).forEach(y => { const q = isWord(y[0], /^(?:ALLCROSSFILTERED|REMOVEFILTERS|ALL|USERELATIONSHIP|CROSSFILTER)$/) ? call(y, 0) : null; if (!q) return; fr = new Set(fr); if (!/^(?:REMOVEFILTERS|ALL)$/.test(y[0].u) || !q.args.length) { fr.add('*'); if (/^(?:USERELATIONSHIP|CROSSFILTER)$/.test(y[0].u)) r2 = new Set(); } else q.args.forEach(z => { const t = bare(z); if (t.length === 1 && t[0].k !== 'ref') fr.add(norm(t[0].table || t[0].v)); }); });
    for (let k = 0; k < g.length; k++) go(...at(k), r2, fr); i = p.end;
  } };
  go(0, a.length, new Set(c.own ? [norm(c.own)] : []), new Set());
}
/** Ölçüde tablosuz sütun ([Tutar]) ve tablolu ölçü (Satış[Ciro]): okuyan hangisi olduğunu ayırt edemez. */
export function refStyle(a, c) {
  const made = new Set(a.filter(x => x.k === 'string').map(x => norm(x.val ?? ''))), out = [];
  a.forEach(x => { if (x.k !== 'ref' || out.includes(x.v)) return; if (!x.table ? c.isColumn(x.name) && !c.isMeasure(x.name) && !made.has(norm(x.name)) : c.isMeasure(x.name) && !c.hasColumn(x.table, x.name)) out.push(x.v); });
  return out;
}
/** SUMX ( VALUES ( … ), 1 ) ya da SUMX ( Satış, 1 ): satır saymanın uzun yolu */
export const countsRows = a => a.some((x, i) => { const p = isWord(x, /^SUMX$/) ? call(a, i) : null; if (!p || p.args.length !== 2) return false; const t = bare(p.args[0]), n = bare(p.args[1]); return n.length === 1 && n[0].k === 'num' && +n[0].v === 1 && ((t.length === 1 && /^(?:table|word)$/.test(t[0].k)) || isWord(t[0], /^VALUES$/)); });
