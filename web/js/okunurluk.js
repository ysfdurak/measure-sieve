// Measure Sieve · Rapor sayfasının görünümü (1.11.0): yazı ile zemin karşıtlığı (WCAG 2.2) ve klavye sırası.
// Renk görselde, kuruluşun temasında ya da Power BI'ın ana temasında yazılı olabilir; üçü de sırayla aranır.
// İlke: zemin kesin bilinmiyorsa (resim, üst üste binen görsel, koşullu renk, eksik tema dosyası) susulur.

const HEX = /^#[0-9a-f]{6}$/i;
const obj = x => (x && typeof x === 'object' ? x : {});
const list = x => (Array.isArray(x) ? x : []);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lum = h => { const c = rgb(h).map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Renk tonu: pozitif yüzde beyaza, negatif yüzde siyaha yaklaştırır */
const tint = (h, p) => toHex(rgb(h).map(v => (p >= 0 ? v + (255 - v) * p : v * (1 + p))));
const over = (top, alpha, below) => { const t = rgb(top), b = rgb(below); return toHex(t.map((v, i) => v * alpha + b[i] * (1 - alpha))); };

/** Raporun tema dosyaları: { base, custom, tam }. tam: adı geçen dosyaların hepsi okundu */
export function pickTheme(collection, files = []) {
  const name = o => String((o && o.name) || '').toLowerCase(), c = obj(collection), bare = s => s.toLowerCase().split('/').pop().replace(/\.json$/, '');
  const find = (o, dir) => { const n = name(o); if (!n) return null; const f = files.filter(x => bare(x.path) === bare(n)); return (f.find(x => x.path.toLowerCase().includes(dir)) || f[0] || {}).json || null; };
  const base = find(c.baseTheme, 'basethemes'), custom = find(c.customTheme, 'registeredresources');
  return { base, custom, tam: !!base && (!c.customTheme || !!custom) };
}

/** Yazılı değer: düz değer (tema) ya da { expr: { Literal } } (görsel). Bağlı/koşullu değer: undefined değil null */
function plain(x) {
  if (x === undefined) return undefined; if (x === null || typeof x !== 'object') return x;
  const L = obj(obj(x.expr).Literal).Value; if (typeof L !== 'string') return null;
  if (/^(?:true|false)$/i.test(L)) return /^t/i.test(L); if (/^-?[\d.]+[DLM]?$/i.test(L)) return parseFloat(L); return L.replace(/^'|'$/g, '').replace(/''/g, "'");
}
function reader(T) {
  const token = n => { for (const t of [T.custom, T.base]) { const v = t && t[n]; if (typeof v === 'string') return HEX.test(v) ? v : null; } return null; };
  /** undefined: yazılmamış · null: yazılmış ama bilinmiyor · '#rrggbb' */
  const color = (x, n = 0) => {
    if (x === undefined || n > 6) return undefined; if (x === null) return null;
    if (typeof x === 'string') return HEX.test(x) ? x : token(x);
    if (x.solid) return color(x.solid.color, n + 1); const e = obj(x.expr), d = e.ThemeDataColor;
    if (d) { const i = d.ColorId, t = i === 0 ? '#ffffff' : i === 1 ? '#000000' : (list(T.custom && T.custom.dataColors)[i - 2] || (T.custom && T.custom.dataColors ? null : list(T.base && T.base.dataColors)[i - 2])); return t && HEX.test(t) ? tint(t, +d.Percent || 0) : null; }
    const s = plain(x); return typeof s === 'string' ? color(s, n + 1) : null;
  };
  /** Bir özelliğin geçerli değeri ve nerede yazıldığı: görsel → kuruluş teması → ana tema */
  const prop = (v, kat, sec, key, durum = 'default') => {
    const own = list(obj(v[kat])[sec]).filter(o => !(o && o.selector && o.selector.id && o.selector.id !== 'default' && o.selector.id !== durum)).sort((a, b) => Number(!!(b && b.selector && b.selector.id === durum)) - Number(!!(a && a.selector && a.selector.id === durum))); if (own.some(o => o && o.selector && !((o.selector.id === 'default' || o.selector.id === durum) && !o.selector.data && !o.selector.metadata) && obj(o.properties)[key] !== undefined)) return { v: null, at: 'own' }; // satıra, seriye ya da duruma göre değişen biçim
    for (const o of own) { const x = obj(o && o.properties)[key]; if (x !== undefined) return { v: x, at: 'own' }; }
    for (const [t, at] of [[T.custom, 'custom'], [T.base, 'base']]) for (const ty of [v.type, '*']) for (const o of list(obj(obj(obj(obj(t).visualStyles)[ty])['*'])[sec])) { const x = obj(o)[key]; if (x !== undefined) return { v: x, at }; }
    return { v: undefined, at: '' };
  };
  const cls = (names, key) => { for (const [t, at] of [[T.custom, 'custom'], [T.base, 'base']]) { for (const n of names) { const x = obj(obj(obj(t).textClasses)[n])[key]; if (x !== undefined) return { v: x, at }; } if (key === 'color' && t && typeof t.foreground === 'string') return { v: t.foreground, at }; } return { v: undefined, at: '' }; };
  return { color, prop, cls };
}

const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;
const NO_TITLE = /^(?:card|cardVisual|multiRowCard|slicer|advancedSlicerVisual|listSlicer|textSlicer|kpi)$/;
const NO_BACK = /^(?:group|shape|basicShape|image|actionButton|bookmarkNavigator|pageNavigator)$/;
/**
 * pages: [{ page, objects, gizli }] · visuals: [{ page, id, group, type, title, x, y, w, h, hidden, objects, boxes }]
 * Dönüş: okunması zor yazılar [{ page, type, title, r }] (görsel başına en kötüsü)
 */
export function faintText(pages, visuals, T) {
  const R = reader(T), out = [], byId = new Map(visuals.map(v => [v.page + '|' + v.id, v])), sayfa = new Map(pages.map(p => [p.page, p])), perPage = new Map();
  visuals.forEach(v => { if (!perPage.has(v.page)) perPage.set(v.page, []); perPage.get(v.page).push(v); });
  const parent = v => (v.group ? byId.get(v.page + '|' + v.group) : null);
  const place = v => { let x = v.x, y = v.y; for (let p = parent(v), n = 0; p && n < 20; p = parent(p), n++) { x += p.x; y += p.y; } return [x, y, x + v.w, y + v.h]; };
  const inside = (v, g) => { for (let p = parent(v), n = 0; p && n < 20; p = parent(p), n++) if (p === g) return true; return false; };
  /** Zemin: { c, a } saydamlığıyla; gösterilmiyorsa a = 0; bilinmiyorsa null */
  const back = v => {
    const s = plain(R.prop(v, 'boxes', 'background', 'show').v), cp = R.prop(v, 'boxes', 'background', 'color'), tp = plain(R.prop(v, 'boxes', 'background', 'transparency').v);
    if (s === false) return { a: 0 }; if (s === null || tp === null) return null;
    if (s === undefined && cp.v === undefined) { if (NO_BACK.test(v.type)) return { a: 0 }; if (!T.base) return null; }
    const c = cp.v === undefined ? (T.tam ? R.color('background') || '#ffffff' : null) : R.color(cp.v), a = 1 - Math.min(100, Math.max(0, +tp || 0)) / 100;
    return a === 0 ? { a } : c ? { c, a } : null;
  };
  const pageColor = new Map();
  const pageBack = name => {
    if (pageColor.has(name)) return pageColor.get(name);
    const p = { type: 'page', boxes: obj(obj(sayfa.get(name)).objects) }, r = (() => {
      if (list(p.boxes.background).some(o => obj(o && o.properties).image) || list(p.boxes.outspace).some(o => obj(o && o.properties).image)) return null;
      const wp = R.prop(p, 'boxes', 'outspace', 'color').v, wt = plain(R.prop(p, 'boxes', 'outspace', 'transparency').v), w = wp === undefined ? (T.tam ? '#ffffff' : null) : R.color(wp); if (wt) return null;
      const bc = R.prop(p, 'boxes', 'background', 'color').v, bt = plain(R.prop(p, 'boxes', 'background', 'transparency').v), c = bc === undefined ? (T.tam ? R.color('background') || '#ffffff' : null) : R.color(bc);
      if (bt === null || (bt === undefined && !T.base)) return null; const a = 1 - (bt === undefined ? 100 : bt) / 100;
      return a === 1 ? c : a === 0 ? w : c && w ? over(c, a, w) : null;
    })();
    pageColor.set(name, r); return r;
  };
  const behind = (v, n = 0) => {
    const b = back(v); if (!b || n > 20) return null; if (b.a === 1) return b.c;
    const k = place(v); if (!k.every(Number.isFinite)) return null;
    // Altında başka bir şey olabilir: kesişen herhangi bir görsel varsa zemin bilinmez (kendi grubu ve kendi içindekiler hariç)
    if (perPage.get(v.page).some(o => { if (o === v || o.hidden || o.type === 'group' || inside(o, v) || inside(v, o)) return false; const q = place(o); return !q.every(Number.isFinite) || (q[0] < k[2] && q[2] > k[0] && q[1] < k[3] && q[3] > k[1]); })) return null;
    const g = parent(v), alt = g ? behind(g, n + 1) : pageBack(v.page); return !alt ? null : b.a === 0 ? alt : over(b.c, b.a, alt);
  };
  for (const v of visuals) {
    if (v.hidden || v.type === 'group') continue;
    let zemin, worst = 99, pair = '', yer = ''; const bg = () => (zemin === undefined ? (zemin = behind(v)) : zemin);
    const /* pt 0: yazı boyutu bilinmiyor, en gevşek sınır geçerli */ test = (c, b, pt, bold, k) => { if (!c || !b) return; const r = contrast(c, b); if (r < (!pt || pt >= 18 || (bold && pt >= 14) ? 3 : 4.5)) if (r < worst) { worst = r; pair = `${c} / ${b}`.toLowerCase(); yer = k; } };
    list(obj(v.objects).general).forEach(o => list(obj(o && o.properties).paragraphs).forEach(q => list(q && q.textRuns).forEach(t => {
      if (!t || !String(t.value || '').trim()) return; const s = obj(t.textStyle), c = s.color === undefined ? (T.tam ? R.color(R.cls(['label'], 'color').v) : null) : R.color(s.color);
      test(c, bg(), parseFloat(s.fontSize) * (/px/.test(s.fontSize || '') ? 0.75 : 1) || 0, s.fontWeight === 'bold', 'text');
    })));
    const box = ['title', 'subTitle'];
    box.forEach(sec => {
      const sp = R.prop(v, 'boxes', sec, 'show'), show = plain(sp.v), own = list(obj(v.boxes)[sec]).length, tx = plain(R.prop(v, 'boxes', sec, 'text').v), sessiz = sec === 'subTitle' || NO_BACK.test(v.type) || v.type === 'textbox';
      if (show === false || show === null || (typeof tx === 'string' && !VISIBLE.test(tx))) return; // başlık kapalı ya da boş
      if (sessiz ? tx === undefined || sp.at !== 'own' : show === undefined && (!own || NO_TITLE.test(v.type))) return;
      const f = R.prop(v, 'boxes', sec, 'fontColor'), c = f.v !== undefined ? R.color(f.v) : T.tam ? R.color(R.cls(['title'], 'color').v) : null, zp = R.prop(v, 'boxes', sec, 'background');
      test(c, zp.v === undefined || zp.at === 'base' ? bg() : R.color(zp.v), +plain(R.prop(v, 'boxes', sec, 'fontSize').v) || +R.cls(['title'], 'fontSize').v || 12, plain(R.prop(v, 'boxes', sec, 'bold').v) === true, sec);
    });
    // Görselin içi: renk görselde ya da kuruluş temasında yazılmışsa bakılır, Power BI'ın kendi varsayılanına bakılmaz
    const ic = (sec, key, zkey, size, names) => {
      if (plain(R.prop(v, 'objects', sec, 'show').v) === false) return; const tx = plain(R.prop(v, 'objects', sec, 'text').v); if (typeof tx === 'string' && !VISIBLE.test(tx)) return; let f = R.prop(v, 'objects', sec, key); if (f.v === undefined && names) { f = R.cls(names, 'color'); if (!T.tam) return; } if (f.at !== 'own' && f.at !== 'custom') return;
      const z = zkey ? R.prop(v, 'objects', sec, zkey).v : undefined; if (zkey && z === undefined && sec === 'values') return; // satır zemini tablo stilinden gelir
      test(f.v === undefined ? null : R.color(f.v), z === undefined ? bg() : R.color(z), +plain(R.prop(v, 'objects', sec, size).v) || (names && +R.cls(names, 'fontSize').v) || 0, plain(R.prop(v, 'objects', sec, 'bold').v) === true, sec + '.' + key);
    };
    if (v.type === 'card') { ic('labels', 'color', null, 'fontSize', ['callout']); ic('categoryLabels', 'color', null, 'fontSize', ['largeLightLabel']); }
    if (v.type === 'tableEx' || v.type === 'pivotTable') { ic('columnHeaders', 'fontColor', 'backColor', 'fontSize'); ic('values', 'fontColorPrimary', 'backColorPrimary', 'fontSize'); ic('values', 'fontColorSecondary', 'backColorSecondary', 'fontSize'); ic('total', 'fontColor', 'backColor', 'fontSize'); }
    if (v.type === 'slicer') { ic('items', 'fontColor', 'background', 'textSize'); ic('header', 'fontColor', 'background', 'textSize'); }
    if (/Chart$/.test(v.type)) ['categoryAxis', 'valueAxis', 'legend'].forEach(s => ic(s, 'labelColor', null, 'fontSize'));
    if (/Chart$/.test(v.type)) ['categoryAxis', 'valueAxis'].forEach(s => { if (plain(R.prop(v, 'objects', s, 'showAxisTitle').v) === true) ic(s, 'titleColor', null, 'titleFontSize'); });
    // Düğme: durağan hâli; fare üzerindeyken ya da basılıyken ayrı renk yazılmışsa o da (selector id: hover, press, selected)
    if (v.type === 'actionButton') {
      const durumlar = new Set(['default']); ['text', 'fill'].forEach(s => list(obj(v.objects)[s]).forEach(o => { const d = o && o.selector && o.selector.id; if (/^(?:hover|press|pressed|selected)$/.test(d || '') && ['fontColor', 'fillColor'].some(k => obj(o.properties)[k] !== undefined)) durumlar.add(d); }));
      durumlar.forEach(d => {
        const P = (sec, key) => R.prop(v, 'objects', sec, key, d); if (plain(P('text', 'show').v) !== true) return; const tx = plain(P('text', 'text').v); if (tx === undefined || (typeof tx === 'string' && !VISIBLE.test(tx))) return; // üzerinde yazı olmayan düğme
        const f = P('text', 'fontColor'), fs = plain(P('fill', 'show').v), fc = P('fill', 'fillColor').v, ft = plain(P('fill', 'transparency').v);
        const a = fs === false || (fs === undefined && fc === undefined) ? 0 : fs === null || ft === null ? null : 1 - (+ft || 0) / 100, c = fc === undefined ? null : R.color(fc), z = a === null ? null : a === 0 ? bg() : a === 1 ? c : c && bg() ? over(c, a, bg()) : null;
        if (f.at === 'own' || f.at === 'custom') test(R.color(f.v), z, +plain(P('text', 'fontSize').v) || 0, plain(P('text', 'bold').v) === true, 'button');
      });
    }
    if (worst < 99) out.push({ id: v.id, page: v.page, type: v.type, title: v.title, r: (Math.floor(worst * 10) / 10).toFixed(1), c: pair, k: yer });
  }
  return out;
}

const DECOR = /^(?:textbox|shape|basicShape|image|)$/i;
/** Tab tuşu okuma sırasına uymayan sayfalar: ilk durak, sayfanın en üstündeki görselin tümüyle altında ya da aynı sırada başka bir görselin sağında kalıyor. */
export function tabOrderPages(pages, visuals) {
  return pages.filter(p => !p.gizli).filter(p => {
    const l = visuals.filter(v => v.page === p.page && !v.group && !v.hidden && !DECOR.test(v.type) && Number.isFinite(v.tab) && v.tab >= 0 && [v.x, v.y, v.w, v.h].every(Number.isFinite)); if (l.length < 3) return false;
    const ilk = l.reduce((a, b) => (b.tab < a.tab ? b : a)), ust = l.reduce((a, b) => (b.y + b.h < a.y + a.h ? b : a));
    return (ust !== ilk && ilk.y >= ust.y + ust.h) || l.some(o => o.x + o.w <= ilk.x && o.y < ilk.y + ilk.h / 2 && o.y + o.h / 2 > ilk.y && Math.abs(o.h - ilk.h) < ilk.h / 2);
  }).map(p => p.page);
}
