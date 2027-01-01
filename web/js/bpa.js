// Measure Sieve · Hazır Best Practice Analyzer kural dosyaları (BPARules.json; Tabular Editor ve Microsoft biçimi)
// Kuraldaki ifade çalıştırılmaz: küçük bir ayrıştırıcıyla okunur ve yalnız burada yazılı özellik ve işlevlerle yorumlanır.
// Bilinmeyen bir özelliğe rastlayan kural "temiz" sayılmaz, nedeniyle birlikte "çalıştırılamadı" diye döner.
// Anlamlar (it, outerIt, current, IsVisible, UsedIn…) Tabular Editor 2'nin belgelenen ve açık kaynaktaki davranışına göredir.
import { norm, tokenizeDax } from './core.js';

/* ---------------------------------------------------------------- İfadeyi okuma */

const LEX = /\s+|(\d+\.\d+|\d+)|"((?:[^"]|"")*)"|'((?:[^']|'')*)'|([\p{L}_@][\p{L}\p{N}_]*)|(&&|\|\||==|!=|<>|<=|>=|[-+*/%&=<>!().,[\]?:])/uy;
const fail = (code, a = '') => { const e = new Error(code + ' ' + a); e.bpa = [code, String(a).slice(0, 80)]; return e; };
function lex(s) {
  const out = []; LEX.lastIndex = 0; let i = 0;
  while (i < s.length) { LEX.lastIndex = i; const m = LEX.exec(s); if (!m) throw fail('syntax', s.slice(i, i + 20)); i = LEX.lastIndex; if (m[1]) out.push({ k: 'num', v: +m[1] }); else if (m[2] !== undefined) out.push({ k: 'str', v: m[2].replace(/""/g, '"') }); else if (m[3] !== undefined) out.push({ k: 'str', v: m[3].replace(/''/g, "'") }); else if (m[4]) out.push({ k: 'id', v: m[4] }); else if (m[5]) out.push({ k: 'op', v: m[5] }); }
  // Kural yazarları "\n" ile satır sonunu kasteder; yalnız tek başına yazılınca çevrilir (düzenli ifadelere dokunulmaz)
  out.forEach(x => { if (x.k === 'str' && /^\\[nrt]$/.test(x.v)) x.v = { n: '\n', r: '\r', t: '\t' }[x.v[1]]; });
  out.push({ k: 'end', v: '' }); return out;
}
const CMP = { '=': 'eq', '==': 'eq', '!=': 'ne', '<>': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge' };
/** İfade → ağaç. Öncelik sırası: ?: , or, and, karşılaştırma, + - &, * / %, not ! -, üye erişimi */
export function parseBpa(text) {
  const T = lex(String(text)); let p = 0, depth = 0;
  const isOp = (...v) => T[p].k === 'op' && v.includes(T[p].v), word = w => T[p].k === 'id' && T[p].v.toLowerCase() === w;
  const need = v => { if (!isOp(v)) throw fail('syntax', T[p].v || v); p++; };
  const args = () => { need('('); const a = []; if (!isOp(')')) { a.push(expr()); while (isOp(',')) { p++; a.push(expr()); } } need(')'); return a; };
  function expr() { if (++depth > 200) throw fail('syntax', '…'); const c = or(); let r = c; if (isOp('?')) { p++; const a = expr(); need(':'); r = { t: 'if', c, a, b: expr() }; } depth--; return r; }
  function or() { let l = and(); while (isOp('||') || word('or')) { p++; l = { t: 'or', l, r: and() }; } return l; }
  function and() { let l = cmp(); while (isOp('&&') || word('and')) { p++; l = { t: 'and', l, r: cmp() }; } return l; }
  function cmp() { let l = add(); while (T[p].k === 'op' && CMP[T[p].v]) { const o = CMP[T[p++].v]; l = { t: 'cmp', o, l, r: add() }; } return l; }
  function add() { let l = mul(); while (isOp('+', '-', '&')) { const o = T[p++].v; l = { t: 'ar', o, l, r: mul() }; } return l; }
  function mul() { let l = un(); while (isOp('*', '/', '%') || word('mod')) { const o = T[p++].v; l = { t: 'ar', o: o.length > 1 ? '%' : o, l, r: un() }; } return l; }
  function un() { if (isOp('!') || word('not')) { p++; return { t: 'not', e: un() }; } if (isOp('-')) { p++; return { t: 'neg', e: un() }; } return post(); }
  function post() {
    let e = prim();
    for (;;) {
      if (isOp('.')) { p++; if (T[p].k !== 'id') throw fail('syntax', T[p].v); const n = T[p++].v; e = isOp('(') ? { t: 'call', o: e, n, a: args() } : { t: 'get', o: e, n }; }
      else if (isOp('[')) { p++; const i = expr(); need(']'); e = { t: 'idx', o: e, i }; } else return e;
    }
  }
  function prim() {
    const x = T[p++]; if (x.k === 'num' || x.k === 'str') return { t: 'lit', v: x.v }; if (x.k === 'op' && x.v === '(') { const e = expr(); need(')'); return e; }
    if (x.k !== 'id') throw fail('syntax', x.v); const w = x.v.toLowerCase();
    if (w === 'true' || w === 'false') return { t: 'lit', v: w === 'true' }; if (w === 'null') return { t: 'lit', v: null };
    if (w === 'it' || w === 'outerit' || w === 'current') return { t: w }; if (w === 'new') throw fail('feature', 'new');
    if (w === 'iif' && isOp('(')) { const a = args(); if (a.length !== 3) throw fail('syntax', 'iif'); return { t: 'if', c: a[0], a: a[1], b: a[2] }; }
    return isOp('(') ? { t: 'call', o: null, n: x.v, a: args() } : { t: 'id', n: x.v };
  }
  const e = expr(); if (T[p].k !== 'end') throw fail('syntax', T[p].v); return e;
}

/* ---------------------------------------------------------------- Modelin nesne görünümü */

class Enum { constructor(v) { this.v = v; } }
/** Dosyada yazmayan değer: nesne o kuralda değerlendirilmez, sayısı söylenir */
const MISSING = { unknown: true };
const TYPES = { int64: 'Int64', string: 'String', datetime: 'DateTime', double: 'Double', decimal: 'Decimal', boolean: 'Boolean', binary: 'Binary', variant: 'Variant' };
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s), en = v => new Enum(v), br = s => '[' + String(s).replace(/\]/g, ']]') + ']';
const lazy = (o, k, f) => { const m = o.$c || (o.$c = new Map()); if (!m.has(k)) m.set(k, f()); return m.get(k); };
const filt = (o, k, f) => lazy(o, k, f);
const IGNORE = 'BestPracticeAnalyzer_IgnoreRules';
function ignoredIds(ann) { try { return new Set((JSON.parse((ann || {})[IGNORE] || '{}').RuleIDs || []).map(String)); } catch { return new Set(); } }

