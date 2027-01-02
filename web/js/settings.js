// Measure Sieve · Ekip ayarları (measure-sieve.json): kapalı kurallar, bilerek kabul edilen bulgular ve kuruma özel kurallar.
// Dosya modelin yanında durur; ekran, komut satırı, GitHub eylemi ve MCP aynı dosyayı aynı işlevle okur.
// Hiçbir bulgu sessizce yok olmaz: kabul edilenler ayrı listede nedeniyle yazılır, süresi dolan ya da karşılığı kalmayan kabul söylenir.
import { norm, nodeLabel } from './core.js';
import { modelHealth, HEALTH_RULES } from './health.js';
import { bpaList, readBpaRules, runBpa, SLOW_REGEX } from './bpa.js';
import { MS_NAME, MS_RULES } from './bpa-microsoft.js';

export const SETTINGS_FILE = 'measure-sieve.json';
export const isSettingsPath = p => /(^|[\\/])measure-sieve\.json$/i.test(String(p));
export const emptySettings = () => ({ off: [], severity: {}, accepted: [], rules: [], tests: [] });
/** Sağlık dışındaki kuralların da (komut satırında) kapatılıp kabul edilebilmesi için */
const EXTRA = ['missing', 'broken', 'unused'], BUILTIN = new Set([...HEALTH_RULES.map(([c]) => c), ...EXTRA]);
const LEVEL = { high: 0, yuksek: 0, medium: 1, orta: 1, info: 2, bilgi: 2 };
const str = v => (typeof v === 'string' ? v.trim() : '');
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const realDay = s => { const m = DAY.exec(s), d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return !!d && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };

/* ---------------------------------------------------------------- Kuruma özel kurallar */

