// Measure Sieve · Model sağlığı: modelin tanımından kesin anlaşılan ve ne yapılacağı belli olan 121 kural.
// Kural eklerken: yargı isteyen (ad biçimi, sayı biçimi) kural girmez; bulgu "şu öğede şunu yap" diye bitmelidir.
// Veri satırı okunmaz. Metinler i18n.js'de: hl.<kod> (ne), hl.<kod>.why (neden, ne yapmalı).
import { norm, tokenizeDax, scanM, stripM } from './core.js';
import { isSecretName, MASK } from './redact.js';
import { daxMistakes, conditions, queryMistakes } from './is-hatasi.js';
import { zeroDivide, dateMistakes, lookupMistakes, refStyle, countsRows } from './formul-riski.js';

export const HEALTH_GROUPS = ['number', 'source', 'dax', 'size', 'report', 'tidy'];
export const HEALTH_RULES = [
  ['relType', 'number'], ['inactiveNever', 'number'], ['userelRls', 'number'], ['sumId', 'number'], ['monthSort', 'number'],
  ['switchOrder', 'number'], ['sameBranch', 'number'], ['rankTable', 'number'], ['eqBlank', 'number'], ['avgRatio', 'number'], ['tiFactDate', 'number'], ['hardYear', 'number'], ['dateText', 'number'], ['todayCol', 'number'], ['m2m', 'number'], ['bidi', 'number'], ['rlsUser', 'number'],
  // İş hatası grubu (1.11.0): is-hatasi.js
  ['neverTrue', 'number'], ['alwaysTrue', 'number'], ['deadBranch', 'number'], ['sameResult', 'number'], ['sameSides', 'number'], ['growthBase', 'number'], ['varInCalc', 'number'], ['sumInIter', 'number'], ['sumProduct', 'number'], ['wrongReturn', 'number'], ['periodName', 'number'], ['countFact', 'number'], ['pctTwice', 'number'], ['rangeGap', 'number'], ['sortWrong', 'number'], ['fixedDays', 'number'], ['leapDay', 'number'], ['lookupBidi', 'number'],
  ['oneMinus', 'number'], ['dateMark', 'number'], ['deadSlicer', 'number'], ['mapCategory', 'number'], ['missingKey', 'number'], ['m2mRls', 'number'],
  ['sortDistinct', 'number'], ['refreshRange', 'number'], ['fixedDate', 'number'],
  ['mSecret', 'source'], ['dynSource', 'source'], ['scriptQuery', 'source'], ['oldExcel', 'source'], ['firstN', 'source'], ['dropErrors', 'source'], ['localPath', 'source'], ['devSource', 'source'], ['privacyOff', 'source'], ['unusedQuery', 'source'], ['pivotMonths', 'source'], ['skippedStep', 'source'],
  ['divide', 'dax'], ['iferror', 'dax'], ['searchNoAlt', 'dax'], ['lookupRel', 'dax'], ['lookupIferror', 'dax'], ['lookupDq', 'dax'], ['filterTable', 'dax'], ['filterMeasure', 'dax'], ['intersectRel', 'dax'], ['summarizeExt', 'dax'], ['repeatRef', 'dax'], ['formatMeasure', 'dax'], ['evalLog', 'dax'], ['rlsText', 'dax'], ['dqTime', 'dax'],
  ['autoDate', 'size'], ['relatedCol', 'size'], ['calcColMeasure', 'size'], ['sameColumn', 'size'], ['bidiLarge', 'size'], ['longText', 'size'], ['dateAndTime', 'size'], ['wildDate', 'size'], ['bigTable', 'size'], ['textKey', 'size'], ['manyCalcCols', 'size'], ['dqNoAgg', 'size'], ['sameQuery', 'size'],
  ['deadButton', 'report'], ['deadBookmark', 'report'], ['openPage', 'report'], ['pinnedYear', 'report'], ['emptyVisual', 'report'], ['slicerSearch', 'report'], ['lowContrast', 'report'], ['cutVisual', 'report'], ['manyVisuals', 'report'], ['offPage', 'report'], ['popupPage', 'report'], ['noData', 'report'], ['unusedVisual', 'report'], ['noFormat', 'report'], ['noCalendar', 'report'],
  // Düzen: önceliği düşük, en sona yazılır (1.217 gerçek modelde bulguların çoğu buradaydı ve asıl riski gizliyordu)
  ['unusedVar', 'tidy'], ['countRows', 'tidy'], ['refStyle', 'tidy'], ['unusedFunc', 'tidy'], ['doubleCol', 'tidy'], ['wrapper', 'tidy'], ['plusZero', 'tidy'], ['visibleKey', 'tidy'], ['hiddenSpace', 'tidy'], ['sameFormula', 'tidy'], ['extCase', 'tidy'], ['snowflake', 'tidy'], ['emptyCalcGroup', 'tidy'], ['noDesc', 'tidy'], ['noAlt', 'tidy'],
  // Rapor sınırları (1.10.0): PBI Inspector'ın varsayılan eşikleri; tercih olduğu için düzen başlığında, sayfa başına tek satır
  ['manyPages', 'tidy'], ['crowdedVisual', 'tidy'], ['manyTopN', 'tidy'], ['manyAdvanced', 'tidy'], ['tallPage', 'tidy'], ['ownColor', 'tidy'], ['hiddenData', 'tidy'], ['tabOrder', 'tidy'], ['savedPage', 'tidy'], ['savedPick', 'tidy'], ['pageName', 'tidy'], ['reportMeasure', 'tidy'], ['fixedServer', 'tidy']
];
const NUMERIC = new Set(['int64', 'double', 'decimal']);
// Son sözcüğü bunlardan biri olan sayı bir kimlik ya da dönemdir: toplamı anlamsızdır
const ID_WORD = /^(?:id|key|no|nr|number|code|zip|postcode|year|month|quarter|week|yıl|yil|ay|çeyrek|hafta|kod|kodu|numara|numarası|anahtar)$/i;
const MONTH = /^(?:(?:calendar|fiscal|order|short|long)\s+)?month(?:\s*(?:name|short|long)){0,2}$|^(?:short\s*)?(?:day|week\s?day)\s*(?:name|short)(?:\s*(?:name|short))?$|^day\s*of\s*week(?:\s*name)?$|^(?:ay|gün)\s*ad[ıi]$|^ay$/i;
// FORMAT ( tarih, "mmm yyyy" ): ay adıyla başlayan metin alfabetik sıralanır
const NAME_FIRST = /^\s*(?:mmmm?|dddd?)(?![a-z])/i;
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
// ---- İkinci grup (30 Aralık 2026): formülün parçalarına bakan kurallar
const RATIO = /^(?:oran|oranı|orani|rate|ratio|pct|percent|percentage|yüzde|yuzde|yüzdesi|margin|marj|marjı|%)$/i;
const YEAR = /^(?:year|yıl|yil|yılı|yili)$/i;
const TI = /^(?:TOTALYTD|TOTALQTD|TOTALMTD|DATESYTD|DATESQTD|DATESMTD|SAMEPERIODLASTYEAR|DATEADD|DATESBETWEEN|DATESINPERIOD|PARALLELPERIOD|PREVIOUSYEAR|PREVIOUSQUARTER|PREVIOUSMONTH|PREVIOUSDAY|NEXTYEAR|NEXTQUARTER|NEXTMONTH|NEXTDAY)$/;
const TEXT_DATE = /^\s*(\d{1,2})[./-](\d{1,2})[./-]\d{4}\b/;
// Metin üretmek için yazılmış ölçü (etiket, başlık, ipucu) ve tarih biçimi: sayı kaybı yoktur
const LABEL = /label|text|title|caption|tooltip|subtitle|etiket|metin|yaz[ıi]|başl[ıi]k|affich|t[íi]tulo|html|faq|updated|güncel/i;
const DATE_FORMAT = /(?:^|[^a-z])(?:d{1,4}|m{3,4}|yy(?:yy)?|hh?|nn|ss)(?:[^a-z]|$)|(?:short|long|medium|general) (?:date|time)/i;
// Satır satır gezen işlevler: içlerindeki ölçü her satır için ayrı hesaplanır, dıştaki VAR onun yerine geçmez
const PER_ROW = /^(?:CALCULATE|CALCULATETABLE|FILTER|ADDCOLUMNS|SELECTCOLUMNS|SUMMARIZE|SUMMARIZECOLUMNS|TOPN|GENERATE|GENERATEALL|GROUPBY|RANKX|CONCATENATEX|SUMX|AVERAGEX|MINX|MAXX|COUNTX|COUNTAX|PRODUCTX|MEDIANX|STDEVX\.[SP]|PERCENTILEX\.(?:INC|EXC))$/;
// ---- Dördüncü grup (1 Ocak 2027): başka bir denetim aracının herkese açık örnek modellerinde çıkıp bizde olmayan Power Query riskleri
/** M sorgusunu parçalara ayırır: { t: 'id' | 'str' | 'num' | 'op', v }. #"Adım adı" id'dir. */
export function tokenizeM(text) {
  const out = [], re = /\s+|#"((?:[^"]|"")*)"|"((?:[^"]|"")*)"|([#\p{L}_][\p{L}\p{N}_.#]*)|(\d+(?:\.\d+)?)|(<>|<=|>=|=>|\.\.\.|[^\s])/gu;
  for (const m of text.matchAll(re)) { if (m[1] != null) out.push({ t: 'id', v: m[1].replace(/""/g, '"') }); else if (m[2] != null) out.push({ t: 'str', v: m[2].replace(/""/g, '"') }); else if (m[3]) out.push({ t: 'id', v: m[3], w: true }); else if (m[4]) out.push({ t: 'num', v: m[4] }); else if (m[5]) out.push({ t: 'op', v: m[5] }); }
  return out;
}
const AC = /^[([{]$/, KAPA = /^[)\]}]$/, mOp = (x, v) => !!x && x.t === 'op' && x.v === v;
/** f( … ) çağrısının bağımsız değişkenleri: i, açılan ayraç. → { args: [[bas, son)], end } */
function mArgs(a, i) { const args = []; let d = 0, b = i + 1; for (let j = i; j < a.length; j++) { if (a[j].t !== 'op') continue; if (AC.test(a[j].v)) d++; else if (KAPA.test(a[j].v)) { if (--d === 0) { if (j > b || args.length) args.push([b, j]); return { args, end: j }; } } else if (a[j].v === ',' && d === 1) { args.push([b, j]); b = j + 1; } } return null; }
/** let … in içindeki adımlar: ad → [bas, son) */
function mSteps(a) {
  const st = new Map(); let d = 0, let_ = 0;
  for (let j = 0; j < a.length; j++) {
    const x = a[j]; if (x.t === 'op') { if (AC.test(x.v)) d++; else if (KAPA.test(x.v)) d--; }
    if (x.w && x.v === 'let') let_++; else if (x.w && x.v === 'in') let_--;
    if (x.t === 'id' && mOp(a[j + 1], '=') && !d && let_ === 1 && (mOp(a[j - 1], ',') || (a[j - 1] && a[j - 1].w && a[j - 1].v === 'let'))) {
      let e = j + 2, q = 0, l = 0; for (; e < a.length; e++) { const y = a[e]; if (y.t === 'op') { if (AC.test(y.v)) q++; else if (KAPA.test(y.v)) q--; else if (y.v === ',' && !q && !l) break; } else if (y.w && y.v === 'let') l++; else if (y.w && y.v === 'in') { if (!l && !q) break; l--; } }
      st.set(x.v, [j + 2, e]);
    }
  }
  return st;
}
// Maskeleme (redact.js) kuşkuda gizler; bulgu ise yalnız kesin yerlerde çıkar: yetki başlığı, adresteki anahtar, bağlantı dizesindeki parola, anahtar adlı alan.
// Gömülü veri (Base64) ve sunucu adı gizli sayılmaz. Maskelenmiş görünümde değer *** olur, yine bulunur.
const SECRET_FIELD = /^(?:authorization|(?:x[-_])?(?:api|app|access|auth|client|subscription|account)[-_ ]?(?:key|token|secret)|ocp-apim-subscription-key|token|secret|password|passwd|pwd|parola|şifre|sifre)$/i;
const NOT_SECRET = /your|example\b|<|>|\{|x{4,}|buraya|insert|replace/i, real = v => v === MASK || (!NOT_SECRET.test(v) && /\d/.test(v));
function secretText(v, field) {
  let m = /\b(Bearer|Basic)\s+(\S{8,}|\*{3})$/i.exec(v); if (m) m = /basic/i.test(m[1]) && !/[\d=*]/.test(m[2]) ? null : [0, m[2]]; if (m && (m[1] === MASK || !/^<|\{|your/i.test(m[1]))) return true;
  if (field && SECRET_FIELD.test(field) && !/\s/.test(v) && (v === MASK || v.length >= 8) && real(v)) return true;
  m = /[?&](?:api[-_]?key|key|token|access_token|sig|client_secret|subscription-key)=([^&\s]{12,}|\*{3})/i.exec(v); if (m && real(m[1])) return true;
  m = /(?:^|;)\s*(?:pwd|password)\s*=\s*([^;"']{4,}|\*{3})/i.exec(v); return !!m && real(m[1]);
}
// Satır sırasını değiştirmeden geçiren adımlar; Table.Buffer sırayı sabitler
const KEEPS_ORDER = /^Table\.(?:TransformColumnTypes|TransformColumns|SelectColumns|RemoveColumns|RenameColumns|ReorderColumns|SelectRows|AddColumn|PromoteHeaders|ReplaceValue|DuplicateColumn)$/;
const FROM_FILE = /^(?:File\.Contents|Folder\.(?:Files|Contents)|Web\.Contents|SharePoint\.(?:Files|Contents|Tables))$/;
/** Tek sorguya bakan kurallar: [[kod, tür?]]. Adım adları izlenir; yorum ve metin içi sayılmaz. */
function queryRisks(q, bare) {
  const a = tokenizeM(bare), st = mSteps(a), out = [], ek = (c, k) => { if (!out.some(o => o[0] === c)) out.push(k ? [c, k] : [c]); };
  if (a.some((x, i) => x.t === 'str' && secretText(x.v, mOp(a[i - 1], '=') && a[i - 2] && a[i - 2].t === 'id' ? a[i - 2].v : '')) || (isSecretName(q.name) && a[0] && a[0].t === 'str' && a[0].v.length > 3 && (a.length === 1 || a[1].v === 'meta'))) ek('mSecret');
  // İfadenin (adım adı ya da çağrı) sıralanmış ama sabitlenmemiş olup olmadığı
  const sorted = (b, e, n = 0) => {
    if (n > 40 || b >= e || a[b].t !== 'id') return false;
    if (e - b === 1) { const s = st.get(a[b].v); return !!s && sorted(s[0], s[1], n + 1); }
    if (!mOp(a[b + 1], '(')) return false; if (a[b].v === 'Table.Sort') return true;
    const p = KEEPS_ORDER.test(a[b].v) ? mArgs(a, b + 1) : null; return !!p && p.end === e - 1 && !!p.args[0] && sorted(p.args[0][0], p.args[0][1], n + 1);
  };
  const params = new Set(); a.forEach((x, i) => { if (mOp(x, '=>')) { let d = 0; for (let j = i - 1; j >= 0; j--) { if (mOp(a[j], ')')) d++; else if (mOp(a[j], '(')) { if (--d <= 0) break; } else if (a[j].t === 'id' && d === 1 && (mOp(a[j - 1], '(') || mOp(a[j - 1], ',') || (a[j - 1] && a[j - 1].v === 'optional'))) params.add(a[j].v); } } });
  const near = (i, k) => { const x = a[i + k]; return x && x.t === 'op' && /^(?:<|>|<=|>=)$/.test(x.v) ? x.v : null; }, FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
  const bound = { RangeStart: null, RangeEnd: null };
  a.forEach((x, i) => {
    if (x.t !== 'id') return;
    if (/^Range(?:Start|End)$/.test(x.v) && !st.has(x.v)) { // [Tarih] >= RangeStart, RangeStart <= [Tarih], [Key] >= Gun(RangeStart)
      let s = i, e = i; while (mOp(a[s - 1], '(') && a[s - 2] && a[s - 2].t === 'id' && !/^(?:each|and|or|not|if)$/.test(a[s - 2].v) && mOp(a[e + 1], ')')) { s -= 2; e++; }
      const l = near(s, -1), r = near(e, 1), op = l || (r && FLIP[r]); if (op) bound[x.v] = bound[x.v] && bound[x.v] !== op ? '?' : op;
    }
    if (!mOp(a[i + 1], '(')) return; const p = mArgs(a, i + 1); if (!p || !p.args.length) return;
    if (x.v === 'Table.Distinct' && p.args.length > 1 && sorted(p.args[0][0], p.args[0][1])) ek('sortDistinct');
    if (/^(?:Web\.Contents|File\.Contents|Folder\.(?:Files|Contents)|OData\.Feed)$/.test(x.v)) { const [b, e] = p.args[0], ic = a.slice(b, e); if (ic.some((y, j) => (y.t === 'id' && params.has(y.v) && !mOp(ic[j - 1], '[')) || (mOp(y, '[') && ic[j + 1] && ic[j + 1].t === 'id' && !ic.slice(j).some(z => mOp(z, '='))))) ek('dynSource'); }
    if (x.v === 'Python.Execute' || x.v === 'R.Execute') ek('scriptQuery');
    if (x.v === 'Excel.Workbook') { const [b, e] = p.args[0]; if (a.slice(b, e).some(y => y.t === 'str' && /\.xls$/i.test(y.v)) && a.slice(b, e).some(y => y.t === 'id' && FROM_FILE.test(y.v))) ek('oldExcel'); }
    if (x.v === 'Table.SelectRows') {
      const [b, e] = p.args[1] || [0, 0], ters = a.slice(b, e).some(y => y.w && y.v === 'not');
      for (let j = b; j < e; j++) {
        // [Tarih] <= #date(2025, 12, 31): o günden sonraki kayıtlar rapora hiç girmez. Uzak gelecek (2099) sınır değildir
        if (a[j].t === 'id' && /^#date(?:time|timezone)?$/i.test(a[j].v) && mOp(a[j + 1], '(') && a[j + 2] && a[j + 2].t === 'num') { const c = mArgs(a, j + 1), op = near(j, -1) || (c && FLIP[near(c.end, 1)]); if (!ters && /^<=?$/.test(op || '') && +a[j + 2].v < new Date().getFullYear() + 3) ek('fixedDate'); }
        // [Extension] = ".csv": M büyük/küçük harf ayırır, RAPOR.CSV okunmaz
        if (mOp(a[j], '[') && a[j + 1] && a[j + 1].v === 'Extension' && mOp(a[j + 2], ']') && mOp(a[j + 3], '=') && a[j + 4] && a[j + 4].t === 'str' && /^\.\w+$/.test(a[j + 4].v) && !a.slice(b, e).some(y => y.t === 'id' && /^Text\.(?:Lower|Upper)$|OrdinalIgnoreCase/.test(y.v))) ek('extCase');
      }
    }
  });
  const { RangeStart: lo, RangeEnd: hi } = bound;
  if (lo === '>=' && hi === '<=') ek('refreshRange', '>= RangeStart … <= RangeEnd'); else if (lo === '>' && hi === '<') ek('refreshRange', '> RangeStart … < RangeEnd');
  return out;
}
export const PAGE_LIMIT = 20;
// ---- Üçüncü grup (31 Aralık 2026): yaygın iki denetim listesinde (82 kural) olup bizde eksik olanlardan sonucu ya da okuyucuyu etkileyenler
const SLICER = /slicer/i, MAP = /^(?:map|filledMap|shapeMap|azureMap)$/i;
const PLACE = /^(?:country|country region|region country|city|state|province|state province|continent|county|ülke|şehir|sehir|il|ilçe|ilce|kıta)(?:\s+(?:name|ad[ıi]))?$/i;
const MONTH_COL = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)(?:[\s_-]*(?:20)?\d\d)?$/i;
const COMMON_NAME = /^(?:id|name|ad|adı|description|açıklama|type|tür|status|durum|category|code|kod|date|tarih|year|month|day|index|key|comment|notes?|value|active|created|updated|source|.{1,2})$/i;
const HIDDEN_CHAR = /^\s|\s$|[\u0000-\u001f\u00a0\u200b-\u200f\ufeff]/;
/** Formülü sözcük, sayı, işleç, metin ve başvurulara ayırır. Yorum atılır. */
function atoms(expr) {
  const out = [];
  for (const k of code(expr)) {
    // RETURN [Ciro]: RETURN bir tablo adı değildir
    if (k.t === 'ref' && !k.quoted && /^(?:RETURN|IN|NOT|AND|OR)$/i.test(k.table || '')) { out.push({ k: 'word', v: k.table, u: k.table.toUpperCase() }, { k: 'ref', v: `[${k.name}]`, table: null, name: k.name }); continue; }
    if (k.t !== 'text') { out.push({ k: k.t, v: k.v, val: k.val, table: k.table, name: k.name }); continue; }
    for (const m of k.v.matchAll(/([\p{L}_][\p{L}\p{N}_.]*)|(\d+(?:\.\d+)?)|(<>|<=|>=|==|&&|\|\||[^\s])/gu)) out.push(m[1] ? { k: 'word', v: m[1], u: m[1].toUpperCase() } : m[2] ? { k: 'num', v: m[2] } : { k: 'op', v: m[3] });
  }
  return out;
}
const isOp = (a, v) => !!a && a.k === 'op' && a.v === v;
/** i: işlev adı. Bağımsız değişkenleri parça parça verir; kapanmıyorsa null. */
function argsOf(a, i) {
  if (!isOp(a[i + 1], '(')) return null;
  const out = [[]]; let d = 0;
  for (let j = i + 1; j < a.length; j++) {
    const x = a[j];
    if (x.k === 'op' && (x.v === '(' || x.v === '{')) { if (d++) out[out.length - 1].push(x); continue; }
    if (x.k === 'op' && (x.v === ')' || x.v === '}')) { if (!--d) return { args: out.length === 1 && !out[0].length ? [] : out, end: j }; out[out.length - 1].push(x); continue; }
    if (d === 1 && isOp(x, ',')) out.push([]); else out[out.length - 1].push(x);
  }
  return null;
}
const textOf = a => a.map(x => (x.k === 'string' ? x.v : x.v.toLowerCase())).join(' ');
/** FIND("_", x & "_"): aranan parça metnin sonuna eklenmiş, bulunamama hatası olamaz */
const alwaysFound = g => !!g[0] && !!g[1] && g[0].length === 1 && g[0][0].k === 'string' && g[1].length > 2 && g[1][g[1].length - 1].k === 'string' && g[1][g[1].length - 1].v === g[0][0].v && isOp(g[1][g[1].length - 2], '&');
/** Tek başına tablo adı mı ('Satış' ya da Satış)? */
const tableOnly = (a, tables) => (a.length === 1 && (a[0].k === 'table' ? tables.get(norm(a[0].table)) : a[0].k === 'word' ? tables.get(norm(a[0].v)) : null)) || null;
/** SWITCH ( TRUE (), x > 10, …, x > 100, … ): ilk koşul ikincinin bütün satırlarını alır */
function unreachable(args) {
  if (textOf(args[0] || []) !== 'true' && textOf(args[0] || []) !== 'true ( )') return null;
  const seen = [];
  for (let i = 1; i + 1 < args.length; i += 2) {
    const c = args[i], n = c.length, op = c[n - 2], num = c[n - 1]; if (!(n >= 3 && num.k === 'num' && op.k === 'op' && /^(?:<|>|<=|>=)$/.test(op.v)) || c.some(x => x.k === 'op' && /^(?:&&|\|\|)$/.test(x.v)) || isOp(c[n - 3], '-')) continue;
    const cur = { left: textOf(c.slice(0, n - 2)), up: op.v[0] === '>', eq: op.v.length > 1, n: +num.v, text: `${op.v} ${num.v}` };
    const hit = seen.find(p => p.left === cur.left && p.up === cur.up && (p.up ? cur.n > p.n || (cur.n === p.n && (p.eq || !cur.eq)) : cur.n < p.n || (cur.n === p.n && (p.eq || !cur.eq))));
    if (hit) return [hit.text, cur.text];
    seen.push(cur);
  }
  return null;
}

/** Yalnız rapora bakan kurallar: model yokken (ince rapor, canlı bağlantı) de çalışır */
export const REPORT_ONLY = new Set(['deadButton', 'deadBookmark', 'openPage', 'pinnedYear', 'emptyVisual', 'slicerSearch', 'lowContrast', 'cutVisual', 'manyVisuals', 'offPage', 'popupPage', 'noData', 'unusedVisual', 'noAlt', 'manyPages', 'crowdedVisual', 'manyTopN', 'manyAdvanced', 'tallPage', 'ownColor', 'hiddenData', 'tabOrder', 'savedPage', 'savedPick', 'pageName']);
/** Power BI'ın yeni ya da kopyalanan sayfaya kendi verdiği ad */
const DEFAULT_PAGE = /^(?:(?:page|sayfa|seite|página|pagina|strona|страница)\s+\d+|duplicate of .+|.+ (?:yinelemesi|kopyası))$/iu;
/**
 * R: analyze() sonucu. Dönüş: [{ code, group, n, items: [metin], nodes: [kimlik], at: [satırın öğesi ya da null] }], yalnız bulgusu olan kurallar, HEALTH_RULES sırasıyla.
 * Silme adayı olan öğeler formül ve açıklama kurallarına girmez: önce silinip silinmeyeceğine karar verilir.
 */
export function modelHealth(R) {
  if (!R || (!R.hasModel && !(R.reports || []).length)) return [];
  const got = new Map(), add = (c, text, node) => { if (!got.has(c)) got.set(c, { items: [], nodes: [], at: [] }); const g = got.get(c); g.items.push(text); g.at.push(node ?? null); if (node != null) g.nodes.push(node); };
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

  const nameFirst = x => { const a = atoms(x), p = a[0] && a[0].k === 'word' && a[0].u === 'FORMAT' ? argsOf(a, 0) : null; return !!p && p.end === a.length - 1 && p.args.length > 1 && p.args[1].length === 1 && p.args[1][0].k === 'string' && NAME_FIRST.test(p.args[1][0].val || ''); };
  columns.forEach(c => {
    if (!keep(c)) return;
    if (!c.hidden && NUMERIC.has(c.dataType) && c.summarizeBy && norm(c.summarizeBy) !== 'none' && ID_WORD.test(words(c.name).pop() || '')) add('sumId', label(c), c.id);
    if (c.dataType === 'string' && !c.sortByName && (MONTH.test(words(c.name).join(' ')) || (c.calculated && nameFirst(c.expr))) && (c.usages.length || (!R.hasReport && !c.hidden))) add('monthSort', label(c), c.id);
    if (c.calculated && calls(code(c.expr), /\bRELATED\s*\(\s*$/i)) add('relatedCol', label(c), c.id);
    if (c.dataType === 'double' && !c.calculated && !R.tables[c.tableId].calculated) add('doubleCol', label(c), c.id);
  });
  // Ölçünün sonucu metin mi: "= BLANK()" orada sıfırla karışmaz
  const textual = m => { const a = atoms(m.expr); let i = 0; a.forEach((x, k) => { if (x.k === 'word' && x.u === 'RETURN') i = k + 1; }); const f = a[i]; if (!f) return false;
    if (f.k === 'string' || (f.k === 'word' && /^(?:FORMAT|CONCATENATEX?|UPPER|LOWER|LEFT|RIGHT|MID|SUBSTITUTE|TRIM)$/.test(f.u)) || a.slice(i).some(x => isOp(x, '&'))) return true;
    const p = f.k === 'word' && /^(?:IF|SWITCH|SELECTEDVALUE)$/.test(f.u) ? argsOf(a, i) : null; if (!p) return false;
    if (f.u === 'SELECTEDVALUE') { const c = p.args[0] && p.args[0][0]; return !!c && c.k === 'ref' && !!c.table && (col(c.table, c.name) || {}).dataType === 'string'; }
    return p.args.slice(1).some(g => g.length === 1 && g[0].k === 'string') && !(f.u === 'SWITCH' && !p.args.slice(2).some(g => g.length === 1 && g[0].k === 'string')); };
  const tables = new Map(user.map(t => [norm(t.name), t])), measureOf = x => !x.table && nodes.find(n => n.kind === 'measure' && norm(n.name) === norm(x.name));
  const numeric = x => { const m = measureOf(x); if (m) return !textual(m); const c = x.table ? col(x.table, x.name) : null; return !!c && NUMERIC.has(c.dataType); };
  const many = new Set((R.relationships || []).filter(r => r.active && r.fromCard === 'many' && r.toCard === 'one' && !sys.has(norm(r.toTable))).map(r => norm(r.fromTable) + '\u0001' + norm(r.fromColumn)));
  (R.relationships || []).forEach(r => {
    if (!r.active || sys.has(norm(r.fromTable)) || sys.has(norm(r.toTable))) return;
    const text = `${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`;
    if (r.fromCard === 'many' && r.toCard === 'many') add('m2m', text); else if (r.crossFilter === 'both' && r.fromCard !== r.toCard) add('bidi', text);
  });
  (R.roles || []).forEach(r => { if (atoms(r.expr).some(x => x.k === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.val || ''))) add('rlsUser', r.name); });
  columns.forEach(c => {
    if (!keep(c)) return;
    if (!c.hidden && many.has(norm(c.table) + '\u0001' + norm(c.name)) && !tables.get(norm(c.table))?.hidden) add('visibleKey', label(c), c.id);
    if (c.calculated && atoms(c.expr).some(x => x.k === 'ref' && !col(x.table || c.table, x.name) && nodes.some(n => n.kind === 'measure' && norm(n.name) === norm(x.name)))) add('calcColMeasure', label(c), c.id);
    if (c.calculated && !/refresh|updated|yenilen|güncel/i.test(c.name) /* yenileme zamanını yazan sütun: istenen bu */ && atoms(c.expr).some((x, i, a) => x.k === 'word' && /^(?:TODAY|NOW|UTCNOW|UTCTODAY)$/.test(x.u) && isOp(a[i + 1], '('))) add('todayCol', label(c), c.id);
  });
  const rels = (R.relationships || []).filter(r => !sys.has(norm(r.fromTable)) && !sys.has(norm(r.toTable))), linked = new Set(rels.flatMap(r => [norm(r.fromTable), norm(r.toTable)]));
  const relCol = new Set(rels.flatMap(r => [norm(r.fromTable) + '\u0001' + norm(r.fromColumn), norm(r.toTable) + '\u0001' + norm(r.toColumn)]));
  // Dilimleyicideki tablo hiçbir tabloya bağlı değil, hiçbir formül ve rol onu okumuyor, başka görselde de yok: seçim hiçbir şeyi değiştirmez
  user.forEach(t => {
    if (linked.has(norm(t.name)) || t.calcGroup || (R.modelUnread || []).length || (R.reportUnread || []).length) return;
    const cs = columns.filter(c => c.tableId === t.id), inSlicer = c => c.usages.length && c.usages.every(u => u.kind === 'field' && u.visual && SLICER.test(u.visual.type || ''));
    const shown = cs.filter(c => c.usages.length); if (!shown.length || !shown.every(inSlicer) || cs.some(c => c.paramMeta || c.textRefs.length || [...c.usedBy].some(i => R.nodes[i].kind === 'measure' || R.nodes[i].tableId !== t.id))) return;
    if (R.nodes.some(n => n.usesTables.has(t.id) && n.tableId !== t.id) || R.nodes.some(n => n.kind === 'measure' && n.usesTables.has(t.id)) || secured.has(norm(t.name)) || user.some(u => (u.calcItems || []).concat(u.selectionExprs || []).some(k => norm(k.expr).includes(norm(t.name))))) return;
    if (user.length > 1) shown.forEach(c => add('deadSlicer', label(c), c.id));
  });
  columns.forEach(c => {
    if (!keep(c)) return;
    if (c.dataType === 'string' && !c.dataCategory && PLACE.test(words(c.name).join(' ')) && c.usages.some(u => u.kind === 'field' && u.visual && MAP.test(u.visual.type || ''))) add('mapCategory', label(c), c.id);
  });
  user.forEach(t => { const ms = columns.filter(c => c.tableId === t.id && NUMERIC.has(c.dataType) && MONTH_COL.test(c.name.trim())); if (ms.length >= 6 && !t.calculated) add('pivotMonths', { t: t.name, n: ms.length }); });
  // Bağlı iki tabloda aynı adlı metin sütunu: "bir" tarafındaki yeter. Büyük tabloda yer kaplar, hangisinin süzüldüğü karışır
  rels.forEach(r => {
    if (!r.active || r.fromCard !== 'many' || r.toCard !== 'one') return;
    columns.filter(c => norm(c.table) === norm(r.fromTable) && c.dataType === 'string' && !c.hidden && c.usages.length && !COMMON_NAME.test(c.name.trim()) && !relCol.has(norm(c.table) + '\u0001' + norm(c.name))).forEach(c => { const o = col(r.toTable, c.name); if (o && o.dataType === 'string' && o.usages.length) add('sameColumn', { a: label(c), b: label(o) }, c.id); });
  });
  const spaced = new Set(); [...user.map(t => ({ name: t.name, hidden: t.hidden, text: t.name })), ...measures.map(n => ({ name: n.name, hidden: n.hidden, text: n.name, id: n.id })), ...columns.filter(keep).map(n => ({ name: n.name, hidden: n.hidden, text: `${n.table}[${n.name}]`, id: n.id }))].forEach(x => { if (!x.hidden && x.name.replace(/[\s\u200b-\u200f\ufeff]/g, '') && HIDDEN_CHAR.test(x.name) && !spaced.has(x.text)) { spaced.add(x.text); add('hiddenSpace', '"' + x.text + '"', x.id); } });
  // ---- Dördüncü grup (31 Aralık 2026). Satır ve değer sayımı yalnız PBIX'te ve açık Desktop'ta vardır; yoksa bu kurallar susar, "sorun yok" demez
  const relText = r => `${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`, tab = n => tables.get(norm(n)), num = n => Math.round(n), on = rels.filter(r => r.active);
  const isDate = t => !!t && (/time/i.test(t.dataCategory || '') || (t.calendars || []).length > 0 || rels.some(r => norm(r.toTable) === norm(t.name) && (col(t.name, r.toColumn) || {}).dataType === 'dateTime'));
  user.forEach(t => { if (t.missingKeys > 0) { const from = on.filter(r => norm(r.toTable) === norm(t.name)).map(r => r.fromTable); if (from.length) add('missingKey', { t: t.name, f: [...new Set(from)].join(', ') }); } });
  on.forEach(r => {
    const a = col(r.fromTable, r.fromColumn), b = col(r.toTable, r.toColumn), big = Math.max(a ? a.distinct : 0, b ? b.distinct : 0);
    if (r.fromCard === 'many' && r.toCard === 'many' && (secured.has(norm(r.fromTable)) || secured.has(norm(r.toTable)))) add('m2mRls', relText(r));
    if (r.crossFilter === 'both' && r.fromCard !== r.toCard && big > 100000) add('bidiLarge', { rel: relText(r), n: num(big) });
    if (a && b && a.dataType === 'string' && b.dataType === 'string' && big > 10000) add('textKey', { rel: relText(r), n: num(big) });
  });
  columns.forEach(c => {
    if (!keep(c)) return;
    if (c.dataType === 'string' && c.distinct > 100000 && c.size / c.distinct > 100) add('longText', { c: label(c), n: num(c.distinct) }, c.id);
    if (c.dataType === 'dateTime' && c.distinct > 20000) add('dateAndTime', { c: label(c), n: num(c.distinct) }, c.id); // 20.000 gün 54 yıldır: bu kadar farklı değer saatle olur
  });
  user.forEach(t => {
    if (t.rows > 25e6 && (t.queries || []).length + (t.parts || []).length === 1 && !t.refresh) add('bigTable', { t: t.name, n: num(t.rows) });
    const calc = t.calculated || isDate(t) ? [] : columns.filter(c => c.tableId === t.id && c.calculated && keep(c)); if (calc.length > 10) add('manyCalcCols', { t: t.name, n: calc.length });
    if (t.calcGroup && !(t.calcItems || []).length && !(R.modelUnread || []).length) add('emptyCalcGroup', t.name);
  });
  // Otomatik tarih tablosu 100 yıldan uzun: kaynak sütunda 1015 ya da 9999 gibi uç bir tarih var, aradaki her gün için satır üretilmiş
  R.tables.filter(t => t.system && t.rows > 36525).forEach(t => (R.relationships || []).filter(r => norm(r.toTable) === norm(t.name)).forEach(r => add('wildDate', { c: `${r.fromTable}[${r.fromColumn}]`, n: num(t.rows) })));
  // Kar tanesi: işlem → ürün → alt kategori. Takvim zinciri sayılmaz
  on.filter(r => r.fromCard === 'many' && r.toCard === 'one').forEach(r => { if (!isDate(tab(r.toTable)) && on.some(q => q.fromCard === 'many' && q.toCard === 'one' && norm(q.toTable) === norm(r.fromTable))) add('snowflake', `${r.fromTable} → ${r.toTable}`); });
  const direct = user.filter(t => [...(t.queries || []), ...(t.parts || [])].some(p => /^directquery$/i.test(p.mode || '')));
  if (!columns.some(c => c.alternateOf)) { const f = direct.filter(t => on.some(r => r.fromCard === 'many' && norm(r.fromTable) === norm(t.name))).map(t => t.name); if (f.length) add('dqNoAgg', f.length > 3 ? f.slice(0, 3).join(', ') + ' …' : f.join(', ')); }
  const directNames = new Set(direct.map(t => norm(t.name)));
  // Görselde işlem tarihi var; modelde takvim, otomatik tarih ya da tarih sütunundan kurulmuş ilişki yok
  if (!R.autoDate && many.size && !user.some(isDate) && !rels.some(r => [col(r.fromTable, r.fromColumn), col(r.toTable, r.toColumn)].some(c => c && c.dataType === 'dateTime'))
    && !columns.some(c => c.dataType === 'dateTime' && on.some(r => r.toCard === 'one' && norm(r.toTable) === norm(c.table) && /date|tarih|calendar|takvim|time|zaman/i.test(c.table)))
    && !rels.some(r => /period|year|month|quarter|week|fiscal|dönem|donem|yıl|hafta/i.test(r.toTable) || /^(?:fy|ay|yil)$/i.test(r.toTable)))
    columns.filter(c => c.dataType === 'dateTime' && c.usages.some(u => u.kind === 'field') && [...many].some(k => k.startsWith(norm(c.table) + '\u0001'))).forEach(c => add('noCalendar', label(c), c.id));
  (R.roles || []).forEach(r => { const a = atoms(r.expr); if (a.some((x, i) => { if (!(x.k === 'word' && /^(?:LEFT|RIGHT|MID|UPPER|LOWER|FIND|SEARCH|SUBSTITUTE|CONTAINSSTRING)$/.test(x.u))) return false; const p = argsOf(a, i); return !!p && p.args.some(g => g.some(z => z.k === 'ref')); })) add('rlsText', r.name); });
  // ---- İş hatası grubu: ölçü, hesaplanan sütun, hesaplama öğesi, hesaplanan tablo ve satır güvenliği koşulu
  const parsed = new Map(), measureExpr = ad => { const k = norm(ad); if (!parsed.has(k)) { const m = nodes.find(o => o.kind === 'measure' && norm(o.name) === k); parsed.set(k, m ? atoms(m.expr) : null); } return parsed.get(k); };
  const colNames = new Set(nodes.filter(n => n.kind === 'column').map(n => norm(n.name)));
  const allNames = () => nodes.filter(n => n.kind === 'measure').map(n => n.name);
  const dimOf = (t, c) => { const r = on.find(q => q.fromCard === 'many' && q.toCard === 'one' && norm(q.fromTable) === norm(t) && norm(q.fromColumn) === norm(c)); return r ? r.toTable : null; };
  const proof = (who, v) => `${who}: ${typeof v === 'string' ? v : v.f ? `${v.n} ≠ ${v.f}` : `${v.a} → ${v.b}`}`;
  user.forEach(t => [...(t.calcItems || []).map(c => [`${t.name}[${c.name}]`, c.expr]), ...(t.calculated && t.expr ? [[t.name, t.expr]] : [])].forEach(([who, x]) => { const once = new Set(); daxMistakes(atoms(x), { name: '', format: '', isMeasure: false, measureExpr, dimOf, measures: allNames }, (k, v) => { if (!once.has(k)) { once.add(k); add(k, proof(who, v)); } }); }));
  (R.roles || []).forEach(r => { const once = new Set(); if (r.expr) conditions(atoms(r.expr), (k, v) => { if (!once.has(k)) { once.add(k); add(k, proof(r.name, v)); } }); });
  // Ay ya da gün adı yıla göre sıralanmış: aynı yılın ayları kendi arasında sırasız kalır
  columns.forEach(c => { if (keep(c) && c.sortByName && /month|(?:^|\s)ay(?:\s|$)|day|gün|week|hafta/i.test(words(c.name).join(' ')) && /^(?:(?:calendar|fiscal)\s)?(?:year|yıl|yil|quarter|çeyrek|ceyrek|qtr)(?:\s(?:no|number))?$/i.test(words(c.sortByName).join(' '))) add('sortWrong', `${label(c)}: ${c.sortByName}`, c.id); });
  const formulas = [...measures, ...columns.filter(c => c.calculated && keep(c))];
  formulas.forEach(n => {
    const a = atoms(n.expr); if (!a.length) return;
    const isM = n.kind === 'measure', said = new Set(), say = (c, text = label(n)) => { if (!said.has(c)) { said.add(c); add(c, text, n.id); } }, guarded = a.some(x => x.k === 'word' && /^(?:IFERROR|ISERROR)$/.test(x.u));
    a.forEach((x, i) => {
      if (x.k === 'word' && isOp(a[i + 1], '(')) {
        const f = x.u, p = argsOf(a, i), g = p ? p.args : [];
        if (f === 'SWITCH') { const u = unreachable(g); if (u) say('switchOrder', { m: label(n), a: u[0], b: u[1] }); }
        if (f === 'IF' && g.length === 3 && textOf(g[1]) === textOf(g[2])) say('sameBranch');
        if (isM && f === 'RANKX' && g.length >= 2 && !(g[2] || []).length && tableOnly(g[0], tables) && g[1].some(z => (z.k === 'ref' && measureOf(z)) || (z.k === 'word' && /^(?:SUM|SUMX|COUNT|COUNTROWS|AVERAGE|MAX|MIN|CALCULATE|DISTINCTCOUNT)$/.test(z.u))) && !a.some(z => z.k === 'word' && /^(?:ALL|ALLSELECTED|ALLEXCEPT|REMOVEFILTERS)$/.test(z.u))) say('rankTable');
        if (isM && f === 'AVERAGE' && g.length === 1 && g[0].length === 1 && g[0][0].k === 'ref' && (RATIO.test(words(g[0][0].name).pop() || '') || /%\s*$/.test(g[0][0].name))) say('avgRatio');
        if (isM && TI.test(f)) { const c = (/^TOTAL/.test(f) ? g[1] : g[0]) || []; if (c.length === 1 && c[0].k === 'ref' && c[0].table && many.has(norm(c[0].table) + '\u0001' + norm(c[0].name)) && !/time/i.test(tables.get(norm(c[0].table))?.dataCategory || '') && !(/^DATES(?:BETWEEN|INPERIOD)$/.test(f) && a.some(z => z.k === 'word' && /^(?:ALL|REMOVEFILTERS)$/.test(z.u)))) say('tiFactDate', { m: label(n), c: `${c[0].table}[${c[0].name}]` }); }
        if (f === 'DATEVALUE' && g.length === 1 && g[0].length === 1 && g[0][0].k === 'string') { const d = TEXT_DATE.exec(g[0][0].val || ''); if (d && d[1] !== d[2]) say('dateText'); }
        if ((f === 'SEARCH' || f === 'FIND') && p && g.length < 4 && !guarded && !alwaysFound(g)) say('searchNoAlt');
        if (/^CALCULATE(?:TABLE)?$/.test(f)) g.slice(1).forEach(y => {
          if (!(y[0] && y[0].k === 'word' && y[0].u === 'FILTER')) return;
          const q = argsOf(y, 0), t = q && q.args.length === 2 && q.end === y.length - 1 ? tableOnly(q.args[0], tables) : null; if (!t) return;
          // Hesaplanan başka bir tablo: FILTER(Satış, …) ilişkideki tabloları da süzer, sütun süzgeci süzmez; aynı şey değildir
          const own = (g[0] || []).filter(z => (z.k === 'ref' && z.table && tables.has(norm(z.table))) || z.k === 'table' || (z.k === 'word' && tables.has(norm(z.v)))).map(z => norm(z.table || z.v)); if (own.length && own.every(z => z !== norm(t.name))) return;
          const refs = q.args[1].filter(z => z.k === 'ref'); if (refs.length && refs.every(z => z.table && norm(z.table) === norm(t.name) && !nodes.some(o => o.kind === 'measure' && norm(o.name) === norm(z.name))) && !q.args[1].some(z => z.k === 'word' && /^(?:CALCULATE|MAX|MIN|SUM|EARLIER|RELATED|COUNTROWS)$/.test(z.u))) say('filterTable');
        });
        if (isM && TI.test(f) && directNames.size) { const c = ((/^TOTAL/.test(f) ? g[1] : g[0]) || [])[0]; if (c && c.k === 'ref' && c.table && directNames.has(norm(c.table))) say('dqTime', { m: label(n), c: `${c.table}[${c.name}]` }); }
        if (isM && TI.test(f)) { // Takvim tablosu işaretlenmemiş ve ilişki tarih sütunundan değil: tarih işlevi öteki takvim süzgeçlerini kaldırmaz
          const c = ((/^TOTAL/.test(f) ? g[1] : g[0]) || [])[0], t = c && c.k === 'ref' && c.table ? tables.get(norm(c.table)) : null, k = t && col(t.name, c.name), into = t ? rels.filter(r => norm(r.toTable) === norm(t.name) && r.fromCard === 'many' && r.toCard === 'one') : [];
          if (k && k.dataType === 'dateTime' && into.length && !/time/i.test(t.dataCategory || '') && !into.some(r => (col(t.name, r.toColumn) || {}).dataType === 'dateTime') && !a.some(z => z.k === 'word' && /^(?:ALL|ALLEXCEPT|REMOVEFILTERS)$/.test(z.u))) say('dateMark', { m: label(n), c: `${t.name}[${k.name}]` });
        }
        if (/^CALCULATE(?:TABLE)?$/.test(f)) g.slice(1).forEach(y => {
          if (y[0] && y[0].k === 'word' && y[0].u === 'INTERSECT') { const q = argsOf(y, 0); if (q && q.end === y.length - 1) say('intersectRel'); }
          if (!(y[0] && y[0].k === 'word' && y[0].u === 'FILTER')) return;
          const q = argsOf(y, 0), t = q && q.args.length === 2 ? tableOnly(q.args[0], tables) : null;
          if (t && many.size && [...many].some(z => z.startsWith(norm(t.name) + '\u0001')) && q.args[1].some(z => z.k === 'ref' && measureOf(z))) say('filterMeasure', { m: label(n), t: t.name });
        });
        if (f === 'SUMMARIZE' && g.some((y, j) => j > 1 && y.length === 1 && y[0].k === 'string')) say('summarizeExt');
      }
      // [ölçü] = BLANK(): sıfır da boşa eşit sayılır. == ayırt eder
      if (x.k === 'op' && (x.v === '=' || x.v === '<>') && a[i + 1] && a[i + 1].k === 'word' && a[i + 1].u === 'BLANK' && a[i - 1] && a[i - 1].k === 'ref' && numeric(a[i - 1]) && !a.some((z, q) => z.k === 'num' && +z.v === 0 && a[q - 1] && /^(?:=|==|<>|>)$/.test(a[q - 1].v) && a[q - 2] && a[q - 2].k === 'ref' && norm(a[q - 2].name) === norm(a[i - 1].name))) say('eqBlank');
      if (isM && x.k === 'ref' && YEAR.test(words(x.name).pop() || '') && a[i + 1] && /^==?$/.test(a[i + 1].v) && a[i + 2] && a[i + 2].k === 'num' && /^20\d\d$/.test(a[i + 2].v) && !new RegExp(`${a[i + 2].v}|(?<!\\d)${a[i + 2].v.slice(2)}(?!\\d)`).test(n.name)) say('hardYear', { m: label(n), y: a[i + 2].v });
    });
    lookupMistakes(a, { own: isM ? null : n.table, direct: !isM && directNames.has(norm(n.table)), rels: on }, (k, v) => say(k, v ? proof(label(n), v) : label(n)));
    dateMistakes(a, { isDate: x => { const c = x.table || !isM ? col(x.table || n.table, x.name) : null; return !!c && c.dataType === 'dateTime'; } }, (k, v) => say(k, proof(label(n), v)));
    daxMistakes(a, { name: n.name, format: n.format, isMeasure: isM, measureExpr, dimOf, measures: allNames }, (k, v) => say(k, proof(label(n), v)));
    if (!isM) return;
    const f0 = a[0].k === 'word' && a[0].u === 'FORMAT' ? argsOf(a, 0) : null; if (f0 && f0.end === a.length - 1 && !LABEL.test(n.name) && !DATE_FORMAT.test(((f0.args[1] || [])[0] || {}).val || '')) say('formatMeasure');
    // 1 - DIVIDE(a, b): a ve b boşken sonuç 1, yani %100
    if (!a.some(x => x.k === 'word' && /^(?:IF|SWITCH|ISBLANK|COALESCE|HASONEVALUE|ISINSCOPE)$/.test(x.u))) a.forEach((x, i) => { if (x.k === 'num' && +x.v === 1 && isOp(a[i + 1], '-') && a[i + 2] && a[i + 2].k === 'word' && a[i + 2].u === 'DIVIDE' && (i === 0 || (a[i - 1].k === 'word' && a[i - 1].u === 'RETURN') || isOp(a[i - 1], '('))) { const p = argsOf(a, i + 2); if (p && p.args.length === 2) say('oneMinus'); } });
    // Oran ya da ortalama, biçimi yazılmamış ve görselde: 0,1834527 diye çıkar
    if (n.origin === 'model' && !n.format && !(n.more && n.more.format) && n.usages.some(u => u.kind === 'field') && !textual(n) && !a.some(x => x.k === 'word' && /^(?:FORMAT|ROUND|ROUNDUP|ROUNDDOWN|INT|MROUND|CONCATENATEX|SELECTEDVALUE|LASTDATE|FIRSTDATE)$/.test(x.u)) && (a.some(x => isOp(x, '/')) || a.some(x => x.k === 'word' && /^(?:DIVIDE|AVERAGE|AVERAGEX)$/.test(x.u)))) say('noFormat');
    if (a.length > 2 && a[a.length - 1].k === 'num' && +a[a.length - 1].v === 0 && isOp(a[a.length - 2], '+')) say('plusZero');
    if (countsRows(a)) say('countRows');
    { const s = refStyle(a, { isColumn: x => colNames.has(norm(x)), isMeasure: x => !!measureExpr(x), hasColumn: (t, x) => !!col(t, x) }); if (s.length) say('refStyle', proof(label(n), s.slice(0, 3).join(', '))); }
    const count = new Map(), other = new Set(); // CALCULATE ve satır gezen işlevlerin içi başka bağlamda hesaplanır, tekrar değildir
    a.forEach((x, i) => { if (x.k === 'word' && PER_ROW.test(x.u)) { const p = argsOf(a, i); if (p) for (let j = i; j < p.end; j++) other.add(j); } });
    a.forEach((x, i) => { if (x.k === 'ref' && !other.has(i) && measureOf(x)) count.set(norm(x.name), (count.get(norm(x.name)) || 0) + 1); });
    const top = [...count.values()].sort((p, q) => q - p)[0]; if (top >= 4) say('repeatRef');
  });
  // Power Query: satır kaybettiren adım, kişiye özel yol, deneme sunucusu
  const quer = [...user.flatMap(t => (t.queries || []).map(q => ({ name: t.name, expr: q.expr }))), ...(R.expressions || [])], once = new Set(), sunucu = new Map();
  quer.forEach(q => {
    const x = String(q.expr || ''), bare = stripM(x), say = c => { if (!once.has(c + q.name)) { once.add(c + q.name); add(c, q.name); } };
    if (/(?:^|=|\bin\b)\s*Table\.FirstN\s*\([^()]*,\s*(?:[2-9]|\d{2,})\s*\)/.test(bare)) say('firstN'); // 0 boş tablo, 1 tek değer almak içindir
    if (/\bTable\.RemoveRowsWithErrors\s*\(/.test(bare)) say('dropErrors');
    if (/"[A-Za-z]:[\\/](?![\\/])[^"]*"/.test(bare)) say('localPath');
    { const a = tokenizeM(bare); queryMistakes(a, mSteps(a), (k, v) => { if (!once.has(k + q.name)) { once.add(k + q.name); add(k, proof(q.name, v)); } }); }
    queryRisks(q, bare).forEach(([c, item]) => (item ? add(c, { q: q.name, k: item }) : say(c)));
    const src = [...x.matchAll(/\b(?:Sql\.Databases?|PostgreSQL\.Database|MySQL\.Database|Oracle\.Database|Odbc\.DataSource|Web\.Contents|OData\.Feed)\s*\(\s*"([^"]*)"/gi)].map(m => (/^https?:\/\/([^/?#]*)/i.exec(m[1]) || [0, m[1]])[1]); // adresin yalnız sunucu adı: yoldaki "dev1_" kullanıcı adıdır
    for (const m of x.matchAll(/\b(?:Sql\.Databases?|PostgreSQL\.Database|MySQL\.Database|Oracle\.Database|Snowflake\.Databases|Databricks\.Catalogs|AnalysisServices\.Databases?)\s*\(\s*"([^"]+)"/gi)) { const k = norm(m[1]); if (!sunucu.has(k)) sunucu.set(k, { ad: m[1], q: new Set() }); sunucu.get(k).q.add(q.name); }
    if (src.some(v => /^(?:.*[/=;@.-])?(?:localhost|127\.0\.0\.1|\.|\(local\)|test|dev|uat|staging)(?:[-./;\\:\d].*)?$/i.test(v))) say('devSource');
  });
  sunucu.forEach(x => { if (x.q.size > 2) add('fixedServer', { k: x.ad, n: x.q.size }); });
  // Kopyalanan tablo: sorgusu ötekinin birebir aynısı, kaynağı değiştirilmemiş. Takvim ve kaynağı olmayan tablo sayılmaz
  { const byText = new Map(); user.forEach(t => { if (isDate(t) || (t.queries || []).length !== 1) return; const a = tokenizeM(stripM(String(t.queries[0].expr || ''))), k = a.map(x => x.t + x.v).join('\u0001'); if (k.length < 80 || a.some(x => x.t === 'id' && /^(?:Binary\.FromText|Table\.FromRows|Table\.FromRecords|Table\.FromList|#table|List\.(?:Dates|Numbers))$/.test(x.v))) return; if (!byText.has(k)) byText.set(k, []); byText.get(k).push(t.name); }); byText.forEach(l => { if (l.length > 1) add('sameQuery', l.join(' = ')); }); }
  (R.reports || []).forEach(r => Object.entries(r.pageVisuals || {}).forEach(([page, n]) => { if (n > PAGE_LIMIT) add('manyVisuals', { page, n }); }));
  if (R.fastCombine) add('privacyOff', '');
  if (R.autoDate) got.set('autoDate', { items: [], nodes: [], n: R.autoDate });

  // Hiçbir tablonun ve sorgunun başvurmadığı sorgu, parametre ya da işlev. Artımlı yenileme aralığı ve M parametresi motorca kullanılır.
  const refs = new Set(), read = x => { if (x) scanM(x).refs.forEach(v => refs.add(v)); };
  const ex = R.expressions || [];
  R.tables.forEach(t => { (t.queries || []).forEach(q => read(q.expr)); (t.parts || []).forEach(p => p.source && refs.add(p.source)); read(t.refresh); });
  ex.forEach(e => { const own = scanM(e.expr || '').refs; own.forEach(v => { if (v !== e.name) refs.add(v); }); });
  ex.forEach(e => { if (!refs.has(e.name) && !e.valuesColumn && !/^Range(?:Start|End)$/.test(e.name)) add('unusedQuery', e.name); });

  // Modelde tanımlı ama hiçbir formülün, hesaplama öğesinin, rolün ya da başka işlevin çağırmadığı kullanıcı işlevi
  if ((R.functions || []).length && !(R.modelUnread || []).length) {
    const calledIn = (x, own) => code(String(x || '')).filter(k => k.t === 'text').map(k => k.v).join(' ').match(/[\p{L}_][\p{L}\p{N}_.]*(?=\s*\()/gu)?.filter(v => norm(v) !== own).map(norm) || [], called = new Set();
    nodes.forEach(n => calledIn(n.expr).concat(calledIn(n.extras)).forEach(v => called.add(v))); user.forEach(t => [t.expr, ...(t.calcItems || []).flatMap(c => [c.expr, c.format])].forEach(x => calledIn(x).forEach(v => called.add(v)))); (R.roles || []).forEach(r => calledIn(r.expr).forEach(v => called.add(v)));
    R.functions.forEach(f => calledIn(f.expr, norm(f.name)).forEach(v => called.add(v))); R.functions.forEach(f => { if (!called.has(norm(f.name))) add('unusedFunc', f.name); });
  }

  (R.duplicates || []).forEach(g => add('sameFormula', g.map(i => label(R.nodes[i])).join(' = '), g[0]));

  measures.forEach(m => {
    if (!m.expr) return;
    const t = code(m.expr);
    if (zeroDivide(atoms(m.expr))) add('divide', label(m), m.id);
    if (calls(t, /\bIF?S?ERROR\s*\(/i)) add('iferror', label(m), m.id);
    if (calls(t, /\bEVALUATEANDLOG\s*\(/i)) add('evalLog', label(m), m.id);
    const solid = t.filter(k => k.t !== 'text' || k.v.trim());
    if (solid.length === 1 && solid[0].t === 'ref' && [...m.uses].some(i => R.nodes[i].kind === 'measure')) add('wrapper', `${label(m)} = [${solid[0].name}]`, m.id);
  });
  (R.reports || []).forEach(r => {
    (r.navBad || []).forEach(o => add(o.code, o.code === 'deadButton' ? { page: o.page, title: (o.visual && o.visual.title) || '', type: o.type, why: o.why } : { title: o.title || '', page: o.page || '', why: o.why }));
    { const Y = new Date().getFullYear(); (r.pinned || []).filter(o => o.year <= Y && o.year >= Y - 2).forEach(o => add('pinnedYear', { page: o.page, col: o.col, year: String(o.year), why: o.page ? 'page' : 'report' })); }
    (r.bare || []).forEach(o => add('emptyVisual', { page: o.page, type: o.type, title: o.title }));
    (r.search || []).forEach(o => add('slicerSearch', { page: o.page, type: o.type, title: o.title }));
    (r.faint || []).forEach(o => add('lowContrast', { page: o.page, type: o.type, title: o.title, r: o.r, c: o.c }));
    (r.hid || []).forEach(o => add('hiddenData', { page: o.page, type: o.type, title: o.title }));
    (r.cut || []).forEach(o => add('cutVisual', { page: o.page, type: o.type, title: o.title, pct: o.pct }));
    // Alternatif metin: hiç yazılmamış raporda tek satır, yazılmaya başlanmış raporda eksik kalan sayfalar
    { const s = Object.entries(r.alt || {}), n = s.reduce((a, [, x]) => a + x.n, 0), ok = s.reduce((a, [, x]) => a + x.ok, 0); if (n && !ok) add('noAlt', { why: 'none', report: r.name, n }); else s.filter(([, x]) => x.ok < x.n).forEach(([page, x]) => add('noAlt', { why: 'page', page, n: x.n - x.ok })); }
    const L = Object.entries(r.lim || {}), acik = L.filter(([, x]) => x.gizli === false).length;
    if (acik > 10) add('manyPages', { report: r.name, n: acik });
    L.forEach(([page, x]) => {
      (x.cok || []).forEach(o => add('crowdedVisual', { page, type: o.type, title: o.title, n: o.n }));
      if (x.topN > 4) add('manyTopN', { page, n: x.topN }); if (x.adv > 4) add('manyAdvanced', { page, n: x.adv }); if (x.renk) add('ownColor', { page, n: x.renk });
      if (x.gizli === false && x.h > 720 && (!x.sigar || x.h >= x.w)) add('tallPage', { why: x.sigar ? 'shrink' : 'scroll', page, h: x.h });
    });
    if ((r.tabs || []).length) add('tabOrder', { report: r.name, n: r.tabs.length, pages: r.tabs.slice(0, 3).join(', ') + (r.tabs.length > 3 ? ' …' : '') });
    if (r.opens) add('savedPage', { page: r.opens, report: r.name });
    if ((r.picked || []).length) add('savedPick', { report: r.name, n: r.picked.length, pages: r.picked.slice(0, 3).join(', ') + (r.picked.length > 3 ? ' …' : '') });
    if ((r.ext || []).length) add('reportMeasure', { report: r.name, n: r.ext.length, pages: r.ext.slice(0, 3).map(x => `[${x}]`).join(', ') + (r.ext.length > 3 ? ' …' : '') });
    (r.pageOrder || []).filter(p => DEFAULT_PAGE.test(p)).forEach(page => add('pageName', { page }));
    (r.popups || []).forEach(o => add('popupPage', { page: o.page }));
    (r.noData || []).forEach(o => add('noData', { page: o.page, type: o.type, title: o.title }));
    const used = new Set((r.types || []).map(norm)); (r.custom || []).forEach(v => { if (!used.has(norm(v))) add('unusedVisual', v.replace(/[0-9A-F]{16,}$/i, '').replace(/_CV_[0-9A-F_]+$/i, '') || v); });
  });
  (R.reports || []).forEach(r => (r.offPage || []).forEach(o => add('offPage', { page: o.page, type: o.type, title: o.title })));
  measures.filter(m => m.origin === 'model' && !m.hidden && !String(m.description || '').trim()).forEach(m => add('noDesc', label(m), m.id));

  return HEALTH_RULES.filter(([c]) => got.has(c) && (R.hasModel || REPORT_ONLY.has(c))).map(([c, group]) => { const g = got.get(c); return { code: c, group, n: g.n || g.items.length, items: g.items, nodes: g.nodes, at: g.at || [] }; });
}

/** PBIX'te sütunların boyutu. Yoksa null. Yuvarlama ekranda yapılır; bayt döner. */
export function modelSize(R) {
  const cols = R ? R.nodes.filter(n => n.kind === 'column' && n.size > 0) : [];
  if (!cols.length) return null;
  const sum = a => a.reduce((s, n) => s + n.size, 0), sys = n => n.tableId != null && R.tables[n.tableId].system;
  const removable = cols.filter(n => !sys(n) && (n.status === 'unused' || n.status === 'chain'));
  return { total: sum(cols), removable: sum(removable), removableN: removable.length, auto: sum(cols.filter(sys)), top: cols.filter(n => !sys(n)).sort((a, b) => b.size - a.size).slice(0, 10).map(n => n.id) };
}