/** model (core.js okuyucusunun çıktısı) → kuralların gezdiği nesneler */
function world(model) {
  const M = { kind: 'Model', name: 'Model', ann: model.ann, tables: [], roles: [], rels: [] }, byTable = new Map();
  M.model = M; const user = model.tables;
  M.tables = user.map(t => {
    const T = { kind: t.calcGroup ? 'CalculationGroupTable' : t.calculated ? 'CalculatedTable' : 'Table', name: t.name, src: t, ann: t.ann, model: M }; byTable.set(norm(t.name), T);
    T.columns = t.columns.map(c => ({ kind: c.calculated ? 'CalculatedColumn' : t.calculated && !t.calcGroup ? 'CalculatedTableColumn' : 'DataColumn', name: c.name, src: c, ann: c.ann, table: T, model: M, expr: c.expr }));
    T.measures = t.measures.map(m => ({ kind: 'Measure', name: m.name, src: m, ann: m.ann, table: T, model: M, expr: m.expr }));
    T.hierarchies = t.hierarchies.map(h => { const H = { kind: 'Hierarchy', name: h.name, src: h, table: T, model: M }; H.levels = h.levels.map((l, i) => ({ kind: 'Level', name: l.name, src: l, ordinal: i, hierarchy: H, table: T, model: M })); return H; });
    T.partitions = [...t.queries.map(q => ({ name: q.name, st: 'M', expr: q.expr, mode: q.mode })), ...t.parts.map(q => ({ name: q.name, st: q.kind === 'entity' ? 'Entity' : 'Query', expr: q.kind === 'entity' ? '' : MISSING, mode: q.mode })), ...(t.calcParts || []).map(q => ({ name: q.name, st: 'Calculated', expr: q.expr, mode: 'import' }))].map(q => ({ kind: 'Partition', ...q, table: T, model: M }));
    T.items = t.calcItems.map(i => ({ kind: 'CalculationItem', name: i.name, src: i, table: T, model: M, expr: i.dax }));
    return T;
  });
  const col = (t, c) => { const T = byTable.get(norm(t)); return T ? T.columns.find(x => norm(x.name) === norm(c)) || null : null; };
  // İlişkinin ucu modelde bulunamıyorsa (ör. tablo dosyası eksik) ilişki yine sayılır, yalnız o ucun türü bilinmez
  const uc = (t, c) => col(t, c) || { kind: 'DataColumn', name: c, src: { dataType: '' }, table: byTable.get(norm(t)) || { kind: 'Table', name: t, src: {}, columns: [], measures: [], hierarchies: [], partitions: [], items: [], model: M }, model: M };
  M.rels = model.relationships.map(r => ({ kind: 'Relationship', src: r, model: M, ann: r.ann || {}, from: uc(r.fromTable, r.fromColumn), to: uc(r.toTable, r.toColumn) }));
  M.roles = model.roleDefs.map(d => { const R = { kind: 'ModelRole', name: d.name, src: d, model: M }; R.perms = d.tables.map(p => ({ kind: 'TablePermission', name: p.table, role: R, table: byTable.get(norm(p.table)) || null, model: M, expr: p.expr })); return R; });
  M.perspectiveOf = model.perspectiveOf || {}; M.perspectives = (model.perspectives || []).map(name => ({ kind: 'Perspective', name, model: M }));
  M.cultures = (model.cultures || []).map(c => ({ kind: 'Culture', name: c.name, tr: c.translated, model: M }));
  M.exprs = model.expressions.map(e => ({ kind: 'NamedExpression', name: e.name, src: e, model: M, expr: e.expr }));
  M.funcs = model.functions.map(f => ({ kind: 'UserDefinedFunction', name: f.name, src: f, model: M, expr: f.expr }));
  M.sources = model.dataSources.map(d => ({ kind: d.structured ? 'StructuredDataSource' : 'ProviderDataSource', name: d.name, src: d, model: M }));
  M.kpis = M.tables.flatMap(T => T.measures).filter(m => { const x = m.src.more || {}; return x.target || x.status || x.trend; }).map(m => ({ kind: 'KPI', name: m.name, measure: m, table: m.table, model: M, expr: [m.src.more.target, m.src.more.status, m.src.more.trend].filter(Boolean).join('\n') }));
  M.byTable = byTable; M.byMeasure = new Map(M.tables.flatMap(T => T.measures).map(m => [norm(m.name), m]));
  return M;
}
const cols = M => filt(M, 'cols', () => M.tables.flatMap(t => t.columns)), meas = M => filt(M, 'meas', () => M.tables.flatMap(t => t.measures));
const items = M => filt(M, 'items', () => M.tables.flatMap(t => t.items)), perms = M => filt(M, 'perms', () => M.roles.flatMap(r => r.perms)), hiers = M => filt(M, 'hier', () => M.tables.flatMap(t => t.hierarchies));
/** Formüldeki başvurular: [{ key, refs: [{ fq }] }]. Ölçü adı önce ölçülerde, köşeli yalın ad sonra öğenin kendi tablosunda aranır. */
function dependsOn(o) {
  return lazy(o, 'dep', () => {
    const M = o.model, map = new Map(), more = o.src && o.src.more || {}, text = [o.kind === 'CalculatedTable' ? o.src.expr : typeof o.expr === 'string' ? o.expr : '', more.format, more.detail].filter(Boolean).join('\n');
    const add = (k, fq) => { if (!map.has(k)) map.set(k, []); map.get(k).push({ kind: 'Ref', fq }); };
    const tk = tokenizeDax(text), tabs = [...new Set(tk.map(k => k.table).filter(Boolean).map(n => M.byTable.get(norm(n))).filter(Boolean))];
    tk.forEach(k => {
      if (k.t === 'table') { const T = M.byTable.get(norm(k.table)); if (T) add(T, true); return; } if (k.t !== 'ref') return;
      const T = k.table ? M.byTable.get(norm(k.table)) : null, c = T ? T.columns.find(x => norm(x.name) === norm(k.name)) : null; if (c) { add(c, true); return; }
      const m = M.byMeasure.get(norm(k.name)); if (m && (!k.table || T)) { add(m, !!k.table); return; }
      if (k.table || o.kind === 'CalculationItem') return; // tablo adı yazılmamış sütun: önce kendi tablosu, sonra formülde adı geçen tablolar (işlevlerde kendi tablosu yoktur)
      const bul = T => T && T.columns.find(x => norm(x.name) === norm(k.name)), own = bul(o.table) || tabs.map(bul).find(Boolean); if (own) add(own, false);
    });
    return [...map].map(([key, refs]) => ({ kind: 'Dep', key, refs }));
  });
}
const users = o => lazy(o, 'refby', () => {
  const M = o.model, idx = lazy(M, 'refidx', () => { const I = new Map(); [...cols(M).filter(c => c.kind === 'CalculatedColumn'), ...meas(M), ...M.tables.filter(t => t.kind === 'CalculatedTable'), ...items(M), ...perms(M), ...M.kpis, ...M.funcs].forEach(u => dependsOn(u).forEach(d => { if (!I.has(d.key)) I.set(d.key, []); I.get(d.key).push(u); })); return I; });
  const a = (idx.get(o) || []).slice(); a.refBy = true; return a;
});
const relsOf = c => filt(c, 'rels', () => c.model.rels.filter(r => r.from === c || r.to === c));
const rls = T => filt(T, 'rls', () => perms(T.model).filter(p => p.table === T && p.expr && p.expr.trim()).map(p => p.expr));
const mode = m => ({ directquery: 'DirectQuery', dual: 'Dual', directlake: 'DirectLake', push: 'Push' }[norm(m)] || 'Import');
const tableMode = T => { const p = T.partitions; if (p[0] && p[0].st === 'Entity' && mode(p[0].mode) !== 'DirectLake') return 'DQ over AS'; const a = p.length ? mode(p[0].mode) : 'Import'; return p.every(x => mode(x.mode) === a) ? a : 'Hybrid'; };
const dtype = c => (TYPES[norm(c.src.dataType)] ? en(TYPES[norm(c.src.dataType)]) : MISSING);
/** Çeviri dosyası var ama içinde çeviri yoksa (Power BI'ın olağan durumu) bütün çeviriler boştur; gerçekten çeviri varsa okunmaz */
const translated = o => { if (o.model.cultures.some(c => c.tr)) throw fail('prop', 'TranslatedNames'); const a = o.model.cultures.map(() => ''); a.byKey = ''; return a; };
const persp = o => { // InPerspective["ad"] ya da sırayla; tablo, içindeki bir öğe görünüyorsa perspektiftedir
  const P = o.model.perspectives, K = { Table: 't', CalculatedTable: 't', CalculationGroupTable: 't', Measure: 'm', DataColumn: 'c', CalculatedColumn: 'c', CalculatedTableColumn: 'c', Hierarchy: 'h' }[o.kind];
  const bak = ad => { const S = o.model.perspectiveOf[ad]; if (!S || !K) throw fail('prop', 'InPerspective'); const t = norm(K === 't' ? o.name : o.table.name); return K === 't' ? S.has('t|' + t) : S.has('*|' + t) || S.has(`${K}|${t}|${norm(o.name)}`); };
  const a = P.map(p => bak(p.name)); a.adla = s => { const p = P.find(x => norm(x.name) === norm(s)); return p ? bak(p.name) : false; }; return a;
};

