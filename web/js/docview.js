// Measure Sieve · Belgele görünümü (tarayıcı)
// Yalnızca HTML metni üretir; olayları app.js bağlar. Hesap yapmaz: soyağacı lineage.js'de, açıklama explain.js'de.
// Modelden gelen HER ad ve formül esc() ile kaçışlanır (dosya içeriğine güvenilmez).

import { traceUp, traceDown, relationshipWarnings, usageRoute } from './lineage.js';
import { relationshipLayout, relationshipSvg, tableCounts } from './diagram.js';
import { breakdowns, stepQuery } from './sorgu-uret.js';
import { visualName, listNames, reasonText, usageText } from './i18n.js';
import { norm, foldName, tokenizeDax, tsvCell, notFullyRead } from './core.js';
import { redactedView, carriesSecret } from './redact.js';
import { modelSize, HEALTH_GROUPS, HEALTH_RULES, REPORT_ONLY } from './health.js';
import { checkedHealth, itemKey, ruleTitle, ruleWhy, skipText } from './settings.js';
import { proposeFixes, fixText, FIXABLE } from './fixes.js';
import { editable, renamePlan, mergePlans, propPlan, editText, blockText } from './edit.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAP = 24;

export const DOC_TABS = ['lineage', 'sources', 'model', 'health', 'measures', 'pages'];

/* ---------------------------------------------------------------- Ortak etiketler */

const LOCAL_HOSTS = /^(\.|\(local\)|localhost|127\.0\.0\.1)(\\[^\\]+)?$/i;
/** Belgele başlığı. Temizle'deki sayı rapordaki bütün görsel kapsayıcılarıdır; burada modelden veri kullananlar sayılır,
 *  aradaki fark (metin kutusu, resim, şekil) ayrıca söylenir ki iki ekran çelişkili görünmesin. */
export function docHead(t, R, L, tables, measures) {
  const v = L.visuals.filter(x => x.type !== 'pageFilter' && x.type !== 'reportFilter').length;
  const total = (R.reports || []).reduce((a, r) => a + (r.visuals || 0), 0), x = total - v;
  return t(x > 0 ? 'doc.headText' : 'doc.head', { t: tables, m: measures, r: reportMeasureText(t, R), s: L.sources.length, v, x });
}
/** Raporun içinde tanımlanan ölçüler modeldekilere katılmaz, ayrı söylenir: özet ve tablo listesi aynı sayıyı verir. */
export function reportMeasureText(t, R) { const n = R.nodes.filter(x => x.kind === 'measure' && x.origin === 'report').length; return n ? ' + ' + t('doc.reportMeasures', { n }) : ''; }
/** Ölçünün KPI hedefi/durumu, dinamik biçimi ve ayrıntı satırları: formülünde görünmeyen ama okuyucunun gördüğünü belirleyen ifadeler. */
export function measureMoreLines(t, n) {
  const flat = x => tokenizeDax(x).filter(k => k.t !== 'comment').map(k => (k.t === 'string' ? k.v : k.v.replace(/\s+/g, ' '))).join('').trim();
  return ['target', 'status', 'trend', 'format', 'detail'].filter(k => n.more && n.more[k]).map(k => t('mx.' + k, { x: flat(n.more[k]) }));
}
/** Sorgunun ekrandaki adı: tablonun adı; tabloda birden çok bölüm varsa yanında bölüm adı. */
export function queryLabel(L, q) {
  if (q.table == null) return q.name;
  return L.queries.filter(x => x.table === q.table).length > 1 ? `${q.table} (${q.name})` : q.table;
}
/** Görselin alanları; modelde bulunmayanlar ayrıca söylenir. */
export function visualFields(t, R, v) {
  return [...v.nodeIds.map(id => nodeText(R.nodes[id])), ...(v.missing && v.missing.length ? [t('pg.missing', { names: v.missing.join(', ') })] : [])].join(', ');
}
export function sourceLabel(t, s) {
  let loc = s.location != null && s.location !== '' ? s.location : (s.param ? '{' + s.param + '}' : t('src.noLoc'));
  // "." , "(local)", "localhost" SQL Server'da bu bilgisayardaki sunucu demektir; tek başına "." okunmaz
  if (['sql', 'ssas', 'oledb', 'odbc'].includes(s.type) && LOCAL_HOSTS.test(String(s.location || '').trim())) loc = t('src.local', { l: s.location.trim() });
  return { type: t('src.type.' + s.type), loc, extra: [s.database ? t('src.db', { d: s.database }) : '', s.param && s.location != null ? t('src.param', { p: s.param }) : ''].filter(Boolean).join(' · ') };
}
export function visualLabel(t, v) {
  if (v.type === 'pageFilter') return t('v.pageFilter');
  if (v.type === 'reportFilter') return t('v.reportFilter');
  return v.title ? `${v.title} (${visualName(t, v.type)})` : visualName(t, v.type);
}
const nodeText = n => (n.kind === 'column' ? `${n.table}[${n.name}]` : n.name);
/** Tablonun içe aktarma dışındaki yükleme modları (DirectQuery, DirectLake, çift). */
export const tableModes = (t, x) => [...new Set([...(x.queries || []), ...(x.parts || [])].map(q => q.mode).filter(m => m && m !== 'import'))].map(m => t('src.mode.' + (m === 'directQuery' || m === 'directLake' ? m : 'dual')));
/** Ölçü nerede kullanılıyor: sayfalar, "X üzerinden (Sayfa)" ya da görsel dışı neden. Gerçekten kullanılmayanla karışmaz. null: hiçbir yerde. */
export function usageLine(t, R, L, n) {
  if (!R.hasReport) return t('st.unknown');
  const u = usageRoute(R, L, n);
  if (u.pages.length) return `${u.pages.join(', ')} (${u.count})`;
  if (u.via.length) return t('ms.via', { list: listNames(t, u.via.map(v => `${v.name} (${v.pages.join(', ')})`), 4) });
  return n.status === 'indirect' || n.status === 'review' || n.status === 'used' ? t('ms.indirect', { why: reasonText(t, n.reason) }) : null;
}
/** Devir belgesi ve "Dikkat edilecekler" için ortak satırlar: eksik alan ve kırık formül. */
export function brokenLines(t, R) {
  const out = [];
  if (R.missing.length) out.push(t('hd.missing', { list: listNames(t, missingNames(t, R), 8) }));
  if (R.broken.length) out.push(t('hd.broken', { list: listNames(t, R.broken.map(b => `${b.from} → ${b.refs.join(', ')}`), 8) }));
  return out;
}
/** Raporda kullanılıp modelde olmayan alanlar, bulundukları yerle: "Silinen Ölçü (Özet › Kart)" */
export function missingNames(t, R) {
  const multi = R.reports.length > 1;
  return R.missing.map(m => { const at = [...new Set(m.where.map(u => usageText(t, u, multi).place))]; return (m.type === 'measure' ? m.name : `${m.table}[${m.name}]`) + (at.length ? ` (${listNames(t, at, 2)})` : ''); });
}
/** İki ucu da görünen tablo olan ilişkiler. Otomatik tarih tablosununkiler listede değil, ayrı bir notta söylenir. */
export function visibleRels(R) {
  const sys = new Set(R.tables.filter(x => x.system).map(x => norm(x.name)));
  return (R.relationships || []).filter(r => !sys.has(norm(r.fromTable)) && !sys.has(norm(r.toTable)));
}
export const relRows = (t, R) => visibleRels(R).map(r => ({ text: relText(r), card: `${r.fromCard === 'one' ? '1' : '*'} : ${r.toCard === 'one' ? '1' : '*'}`, filter: t(r.crossFilter === 'both' ? 'hd.both' : 'hd.single'), state: t(r.active ? 'hd.active' : 'hd.inactive') }));
/** "Dikkat edilecekler"in ilişki satırları. İlişkisiz tablolar tek satırda toplanır; kullanılmayanlar ayrı yazılır.
 *  Tek tablolu modelde ilişki beklenmez, satır çıkmaz. */
export function relWarnLines(t, R) {
  const ws = relationshipWarnings(R), out = ws.filter(w => w.table == null).map(w => ({ code: w.code, text: warningText(t, R, w) }));
  if (R.tables.filter(x => !x.system).length > 1) {
    const iso = ws.filter(w => w.table != null).map(w => R.tables[w.table]), dead = x => x.status === 'unused' || x.status === 'chain';
    [['isolated', iso.filter(x => !dead(x))], ['isolatedUnused', iso.filter(dead)]].forEach(([code, l]) => { if (l.length) out.push({ code, text: t('w.rel.' + code, { n: l.length, tables: l.map(x => x.name).join(', ') }) }); });
  }
  if (R.autoDate) out.push({ code: 'autoDate', text: t('auto.title', { n: R.autoDate }) + '. ' + t('auto.text') });
  return out;
}
export const relText = r => `${r.fromTable}[${r.fromColumn}] → ${r.toTable}[${r.toColumn}]`;

