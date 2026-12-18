// Measure Sieve · devir belgesi (Belgele modu)
// Markdown ve tek dosyalık, yazdırılabilir HTML üretir. DOM'a, ağa ya da dosya sistemine dokunmaz; web ve MCP aynı dosyayı kullanır.
// Güvenlik: modelden gelen her ad ve formül kaçışlanır. HTML'de betik yoktur ve sıkı bir CSP vardır
// (default-src 'none'); dosya açıldığında hiçbir şey çalışmaz, hiçbir yere bağlanmaz.

import { relationshipLayout, relationshipSvg, tableCounts, DIAGRAM_CSS } from './diagram.js';
import { docHead, sourceLabel, visualLabel, queryWhy, queryLabel, relRows, relWarnLines, reportMeasureText, measureMoreLines, visualFields, pagesByReport, tableModes, usageLine, brokenLines } from './docview.js';
import { noteText } from './i18n.js';
import { redactedView } from './redact.js';

const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Markdown metni: biçim karakterleri ve HTML kaçışlanır; tek satıra indirilir. */
const md = s => String(s == null ? '' : s).replace(/\r?\n+/g, ' ').replace(/([\\`*_{}[\]<>|#!~])/g, '\\$1');
const fence = code => { const n = Math.max(3, ...[...String(code).matchAll(/`+/g)].map(m => m[0].length + 1)); const f = '`'.repeat(n); return `${f}\n${code}\n${f}`; };

/** Belgenin içeriği: hem Markdown hem HTML aynı yapıdan üretilir (ikisi tutarlı kalsın). */
export function handoverModel(t, R, L, EX, meta) {
  R = redactedView(R);
  const tables = R.tables.filter(x => !x.system);
  const measures = R.nodes.filter(n => n.kind === 'measure' && n.origin === 'model');
  const tablesFed = s => [...new Set(s.queries.map(i => L.queries[i]).flatMap(q => (q.table ? [q.table] : L.queries.filter(x => x.table && x.refs.includes(q.name)).map(x => x.table))))];
  const unusedM = measures.filter(n => n.status === 'unused' || n.status === 'chain').length;
  const unusedC = R.nodes.filter(n => n.kind === 'column' && n.origin === 'model' && !(n.tableId != null && R.tables[n.tableId].system) && (n.status === 'unused' || n.status === 'chain')).length;
  const watch = relWarnLines(t, R).map(w => w.text);
  if (R.hasReport && (unusedM || unusedC)) watch.push(t('hd.unused', { m: unusedM, c: unusedC }));
  if (R.duplicates.length) watch.push(t('hd.dups', { list: R.duplicates.map(g => g.map(i => R.nodes[i].name).join(' = ')).join('; ') }));
  if (R.sameExpr.length) watch.push(t('hd.near', { list: R.sameExpr.map(g => g.map(i => R.nodes[i].name).join(' ~ ')).join('; ') }));
  (R.roleFindings || []).forEach(f => { const n = noteText(t, { code: 'role.' + f.code, args: { role: f.role, table: f.table || '', value: f.value || '' } }); watch.push(n.title + '. ' + n.text); });
  watch.push(...brokenLines(t, R));
  const byTable = new Map(); measures.forEach(n => { const k = n.table || ''; if (!byTable.has(k)) byTable.set(k, []); byTable.get(k).push(n); });
  return {
    meta, tables, measures, watch,
    summary: R.hasReport ? docHead(t, R, L, tables.length, measures.length)
      : t('doc.headNoReport', { t: tables.length, m: measures.length, r: reportMeasureText(t, R), s: L.sources.length }),
    sources: L.sources.map(s => ({ ...sourceLabel(t, s), tables: tablesFed(s) })),
    params: L.params,
    otherQueries: [...L.queries.filter(q => q.table && !q.allSourceIds.length).map(q => ({ table: queryLabel(L, q), why: queryWhy(t, q) })),
      ...tables.filter(x => x.calculated && !(x.queries || []).length).map(x => ({ table: x.name, why: t('src.why.calc') }))],
    tableRows: tables.map(x => ({ name: x.name, n: tableCounts(R, x), x })).map(({ name, n, x }) => ({ name, cols: n.columns, meas: n.measures,
      note: [x.calculated ? t('mdl.calc') : '', x.hidden ? t('mdl.hidden') : '', ...tableModes(t, x), n.reportMeasures ? '+ ' + t('doc.reportMeasures', { n: n.reportMeasures }) : '', x.description || ''].filter(Boolean).join(' · ') })),
    rels: relRows(t, R),
    fields: fieldTables(t, R, tables),
    measureGroups: [...byTable.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([table, list]) => ({ table, items: list.sort((a, b) => a.name.localeCompare(b.name)).map(n => {
      const e = EX.get(n.id);
      return { name: n.name, exp: e ? e.text : null, auto: !!(e && e.by === 'rule'), where: usageLine(t, R, L, n), status: t('st.' + n.status), broken: n.unresolved.length ? t('brk.one', { refs: n.unresolved.join(', ') }) : '', expr: n.expr || '', more: measureMoreLines(t, n), hidden: n.hidden, folder: n.folder };
    }) })),
    pages: pagesByReport(L).map(p => ({ title: p.page, state: p.state, report: p.report, visuals: p.visuals.map(v => ({ label: visualLabel(t, v), fields: visualFields(t, R, v) })) })),
    roles: roleRows(t, R),
    checklist: checklist(t, R, L, EX, measures),
    diagram: relationshipSvg(relationshipLayout(R), { title: t('mdl.diagram'), cols: (c, m) => t('mdl.cols', { c, m }) })
  };
}

