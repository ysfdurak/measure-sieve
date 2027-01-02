// Measure Sieve · Açık modeli düzenleme: ad değiştirme, tekrarlanan ölçüleri birleştirme, toplu özellik.
// Yalnız plan çıkarır; modeli desktop-dugmesi/measure-sieve.ps1 değiştirir. Etkisi tam bilinmeyen iş önerilmez, nedeni söylenir.
// Power BI, dışarıdan değişen adı görsellere taşımaz (görsel kırılır): görselde kullanılan ölçünün adı buradan değişmez, ölçü birleştirilmez.
import { tokenizeDax, foldName } from './core.js';

const model = n => n.kind === 'measure' && n.origin === 'model';
export const editable = R => R.nodes.filter(model).sort((a, b) => (a.table || '').localeCompare(b.table || '') || a.name.localeCompare(b.name));
const refs = (expr, n) => tokenizeDax(expr).filter(k => k.t === 'ref' && foldName(k.name) === foldName(n.name));

/** Formüldeki n başvurularını yeni ada (ve verilirse yeni tabloya) çevirir; yorum ve metin içi değişmez.
 *  Ölçü adı modelde tektir (blocker denetler): başka tablo adıyla yazılmış 'Satış'[Ölçü] de aynı ölçüdür, önündeki ad durur. */
export function renameRefs(expr, n, name, table = null, other = null) {
  return tokenizeDax(expr).map(k => {
    if (k.t !== 'ref' || foldName(k.name) !== foldName(n.name) || (other && k.table != null && other.has(foldName(k.table)))) return k.v; // other: aynı adlı sütunu olan tablolar
    const kose = '[' + k.name.replace(/]/g, ']]') + ']', bas = k.v.slice(0, k.v.length - kose.length), yeni = '[' + name.replace(/]/g, ']]') + ']';
    if (k.table == null) return yeni;
    return table == null || table === n.table || foldName(k.table) !== foldName(n.table) ? bas + yeni : `'${table.replace(/'/g, "''")}'${yeni}`;
  }).join('');
}

/** n'in adını değiştirmeyi (ya da onu başkasıyla birleştirmeyi) engelleyen neden: { code, names }. Yoksa null. */
export function blocker(R, n) {
  if (!model(n)) return { code: 'kind', names: [] };
  if (n.usages.length) return { code: 'visual', names: [...new Set(n.usages.map(u => u.page).filter(Boolean))] };
  if (n.textRefs.length) return { code: 'text', names: n.textRefs.map(x => x.name) };
  if (n.structural.length) return { code: 'struct', names: [...new Set(n.structural.map(s => s.label))] };
  const tb = R.tables.filter(x => x.usesNodes && x.usesNodes.has(n.id)); if (tb.length) return { code: 'table', names: tb.map(x => x.name) };
  const by = [...n.usedBy].map(i => R.nodes[i]), rep = by.filter(x => x.origin !== 'model'), col = by.filter(x => x.kind === 'column');
  if (rep.length) return { code: 'report', names: rep.map(x => x.name) };
  if (col.length) return { code: 'column', names: col.map(x => `${x.table}[${x.name}]`) };
  // KPI hedefi, dinamik biçim ve ayrıntı satırları ayrı alanlardır; orada geçiyorsa formülü değiştirmek yetmez (ölçünün kendi biçiminde geçen adı da)
  const more = [n, ...by].filter(x => refs(x.extras, n).length || (x !== n && !refs(x.expr, n).length)); if (more.length) return { code: 'more', names: more.map(x => x.name) };
  if (R.nodes.some(x => x !== n && foldName(x.name) === foldName(n.name))) return { code: 'sameCol', names: [n.name] };
  return null;
}

