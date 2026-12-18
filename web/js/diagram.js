// Measure Sieve · ilişki diyagramı (Belgele modu)
// DOM kullanmaz; SVG metni üretir. Web arayüzü ve indirilen devir belgesi aynı çizimi kullanır.
// Dış kütüphane yok (sitenin "dış bağımlılık yok" ilkesi ve CSP). Tüm adlar kaçışlanır.
//
// Yerleşim: olgu tabloları (ilişkinin "çok" tarafı) ortada, boyutlar sağda ve solda,
// boyutun boyutu (kar tanesi şeması) bir sütun daha dışarıda. Filtre yönü okla, pasif ilişki kesik çizgiyle.

import { norm } from './core.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const DIAGRAM_MAX = 40;
/** Tablonun modeldeki sütun ve ölçü sayısı; raporun içinde tanımlanan ölçüler ayrı sayılır (bütün belgede aynı sayı). */
export function tableCounts(res, t) {
  const a = t.nodes.map(id => res.nodes[id]), m = a.filter(n => n.kind === 'measure');
  return { columns: a.length - m.length, measures: m.filter(n => n.origin === 'model').length, reportMeasures: m.filter(n => n.origin !== 'model').length };
}
const W = 176, H = 46, GAPY = 18, COLW = 250, PAD = 24;

/** Diyagramda yer alacak tablolar ve konumları. Çizilemeyecek kadar büyükse null. */
export function relationshipLayout(res) {
  const rels = (res.relationships || []).filter(r => r.fromTable && r.toTable);
  const byName = new Map(res.tables.filter(t => !t.system).map(t => [norm(t.name), t]));
  const names = [...new Set(rels.flatMap(r => [norm(r.fromTable), norm(r.toTable)]))].filter(k => byName.has(k));
  if (!names.length) return { nodes: [], edges: [], width: 0, height: 0 };
  if (names.length > DIAGRAM_MAX) return null;
  const score = new Map(names.map(k => [k, 0])), adj = new Map(names.map(k => [k, new Set()]));
  rels.forEach(r => {
    const a = norm(r.fromTable), b = norm(r.toTable); if (!score.has(a) || !score.has(b)) return;
    adj.get(a).add(b); adj.get(b).add(a);
    if (r.fromCard === 'many' && r.toCard !== 'many') { score.set(a, score.get(a) + 1); score.set(b, score.get(b) - 1); }
    if (r.toCard === 'many' && r.fromCard !== 'many') { score.set(b, score.get(b) + 1); score.set(a, score.get(a) - 1); }
  });
  let facts = names.filter(k => score.get(k) > 0);
  if (!facts.length) facts = [names.reduce((b, k) => (adj.get(k).size > adj.get(b).size ? k : b), names[0])];
  // Olgulardan uzaklık (BFS); bağlantısız parçalar kendi merkezini alır
  const dist = new Map(); facts.forEach(f => dist.set(f, 0));
  const q = [...facts];
  while (q.length) { const k = q.shift(); adj.get(k).forEach(n => { if (!dist.has(n)) { dist.set(n, dist.get(k) + 1); q.push(n); } }); }
  names.forEach(k => { if (!dist.has(k)) { dist.set(k, 0); facts.push(k); } });
  facts.sort((a, b) => adj.get(b).size - adj.get(a).size || a.localeCompare(b));
  const factIdx = new Map(facts.map((f, i) => [f, i]));
  // Her boyutun "sahibi": en yakın olgu; sağ/sol, sahibine göre dengelenir
  const owner = new Map(); facts.forEach(f => owner.set(f, f));
  [...names].sort((a, b) => dist.get(a) - dist.get(b)).forEach(k => {
    if (owner.has(k)) return;
    const p = [...adj.get(k)].filter(n => dist.get(n) === dist.get(k) - 1 && owner.has(n)).sort((a, b) => (factIdx.get(owner.get(a)) ?? 0) - (factIdx.get(owner.get(b)) ?? 0))[0];
    owner.set(k, p ? owner.get(p) : facts[0]);
  });
  const side = new Map(); let lr = 0;
  [...names].filter(k => dist.get(k) === 1).sort((a, b) => factIdx.get(owner.get(a)) - factIdx.get(owner.get(b)) || a.localeCompare(b)).forEach(k => { side.set(k, lr++ % 2 === 0 ? -1 : 1); });
  const sideOf = k => { if (dist.get(k) === 0) return 0; if (side.has(k)) return side.get(k); const p = [...adj.get(k)].find(n => dist.get(n) === dist.get(k) - 1); const s = p ? sideOf(p) : 1; side.set(k, s || 1); return side.get(k); };
  const cols = new Map();
  names.forEach(k => { const c = dist.get(k) === 0 ? 0 : sideOf(k) * dist.get(k); if (!cols.has(c)) cols.set(c, []); cols.get(c).push(k); });
  cols.forEach(list => list.sort((a, b) => (factIdx.get(owner.get(a)) ?? 0) - (factIdx.get(owner.get(b)) ?? 0) || a.localeCompare(b)));
  const keys = [...cols.keys()].sort((a, b) => a - b), minC = keys[0];
  const tallest = Math.max(...[...cols.values()].map(l => l.length));
  const height = PAD * 2 + tallest * H + (tallest - 1) * GAPY;
  const nodes = [];
  keys.forEach(c => {
    const list = cols.get(c), colH = list.length * H + (list.length - 1) * GAPY, y0 = (height - colH) / 2;
    list.forEach((k, i) => {
      const t = byName.get(k), n = tableCounts(res, t);
      nodes.push({ key: k, table: t.id, name: t.name, x: PAD + (c - minC) * COLW, y: y0 + i * (H + GAPY), fact: dist.get(k) === 0, columns: n.columns, measures: n.measures });
    });
  });
  const pos = new Map(nodes.map(n => [n.key, n]));
  const edges = rels.map((r, i) => ({ i, a: pos.get(norm(r.fromTable)), b: pos.get(norm(r.toTable)), r })).filter(e => e.a && e.b);
  // Aynı sütundaki iki tablo arasındaki ilişki sağa doğru bir yay çizer; yay kesilmesin diye en sağda pay bırak
  const sameCol = edges.some(e => e.a.x === e.b.x);
  const width = PAD * 2 + (keys[keys.length - 1] - minC) * COLW + W + (sameCol ? 56 : 0);
  routeEdges(nodes, edges);
  return { nodes, edges, width, height };
}

