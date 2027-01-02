// Measure Sieve · İş hatası kuralları (1.11.0): formül çalışır, sonuç üretir, ama sonuç yanlıştır.
// Kaynak: kopyalanıp yarısı değiştirilmeyen dal, ters yazılan bağlaç, yanlış payda, atlanan sorgu adımı gibi günlük hatalar.
// İlke: bulgu formülün kendi yazısından kanıtlanır; "olabilir" düzeyinde kalan kalıp girmez. Veri okunmaz.
import { norm } from './core.js';
import { scopes } from './formul-riski.js';

const isOp = (x, v) => !!x && x.k === 'op' && x.v === v, isWord = (x, re) => !!x && x.k === 'word' && re.test(x.u);
const text = a => a.map(x => (x.v === undefined ? '' : String(x.v))).join(' ').toLowerCase();
const words = s => String(s).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
/** i: açılan ayraç → { args: [parçalar], end } */
function argsAt(a, i) {
  const out = [[]]; let d = 0;
  for (let j = i; j < a.length; j++) {
    const x = a[j], v = x.k === 'op' ? x.v : '';
    if (v === '(' || v === '{') { if (d++) out[out.length - 1].push(x); continue; }
    if (v === ')' || v === '}') { if (!--d) return { args: out.length === 1 && !out[0].length ? [] : out, end: j }; out[out.length - 1].push(x); continue; }
    if (d === 1 && v === ',') out.push([]); else out[out.length - 1].push(x);
  }
  return null;
}
const call = (a, i) => (a[i] && a[i].k === 'word' && isOp(a[i + 1], '(') ? argsAt(a, i + 1) : null);
/** Parçayı en dış düzeyde böler */
function split(a, test) { const out = [[]]; let d = 0; for (const x of a) { if (x.k === 'op') { if (/^[({]$/.test(x.v)) d++; else if (/^[)}]$/.test(x.v)) d--; } if (!d && test(x)) out.push([]); else out[out.length - 1].push(x); } return out; }
/** ( … ) bütünüyle sarıyorsa soyar */
function bare(a) { for (let k = 0; k < 20 && a.length > 2 && isOp(a[0], '('); k++) { const p = argsAt(a, 0); if (!p || p.end !== a.length - 1 || p.args.length !== 1) break; a = p.args[0]; } return a; }
const CMP = /^(?:=|==|<>|<|>|<=|>=)$/, FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
/** Karşılaştırma: { left, op, lit? (sabit: 's:…' ya da sayı), right } */
function compare(a) {
  a = bare(a); const at = []; let d = 0;
  a.forEach((x, i) => { if (x.k !== 'op') return; if (/^[({]$/.test(x.v)) d++; else if (/^[)}]$/.test(x.v)) d--; else if (!d && CMP.test(x.v)) at.push(i); });
  if (at.length !== 1 || at[0] === 0 || at[0] === a.length - 1) return null;
  let l = bare(a.slice(0, at[0])), r = bare(a.slice(at[0] + 1)), op = a[at[0]].v === '==' ? '=' : a[at[0]].v;
  if (isWord(l[0], /^(?:NOT|VAR|RETURN)$/) || l.concat(r).some(x => x.k === 'op' && /^(?:&&|\|\|)$/.test(x.v)) || l.concat(r).some(x => isWord(x, /^(?:RAND|RANDBETWEEN|IN|AND|OR)$/))) return null;
  const lit = t => (t.length === 1 && t[0].k === 'string' ? 's:' + String(t[0].val ?? t[0].v).toLowerCase().trimEnd() : t.length === 1 && t[0].k === 'num' ? +t[0].v : t.length === 2 && isOp(t[0], '-') && t[1].k === 'num' ? -t[1].v : t.length === 3 && isWord(t[0], /^(?:TRUE|FALSE)$/) ? 'b:' + t[0].u : t.length === 1 && isWord(t[0], /^(?:TRUE|FALSE)$/) ? 'b:' + t[0].u : null);
  if (lit(l) != null && lit(r) == null) { [l, r] = [r, l]; op = FLIP[op] || op; }
  return { left: text(l), right: text(r), op, lit: lit(r), col: l.length === 1 && l[0].k === 'ref', raw: a };
}
const show = a => a.map(x => x.v).join(' ').replace(/\s+([),\]])/g, '$1').replace(/\(\s+/g, '(').replace(/(\w)\s\(/g, '$1(').slice(0, 90);
const range = c => (typeof c.lit === 'number' ? (c.op === '>' ? [c.lit, Infinity, false] : c.op === '>=' ? [c.lit, Infinity, true] : c.op === '<' ? [-Infinity, c.lit, false] : c.op === '<=' ? [-Infinity, c.lit, true] : c.op === '=' ? [c.lit, c.lit, true] : null) : null);
/** İki koşul birlikte hiç doğru olamaz mı */
function clash(p, q) {
  if (p.left !== q.left || p.lit == null || q.lit == null || typeof p.lit !== typeof q.lit) return false;
  if (p.op === '=' && q.op === '=') return p.lit !== q.lit;
  if ((p.op === '=' && q.op === '<>') || (p.op === '<>' && q.op === '=')) return p.lit === q.lit;
  const a = range(p), b = range(q); if (!a || !b) return false;
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  const has = (r, v) => (v > r[0] && v < r[1]) || ((v === r[0] || v === r[1]) && r[2]);
  return lo > hi || (lo === hi && !(has(a, lo) && has(b, lo)));
}
/** İki koşuldan biri her zaman doğru mu */
function covers(p, q) {
  if (p.left !== q.left || p.lit == null || q.lit == null || typeof p.lit !== typeof q.lit) return false;
  if (p.op === '<>' && q.op === '<>') return p.lit !== q.lit;
  if ((p.op === '=' && q.op === '<>') || (p.op === '<>' && q.op === '=')) return p.lit === q.lit;
  const a = range(p), b = range(q); if (!a || !b || p.op === '=' || q.op === '=') return false;
  const [up, dn] = a[1] === Infinity ? [a, b] : [b, a]; if (up[1] !== Infinity || dn[0] !== -Infinity) return false;
  return up[0] < dn[1] || (up[0] === dn[1] && (up[2] || dn[2]));
}
/** Koşul parçalarına bakar: f(kod, kanıt) */
export function conditions(a, f, AND = x => isOp(x, '&&'), OR = x => isOp(x, '||')) {
  const pieces = [], stack = [[]]; // whole: düzeyin virgülle bölünmemiş hâli, üst düzeye bütün olarak geçer
  stack[0].whole = [];
  const top = () => stack[stack.length - 1], put = x => { top().push(x); top().whole.push(x); };
  const cut = x => { const s = top(); if (s.length > 2) pieces.push(s); const n = []; n.whole = s.whole; if (x) n.whole.push(x); stack[stack.length - 1] = n; };
  a.forEach(x => {
    const v = x.k === 'op' ? x.v : '';
    if (v === '(' || v === '{') { put(x); const n = []; n.whole = []; stack.push(n); return; }
    if (v === ')' || v === '}') { if (stack.length < 2) return; cut(); const s = stack.pop(); s.whole.forEach(put); put(x); return; }
    if (v === ',' || isWord(x, /^(?:VAR|RETURN)$/)) { cut(x); return; }
    put(x);
  });
  cut();
  // Ayraç içi kendi parçası olarak zaten işlendi: bütünüyle ayraçlı parça yeniden açılmaz (derin iç içe formülde süre patlar)
  const sarili = x => isOp(x[0], '(') && isOp(x[x.length - 1], ')') && (() => { const q = argsAt(x, 0); return !!q && q.end === x.length - 1; })();
  pieces.forEach(p => {
    const parcala = x => { if (sarili(x)) return; const o = split(x, OR); if (o.length > 1) { o.forEach(parcala); const c = o.map(compare).filter(Boolean); for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (covers(c[i], c[j])) { f('alwaysTrue', show(c[i].raw) + ' || ' + show(c[j].raw)); return; }
        // x && a <> 1 || a <> 2: ayraç yok, a = 1 ikinci koşuldan geçer; eleme işe yaramaz
        for (const y of o) { const h = split(bare(y), AND).map(compare).filter(k => k && k.op === '<>'); if (split(y, AND).length > 1) for (const k of h) { const z = c.find(q => q.op === '<>' && q.left === k.left && covers(q, k)); if (z) { f('alwaysTrue', show(k.raw) + ' || ' + show(z.raw)); return; } } } return; }
      const n = split(x, AND); const c = n.map(compare).filter(Boolean);
      for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (clash(c[i], c[j])) { f('neverTrue', show(c[i].raw) + ' && ' + show(c[j].raw)); return; }
      c.forEach(k => { if (k.left === k.right && /\[/.test(k.left)) f(/^(?:=|<=|>=)$/.test(k.op) ? 'alwaysTrue' : 'neverTrue', show(k.raw)); }); };
    parcala(p);
  });
}
const PREV = /^(?:py|ly|lm|pm|pq|lq|pw|lw|prev|previous|last|prior|geçen|gecen|önceki|onceki|eski|anterior|vorjahr|sply|splm)$/i;
const SHIFT = /^(?:SAMEPERIODLASTYEAR|PREVIOUSYEAR|PREVIOUSMONTH|PREVIOUSQUARTER|PREVIOUSDAY|DATEADD|PARALLELPERIOD)$/;
const ITER = /^(?:SUMX|AVERAGEX|MINX|MAXX|COUNTX|PRODUCTX)$/, AGG = /^(?:SUM|AVERAGE|MIN|MAX|COUNT|COUNTA|DISTINCTCOUNT|COUNTROWS)$/;
const LAST_YEAR = /\b(?:py|ly|sply|yoy|(?:prev(?:ious)?|last|prior)[ _-]?(?:year|yr)|(?:geçen|gecen|önceki|onceki)[ _-]?y[ıi]l)\b/i, LAST_MONTH = /\b(?:pm|lm|mom|(?:prev(?:ious)?|last|prior)[ _-]?month|(?:geçen|gecen|önceki|onceki)[ _-]?ay)\b/i;
/**
 * a: atoms() çıktısı. c: { name, format, isMeasure, measureExpr(ad) → parçalar | null, dimOf(tablo, sütun) → bağlı tablo | null }
 * f(kod, kanıt)
 */
export function daxMistakes(a, c, f) {
  const vars = new Map(), twice = new Set(), decl = [];
  a.forEach((x, i) => { if (isWord(x, /^VAR$/) && a[i + 1] && a[i + 1].k === 'word' && isOp(a[i + 2], '=')) { const k = a[i + 1].u; if (vars.has(k)) twice.add(k); let d = 0, j = i + 3; for (; j < a.length; j++) { const y = a[j]; if (y.k === 'op' && /^[({]$/.test(y.v)) d++; else if (y.k === 'op' && /^[)}]$/.test(y.v)) { if (--d < 0) break; } else if (!d && isWord(y, /^(?:VAR|RETURN)$/)) break; } vars.set(k, a.slice(i + 3, j)); decl.push({ k, v: a[i + 1].v, i }); } });
  // ---- Değişkenler
  const used = k => a.filter((x, i) => x.k === 'word' && x.u === k && !(isWord(a[i - 1], /^VAR$/) && isOp(a[i + 1], '='))).length;
  const live = scopes(a).list, idle = decl.filter((d, i) => (live.length === decl.length ? !live[i].used : !twice.has(d.k) && !used(d.k))), ri = a.map((x, i) => (isWord(x, /^RETURN$/) ? i : -1)).filter(i => i >= 0);
  // Ölçünün adı döndürülen değişkeni söylüyorsa (Smart Min → SmartMin) son değişken yalnız artıktır
  const title = new Set(words(c.name).map(w => w.toLowerCase())), named = v => { const w = words(v).map(x => x.toLowerCase()).filter(x => x.length > 1); return w.length > 0 && w.every(x => title.has(x)); };
  const lastVar = decl[decl.length - 1];
  if (ri.length === 1 && lastVar && idle.includes(lastVar) && ri[0] === a.length - 2 && a[a.length - 1].k === 'word' && vars.has(a[a.length - 1].u) && vars.get(lastVar.k).some(x => x.k === 'word' && vars.has(x.u)) && !named(a[a.length - 1].v)) f('wrongReturn', { a: a[a.length - 1].v, b: lastVar.v });
  else if (idle.length) f('unusedVar', idle.map(d => d.v).slice(0, 4).join(', '));

  conditions(a, f);
  const isPrev = y => { if (words(y.name || y.v).some(w => PREV.test(w)) || LAST_YEAR.test(y.name || y.v)) return true; const e = y.k === 'word' ? vars.get(y.u) : y.k === 'ref' && !y.table ? c.measureExpr(y.name) : null; return !!e && e.some((z, i) => isWord(z, SHIFT) && isOp(e[i + 1], '(')); };
  a.forEach((x, i) => {
    if (isOp(x, '-') && a[i - 1] && a[i + 1] && a[i - 1].k === 'ref' && a[i + 1].k === 'ref' && text([a[i - 1]]) === text([a[i + 1]]) && !(a[i - 2] && a[i - 2].k === 'op' && /^[*/]$/.test(a[i - 2].v)) && !(a[i + 2] && a[i + 2].k === 'op' && /^[*/]$/.test(a[i + 2].v))) f('sameSides', `${a[i - 1].v} - ${a[i + 1].v}`);
    const p = call(a, i); if (!p) return; const g = p.args, u = x.u;
    if (u === 'DIVIDE' && g.length >= 2) {
      const n = bare(g[0]), d = bare(g[1]);
      if (text(n) === text(d) && n.some(y => y.k === 'ref' || y.k === 'word')) f('sameSides', `DIVIDE(${show(n)}, ${show(d)})`);
      // (bu yıl - geçen yıl) / bu yıl: büyüme geçen yıla bölünür
      if (n.length === 3 && isOp(n[1], '-') && d.length === 1 && text([n[0]]) === text(d) && /^(?:ref|word)$/.test(n[0].k) && /^(?:ref|word)$/.test(n[2].k) && isPrev(n[2]) && !isPrev(n[0])) f('growthBase', `DIVIDE(${show(n)}, ${show(d)})`);
    }
    if (u === 'SWITCH' && g.length >= 4) {
      const head = text(g[0]), seen = new Map();
      for (let k = 1; k + 1 < g.length; k += 2) { const t = text(g[k]); if (seen.has(t)) { if (text(g[k + 1]) !== text(g[seen.get(t)])) f('deadBranch', show(g[k])); break; } seen.set(t, k + 1); }
      sameResult(g, c, f);
      if (/^true(?: \( \))?$/.test(head) && g.length % 2) { const cs = []; for (let k = 1; k + 1 < g.length; k += 2) cs.push(compare(g[k])); if (cs.every(Boolean) && cs.every(z => z.left === cs[0].left)) cs.forEach(z => { if (z.op === '<' && typeof z.lit === 'number' && z.lit !== 0 && cs.some(w => w.op === '>' && w.lit === z.lit) && !cs.some(w => { const r = range(w); return r && ((r[0] < z.lit && r[1] > z.lit) || ((r[0] === z.lit || r[1] === z.lit) && r[2])); })) f('rangeGap', String(z.lit)); }); }
    }
    if (u === 'IF' && g.length === 3) { const s = new Set([text(g[0])]); let e = bare(g[2]); while (isWord(e[0], /^IF$/)) { const q = call(e, 0); if (!q || q.end !== e.length - 1) break; const t = text(q.args[0]); if (s.has(t)) { f('deadBranch', show(q.args[0])); break; } s.add(t); e = bare(q.args[2] || []); } }
    if (/^CALCULATE(?:TABLE)?$/.test(u) && g.length > 1) {
      const v = bare(g[0]); if (u === 'CALCULATE' && v.length === 1 && v[0].k === 'word' && vars.has(v[0].u)) f('varInCalc', v[0].v);
      // Ayrı ayrı yazılan süzgeçler birlikte uygulanır: aynı sütun iki farklı değere eşit olamaz
      const cs = g.slice(1).map(y => { const k = isWord(y[0], /^KEEPFILTERS$/) ? call(y, 0) : null; return compare(k && k.end === y.length - 1 && k.args.length === 1 ? k.args[0] : y); }).filter(z => z && z.col);
      for (let m = 0; m < cs.length; m++) for (let n = m + 1; n < cs.length; n++) if (clash(cs[m], cs[n])) { f('neverTrue', show(cs[m].raw) + ', ' + show(cs[n].raw)); m = cs.length; break; }
    }
    // SUMX ( Satış, SUM ( Satış[Tutar] ) ): her satır için genel toplam yeniden eklenir
    if (ITER.test(u) && g.length >= 2) {
      const e = g[1], own = g[0].length === 1 ? norm(g[0][0].table || g[0][0].v) : null, raw = new Set(); let skip = -1; const hits = [];
      e.forEach((y, k) => { if (k <= skip) return; const q = call(e, k); if (q && /^(?:CALCULATE|CALCULATETABLE)$/.test(y.u)) { skip = q.end; return; } if (q && ITER.test(y.u)) { skip = q.end; return; } if (q && /^(?:FILTER|ADDCOLUMNS|TOPN|RANKX)$/.test(y.u)) { skip = q.end; return; }
        if (q && /^(?:SUM|AVERAGE|COUNT|DISTINCTCOUNT)$/.test(y.u) && q.args.length === 1 && q.args[0].length === 1 && q.args[0][0].k === 'ref') { skip = q.end; const r = q.args[0][0]; if (own && r.table && norm(r.table) === own && !(e[k - 1] && e[k - 1].k === 'op' && (e[k - 1].v === '/' || (e[k - 1].v === '-' && y.u !== 'SUM')))) hits.push([y.v, r]); return; }
        if (y.k === 'ref') raw.add(text([y])); });
      const h = hits.find(([, r]) => !raw.has(text([r]))); if (h && u !== 'COUNTX') f('sumInIter', `${x.v}(${show(g[0])}, … ${h[0]}(${h[1].v}) …)`);
    }
    // SUM ( fiyat ) * SUM ( adet )
    if (c.isMeasure && u === 'SUM' && g.length === 1 && g[0].length === 1 && isOp(a[p.end + 1], '*') && isWord(a[p.end + 2], /^SUM$/)) { const q = call(a, p.end + 2), l = g[0][0], r = q && q.args.length === 1 && q.args[0].length === 1 ? q.args[0][0] : null; if (r && l.k === 'ref' && r.k === 'ref' && l.table && r.table && norm(l.table) === norm(r.table) && norm(l.name) !== norm(r.name)) f('sumProduct', `SUM(${l.v}) * SUM(${r.v})`); }
    if (c.isMeasure && /^COUNTA?$/.test(u) && g.length === 1 && g[0].length === 1 && g[0][0].k === 'ref' && g[0][0].table) countFact(g[0][0], c, f);
    // Geçen yıl için 365 gün geri gitmek: artık yılda bir gün kayar
    if (u === 'DATEADD' && g.length === 3 && g[1].length === 2 && isOp(g[1][0], '-') && /^(?:365|366)$/.test(g[1][1].v) && isWord(g[2][0], /^DAY$/)) f('fixedDays', `-${g[1][1].v} DAY`);
  });
  if (!c.isMeasure) return;
  // ---- Ad ile hesap uyuşmuyor
  const nm = words(c.name).join(' '), tally = {}, P = [...new Set([...nm.matchAll(/\b(YTD|MTD|QTD)\b/gi)].map(m => m[1].toUpperCase()))], fns = new Set(); a.forEach((x, i) => { const m = isOp(a[i + 1], '(') && /^(?:DATES|TOTAL)(YTD|MTD|QTD)$/.exec(x.u || ''); if (m) { fns.add(m[1]); tally[m[1]] = (tally[m[1]] || 0) + 1; } });
  if (P.length === 1 && fns.size && !fns.has(P[0])) f('periodName', { n: P[0], f: [...fns].join(', ') });
  else if (P.length === 1 && tally[P[0]] > 1) { const o = [...fns].find(k => k !== P[0] && tally[k] === 1); if (o && fns.size === 2) f('periodName', { n: P[0], f: o }); }
  const shifts = []; a.forEach((x, i) => { const p = isWord(x, /^(?:DATEADD|PARALLELPERIOD)$/) ? call(a, i) : null; if (p && p.args.length === 3) { const n = p.args[1], v = n.length === 1 && n[0].k === 'num' ? +n[0].v : n.length === 2 && isOp(n[0], '-') && n[1].k === 'num' ? -n[1].v : null; if (v != null && p.args[2][0]) shifts.push([v, p.args[2][0].u]); else shifts.push(null); } });
  const other = a.some(x => isWord(x, /^(?:SAMEPERIODLASTYEAR|PREVIOUS\w+|DATESINPERIOD|DATESBETWEEN)$/)), ly = LAST_YEAR.test(nm), lm = LAST_MONTH.test(nm);
  if (shifts.length && shifts.every(Boolean) && !other && (ly || lm || words(c.name).some(w => /^(?:prev|previous|prior|önceki|geçen)$/i.test(w)))) {
    const said = ((ly ? LAST_YEAR : lm ? LAST_MONTH : /\b(?:prev|previous|prior|önceki|geçen)\b/i).exec(nm) || [c.name])[0];
    const ahead = shifts.find(s => s[0] > 0 && /^(?:YEAR|QUARTER|MONTH)$/.test(s[1]));
    if (ahead && !/next|sonraki|ileri|forward/i.test(nm)) f('periodName', { n: said, f: `+${ahead[0]} ${ahead[1]}` });
    else if (ly && !lm && shifts.every(s => s[0] === -1 && /^(?:MONTH|QUARTER|DAY)$/.test(s[1]))) f('periodName', { n: said, f: `-1 ${shifts[0][1]}` });
    else if (lm && !ly && shifts.every(s => s[0] === -1 && /^(?:YEAR|QUARTER)$/.test(s[1]))) f('periodName', { n: said, f: `-1 ${shifts[0][1]}` });
  }
  // Geçen yıl: TODAY() - 365, MAX(Tarih) - 365. "Son 365 gün" penceresi adında geçen yıl demediği için girmez
  if (ly && !/365|366/.test(c.name)) a.forEach((x, i) => { if (isOp(x, '-') && a[i + 1] && a[i + 1].k === 'num' && /^36[56]$/.test(a[i + 1].v) && !(a[i + 2] && isOp(a[i + 2], '*'))) f('fixedDays', `- ${a[i + 1].v}`); });
  // Biçim zaten yüzdeye çeviriyor: 0,25 → %25. Formül de 100 ile çarpınca %2.500
  if (c.format && /%/.test(String(c.format).replace(/"[^"]*"|\\./g, '')) && a.length > 3 && a[a.length - 1].k === 'num' && +a[a.length - 1].v === 100 && isOp(a[a.length - 2], '*')) f('pctTwice', String(c.format));
}
/** Değer → sonuç eşlemesinde bir dal kopyalanıp sonucu değiştirilmemiş. Kanıt: öteki dallarda etiketin sözcüğü sonuçta geçiyor, burada geçmiyor. */
function sameResult(g, c, f) {
  const B = []; for (let k = 1; k + 1 < g.length; k += 2) { let l = null; const t = bare(g[k]); if (t.length === 1 && t[0].k === 'string') l = t[0]; else { const z = compare(t); if (z && z.op === '=' && typeof z.lit === 'string') l = { val: z.lit.slice(2) }; } B.push({ lab: l ? words(l.val ?? l.v).map(w => w.toLowerCase()).filter(w => w.length > 2) : null, r: text(g[k + 1]), show: show(g[k]), res: show(g[k + 1]), ref: g[k + 1].some(x => x.k === 'ref' && !x.table) }); }
  if (B.length < 3 || B.some(b => !b.lab || !b.lab.length)) return;
  const fits = b => b.lab.some(w => b.r.includes(w) && B.some(o => o !== b && !o.lab.includes(w))), ok = B.filter(fits).length, own = (b, o) => b.lab.some(w => !o.lab.includes(w) && b.r.includes(w));
  for (let i = 1; i < B.length; i++) { const p = B.find((b, j) => j < i && b.r === B[i].r); if (p && B[i].ref && ok >= 2 && ok >= (B.length - 1) * 0.6 && own(p, B[i]) !== own(B[i], p) && B.filter(b => b.r === B[i].r).length === 2) { const w = own(p, B[i]) ? B[i] : p, o = w === p ? B[i] : p, need = w.lab.filter(k => !o.lab.includes(k));
    // Kastedilen ölçü modelde var ve SWITCH'te hiç geçmiyor. Yoksa iki ad aynı ölçüyü bilerek gösteriyordur (Ciro, Hasılat)
    if (!c.measures().some(n => { const q = words(n).map(k => k.toLowerCase()); return need.every(k => q.includes(k)) && !B.some(b => b.r.includes(n.toLowerCase())); })) return;
    f('sameResult', { a: w.show, b: w.res }); return; } }
}
const LINE = /^(?:entry|line|item|detail|history|log|satır|detay|hareket|kalem)$/;
const stem = s => s.toLowerCase().replace(/ies$/, 'y').replace(/(?:s|lar|ler)$/, '');
function countFact(r, c, f) {
  const N = words(c.name).map(stem), dim = c.dimOf(r.table, r.name);
  if (N.some(w => /^(?:unique|distinct|tekil|benzersiz|farklı)$/.test(w))) { f('countFact', `COUNT(${r.v})`); return; }
  if (!dim) return;
  const key = words(r.name).map(stem).filter(w => !/^(?:id|key|no|code|kod|nr|fk|sk|num|number|name|dim|hash)$/.test(w)), fact = new Set(words(r.table).map(stem));
  // "Opportunity Entries" tablosunda fırsat numarası tekrar eder; tablo adındaki satır sözcüğü bunu söyler
  const noun = key[key.length - 1], lines = [...fact].some(w => LINE.test(w)); if (!noun || noun.length < 3 || (fact.has(noun) && (!lines || LINE.test(noun)))) return;
  if (!N.includes(noun) || N.some(w => fact.has(w) && w !== noun && w.length > 3) || N.some(w => w !== noun && /^(?:row|record|transaction|txn|order|line|satır|işlem|kayıt|visit|event|%|per|avg|average|rate|pct)$/.test(w))) return;
  f('countFact', `COUNT(${r.v})`);
}
// ---- Power Query
/** a: tokenizeM çıktısı, st: mSteps (ad → [bas, son)) */
export function queryMistakes(a, st, f) {
  const names = [...st.keys()];
  // Kendisinden önceki adımı işleyen ama hiçbir yerde okunmayan adım: yaptığı iş sonuca girmez
  if (names.length > 2) {
    const reads = new Map(names.map(n => [n, 0])); a.forEach((x, i) => { if (x.t === 'id' && reads.has(x.v) && !(a[i + 1] && a[i + 1].t === 'op' && a[i + 1].v === '=' && st.get(x.v)[0] === i + 2) && !(a[i - 1] && a[i - 1].t === 'op' && a[i - 1].v === '[' && a[i + 1] && a[i + 1].v === ']')) reads.set(x.v, reads.get(x.v) + 1); });
    const lost = names.filter((n, k) => { if (reads.get(n) || !k) return false; const [b, e] = st.get(n); return a[b] && a[b].t === 'id' && /^Table\.(?!Schema|Profile|RowCount|ColumnNames|View)/.test(a[b].v) && a.slice(b, e).some(y => y.t === 'id' && st.has(y.v)); });
    if (lost.length) f('skippedStep', lost.slice(0, 3).join(', '));
  }
  // Table.SelectRows koşulları: and / or. M büyük/küçük harf ayırır ama burada yalnız farklı sabitler aranır
  a.forEach((x, i) => {
    if (x.t !== 'id' || x.v !== 'Table.SelectRows' || !a[i + 1] || a[i + 1].v !== '(') return;
    const t = []; let d = 0; for (let j = i + 1; j < a.length; j++) { const y = a[j]; if (y.t === 'op') { if (/^[([{]$/.test(y.v)) d++; else if (/^[)\]}]$/.test(y.v) && !--d) break; } t.push(y); }
    const k = t.findIndex(y => y.w && y.v === 'each'); if (k < 0) return; const out = [];
    for (let j = k + 1; j < t.length; j++) { const y = t[j]; if (y.t === 'op' && y.v === '[' && t[j + 1] && t[j + 1].t === 'id' && t[j + 2] && t[j + 2].v === ']') { out.push({ k: 'ref', v: `[${t[j + 1].v}]`, name: t[j + 1].v }); j += 2; } else out.push(y.t === 'id' ? { k: 'word', v: y.v, u: y.v.toUpperCase() } : y.t === 'str' ? { k: 'string', v: `"${y.v}"`, val: y.v } : y.t === 'num' ? { k: 'num', v: y.v } : { k: 'op', v: y.v }); }
    conditions(out.filter(y => !(y.k === 'word' && y.v === 'each')), (c, s) => f(c, s.replace(/ && /g, ' and ').replace(/ \|\| /g, ' or ')), y => y.k === 'word' && y.v === 'and', y => y.k === 'word' && y.v === 'or');
  });
}