/** Her tablonun sütunları ve DAX'la hesaplanan her şeyi: hesaplanmış tablo, hesaplanmış sütun, hesaplama grubu öğeleri. */
function fieldTables(t, R, tables) {
  return tables.map(x => ({
    name: x.name, expr: x.calculated ? String(x.expr || '').trim() : '',
    cols: x.nodes.map(i => R.nodes[i]).filter(n => n.kind === 'column').map(n => ({
      name: n.name, type: n.dataType ? (t('ty.' + n.dataType) === 'ty.' + n.dataType ? n.dataType : t('ty.' + n.dataType)) : '', status: t('st.' + n.status), expr: n.calculated ? n.expr || '' : '',
      note: [n.calculated ? t('mdl.calc') : '', n.hidden ? t('mdl.hidden') : '', n.sortByName ? t('hd.sortBy', { c: n.sortByName }) : '', n.description].filter(Boolean).join(' · ') })),
    items: (x.calcItems || []).map(c => ({ name: c.name, expr: String(c.dax != null ? c.dax : c.expr).trim(), format: String(c.formatExpr || '').trim() })).concat((x.selectionExprs || []).map(c => ({ name: c.name, expr: c.expr.trim(), format: '' })))
  })).filter(x => x.cols.length || x.expr || x.items.length);
}

/** Satır filtreleri (RLS) ve nesne güvenliği (OLS): ikisi de devralanın bilmesi gereken kısıtlardır. */
function roleRows(t, R) {
  const perm = p => (p === 'none' || p === 'read' ? t('hd.ols.' + p) : p);
  return (R.roles || []).map(r => ({ name: r.name, expr: r.expr, ols: '' })).concat((R.roleDefs || []).flatMap(r => r.tables.flatMap(x => {
    const list = [...(x.olsTable ? [`'${x.table}': ${perm(x.olsTable)}`] : []), ...(x.olsColumns || []).map(c => `${x.table}[${c.column}]: ${perm(c.permission)}`)];
    return list.length ? [{ name: `${r.name} › ${x.table}`, expr: '', ols: `${t('hd.ols')}: ${list.join(', ')}` }] : [];
  })));
}

