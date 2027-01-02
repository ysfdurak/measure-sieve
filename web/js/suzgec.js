// Measure Sieve · Rapor dosyasındaki süzgeçleri DAX'a çevirir: görsel, sayfa, rapor süzgeci ve sayfadaki dilimleyicilerin kayıtlı seçimi.
// Çevrilemeyen süzgeç sessizce atlanmaz: nedeniyle listelenir, o görselin sonucu "süzgecinin bir bölümü uygulanmadı" diye söylenir.
import { norm } from './core.js';

const dStr = s => '"' + String(s).replace(/"/g, '""') + '"', dCol = (t, c) => `'${String(t).replace(/'/g, "''")}'[${String(c).replace(/]/g, ']]')}]`;
const KIYAS = ['=', '>', '>=', '<', '<='], TOPLA = { 0: 'SUM', 1: 'AVERAGE', 2: 'DISTINCTCOUNT', 3: 'MIN', 4: 'MAX', 5: 'COUNTA' };
class Cevrilmez extends Error {}
const olmaz = why => { throw new Cevrilmez(why); };

/** 'metin' · 12L · 1.5D · 3.2M · datetime'…' · true · null → DAX değeri */
export function literalDax(v) {
  const s = String(v ?? '').trim(); let m;
  if (/^null$/i.test(s)) return 'BLANK()'; if (/^(true|false)$/i.test(s)) return s.toUpperCase() + '()';
  if ((m = /^'([\s\S]*)'$/.exec(s))) return dStr(m[1].replace(/''/g, "'"));
  if ((m = /^(-?\d+(?:\.\d+)?(?:E[+-]?\d+)?)[LDM]?$/i.exec(s))) return m[1];
  if ((m = /^datetime'(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?)?'$/i.exec(s))) { const [, y, a, g, H, M, S, k] = m; if (k && +k) olmaz('literal'); return `DATE(${+y}, ${+a}, ${+g})` + (+(H || 0) || +(M || 0) || +(S || 0) ? ` + TIME(${+H}, ${+M}, ${+S})` : ''); }
  return olmaz('literal');
}
/** Zaman birimi: 0 gün, 1 hafta, 2 ay, 3 yıl, 5 saniye. Haftanın ilk günü takvime göre değişir: hafta eklenir, hafta başı çevrilmez. */
const ekle = (x, n, u) => (u === 0 ? `(${x}) + ${n}` : u === 1 ? `(${x}) + ${7 * n}` : u === 2 ? `EDATE(${x}, ${n})` : u === 3 ? `EDATE(${x}, ${12 * n})` : u === 5 ? `(${x}) + ${n} * TIME(0, 0, 1)` : olmaz('unit'));
const basi = (x, u) => (u === 0 ? `TRUNC(${x})` : u === 2 ? `DATE(YEAR(${x}), MONTH(${x}), 1)` : u === 3 ? `DATE(YEAR(${x}), 1, 1)` : u === 5 ? x : olmaz('unit'));
/** Değer ifadesi → { dax, son } (son: aralığın bittiği yer, dahil değil) */
function deger(e, ad) {
  if (e && e.Literal) return { dax: literalDax(e.Literal.Value) };
  if (e && e.Now) return { dax: 'NOW()' };
  // Son tarihe göre kayan aralık: sütunun bütün verideki en büyük (en küçük) değeri
  if (e && e.ScopedEval && !(e.ScopedEval.Scope || []).length && e.ScopedEval.Expression.Aggregation) return { dax: `CALCULATE(${ad(e.ScopedEval.Expression).dax}, REMOVEFILTERS())` };
  if (e && e.DateAdd) { const x = deger(e.DateAdd.Expression, ad); return { dax: ekle(x.dax, e.DateAdd.Amount, e.DateAdd.TimeUnit) }; }
  if (e && e.DateSpan) { const u = e.DateSpan.TimeUnit, x = basi(deger(e.DateSpan.Expression, ad).dax, u); return { dax: x, son: ekle(x, 1, u) }; }
  return olmaz('value');
}

/** Koşulun tamamı. ad: alan ifadesi → { kind: 'col' | 'meas', dax, key } */
function kosul(c, ad, kul) {
  if (!c || typeof c !== 'object') return olmaz('empty');
  const al = e => { const a = ad(e); kul.set(a.dax, a); return a.dax; };
  if (c.And) return `(${kosul(c.And.Left, ad, kul)} && ${kosul(c.And.Right, ad, kul)})`; if (c.Or) return `(${kosul(c.Or.Left, ad, kul)} || ${kosul(c.Or.Right, ad, kul)})`;
  if (c.Not) return `NOT (${kosul(c.Not.Expression, ad, kul)})`;
  if (c.In) {
    if (!c.In.Values) olmaz('subquery'); const s = c.In.Expressions.map(al), satir = c.In.Values.map(r => r.map(x => deger(x, ad).dax)); if (!satir.length) return 'FALSE()';
    if (s.length === 1) { const bos = satir.some(r => r[0] === 'BLANK()'), dolu = satir.filter(r => r[0] !== 'BLANK()').map(r => r[0]); return '(' + [dolu.length && `${s[0]} IN {${dolu.join(', ')}}`, bos && `ISBLANK(${s[0]})`].filter(Boolean).join(' || ') + ')'; }
    return `(${satir.map(r => '(' + r.map((v, i) => (v === 'BLANK()' ? `ISBLANK(${s[i]})` : `${s[i]} = ${v}`)).join(' && ') + ')').join(' || ')})`;
  }
  if (c.Comparison) {
    const k = c.Comparison.ComparisonKind, l = al(c.Comparison.Left), r = deger(c.Comparison.Right, ad), op = KIYAS[k] || olmaz('comparison');
    if (r.son) return k === 0 ? `(${l} >= ${r.dax} && ${l} < ${r.son})` : k === 1 ? `${l} >= ${r.son}` : k === 2 ? `${l} >= ${r.dax}` : k === 3 ? `${l} < ${r.dax}` : `${l} < ${r.son}`;
    return r.dax === 'BLANK()' ? (k === 0 ? `ISBLANK(${l})` : olmaz('comparison')) : `${l} ${op} ${r.dax}`;
  }
  if (c.Between) { const x = al(c.Between.Expression), a = deger(c.Between.LowerBound, ad), b = deger(c.Between.UpperBound, ad); return `(${x} >= ${a.dax} && ${x} ${b.son ? '<' : '<='} ${b.son || b.dax})`; }
  if (c.Contains) return `SEARCH(${deger(c.Contains.Right).dax}, ${al(c.Contains.Left)}, 1, 0) > 0`; if (c.StartsWith) return `SEARCH(${deger(c.StartsWith.Right).dax}, ${al(c.StartsWith.Left)}, 1, 0) = 1`;
  return olmaz(Object.keys(c)[0] || 'empty');
}

/** Bir süzgecin Where koşulları → { tables: [DAX tablosu], having: [{ name?, dax }] }; çevrilemezse Cevrilmez fırlatır */
function tekSuzgec(res, f, acik) {
  const al = {}, alt = {}; (f.From || []).forEach(x => { if (x.Entity) al[x.Name] = x.Entity; else if (x.Expression && x.Expression.Subquery) alt[x.Name] = x.Expression.Subquery.Query; });
  const bul = (kind, tb, name) => res.nodes.find(n => n.kind === kind && norm(n.name) === norm(name) && (kind === 'measure' || norm(n.table) === norm(tb)));
  const kaynak = (e, a) => { const sr = e && e.Expression && e.Expression.SourceRef; return sr ? sr.Entity || a[sr.Source] : null; };
  const alan = (a = al) => e => {
    if (e.Column) { const n = bul('column', kaynak(e.Column, a), e.Column.Property); return n ? { kind: 'col', table: n.table, dax: dCol(n.table, n.name) } : olmaz('field'); }
    if (e.Measure) { const n = bul('measure', null, e.Measure.Property); return n && n.origin === 'model' ? { kind: 'meas', dax: `[${n.name.replace(/]/g, ']]')}]` } : olmaz('field'); }
    if (e.Aggregation) { const i = alan(a)(e.Aggregation.Expression), fn = TOPLA[e.Aggregation.Function]; return fn && i.kind === 'col' ? { kind: 'meas', dax: `${fn}(${i.dax})` } : olmaz('aggregation'); }
    if (e.HierarchyLevel) { const h = e.HierarchyLevel.Expression && e.HierarchyLevel.Expression.Hierarchy, tb = h && res.tables.find(t => norm(t.name) === norm(kaynak(h, a))), hi = tb && (tb.hierarchies || []).find(x => norm(x.name) === norm(h.Hierarchy)), lv = hi && hi.levels.find(x => norm(x.name) === norm(e.HierarchyLevel.Level)), n = lv && bul('column', tb.name, lv.column); return n ? { kind: 'col', table: n.table, dax: dCol(n.table, n.name) } : olmaz('hierarchy'); }
    return olmaz(Object.keys(e)[0]);
  };
  const out = { tables: [], having: [] };
  for (const w of f.Where || []) {
    const c = w.Condition || {};
    if (c.In && c.In.Table) { // İlk N: alt sorgu, görselin öteki süzgeçleriyle birlikte sıralanır
      const s = alt[c.In.Table.SourceRef && c.In.Table.SourceRef.Source]; if (!s || !s.Top || (s.OrderBy || []).length !== 1 || (s.Where || []).length || c.In.Expressions.length !== 1) olmaz('topN');
      const ic = {}; (s.From || []).forEach(x => { if (x.Entity) ic[x.Name] = x.Entity; }); const k = alan()(c.In.Expressions[0]), o = alan(ic)(s.OrderBy[0].Expression); if (k.kind !== 'col' || o.kind !== 'meas') olmaz('topN');
      out.tables.push({ topN: true, dax: () => `TREATAS(SELECTCOLUMNS(TOPN(${+s.Top}, SUMMARIZECOLUMNS(${[k.dax, ...acik(), `"__o", ${o.dax}`].join(', ')}), [__o], ${s.OrderBy[0].Direction === 1 ? 1 : 0}), "__k", ${k.dax}), ${k.dax})` }); continue;
    }
    const kul = new Map(), d = kosul(c, alan(), kul), K = [...kul.values()], col = K.filter(x => x.kind === 'col'), me = K.filter(x => x.kind === 'meas');
    if (col.length && me.length) olmaz('mixed');
    if (me.length) out.having.push({ measures: me.map(x => x.dax), dax: d });
    else if (!col.length) olmaz('empty'); else if (new Set(col.map(x => x.table)).size > 1) olmaz('tables');
    else out.tables.push({ dax: () => `FILTER(KEEPFILTERS(${col.length === 1 ? `VALUES(${col[0].dax})` : `ALL(${col.map(x => x.dax).join(', ')})`}), ${d})` });
  }
  return out;
}

/** Bir görsele uygulanan süzgeçler. → { tables: [metin], having: [{ measures, dax }], skipped: [{ type, why }], n } */
export function visualFilters(res, report, page, id) {
  const rep = (res.reports || []).find(r => r.name === report), S = rep && rep.filters, out = { tables: [], having: [], skipped: [], n: 0 }; if (!S) return out;
  const g = S.visuals.find(v => v.id === id && v.page === page), P = S.pages.find(p => (g ? p.sec === g.sec : p.page === page)), kapali = new Set(P ? P.off.filter(([, h]) => h === id).map(([k]) => k) : []);
  const hepsi = [...S.report, ...(P ? P.filters : []), ...(g ? g.filters : []), ...S.visuals.filter(v => v !== g && P && v.sec === P.sec && v.slicer && !kapali.has(v.id)).map(v => ({ type: 'Slicer', filter: v.slicer }))].filter(f => f && f.filter && (f.filter.Where || []).length), T = [];
  const duz = () => T.filter(t => !t.topN).map(t => t.dax());
  for (const f of hepsi) { out.n++; try { const k = tekSuzgec(res, f.filter, duz); T.push(...k.tables); out.having.push(...k.having); } catch (e) { if (!(e instanceof Cevrilmez)) throw e; out.skipped.push({ type: f.type || '?', why: e.message }); } }
  out.tables = T.map(t => t.dax()); return out;
}
/** Görselin sorgusu: süzgeçler uygulanmış hâli */
export function filteredQuery(cols, meas, F, limit = 500) {
  const H = [...new Set(F.having.flatMap(h => h.measures))], ad = new Map(H.map((m, i) => [m, `__h${i + 1}`]));
  const ic = `SUMMARIZECOLUMNS(${[...cols, ...F.tables, ...meas.map((m, i) => `"m${i + 1}", ${m}`), ...H.map(m => `"${ad.get(m)}", ${m}`)].join(', ')})`;
  const kos = F.having.map(h => h.measures.reduce((d, m) => d.split(m).join(`[${ad.get(m)}]`), h.dax)).join(' && '), t = kos ? `FILTER(${ic}, ${kos})` : ic;
  return cols.length ? `EVALUATE TOPN(${limit}, ${t}, ${cols.map(c => c + ', 1').join(', ')}) ORDER BY ${cols.join(', ')}` : `EVALUATE ${t}`;
}
