// Measure Sieve · veri soyağacı (Belgele modu)
// analyze() sonucunun üstünde çalışır; DOM'a, ağa ya da dosya sistemine dokunmaz. Web ve MCP aynı dosyayı kullanır.
//
// Zincir:  kaynak → Power Query sorgusu → tablo → sütun / measure → rapor görseli
//
// Kaynaklar M kodundan KURAL TABANLI çıkarılır. M kodu hiçbir zaman çalıştırılmaz; yalnızca metin olarak okunur.
// Tanınmayan bağlayıcı tahmin edilmez, "unknown" olarak bildirilir.

import { norm, stripM, scanM, nodeLabel } from './core.js';
import { redactSecrets, redactNamed, secretArguments, MASK } from './redact.js';

/* ---------------------------------------------------------------- M metni */

/** Yorumları atar; "metin" içindeki // ya da /* dokunulmadan kalır. */
export const stripMComments = stripM;

/** "a""b" → a"b */
const unquote = s => s.slice(1, -1).replace(/""/g, '"');

/** Bir çağrının argümanlarını üst düzey virgüllerden böler. start = açılan parantezin konumu. */
function callArgs(s, start) {
  const args = []; let depth = 0, cur = '', i = start + 1;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { let j = i + 1; while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { j += 2; continue; } break; } j++; } cur += s.slice(i, j + 1); i = j; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (depth === 0) break; depth--; }
    if (c === ',' && depth === 0) { args.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) args.push(cur.trim());
  return { args, end: i };
}