const named = { name: o => o.name, description: o => (o.src && typeof o.src.description === 'string' ? o.src.description : MISSING), model: o => o.model, objecttypename: o => typeName(o), objecttype: o => en(objType(o)) };
const dax = { dependson: o => dependsOn(o), referencedby: o => users(o), expression: o => o.expr }, trans = { translatednames: translated, translateddescriptions: translated, translateddisplayfolders: translated, inperspective: persp };
// UsedInSortBy: alan parametresinin arkasındaki sütun da (groupByColumn) kullanılıyor sayılır; yoksa "gereksiz sütun" kuralı onu sildirir ve parametre bozulur
const COLUMN = { ...named, ...trans, referencedby: dax.referencedby, table: o => o.table, daxobjectname: o => br(o.name), daxobjectfullname: o => `'${o.table.name}'${br(o.name)}`, ishidden: o => o.src.hidden, isvisible: o => !(o.src.hidden || o.table.src.hidden), datatype: dtype, datacategory: o => o.src.dataCategory || '',
  formatstring: o => o.src.format || '', displayfolder: o => o.src.folder || '', summarizeby: o => en(cap(o.src.summarizeBy) || 'Default'), iskey: o => o.src.isKey, isavailableinmdx: o => o.src.mdx !== false, sourcecolumn: o => o.src.source || '',
  sortbycolumn: o => (o.src.sortBy ? o.table.columns.find(c => norm(c.name) === norm(o.src.sortBy)) || null : null), alternateof: o => (o.src.alternateOf ? { kind: 'AlternateOf', model: o.model } : null), type: o => en(o.kind === 'CalculatedColumn' ? 'Calculated' : o.kind === 'CalculatedTableColumn' ? 'CalculatedTableColumn' : 'Data'),
  usedinsortby: o => filt(o, 'sort', () => o.table.columns.filter(c => (c.src.sortBy && norm(c.src.sortBy) === norm(o.name)) || (c !== o && (c.src.groupBy || []).some(g => norm(g) === norm(o.name))))), usedinhierarchies: o => filt(o, 'hi', () => o.table.hierarchies.filter(h => h.src.levels.some(l => norm(l.column) === norm(o.name)))),
  usedinlevels: o => o.table.hierarchies.flatMap(h => h.levels).filter(l => norm(l.src.column) === norm(o.name)), usedinvariations: () => [], usedinrelationships: relsOf,
  objectlevelsecurity: o => o.model.roles.flatMap(r => r.src.tables.filter(p => norm(p.table) === norm(o.table.name)).flatMap(p => (p.olsColumns || []).filter(c => norm(c.column) === norm(o.name)).map(c => cap(c.permission)))) };