/** Kaynağı görünmeyen sorgu için kısa açıklama. */
export function queryWhy(t, q) {
  if (q.isFunction) return t('src.why.fn');
  const parts = [];
  if (q.refs.length) parts.push(t('src.why.refs', { names: q.refs.join(', ') }));
  if (q.external && q.external.length) parts.push(t('src.why.external', { names: q.external.join(', ') }));
  if (q.params.length) parts.push(t('src.why.params', { names: q.params.join(', ') }));
  if (q.unknown.length) parts.push(t('src.why.unknown', { names: q.unknown.join(', ') }));
  return parts.length ? parts.join(' · ') : t('src.why.generated');
}

/* ---------------------------------------------------------------- Üst kısım */

export function docHeadHtml(t, R, L) {
  if (!R.hasModel && R.hasReport) return esc(t('doc.onlyReport'));
  if (!R.hasModel) return `<div class="notice err"><b>${esc(t('doc.noModel'))}</b></div>`;
  const tables = R.tables.filter(x => !x.system).length, measures = R.nodes.filter(n => n.kind === 'measure' && n.origin === 'model').length;
  const head = R.hasReport ? docHead(t, R, L, tables, measures)
    : t('doc.headNoReport', { t: tables, m: measures, r: reportMeasureText(t, R), s: L.sources.length });
  return esc(head);
}

/** Düzenle sekmesi yalnız Power BI Desktop penceresinde: tarayıcıda açık model yoktur. */
export const docTabs = ds => (ds.live || ds.copy ? [...DOC_TABS, 'edit'] : DOC_TABS);
export function docTabsHtml(t, ds) {
  return docTabs(ds).map(k => `<button class="tab" role="tab" type="button" id="dtab-${esc(k)}" aria-controls="docBody" tabindex="${ds.tab === k ? 0 : -1}" data-dtab="${esc(k)}" aria-selected="${esc(ds.tab === k)}">${esc(t('doc.tab.' + k))}</button>`).join('');
}

export function exportHtml(t, ds) {
  return `<div class="exportbox">
    <div><h2>${esc(t('ex.title'))}</h2><p class="muted fs135 m0">${esc(t('ex.lead'))}</p></div>
    <div class="exfields">
      <label>${esc(t('ex.by'))}<input id="exBy" type="text" maxlength="80" autocomplete="off" value="${esc(ds.by || '')}"></label>
      <label>${esc(t('ex.to'))}<input id="exTo" type="text" maxlength="80" autocomplete="off" value="${esc(ds.to || '')}"></label>
    </div>
    <div class="btns"><button class="btn primary" type="button" data-export="md">${esc(t('ex.md'))}</button><button class="btn" type="button" data-export="html">${esc(t('ex.html'))}</button></div>
    <p class="muted fs125 m0">${esc(t('ex.note'))}</p><div class="copied" id="exMsg" role="status">${esc(ds.msg || '')}</div>
  </div>`;
}

/* ---------------------------------------------------------------- Soyağacı */

/** Varsayılan başlangıç: kaynağa ulaşan ilk normal sayfa görseli; yoksa ilk measure. */
export function defaultStart(R, L) {
  const vis = L.visuals.filter(v => v.state === 'normal' && v.type !== 'pageFilter' && v.type !== 'reportFilter');
  // Zinciri en iyi gösteren görsel: en çok kaynağa ve alana ulaşan (ilk 60 görsel içinde, hızlı kalsın)
  let best = null, score = -1;
  vis.slice(0, 60).forEach(v => { const u = traceUp(R, L, { kind: 'visual', id: v.id }); const sc = u.sources.length * 100 + u.nodes.length; if (sc > score) { score = sc; best = v; } });
  if (best) return { kind: 'visual', id: best.id };
  const m = R.nodes.find(n => n.kind === 'measure' && n.origin === 'model');
  if (m) return { kind: 'node', id: m.id };
  if (L.sources[0]) return { kind: 'source', id: 0 };
  return null;
}

function startOptions(t, R, L, start) {
  const sel = (k, id) => (start && start.kind === k && start.id === id ? ' selected' : '');
  const groups = [];
  const vis = L.visuals.filter(v => v.type !== 'pageFilter' && v.type !== 'reportFilter');
  if (vis.length) groups.push(`<optgroup label="${esc(t('lin.g.visual'))}">${vis.map(v => `<option value="visual:${v.id}"${sel('visual', v.id)}>${esc(v.page)} › ${esc(visualLabel(t, v))}</option>`).join('')}</optgroup>`);
  const ms = R.nodes.filter(n => n.kind === 'measure' && n.origin !== 'reportOnly').sort((a, b) => a.name.localeCompare(b.name));
  if (ms.length) groups.push(`<optgroup label="${esc(t('lin.g.measure'))}">${ms.map(n => `<option value="node:${n.id}"${sel('node', n.id)}>${esc(n.name)}</option>`).join('')}</optgroup>`);
  if (L.sources.length) groups.push(`<optgroup label="${esc(t('lin.g.source'))}">${L.sources.map(s => { const l = sourceLabel(t, s); return `<option value="source:${s.id}"${sel('source', s.id)}>${esc(l.type)}: ${esc(l.loc)}</option>`; }).join('')}</optgroup>`);
  const tbs = R.tables.filter(x => !x.system);
  if (tbs.length) groups.push(`<optgroup label="${esc(t('lin.g.table'))}">${tbs.map(x => `<option value="table:${x.id}"${sel('table', x.id)}>${esc(x.name)}</option>`).join('')}</optgroup>`);
  return groups.join('');
}

/** Başlangıç noktasına göre zincir: yukarı (kaynağa) ve/veya aşağı (görsele). */
export function chainFor(R, L, start) {
  const up = start.kind === 'visual' || start.kind === 'node' || start.kind === 'table' ? traceUp(R, L, start) : null;
  const down = start.kind !== 'visual' ? traceDown(R, L, start) : null;
  const u = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  const c = {
    sources: u(up && up.sources, down && down.sources), queries: u(up && up.queries, down && down.queries),
    tables: u(up && up.tables, down && down.tables), nodes: u(up && up.nodes, down && down.nodes), visuals: u(up && up.visuals, down && down.visuals)
  };
  // Kaynak ya da tablodan aşağı inerken o tablonun bütün sütunları gelir; görsele ulaşmayan veri sütunlarını gizle
  if (start.kind === 'source' || start.kind === 'query' || start.kind === 'table') {
    const live = new Set(); c.visuals.forEach(v => L.visuals[v].nodeIds.forEach(id => live.add(id)));
    const reach = new Set(); const q = [...live];
    while (q.length) { const id = q.pop(); if (reach.has(id)) continue; reach.add(id); R.nodes[id].uses.forEach(x => q.push(x)); }
    c.hiddenCols = c.nodes.filter(id => R.nodes[id].kind === 'column' && !reach.has(id)).length;
    c.nodes = c.nodes.filter(id => R.nodes[id].kind === 'measure' || reach.has(id));
  }
  return c;
}