/**
 * Çizgilerin yolu: e.segs = [[x0,y0,c1x,c1y,c2x,c2y,x1,y1], …] (kübik eğriler).
 * Hiçbir çizgi iki ucundaki kutular dışında bir kutunun arkasından geçmez: arada sütun varsa kutuların arasındaki
 * boşluktan dolaşır. Kutunun aynı kenarına gelen çizgiler yan yana dizilir (pasif ilişki aktifin altında kaybolmasın).
 */
function routeEdges(nodes, edges) {
  const cols = new Map(); nodes.forEach(n => { if (!cols.has(n.x)) cols.set(n.x, []); cols.get(n.x).push(n); });
  // Kenar başına bağlantı noktaları, karşı ucun yüksekliğine göre sıralı
  const ports = new Map(), put = (n, o, e) => { const k = n.key + (o.x < n.x ? '<' : '>'); if (!ports.has(k)) ports.set(k, []); ports.get(k).push({ e, n, y: o.y }); };
  edges.forEach(e => { put(e.a, e.b, e); if (e.a !== e.b) put(e.b, e.a, e); });
  const portY = new Map();
  ports.forEach(l => { const gap = Math.min(15, (H - 8) / l.length); l.sort((p, q) => p.y - q.y || p.e.i - q.e.i).forEach((p, i) => portY.set(p.e.i + '|' + p.n.key, p.n.y + H / 2 + (i - (l.length - 1) / 2) * gap)); });
  const lanes = new Map(); let bow = 0;
  const curve = (x0, y0, x1, y1) => { const m = (x1 - x0) / 2; return [x0, y0, x0 + m, y0, x1 - m, y1, x1, y1]; };
  edges.forEach(e => {
    const { a, b } = e, ay = portY.get(e.i + '|' + a.key), by = portY.get(e.i + '|' + b.key);
    if (a.x === b.x) { const x = a.x + W, d = 44 + (bow++ % 4) * 9; e.segs = [[x, ay, x + d, ay, x + d, by, x, by]]; return; }
    const dir = Math.sign(b.x - a.x), side = (x, out) => (out === (dir > 0) ? x + W : x);
    e.segs = []; let x = side(a.x, true), y = ay;
    [...cols.keys()].filter(c => (c - a.x) * dir > 0 && (b.x - c) * dir > 0).sort((p0, p1) => (p0 - p1) * dir).forEach(c => {
      const list = cols.get(c), free = [list[0].y - GAPY / 2, ...list.map(n => n.y + H + GAPY / 2)], want = (y + by) / 2;
      const ch = free.reduce((m, v) => (Math.abs(v - want) < Math.abs(m - want) ? v : m)), k = c + '|' + ch, n = lanes.get(k) || 0; lanes.set(k, n + 1);
      const cy = ch + [0, 5, -5][n % 3], from = side(c, false), to = side(c, true);
      e.segs.push(curve(x, y, from, cy), [from, cy, from, cy, to, cy, to, cy]); x = to; y = cy;
    });
    e.segs.push(curve(x, y, side(b.x, false), by));
  });
}

