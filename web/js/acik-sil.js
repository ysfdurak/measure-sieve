// Measure Sieve · Açık modelden silme planı: ölçü, sütun ve tablo. Yalnız plan çıkarır; silen desktop-dugmesi/measure-sieve.ps1'dir.
// Veri sütunu modelden silinince sorgu onu getirmeye devam eder: aynı planda sorguya "bu sütunları çıkar" adımı da yazılır.
import { CANDIDATE, nodeLabel, norm, removalPlan } from './core.js';

const isImport = m => !m || /^import$/i.test(m), mText = s => '"' + String(s).replace(/"/g, '""') + '"';

/** Sorgunun sonuna sütun çıkarma adımı ekler. let … in Ad biçimindeyse yeni adım olarak, değilse sorgunun tamamı sarılarak. */
export function removeColumnsStep(m, cols, name) {
  const kod = String(m).replace(/\s+$/, ''), d = /^(\s*(?:\/\/[^\n]*\n\s*|\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*let\b[\s\S]*\S)(\s+)in(\s+)(#"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_.]*)$/u.exec(kod), liste = `{${cols.map(mText).join(', ')}}, MissingField.Ignore`;
  if (!d) return `let\n    Onceki =\n${kod}\n    ,\n    #${mText(name)} = Table.RemoveColumns(Onceki, ${liste})\nin\n    #${mText(name)}`;
  let ad = name; for (let i = 2; kod.includes(`#${mText(ad)}`); i++) ad = `${name} ${i}`;
  const son = d[1].slice(d[1].lastIndexOf('\n') + 1), virgul = son.includes('//') ? '\n    ,' : ',', bosluk = (/\n([ \t]+)\S[^\n]*$/.exec(d[1]) || [0, '    '])[1];
  return `${d[1]}${virgul}\n${bosluk}#${mText(ad)} = Table.RemoveColumns(${d[4]}, ${liste})${d[2].includes('\n') ? d[2] : '\n'}in${d[3]}#${mText(ad)}`;
}

/** Tek başına bakınca silinemeyen öğenin nedeni (i18n: lv.no.*) ya da null */
function liveBlock(R, u) {
  const T = R.tables;
  if (u.kind === 'table') {
    const t = T[u.id]; if (t.calcGroup) return 'calcGroup'; if (t.structural.some(s => s.what !== 'relationship')) return 'struct';
    if (t.mUsedBy.size || t.mUsedByExprs.size) return 'query'; return t.calculated || t.queries.length ? null : 'source';
  }
  const n = R.nodes[u.id]; if (n.origin !== 'model') return 'report'; if (n.kind === 'measure' || n.calculated) return null;
  const t = T[n.tableId]; if (!t) return 'source'; if (t.calculated) return 'calcTable';
  if (!t.queries.length || t.parts.length) return 'source'; if (!t.queries.every(x => isImport(x.mode))) return 'direct'; if (t.refresh) return 'refresh'; if (t.mUsedBy.size || t.mUsedByExprs.size) return 'query';
  return null;
}

/** Seçilenlerden açık modelde güvenle silinebilecekler. → { items: [{ tur, tablo, ad }], queries: [{ tablo, bolum, eski, yeni }], units, skipped: [{ label, code }], data } (data: veri de gidiyor mu) */
export function livePlan(R, selection, stepName) {
  const ad = s => (s.kind === 'table' ? `'${R.tables[s.id].name}'` : nodeLabel(R.nodes[s.id])), skipped = [];
  let sel = selection.filter(s => CANDIDATE((s.kind === 'table' ? R.tables : R.nodes)[s.id].status)); const butun = new Set(sel.filter(s => s.kind === 'table' && !liveBlock(R, s)).map(s => s.id)); // bütün olarak giden tablo: içindekiler ayrıca yazılmaz
  sel = sel.filter(s => s.kind === 'table' || !butun.has(R.nodes[s.id].tableId));
  const at = (s, code) => { skipped.push({ label: ad(s), code }); return false; };
  sel = sel.filter(s => { const c = liveBlock(R, s); return c ? at(s, c) : true; });
  // Kalan bir şeyi bozan çıkarılır; biri çıkınca onun kullandıkları da yeniden değerlendirilir
  for (;;) {
    const w = removalPlan(R, sel).warnings.filter(x => !(x.code === 'structural' && x.what === 'relationship' && x.label.startsWith("'"))), kotu = new Map(w.map(x => [x.label, x.code === 'breaks' ? 'breaks' : x.code === 'inReport' ? 'used' : 'struct'])), once = sel.length;
    sel = sel.filter(s => (kotu.has(ad(s)) ? at(s, kotu.get(ad(s))) : true)); if (sel.length === once) break;
  }
  // Tablonun son sütunu kalmalı
  const giden = new Map(); sel.forEach(s => { if (s.kind === 'node' && R.nodes[s.id].kind === 'column') { const k = R.nodes[s.id].tableId; giden.set(k, (giden.get(k) || 0) + 1); } });
  sel = sel.filter(s => { const n = s.kind === 'node' && R.nodes[s.id]; if (!n || n.kind !== 'column') return true; const say = R.tables[n.tableId].nodes.filter(i => R.nodes[i].kind === 'column').length; return giden.get(n.tableId) < say ? true : at(s, 'last'); });
  const units = removalPlan(R, sel).units, items = units.map(u => (u.kind === 'table' ? { tur: 'tablo', tablo: R.tables[u.id].name, ad: R.tables[u.id].name } : { tur: R.nodes[u.id].kind === 'measure' ? 'olcu' : 'sutun', tablo: R.nodes[u.id].table, ad: R.nodes[u.id].name }));
  const pq = new Map(); units.forEach(u => { const n = u.kind === 'node' && R.nodes[u.id]; if (n && n.kind === 'column' && !n.calculated) pq.set(n.tableId, [...(pq.get(n.tableId) || []), n.source || n.name]); });
  const queries = [...pq].flatMap(([id, cols]) => R.tables[id].queries.map(x => ({ tablo: R.tables[id].name, bolum: x.name, eski: x.expr, yeni: removeColumnsStep(x.expr, cols, stepName) })));
  return { items, queries, units, skipped, data: items.some(x => x.tur !== 'olcu'), count: k => items.filter(x => x.tur === k).length };
}

/** Gizlenip bekletilenler: etiket "2027-01-02|0" (gün | önceden gizli miydi) modelin kendi notunda durur, raporla birlikte kaydedilir. → [{ key, item, x, gun, used }], en eskisi başta */
export function waitingItems(R, now = Date.now()) {
  const gun = s => Math.max(0, Math.floor((now - new Date(s.slice(0, 10) + 'T00:00:00').getTime()) / 864e5)) || 0;
  return [...R.tables.filter(x => x.tag).map(x => ({ key: 't:' + x.id, item: { tur: 'tablo', tablo: x.name, ad: x.name }, x })), ...R.nodes.filter(n => n.tag && n.origin === 'model').map(n => ({ key: 'n:' + n.id, item: { tur: n.kind === 'measure' ? 'olcu' : 'sutun', tablo: n.table, ad: n.name }, x: n }))]
    .map(w => ({ ...w, gun: gun(w.x.tag), used: !CANDIDATE(w.x.status) })).sort((a, b) => b.gun - a.gun);
}
/** Seçilenlerden gizlenip etiketlenecekler: kullanılmayan, modelde duran ve daha önce etiketlenmemiş olanlar. Silinemeyen sütun da gizlenebilir. */
export function tagPlan(R, selection) {
  const tb = new Set(selection.filter(s => s.kind === 'table' && CANDIDATE(R.tables[s.id].status)).map(s => s.id));
  return [...[...tb].filter(i => !R.tables[i].tag).map(i => ({ tur: 'tablo', tablo: R.tables[i].name, ad: R.tables[i].name })), ...selection.filter(s => s.kind === 'node').map(s => R.nodes[s.id]).filter(n => CANDIDATE(n.status) && n.origin === 'model' && !n.tag && !tb.has(n.tableId)).map(n => ({ tur: n.kind === 'measure' ? 'olcu' : 'sutun', tablo: n.table, ad: n.name }))];
}

/** Silmeden önce ve sonra çalışacak sorgular: görsellerin kendi sorguları; görselde doğrudan durmayan ama raporda kullanılan ölçüler tek başına. */
export function checkQueries(R, plan, visuals, extra = 100) {
  const gider = new Set(plan.items.map(x => norm(x.tablo) + '|' + norm(x.ad))), kalir = n => !gider.has(norm(n.table) + '|' + norm(n.name)) && !gider.has(norm(n.table) + '|' + norm(n.table));
  const l = visuals.filter(v => [...v.meas, ...v.cols].every(kalir)), var_ = new Set(l.flatMap(v => v.meas.map(m => m.id)));
  R.nodes.filter(n => n.kind === 'measure' && n.origin === 'model' && !var_.has(n.id) && !CANDIDATE(n.status) && kalir(n)).slice(0, extra).forEach(n => l.push({ id: 'o' + n.id, label: nodeLabel(n), dax: `EVALUATE ROW("v", [${n.name.replace(/]/g, ']]')}])` }));
  return l.map(v => ({ id: v.id, label: v.label, dax: v.dax, ...(v.plain && v.plain !== v.dax ? { duz: v.plain } : {}), ...(v.skipped && v.skipped.length ? { eksik: true } : {}) }));
}