export function lineageHtml(t, R, L, ds) {
  R = redactedView(R); const start = ds.start;
  if (!start) return `<p class="muted">${esc(t('lin.noSource'))}</p>`;
  const c = chainFor(R, L, start);
  const on = (k, id) => start.kind === k && start.id === id;
  const chip = (k, id, label, sub, title) => `<button class="lchip${on(k, id) ? ' on' : ''}" type="button" data-lin="${esc(k)}:${esc(id)}"${title ? ` title="${esc(title)}"` : ''}><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  const capped = (arr, f) => arr.slice(0, CAP).map(f).join('') + (arr.length > CAP ? `<span class="muted fs13">+${arr.length - CAP}</span>` : '');
  const col = (key, inner, n) => `<div class="lcol"><h3>${esc(t('lin.col.' + key))} <b>${n}</b></h3><div class="lchips">${inner || `<span class="muted">${esc(t('lin.empty'))}</span>`}</div></div>`;
  const srcs = c.sources.map(i => L.sources[i]);
  const qs = c.queries.map(i => L.queries[i]).filter(q => !q.isFunction);
  const tbs = c.tables.map(i => R.tables[i]).filter(x => !x.system);
  const nodes = c.nodes.map(i => R.nodes[i]).filter(n => !(n.tableId != null && R.tables[n.tableId].system))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'measure' ? -1 : 1) || a.name.localeCompare(b.name));
  const vis = c.visuals.map(i => L.visuals[i]);
  let name = '';
  if (start.kind === 'visual') name = visualLabel(t, L.visuals[start.id]);
  else if (start.kind === 'node') name = nodeText(R.nodes[start.id]);
  else if (start.kind === 'source') name = sourceLabel(t, L.sources[start.id]).loc;
  else if (start.kind === 'table') name = R.tables[start.id].name;
  let sum;
  const gone = start.kind === 'visual' ? L.visuals[start.id].missing || [] : [];
  if (gone.length && !nodes.length) sum = t('lin.sumMissing', { name, names: gone.join(', ') });
  else if (start.kind === 'visual') sum = t('lin.sumUp', { name, s: srcs.length, q: qs.length, t: tbs.length });
  else if (start.kind === 'source') sum = t('lin.sumDown', { name, v: vis.length, n: nodes.length });
  else sum = t('lin.sumBoth', { name, s: srcs.length, v: vis.length });
  const noSrc = gone.length ? (nodes.length ? `<p class="warnline fs13 m0">${esc(t('pg.missing', { names: gone.join(', ') }))}</p>` : '') : !srcs.length && start.kind !== 'source' ? `<p class="muted fs13 m0">${esc(t('lin.noSource'))}</p>` : '';
  return `<div class="lpick"><label>${esc(t('lin.pick'))} <select id="linStart">${startOptions(t, R, L, start)}</select></label></div>
    <p class="lsum">${esc(sum)}</p>${noSrc}
    <div class="lgrid" aria-label="${esc(t('doc.tab.lineage'))}">
      ${col('source', capped(srcs, s => { const l = sourceLabel(t, s); return chip('source', s.id, l.loc, l.type, l.loc); }), srcs.length)}
      ${col('query', capped(qs, q => chip('table', q.table != null ? R.tables.findIndex(x => x.name === q.table) : -1, queryLabel(L, q), q.mode === 'directQuery' || q.mode === 'directLake' ? t('src.mode.' + q.mode) : '', queryLabel(L, q)).replace('data-lin="table:-1"', 'disabled')), qs.length)}
      ${col('table', capped(tbs, x => chip('table', x.id, x.name, x.calculated ? t('mdl.calc') : '')), tbs.length)}
      ${col('field', capped(nodes, n => chip('node', n.id, n.kind === 'column' ? `${n.table}[${n.name}]` : n.name, n.kind === 'measure' ? t('kind.measure') : '')) + (c.hiddenCols ? `<span class="muted fs13">+${c.hiddenCols} ${esc(t('kind.column'))}</span>` : ''), nodes.length)}
      ${col('visual', capped(vis, v => chip('visual', v.id, visualLabel(t, v), v.page)), vis.length)}
    </div>
    <p class="muted fs13">${esc(t('lin.hint'))}</p>`;
}

/* ---------------------------------------------------------------- Kaynaklar */

export function sourcesHtml(t, R, L) {
  const tablesOf = s => [...new Set(s.queries.map(i => L.queries[i]).flatMap(q => q.table ? [q.table] : L.queries.filter(x => x.table && x.refs.some(r => norm(r) === norm(q.name))).map(x => x.table)))];
  const rows = L.sources.map(s => {
    const l = sourceLabel(t, s), tb = tablesOf(s);
    return `<tr><td>${esc(l.type)}</td><td class="loc"><button class="jump" type="button" data-lin="source:${esc(s.id)}">${esc(l.loc)}</button>${l.extra ? `<small>${esc(l.extra)}</small>` : ''}</td><td>${esc(tb.join(', '))}</td></tr>`;
  }).join('');
  const params = L.params.length ? `<h3>${esc(t('src.params'))}</h3><ul class="plain">${L.params.map(p => `<li><b>${esc(p.name)}</b> = ${p.value == null ? `<span class="muted">${esc(t('src.paramEmpty'))}</span>` : `<code>${esc(p.value)}</code>`}</li>`).join('')}</ul>` : '';
  const other = L.queries.filter(q => q.table && !q.allSourceIds.length);
  const calc = R.tables.filter(x => !x.system && x.calculated && !(x.queries || []).length);
  const otherHtml = other.length || calc.length ? `<h3>${esc(t('src.other'))}</h3><ul class="plain">${other.map(q => `<li><b>${esc(queryLabel(L, q))}</b> · ${esc(queryWhy(t, q))}</li>`).join('')}${calc.map(x => `<li><b>${esc(x.name)}</b> · ${esc(t('src.why.calc'))}</li>`).join('')}</ul>` : '';
  const mcode = L.queries.filter(q => q.table && q.expr).map(q => `<details class="mcode"><summary>${esc(queryLabel(L, q))} · ${esc(t('src.showM'))}</summary><pre class="dax">${esc(q.expr)}</pre></details>`).join('');
  return `<p class="muted">${esc(t('src.lead', { n: L.sources.length }))}</p>
    ${L.sources.length ? `<div class="tablewrap"><table class="dtable"><thead><tr><th>${esc(t('src.th.type'))}</th><th>${esc(t('src.th.loc'))}</th><th>${esc(t('src.th.tables'))}</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
    ${L.sources.some(s => SQL_SRC.test(s.type || '')) ? `<p class="muted fs13">${esc(t('src.sh'))} <a href="https://sorgu-haritasi.ysfdurak.com/" target="_blank" rel="noopener">${esc(t('src.shLink'))} ↗</a></p>` : ''}
    ${params}${otherHtml}${mcode ? `<div class="mcodes">${mcode}</div>` : ''}`;
}
// Veritabanı kaynağı varsa kardeş araç Sorgu Haritası'na bağlantı: SQL tarafındaki soy (yordam, görünüm, dbt) oradadır
const SQL_SRC = /^(sql|oracle|postgresql|mysql|snowflake|bigquery|databricks|odbc|oledb)$/i;

/* ---------------------------------------------------------------- Tablolar ve ilişkiler */

export function warningText(t, R, w) {
  return t('w.rel.' + w.code, { rel: relText(R.relationships[w.rel]) });
}

export function modelHtml(t, R, L) {
  R = redactedView(R);
  const layout = relationshipLayout(R), rels = relRows(t, R);
  const labels = { title: t('mdl.diagram'), cols: (c, m) => t('mdl.cols', { c, m }) };
  let diagram;
  if (!rels.length) diagram = `<p class="muted">${esc(t('mdl.noRel'))}</p>`;
  else if (!layout) diagram = `<p class="muted">${esc(t('mdl.tooMany', { n: R.tables.filter(x => !x.system).length }))}</p>`;
  else diagram = `<div class="diagramwrap">${relationshipSvg(layout, labels, { link: true })}</div><p class="muted fs13 m0" id="dgHint" hidden>${esc(t('mdl.scroll'))}</p><p class="muted fs13">${esc(t('mdl.legend'))}</p>`;
  // Diyagram çizilemediğinde söz verilen liste; çizildiğinde de ekran okuyucu ve aramak isteyen için aynı tablo kapalı durur
  const relTable = !rels.length ? '' : (h => (layout ? `<details class="mcode"><summary>${esc(t('mdl.relList', { n: rels.length }))}</summary>${h}</details>` : `<h3>${esc(t('hd.rels'))}</h3>${h}`))(
    `<div class="tablewrap"><table class="dtable" id="relList"><thead><tr>${['rel', 'card', 'filter', 'state'].map(k => `<th>${esc(t('hd.th.' + k))}</th>`).join('')}</tr></thead><tbody>${rels.map(r => `<tr><td class="wrap">${esc(r.text)}</td><td>${esc(r.card)}</td><td>${esc(r.filter)}</td><td>${esc(r.state)}</td></tr>`).join('')}</tbody></table></div>`);
  const ws = relWarnLines(t, R), bl = brokenLines(t, R);
  const warn = ws.length || bl.length ? `<ul class="warnlist">${bl.map(w => `<li data-kind="broken">${esc(w)}</li>`).join('')}${ws.map(w => `<li data-kind="${esc(w.code)}">${esc(w.text)}</li>`).join('')}</ul>` : `<p class="muted">${esc(t('mdl.ok'))}</p>`;
  const rows = R.tables.filter(x => !x.system).map(x => {
    const n = tableCounts(R, x), tags = [x.calculated ? t('mdl.calc') : '', x.hidden ? t('mdl.hidden') : '', ...tableModes(t, x), n.reportMeasures ? '+ ' + t('doc.reportMeasures', { n: n.reportMeasures }) : ''].filter(Boolean);
    return `<tr id="dt-${esc(x.id)}"><td><button class="jump" type="button" data-lin="table:${esc(x.id)}">${esc(x.name)}</button>${tags.length ? ` <span class="tag">${esc(tags.join(' · '))}</span>` : ''}</td><td class="num">${n.columns}</td><td class="num">${n.measures}</td><td>${esc(x.description || '')}</td></tr>`;
  }).join('');
  return `<h3>${esc(t('mdl.diagram'))}</h3>${diagram}${relTable}
    <h3>${esc(t('mdl.warn'))}</h3>${warn}
    <h3>${esc(t('mdl.tables'))}</h3><div class="tablewrap"><table class="dtable"><thead><tr><th>${esc(t('kind.table'))}</th><th class="num">${esc(t('tab.column'))}</th><th class="num">${esc(t('tab.measure'))}</th><th>${esc(t('ms.byAuthor'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---------------------------------------------------------------- Model sağlığı */

const HEALTH_CAP = 50;
export const mbText = (t, b) => { const v = b / 1048576, s = v >= 10 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(1) : v.toFixed(2); return (t('doc.tab.health') === 'Sağlık' ? s.replace('.', ',') : s) + ' MB'; };
/** Bulgunun ekrandaki satırları; ekran, MCP ve test aynı metni kullanır. */
export function healthItems(t, f) {
  if (f.code === 'privacyOff') return [t('hl.privacyOff.one')];
  const gorsel = new Set(['offPage', 'noData', 'emptyVisual', 'cutVisual', 'crowdedVisual', 'slicerSearch', 'lowContrast', 'hiddenData']);
  if (f.code === 'autoDate') return [t('hl.autoDate.one', { n: f.n })];
  if (f.custom) return f.items;
  return f.items.map(x => (typeof x === 'string' ? x : f.code === 'relType' ? t('hl.relType.item', { rel: x.rel, from: t('ty.' + x.from), to: t('ty.' + x.to) })
    : x.why ? t(`hl.${f.code}.${x.why}`, { ...x, name: x.title || t('hl.button'), act: x.type ? t('hl.act.' + x.type) : '' })
    : !gorsel.has(f.code) ? t(`hl.${f.code}.item`, typeof x.n === 'number' && x.n > 999 ? { ...x, n: x.n.toLocaleString(t('doc.tab.health') === 'Sağlık' ? 'tr-TR' : 'en-US') } : x)
    : t(f.code === 'cutVisual' || f.code === 'crowdedVisual' || f.code === 'lowContrast' ? `hl.${f.code}.item` : 'hl.offPage.item', { page: x.page, pct: x.pct, n: x.n, r: x.r, c: x.c, name: x.title ? `${x.title} (${visualName(t, x.type)})` : visualName(t, x.type) })));
}
export function sizeLine(t, z) {
  const p = z.removable / z.total * 100, tr = t('doc.tab.health') === 'Sağlık', n = p > 0 && p < 1 ? '<1' : String(Math.round(p));
  return t('hl.sizeLead', { total: mbText(t, z.total), n: z.removableN, rem: mbText(t, z.removable), p: tr ? '%' + n : n + '%' }) + (z.auto ? ' ' + t('hl.sizeAuto', { a: mbText(t, z.auto) }) : '');
}
/** Bulgu satırında öğenin adı: ölçüde ad, sütunda Tablo[Sütun] (health.js ile aynı) */
const healthName = n => (n.kind === 'column' ? `${n.table}[${n.name}]` : n.name);
/** Formül; bulgunun gösterdiği parça boyanır. Boşluk farkı önemsizdir. p: "a && b", "a, b" ya da tek parça */
export function proofHtml(expr, p) {
  const s = String(expr || '').replace(/^\n+|\s+$/g, ''), at = [], low = []; for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) { at.push(i); low.push(s[i].toLowerCase()); }
  const L = low.join(''), on = []; if (L.length !== at.length) return esc(s); // küçük harfe çevrilince uzayan harf (İ): boyama kayar
  const parts = String(p || '').split(/ (?:&&|\|\||→|≠) |, (?=['"\p{L}_[(])/u).map(x => x.replace(/…/g, '').replace(/\s+/g, '').toLowerCase()).filter(x => x.length > 2);
  let from = 0; parts.forEach(x => { let k = L.indexOf(x, from); if (k < 0) k = L.indexOf(x); if (k >= 0) { on.push([at[k], at[k + x.length - 1] + 1]); from = k + x.length; } });
  on.sort((a, b) => a[0] - b[0]); let out = '', i = 0; for (const [b, e] of on) { if (b < i) continue; out += esc(s.slice(i, b)) + '<mark>' + esc(s.slice(b, e)) + '</mark>'; i = e; } return out + esc(s.slice(i));
}
/** live: Power BI Desktop penceresindeki durum ({ ask, busy, undo, undoKind, msg, err }); tarayıcıda yoktur, düğme çıkmaz. */
/** set: ekip ayarlarının ekrandaki durumu ({ ask, open, dirty, names, msg, err, host }). Yoksa (test, belge) düğmeler çıkmaz. */
export function healthHtml(t, R, live = null, set = null) {
  const { found, accepted, stale, skipped } = checkedHealth(R), z = modelSize(R), fixes = live && !notFullyRead(R) ? proposeFixes(R, found) : [];
  const kural = R.settings ? R.settings.rules.length : 0, q = String((set && set.q) || '').trim().toLocaleLowerCase('tr'), bul = x => String(x).toLocaleLowerCase('tr').includes(q);
  const toplam = (R.hasModel ? HEALTH_RULES.length : REPORT_ONLY.size) + kural;
  const fixBox = f => {
    const list = fixes.filter(x => x.code === f.code); if (!live || !FIXABLE.includes(f.code)) return '';
    const rest = new Set(f.nodes).size - list.length, partial = f.code === 'divide' && rest > 0 ? `<p class="muted fs13">${esc(t('fix.partial', { n: rest }))}</p>` : '';
    if (!list.length) return partial;
    if (live.ask !== f.code) return `<div class="btns"><button class="btn primary" type="button" data-fix="${esc(f.code)}" ${live.busy ? 'disabled' : ''}>${esc(t('fix.btn', { n: list.length }))}</button></div>${partial}`;
    return `<div class="impact part" id="fixAsk"><b>${esc(t('fix.askTitle', { n: list.length }))}</b><span>${esc(t('fix.askText'))}</span><ul class="warnlist fixlist">${list.map(x => `<li>${esc(fixText(t, x))}</li>`).join('')}</ul>
      <div class="btns two"><button class="btn primary" type="button" id="fixYes" data-code="${esc(f.code)}">${esc(t('fix.yes'))}</button><button class="btn" type="button" id="fixNo">${esc(t('live.no'))}</button></div></div>${partial}`;
  };
  const why = (f, i) => `<form class="okform" id="okForm" data-code="${esc(f.code)}" data-i="${i}"><label>${esc(t('set.reason'))}<input id="okReason" type="text" maxlength="300" autocomplete="off"></label><label>${esc(t('set.until'))}<input id="okUntil" type="date"></label>
      <div class="btns"><button class="btn primary" type="submit">${esc(t('set.ok'))}</button><button class="btn" type="button" id="okNo">${esc(t('set.no'))}</button></div></form>`;
  const fxOf = (f, i) => { const k = f.at && f.at.length === f.items.length ? f.at[i] : f.items.length === f.nodes.length ? f.nodes[i] : null, n = k == null ? null : R.nodes[k]; return n && n.expr && String(n.expr).trim() ? n : null; };
  const fx = (f, x, i) => { const n = fxOf(f, i); return !n ? '' : ` <button class="okbtn" type="button" data-fx="${n.id}" data-p="${esc(String(x).startsWith(healthName(n) + ': ') ? String(x).slice(healthName(n).length + 2) : '')}" aria-expanded="false" aria-label="${esc(t('hl.fx') + ': ' + healthName(n))}">${esc(t('hl.fx'))}</button>`; };
  const satir = (f, x, i) => (!set ? `<li>${esc(x)}</li>` : `<li>${esc(x)}${fx(f, x, i)} <button class="okbtn" type="button" data-ok="${esc(f.code)}" data-i="${i}" aria-label="${esc(t('set.btn') + ': ' + x)}">${esc(t('set.btn'))}</button>${set.ask === f.code + '|' + i ? why(f, i) : ''}</li>`);
  const card = f => {
    const hepsi = healthItems(t, f).map((x, i) => [x, i]), list = q && !bul(ruleTitle(t, f)) ? hepsi.filter(([x]) => bul(x)) : hepsi, shown = list.slice(0, HEALTH_CAP); if (q && !list.length) return '';
    return `<details class="mcode hrule" data-rule="${esc(f.code)}"${(q && list.length < 40) || (live && live.ask === f.code) || (set && set.open === f.code) ? ' open' : ''}><summary><b>${esc(ruleTitle(t, f))}</b> <span class="tag">${esc(q ? list.length : f.n)}</span></summary>
      ${ruleWhy(t, f) ? `<p class="fs135">${esc(ruleWhy(t, f))}</p>` : ''}<ul class="warnlist">${shown.map(([x, i]) => satir(f, x, i)).join('')}</ul>${list.length > shown.length ? `<p class="muted fs13">${esc(t('hl.more', { n: list.length - shown.length }))}</p>` : ''}${fixBox(f)}</details>`;
  };
  // Kabul edilenler kaybolmaz: nedeniyle burada durur, buradan geri alınır
  const adOf = a => { const h = accepted.find(k => k.by === a); return h ? ruleTitle(t, h.f) : a.rule; }, byler = [...new Set(accepted.map(k => k.by))];
  const done = byler.length ? `<details class="mcode hrule" id="setDone"${set && set.open === 'done' ? ' open' : ''}><summary><b>${esc(t('set.done', { n: accepted.length }))}</b></summary><ul class="warnlist">${byler.slice(0, 200).map(a => { const it = accepted.filter(k => k.by === a), ad = [...new Set(it.map(k => healthItems(t, k.f)[k.i]))]; return `<li>${esc(adOf(a))}: ${esc(listNames(t, ad, 3))}${a.reason ? ` <span class="muted">· ${esc(a.reason)}</span>` : ''}${a.until ? ` <span class="muted">· ${esc(t('set.untilShow', { until: a.until }))}</span>` : ''}${set && a.rule ? ` <button class="okbtn" type="button" data-okundo="${esc(R.settings.accepted.indexOf(a))}" aria-label="${esc(t('set.undo') + ': ' + ad[0])}">${esc(t('set.undo'))}</button>` : ''}</li>`; }).join('')}</ul></details>` : '';
  const bos = stale.length ? `<ul class="warnlist" id="setStale">${stale.slice(0, 50).map(a => `<li>${esc(t('set.' + a.why, a))}${set ? ` <button class="okbtn" type="button" data-okundo="${esc(R.settings.accepted.findIndex(b => b.rule === a.rule && b.item === a.item && b.until === a.until && b.model === a.model))}">${esc(t('set.remove'))}</button>` : ''}</li>`).join('')}</ul>` : '';
  const tam = skipped.filter(k => k.code !== 'partial'), yari = skipped.length - tam.length;
  const atla = (tam.length ? `<details class="mcode hrule" id="bpaSkip"><summary><b>${esc(t('bpa.skipped', { n: tam.length }))}</b></summary><ul class="warnlist">${tam.slice(0, 200).map(k => `<li>${esc(k.title)}: ${esc(skipText(t, k))}</li>`).join('')}</ul></details>` : '') + (yari ? `<p class="muted fs13" id="bpaPart">${esc(t('bpa.partials', { n: yari }))}</p>` : '');
  const team = !set ? '' : `<h3>${esc(t('set.h'))}</h3><p class="muted">${esc(t('set.lead'))} <a href="https://github.com/ysfdurak/measure-sieve/blob/main/docs/EKIP_AYARLARI.md" target="_blank" rel="noopener">${esc(t('set.help'))}</a></p>
    ${done}${bos}${atla}${set.names.length ? `<p class="muted fs13">${esc(t('set.from', { names: set.names.join(', ') }))}</p>` : ''}${set.dirty ? `<p class="fs135" id="setDirty">${esc(t('set.dirty', { n: set.dirty }))}</p>` : ''}
    <div id="setMsg" role="status">${set.err ? `<div class="impact warn"><b>${esc(set.err)}</b></div>` : set.msg ? `<div class="impact"><b>${esc(set.msg)}</b></div>` : ''}</div>
    <div class="btns">${set.host ? `<button class="btn${set.dirty ? ' primary' : ''}" type="button" id="setSave" ${live && live.busy ? 'disabled' : ''}>${esc(t('set.save'))}</button>` : ''}<button class="btn${set.dirty && !set.host ? ' primary' : ''}" type="button" id="setDown">${esc(t('set.down'))}</button><button class="btn" type="button" id="setLoad">${esc(t('set.load'))}</button></div>${R.hasModel ? `<label class="check" id="msBox"><input type="checkbox" id="msRules" ${set.ms ? 'checked' : ''}> <span>${esc(t('set.ms'))}</span></label>` : ''}`;
  const konu = ['custom', ...HEALTH_GROUPS, 'bpa'].map(g => [g, found.filter(f => f.group === g)]).filter(([, fs]) => fs.length);
  const groups = konu.map(([g, fs]) => { const h = fs.map(card).join(''); return h ? `<h3 id="hg-${g}" tabindex="-1">${esc(t('hl.g.' + g))}</h3>${h}` : ''; }).join('') || (q ? `<p class="muted" role="status">${esc(t('hl.findNone'))}</p>` : '');
  // Büyük modelde yüzlerce satır olur: konu özeti ve arama
  const bar = !set || found.length < 2 ? '' : `<div class="hbar"><nav aria-label="${esc(t('hl.jump'))}">${konu.map(([g, fs]) => `<button class="okbtn" type="button" data-hg="${g}">${esc(t('hl.g.' + g))} <b>${fs.reduce((a, f) => a + f.n, 0)}</b></button>`).join('')}</nav><label class="hfind"><span class="vh">${esc(t('hl.find'))}</span><input type="search" id="hFind" autocomplete="off" placeholder="${esc(t('hl.find'))}" value="${esc(set.q || '')}"></label></div>`;
  const size = !z ? `<p class="muted">${esc(t('hl.sizeNone'))}</p>` : `<p>${esc(sizeLine(t, z))}</p>
    <div class="tablewrap"><table class="dtable"><thead><tr><th>${esc(t('tab.column'))}</th><th class="num">${esc(t('hl.th.size'))}</th><th>${esc(t('hl.th.state'))}</th></tr></thead><tbody>${z.top.map(i => R.nodes[i]).map(n => `<tr><td>${esc(nodeText(n))}</td><td class="num">${esc(mbText(t, n.size))}</td><td>${esc(t('st.' + n.status))}</td></tr>`).join('')}</tbody></table></div><p class="muted fs13">${esc(t('hl.sizeNote'))}</p>`;
  const undo = live && live.undo && live.undoKind === 'duzelt' ? `<div class="btns"><button class="btn" type="button" id="fixUndo" ${live.busy ? 'disabled' : ''}>${esc(t('fix.undo', { n: live.undo }))}</button></div>` : '';
  const msg = !live ? '' : live.err ? `<div class="impact warn" role="alert"><b>${esc(live.err)}</b></div>` : live.msg ? `<div class="impact" role="status"><b>${esc(live.msg)}</b></div>` : '';
  return `${msg}${undo}<p class="muted">${esc(found.length ? t('hl.lead', { n: found.length, r: toplam }) : t('hl.clean', { r: toplam }))}${set ? ` <a href="https://measure-sieve.ysfdurak.com/${t('doc.tab.health') === 'Sağlık' ? 'kurallar' : 'rules'}" target="_blank" rel="noopener">${esc(t('hl.rules'))}</a>` : ''}</p>${bar}${groups}${team}<h3>${esc(t('hl.size'))}</h3>${size}`;
}

/* ---------------------------------------------------------------- Düzenle (yalnız Desktop penceresi) */

const liveMsg = (t, live) => (live.err ? `<div class="impact warn" role="alert"><b>${esc(live.err)}</b></div>` : live.msg ? `<div class="impact" role="status"><b>${esc(live.msg)}</b></div>` : '')
  + (live.undo && live.undoKind === 'duzelt' ? `<div class="btns"><button class="btn" type="button" id="fixUndo" ${live.busy ? 'disabled' : ''}>${esc(t('ed.undo', { n: live.undo }))}</button></div>` : '');
/** Yapılacakların tamamı ve onay düğmeleri. Odak "Vazgeç"te başlar. */
const planBox = (t, live, kind, edits) => `<div class="impact part" id="edAsk"><b>${esc(t('fix.askTitle', { n: edits.length }))}</b><span>${esc(t('fix.askText'))}</span><ul class="warnlist fixlist">${edits.slice(0, 200).map(x => `<li>${esc(editText(t, x))}</li>`).join('')}</ul>${edits.length > 200 ? `<p class="muted fs13">${esc(t('hl.more', { n: edits.length - 200 }))}</p>` : ''}
  <div class="btns two"><button class="btn primary" type="button" id="edYes" data-kind="${esc(kind)}" ${live.busy ? 'disabled' : ''}>${esc(t('fix.yes'))}</button><button class="btn" type="button" id="edNo">${esc(t('live.no'))}</button></div></div>`;
/** Bekleyen işin değişiklikleri; düğme de ekran da aynı işlevi çağırır, gösterilenden başkası gönderilmez. */
export function pendingEdits(R, ed) {
  if (!ed || !ed.ask) return { edits: [], blocked: null };
  if (ed.ask === 'ren') return renamePlan(R, ed.id, ed.name);
  if (ed.ask === 'prop') return { edits: propPlan(R, [...ed.sel], ed), blocked: null };
  const p = mergePlans(R)[+ed.ask.slice(1)]; return { edits: p ? p.edits : [], blocked: null };
}
/** Dosyadan açılan modelde (PBIP, PBIT, model.bim): ölçünün adı model ve raporda birlikte değişir, sonuç yeni bir kopyadır */
export function renameCopyHtml(t, R, c, ed) {
  const all = editable(R); if (!all.length) return `<p class="muted">${esc(t('ed.empty'))}</p>`; const n = ed.id == null ? null : R.nodes[ed.id], dis = c.busy ? 'disabled' : '';
  const box = c.block ? `<div class="impact warn" role="alert"><b>${esc(t('ed.cannot'))}</b><span>${esc(t('rc.b.' + c.block.code, { list: c.block.names.slice(0, 5).join(', ') }))}</span></div>`
    : c.err ? `<div class="impact warn" role="alert"><b>${esc(t('c.err', { why: c.err }))}</b></div>`
      : c.problems ? `<div class="impact warn" role="alert"><b>${esc(t('rc.fail'))}</b><ul class="warnlist">${c.problems.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
        : c.url ? `<div class="impact" role="status"><b>${esc(t('rc.ok', { eski: c.from, yeni: c.to }))}</b><span>${esc(t('rc.places', { m: c.places.model, r: c.places.report, g: c.uses }))}</span></div><button class="btn primary" type="button" id="rcSave">${esc(t('c.download', { name: c.name }))}</button><div class="copied" role="status">${esc(c.saveMsg || '')}</div><p class="muted fs125">${esc(t('rc.note'))}</p>` : '';
  return `<h3>${esc(t('ed.ren'))}</h3><p class="muted fs13">${esc(t('rc.text'))}</p>
    <div class="edform"><label>${esc(t('ed.measure'))}<select id="edId" ${dis}><option value="">${esc(t('ed.pick'))}</option>${all.map(x => `<option value="${esc(x.id)}" ${ed.id === x.id ? 'selected' : ''}>${esc(x.name)} · ${esc(x.table)}</option>`).join('')}</select></label>
    <label>${esc(t('ed.newName'))}<input id="edName" type="text" maxlength="100" autocomplete="off" value="${esc(ed.name)}" ${dis}></label><button class="btn primary" type="button" id="rcGo" ${dis}>${esc(t(c.busy ? 'c.busy' : 'rc.go'))}</button></div>
    ${n ? `<p class="muted fs13" id="rcUse">${esc(t('rc.use', { g: n.usages.length, f: n.usedBy.size }))}</p>` : ''}${box}`;
}
export function editHtml(t, R, live, ed) {
  const all = editable(R), stop = notFullyRead(R); if (stop) return liveMsg(t, live) + `<p class="muted">${esc(t('ed.unread'))}</p>`;
  if (!all.length) return `<p class="muted">${esc(t('ed.empty'))}</p>`;
  const p = pendingEdits(R, ed), dis = live.busy ? 'disabled' : '', no = b => `<div class="impact warn" role="alert"><b>${esc(t('ed.cannot'))}</b><span>${esc(blockText(t, b))}</span></div>`;
  const boxOf = k => (ed.ask !== k ? '' : p.blocked ? no(p.blocked) : p.edits.length ? planBox(t, live, k, p.edits) : `<p class="muted" role="status">${esc(t('ed.nothing'))}</p>`);
  const ren = `<h3>${esc(t('ed.ren'))}</h3><p class="muted fs13">${esc(t('ed.renText'))}</p>
    <div class="edform"><label>${esc(t('ed.measure'))}<select id="edId" ${dis}><option value="">${esc(t('ed.pick'))}</option>${all.map(n => `<option value="${esc(n.id)}" ${ed.id === n.id ? 'selected' : ''}>${esc(n.name)} · ${esc(n.table)}</option>`).join('')}</select></label>
    <label>${esc(t('ed.newName'))}<input id="edName" type="text" maxlength="100" autocomplete="off" value="${esc(ed.name)}" ${dis}></label><button class="btn" type="button" id="edRen" ${dis}>${esc(t('ed.preview'))}</button></div>${boxOf('ren')}`;
  const q = foldName(ed.q), list = all.filter(n => !q || [n.name, n.table, n.folder].some(x => foldName(x).includes(q))), shown = list.slice(0, 300);
  const prop = `<h3>${esc(t('ed.prop'))}</h3><p class="muted fs13">${esc(t('ed.propText'))}</p>
    <div class="edform"><label>${esc(t('ed.folder'))}<input id="edFolder" type="text" value="${esc(ed.folder)}" ${dis}></label><label>${esc(t('ed.format'))}<input id="edFormat" type="text" list="edFormats" value="${esc(ed.format)}" ${dis}></label><datalist id="edFormats"><option value="#,0"><option value="#,0.00"><option value="0.0%"><option value="0.00%"></datalist>
    <label>${esc(t('ed.desc'))}<input id="edDesc" type="text" value="${esc(ed.description)}" ${dis}></label><label>${esc(t('ed.vis'))}<select id="edHidden" ${dis}>${[['', 'ed.keep'], ['true', 'ed.hide'], ['false', 'ed.show']].map(([v, k]) => `<option value="${v}" ${ed.hidden === v ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}</select></label></div>
    <div class="listhead"><input class="search" id="edSearch" type="search" value="${esc(ed.q)}" placeholder="${esc(t('ed.search'))}" aria-label="${esc(t('ed.search'))}"><button class="btn" type="button" id="edAll" ${dis}>${esc(t('ed.all', { n: list.length }))}</button><button class="btn" type="button" id="edClear" ${dis}>${esc(t('ed.clear'))}</button></div>
    <ul class="edlist">${shown.map(n => `<li><label><input type="checkbox" data-edsel="${esc(n.id)}" ${ed.sel.has(n.id) ? 'checked' : ''} ${dis}> <b>${esc(n.name)}</b> <span class="muted fs13">${esc([n.table, n.folder, n.format, n.hidden ? t('ed.isHidden') : ''].filter(Boolean).join(' · '))}</span></label></li>`).join('')}</ul>${list.length > shown.length ? `<p class="muted fs13">${esc(t('hl.more', { n: list.length - shown.length }))}</p>` : ''}
    <div class="btns"><button class="btn" type="button" id="edProp" ${dis}>${esc(t('ed.previewN', { n: ed.sel.size }))}</button></div>${boxOf('prop')}`;
  const M = mergePlans(R), dup = `<h3>${esc(t('ed.dup'))}</h3><p class="muted fs13">${esc(t(M.length ? 'ed.dupText' : 'ed.dupNone'))}</p>${M.map((g, i) => `<div class="edgroup"><p class="m0"><b>${esc(g.keep.name)}</b> = ${esc([...g.drop, ...g.skip.map(s => s.node)].map(n => n.name).join(', '))}</p>${g.skip.map(s => `<p class="muted fs13 m0">${esc(t('ed.skip', { ad: s.node.name }))} ${esc(blockText(t, s.why))}</p>`).join('')}${g.edits.length && ed.ask !== 'm' + i ? `<div class="btns"><button class="btn" type="button" data-edmerge="${i}" ${dis}>${esc(t('ed.merge', { ad: g.keep.name }))}</button></div>` : ''}${boxOf('m' + i)}</div>`).join('')}`;
  return `${liveMsg(t, live)}${dup}${ren}${prop}`;
}

/* ---------------------------------------------------------------- Measure açıklamaları */

export function measuresHtml(t, R, L, EX, ds) {
  R = redactedView(R);
  const all = R.nodes.filter(n => n.kind === 'measure' && n.origin !== 'reportOnly').sort((a, b) => (a.table || '').localeCompare(b.table || '') || a.name.localeCompare(b.name));
  const author = [...EX.values()].filter(x => x.by === 'author').length, rule = EX.size - author;
  const q = foldName(ds.q || '');
  const missing = all.filter(n => !EX.get(n.id)).length;
  const list = all.filter(n => (!ds.noExp || !EX.get(n.id)) && (!q || [n.name, n.table, (EX.get(n.id) || {}).text].some(x => foldName(x).includes(q))));
  const items = list.slice(0, 300).map(n => {
    const e = EX.get(n.id);
    return `<li class="mrow">
      <div class="mhead"><b>${esc(n.name)}</b><span class="muted fs13">${esc(n.table || '')}</span><span class="pill" data-s="${esc(n.status)}">${esc(t('st.' + n.status))}</span></div>
      ${e ? `<p class="mexp"><span class="by ${esc(e.by)}">${esc(t(e.by === 'author' ? 'ms.byAuthor' : 'ms.byRule'))}</span>${esc(e.text)}</p>` : `<p class="mexp muted">${esc(t('ms.none'))}</p>`}
      ${measureMoreLines(t, n).map(x => `<p class="fs13 m0">${esc(x)}</p>`).join('')}
      <p class="muted fs13 m0">${esc(t('ms.where'))}: ${esc(usageLine(t, R, L, n) || t('ms.nowhere'))}</p>
      ${n.unresolved.length ? `<p class="warnline fs13 m0">${esc(t('brk.one', { refs: n.unresolved.join(', ') }))}</p>` : ''}
      <details><summary>${esc(t('d.formula'))}</summary><pre class="dax">${esc(n.expr || '')}</pre></details>
      <div class="btns sm">${n.expr && n.kind === 'measure' ? `<button class="btn" type="button" data-step="${esc(n.id)}" aria-expanded="${ds.step === n.id}">${esc(t('dbg.btn'))}</button>` : ''}<button class="btn" type="button" data-lin="node:${esc(n.id)}">${esc(t('ms.toLineage'))}</button><button class="btn" type="button" data-toclean="n:${esc(n.id)}">${esc(t('ms.toClean'))}</button></div>${ds.step === n.id ? stepBox(t, R, n, ds) : ''}
    </li>`;
  }).join('');
  const sina = R.settings && R.settings.tests && R.settings.tests.length ? `<div class="stepbox"><p class="fs135 m0">${esc(t('tst.lead', { n: R.settings.tests.length }))}</p><div class="btns sm"><button class="btn primary" type="button" id="testCopy">${esc(t('tst.copy'))}</button>${ds.live ? `<button class="btn primary" type="button" id="testRun" ${ds.live.busy ? 'disabled' : ''}>${esc(t('tst.run'))}</button>` : ''}</div><p class="fs13 m0" id="testMsg" role="status">${ds.tests ? esc(ds.tests.msg) : ''}</p>${ds.tests && ds.tests.rows ? `<div class="tablewrap"><table class="dtable" id="testTable"><thead><tr>${['name', 'expect', 'found', 'state'].map(k => `<th>${esc(t('tst.' + k))}</th>`).join('')}</tr></thead><tbody>${ds.tests.rows.map(r => `<tr><td>${esc(r[0])}</td><td class="num">${esc(runVal(t, r[1]))}</td><td class="num">${esc(runVal(t, r[2]))}</td><td>${esc(r[4])}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>` : '';
  return `<p class="muted">${esc(t('ms.lead', { a: EX.size, n: all.length, au: author, ru: rule }))}</p>${sina}
    <div class="listhead"><input class="search" id="msSearch" type="search" value="${esc(ds.q || '')}" placeholder="${esc(t('ms.filter'))}" aria-label="${esc(t('ms.filter'))}">
    ${missing ? `<label class="check"><input type="checkbox" id="msNoExp" ${ds.noExp ? 'checked' : ''}> ${esc(t('ms.noExp', { n: missing }))}</label>` : ''}</div>
    <ul class="mlist">${items || `<li class="empty">${esc(t('empty'))}</li>`}</ul>${list.length > 300 ? `<p class="muted fs13">+${list.length - 300}</p>` : ''}`;
}

const runVal = (t, v) => (v === null || v === undefined || v === '' ? t('dbg.blank') : typeof v === 'number' ? (+v.toPrecision(12)).toLocaleString(t('doc.tab.health') === 'Sağlık' ? 'tr-TR' : 'en-US', { maximumFractionDigits: 6 }) : typeof v === 'string' ? v.replace(/T00:00:00$/, '') : String(v));
/** Adım adım sına. Tarayıcıda hazır DAX sorgusu verir; Power BI penceresinde (ds.live) sorguyu açık raporda çalıştırır ve değerleri gösterir. */
function stepBox(t, R, n, ds) {
  const o = ds.run && ds.run.id === n.id ? ds.run : {}, cell = o.cell || [], list = breakdowns(R, n.id), cols = list[ds.stepBy || 0] || [], q = stepQuery(R, n.id, t, cols, { deep: o.deep ? 3 : 0, filters: cell, skip: o.skip ? new Set(o.skip.map(b => b.no)) : null }), canli = !!ds.live, mesgul = canli && ds.live.busy, roller = (R.roleDefs || []).map(r => r.name);
  const sure = o.times || [], v = o.total;
  const tablo = !v ? '' : `<div class="tablewrap"><table class="dtable" id="stepTable"><thead><tr><th>${esc(t('dbg.step'))}</th><th class="num">${esc(t('dbg.value'))}</th>${sure.length ? `<th class="num">${esc(t('dbg.ms'))}</th>` : ''}</tr></thead><tbody>${[{ name: t('dbg.result'), level: 0, kind: '' }, ...q.steps].map((s, i) => `<tr><td><span class="lv${Math.min(3, s.level)}">${i ? esc(s.name) : `<b>${esc(s.name)}</b>`}</span></td><td class="num">${esc(runVal(t, v[i]))}</td>${sure.length ? `<td class="num">${sure[i] == null ? '…' : esc(sure[i])}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  const by = !(o.by && o.by.length) ? '' : `<p class="fs135 m0">${esc(t('dbg.rowsLead'))}</p><div class="tablewrap"><table class="dtable" id="stepBy2"><thead><tr>${cols.map(c => `<th>${esc(nodeText(c))}</th>`).join('')}<th class="num">${esc(t('dbg.result'))}</th><th></th></tr></thead><tbody>${o.by.slice(0, 50).map((r, i) => `<tr>${cols.map((c, k) => `<td>${esc(runVal(t, r[k]))}</td>`).join('')}<td class="num">${esc(runVal(t, r[cols.length]))}</td><td><button class="okbtn" type="button" data-cell="${i}" ${mesgul ? 'disabled' : ''}>${esc(t('dbg.open'))}</button></td></tr>`).join('')}</tbody></table></div>${o.by.length > 50 ? `<p class="muted fs13 m0">${esc(t('dbg.first', { n: 50 }))}</p>` : ''}`;
  return `<div class="stepbox" id="stepBox"><p class="fs135 m0">${esc(t(canli ? 'dbg.leadLive' : q.steps.length ? 'dbg.lead' : 'dbg.simple'))}</p>
    ${cell.length ? `<p class="fs135 m0"><b>${esc(t('dbg.cell'))}</b> ${esc(cell.map(([c, x]) => `${nodeText(c)} = ${runVal(t, x)}`).join(', '))} <button class="okbtn" type="button" id="cellNo">${esc(t('dbg.cellNo'))}</button></p>` : ''}
    <div class="stepopts">${list.length > 1 && !cell.length ? `<label class="fs13">${esc(t('dbg.by'))} <select id="stepBy">${list.map((l, i) => `<option value="${i}"${i === (ds.stepBy || 0) ? ' selected' : ''}>${esc(l.map(nodeText).join(' + '))}</option>`).join('')}</select></label>` : ''}
    ${canli && roller.length ? `<label class="fs13">${esc(t('dbg.role'))} <select id="stepRole"><option value="">${esc(t('dbg.noRole'))}</option>${roller.map(r => `<option${o.role === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label><label class="fs13">${esc(t('dbg.user'))} <input id="stepUser" type="text" autocomplete="off" maxlength="200" value="${esc(o.user || '')}"></label>` : ''}
    <label class="check fs13"><input type="checkbox" id="stepDeep" ${o.deep ? 'checked' : ''}> ${esc(t('dbg.deep'))}</label></div>
    <div class="btns sm">${canli ? `<button class="btn primary" type="button" id="stepRun" data-id="${esc(n.id)}" ${mesgul ? 'disabled' : ''}>${esc(t(mesgul ? 'dbg.running' : 'dbg.run'))}</button>${v ? `<button class="btn" type="button" id="stepTime" data-id="${esc(n.id)}" ${mesgul ? 'disabled' : ''}>${esc(t('dbg.time'))}</button>` : ''}` : ''}<button class="btn${canli ? '' : ' primary'}" type="button" id="stepCopy" data-id="${esc(n.id)}">${esc(t('dbg.copy'))}</button></div><p class="fs13 m0" id="stepMsg" role="status">${o.err ? esc(t('dbg.err', { why: o.err })) : ''}</p>
    ${(o.says || []).length ? `<ul class="warnlist" id="stepSays">${o.says.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${tablo}${by}
    ${canli ? `<details><summary>${esc(t('dbg.query'))}</summary><pre class="dax" id="stepDax" tabindex="0">${esc(q.dax)}</pre></details>` : `<pre class="dax" id="stepDax" tabindex="0">${esc(q.dax)}</pre>`}</div>`;
}
/** Power BI penceresinde: görsellerin sorgu süresi, en yavaşı başta */
function timesBox(t, ds) {
  if (!ds.live) return ''; const o = ds.times || {}, l = [...(o.rows || [])].sort((a, b) => (b.ms || 0) - (a.ms || 0));
  return `<div class="stepbox" id="timesBox"><p class="fs135 m0">${esc(t('tim.lead'))}</p><div class="btns sm">${o.busy ? `<button class="btn" type="button" id="timesStop">${esc(t('tim.stop'))}</button>` : `<button class="btn primary" type="button" id="timesRun" ${ds.live.busy ? 'disabled' : ''}>${esc(t('tim.run'))}</button>`}</div><p class="fs13 m0" id="timesMsg" role="status">${o.n ? esc(t('tim.prog', { i: o.rows.length, n: o.n })) : ''}</p>
    ${l.length ? `<div class="tablewrap"><table class="dtable" id="timesTable"><thead><tr><th>${esc(t('tim.visual'))}</th><th>${esc(t('tim.measures'))}</th><th class="num">${esc(t('dbg.ms'))}</th></tr></thead><tbody>${l.slice(0, 40).map(x => `<tr><td>${esc(x.page)} › ${esc(visualLabelOf(t, x.visual))}</td><td>${esc(listNames(t, x.meas, 3) || '–')}</td><td class="num">${x.err ? esc(t('tim.err')) : esc(x.ms)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
}
const visualLabelOf = (t, v) => (v.title ? `${v.title} (${visualName(t, v.type)})` : visualName(t, v.type));

/* ---------------------------------------------------------------- Sayfalar */

export function pagesByReport(L) {
  const out = new Map();
  L.visuals.filter(v => v.type !== 'reportFilter').forEach(v => {
    const k = (v.report || '') + '\u0001' + v.page;
    if (!out.has(k)) out.set(k, { report: v.report, page: v.page, state: v.state, visuals: [] });
    out.get(k).visuals.push(v);
  });
  return [...out.values()];
}

export function pagesHtml(t, R, L, ds = {}) {
  const pages = pagesByReport(L), multi = new Set(pages.map(p => p.report)).size > 1;
  const nv = pages.reduce((a, p) => a + p.visuals.filter(v => v.type !== 'pageFilter').length, 0);
  return `<p class="muted">${esc(t('pg.lead', { p: pages.length, v: nv }))}</p>` + timesBox(t, ds) + pages.map(p => {
    const st = p.state && p.state !== 'normal' ? ` <span class="tag">${esc(t('pg.' + p.state))}</span>` : '';
    return `<section class="pagebox"><h3>${multi ? esc(p.report) + ' › ' : ''}${esc(p.page)}${st}</h3><ul class="plain">${p.visuals.map(v =>
      `<li><button class="jump" type="button" data-lin="visual:${esc(v.id)}">${esc(visualLabel(t, v))}</button> <span class="muted fs13">${esc(visualFields(t, R, v))}</span></li>`).join('')}</ul></section>`;
  }).join('');
}

export function docBodyHtml(t, R, L, EX, ds) {
  if (!R.hasModel) return R.hasReport ? healthHtml(t, R, null, ds.set || null) : '';
  switch (ds.tab) {
    case 'sources': return sourcesHtml(t, R, L);
    case 'model': return modelHtml(t, R, L);
    case 'health': return healthHtml(t, R, ds.live || null, ds.set || null);
    case 'measures': return measuresHtml(t, R, L, EX, ds);
    case 'pages': return pagesHtml(t, R, L, ds);
    case 'edit': return ds.live ? editHtml(t, ds.liveRes || R, ds.live, ds.edit) : ds.copy ? renameCopyHtml(t, R, ds.copy, ds.edit) : lineageHtml(t, R, L, ds);
    default: return lineageHtml(t, R, L, ds);
  }
}

/* ---------------------------------------------------------------- Temizle görünümünün metin parçaları */

/** Arama: ad, tablo ve formülde; İ, I, ı, i ayrımı yapılmaz ("SATIŞ" yazan "Satış"ı bulur). */
export function matches(x, q) { const k = foldName(q); return !k || [x.name, x.table, x.expr].some(v => foldName(v).includes(k)); }
/** Listede duran satırlar: durum süzgeci ve arama birlikte. "Adayları seç" de yalnız bunlara uygulanır. */
export const listed = (rows, filter, q) => rows.filter(x => (filter === 'all' || x.status === filter) && matches(x, q));
/** Elek haritası klavyede tek duraktır: yalnız ilk kare sekme sırasındadır, gerisine ok tuşlarıyla gidilir (mapStep). */
export function sieveHtml(list, keyOf, labelOf, stateOf) {
  return list.map((x, i) => { const l = `${labelOf(x)}: ${stateOf(x)}`; return `<button class="cell" type="button" tabindex="${i ? -1 : 0}" data-s="${esc(x.status)}" data-jump="${esc(keyOf(x))}" title="${esc(l)}" aria-label="${esc(l)}"></button>`; }).join('');
}
/** Ok tuşuyla gidilecek kare. n: kare sayısı, per: bir satırdaki kare. Başka tuşta -1. */
export function mapStep(key, i, n, per) {
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + per, ArrowUp: i - per, Home: 0, End: n - 1 }[key];
  return to == null ? -1 : to < 0 || to >= n ? i : to;
}
/** Devir belgesinde ve dosya adında geçen ad: birden çok model yüklüyse yalnız belgelenen modelin dosyası. */
export function docFileName(projects, pi, extractions) {
  const p = projects[pi], own = p && p.source && extractions.find(x => x.source === p.source.group);
  if (projects.length < 2 || !own) return extractions.map(x => x.label).join(', ');
  return own.models.length > 1 ? `${p.label} (${own.label})` : own.label;
}
/** Aynı adla ve aynı içerikle yeniden seçilen dosya ikinci bir model olmaz. */
export function sameExtraction(a, b) {
  const sig = x => JSON.stringify([x.models.map(m => m.model), x.reports.map(r => [r.name, r.pages, r.visuals, r.refs, r.ext])]);
  return a.label === b.label && sig(a) === sig(b);
}

/** Harita en çok max kare çizer; her durumdan payı kadar alır ki resim gerçek dağılımı göstersin (az olan durum da görünür). */
export function sampleByStatus(list, max, order) {
  if (list.length <= max) return list;
  return order.flatMap(s => { const g = list.filter(x => x.status === s); return g.slice(0, g.length ? Math.max(1, Math.floor(g.length * max / list.length)) : 0); });
}

/** "Tüm sonucu Excel için kopyala": her öğe bir satır. Formül gizli bilgiden arındırılmış hâliyle gider. */
export function resultTsv(t, R) {
  R = redactedView(R); const rows = [t('tsv.head')];
  R.items.forEach(n => rows.push([t('kind.' + n.kind), n.table, n.name, t('st.' + n.status), reasonText(t, n.reason), n.usages.length + n.usedBy.size + n.structural.length, n.expr].map(tsvCell).join('\t')));
  R.tableItems.forEach(x => rows.push([t('kind.table'), '', x.name, t('st.' + x.status), reasonText(t, x.reason), '', ''].map(tsvCell).join('\t')));
  return rows.join('\n');
}
/** Betik ve Power Query adımı çalıştırılacağı için maskelenmez; bir ad gizliye benzeyen değer taşıyorsa uyarı döner ('' = yok). */
export const scriptWarning = (t, sc) => (carriesSecret(sc.script) || carriesSecret(sc.powerQuery) ? t('script.secret') : '');

/** Kopyanın doğrulama sonucu. Sorun varsa indirme ikinci plana düşer ve hangi işaretin kaldırılacağı söylenir. */
export function cleanResultHtml(t, c) {
  const v = c.v, k = v.counts;
  const left = c.plan.skipped.length, title = !v.ok ? t('c.fail') : left ? t('c.partial', { r: c.plan.removed.length, s: left }) : t('c.ok');
  return `<div class="impact${esc(v.ok ? (left ? ' part' : '') : ' warn')}"><b>${esc(title)}</b>
        <span>${esc(t('c.counts', { mb: k.before.measure, ma: k.after.measure, cb: k.before.column, ca: k.after.column, tb: k.before.table, ta: k.after.table }))}</span>
        <ul class="checks">${v.checks.map(ch => `<li data-ok="${esc(ch.ok)}"><span aria-hidden="true">${ch.ok ? '✓' : '✗'}</span> ${esc(t('chk.' + ch.code, { n: ch.n }))}${ch.ok ? '' : ': ' + esc(listNames(t, ch.items, 4))}${ch.already && ch.already.length ? ` <small class="muted">(${esc(t('chk.already', { names: listNames(t, ch.already, 3) }))})</small>` : ''}</li>`).join('')}</ul></div>
        ${v.ok ? '' : `<p class="fs135">${esc(v.suspects.length ? t('c.failHelp', { names: listNames(t, v.suspects, 6) }) : t('c.failHelpAny'))}</p>`}
        ${c.url ? `<button class="btn${esc(v.ok ? ' primary' : '')}" type="button" id="saveClean">${esc(t(v.ok ? 'c.download' : 'c.downloadAnyway', { name: c.name }))}</button><div class="copied" role="status">${esc(c.saveMsg || '')}</div><p class="muted fs125">${esc(t('c.downloadNote'))}</p>` : ''}
        ${v.ok ? `<p class="muted fs13">${esc(t('c.next'))}</p>` : ''}`;
}