/** Hangi öğede hangi alanlar sorulabilir. Veri satırı yoktur; yalnız modelin ve raporun tanımı. */
export const RULE_FIELDS = {
  measure: ['name', 'table', 'folder', 'format', 'description', 'expression', 'hidden', 'uses'],
  column: ['name', 'table', 'type', 'format', 'description', 'expression', 'hidden', 'calculated', 'summarizeBy', 'uses'],
  table: ['name', 'description', 'hidden', 'calculated', 'columns', 'measures'],
  page: ['name', 'report', 'visuals'],
  report: ['name', 'pages', 'visuals']
};
const OPS = ['matches', 'equals', 'in', 'empty', 'min', 'max'];
function readCond(c, on) {
  if (!c || typeof c !== 'object') return ['cond'];
  if (!RULE_FIELDS[on].includes(c.field)) return ['field', String(c.field), RULE_FIELDS[on].join(', ')];
  const ops = OPS.filter(o => c[o] !== undefined); if (ops.length !== 1) return ['op', c.field, OPS.join(', ')];
  const yabanci = Object.keys(c).filter(k => !['field', 'not', ...OPS].includes(k)); if (yabanci.length) return ['key', yabanci.join(', ')];
  const op = ops[0], v = c[op];
  if (op === 'matches') {
    if (typeof v !== 'string' || v.length > 300) return ['regex', String(v).slice(0, 60)];
    if (SLOW_REGEX.test(v)) return ['slow', v];
    try { return { field: c.field, op, not: c.not === true, v: new RegExp(v, 'iu') }; } catch { return ['regex', v]; }
  }
  if (op === 'in' && !Array.isArray(v)) return ['value', c.field]; if (op === 'empty' && typeof v !== 'boolean') return ['value', c.field];
  if ((op === 'min' || op === 'max') && typeof v !== 'number') return ['value', c.field];
  return { field: c.field, op, not: c.not === true, v: op === 'in' ? v.map(norm) : op === 'equals' ? norm(v) : v };
}
function holds(c, o) {
  const x = o[c.field], s = x == null ? '' : String(x);
  const r = c.op === 'matches' ? c.v.test(s.slice(0, 20000)) : c.op === 'equals' ? norm(s) === c.v : c.op === 'in' ? c.v.includes(norm(s)) : c.op === 'empty' ? (!s.trim()) === c.v : c.op === 'min' ? Number(x) >= c.v : Number(x) <= c.v;
  return c.not ? !r : r;
}
function readRule(r, used) {
  const id = str(r && r.id); if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,59}$/u.test(id)) return { bad: ['id', id || '?'] };
  if (BUILTIN.has(id) || used.has(id)) return { bad: ['taken', id] };
  const title = str(r.title); if (!title) return { bad: ['title', id] };
  if (!RULE_FIELDS[r.on]) return { bad: ['on', id, Object.keys(RULE_FIELDS).join(', ')] };
  const liste = k => (r[k] == null ? [] : Array.isArray(r[k]) ? r[k] : [r[k]]).map(c => readCond(c, r.on)), when = liste('when'), must = liste('must');
  const hata = [...when, ...must].find(Array.isArray); if (hata) return { bad: [hata[0], id, ...hata.slice(1)] };
  if (!when.length && !must.length) return { bad: ['noCheck', id] };
  const sev = r.severity === undefined ? 1 : LEVEL[norm(r.severity)]; if (sev === undefined) return { bad: ['severity', id] };
  return { rule: { id, title: title.slice(0, 200), why: str(r.why).slice(0, 1000), on: r.on, sev, when, must } };
}
function subjects(R, on) {
  const user = R.tables.filter(x => !x.system);
  if (on === 'table') return user.map(x => ({ key: x.name, o: { ...x, columns: R.nodes.filter(n => n.tableId === x.id && n.kind === 'column').length, measures: R.nodes.filter(n => n.tableId === x.id && n.kind === 'measure').length } }));
  if (on === 'report') return (R.reports || []).map(r => ({ key: r.name, o: r }));
  if (on === 'page') return (R.reports || []).flatMap(r => (r.pageOrder || []).map(p => ({ key: (R.reports.length > 1 ? r.name + ' › ' : '') + p, o: { name: p, report: r.name, visuals: (r.pageVisuals || {})[p] || 0 } })));
  return R.nodes.filter(n => n.kind === on && n.origin === 'model' && !(n.tableId != null && R.tables[n.tableId].system))
    .map(n => ({ key: on === 'column' ? `${n.table}[${n.name}]` : n.name, id: n.id, o: { ...n, type: n.dataType, expression: n.expr, uses: n.usages.length + n.usedBy.size } }));
}
/** "when" hepsi doğru olan öğede "must" koşullarından biri tutmuyorsa bulgudur. "must" yoksa "when" bulgunun kendisidir. */
function customFindings(R, rules) {
  return rules.filter(r => !r.bpa).map(r => {
    const hit = subjects(R, r.on).filter(s => r.when.every(c => holds(c, s.o)) && (!r.must.length || !r.must.every(c => holds(c, s.o))));
    return { code: r.id, group: 'custom', n: hit.length, items: hit.map(h => h.key), nodes: hit.some(h => h.id == null) ? [] : hit.map(h => h.id), custom: { title: r.title, why: r.why, sev: r.sev } };
  }).filter(f => f.n);
}

/** Hazır kural dosyasının (BPARules.json) bulguları. Sonuç model ve dosya başına saklanır: ekran her çizimde yeniden hesaplamaz. */
const BPA_DONE = new WeakMap();
function bpaFindings(R, s) {
  const rules = s.rules.filter(r => r.bpa && !s.off.includes(r.id)); if (!rules.length || !R.raw) return { found: [], skipped: [] };
  const sig = rules.map(r => r.id).join('\n') + (s.bpaSig || ''), eski = BPA_DONE.get(R.raw); if (eski && eski.sig === sig) return eski;
  const o = runBpa(R.raw, rules), ids = new Map(R.nodes.filter(n => n.origin === 'model').map(n => [n.kind + '|' + n.table + '|' + n.name, n.id]));
  const nodeOf = x => ids.get((x.kind === 'Measure' ? 'measure' : /Column$/.test(x.kind) ? 'column' : x.kind) + '|' + x.table + '|' + x.name) ?? -1;
  const r = { sig, skipped: o.skipped, found: o.hits.map(h => ({ code: h.rule.id, group: 'bpa', n: h.items.length, items: h.items.map(x => x.key), nodes: h.items.map(nodeOf), ignored: h.items.map(x => x.ignored), custom: { title: h.rule.title, why: h.rule.why, sev: h.rule.sev } })) };
  BPA_DONE.set(R.raw, r); return r;
}

