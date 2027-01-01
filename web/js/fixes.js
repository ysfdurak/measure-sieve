// Measure Sieve · Tek adımda düzeltme: sağlık bulgusunun modelde neyi neye çevireceği.
// Yalnız sonucu belli olan dört düzeltme. Formül düzeltmesi, formülün tamamı tek bir bölmeden oluşuyorsa önerilir;
// değişken, toplama ya da koşul varsa susar (yarım anlaşılan formül yeniden yazılmaz).
import { checkedHealth } from './settings.js';
import { tokenizeDax } from './core.js';

export const FIXABLE = ['divide', 'sumId', 'noFormat', 'visibleKey'];
const RATIO_NAME = /%|\b(?:oran[ıi]?|rate|ratio|pct|percent(?:age)?|margin|marj[ıi]?|share|pay[ıi]?|yüzde(?:si)?)\b/iu;

/** a * b / c * d → DIVIDE(a * b, c) * d. Uymuyorsa null. */
export function divideFormula(expr) {
  const s = String(expr || '').trim(); if (!s) return null;
  // En dıştaki işleçler: parantez içi, metin ve başvurular atlanır
  const ops = []; let at = 0, depth = 0;
  for (const k of tokenizeDax(s)) {
    const v = String(k.v);
    if (k.t === 'comment') return null;
    if (k.t === 'text') for (let i = 0; i < v.length; i++) {
      const c = v[i];
      if (c === '(' || c === '{') depth++;
      else if (c === ')' || c === '}') { if (--depth < 0) return null; }
      else if (!depth && /[+\-&<>=^|,;]/.test(c)) return null;
      else if (!depth && (c === '/' || c === '*')) ops.push({ c, at: at + i });
    }
    at += v.length;
  }
  if (depth || at !== s.length || /\b(?:VAR|RETURN|NOT|IN)\b/i.test(s.replace(/"[^"]*"|\[[^\]]*\]|'[^']*'/g, ''))) return null;
  const bol = ops.filter(o => o.c === '/'); if (bol.length !== 1) return null;
  const k = ops.indexOf(bol[0]), son = ops[k + 1] ? ops[k + 1].at : s.length;
  const pay = s.slice(0, bol[0].at).trim(), payda = s.slice(bol[0].at + 1, son).trim(), kalan = s.slice(son).trim();
  if (!pay || !payda || /^\d+(?:\.\d+)?$/.test(payda)) return null; // sabite bölmede sıfır yok
  return `DIVIDE(${soy(pay)}, ${soy(payda)})${kalan ? ' ' + kalan : ''}`;
}
/** Bütününü saran parantezi atar: (a + b) → a + b */
function soy(x) {
  if (x[0] !== '(' || x[x.length - 1] !== ')') return x;
  let d = 0, i = 0;
  for (const k of tokenizeDax(x)) {
    if (k.t !== 'text') { i += String(k.v).length; continue; }
    for (const c of String(k.v)) { if (c === '(') d++; else if (c === ')' && !--d && i < x.length - 1) return x; i++; }
  }
  return x.slice(1, -1).trim();
}

/** Bulunan sorunların modelde yapılacak karşılığı: { code, tur, tablo, ad, eski, yeni }. Kaynak: maskelenmemiş analiz sonucu. */
export function proposeFixes(R, found = checkedHealth(R).found) {
  const out = [];
  for (const f of found) {
    if (!FIXABLE.includes(f.code)) continue;
    for (const id of new Set(f.nodes)) {
      const n = R.nodes[id]; if (!n || n.origin === 'report' || n.origin === 'reportOnly') continue;
      const x = { code: f.code, id: n.id, tablo: n.table, ad: n.name };
      if (f.code === 'visibleKey') out.push({ ...x, tur: 'gizle', eski: 'false', yeni: 'true' });
      else if (f.code === 'sumId') out.push({ ...x, tur: 'toplama', eski: String(n.summarizeBy || ''), yeni: 'none' });
      else if (f.code === 'noFormat') out.push({ ...x, tur: 'bicim', eski: '', yeni: RATIO_NAME.test(n.name) ? '0.0%' : '#,0.00' });
      else { const y = divideFormula(n.expr); if (y) out.push({ ...x, tur: 'formul', eski: String(n.expr), yeni: y }); }
    }
  }
  return out;
}
/** Ekrandaki tek satır: "Satış[Oran]: a / b → DIVIDE(a, b)" */
export function fixText(t, x) {
  const ad = x.tur === 'gizle' || x.tur === 'toplama' ? `${x.tablo}[${x.ad}]` : x.ad;
  return x.tur === 'gizle' ? t('fix.hide', { ad }) : x.tur === 'toplama' ? t('fix.sum', { ad }) : x.tur === 'bicim' ? t('fix.format', { ad, yeni: x.yeni })
    : t('fix.expr', { ad, eski: x.eski.replace(/\s+/g, ' ').trim(), yeni: x.yeni.replace(/\s+/g, ' ') });
}