/** Ad değiştirme planı: { edits, blocked }. Modelin tamamı doğru kalır: adı kullanan her formül birlikte değişir. */
export function renamePlan(R, id, name) {
  const n = R.nodes[id], yeni = String(name || '').trim(); if (!n) return { edits: [], blocked: { code: 'kind', names: [] } };
  if (!yeni || /[\u0000-\u001f]/.test(yeni) || yeni.length > 100) return { edits: [], blocked: { code: 'badName', names: [] } };
  if (yeni === n.name) return { edits: [], blocked: { code: 'same', names: [] } };
  const dolu = R.nodes.find(x => x !== n && foldName(x.name) === foldName(yeni) && (x.kind === 'measure' || x.table === n.table)); if (dolu) return { edits: [], blocked: { code: 'taken', names: [dolu.kind === 'column' ? `${dolu.table}[${dolu.name}]` : dolu.name] } };
  const b = blocker(R, n); if (b) return { edits: [], blocked: b };
  const f = [...n.usedBy].map(i => R.nodes[i]).map(x => ({ tur: 'formul', tablo: x.table, ad: x.name, eski: x.expr, yeni: renameRefs(x.expr, n, yeni) }));
  return { edits: [...f, { tur: 'ad', tablo: n.table, ad: n.name, eski: n.name, yeni }], blocked: null };
}

/** Birebir aynı ölçü grupları: biri kalır, ötekiler silinir ve onları kullanan formüller kalana bağlanır. → [{ keep, drop, skip: [{ node, why }], edits }] */
export function mergePlans(R) {
  return R.duplicates.map(g => {
    const l = g.map(i => R.nodes[i]).filter(model); if (l.length < 2) return null;
    const dur = new Map(l.map(n => [n, blocker(R, n)]));   // silinemeyen varsa kalan o olur
    const keep = [...l].sort((a, b) => Number(!!dur.get(b)) - Number(!!dur.get(a)) || b.usages.length - a.usages.length || b.usedBy.size - a.usedBy.size || Number(a.hidden) - Number(b.hidden) || a.id - b.id)[0], drop = [], skip = [];
    for (const n of l) if (n !== keep) { const b = dur.get(n); if (b) skip.push({ node: n, why: b }); else drop.push(n); }
    const f = new Map(); // aynı formül iki silinen ölçüyü de kullanabilir: değişiklikler üst üste konur
    for (const d of drop) for (const i of d.usedBy) if (!drop.includes(R.nodes[i])) f.set(i, renameRefs(f.has(i) ? f.get(i) : R.nodes[i].expr, d, keep.name, keep.table));
    return { keep, drop, skip, edits: drop.length ? [...[...f].map(([i, yeni]) => ({ tur: 'formul', tablo: R.nodes[i].table, ad: R.nodes[i].name, eski: R.nodes[i].expr, yeni })), ...drop.map(d => ({ tur: 'sil', tablo: d.table, ad: d.name, eski: d.name, yeni: keep.name }))] : [] };
  }).filter(Boolean);
}

/** Toplu özellik: boş bırakılan alan değişmez; değeri zaten aynı olan ölçü listeye girmez. p: { folder, format, description, hidden: '' | 'true' | 'false' } */
export function propPlan(R, ids, p) {
  const out = [], koy = (n, tur, eski, yeni) => { if (yeni !== '' && yeni !== eski) out.push({ tur, tablo: n.table, ad: n.name, eski, yeni }); };
  const s = k => String(p[k] == null ? '' : p[k]).trim();
  for (const id of ids) {
    const n = R.nodes[id]; if (!n || !model(n)) continue;
    koy(n, 'klasor', n.folder || '', s('folder')); koy(n, 'aciklama', n.description || '', s('description')); koy(n, 'gizleolcu', String(!!n.hidden), s('hidden'));
    if (!(n.more && n.more.format)) koy(n, 'bicim', n.format || '', s('format'));   // dinamik biçimi olan ölçünün biçim dizesi kullanılmaz
  }
  return out;
}

const tek = x => String(x).replace(/\s+/g, ' ').trim();
export function editText(t, x) { return t('ed.t.' + x.tur, { ad: x.ad, eski: tek(x.eski) || t('ed.none'), yeni: tek(x.yeni) }); }
export const blockText = (t, b) => t('ed.b.' + b.code, { list: (b.names.slice(0, 4).join(', ') || '—') + (b.names.length > 4 ? ` +${b.names.length - 4}` : ''), n: b.names.length });