/** Dosyada olmayan, elle doldurulacak devir bilgileri. Hiçbiri tahmin edilmez; yalnız ne sorulacağı yazılır. */
function checklist(t, R, L, EX, measures) {
  const out = [];
  L.sources.filter(s => s.type !== 'entered').forEach(s => { const l = sourceLabel(t, s); out.push({ text: t('hd.c.access', { src: `${l.type}: ${l.loc}` }), blank: true }); });
  out.push({ text: t('hd.c.refresh'), blank: true });
  // Yerel dosya yolu ya da şirket içi sunucu varsa yenileme için ağ geçidi gerekir
  if (L.sources.some(s => ['excel', 'csv', 'file', 'folder', 'sql', 'oracle', 'postgresql', 'mysql', 'odbc', 'oledb', 'ssas'].includes(s.type) && !/^https?:/i.test(s.location || '') && !/\.database\.windows\.net$/i.test(s.location || ''))) out.push({ text: t('hd.c.gateway'), blank: true });
  out.push({ text: t('hd.c.workspace'), blank: true }, { text: t('hd.c.owner'), blank: true });
  const roles = new Set((R.roleDefs || []).map(r => r.name));
  if (roles.size) out.push({ text: t('hd.c.roles', { n: roles.size }), blank: true });
  const noExp = measures.filter(n => !EX.get(n.id)).length;
  if (noExp) out.push({ text: t('hd.c.noExp', { n: noExp }) });
  if (relWarnLines(t, R).length) out.push({ text: t('hd.c.watch') });
  return out;
}

const metaRows = (t, m) => [[t('hd.file'), m.file], [t('hd.date'), m.date], m.by ? [t('hd.by'), m.by] : null, m.to ? [t('hd.to'), m.to] : null].filter(Boolean);