/** Metinde "Ad = ifade" adımını bulur: ifadenin başladığı konum ya da -1. */
function stepAt(s, name) {
  const q = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp(`(?:^|[\\s,(])(?:#"${q}"|${/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) ? q : '(?!)'})\\s*=(?!>)`, 'gu');
  const masked = s.replace(/(#?)"(?:[^"]|"")*"/g, (m0, h) => (h ? m0 : '"' + ' '.repeat(m0.length - 2) + '"'));
  const m = re.exec(masked); return m ? m.index + m[0].length : -1;
}
/**
 * Konum bildiren bir M ifadesini okunur hâle getirir: "metin", parametre, önceki adım ve bunların & ile birleşimi.
 * Değeri bilinmeyen parça {Ad} diye gösterilir; parça sessizce düşürülmez.
 * Dönüş: { value, param } · { ref } (değeri bulunamayan ad) · null
 */
function argValue(a, params, src = '', seen = new Set()) {
  if (a == null) return null;
  let i = 0, value = '', known = false, only = null, terms = 0; const used = [], n = a.length;
  const ws = () => { while (i < n && /\s/.test(a[i])) i++; };
  for (;;) {
    ws(); if (i >= n) break;
    if (a[i] === '"') {
      const m = /^"(?:[^"]|"")*"/.exec(a.slice(i)); if (!m) return null;
      value += unquote(m[0]); known = true; i += m[0].length;
    } else {
      const m = /^(?:#"((?:[^"]|"")*)"|([\p{L}_][\p{L}\p{N}_.]*))/u.exec(a.slice(i)); if (!m) return null;
      const name = m[1] != null ? m[1].replace(/""/g, '"') : m[2]; i += m[0].length; ws();
      if (a[i] === '(') {
        const { args, end } = callArgs(a, i); i = end + 1;
        // İç içe çağrı: File.Contents(x) konumu taşır; Text.Trim(x) gibi sarmalayıcıda da ilk argümana bakılır
        const r = argValue(args[0], params, src, seen);
        if (r && r.value != null) { value += r.value; known = true; if (r.param) used.push(r.param); } else if (r && (r.ref || r.param)) { only = only || r.ref || r.param; value += `{${r.ref || r.param}}`; } else value += '{…}';
      } else {
        const p = params.get(norm(name));
        if (p) { used.push(name); if (p.value == null) { only = only || name; value += `{${name}}`; } else { value += redactNamed(name, p.value); known = true; } }
        else {
          const at = seen.has(name) ? -1 : stepAt(src, name), r = at >= 0 ? argValue(stepExpr(src, at), params, src, new Set([...seen, name])) : null;
          if (r && r.value != null) { value += r.value; known = true; if (r.param) used.push(r.param); } else { only = only || name; value += `{${name}}`; }
        }
      }
    }
    terms++; ws();
    if (a[i] === '&') { i++; continue; }
    break;
  }
  if (!terms) return null;
  if (!known) { const p = used[0]; return p ? { value: terms > 1 ? value : null, param: p } : only ? (terms > 1 ? { value, param: null } : { ref: only }) : null; }
  return used.length ? { value, param: [...new Set(used)].join(', ') } : { value };
}
/** Adımın ifadesi: üst düzey virgüle kadar (argValue birleşim bitince kendiliğinden durur). */
const stepExpr = (s, at) => callArgs('(' + s.slice(at) + ')', 0).args[0] || '';

/* Bağlayıcı tablosu. Sıra önemli: daha özel olan önce (Excel.Workbook(File.Contents(...)) → excel, file değil). */
const CONNECTORS = [
  { re: /\bExcel\.Workbook\s*\(/g, type: 'excel', arg: a => a[0] },
  { re: /\bCsv\.Document\s*\(/g, type: 'csv', arg: a => a[0] },
  { re: /\bXml\.(?:Tables|Document)\s*\(/g, type: 'file', web: true, arg: a => a[0] },
  { re: /\bJson\.Document\s*\(\s*Binary\.Decompress/g, type: 'entered', arg: () => null },
  { re: /\bTable\.FromRows\s*\(\s*Json\.Document\s*\(\s*Binary\.Decompress/g, type: 'entered', arg: () => null },
  { re: /\bJson\.Document\s*\(/g, type: 'file', web: true, arg: a => a[0] },
  { re: /#table\s*\(/g, type: 'entered', arg: () => null },
  { re: /\bFolder\.(?:Files|Contents)\s*\(/g, type: 'folder', arg: a => a[0] },
  { re: /\bSharePoint\.(?:Files|Contents|Tables)\s*\(/g, type: 'sharepoint', arg: a => a[0] },
  { re: /\bSql\.Databases?\s*\(/g, type: 'sql', arg: a => a[0], db: a => a[1] },
  { re: /\bOracle\.Database\s*\(/g, type: 'oracle', arg: a => a[0] },
  { re: /\bPostgreSQL\.Database\s*\(/g, type: 'postgresql', arg: a => a[0], db: a => a[1] },
  { re: /\bMySQL\.Database\s*\(/g, type: 'mysql', arg: a => a[0], db: a => a[1] },
  { re: /\bSnowflake\.Databases\s*\(/g, type: 'snowflake', arg: a => a[0] },
  { re: /\bGoogleBigQuery\.Database\s*\(/g, type: 'bigquery', arg: () => null },
  { re: /\bDatabricks\.(?:Catalogs|Contents)\s*\(/g, type: 'databricks', arg: a => a[0] },
  { re: /\bAnalysisServices\.Databases?\s*\(/g, type: 'ssas', arg: a => a[0], db: a => a[1] },
  { re: /\bOdbc\.(?:DataSource|Query)\s*\(/g, type: 'odbc', arg: a => a[0] },
  { re: /\bOleDb\.(?:DataSource|Query)\s*\(/g, type: 'oledb', arg: a => a[0] },
  { re: /\bOData\.Feed\s*\(/g, type: 'odata', arg: a => a[0] },
  { re: /\bWeb\.(?:Contents|Page|BrowserContents)\s*\(/g, type: 'web', web: true, arg: a => a[0] },
  { re: /\bAzureStorage\.(?:Blobs|DataLake|Tables)\s*\(/g, type: 'azure', arg: a => a[0] },
  { re: /\b(?:PowerPlatform|PowerBI)\.Dataflows\s*\(/g, type: 'dataflow', arg: () => null },
  { re: /\bFabric\.Warehouse\s*\(/g, type: 'warehouse', arg: () => null },
  { re: /\b(?:Lakehouse|FabricLakehouse)\.Contents\s*\(/g, type: 'lakehouse', arg: () => null },
  { re: /\bSapHana\.Database\s*\(/g, type: 'saphana', arg: a => a[0] },
  { re: /\bSalesforce\.(?:Data|Reports)\s*\(/g, type: 'salesforce', arg: () => null },
  { re: /\bFile\.Contents\s*\(/g, type: 'file', arg: a => a[0] }
];

/**
 * M sorgusunun kaynaklarını ve başvurduğu diğer sorguları çıkarır.
 * params: Map(norm(ad) → { value }) — parametre sorguları
 * queryNames: Set(norm(ad)) — modeldeki paylaşılan sorgular (başvuru tespiti için)
 * tableNames: Set(ad) — modeldeki tabloların sorguları; M büyük/küçük harfe duyarlı olduğu için ad aynen aranır
 */
export function sourcesOfM(expr, params = new Map(), queryNames = new Set(), tableNames = new Set()) {
  const s = stripMComments(expr), found = [], taken = [];
  const noStrings = s.replace(/(#?)"(?:[^"]|"")*"/g, (m0, hash) => (hash ? m0 : '""'));
  // let içinde tanımlanan adımlar (#"Ad" = … ya da Ad = …)
  const defined = new Set(); let dm; const defRe = /#"((?:[^"]|"")*)"\s*=(?!=)|(?:^|[\s,])([A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF]*)\s*=(?!=)/g;
  while ((dm = defRe.exec(noStrings))) defined.add(norm((dm[1] != null ? dm[1].replace(/""/g, '"') : dm[2])));
  // Bağlayıcı aranırken metinlerin içi boşlukla maskelenir (konumlar aynı kalır)
  const masked = s.replace(/"(?:[^"]|"")*"/g, m0 => '"' + ' '.repeat(m0.length - 2) + '"');
  CONNECTORS.forEach(c => {
    c.re.lastIndex = 0; let m;
    while ((m = c.re.exec(masked))) {
      const at = m.index, open = s.indexOf('(', at + m[0].length - 1);
      if (taken.some(t => at >= t.from && at < t.to)) continue;          // daha özel bir bağlayıcının içinde
      const { args, end } = callArgs(s, open);
      const loc = c.arg(args), db = c.db ? c.db(args) : null;
      const v = argValue(loc, params, s), d = argValue(db, params, s);
      // Json.Document(Web.Contents(…)) bir dosya değil, web adresidir; RelativePath adresin devamıdır
      const inner = s.slice(at, end), web = c.web && (c.type === 'web' || /^[\w.]+\s*\(\s*Web\.(?:Contents|BrowserContents)\s*\(/.test(inner));
      if (web && v && v.value != null) {
        const rp = /\bRelativePath\s*=\s*/.exec(inner.replace(/"(?:[^"]|"")*"/g, q => '"' + ' '.repeat(q.length - 2) + '"')), r = rp && argValue(callArgs('(' + inner.slice(rp.index + rp[0].length), 0).args[0], params, s);
        const tail = r && (r.value != null ? r.value : r.ref ? `{${r.ref}}` : r.param ? `{${r.param}}` : null);
        if (tail) { v.value = v.value.replace(/\/+$/, '') + '/' + tail.replace(/^\/+/, ''); if (r.param) v.param = [v.param, r.param].filter(Boolean).join(', '); }
      }
      // Sql.Databases("srv"){[Name="DW"]}[Data]: veritabanı sonraki gezinme adımındadır; tek ad geçiyorsa odur
      const nav = !d && c.type === 'sql' ? [...new Set([...s.slice(end).matchAll(/\{\s*\[\s*Name\s*=\s*"((?:[^"]|"")*)"\s*\]\s*\}\s*\[\s*Data\s*\]/g)].map(x => x[1].replace(/""/g, '"')))] : [];
      found.push({ type: web ? 'web' : c.type, location: v && v.value != null ? v.value : null, param: v && v.param ? v.param : (v && v.ref ? v.ref : null), database: d && d.value != null ? d.value : nav.length === 1 ? nav[0] : null, at });
      taken.push({ from: at, to: end });
    }
  });
  // Başka bir sorguya başvuru: #"Ad" ya da düz ad, modeldeki paylaşılan sorgulardan biriyse
  const refs = new Set();
  const idRe = /#"((?:[^"]|"")*)"|\b([A-Za-z_][\w]*)\b/g; let m;
  while ((m = idRe.exec(noStrings))) {
    const name = (m[1] != null ? m[1].replace(/""/g, '"') : m[2]);
    if (queryNames.has(norm(name)) && !params.has(norm(name))) refs.add(name);
  }
  // Birleştirilen ya da kaynak alınan başka tablo sorgusu: Table.NestedJoin(x, {"k"}, Customers, …)
  if (tableNames.size) scanM(expr).refs.forEach(name => { if (tableNames.has(name) && !params.has(norm(name)) && ![...refs].some(r => norm(r) === norm(name))) refs.add(name); });
  // Modelde olmayan sorgulara başvuru (yüklenmeyen ara sorgular): let içinde adım olarak tanımlanmamış #"Ad"
  const external = new Set(); const extRe = /#"((?:[^"]|"")*)"/g; let em;
  while ((em = extRe.exec(noStrings))) {
    if (/\[\s*$/.test(noStrings.slice(Math.max(0, em.index - 4), em.index))) continue;   // [#"Sütun"] alan erişimi, sorgu değil
    const nm = em[1].replace(/""/g, '"'); if (!defined.has(norm(nm)) && !queryNames.has(norm(nm)) && !tableNames.has(nm) && !params.has(norm(nm))) external.add(nm);
  }
  const esc = k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lowNs = noStrings.toLowerCase();
  const usedParams = [...params.keys()].filter(k => lowNs.includes('#"' + k.replace(/"/g, '""') + '"') || new RegExp('(^|[^\\w"#])' + esc(k) + '([^\\w"]|$)').test(lowNs));
  // Bilinmeyen bağlayıcı: Ad.Ad( biçiminde, M standart kitaplığı dışında. Tanınmayan çağrı varken "dış kaynak yok" denmez.
  const unknown = [];
  if (!found.length) {
    const cand = /\b([A-Z][A-Za-z0-9]*)\.([A-Z][A-Za-z0-9]*)\s*\(/g; let u;
    while ((u = cand.exec(masked))) if (!M_LIBRARY.has(u[1]) || /^(Database|Databases|Contents|Files|Feed|DataSource|Catalogs|Warehouse)$/.test(u[2])) unknown.push(u[1] + '.' + u[2]);
  }
  // Aynı sorgunun önceki bir adımını okuyan bağlayıcı yeni kaynak değildir: Csv.Document(Dosya) gibi
  const fresh = found.filter(f => !(f.location == null && f.param && defined.has(norm(f.param)) && !params.has(norm(f.param))));
  const uniq = [];
  fresh.sort((a, b) => a.at - b.at).forEach(f => { const k = f.type + '|' + (f.location || f.param || '') + '|' + (f.database || ''); if (!uniq.some(x => x.k === k)) uniq.push({ ...f, k }); });
  return {
    sources: uniq.map(({ k, at, ...f }) => f),
    refs: [...refs],
    external: [...external],
    params: usedParams,
    unknown: [...new Set(unknown)]
  };
}

const M_LIBRARY = new Set('Table List Record Text Number Date DateTime DateTimeZone Duration Time Binary BinaryFormat Json Xml Html Splitter Combiner Replacer Comparer Value Type Function Expression Error Lines Character Byte Logical Compression Occurrence Order JoinKind Int8 Int16 Int32 Int64 Currency Percentage Decimal Double Single Guid Uri Diagnostics Cube Variable Module Action RowExpression ItemExpression QuoteStyle Csv File Any None Null Excel Web Pdf Soda Culture Tables Identity Embedded Progress Graph WebMethod BinaryEncoding BinaryOccurrence ByteOrder ExtraValues GroupKind JoinAlgorithm JoinSide MissingField PercentileMode RankKind RoundingMode SapBusinessWarehouseExecutionMode TraceLevel Day'.split(' '));

/** Parametre sorgusu mu? "x" meta [IsParameterQuery=true, ...] */
export function parameterValue(expr) {
  const s = stripMComments(expr).trim();
  if (!/IsParameterQuery\s*=\s*true/i.test(s)) return null;
  const m = /^([\s\S]*?)\s+meta\b\s*\[/i.exec(s); if (!m) return { value: null };
  const v = m[1].trim(); if (!v || /^null$/i.test(v)) return { value: null };
  if (/^"(?:[^"]|"")*"$/.test(v)) return { value: unquote(v) };
  // #datetime(2024, 1, 1, 0, 0, 0) → 2024-01-01 00:00:00; tanınmayan ifade olduğu gibi gösterilir ("değer yok" denmez)
  const d = /^#(date|datetime|datetimezone|time)\s*\(([^()]*)\)$/i.exec(v);
  if (d) {
    const a = d[2].split(',').map(x => x.trim()), two = x => String(x == null ? 0 : x).padStart(2, '0');
    if (a.every(x => /^\d+(\.\d+)?$/.test(x) || (/^-\d+$/.test(x)))) {
      const clock = x => `${two(x[0])}:${two(x[1])}:${two(x[2])}`;
      if (/^time$/i.test(d[1])) return { value: clock(a) };
      return { value: `${String(a[0]).padStart(4, '0')}-${two(a[1])}-${two(a[2])}` + (a.length > 3 ? ' ' + clock(a.slice(3)) : '') };
    }
  }
  return { value: v };
}

/* ---------------------------------------------------------------- Soyağacı grafiği */

const LIVE_KINDS = new Set(['field', 'filter', 'format', 'title', 'viscalc']);
export const visualKey = u => [u.report || '', u.page || '', u.visual && typeof u.visual === 'object' ? (u.visual.id ? '#' + u.visual.id : (u.visual.type || '') + '\u0001' + (u.visual.title || '')) : String(u.visual || '')].join('\u0002');

/**
 * analyze() sonucundan soyağacı grafiği kurar.
 * Dönüş: { sources, queries, visuals, tableQueries, ... } ve iki yönlü izleme için dizinler.
 */
export function buildLineage(res) {
  const params = new Map(), shared = new Map(), inSecret = new Set();
  // Adı masum ama gizli yerde kullanılan parametre: "?token=" & Deger
  [...(res.expressions || []), ...res.tables.flatMap(t => t.queries || [])].forEach(e => secretArguments(e.expr).forEach(n => inSecret.add(norm(n))));
  (res.expressions || []).forEach(e => {
    const pv = parameterValue(e.expr);
    if (pv) params.set(norm(e.name), { name: e.name, value: pv.value != null && inSecret.has(norm(e.name)) ? MASK : redactNamed(e.name, pv.value), description: redactSecrets(e.description || '', 'text') });
    else shared.set(norm(e.name), e);
  });
  const queryNames = new Set([...shared.keys(), ...params.keys()]), tableNames = new Set(res.tables.filter(t => (t.queries || []).length || (t.parts || []).length).map(t => t.name));
  const sources = [], sourceIdx = new Map();
  // Parola ve anahtarlar grafiğe hiç girmez: ekran, devir belgesi ve MCP çıktısı buradan beslenir
  const addSource = f0 => {
    const f = { ...f0, location: redactSecrets(f0.location, 'text'), database: redactSecrets(f0.database, 'text') };
    const loc = f.location != null ? f.location : (f.param ? '{' + f.param + '}' : '');
    const k = f.type + '|' + norm(loc) + '|' + norm(f.database || '');
    if (sourceIdx.has(k)) return sourceIdx.get(k);
    const src = { id: sources.length, type: f.type, location: f.location, param: f.param || null, database: f.database || null, queries: [] };
    sources.push(src); sourceIdx.set(k, src.id); return src.id;
  };
  const queries = [];
  const mkQuery = (name, expr, table, extra = {}) => {
    const p = sourcesOfM(expr, params, queryNames, tableNames);
    p.refs = p.refs.filter(r => r !== table && r !== name);
    const q = { id: queries.length, name, table, expr: redactSecrets(expr, 'm', name), isFunction: /^\s*\([^)]*\)\s*(as\s+[\w ]+)?=>/.test(stripMComments(expr)), mode: extra.mode || null, description: redactSecrets(extra.description || '', 'text'), sourceIds: [], refs: p.refs, external: p.external, params: p.params.map(k => params.get(k).name), unknown: p.unknown, direct: p.sources.length > 0 };
    p.sources.forEach(f => { const id = addSource(f); if (!q.sourceIds.includes(id)) q.sourceIds.push(id); });
    queries.push(q); return q;
  };
  shared.forEach(e => mkQuery(e.name, e.expr, null, { description: e.description }));
  const tableQueries = new Map();
  res.tables.forEach(t => (t.queries || []).forEach(tq => {
    const q = mkQuery(tq.name, tq.expr, t.name, { mode: tq.mode });
    if (!tableQueries.has(t.id)) tableQueries.set(t.id, []); tableQueries.get(t.id).push(q.id);
  }));
  // M sorgusu olmayan bölümler: DirectLake (kaynağı paylaşılan ifade) ve eski tarz veri kaynağı (provider)
  const dsOf = name => (res.dataSources || []).find(d => norm(d.name) === norm(name));
  res.tables.forEach(t => (t.parts || []).forEach(p => {
    const ds = dsOf(p.source), e = !ds && shared.get(norm(p.source));
    const q = { id: queries.length, name: p.name, table: t.name, expr: '', isFunction: false, mode: p.mode, description: '', entity: p.entity || '', sourceIds: [], refs: e ? [e.name] : [], external: !e && !ds && p.source ? [p.source] : [], params: [], unknown: [], direct: !!ds };
    if (ds) q.sourceIds.push(addSource({ type: ds.type, location: ds.location || ds.name, param: null, database: ds.database }));
    queries.push(q); if (!tableQueries.has(t.id)) tableQueries.set(t.id, []); tableQueries.get(t.id).push(q.id);
  }));
  const queriesNamed = r => queries.filter(x => (x.table ? x.table === r : norm(x.name) === norm(r)));
  // Başvuru zinciri üzerinden kaynakları topla (döngüye karşı korumalı)
  const allSources = (q, seen = new Set()) => {
    if (seen.has(q.id)) return []; seen.add(q.id);
    const out = [...q.sourceIds];
    q.refs.forEach(r => queriesNamed(r).forEach(rq => allSources(rq, seen).forEach(id => { if (!out.includes(id)) out.push(id); })));
    return out;
  };
  queries.forEach(q => { q.allSourceIds = allSources(q); q.allSourceIds.forEach(id => { if (!sources[id].queries.includes(q.id)) sources[id].queries.push(q.id); }); });

  // Görseller: aynı rapor + sayfa + tür + başlık tek görsel sayılır
  const visuals = [], visualIdx = new Map();
  res.nodes.forEach(n => n.usages.forEach(u => {
    if (!LIVE_KINDS.has(u.kind) || !u.page) return;
    const k = visualKey(u);
    if (!visualIdx.has(k)) {
      const v = u.visual && typeof u.visual === 'object' ? u.visual : { type: 'visual', title: null };
      visualIdx.set(k, visuals.length);
      visuals.push({ id: visuals.length, report: u.report, page: u.page, state: u.state, type: v.type, title: redactSecrets(v.title, 'text'), name: v.id || null, nodeIds: [], kinds: {} });
    }
    const vis = visuals[visualIdx.get(k)];
    if (!vis.nodeIds.includes(n.id)) vis.nodeIds.push(n.id);
    vis.kinds[n.id] = [...new Set([...(vis.kinds[n.id] || []), u.kind])];
  }));
  // Alanı modelde olmayan görsel de bir görseldir: listede kalır, eksik alanı adıyla yazılır
  const ghost = new Map();
  (res.missing || []).forEach(m => m.where.forEach(u => {
    if (!LIVE_KINDS.has(u.kind) || !u.page || !u.visual || typeof u.visual !== 'object') return;
    const k = visualKey(u), label = m.type === 'measure' ? m.name : `${m.table}[${m.name}]`;
    if (!visualIdx.has(k)) { visualIdx.set(k, visuals.length); visuals.push({ id: visuals.length, report: u.report, page: u.page, state: u.state, type: u.visual.type, title: redactSecrets(u.visual.title, 'text'), name: u.visual.id || null, nodeIds: [], kinds: {} }); }
    const v = visuals[visualIdx.get(k)]; if (!ghost.has(v)) ghost.set(v, new Set()); ghost.get(v).add(label);
  }));
  visuals.forEach(v => { v.missing = [...(ghost.get(v) || [])]; });
  // Görseller raporun sayfa sırasında durur
  const reps = res.reports || [], rank = v => { const r = reps.findIndex(x => x.name === v.report), p = r < 0 ? -1 : (reps[r].pageOrder || []).indexOf(v.page); return (r < 0 ? reps.length : r) * 1e6 + (p < 0 ? 1e5 : p); };
  const keyOf = new Map([...visualIdx].map(([k, i]) => [visuals[i], k]));
  visuals.sort((a, b) => rank(a) - rank(b)).forEach((v, i) => { v.id = i; visualIdx.set(keyOf.get(v), i); });
  return { sources, queries, visuals, tableQueries, params: [...params.values()], visualIdx };
}

/** Başvurulan adın sorguları: tablo adı aynen, paylaşılan sorgu büyük/küçük harf gözetmeden. */
const queriesOf = (lin, r) => lin.queries.filter(x => (x.table ? x.table === r : norm(x.name) === norm(r)));

/**
 * Yukarı doğru iz (görsel ya da düğümden kaynağa): "bu sayı nereden geliyor?"
 * start: { kind: 'visual' | 'node' | 'table', id }
 */
export function traceUp(res, lin, start) {
  const out = { visuals: new Set(), nodes: new Set(), tables: new Set(), queries: new Set(), sources: new Set() };
  const seeds = start.kind === 'visual' ? lin.visuals[start.id].nodeIds : start.kind === 'node' ? [start.id] : [];
  if (start.kind === 'visual') out.visuals.add(start.id);
  const q = [...seeds], tq = start.kind === 'table' ? [start.id] : [];
  const addTable = id => { if (!out.tables.has(id)) tq.push(id); };
  while (q.length || tq.length) {
    if (tq.length) {
      // Bütün olarak anılan ya da başlangıç olan tablo: hesaplanmışsa formülünün dayandıkları da zincirdedir
      const id = tq.pop(); if (out.tables.has(id)) continue; out.tables.add(id);
      if (res.tables[id].calculated) { res.tables[id].usesNodes.forEach(u => q.push(u)); res.tables[id].usesTables.forEach(addTable); }
      continue;
    }
    const id = q.pop(); if (out.nodes.has(id)) continue; out.nodes.add(id);
    const n = res.nodes[id]; n.uses.forEach(u => q.push(u)); n.usesTables.forEach(addTable);
    // Ölçünün durduğu tablo yalnız bir klasördür; veri kullandığı sütun ve tablolardan gelir
    if (n.tableId != null && n.kind === 'column') addTable(n.tableId);
  }
  out.tables.forEach(tid => (lin.tableQueries.get(tid) || []).forEach(qid => {
    const seen = new Set(), todo = [qid];
    while (todo.length) { const k = todo.pop(); if (seen.has(k)) continue; seen.add(k); out.queries.add(k); lin.queries[k].refs.forEach(r => queriesOf(lin, r).forEach(x => todo.push(x.id))); }
    lin.queries[qid].allSourceIds.forEach(s => out.sources.add(s));
  }));
  return toArrays(out);
}

/**
 * Aşağı doğru iz (etki analizi): "bu kaynak / sorgu / tablo / measure değişirse ne etkilenir?"
 * start: { kind: 'source' | 'query' | 'table' | 'node', id }
 */
export function traceDown(res, lin, start) {
  const out = { visuals: new Set(), nodes: new Set(), tables: new Set(), queries: new Set(), sources: new Set() };
  // Sorguyu okuyan bütün sorgular (birleştirme zinciri dahil) ve bunların yüklediği tablolar
  const tablesFromQuery = qid => {
    const seen = new Set([qid]), todo = [qid];
    while (todo.length) { const k = lin.queries[todo.pop()], name = k.table || k.name; lin.queries.forEach(x => { if (!seen.has(x.id) && x.refs.some(r => (k.table ? r === name : norm(r) === norm(name)))) { seen.add(x.id); todo.push(x.id); } }); }
    return res.tables.filter(t => (lin.tableQueries.get(t.id) || []).some(x => seen.has(x))).map(t => t.id);
  };
  let seedTables = [], seedNodes = [];
  if (start.kind === 'source') {
    out.sources.add(start.id);
    lin.sources[start.id].queries.forEach(qid => { out.queries.add(qid); seedTables.push(...tablesFromQuery(qid)); });
  } else if (start.kind === 'query') { out.queries.add(start.id); seedTables = tablesFromQuery(start.id); lin.queries[start.id].allSourceIds.forEach(s => out.sources.add(s)); }
  else if (start.kind === 'table') seedTables = [start.id];
  else seedNodes = [start.id];
  const q = [...seedNodes], tq = [...seedTables], done = new Set();
  while (q.length || tq.length) {
    if (tq.length) {
      const id = tq.pop(); if (done.has(id)) continue; done.add(id); out.tables.add(id);
      const t = res.tables[id]; t.nodes.forEach(i => { if (res.nodes[i].kind === 'column') q.push(i); }); t.usedByNodes.forEach(i => q.push(i)); t.usedByTables.forEach(i => tq.push(i));
      continue;
    }
    const id = q.pop(); if (out.nodes.has(id)) continue; out.nodes.add(id);
    const n = res.nodes[id]; n.usedBy.forEach(u => q.push(u)); if (n.kind === 'column' && n.tableId != null) out.tables.add(n.tableId);
  }
  lin.visuals.forEach(v => { if (v.nodeIds.some(id => out.nodes.has(id))) out.visuals.add(v.id); });
  return toArrays(out);
}
const toArrays = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v]]));

/* ---------------------------------------------------------------- İlişki uyarıları */

/** Riskli ilişkiler ve ilişkisiz tablolar. Kod listesi i18n.js'de metne çevrilir. */
export function relationshipWarnings(res) {
  const w = [], sys = new Set(res.tables.filter(t => t.system).map(t => norm(t.name)));
  (res.relationships || []).forEach((r, i) => {
    if (sys.has(norm(r.fromTable)) || sys.has(norm(r.toTable))) return; // otomatik tarih tablosu: ayrı söylenir
    if (r.crossFilter === 'both') w.push({ code: 'bothDirections', rel: i });
    if (r.fromCard === 'many' && r.toCard === 'many') w.push({ code: 'manyToMany', rel: i });
    if (!r.active) w.push({ code: 'inactive', rel: i });
    if (r.fromCard === 'one' && r.toCard === 'one') w.push({ code: 'oneToOne', rel: i });
  });
  const linked = new Set(); (res.relationships || []).forEach(r => { linked.add(norm(r.fromTable)); linked.add(norm(r.toTable)); });
  res.tables.filter(t => !t.system && !t.calcGroup && t.nodes.some(id => res.nodes[id].kind === 'column') && !linked.has(norm(t.name)))
    .filter(t => !t.nodes.every(id => res.nodes[id].kind === 'measure'))
    .forEach(t => w.push({ code: 'isolated', table: t.id }));
  return w;
}

/* ---------------------------------------------------------------- Ölçü nerede kullanılıyor? */

/**
 * Ölçünün görsellere ulaşan yolu: doğrudan sayfalar ya da üzerinden ulaştığı ölçüler.
 * Dönüş: { pages, count, via: [{ name, pages }] }
 */
export function usageRoute(res, lin, n) {
  const pagesOf = id => [...new Set(lin.visuals.filter(v => v.nodeIds.includes(id)).map(v => v.page))];
  const pages = pagesOf(n.id), via = [], seen = new Set([n.id]), todo = [...n.usedBy];
  if (!pages.length) while (todo.length) {
    const id = todo.shift(); if (seen.has(id)) continue; seen.add(id);
    const p = pagesOf(id); if (p.length) via.push({ name: res.nodes[id].kind === 'measure' ? res.nodes[id].name : nodeLabel(res.nodes[id]), pages: p }); else res.nodes[id].usedBy.forEach(u => todo.push(u));
  }
  return { pages, count: lin.visuals.filter(v => v.nodeIds.includes(n.id)).length, via };
}