const TABLE = { ...named, ...trans, ...dax, expression: o => (o.kind === 'CalculatedTable' ? o.src.expr : ''), ishidden: o => o.src.hidden, isvisible: o => !o.src.hidden || o.measures.some(m => !m.src.hidden), datacategory: o => o.src.dataCategory || '', columns: o => o.columns, measures: o => o.measures, hierarchies: o => o.hierarchies, partitions: o => o.partitions,
  calculationitems: o => o.items, usedinrelationships: o => filt(o, 'rels', () => o.model.rels.filter(r => r.from.table === o || r.to.table === o)), rowlevelsecurity: rls, objectlevelsecurity: o => o.model.roles.flatMap(r => r.src.tables.filter(p => norm(p.table) === norm(o.name) && p.olsTable).map(p => cap(p.olsTable))), daxobjectname: o => `'${o.name}'`, daxobjectfullname: o => `'${o.name}'`, sourceexpression: o => o.src.refresh || '', source: () => '',
  allmeasures: o => o.measures, calculatedcolumns: o => o.columns.filter(c => c.kind === 'CalculatedColumn'), datacolumns: o => o.columns.filter(c => c.kind === 'DataColumn') };
const PROPS = {
  Model: { ...named, name: () => 'Model', description: () => MISSING, model: o => o, tables: o => o.tables, allcolumns: cols, allmeasures: meas, allhierarchies: hiers, alllevels: o => hiers(o).flatMap(h => h.levels), allpartitions: o => o.tables.flatMap(t => t.partitions), allcalculationitems: items, relationships: o => o.rels, roles: o => o.roles, perspectives: o => o.perspectives,
    cultures: o => o.cultures, culture: o => (o.culture || MISSING), datasources: o => o.sources, expressions: o => o.exprs, functions: o => o.funcs, calculationgroups: o => o.tables.filter(t => t.kind === 'CalculationGroupTable'), translatednames: translated, translateddescriptions: translated, defaultpowerbidatasourceversion: () => en('PowerBI_V3') },
  Table: TABLE, CalculatedTable: TABLE, CalculationGroupTable: TABLE, DataColumn: COLUMN, CalculatedColumn: { ...COLUMN, ...dax }, CalculatedTableColumn: COLUMN,
  Measure: { ...named, ...trans, ...dax, table: o => o.table, ishidden: o => o.src.hidden, isvisible: o => !o.src.hidden, formatstring: o => o.src.format || '', formatstringexpression: o => (o.src.more || {}).format || '', detailrowsexpression: o => (o.src.more || {}).detail || '', displayfolder: o => o.src.folder || '', datatype: () => MISSING, daxobjectname: o => br(o.name), daxobjectfullname: o => br(o.name), kpi: o => o.model.kpis.find(k => k.measure === o) || null },
  KPI: { ...named, ...dax, measure: o => o.measure, targetexpression: o => o.measure.src.more.target || '', statusexpression: o => o.measure.src.more.status || '', trendexpression: o => o.measure.src.more.trend || '' },
  Hierarchy: { ...named, ...trans, table: o => o.table, levels: o => o.levels, ishidden: o => !!o.src.hidden, isvisible: o => !(o.src.hidden || o.table.src.hidden), displayfolder: o => o.src.folder || '' },
  Level: { ...named, ...trans, hierarchy: o => o.hierarchy, table: o => o.table, ordinal: o => o.ordinal, column: o => o.table.columns.find(c => norm(c.name) === norm(o.src.column)) || null },
  Relationship: { name: o => o.src.name || MISSING, model: o => o.model, objecttypename: () => 'Relationship', objecttype: () => en('Relationship'), fromcolumn: o => o.from, tocolumn: o => o.to, fromtable: o => o.from.table, totable: o => o.to.table, isactive: o => o.src.active, crossfilteringbehavior: o => en(o.src.crossFilter === 'both' ? 'BothDirections' : 'OneDirection'), fromcardinality: o => en(cap(o.src.fromCard)), tocardinality: o => en(cap(o.src.toCard)) },
  Partition: { ...named, table: o => o.table, expression: o => o.expr, query: o => o.expr, mexpression: o => o.expr, sourcetype: o => en(o.st), mode: o => en(mode(o.mode)), datasource: o => (o.st === 'Query' ? MISSING : null) },
  ModelRole: { ...named, members: o => (o.src.members == null ? MISSING : Array.from({ length: o.src.members }, () => ({ kind: 'ModelRoleMember', name: '', model: o.model }))), rowlevelsecurity: o => o.perms.filter(p => p.expr && p.expr.trim()).map(p => p.expr), tablepermissions: o => o.perms, modelpermission: o => en(cap(o.src.permission)) },
  TablePermission: { ...named, ...dax, table: o => o.table, role: o => o.role, filterexpression: o => o.expr }, Perspective: { ...named, translatednames: translated, translateddescriptions: translated }, Culture: { ...named }, AlternateOf: {}, ModelRoleMember: {},
  CalculationItem: { ...named, ...dax, calculationgrouptable: o => o.table, formatstringexpression: o => o.src.formatExpr || '' }, NamedExpression: { ...named, expression: o => o.expr }, UserDefinedFunction: { ...named, ...dax },
  ProviderDataSource: { ...named, type: () => en('Provider') }, StructuredDataSource: { ...named, type: () => en('Structured') },
  Dep: { key: o => o.key, value: o => o.refs }, Ref: { fullyqualified: o => o.fq }, Token: { type: o => en(o.v), next: o => o.next, prev: o => o.prev }
};
const objType = o => (/Column$/.test(o.kind) ? 'Column' : /Table$/.test(o.kind) ? (o.kind === 'CalculationGroupTable' ? 'CalculationGroupTable' : 'Table') : /DataSource$/.test(o.kind) ? 'DataSource' : o.kind === 'ModelRole' ? 'Role' : o.kind === 'NamedExpression' ? 'Expression' : o.kind);
const typeName = o => (o.kind === 'Table' ? `Table (${tableMode(o)})` : o.kind === 'DataColumn' ? 'Column' : o.kind === 'Partition' ? (o.st === 'M' ? `Partition (M - ${mode(o.mode)})` : o.st === 'Entity' ? 'Partition (DQ over AS)' : `Partition (Legacy - ${mode(o.mode)})`) : o.kind === 'KPI' ? 'KPI' : o.kind.replace(/([a-z])([A-Z])/g, '$1 $2'));
const SCOPE = { Model: M => [M], Table: M => M.tables.filter(t => t.kind === 'Table'), CalculatedTable: M => M.tables.filter(t => t.kind === 'CalculatedTable'), CalculationGroup: M => M.tables.filter(t => t.kind === 'CalculationGroupTable'), Measure: meas, DataColumn: M => cols(M).filter(c => c.kind === 'DataColumn'), CalculatedColumn: M => cols(M).filter(c => c.kind === 'CalculatedColumn'), CalculatedTableColumn: M => cols(M).filter(c => c.kind === 'CalculatedTableColumn'),
  Hierarchy: hiers, Level: M => hiers(M).flatMap(h => h.levels), Relationship: M => M.rels, Perspective: M => M.perspectives, Culture: M => M.cultures, Partition: M => M.tables.flatMap(t => t.partitions), ProviderDataSource: M => M.sources.filter(s => s.kind === 'ProviderDataSource'), StructuredDataSource: M => M.sources.filter(s => s.kind === 'StructuredDataSource'), KPI: M => M.kpis, NamedExpression: M => M.exprs, ModelRole: M => M.roles, TablePermission: perms, CalculationItem: items, UserDefinedFunction: M => M.funcs };