/** Hazır kuralın bizim kurallarımızdaki karşılığı: aynı öğe için aynı şey iki kez söylenmez */
const TWIN = { AVOID_FLOATING_POINT_DATA_TYPES: 'doubleCol', USE_THE_DIVIDE_FUNCTION_FOR_DIVISION: 'divide', DAX_COLUMNS_FULLY_QUALIFIED: 'refStyle', DAX_MEASURES_UNQUALIFIED: 'refStyle', AVOID_DUPLICATE_MEASURES: 'sameFormula', 'AVOID_USING_\'1-(X/Y)\'_SYNTAX': 'oneMinus', AVOID_USING_THE_IFERROR_FUNCTION: 'iferror', FILTER_COLUMN_VALUES: 'filterTable', FILTER_MEASURE_VALUES_BY_COLUMNS: 'filterMeasure', MEASURES_SHOULD_NOT_BE_DIRECT_REFERENCES_OF_OTHER_MEASURES: 'wrapper', EVALUATEANDLOG_SHOULD_NOT_BE_USED_IN_PRODUCTION_MODELS: 'evalLog', NUMERIC_COLUMN_SUMMARIZE_BY: 'sumId', PROVIDE_FORMAT_STRING_FOR_MEASURES: 'noFormat', HIDE_FOREIGN_KEYS: 'visibleKey', 'MONTH_(AS_A_STRING)_MUST_BE_SORTED': 'monthSort' };
const withoutTwins = (own, list) => { const at = new Map(own.map(f => [f.code, new Set(f.nodes)])); return list.map(f => { const s = at.get(TWIN[String(f.code).toUpperCase()]); if (!s) return f; const keep = f.nodes.map((n, i) => i).filter(i => !s.has(f.nodes[i])); return keep.length === f.items.length ? f : { ...f, n: keep.length, items: keep.map(i => f.items[i]), nodes: keep.map(i => f.nodes[i]), ignored: f.ignored && keep.map(i => f.ignored[i]) }; }).filter(f => f.n); };

/* ---------------------------------------------------------------- Dosyayı okuma ve yazma */

