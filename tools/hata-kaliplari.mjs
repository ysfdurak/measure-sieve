// İş hayatında yapılan hataları gerçek TMDL modellerine yerleştirir. Sınav aracıdır, uygulamaya girmez.
// Bilerek web/js/core.js kullanılmaz: ayrıştırıcımız bir yeri yanlış okuyorsa sınav da aynı yanlışı yapmasın.
import fs from 'node:fs'; import path from 'node:path';
const lc = s => String(s).toLowerCase();
/** DAX parçaları: { t: 'ref'|'table'|'word'|'num'|'str'|'op', v, s, e, table, name }. Yorum ve boşluk atılır. */
export function parcala(x) {
  const out = [], re = /\/\/[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"]|"")*"|(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_]*))?\[((?:[^\]]|\]\])+)\]|'((?:[^']|'')+)'|[\p{L}_][\p{L}\p{N}_.]*|\d+(?:\.\d+)?|<>|<=|>=|==|&&|\|\||\S/gu;
  for (const m of x.matchAll(re)) {
    const v = m[0], k = { v, s: m.index, e: m.index + v.length };
    if (/^(?:\/\/|--|\/\*)/.test(v)) continue;
    if (m[3] != null) Object.assign(k, { t: 'ref', table: m[1] ?? m[2] ?? null, name: m[3] }); else if (m[4] != null) Object.assign(k, { t: 'table', table: m[4] });
    else k.t = v[0] === '"' ? 'str' : /^\d/.test(v) ? 'num' : /^[\p{L}_]/u.test(v) ? 'word' : 'op';
    out.push(k);
  }
  return out;
}
/** i: işlev adı → bağımsız değişkenlerin [ilk, son) parça aralıkları */
function degisken(a, i) { if (!a[i + 1] || a[i + 1].v !== '(') return null; const r = []; let d = 0, b = i + 2; for (let j = i + 1; j < a.length; j++) { const v = a[j].v; if (a[j].t !== 'op') continue; if (v === '(' || v === '{') d++; else if (v === ')' || v === '}') { if (!--d) { if (j > b) r.push([b, j]); return { r, j }; } } else if (v === ',' && d === 1) { r.push([b, j]); b = j + 1; } } return null; }
const fn = (a, i, re) => a[i].t === 'word' && re.test(a[i].v) && a[i + 1] && a[i + 1].v === '(';
const met = (x, a, [b, e]) => x.slice(a[b].s, a[e - 1].e);
const koy = (x, ...d) => { for (const [s, e, v] of d.sort((p, q) => q[0] - p[0])) x = x.slice(0, s) + v + x.slice(e); return x; };
const herIsle = (a, re, f) => { for (let i = 0; i < a.length; i++) if (fn(a, i, re)) { const g = degisken(a, i); if (g) { const y = f(g.r, i, g.j); if (y) return y; } } return null; };
const ayni = (p, q) => lc(p).replace(/\s+/g, '') === lc(q).replace(/\s+/g, '');
const PY = /\b(?:py|ly|lm|pm|prev(?:ious)?|last|prior|geçen|gecen|önceki)\b|sply/i;
// Her kalıp: (x: formül, a: parçalar, c: { ad, bicim, sut(t, c) → tür, fk: çok tarafındaki sütunlar }) → yeni formül | null
export const DAX = {
  // Kopyalanan dalın yarısı değiştirilmemiş
  switchAyniKosul: (x, a) => herIsle(a, /^SWITCH$/i, g => { for (let k = 1; k + 3 < g.length; k += 2) { const p = met(x, a, g[k]), q = met(x, a, g[k + 2]); if (!ayni(p, q)) return koy(x, [a[g[k + 2][0]].s, a[g[k + 2][1] - 1].e, p]); } return null; }),
  switchAyniSonuc: (x, a) => herIsle(a, /^SWITCH$/i, g => { for (let k = 2; k + 2 < g.length; k += 2) { const p = met(x, a, g[k]), q = met(x, a, g[k + 2]); if (!ayni(p, q) && /\[/.test(p) && /\[/.test(q)) return koy(x, [a[g[k + 2][0]].s, a[g[k + 2][1] - 1].e, p]); } return null; }),
  ifAyniDal: (x, a) => herIsle(a, /^IF$/i, g => { if (g.length !== 3) return null; const p = met(x, a, g[1]), q = met(x, a, g[2]); return ayni(p, q) || /^BLANK/i.test(p) ? null : koy(x, [a[g[2][0]].s, a[g[2][1] - 1].e, p]); }),
  // Eşik sırası ters: ikinci koşul hiç çalışmaz
  esikSirasi: (x, a) => herIsle(a, /^SWITCH$/i, g => { const s = []; for (let k = 1; k + 1 < g.length; k += 2) { const [b, e] = g[k]; if (e - b === 3 && a[b + 2].t === 'num' && /^[<>]=?$/.test(a[b + 1].v)) s.push([k, a[b].v, a[b + 1].v, +a[b + 2].v]); } for (let i = 0; i + 1 < s.length; i++) { const [k, v, o, n] = s[i], [m, w, p, r] = s[i + 1]; if (v === w && o === p && n !== r && m === k + 2) { const A = a[g[k][1] - 1], B = a[g[m][1] - 1]; return koy(x, [A.s, A.e, B.v], [B.s, B.e, A.v]); } } return null; }),
  // Aradaki değer açıkta: x < 10 … x > 10, ELSE yok
  esikBosluk: (x, a) => herIsle(a, /^SWITCH$/i, g => { if (g.length < 5 || g.length % 2 === 0) return null; const s = []; for (let k = 1; k + 1 < g.length; k += 2) { const [b, e] = g[k]; if (e - b !== 3 || a[b + 2].t !== 'num' || !/^[<>]=?$/.test(a[b + 1].v)) return null; s.push(a[b + 1]); } const z = s.filter(o => o.v === '>=' || o.v === '<='); return z.length && a[g[g.length - 2][0] + 1].v[0] === s[0].v[0] ? null : z.length ? koy(x, [z[0].s, z[0].e, z[0].v[0]]) : null; }),
  // Aynı sütun iki farklı değere eşit: sonuç hep boş
  veCelisir: (x, a) => { for (let i = 3; i + 3 < a.length; i++) if (a[i].v === '||' && a[i - 3].t === 'ref' && a[i - 2].v === '=' && a[i - 1].t === 'str' && a[i + 1].v === a[i - 3].v && a[i + 2].v === '=' && a[i + 3].t === 'str') return koy(x, [a[i].s, a[i].e, '&&']); return null; },
  suzgecCelisir: (x, a) => herIsle(a, /^CALCULATE$/i, g => { for (const [b, e] of g.slice(1)) if (e - b === 3 && a[b].t === 'ref' && a[b].table && a[b + 1].v === '=' && a[b + 2].t === 'str' && a[b + 2].v.length > 2) return koy(x, [a[e - 1].e, a[e - 1].e, `, ${a[b].v} = "${a[b + 2].v.slice(1, -1)} 2"`]); return null; }),
  veyaHepDogru: (x, a) => { for (let i = 3; i + 3 < a.length; i++) if (a[i].v === '&&' && a[i - 3].t === 'ref' && a[i - 2].v === '<>' && a[i + 1].v === a[i - 3].v && a[i + 2].v === '<>' && a[i - 1].v !== a[i + 3].v && a[i - 1].t === a[i + 3].t) return koy(x, [a[i].s, a[i].e, '||']); return null; },
  aralikTers: (x, a) => { for (let i = 1; i + 1 < a.length; i++) if (a[i].v === '&&') { const l = a.slice(Math.max(0, i - 3), i), r = a.slice(i + 1, i + 4); if (l.length === 3 && r.length === 3 && l[0].t === 'ref' && l[0].v === r[0].v && /^>/.test(l[1].v) && /^<(?!>)/.test(r[1].v) && l[2].t === 'num' && r[2].t === 'num' && +l[2].v < +r[2].v) return koy(x, [l[2].s, l[2].e, r[2].v], [r[2].s, r[2].e, l[2].v]); } return null; },
  // Yapıştırılan payda/fark değiştirilmemiş
  bolmeKendine: (x, a) => herIsle(a, /^DIVIDE$/i, g => { if (g.length < 2) return null; const p = met(x, a, g[0]), q = met(x, a, g[1]); return ayni(p, q) || p.length > 200 || !/\[/.test(p) ? null : koy(x, [a[g[1][0]].s, a[g[1][1] - 1].e, p]); }),
  farkKendine: (x, a) => { for (let i = 1; i + 1 < a.length; i++) if (a[i].v === '-' && a[i - 1].t === 'ref' && a[i + 1].t === 'ref' && !a[i - 1].table && !a[i + 1].table && a[i - 1].v !== a[i + 1].v) return koy(x, [a[i + 1].s, a[i + 1].e, a[i - 1].v]); return null; },
  // Büyüme oranı geçen yıla değil bu yıla bölünmüş
  buyumePaydasi: (x, a) => herIsle(a, /^DIVIDE$/i, g => { if (g.length < 2) return null; const [b, e] = g[0], [c, d] = g[1]; return e - b === 3 && a[b + 1].v === '-' && d - c === 1 && a[c].v === a[b + 2].v && a[b].v !== a[b + 2].v && PY.test(a[b + 2].v.replace(/[_\][]/g, ' ')) ? koy(x, [a[c].s, a[c].e, a[b].v]) : null; }),
  egikBolme: (x, a) => herIsle(a, /^DIVIDE$/i, (g, i, j) => (g.length >= 2 ? koy(x, [a[i].s, a[j].e, `( ${met(x, a, g[0])} ) / ( ${met(x, a, g[1])} )`]) : null)),
  // Satır satır çarpma yerine toplamların çarpımı
  toplamCarpim: (x, a) => herIsle(a, /^SUMX$/i, (g, i, j) => { if (g.length !== 2 || g[0][1] - g[0][0] !== 1) return null; const [b, e] = g[1]; return e - b === 3 && a[b].t === 'ref' && a[b].table && a[b + 2].t === 'ref' && a[b + 2].table && a[b + 1].v === '*' ? koy(x, [a[i].s, a[j].e, `SUM ( ${a[b].v} ) * SUM ( ${a[b + 2].v} )`]) : null; }),
  // SUMX içinde SUM: her satır genel toplamı ekler
  satirdaToplam: (x, a) => herIsle(a, /^(?:SUMX|AVERAGEX|MAXX|MINX)$/i, g => { if (g.length !== 2 || g[0][1] - g[0][0] !== 1) return null; for (let k = g[1][0]; k < g[1][1]; k++) if (a[k].t === 'ref' && a[k].table && lc(a[k].table) === lc(a[g[0][0]].table ?? a[g[0][0]].v) && a[k - 1].v !== '(' ) return koy(x, [a[k].s, a[k].e, `SUM ( ${a[k].v} )`]); const k = g[1][0]; return a[k].t === 'ref' && a[k].table && lc(a[k].table) === lc(a[g[0][0]].table ?? a[g[0][0]].v) ? koy(x, [a[k].s, a[k].e, `SUM ( ${a[k].v} )`]) : null; }),
  // Değişken süzgeçten önce hesaplanmış
  degiskenSuzgec: (x, a) => herIsle(a, /^CALCULATE$/i, g => { const [b, e] = g[0]; if (g.length < 2 || e - b > 12 || /\bVAR\b/i.test(x) || x.slice(0, a[0].s).trim()) return null; const p = met(x, a, g[0]); return a[0].s === a.find(k => /^CALCULATE$/i.test(k.v)).s ? `VAR __t = ${p} RETURN ` + koy(x, [a[b].s, a[e - 1].e, '__t']) : null; }),
  // RETURN başka değişkeni döndürüyor (deneme sırasında değiştirilmiş, unutulmuş)
  yanlisReturn: (x, a) => { const vs = a.map((k, i) => (k.t === 'word' && /^VAR$/i.test(k.v) ? i : -1)).filter(i => i >= 0), ri = a.map((k, i) => (k.t === 'word' && /^RETURN$/i.test(k.v) ? i : -1)).filter(i => i >= 0); if (ri.length !== 1 || vs.length < 2 || ri[0] !== a.length - 2) return null; const son = a[a.length - 1], ilk = a[vs[vs.length - 2] + 1]; return son.v === a[vs[vs.length - 1] + 1].v && ilk.v !== son.v ? koy(x, [son.s, son.e, ilk.v]) : null; },
  // EARLIER ya da değişken yerine sütunun kendisi: koşul hep doğru
  kendineEsit: (x, a) => { for (let i = 1; i + 1 < a.length; i++) if (/^(?:=|<=|>=)$/.test(a[i].v) && a[i - 1].t === 'ref' && a[i - 1].table) { const k = a[i + 1]; if (/^EARLIER$/i.test(k.v)) { const g = degisken(a, i + 1); if (g) return koy(x, [k.s, a[g.j].e, a[i - 1].v]); } const s = a[i + 2] ? a[i + 2].v : ')'; if (k.t === 'word' && !/^(?:TRUE|FALSE|BLANK|TODAY|NOW|NOT|DATE|MAX|MIN|IF|CALCULATE|SELECTEDVALUE|YEAR)$/i.test(k.v) && /^(?:\)|,|&&|\|\|)$/.test(s)) return koy(x, [k.s, k.e, a[i - 1].v]); } return null; },
  // Adı bir dönemi söyler, formül başkasını hesaplar
  donemYanlis: (x, a, c) => { const E = { ytd: 'MTD', mtd: 'YTD', qtd: 'YTD' }, m = /\b(YTD|MTD|QTD)\b/i.exec(c.ad.replace(/_/g, ' ')); if (!m) return null; const k = a.find(z => z.t === 'word' && new RegExp(`^(?:DATES|TOTAL)${m[1]}$`, 'i').test(z.v)); return k ? koy(x, [k.s, k.e, k.v.toUpperCase().replace(m[1].toUpperCase(), E[lc(m[1])])]) : null; },
  kaydirmaIsareti: (x, a, c) => (PY.test(c.ad.replace(/_/g, ' ')) ? herIsle(a, /^DATEADD$/i, g => (g.length === 3 && g[1][1] - g[1][0] === 2 && a[g[1][0]].v === '-' ? koy(x, [a[g[1][0]].s, a[g[1][0]].e, '']) : null)) : null),
  // "Müşteri sayısı" işlem satırını sayıyor
  tekilSayim: (x, a, c) => herIsle(a, /^DISTINCTCOUNT$/i, (g, i) => (a[g[0][0]].t === 'ref' && c.fk.has(lc(a[g[0][0]].table + '\u0001' + a[g[0][0]].name)) ? koy(x, [a[i].s, a[i].e, 'COUNT']) : null)),
  yuzdeIkiKez: (x, a, c) => (/%/.test(c.bicim || '') && a[0] && /^DIVIDE$/i.test(a[0].v) ? (g => (g && g.j === a.length - 1 ? x.trimEnd() + ' * 100' : null))(degisken(a, 0)) : null),
  bosEsit: (x, a) => herIsle(a, /^ISBLANK$/i, (g, i, j) => (g.length === 1 && g[0][1] - g[0][0] === 1 && a[g[0][0]].t === 'ref' && !a[g[0][0]].table ? koy(x, [a[i].s, a[j].e, `${met(x, a, g[0])} = BLANK ()`]) : null)),
  sabitYil: (x, a) => herIsle(a, /^SUM$/i, (g, i, j) => (a.length < 6 && i === 0 && a[g[0][0]].t === 'ref' ? `CALCULATE ( ${x.trim()}, YEAR ( TODAY () ) = 2024 )` : null)) && null,
  toplamaHata: (x, a) => herIsle(a, /^SUM$/i, (g, i) => null),
  hataGizle: (x, a) => (a.length > 4 && /^DIVIDE$/i.test(a[0].v) ? `IFERROR ( ${x.trim()}, 0 )` : null)
};
for (const k of ['sabitYil', 'toplamaHata']) delete DAX[k];
// ---- TMDL: ölçü, sütun, ilişki ve sorgu bölümlerinin yeri
const ad = s => { s = s.trim(); return s[0] === "'" ? s.slice(1, s.lastIndexOf("'")).replace(/''/g, "'") : s; };
export function oku(files) {
  const M = { olcu: [], sutun: [], iliski: [], sorgu: [], tablo: [] };
  files.forEach((f, fi) => {
    const L = f.text.split(/\r?\n/); let t = null;
    for (let i = 0; i < L.length; i++) {
      let m;
      if ((m = /^table (.+?)\s*$/.exec(L[i]))) { t = ad(m[1]); M.tablo.push({ ad: t, fi }); continue; }
      if (/^\S/.test(L[i])) { if ((m = /^relationship (\S+)/.exec(L[i]))) { const r = { fi, i, ad: m[1] }; for (let j = i + 1; j < L.length && !/^\S/.test(L[j]); j++) { const q = /^\t(\w+)(?::\s*(.*))?$/.exec(L[j]); if (q) { r[q[1]] = q[2]; r.son = j; } } M.iliski.push(r); } t = t && /^(?:\/\/\/|ref|createOrReplace)/.test(L[i]) ? t : null; continue; }
      if (t != null && (m = /^\tmeasure ((?:'(?:[^']|'')+'|[^=]+?))\s*=\s?(.*)$/.exec(L[i]))) {
        let j = i + 1; const g = []; for (; j < L.length && (!L[j].trim() || /^\t\t\t/.test(L[j])); j++) g.push(L[j]); while (g.length && !g[g.length - 1].trim()) g.pop();
        const fence = m[2].trim() === '```', o = { fi, tablo: t, ad: ad(m[1]), i, fence, tek: m[2].trim() && !fence, n: g.length, x: fence ? g.slice(0, -1).join('\n') : [m[2], ...g].join('\n') };
        for (let k = j; k < L.length && /^\t\t/.test(L[k]); k++) { const q = /^\t\tformatString:\s*(.*)$/.exec(L[k]); if (q) o.bicim = q[1]; }
        M.olcu.push(o); continue;
      }
      if (t != null && (m = /^\tcolumn ((?:'(?:[^']|'')+'|[^=]+?))\s*(=.*)?$/.exec(L[i]))) { const c = { fi, i, tablo: t, ad: ad(m[1]), hesap: !!m[2], o: {} }; for (let k = i + 1; k < L.length && (!L[k].trim() || /^\t\t/.test(L[k])); k++) { const q = /^\t\t(\w+)(?::\s*(.*))?$/.exec(L[k]); if (q) c.o[q[1]] = [k, q[2]]; } M.sutun.push(c); }
      if (t != null && (m = /^\tpartition (.+?) = m\s*$/.exec(L[i]))) { let s = -1, j = i + 1; for (; j < L.length && (!L[j].trim() || /^\t\t/.test(L[j])); j++) if (/^\t\tsource\s*=\s*$/.test(L[j])) s = j + 1; if (s > 0) { while (j > s && !L[j - 1].trim()) j--; M.sorgu.push({ fi, tablo: t, bas: s, son: j, x: L.slice(s, j).join('\n') }); } }
    }
  });
  return M;
}
const degis = (files, fi, f) => files.map((x, i) => (i === fi ? { ...x, text: f(x.text.split(/\r?\n/)).join('\n') } : x));
export const olcuYaz = (files, o, x) => degis(files, o.fi, L => { const b = L[o.i].slice(0, L[o.i].indexOf('=', L[o.i].indexOf(o.ad) + o.ad.length) + 1), g = x.split('\n').map((s, k) => (k || !o.tek ? '\t\t\t' + s.replace(/^\t+/, '') : s)); L.splice(o.i, 1 + o.n, ...(o.fence ? [b + ' ```', ...g, '\t\t\t```'] : ['\t' + b.trim(), ...g.filter(s => s.trim()).map(s => (/^\t\t\t/.test(s) ? s : '\t\t\t' + s))])); return L; });
/** let adımları: [{ ad, s, e }] (e: virgülden önce). Yalnız her adımı ayrı satırda başlayan düz sorgular. */
function adimlar(x) { const L = x.split('\n'), r = []; let inAt = -1; L.forEach((l, i) => { const m = /^\s*(#"(?:[^"]|"")+"|[A-Za-z_]\w*)\s*=\s*(\S.*)$/.exec(l); if (m && inAt < 0) r.push({ ad: m[1], i, g: m[2] }); if (/^\s*in\s*$/.test(l)) inAt = i; }); return inAt > 0 && /^\s*let\s*$/.test(L[0]) && r.length > 2 && (L[inAt + 1] || '').trim() === r[r.length - 1].ad ? { L, r, inAt } : null; }
const ekAdim = (q, body) => { const A = adimlar(q.x); if (!A) return null; const L = [...A.L], son = A.r[A.r.length - 1].ad; let k = A.inAt - 1; while (!L[k].trim()) k--; L[k] += ','; const g = /^\s*/.exec(L[A.r[0].i])[0]; L.splice(k + 1, A.inAt - k - 1, `${g}#"Son adım" = ${body(son)}`); L[L.length - 1] = /^\s*/.exec(L[L.length - 1])[0] + '#"Son adım"'; return L.join('\n'); };
const metinSutun = (M, t) => M.sutun.find(c => c.tablo === t && !c.hesap && c.o.dataType?.[1] === 'string' && c.o.sourceColumn && !/[\][]/.test(c.o.sourceColumn[1])), tarihSutun = (M, t) => M.sutun.find(c => c.tablo === t && !c.hesap && c.o.dataType?.[1] === 'dateTime' && c.o.sourceColumn && !/[\][]/.test(c.o.sourceColumn[1]));
const src = c => '[' + (/^[\w ]+$/.test(c.o.sourceColumn[1]) ? c.o.sourceColumn[1] : `#"${c.o.sourceColumn[1]}"`) + ']';
const YEN = s => s.replace(/"/g, '""');
export const SORGU = {
  // Bir adım atlanmış: sonraki adım ondan öncekine bağlı, yapılan iş kayboluyor
  atlananAdim: q => { const A = adimlar(q.x); if (!A) return null; for (let k = A.r.length - 1; k > 1; k--) { const { i, g } = A.r[k], on = A.r[k - 1], ilk = A.r[k - 2]; const at = g.indexOf(on.ad); if (/^Table\.\w+\(/.test(g) && at === g.indexOf('(') + 1 && /^Table\.(?:SelectRows|ReplaceValue|AddColumn|TransformColumns|TransformColumnTypes|Distinct|FillDown|Group|RenameColumns)/.test(on.g) && A.L.join('\n').split(on.ad).length === 3) { A.L[i] = A.L[i].replace(on.ad, ilk.ad); return A.L.join('\n'); } } return null; },
  sorguCelisir: (q, M) => { const c = metinSutun(M, q.tablo); return c && ekAdim(q, s => `Table.SelectRows(${s}, each ${src(c)} = "A" and ${src(c)} = "B")`); },
  sorguHepDogru: (q, M) => { const c = metinSutun(M, q.tablo); return c && ekAdim(q, s => `Table.SelectRows(${s}, each ${src(c)} <> "A" or ${src(c)} <> "B")`); },
  sabitTarih: (q, M) => { const c = tarihSutun(M, q.tablo); return c && ekAdim(q, s => `Table.SelectRows(${s}, each ${src(c)} <= #date(2025, 12, 31))`); },
  ilkSatirlar: q => ekAdim(q, s => `Table.FirstN(${s}, 1000)`),
  hataliSatir: q => ekAdim(q, s => `Table.RemoveRowsWithErrors(${s})`)
};
export const MODEL = {
  iliskiTuru: M => M.iliski.map(r => { const c = M.sutun.find(c => r.fromColumn && ref(r.fromColumn).join('\u0001') === c.tablo + '\u0001' + c.ad); const h = r.toColumn && M.sutun.find(z => ref(r.toColumn).join('\u0001') === z.tablo + '\u0001' + z.ad); return c && h && h.o.dataType?.[1] === 'int64' && c.o.dataType?.[1] === 'int64' ? { hedef: [c.tablo, c.ad], f: F => degis(F, c.fi, L => { L[c.o.dataType[0]] = '\t\tdataType: string'; return L; }) } : null; }),
  pasifIliski: M => M.iliski.filter(r => r.isActive == null && r.fromColumn && !/LocalDateTable|DateTableTemplate/.test(r.toColumn || '')).map(r => ({ hedef: ref(r.fromColumn), f: F => degis(F, r.fi, L => { L.splice(r.i + 1, 0, '\tisActive: false'); return L; }) })),
  ikiYon: M => M.iliski.filter(r => r.isActive == null && r.crossFilteringBehavior == null && r.fromCardinality == null && r.toCardinality == null && r.fromColumn && !/LocalDateTable|DateTableTemplate/.test(r.toColumn || '')).map(r => ({ hedef: ref(r.fromColumn), f: F => degis(F, r.fi, L => { L.splice(r.i + 1, 0, '\tcrossFilteringBehavior: bothDirections'); return L; }) })),
  kimlikTopla: M => M.sutun.filter(c => c.o.dataType?.[1] === 'int64' && !('isHidden' in c.o) && c.o.summarizeBy?.[1] === 'none' && /(?:ID|Id|_id|Key|Year|Code)$/.test(c.ad)).map(c => ({ hedef: [c.tablo, c.ad], f: F => degis(F, c.fi, L => { L[c.o.summarizeBy[0]] = '\t\tsummarizeBy: sum'; return L; }) })),
  aySirasi: M => M.sutun.filter(c => c.o.sortByColumn && /month|ay/i.test(c.ad)).map(c => ({ hedef: [c.tablo, c.ad], f: F => degis(F, c.fi, L => { L.splice(c.o.sortByColumn[0], 1); return L; }) })),
  yanlisSira: M => M.sutun.filter(c => c.o.sortByColumn && /month|ay/i.test(c.ad)).map(c => { const y = M.sutun.find(z => z.tablo === c.tablo && /^(?:year|yıl|yil|quarter(?: ?no| ?number)?|çeyrek)$/i.test(z.ad)); return y ? { hedef: [c.tablo, c.ad], f: F => degis(F, c.fi, L => { L[c.o.sortByColumn[0]] = `\t\tsortByColumn: ${/^\w+$/.test(y.ad) ? y.ad : `'${y.ad}'`}`; return L; }) } : null; }),
  // Tablo çoğaltılmış, sorgusunun kaynağı değiştirilmemiş
  ayniSorgu: (M, files) => M.sorgu.filter(q => q.x.length > 120 && !M.olcu.some(o => o.fi === q.fi) && M.tablo.filter(t => t.fi === q.fi).length === 1 && /^table /m.test(files[q.fi].text) && !/hierarchy|LocalDateTable|variation/.test(files[q.fi].text)).map(q => ({ hedef: [q.tablo + ' 2', null], f: F => [...F, { path: F[q.fi].path.replace(/[^/\\]+$/, `zz_kopya_${F.length}.tmdl`), text: F[q.fi].text.replace(/^table .+$/m, `table '${(q.tablo + ' 2').replace(/'/g, "''")}'`).replace(/^(\tpartition )(.+?)( = m)/m, `$1'${(q.tablo + ' 2').replace(/'/g, "''")}'$3`).replace(/^\s*(?:lineageTag|annotation PBI_Id).*\n/gm, '') }] }))
};
function ref(s) { const m = /^(?:'((?:[^']|'')+)'|([^.]+))\.(?:'((?:[^']|'')+)'|(.+))$/.exec(s.trim()); return m ? [(m[1] ?? m[2]).replace(/''/g, "'"), (m[3] ?? m[4]).replace(/''/g, "'")] : ['', '']; }
/** Tekrarlanabilir rastgele sayı */
export const zar = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Bir modele yerleştirilebilecek bütün hatalar. Her ölçü, sorgu ve ilişki en çok bir kez; her kalıp modelde en çok `tavan` kez. */
export function yerlestir(files, tohum, tavan = 2) {
  // Power BI'ın kendi ürettiği gizli tarih tablolarına insan eli değmez
  const M = oku(files), r = zar(tohum), gizli = t => /^(?:LocalDateTable|DateTableTemplate)_/.test(t), kar = a => a.map(v => [r(), v]).sort((p, q) => p[0] - q[0]).map(v => v[1]), out = [];
  M.sutun = M.sutun.filter(c => !gizli(c.tablo)); M.olcu = M.olcu.filter(o => !gizli(o.tablo));
  const fk = new Set(M.iliski.filter(x => x.fromColumn).map(x => lc(ref(x.fromColumn).join('\u0001')))), say = {}, dolu = new Set();
  const cok = k => (say[k] || 0) >= tavan, al = (k, v) => { say[k] = (say[k] || 0) + 1; out.push({ kalip: k, ...v }); };
  const adSay = new Map(); M.olcu.forEach(o => adSay.set(lc(o.ad), (adSay.get(lc(o.ad)) || 0) + 1));
  const olcu = kar(M.olcu.filter(o => adSay.get(lc(o.ad)) === 1).map(o => ({ o, a: parcala(o.x) })));
  // Az yere uyan kalıp önce seçer
  const uyan = Object.entries(DAX).map(([k, f]) => [k, olcu.map(({ o, a }) => { let y = null; try { y = f(o.x, a, { ad: o.ad, bicim: o.bicim, fk }); } catch { /* uymuyor */ } return y && y !== o.x ? { o, y } : null; }).filter(Boolean)]).sort((p, q) => p[1].length - q[1].length);
  for (const [k, L] of uyan) for (const { o, y } of L) { if (cok(k)) break; if (dolu.has(o)) continue; dolu.add(o); al(k, { hedef: [o.tablo, o.ad], tur: 'olcu', eski: o.x, yeni: y, f: F => olcuYaz(F, o, y) }); }
  for (const [k, f] of Object.entries(SORGU)) for (const q of kar(M.sorgu)) { if (cok(k)) break; if (dolu.has(q)) continue; const y = f(q, M); if (!y || y === q.x) continue; dolu.add(q); al(k, { hedef: [q.tablo, null], tur: 'sorgu', eski: q.x, yeni: y, f: F => degis(F, q.fi, L => { L.splice(q.bas, q.son - q.bas, ...y.split('\n')); return L; }) }); }
  for (const [k, f] of Object.entries(MODEL)) for (const h of kar(f(M, files).filter(Boolean))) { if (cok(k)) break; const key = h.hedef.join('\u0001'); if (dolu.has(key)) continue; dolu.add(key); al(k, { tur: 'model', ...h }); }
  return out;
}
export function dosyalar(dir) { const out = []; (function gez(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) gez(p); else if (/\.tmdl$/i.test(e.name)) out.push({ path: path.relative(dir, p), text: fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '') }); } })(dir); return out.sort((a, b) => (a.path < b.path ? -1 : 1)); }