const SCOPE_ALIAS = { hierarchies: 'Hierarchy', columns: 'DataColumn' };

/* ---------------------------------------------------------------- Yorumlama */

const ENUMS = new Set(['datatype', 'crossfilteringbehavior', 'relationshipendcardinality', 'objecttype', 'aggregatefunction', 'modetype', 'partitionsourcetype', 'columntype', 'stringcomparison', 'regexoptions', 'modelpermission', 'datasourcetype', 'securityfilteringbehavior']);
const STATIC = new Set(['regex', 'string', 'char', 'convert', 'math']);
const REGEX = new Map();
// Yinelemenin içinde yineleme uzun formülde sayfayı ve CI'ı kilitleyebilir
export const SLOW_REGEX = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+,\d*\})/;
/** .NET düzenli ifadesi → JS. "(?i)" ifadenin ortasındaysa ve öncesinde harf varsa karşılığı yoktur: kural çalıştırılmaz. */
function regex(src, ci) {
  const k = (ci ? 'i' : '') + '/' + src; if (REGEX.has(k)) return REGEX.get(k);
  let f = ci ? 'i' : ''; const at = src.search(/\(\?i\)/); if (at >= 0) { const once = src.slice(0, at).replace(/\\./g, ''); if (/\p{L}/u.test(once.replace(/\[[^\]]*\]/g, x => (/^\[[A-Za-z0-9 _-]*\]$/.test(x) && !/A-Z/.test(x) && /[A-Za-z]/.test(x) ? 'x' : ''))) && !ci) throw fail('regex', src); f = 'i'; }
  const s = src.replace(/\(\?i\)/g, ''); if (src.length > 2000 || SLOW_REGEX.test(s) || /\(\?[mnsx-]+[:)]|\\[AzZG]|\(\?>/.test(s)) throw fail('regex', src);
  let r; try { r = new RegExp(s, f); } catch { throw MISSING; } if (REGEX.size > 5000) REGEX.clear(); REGEX.set(k, r); return r;
}
const num = v => { if (v == null || v === '') return 0; const n = Number(v); if (Number.isNaN(n)) throw MISSING; return n; };
const str = v => (v == null ? '' : v instanceof Enum ? v.v : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v));
const ctl = c => /^[\u0000-\u001f\u007f-\u009f]$/.test(c);
const CHAR = { iscontrol: ctl, iswhitespace: c => /^\s$/.test(c), islower: c => c !== c.toUpperCase() && c === c.toLowerCase(), isupper: c => c !== c.toLowerCase() && c === c.toUpperCase(), isdigit: c => /^\p{Nd}$/u.test(c), isnumber: c => /^\p{N}$/u.test(c), isletter: c => /^\p{L}$/u.test(c), isletterordigit: c => /^[\p{L}\p{Nd}]$/u.test(c), ispunctuation: c => /^\p{P}$/u.test(c) };
const ciArg = a => a !== undefined && /ignorecase$/i.test(str(a));
const STR = {
  contains: (s, a, c) => (ciArg(c) ? s.toLowerCase().includes(str(a).toLowerCase()) : s.includes(str(a))), startswith: (s, a, c) => (ciArg(c) ? s.toLowerCase().startsWith(str(a).toLowerCase()) : s.startsWith(str(a))), endswith: (s, a, c) => (ciArg(c) ? s.toLowerCase().endsWith(str(a).toLowerCase()) : s.endsWith(str(a))),
  indexof: (s, a, c) => (ciArg(c) ? s.toLowerCase().indexOf(str(a).toLowerCase()) : s.indexOf(str(a))), lastindexof: (s, a, c) => (ciArg(c) ? s.toLowerCase().lastIndexOf(str(a).toLowerCase()) : s.lastIndexOf(str(a))), replace: (s, a, b) => s.split(str(a)).join(str(b)), toupper: s => s.toUpperCase(), tolower: s => s.toLowerCase(), toupperinvariant: s => s.toUpperCase(), tolowerinvariant: s => s.toLowerCase(),
  trim: s => s.trim(), trimstart: s => s.trimStart(), trimend: s => s.trimEnd(), tostring: s => s, tochararray: s => [...s], equals: (s, a, c) => (ciArg(c) ? s.toLowerCase() === str(a).toLowerCase() : s === str(a)),
  substring: (s, i, n) => { if (i < 0 || i > s.length || (n !== undefined && i + n > s.length)) throw MISSING; return n === undefined ? s.slice(i) : s.substr(i, n); }, split: (s, a) => s.split(str(a))
};
const LIMIT = 15e6;
function run(ast, M, root, budget) {
  const truth = v => { if (v === MISSING) throw MISSING; if (typeof v !== 'boolean') { if (v == null) return false; throw fail('type', str(v)); } return v; };
  const member = (o, name) => {
    if (o == null) return null; const k = name.toLowerCase();
    if (typeof o === 'string') { if (k === 'length') return o.length; throw fail('prop', name); } if (o instanceof Enum) return en(name);
    if (Array.isArray(o)) { if (k === 'count' || k === 'length') return o.length; if (o.refBy) { if (k === 'allmeasures' || k === 'measures') return o.filter(x => x.kind === 'Measure'); if (k === 'allcolumns' || k === 'columns') return o.filter(x => /Column$/.test(x.kind)); if (k === 'alltables' || k === 'tables') return o.filter(x => /Table$/.test(x.kind)); if (k === 'anyvisible') { const g = new Set(), bak = a => a.some(x => !g.has(x) && (g.add(x), ((x.kind === 'Measure' || /Column$/.test(x.kind)) && !x.src.hidden && !x.table.src.hidden) || (PROPS[x.kind].referencedby && bak(users(x))))); return bak(o); } } throw fail('prop', name); }
    const P = PROPS[o.kind], f = P && P[k]; if (!f) throw fail('prop', name); const v = f(o); if (v === MISSING) throw MISSING; return v;
  };
  const same = (a, b) => { if (a instanceof Enum || b instanceof Enum) return a != null && b != null && str(a).toLowerCase() === str(b).toLowerCase(); return (a === undefined ? null : a) === (b === undefined ? null : b); };
  const agg = (list, name, a, env) => {
    const k = name.toLowerCase(), each = f => list.filter(x => truth(ev(a[0], { it: x, up: env })) === f);
    switch (k) {
      case 'any': { const ix = a.length ? joined(list, a[0], env) : null; if (ix) return ix.some(x => truth(ev(a[0], { it: x, up: env }))); } return a.length ? list.some(x => truth(ev(a[0], { it: x, up: env }))) : list.length > 0; case 'all': return list.every(x => truth(ev(a[0], { it: x, up: env }))); case 'count': return a.length ? each(true).length : list.length; case 'where': return each(true);
      case 'contains': { const v = ev(a[0], { it: null, up: env }); return list.some(x => same(x, v)); }
      case 'sum': case 'min': case 'max': case 'average': { const v = list.map(x => num(ev(a[0], { it: x, up: env }))); if (!v.length) { if (k === 'sum') return 0; throw MISSING; } const s = v.reduce((p, q) => p + q, 0); return k === 'sum' ? s : k === 'average' ? s / v.length : v.reduce((p, q) => (k === 'min' ? Math.min(p, q) : Math.max(p, q))); }
      default: throw fail('func', name);
    }
  };
  // Any(f(öğe) = g(dışarısı) and …): her öğeyi her öğeyle karşılaştırmak yerine f değerine göre dizin kurulur. Yalnız en soldaki eşitlikte; sonuç aynı kalır.
  const only = (n, inner) => { if (!n || typeof n !== 'object') return true; if (Array.isArray(n)) return n.every(x => only(x, inner)); if (n.t === 'outerit' || n.t === 'current') return !inner; if (n.t === 'it' || n.t === 'id' || (n.t === 'call' && !n.o)) return inner; return ['l', 'r', 'e', 'o', 'i', 'a', 'b', 'c'].every(k => typeof n[k] !== 'object' || only(n[k], inner)); };
  function joined(list, pred, env) {
    if (list.length < 30) return null; if (pred.join === undefined) { let n = pred; while (n.t === 'and') n = n.l; pred.join = null; if (n.t === 'cmp' && n.o === 'eq') { if (only(n.l, true) && only(n.r, false)) pred.join = { f: n.l, g: n.r }; else if (only(n.r, true) && only(n.l, false)) pred.join = { f: n.r, g: n.l }; } }
    const j = pred.join; if (!j) return null; const ok = v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
    if (!list.ix) Object.defineProperty(list, 'ix', { value: new Map() });
    if (!list.ix.has(j)) { let m = new Map(); try { for (const x of list) { const v = ev(j.f, { it: x, up: env }); if (!ok(v)) { m = null; break; } if (!m.has(v)) m.set(v, []); m.get(v).push(x); } } catch (e) { if (e !== MISSING) throw e; m = null; } list.ix.set(j, m); }
    const m = list.ix.get(j); if (!m) return null; const v = ev(j.g, { it: null, up: env }); return ok(v) ? m.get(v) || [] : null;
  }
  const stat = (type, name, v) => {
    const k = name.toLowerCase();
    if (type === 'regex') { if (k === 'ismatch') return regex(str(v[1]), ciArg(v[2])).test(str(v[0])); if (k === 'replace') return str(v[0]).replace(new RegExp(regex(str(v[1]), ciArg(v[3])).source, 'g' + (ciArg(v[3]) ? 'i' : '')), str(v[2])); }
    else if (type === 'string') { if (k === 'isnullorempty') return !str(v[0]); if (k === 'isnullorwhitespace') return !str(v[0]).trim(); if (k === 'concat') return v.map(str).join(''); if (k === 'equals') return ciArg(v[2]) ? str(v[0]).toLowerCase() === str(v[1]).toLowerCase() : v[0] === v[1]; }
    else if (type === 'char') { if (CHAR[k]) return CHAR[k](v.length > 1 ? str(v[0])[v[1]] || '' : str(v[0])); }
    else if (type === 'convert') { if (/^to(int16|int32|int64)$/.test(k)) return Math.round(num(v[0])); if (/^to(decimal|double|single)$/.test(k)) return num(v[0]); if (k === 'tostring') return str(v[0]); if (k === 'toboolean') return v[0] === true || str(v[0]).toLowerCase() === 'true'; }
    else if (type === 'math' && ['max', 'min', 'abs', 'round', 'floor', 'ceiling'].includes(k)) return Math[k === 'ceiling' ? 'ceil' : k](...v.map(num));
    throw fail('func', `${type}.${name}`);
  };
  const tokens = o => lazy(o, 'tok', () => {   // DIV, INTEGER_LITERAL ve REAL_LITERAL dışındaki sözcük türleri tek ad taşır
    const a = tokenizeDax(typeof o.expr === 'string' ? o.expr : '').flatMap(x => (x.t === 'text' ? (x.v.match(/\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|[\p{L}_][\p{L}\p{N}_.]*|[^\s\p{L}\p{N}]/gu) || []).map(w => ({ kind: 'Token', v: w === '/' ? 'DIV' : /^\d+$/.test(w) ? 'INTEGER_LITERAL' : /^\d/.test(w) ? 'REAL_LITERAL' : 'OTHER' })) : x.t === 'comment' ? [] : [{ kind: 'Token', v: 'OTHER' }]));
    a.forEach((x, i) => { x.next = a[i + 1] || null; x.prev = a[i - 1] || null; }); return a;
  });
  function ev(n, env) {
    if (++budget.n > LIMIT) throw fail('time');
    switch (n.t) {
      case 'lit': return n.v; case 'it': return env.it; case 'outerit': if (!env.up) throw fail('syntax', 'outerIt'); return env.up.it; case 'current': return root;
      case 'or': return truth(ev(n.l, env)) || truth(ev(n.r, env)); case 'and': return truth(ev(n.l, env)) && truth(ev(n.r, env)); case 'not': return !truth(ev(n.e, env)); case 'neg': return -num(ev(n.e, env)); case 'if': return truth(ev(n.c, env)) ? ev(n.a, env) : ev(n.b, env);
      case 'cmp': { const a = ev(n.l, env), b = ev(n.r, env); if (n.o === 'eq') return same(a, b); if (n.o === 'ne') return !same(a, b); if (a == null || b == null) return false; const x = typeof a === 'string' && typeof b === 'string' ? (a < b ? -1 : a > b ? 1 : 0) : num(a) - num(b); return n.o === 'lt' ? x < 0 : n.o === 'gt' ? x > 0 : n.o === 'le' ? x <= 0 : x >= 0; }
      case 'ar': { const a = ev(n.l, env), b = ev(n.r, env); if (n.o === '&' || (n.o === '+' && (typeof a === 'string' || typeof b === 'string'))) return str(a) + str(b); const x = num(a), y = num(b); if ((n.o === '/' || n.o === '%') && !y) throw MISSING; return n.o === '+' ? x + y : n.o === '-' ? x - y : n.o === '*' ? x * y : n.o === '/' ? x / y : x % y; }
      case 'id': {
        const k = n.n.toLowerCase(), o = env.it; if (o && typeof o === 'object' && !Array.isArray(o) && !(o instanceof Enum) && PROPS[o.kind] && PROPS[o.kind][k]) return member(o, n.n);
        if (STATIC.has(k) || ENUMS.has(k)) return { stat: k }; if (o && o.kind === 'Token' && /^(DIV|INTEGER_LITERAL|REAL_LITERAL)$/.test(n.n)) return en(n.n); return member(o == null ? { kind: '' } : o, n.n);
      }
      case 'get': { if (n.o.t === 'id' && !isProp(n.o.n, env) && ENUMS.has(n.o.n.toLowerCase())) return en(n.n); const o = ev(n.o, env); if (o && o.stat) return en(n.n); return member(o, n.n); }
      case 'idx': { const o = ev(n.o, env), i = ev(n.i, env); if (typeof o === 'string') { if (typeof i !== 'number' || i < 0 || i >= o.length) throw MISSING; return o[i]; } if (Array.isArray(o)) { if (o.byKey !== undefined) return o.byKey; if (o.adla && typeof i === 'string') return o.adla(i); if (typeof i === 'number') { if (i < 0 || i >= o.length) throw MISSING; return o[i]; } const x = o.find(y => y && y.name === str(i)); if (x) return x; throw MISSING; } throw fail('feature', '[ ]'); }
      case 'call': {
        const k = n.n.toLowerCase();
        if (!n.o) {
          if (k === 'char') return String.fromCharCode(num(ev(n.a[0], env))); if (k === 'tokenize') return tokens(env.it);
          if (k === 'getannotation' || k === 'hasannotation') return call(env.it, n, env); if (typeof env.it === 'string' || Array.isArray(env.it)) return call(env.it, n, env); if (k === 'string') return str(ev(n.a[0], env)); throw fail('func', n.n);
        }
        if (n.o.t === 'id' && STATIC.has(n.o.n.toLowerCase()) && !isProp(n.o.n, env)) return stat(n.o.n.toLowerCase(), n.n, n.a.map(a => ev(a, env)));
        return call(ev(n.o, env), n, env);
      }
      default: throw fail('syntax', n.t);
    }
  }
  const isProp = (name, env) => { const o = env.it; return !!(o && o.kind && PROPS[o.kind] && PROPS[o.kind][name.toLowerCase()]); };
  function call(o, n, env) {
    const k = n.n.toLowerCase();
    if (Array.isArray(o)) { if (k === 'deep' && o.refBy) throw fail('func', 'Deep'); return agg(o, n.n, n.a, env); }
    if (o instanceof Enum || typeof o === 'boolean' || typeof o === 'number') { if (k === 'tostring') return str(o); if (k === 'equals') return same(o, ev(n.a[0], env)); throw fail('func', n.n); }
    if (typeof o === 'string') {
      if (k === 'any' || k === 'all' || k === 'count') return agg([...o], n.n, n.a, env); const f = STR[k]; if (!f) throw fail('func', n.n); const v = n.a.map(a => ev(a, env));
      if (o.length < 40) return f(o, ...v); const c = n.memo || (n.memo = new Map()), key = v.length ? v.map(str).join('\u0001') + '\u0002' + o : o; if (c.has(key)) return c.get(key); const r = f(o, ...v); if (c.size > 20000) c.clear(); c.set(key, r); return r;
    }
    if (o == null) return STR[k] ? STR[k]('', ...n.a.map(a => ev(a, env))) : null;
    if (k === 'getannotation' || k === 'hasannotation') { if (!o.ann) throw fail('func', n.n); const v = o.ann[str(ev(n.a[0], env))]; return k === 'hasannotation' ? v !== undefined : v === undefined ? null : v; }
    if (k === 'tokenize') return tokens(o); if (k === 'tostring') return o.name; throw fail('func', n.n);
  }
  return truth(ev(ast, { it: root, up: null }));
}