export function handoverMarkdown(t, R, L, EX, meta) {
  const H = handoverModel(t, R, L, EX, meta), o = [];
  o.push(`# ${md(t('hd.title'))}: ${md(meta.file)}`, '');
  o.push('| | |', '|---|---|', ...metaRows(t, meta).map(([k, v]) => `| ${md(k)} | ${md(v)} |`), '');
  o.push(`## ${md(t('hd.summary'))}`, '', md(H.summary), '');
  o.push(`## 1. ${md(t('hd.sources'))}`, '');
  if (H.sources.length) {
    o.push(`| ${md(t('src.th.type'))} | ${md(t('src.th.loc'))} | ${md(t('src.th.tables'))} |`, '|---|---|---|');
    H.sources.forEach(s => o.push(`| ${md(s.type)} | ${md(s.loc)}${s.extra ? ' (' + md(s.extra) + ')' : ''} | ${md(s.tables.join(', '))} |`));
    o.push('');
  }
  if (H.params.length) { o.push(`**${md(t('src.params'))}:** ` + H.params.map(p => `${md(p.name)} = ${p.value == null ? md(t('src.paramEmpty')) : '`' + String(p.value).replace(/`/g, "'") + '`'}`).join(' · '), ''); }
  if (H.otherQueries.length) { o.push(`**${md(t('src.other'))}:**`, '', ...H.otherQueries.map(q => `- ${md(q.table)}: ${md(q.why)}`), ''); }
  o.push(`## 2. ${md(t('hd.model'))}`, '');
  o.push(`| ${md(t('kind.table'))} | ${md(t('tab.column'))} | ${md(t('tab.measure'))} | |`, '|---|---:|---:|---|', ...H.tableRows.map(r => `| ${md(r.name)} | ${r.cols} | ${r.meas} | ${md(r.note)} |`), '');
  if (H.rels.length) {
    o.push(`### ${md(t('hd.rels'))}`, '', `| ${md(t('hd.th.rel'))} | ${md(t('hd.th.card'))} | ${md(t('hd.th.filter'))} | ${md(t('hd.th.state'))} |`, '|---|---|---|---|');
    H.rels.forEach(r => o.push(`| ${md(r.text)} | ${md(r.card)} | ${md(r.filter)} | ${md(r.state)} |`)); o.push('');
  }
  o.push(`## 3. ${md(t('hd.watch'))}`, '', ...(H.watch.length ? H.watch.map(w => `- ${md(w)}`) : [md(t('hd.noWatch'))]), '');
  o.push(`## ${md(t('hd.check'))}`, '', `_${md(t('hd.checkLead'))}_`, '', ...H.checklist.map(c => `- [ ] ${md(c.text)}${c.blank ? ': ______' : ''}`), '');
  o.push(`## 4. ${md(t('hd.measures'))}`, '');
  H.measureGroups.forEach(g => {
    o.push(`### ${md(g.table || '—')}`, '');
    g.items.forEach(m => {
      o.push(`**${md(m.name)}**${m.exp ? ' — ' + md(m.exp) + (m.auto ? ` _(${md(t('hd.auto'))})_` : '') : ` — _${md(t('hd.noExp'))}_`}`, '');
      o.push(`${md(t('hd.status'))}: ${md(m.status)} · ${md(t('hd.usedIn'))}: ${m.where ? md(m.where) : '_' + md(t('hd.notUsed')) + '_'}`, '');
      if (m.broken) o.push(`**${md(m.broken)}**`, '');
      if (m.more.length) o.push(...m.more.map(x => `- ${md(x)}`), '');
      if (m.expr) o.push(fence(m.expr), '');
    });
  });
  if (H.pages.length) {
    o.push(`## 5. ${md(t('hd.pages'))}`, '');
    H.pages.forEach(p => {
      o.push(`### ${md(p.title)}${p.state && p.state !== 'normal' ? ` _(${md(t('pg.' + p.state))})_` : ''}`, '');
      p.visuals.forEach(v => o.push(`- **${md(v.label)}**: ${md(v.fields)}`)); o.push('');
    });
  }
  if (H.roles.length) {
    o.push(`## ${H.pages.length ? 6 : 5}. ${md(t('hd.roles'))}`, '');
    H.roles.forEach(r => o.push(`**${md(r.name)}**`, '', r.ols ? md(r.ols) : fence(r.expr), ''));
  }
  if (H.fields.length) {
    o.push(`## ${5 + (H.pages.length ? 1 : 0) + (H.roles.length ? 1 : 0)}. ${md(t('hd.fields'))}`, '');
    H.fields.forEach(x => {
      o.push(`### ${md(x.name)}`, '');
      if (x.expr) o.push(`${md(t('d.tableFormula'))}:`, '', fence(x.expr), '');
      if (x.cols.length) o.push(`| ${md(t('kind.column'))} | ${md(t('src.th.type'))} | ${md(t('hd.status'))} | ${md(t('hd.th.note'))} |`, '|---|---|---|---|', ...x.cols.map(c => `| ${md(c.name)} | ${md(c.type)} | ${md(c.status)} | ${md(c.note)} |`), '');
      x.cols.filter(c => c.expr).forEach(c => o.push(`**${md(c.name)}**`, '', fence(c.expr), ''));
      x.items.forEach(c => { o.push(`**${md(t('hd.calcItem', { name: c.name }))}**`, '', fence(c.expr), ''); if (c.format) o.push(`${md(t('mx.format', { x: '' })).trim()}`, '', fence(c.format), ''); });
    });
  }
  o.push('---', '', md(t('hd.footer', { date: meta.date })), '');
  return o.join('\n');
}

export function handoverHtml(t, R, L, EX, meta, lang = 'tr') {
  const H = handoverModel(t, R, L, EX, meta), e = escH;
  const sec = (id, title, body) => `<section id="${id}"><h2>${e(title)}</h2>${body}</section>`;
  const table = (head, rows, cls = '') => `<table class="${cls}"><thead><tr>${head.map(h => `<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const n = { i: 0 }; const num = () => ++n.i;
  const parts = [];
  parts.push(sec('ozet', t('hd.summary'), `<p>${e(H.summary)}</p>`));
  parts.push(sec('kaynaklar', `${num()}. ${t('hd.sources')}`,
    (H.sources.length ? table([t('src.th.type'), t('src.th.loc'), t('src.th.tables')], H.sources.map(s => [e(s.type), `<code>${e(s.loc)}</code>${s.extra ? `<br><small>${e(s.extra)}</small>` : ''}`, e(s.tables.join(', '))])) : '')
    + (H.params.length ? `<p><b>${e(t('src.params'))}:</b> ${H.params.map(p => `${e(p.name)} = ${p.value == null ? `<i>${e(t('src.paramEmpty'))}</i>` : `<code>${e(p.value)}</code>`}`).join(' · ')}</p>` : '')
    + (H.otherQueries.length ? `<p><b>${e(t('src.other'))}:</b></p><ul>${H.otherQueries.map(q => `<li><b>${e(q.table)}</b>: ${e(q.why)}</li>`).join('')}</ul>` : '')));
  parts.push(sec('model', `${num()}. ${t('hd.model')}`,
    (H.diagram ? `<figure class="diagram">${H.diagram}<figcaption>${e(t('mdl.legend'))}</figcaption></figure>` : '')
    + table([t('kind.table'), t('tab.column'), t('tab.measure'), ''], H.tableRows.map(r => [e(r.name), `<span class="num">${r.cols}</span>`, `<span class="num">${r.meas}</span>`, e(r.note)]))
    + (H.rels.length ? `<h3>${e(t('hd.rels'))}</h3>` + table([t('hd.th.rel'), t('hd.th.card'), t('hd.th.filter'), t('hd.th.state')], H.rels.map(r => [e(r.text), e(r.card), e(r.filter), e(r.state)])) : '')));
  parts.push(sec('dikkat', `${num()}. ${t('hd.watch')}`, H.watch.length ? `<ul class="watch">${H.watch.map(w => `<li>${e(w)}</li>`).join('')}</ul>` : `<p>${e(t('hd.noWatch'))}</p>`));
  parts.push(`<section id="kontrol" class="checklist"><h2>${e(t('hd.check'))}</h2><p class="muted">${e(t('hd.checkLead'))}</p><ul>${H.checklist.map(c => `<li><span class="box" aria-hidden="true"></span>${e(c.text)}${c.blank ? `<span class="line" aria-label="${e(t('hd.fill'))}"></span>` : ''}</li>`).join('')}</ul></section>`);
  parts.push(sec('measurelar', `${num()}. ${t('hd.measures')}`, H.measureGroups.map(g => `<h3>${e(g.table || '—')}</h3>` + g.items.map(m => `<div class="measure">
      <p><b>${e(m.name)}</b>${m.exp ? ` — ${e(m.exp)}${m.auto ? ` <span class="auto">${e(t('hd.auto'))}</span>` : ''}` : ` — <i>${e(t('hd.noExp'))}</i>`}</p>
      <p class="muted">${e(t('hd.status'))}: ${e(m.status)} · ${e(t('hd.usedIn'))}: ${m.where ? e(m.where) : `<i>${e(t('hd.notUsed'))}</i>`}</p>${m.broken ? `<p><b>${e(m.broken)}</b></p>` : ''}${m.more.length ? `<ul>${m.more.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
      ${m.expr ? `<pre>${e(m.expr)}</pre>` : ''}</div>`).join('')).join('')));
  if (H.pages.length) parts.push(sec('sayfalar', `${num()}. ${t('hd.pages')}`, H.pages.map(p => `<h3>${e(p.title)}${p.state && p.state !== 'normal' ? ` <small>(${e(t('pg.' + p.state))})</small>` : ''}</h3><ul>${p.visuals.map(v => `<li><b>${e(v.label)}</b>: ${e(v.fields)}</li>`).join('')}</ul>`).join('')));
  if (H.roles.length) parts.push(sec('roller', `${num()}. ${t('hd.roles')}`, H.roles.map(r => `<p><b>${e(r.name)}</b></p>${r.ols ? `<p>${e(r.ols)}</p>` : `<pre>${e(r.expr)}</pre>`}`).join('')));
  if (H.fields.length) parts.push(sec('alanlar', `${num()}. ${t('hd.fields')}`, H.fields.map(x => `<h3>${e(x.name)}</h3>${x.expr ? `<p class="muted">${e(t('d.tableFormula'))}</p><pre>${e(x.expr)}</pre>` : ''}`
    + (x.cols.length ? table([t('kind.column'), t('src.th.type'), t('hd.status'), t('hd.th.note')], x.cols.map(c => [e(c.name), e(c.type), e(c.status), e(c.note)])) : '')
    + x.cols.filter(c => c.expr).map(c => `<div class="measure"><p><b>${e(c.name)}</b></p><pre>${e(c.expr)}</pre></div>`).join('')
    + x.items.map(c => `<div class="measure"><p><b>${e(t('hd.calcItem', { name: c.name }))}</b></p><pre>${e(c.expr)}</pre>${c.format ? `<p class="muted">${e(t('mx.format', { x: '' }))}</p><pre>${e(c.format)}</pre>` : ''}</div>`).join('')).join('')));
  const toc = `<nav class="toc"><b>${e(t('hd.toc'))}</b><ol>${parts.slice(1).map(p => { const m = /<section id="([^"]+)"><h2>([^<]*)<\/h2>/.exec(p); return m ? `<li><a href="#${m[1]}">${m[2].replace(/^\d+\.\s*/, '')}</a></li>` : ''; }).join('')}</ol></nav>`;
  return `<!doctype html>
<html lang="${e(lang)}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(t('hd.title'))}: ${e(meta.file)}</title>
<style>
body{font:15px/1.55 "Segoe UI",system-ui,sans-serif;color:#14262f;max-width:920px;margin:0 auto;padding:32px 24px 48px}
h1{font-size:26px;margin:0 0 12px}h2{font-size:20px;margin:32px 0 10px;padding-top:8px;border-top:2px solid #0b6478}h3{font-size:16px;margin:20px 0 6px}
table{border-collapse:collapse;width:100%;margin:8px 0 12px;font-size:14px}th,td{border:1px solid #cad6dc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#edf2f4}
.meta td:first-child{width:160px;color:#526771}.num{font-variant-numeric:tabular-nums}code{font:13px Consolas,monospace;word-break:break-all}
pre{font:12.5px/1.45 Consolas,monospace;background:#f3f7f8;border:1px solid #e2eaee;padding:8px 10px;white-space:pre-wrap;word-break:break-word;margin:4px 0 10px}
.measure{break-inside:avoid;margin-bottom:6px}.measure p{margin:4px 0}.muted{color:#526771;font-size:13.5px}
.auto{font-size:11.5px;color:#526771;border:1px solid #cad6dc;border-radius:3px;padding:0 5px;margin-left:4px}
.watch li{margin-bottom:4px}.checklist ul{list-style:none;padding:0}.checklist li{display:flex;align-items:flex-end;gap:8px;margin:10px 0;flex-wrap:wrap}.checklist .box{width:13px;height:13px;border:1.5px solid #14262f;border-radius:2px;flex:none;margin-bottom:3px}.checklist .line{flex:1 1 180px;border-bottom:1px solid #526771;min-height:18px}.toc{background:#edf2f4;padding:10px 16px;margin:12px 0}.toc ol{margin:4px 0 0}
figure{margin:8px 0 16px;overflow-x:auto}figcaption{font-size:13px;color:#526771}footer{margin-top:36px;font-size:12.5px;color:#526771}
${DIAGRAM_CSS}
@media print{body{padding:0;max-width:none}h2{break-after:avoid}.toc{display:none}a{color:inherit;text-decoration:none}}
</style></head><body>
<h1>${e(t('hd.title'))}: ${e(meta.file)}</h1>
<table class="meta"><tbody>${metaRows(t, meta).map(([k, v]) => `<tr><td>${e(k)}</td><td>${e(v)}</td></tr>`).join('')}</tbody></table>
${toc}
${parts.join('\n')}
<footer>${e(t('hd.footer', { date: meta.date }))}</footer>
</body></html>`;
}