/** Ayar dosyasının metni → { settings, problems }. Yanlış yazılmış satır öteki satırları düşürmez, ama söylenir. */
/** files: "bpaFiles" içinde adı geçen kural dosyaları [{ name, text|null }] */
export function parseSettings(text, name = SETTINGS_FILE, files = []) {
  const s = emptySettings(), problems = [], sorun = (code, ...a) => problems.push({ code, name, args: a.map(x => String(x).slice(0, 200)) });
  let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { sorun('json', e.message); return { settings: s, problems, failed: true }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) { sorun('json', '{ … }'); return { settings: s, problems, failed: true }; }
  Object.keys(j).filter(k => !['$schema', 'version', 'off', 'severity', 'accepted', 'rules', 'bpaFiles', 'tests'].includes(k)).forEach(k => sorun('topKey', k));
  const dizi = k => { if (j[k] == null) return []; if (Array.isArray(j[k])) return j[k]; sorun('list', k); return []; };
  const ids = new Set(); dizi('rules').forEach(r => { const x = readRule(r, ids); if (x.bad) sorun(...x.bad); else { ids.add(x.rule.id); s.rules.push(x.rule); } });
  const ad = x => String(x).replace(/\\/g, '/').replace(/^\.\//, '');
  dizi('bpaFiles').forEach(b => {
    const f = norm(b) === MS_NAME ? { text: MS_RULES } : files.find(x => x.text != null && norm(ad(x.name)) === norm(ad(b))); if (!f) return sorun('bpaMissing', b); const l = bpaList(f.text); if (!l) return sorun('bpaBad', b);
    s.bpaSig = (s.bpaSig || '') + f.text; return readBpaRules(l).forEach(r => { if (BUILTIN.has(r.id) || ids.has(r.id)) return sorun('taken', r.id); ids.add(r.id); return s.rules.push(r); });
  });
  const known = c => BUILTIN.has(c) || ids.has(c);
  dizi('off').forEach(c => (known(c) ? s.off.push(c) : sorun('unknown', c)));
  if (j.severity && typeof j.severity === 'object') Object.entries(j.severity).forEach(([c, v]) => { const l = LEVEL[norm(v)]; if (!known(c)) sorun('unknown', c); else if (l === undefined) sorun('severity', c); else s.severity[c] = l; });
  dizi('accepted').forEach(a => {
    const rule = str(a && a.rule), item = str(a && a.item); if (!item) return sorun('item', rule || '?'); if (!known(rule)) return sorun('unknown', rule || '?');
    const until = str(a.until); if (until && !realDay(until)) return sorun('date', until);
    return s.accepted.push({ rule, item, model: str(a.model), reason: str(a.reason).slice(0, 500), until });
  });
  // Beklenen değer sınamaları: { measure, expect, filters?, tolerance?, name? }
  dizi('tests').forEach((x, i) => {
    const o = x && typeof x === 'object' ? x : {}, f = o.filters == null ? {} : o.filters, v = y => ['string', 'number', 'boolean'].includes(typeof y);
    if (!str(o.measure)) return sorun('testMeasure', i + 1); if (!(o.expect === null || (typeof o.expect === 'number' && Number.isFinite(o.expect)))) return sorun('testExpect', str(o.measure)); if (o.tolerance !== undefined && !(typeof o.tolerance === 'number' && o.tolerance >= 0)) return sorun('testExpect', str(o.measure));
    if (typeof f !== 'object' || Array.isArray(f) || !Object.entries(f).every(([k, y]) => /\[.+\]$/.test(k) && (v(y) || (Array.isArray(y) && y.length && y.every(v))))) return sorun('testFilter', str(o.measure));
    return s.tests.push({ name: str(o.name).slice(0, 120), measure: str(o.measure), expect: o.expect, filters: f, ...(o.tolerance === undefined ? {} : { tolerance: o.tolerance }) });
  });
  s.raw = { ...j }; return { settings: s, problems, failed: false };
}
/** Birden çok dosya (alt klasörlerde) birlikte geçerlidir. */
export function mergeSettings(list) {
  const out = emptySettings(); list.forEach(s => { out.off.push(...s.off); Object.assign(out.severity, s.severity); out.accepted.push(...s.accepted); out.tests.push(...(s.tests || [])); s.rules.forEach(r => { if (!out.rules.some(x => x.id === r.id)) out.rules.push(r); }); if (s.bpaSig) out.bpaSig = (out.bpaSig || '') + s.bpaSig; if (s.raw) out.raw = { ...(out.raw || {}), ...s.raw, rules: [...((out.raw || {}).rules || []), ...(Array.isArray(s.raw.rules) ? s.raw.rules : [])], tests: [...((out.raw || {}).tests || []), ...(Array.isArray(s.raw.tests) ? s.raw.tests : [])], bpaFiles: [...new Set([...((out.raw || {}).bpaFiles || []), ...(Array.isArray(s.raw.bpaFiles) ? s.raw.bpaFiles : [])])] }; });
  if (out.raw && !out.raw.rules.length) delete out.raw.rules; if (out.raw && !out.raw.tests.length) delete out.raw.tests; if (out.raw && !out.raw.bpaFiles.length) delete out.raw.bpaFiles; return out;
}
/** Ekrandaki kararları dosyaya çevirir. Kullanıcının elle yazdığı öteki alanlar (kurallar, önem) olduğu gibi kalır. */
export function settingsText(s) {
  const { accepted: _a, off: _o, version: _v, ...kalan } = (s && s.raw) || {};
  return JSON.stringify({ version: 1, ...kalan, ...(s.off.length ? { off: [...new Set(s.off)] } : {}), accepted: s.accepted.map(a => ({ rule: a.rule, item: a.item, ...(a.model ? { model: a.model } : {}), ...(a.reason ? { reason: a.reason } : {}), ...(a.until ? { until: a.until } : {}) })) }, null, 2) + '\n';
}

/* ---------------------------------------------------------------- Bulgulara uygulama */

/** Bulgunun dilden bağımsız adı. Sayılar (yüzde, adet) girmez: görsel biraz kayınca kabul düşmesin. */
export const itemKey = x => (typeof x === 'string' ? x : Object.values(x || {}).filter(v => typeof v === 'string' && v).join(' | ')) || '*';
const ciplak = s => norm(s).replace(/^\[([^[\]]*)\]$/, '$1');
const same = (pat, key) => { const p = ciplak(pat), k = ciplak(key); if (p === k) return true; if (!p.includes('*')) return false; return new RegExp('^' + p.split('*').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'su').test(k); };
const bugun = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Bu öğe bu kuralda bilerek kabul edilmiş mi: kabul kaydı ya da undefined. Süresi dolan kabul geçmez; "until" gününün kendisi dahildir. */
const allFor = (s, rule, key, model, today) => s.accepted.filter(a => a.rule === rule && (!a.until || a.until >= today) && (!a.model || norm(a.model) === norm(model)) && [].concat(key).some(k => same(a.item, k)));
export const acceptedFor = (s, rule, key, model, today = bugun()) => (s ? allFor(s, rule, key, model, today)[0] : undefined);
/** Öğenin kabul satırında yazılabilecek adları: ölçü "Ciro", "[Ciro]" ya da "Satış[Ciro]"; sütun "Satış[Tutar]"; tablo adıyla */
export const nodeKeys = n => (!n ? [] : Array.isArray(n.nodes) ? [n.name] : n.kind === 'measure' ? [n.name, nodeLabel(n)] : [nodeLabel(n)]);

/** Modelin içinde Tabular Editor'le yok sayılmış bulgu (BestPracticeAnalyzer_IgnoreRules açıklaması) */
const TE_IGNORED = { rule: '', item: '', model: '', reason: 'Tabular Editor', until: '' };
/** Çalıştırılamayan kuralın nedeni, ekrandaki dille */
export const skipText = (t, k) => t('bpa.' + k.code, { a: k.arg, n: k.n });
/** Sağlık bulguları + kuruma özel kurallar, ayarlar uygulanmış: { found, accepted: [{ f, i, by }], stale: [{ …kabul, why }] } */
export function checkedHealth(R, s = R && R.settings, today = bugun()) {
  const bpa = R && R.hasModel && s ? bpaFindings(R, s) : { found: [], skipped: [] };
  const own = modelHealth(R), raw = [...(R && R.hasModel && s ? customFindings(R, s.rules) : []), ...own, ...withoutTwins(own.filter(f => !s || !s.off.includes(f.code)), bpa.found)]; if (!s) return { found: raw, accepted: [], stale: [], skipped: [] };
  const off = new Set(s.off), found = [], accepted = [], hit = new Set();
  for (const f of raw) {
    if (off.has(f.code)) continue;
    const list = f.items.length ? f.items : [''], paired = f.items.length === f.nodes.length, at = f.at && f.at.length === f.items.length ? f.at : paired ? f.nodes : [], keep = [];   // tek satırlık bulgunun (otomatik tarih tabloları) öğesi yoktur: '*'
    list.forEach((x, i) => { if (f.ignored && f.ignored[i]) { accepted.push({ f, i, by: TE_IGNORED }); return; } const hepsi = allFor(s, f.code, [itemKey(x), ...nodeKeys(at[i] == null ? null : R.nodes[at[i]])], R.label, today); if (hepsi.length) { accepted.push({ f, i, by: hepsi[0] }); hepsi.forEach(a => hit.add(a)); } else keep.push(i); });
    if (keep.length === list.length) found.push(f); else if (keep.length) found.push({ ...f, n: keep.length, items: keep.map(i => f.items[i]), nodes: paired ? keep.map(i => f.nodes[i]) : at.length ? keep.map(i => at[i]).filter(x => x != null) : f.nodes, at: at.length ? keep.map(i => at[i]) : [] });
  }
  // Süresi dolan ve artık hiçbir bulguya uymayan kabul söylenir; başka modele ya da komut satırı kuralına ait olan söylenmez
  const stale = s.accepted.filter(a => !hit.has(a) && !EXTRA.includes(a.rule) && !off.has(a.rule) && (!a.model || norm(a.model) === norm(R.label))).map(a => ({ ...a, why: a.until && a.until < today ? 'expired' : 'gone' }));
  return { found, accepted, stale, skipped: bpa.skipped };
}
/** Kuralın ekrandaki adı ve açıklaması: kuruma özel kuralda dosyada yazan metin. */
export const ruleTitle = (t, f) => (f.custom ? f.custom.title : t('hl.' + f.code));
export const ruleWhy = (t, f) => (f.custom ? f.custom.why : t(`hl.${f.code}.why`));
export const ruleLevel = (f, s) => (s && s.severity[f.code] !== undefined ? s.severity[f.code] : f.custom ? f.custom.sev : ({ number: 1, source: 1, dax: 1 })[f.group] ?? 2);
/** Ayar dosyasındaki yanlış satır → ekrandaki uyarı (noteText) */
export const problemNote = p => ({ code: 'set.' + p.code, err: true, args: { name: String(p.name).split(/[\\/]/).pop(), a: p.args[0] || '', b: p.args[1] || '', c: p.args[2] || '' } });