// Ad aramaları yalnız yukarıda yazılanları bulsun: "constructor" gibi adlar JavaScript'in kendi nesnelerine ulaşmasın
[PROPS, ...Object.values(PROPS), STR, CHAR, SCOPE, SCOPE_ALIAS, TYPES].forEach(o => Object.setPrototypeOf(o, null));

/* ---------------------------------------------------------------- Dosya ve sonuç */

/** Kural dosyası mı: [{ ID, Scope, Expression }] ya da { Rules: [...] } */
export function bpaList(text) { let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return null; } if (j && !Array.isArray(j)) j = j.Rules || j.rules; return Array.isArray(j) && j.some(r => r && typeof r === 'object' && typeof r.Expression === 'string' && r.Scope !== undefined) ? j : null; }
/** Dosyadaki kurallar → settings.js kuralı. Okunamayan kural da döner: bpa.bad = [kod, ayrıntı] */
export function readBpaRules(list) {
  return list.filter(r => r && typeof r === 'object' && r.ID).map(r => {
    const b = { scopes: [], ast: null, bad: null }, sev = Number(r.Severity);
    try { b.ast = parseBpa(r.Expression); } catch (e) { b.bad = e.bpa || ['syntax', '']; }
    String(r.Scope || '').split(',').map(s => s.trim()).filter(Boolean).forEach(s => { const k = s.replace(/ /g, ''), ad = SCOPE[k] ? k : SCOPE[k.replace(/s$/, '')] ? k.replace(/s$/, '') : SCOPE_ALIAS[k.toLowerCase()]; if (ad) b.scopes.push(ad); else b.bad = b.bad || ['scope', s]; });
    return { id: String(r.ID).slice(0, 120), title: String(r.Name || r.ID).slice(0, 200), why: String(r.Description || '').replace(/\s+/g, ' ').trim().slice(0, 1000), on: 'bpa', sev: sev >= 3 ? 0 : sev === 2 ? 1 : 2, when: [], must: [], bpa: b };
  });
}
const keyOf = o => (/Column$/.test(o.kind) ? `${o.table.name}[${o.name}]` : o.kind === 'Relationship' ? `${o.from.table.name}[${o.from.name}] → ${o.to.table.name}[${o.to.name}]` : o.kind === 'Hierarchy' || o.kind === 'Partition' || o.kind === 'CalculationItem' ? `${o.table.name} › ${o.name}` : o.kind === 'Level' ? `${o.table.name} › ${o.hierarchy.name} › ${o.name}` : o.kind === 'TablePermission' ? `${o.role.name} › ${o.name}` : o.name);
/** model ve kurallar → { hits: [{ rule, items: [{ key, kind, table, name, ignored }] }], skipped: [{ id, title, code, arg, n }] } */
export function runBpa(model, rules) {
  const M = world(model); M.culture = model.culture || null; const hits = [], skipped = [], mIgnored = ignoredIds(M.ann);
  for (const r of rules) {
    const s = (code, arg = '', n = 0) => skipped.push({ id: r.id, title: r.title, code, arg, n }); if (r.bpa.bad) { s(...r.bpa.bad); continue; }
    const budget = { n: 0 }, out = []; let bos = 0;
    try { for (const k of new Set(r.bpa.scopes)) for (const o of SCOPE[k](M)) { let v; try { v = run(r.bpa.ast, M, o, budget); } catch (e) { if (e === MISSING) { bos++; continue; } throw e; } if (v) out.push({ key: keyOf(o), kind: o.kind, table: o.table ? o.table.name : o.name, name: o.name || '', ignored: mIgnored.has(r.id) || ignoredIds(o.ann).has(r.id) }); } } catch (e) { s(...(e.bpa || ['type', e.message])); continue; }
    if (bos) s('partial', '', bos); if (out.length) hits.push({ rule: r, items: out });
  }
  return { hits, skipped };
}