/**
 * SVG metni. labels: { many, one, title, cols(c, m) } — dil dosyasından gelir.
 * opts.link(tableId) verilirse kutular tıklanabilir (data-table) olur.
 */
export function relationshipSvg(layout, labels, opts = {}) {
  if (!layout || !layout.nodes.length) return '';
  const { nodes, edges, width, height } = layout;
  const short = s => (s.length > 22 ? s.slice(0, 21) + '…' : s);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" class="reldiagram" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="${opts.link ? 'group' : 'img'}" aria-label="${esc(labels.title)}">`);
  parts.push(`<defs><marker id="ms-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>`);
  // Çizgiler önce (kutuların altında kalsın)
  edges.forEach(e => {
    const { a, b, r } = e;
    const [ax, ay] = e.segs[0], [bx, by] = e.segs[e.segs.length - 1].slice(6);
    const d = `M${ax} ${ay}` + e.segs.map(s => `C${s.slice(2).join(' ')}`).join('');
    const risky = r.crossFilter === 'both' || (r.fromCard === 'many' && r.toCard === 'many');
    // Filtre yönü: "bir" tarafından "çok" tarafına. Çift yönde iki ok.
    const toFrom = r.toCard === 'one' && r.fromCard !== 'one';
    const markEnd = r.crossFilter === 'both' || toFrom ? ' marker-start="url(#ms-arrow)"' : '';
    const markStart = r.crossFilter === 'both' || !toFrom ? ' marker-end="url(#ms-arrow)"' : '';
    parts.push(`<path class="rel${risky ? ' risky' : ''}${r.active ? '' : ' inactive'}" d="${d}" fill="none"${markEnd}${markStart}><title>${esc(`${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`)}</title></path>`);
    const card = c => (c === 'one' ? '1' : '*');
    const off = (x, toward) => x + (toward >= x ? 10 : -10); // aynı sütundaki ilişki sağdan çıkar
    parts.push(`<text class="card" x="${off(ax, bx)}" y="${ay - 4}" text-anchor="${bx >= ax ? 'start' : 'end'}">${card(r.fromCard)}</text>`);
    parts.push(`<text class="card" x="${off(bx, ax)}" y="${by - 4}" text-anchor="${ax >= bx ? 'start' : 'end'}">${card(r.toCard)}</text>`);
  });
  nodes.forEach(n => {
    const link = opts.link ? ` data-table="${esc(n.table)}" tabindex="0" role="button" aria-label="${esc(n.name)}: ${esc(labels.cols(n.columns, n.measures))}"` : '';
    parts.push(`<g class="tbl${n.fact ? ' fact' : ''}"${link}><title>${esc(n.name)}</title><rect x="${n.x}" y="${n.y}" width="${W}" height="${H}" rx="8"/>`
      + `<text class="tname" x="${n.x + 12}" y="${n.y + 19}">${esc(short(n.name))}</text>`
      + `<text class="tsub" x="${n.x + 12}" y="${n.y + 36}">${esc(labels.cols(n.columns, n.measures))}</text></g>`);
  });
  parts.push('</svg>');
  return parts.join('');
}

/** Diyagram için gömülü stil (indirilen belgede de aynı görünsün). Renkler CSS değişkeniyle değiştirilebilir. */
export const DIAGRAM_CSS = `.reldiagram{max-width:100%;height:auto;color:var(--dg-line,#64748b);font-family:inherit}
.reldiagram .rel{stroke:var(--dg-line,#64748b);stroke-width:1.4}
.reldiagram .rel.risky{stroke:var(--dg-warn,#b45309);color:var(--dg-warn,#b45309);stroke-width:2}
.reldiagram .rel.inactive{stroke-dasharray:6 5}
.reldiagram .card{font-size:12px;fill:var(--dg-muted,#475569)}
.reldiagram .tbl rect{fill:var(--dg-box,#fff);stroke:var(--dg-line,#64748b);stroke-width:1.2}
.reldiagram .tbl.fact rect{stroke:var(--dg-accent,#0b6478);stroke-width:2;fill:var(--dg-accent-bg,#e8f3f5)}
.reldiagram .tbl[role=button]{cursor:pointer}
.reldiagram .tbl[role=button]:hover rect,.reldiagram .tbl[role=button]:focus rect{stroke:var(--dg-accent,#0b6478);stroke-width:2.4}
.reldiagram .tname{font-size:13.5px;font-weight:600;fill:var(--dg-ink,#0f172a)}
.reldiagram .tsub{font-size:11.5px;fill:var(--dg-muted,#475569)}`;
