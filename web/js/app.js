// Measure Sieve · tarayıcı arayüzü
// Dosyaları okur, çekirdeğe (core.js) verir ve sonucu çizer. Hesap yapmaz; tüm kararlar çekirdekte.
import { extractGroup, buildProjects, analyze, removalPlan, teScript, notFullyRead, lostFile, sniff, STATUS_ORDER, CANDIDATE, norm, nodeLabel, tokenizeDax, readZipEntry, entryLimit, LIMITS, foldName, newestProject, flatPartsLost } from './core.js';
import { makeT, reasonText, noteText, usageText, listNames, LANGS } from './i18n.js';
import { sampleEntries, sampleName } from './sample.js';
import { cleanupPlan, buildCleanFiles, verifyCopy, packCopy } from './clean.js';
import { buildLineage } from './lineage.js';
import { explainAll } from './explain.js';
import { proofHtml, docHeadHtml, docTabsHtml, docBodyHtml, exportHtml, defaultStart, DOC_TABS, sampleByStatus, cleanResultHtml, listed, sieveHtml, mapStep, docFileName, mbText, sameExtraction, missingNames, resultTsv, scriptWarning, pendingEdits } from './docview.js';
import { proposeFixes } from './fixes.js';
import { bpaList } from './bpa.js';
import { MS_NAME, MS_RULES } from './bpa-microsoft.js';
import { copyRenameBlock, buildRename, verifyRename } from './ad-degistir.js';
import { cleanupSummary } from './ozet.js';
import { tagPlan, waitingItems, livePlan, checkQueries } from './acik-sil.js';
import { breakdowns, stepQuery, testQuery, readSteps, runStepQuery, runTestQuery, visualQueries } from './sorgu-uret.js';
import { parseSettings, mergeSettings, settingsText, emptySettings, checkedHealth, acceptedFor, nodeKeys, itemKey, problemNote, isSettingsPath, SETTINGS_FILE } from './settings.js';
import { editable } from './edit.js';
import { handoverMarkdown, handoverHtml } from './docgen.js';
import { redactedView, redactSecrets } from './redact.js';
import { yerelGun } from './ortak-zaman.js';

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAGE = document.documentElement.dataset.paket === 'desktop' ? 400 : 150;
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* özel pencere */ } } };

/* ---------- Dil ---------- */
function pickLang() {
  try { const q = new URLSearchParams(location.search).get('lang'); if (LANGS.includes(q)) return q; } catch (e) { /* yok */ }
  const s = store.get('measure-sieve.lang'); if (LANGS.includes(s)) return s;
  return /^tr\b/i.test(navigator.language || 'tr') ? 'tr' : 'en';
}
let lang = pickLang(), t = makeT(lang);
/* Power BI Desktop düğmesinin penceresi: sayfa ya veriyle birlikte açılır (tarayıcı yedeği) ya da pencere programıyla (WebView2) konuşur. */
const host = document.documentElement.dataset.paket === 'desktop' && window.chrome && window.chrome.webview ? window.chrome.webview : null;
const desktopData = (() => { const e = document.getElementById('desktopData'); return e ? JSON.parse(e.textContent) : null; })();
function applyStatic() {
  document.documentElement.lang = lang;
  document.title = state.desk || desktopData ? `Measure Sieve · ${(state.desk || desktopData).name}` : host ? 'Measure Sieve' : t('doc.title');   // Desktop düğmesi pencereyi bu adla bulup öne alır
  const md = document.querySelector('meta[name=description]'); if (md) md.content = t('doc.desc');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-attr]').forEach(el => el.dataset.i18nAttr.split(',').forEach(p => { const [a, k] = p.split(':'); el.setAttribute(a, t(k)); }));
  $('#langSwitch').lang = lang === 'tr' ? 'en' : 'tr';
}

/* ---------- Durum ---------- */
const state = { setOps: [], setLoose: [], setBpa: [], setUi: { ask: '', open: '', msg: '', err: '' }, extractions: [], projects: [], pi: 0, res: null, view: null, // res: asıl sonuç (plan, betik, kopya) · view: maskelenmiş hâli (ekrana ve belgeye giden her şey)
  tab: 'measure', filter: 'all', q: '', open: new Set(), selected: new Set(), answered: new Set(), allGroups: new Set(), sample: true, loadNotes: [], busy: false, limit: PAGE, edit: null,
  sort: { k: 'status', dir: 1 }, desk: null, live: { busy: '', ask: false, msg: '', err: '', undo: 0 },
  mode: /^#(belgele|document)$/i.test(location.hash) ? 'doc' : 'clean', doc: { tab: 'lineage', start: null, q: '', by: '', to: '', msg: '' }, lin: null, ex: null };
/** Soyağacı ve açıklamalar yalnız Belgele açılınca hesaplanır (Temizle'yi yavaşlatmasın). */
function docData() {
  const R = state.view; if (!R) return null;
  if (!state.lin) { state.lin = buildLineage(R); state.doc.start = defaultStart(R, state.lin); }
  if (!state.ex) state.ex = explainAll(R, lang);
  return { R, L: state.lin, EX: state.ex };
}
const key = (kind, id) => (kind === 'table' ? 't:' : 'n:') + id;

/** Kurumda bir modele birkaç rapor bağlı olur. Yalnız biri yüklüyse "kullanılmıyor" onun için doğrudur: başka rapor olup olmadığı sorulur,
 *  cevap gelene kadar adaylar kendiliğinden seçilmez ve "bozulan yok" denmez (MSV-02). Örnek model kurgudur, sorulmaz. */
const askReports = () => !!state.res && state.res.hasModel && !notFullyRead(state.res) && !state.sample && state.res.reports.length < 2 && !state.answered.has(state.pi);
const selectCandidates = () => state.res.items.filter(n => n.kind === 'measure' && CANDIDATE(n.status) && !keptBy(n) && n.origin !== 'reportOnly').forEach(n => state.selected.add(key('node', n.id)));
/* ---------- Ekip ayarları (measure-sieve.json) ---------- */
/** Okunan dosyalar + bu sayfada verilen kararlar. Kararlar işlem olarak tutulur: dosya arada değişirse yenisine yeniden uygulanır. */
function readSettings() {
  const ek = state.setBpa, files = [...state.extractions.flatMap(x => x.settings || []), ...state.setLoose, ...(ek.length ? [{ name: '', text: JSON.stringify({ bpaFiles: ek.map(b => b.name) }) }] : [])].map(f => ({ name: f.name, ...parseSettings(f.text, f.name, [...(f.files || []), ...ek]) }));
  { const son = files[files.length - 1]; if (ek.length && files.slice(0, -1).some(f => (f.settings.raw && f.settings.raw.bpaFiles || []).some(n => ek.some(b => b.name === n)))) { son.problems = []; son.settings.rules = son.settings.rules.filter(r => !files.slice(0, -1).some(f => f.settings.rules.some(q => q.id === r.id))); } }
  state.setProblems = files.flatMap(f => f.problems); state.setNames = [...files.filter(f => !f.failed && f.name).map(f => f.name), ...ek.map(b => b.name).filter(n => n !== MS_NAME)];
  const s = files.some(f => !f.failed) || state.setOps.length ? mergeSettings(files.map(f => f.settings)) : null, eq = (a, b) => ['rule', 'item', 'model', 'until'].every(k => (a[k] || '') === (b[k] || ''));
  if (s) state.setOps.forEach(o => { if (o.add) { if (!s.accepted.some(a => eq(a, o.add))) s.accepted.push(o.add); } else s.accepted = s.accepted.filter(a => !eq(a, o.del)); });
  state.settings = s;
}
function applySettings() { [state.res, state.view].forEach(r => { if (r) r.settings = state.settings; }); }
const sameOp = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function decide(op) {
  const ters = op.add ? { del: op.add } : { add: op.del }, i = state.setOps.findIndex(o => sameOp(o, ters));
  if (i >= 0) state.setOps.splice(i, 1); else state.setOps.push(op);
  readSettings(); applySettings(); Object.assign(state.setUi, { ask: '', msg: '', err: '' });
}
/** "Kullanılmıyor" denen ama ekibin bilerek tuttuğu öğe */
const keptBy = n => acceptedFor(state.settings, 'unused', nodeKeys(n), state.res ? state.res.label : '');
function addSettingsText(name, text) {
  // Hazır kural dosyası (BPARules.json) da aynı düğmeyle yüklenir: içeriğinden tanınır
  const kurallar = !isSettingsPath(name) && bpaList(text);
  if (kurallar) { const ad = name.split(/[\\/]/).pop(); state.setBpa = [...state.setBpa.filter(b => b.name !== ad), { name: ad, text }]; readSettings(); applySettings(); Object.assign(state.setUi, { msg: t('bpa.loaded', { n: kurallar.length, name: ad }), err: '', ask: '' }); return true; }
  const p = parseSettings(text, name); if (p.failed) { state.loadNotes = p.problems.map(problemNote); return false; }
  state.setLoose = [{ name, text }]; readSettings(); applySettings(); Object.assign(state.setUi, { msg: t('set.loaded'), err: '', ask: '' });
  if (state.res) { state.selected = new Set([...state.selected].filter(k => !keptBy(k[0] === 't' ? state.res.tables[+k.slice(2)] : state.res.nodes[+k.slice(2)]))); } return true;
}
/** fresh: az önce yüklenen dosyalar. Sonuç onlara geçer; yoksa yeni dosya yalnız listeye eklenmiş gibi görünürdü. */
function setProjects(extractions, fresh = []) {
  const { projects, notes } = buildProjects(extractions);
  state.projects = projects; state.projectNotes = notes; readSettings(); state.answered = new Set();   // dosya listesi değişti: soru yeniden sorulur
  const best = projects.reduce((b, p, i) => (p.model && p.reports.length && (b < 0 || !projects[b].reports.length)) ? i : b, -1);
  const pick = newestProject(projects, fresh);
  selectProject(pick >= 0 ? pick : best >= 0 ? best : 0);
}
function selectProject(i) {
  state.pi = i;
  const p = state.projects[i];
  state.res = p ? analyze(p) : null; state.view = redactedView(state.res); applySettings(); resetClean(); if (!host) { resetRename(); state.edit = yeniEdit(); } state.lin = null; state.ex = null; state.doc.q = ''; state.doc.msg = '';
  state.selected = new Set(); state.allGroups = new Set(); state.filter = 'all'; state.q = ''; state.limit = PAGE; $('#search').value = '';
  if (state.res) {
    if (!askReports()) selectCandidates();
    const counts = k => state.res.items.filter(n => n.kind === k).length;
    if (pencere) state.tab = 'all'; else if (!counts(state.tab) && state.tab !== 'table') state.tab = counts('measure') ? 'measure' : 'column';
    const first = sorted().find(n => n.status === 'unused' && n.uses && n.uses.size) || sorted()[0];
    state.open = new Set(first && !pencere ? [rowKey(first)] : []);
  }
}

/* ---------- Dosya okuma ---------- */
async function zipGroup(file) {
  if (file.size > LIMITS.fileBytes) throw { code: 'tooLarge' };
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const kind = sniff(head);
  if (kind === 'protected') throw { code: 'protected' };
  if (kind !== 'zip') throw { code: 'notZip' };
  const zip = await window.JSZip.loadAsync(file), entries = [];
  zip.forEach((p, e) => { if (!e.dir) entries.push({ path: p, read: () => readZipEntry(e, entryLimit(p)) }); });
  return { label: file.name, kind: 'zip', entries };
}
async function ingest(items) {
  if (!items.length) return;
  const groups = [], notes = [], loose = [], shut = []; let flat = false;
  if (typeof window.JSZip === 'undefined' && items.some(i => /\.(pbit|pbix|zip)$/i.test(i.file.name))) { state.loadNotes = [{ code: 'zipMissing', err: true }]; render(); return; }
  // Ayar dosyası tek başına da yüklenebilir; modelin yanına eklenir, modelin yerine geçmez
  let kural = null; if (state.res && items.length === 1 && /\.json$/i.test(items[0].file.name) && items[0].file.size < 2e7 && !isSettingsPath(items[0].file.name)) { const x = await items[0].file.text(); if (bpaList(x)) kural = x; }
  if (kural) { addSettingsText(items[0].file.name, kural); state.loadNotes = []; render(); return; }
  if (items.every(i => isSettingsPath(i.file.name))) { const f = items[items.length - 1].file; if (f.size > 5e6) { state.loadNotes = [{ code: 'tooLarge', err: true, args: { name: f.name } }]; render(); return; } const ok = addSettingsText(f.name, await f.text()); if (ok) state.loadNotes = []; render(); return; }
  setBusy(true);
  try {
    for (const it of items) {
      if (/\.(pbit|pbix|zip)$/i.test(it.file.name)) {
        try { groups.push(await zipGroup(it.file)); }
        catch (err) { shut.push(lostFile(it.file.name, err && err.code ? err.code : 'notZip')); }
      } else loose.push(it); // klasörün tamamı (veri önbelleği dahil): temizlenmiş kopya için gerekir
    }
    if (!groups.length && !loose.length && !notes.length && !shut.length) notes.push({ code: 'unsupported', err: true, args: { name: items[0].file.name } });
    if (loose.length && !loose.some(i => /\.(json|tmdl|bim|pbir|pbism|pbip)$/i.test(i.file.name))) { notes.push({ code: 'unsupported', err: true, args: { name: loose[0].file.name } }); loose.length = 0; }
    if (loose.length) {
      if (loose.length === 1 && /\.pbip$/i.test(loose[0].file.name)) notes.push({ code: 'pbipPointer', err: true, args: { name: loose[0].file.name } });
      else {
        // "Dosya seç" ile PBIP parçaları tek tek seçildiyse klasör yolları yoktur: sayfa/görsel dosyaları eşlenemez, rapor kaybolur
        flat = loose.length > 1 && !loose.some(i => (i.path || '').includes('/')) && loose.some(i => /^(visual|page|pages|report|definition)\.json$|\.(tmdl|pbir|pbism|pbip)$|^\.platform$/i.test(i.file.name));
        const first = loose[0].path || loose[0].file.name, top = first.includes('/') ? first.split('/')[0] : (loose.length > 1 ? (loose.find(i => /\.pbip$/i.test(i.file.name)) || loose[0]).file.name : loose[0].file.name);
        // Okunacak metin dosyalarına boyut sınırı (veri önbelleği gibi büyük dosyalar yalnız kopyaya aynen aktarılır)
        groups.push({ label: top, kind: 'folder', entries: loose.map(i => ({ path: i.path || i.file.name, read: async () => {
          if (i.file.size > (/\.(json|tmdl|bim|pbir|pbism|pbip)$/i.test(i.file.name) ? LIMITS.entryBytes : LIMITS.fileBytes)) throw Object.assign(new Error('tooLarge'), { code: 'tooLarge' });
          return new Uint8Array(await i.file.arrayBuffer());
        } })) });
      }
    }
    const extracted = [];
    for (const g of groups) extracted.push(await extractGroup(g));
    // Uyarı yalnız gerçekten okunamayan bir parça varsa: model.bim + report.json desteklenen bir seçimdir
    if (flat && flatPartsLost(loose.map(i => i.file.name), extracted[extracted.length - 1].reports.length > 0)) notes.push({ code: 'pbipFlat', err: true });
    const useful = [], hasContent = x => x.models.length || x.reports.length;
    // Açılamayan ya da raporu okunamayan dosya, yanında model varsa listede kalır: o modelde aday çıkmaz, dosya "×" ile çıkarılabilir (olcu-elegi-4-02)
    extracted.push(...shut);
    const withModel = [...(state.sample ? [] : state.extractions), ...extracted].some(x => x.models.length), keep = x => hasContent(x) || (withModel && x.lostReports.length > 0);
    extracted.filter(keep).forEach(x => {
      if ([...(state.sample ? [] : state.extractions), ...useful].some(y => sameExtraction(x, y))) notes.push({ code: 'sameFile', args: { name: x.label } }); else useful.push(x);
    });
    extracted.filter(x => !keep(x)).forEach(x => notes.push(...(x.notes.length ? x.notes.map(n => ({ ...n, err: true })) : [{ code: 'noContent', err: true, args: { name: x.label } }])));
    if (useful.length) {
      if (state.sample) { state.extractions = []; state.sample = false; }
      // Düzeltilip yeniden yüklenen dosya, listedeki okunamamış hâlinin yerine geçer
      state.extractions = state.extractions.filter(y => hasContent(y) || !useful.some(x => x.label === y.label));
      state.extractions.push(...useful);
      setProjects(state.extractions, useful);
    }
    state.loadNotes = notes;
  } finally { setBusy(false); }
  render();
}
async function walkEntry(entry, prefix, out) {
  if (entry.isFile) { const file = await new Promise((res, rej) => entry.file(res, rej)); out.push({ file, path: prefix + entry.name }); return; }
  if (entry.isDirectory) {
    const r = entry.createReader(); let batch;
    do { batch = await new Promise((res, rej) => r.readEntries(res, rej)); for (const c of batch) await walkEntry(c, prefix + entry.name + '/', out); } while (batch.length);
  }
}
function setBusy(b) {
  state.busy = b; $('#pickFile').disabled = b; $('#pickDir').disabled = b;
  $('#pickFile').textContent = b ? t('drop.busy') : t('drop.file');
}

/* ---------- Seçiciler ---------- */
const rowKey = x => x.nodes && Array.isArray(x.nodes) ? key('table', x.id) : key('node', x.id);
function itemsOfTab() { const R = state.view; if (!R) return []; return state.tab === 'table' ? R.tableItems : state.tab === 'all' ? R.items : R.items.filter(n => n.kind === state.tab); }
const useCount = x => (x.usages ? x.usages.length : 0) + (x.usedBy ? x.usedBy.size : x.usedByNodes ? x.usedByNodes.size : 0) + (x.structural ? x.structural.length : 0);
const sizeOf = x => (x.nodes && Array.isArray(x.nodes) ? x.nodes.reduce((s, i) => s + (state.view.nodes[i].size || 0), 0) : x.size || 0);
const sizeText = b => (b < 102400 ? Math.max(1, Math.round(b / 1024)) + ' KB' : mbText(t, b));
const kindOf = x => t('kind.' + (x.nodes && Array.isArray(x.nodes) ? 'table' : x.kind));
const SORT_BY = { name: (a, b) => a.name.localeCompare(b.name, lang), table: (a, b) => (a.table || '').localeCompare(b.table || '', lang), kind: (a, b) => kindOf(a).localeCompare(kindOf(b), lang), uses: (a, b) => useCount(a) - useCount(b), size: (a, b) => sizeOf(a) - sizeOf(b), status: (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) };
function sorted() {
  const by = SORT_BY[state.sort.k];
  return [...itemsOfTab()].sort((a, b) => state.sort.dir * by(a, b) || STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (a.table || '').localeCompare(b.table || '', lang) || a.name.localeCompare(b.name, lang));
}
const itemLabel = x => x.nodes && Array.isArray(x.nodes) ? x.name : (x.kind === 'column' ? `${x.table}[${x.name}]` : x.name);

/* ---------- Çizim ---------- */
function renderTabs() {
  const R = state.view, c = k => !R ? 0 : (k === 'table' ? R.tableItems.length : k === 'all' ? R.items.length : R.items.filter(n => n.kind === k).length);
  $('#tabs').innerHTML = [...(pencere ? ['all'] : []), 'measure', 'column', 'table'].map(k => `<button class="tab" role="tab" type="button" id="tab-${esc(k)}" aria-controls="listPane" tabindex="${state.tab === k ? 0 : -1}" data-tab="${esc(k)}" aria-selected="${esc(state.tab === k)}">${esc(t('tab.' + k))}<b>${c(k)}</b></button>`).join('');
  $('#listPane').setAttribute('aria-labelledby', 'tab-' + state.tab);
  const mp = $('#modelpick'); mp.hidden = state.projects.length < 2;
  if (!mp.hidden) $('#modelSelect').innerHTML = state.projects.map((p, i) => `<option value="${esc(i)}" ${i === state.pi ? 'selected' : ''}>${esc(p.label)}${p.model ? '' : ' (PBIX)'}</option>`).join('');
}
const MAP_MAX = 600;
const brokenNames = R => R.broken.map(b => `${b.from} → ${b.refs.join(', ')}`);
function renderTop() {
  const R = state.view;
  renderTabs();
  $('#reset').hidden = state.sample;
  $('#sources').innerHTML = state.sample ? `<span class="source sample">${esc(t('sample.badge'))}</span>` : state.extractions.map((x, i) => `<span class="source">${esc(x.label)}<button class="srcx" type="button" data-drop="${i}" title="${esc(t('chip.remove', { name: x.label }))}" aria-label="${esc(t('chip.remove', { name: x.label }))}">×</button></span>`).join('');
  if (!R) { $('#headline').textContent = ''; $('#scope').textContent = ''; $('#sieve').innerHTML = ''; $('#chips').innerHTML = ''; $('#mapNote').hidden = true; $('#notices').innerHTML = notesHtml(state.loadNotes); return; }
  const items = itemsOfTab(), n = s => items.filter(x => x.status === s).length, cand = n('unused') + n('chain'), rev = n('review');
  // Model ya da rapor tam okunamadıysa ilk söylenen budur; "0 tanesi kullanılmıyor" temiz bir modelin sonucu gibi okunuyordu (olcu-elegi-3-06)
  const isStop = x => x.code === 'modelPartUnreadable' || x.code === 'reportPartUnreadable', stop = R.notes.filter(isStop);
  const notes = [...state.loadNotes, ...(state.setProblems || []).map(problemNote), ...(state.projectNotes || []), ...R.notes.filter(x => !isStop(x))];
  let head;
  if (!R.hasModel && notes.some(x => x.code === 'emptyModel')) head = esc(t('head.emptyModel'));
  else if (!R.hasModel) head = esc(t('head.noModel', { n: R.items.filter(x => x.kind === 'measure').length }));
  else if (!R.hasReport) head = esc(t(R.blankReport ? 'head.blankReport' : 'head.noReport', { n: R.items.filter(x => x.kind === 'measure').length }));
  else if (stop.length) head = esc(noteText(t, stop[0]).title) + '.';
  else if (!cand && !rev) head = esc(t('head.allUsed.' + state.tab, { n: items.length }));
  else head = t('head.cand.' + state.tab, { n: items.length, c: cand }) + (rev ? esc(t('head.review', { r: rev })) : '');
  $('#headline').innerHTML = head;
  const reps = R.reports;
  $('#scope').textContent = stop.length && R.hasModel && R.hasReport ? '' : state.sample ? t('scope.sample') : R.hasReport ? t('scope.files', { r: reps.length, p: reps.reduce((a, x) => a + x.pages, 0), v: reps.reduce((a, x) => a + x.visuals, 0) }) : '';
  $('#scope').hidden = !$('#scope').textContent;
  if (!R.hasModel && R.binary) notes.push({ code: 'binary' });
  else if (!R.hasModel && R.live) notes.push({ code: 'live' });
  if (!R.hasReport && R.hasModel) notes.push({ code: R.blankReport ? 'blankReport' : 'noReport' });
  // Başlıkta söylenen not yinelenmez: altında yalnız nedeni ve ne yapılacağı yazar
  const headed = R.hasModel && R.hasReport ? 1 : 0;
  let html = notesHtml(stop.slice(0, headed), true) + notesHtml([...stop.slice(headed), ...notes]);
  if (R.duplicates.length && state.tab === 'measure') html += groupsHtml('dup', R.duplicates, ' = ', R);
  if (R.sameExpr.length && state.tab === 'measure') html += groupsHtml('near', R.sameExpr, ' ~ ', R);
  if (R.broken.length) html += `<div class="notice err"><b>${esc(t('brk.title', { n: R.broken.length }))}</b><span>${esc(t('brk.text', { names: listNames(t, brokenNames(R), 6) }))}</span></div>`;
  if (R.missing.length) html += `<div class="notice err"><b>${esc(t('miss.title', { n: R.missing.length }))}</b><span>${esc(t('miss.text', { names: listNames(t, missingNames(t, R), 6) }))}</span></div>`;
  if (R.autoDate && state.tab !== 'measure') html += `<div class="notice info"><b>${esc(t('auto.title', { n: R.autoDate }))}</b><span>${esc(t('auto.text'))}</span></div>`;
  // Pencerede uyarılar tek satırda toplanır, dokununca açılır; okunamayan dosya uyarısı hep açıktır
  if (pencere && html && !stop.length && !notes.some(x => x.err)) { const was = $('#notices details'), n = (html.match(/class="notice/g) || []).length; html = `<details class="toplu" ${was && was.open ? 'open' : ''}><summary>${esc(t('desk.notes', { n }))}</summary>${html}</details>`; }
  $('#notices').innerHTML = html;
  const all = sorted(), list = sampleByStatus(all, MAP_MAX, STATUS_ORDER), sieve = $('#sieve');
  sieve.classList.toggle('dense', list.length > 80);
  sieve.setAttribute('aria-label', t('tab.' + state.tab));
  sieve.innerHTML = sieveHtml(list, rowKey, itemLabel, x => t('st.' + x.status));
  const mapNote = $('#mapNote'); mapNote.hidden = all.length <= list.length; mapNote.textContent = mapNote.hidden ? '' : t('map.note', { n: all.length, k: list.length });
  const present = STATUS_ORDER.filter(s => n(s));
  $('#chips').innerHTML = [`<button class="chip" type="button" data-filter="all" aria-pressed="${esc(state.filter === 'all')}"><b>${items.length}</b> ${esc(t('chip.all'))}</button>`,
    ...present.map(s => `<button class="chip" type="button" data-filter="${esc(s)}" aria-pressed="${esc(state.filter === s)}"><span class="cell small" data-s="${esc(s)}"></span><b>${n(s)}</b> ${esc(t('st.' + s))}</button>`)].join('');
}
/** Aynı formüllü gruplar: ilk beşi yazılır, gerisi düğmenin altında. Büyük modelde 560 grup açık yazılınca asıl liste 4 ekran aşağı iniyordu (MSV-01). */
const GROUP_MAX = 5, NAME_MAX = 8;
function groupsHtml(kind, groups, sep, R) {
  const all = state.allGroups.has(kind), big = groups.length > GROUP_MAX || groups.some(g => g.length > NAME_MAX), shown = all ? groups : groups.slice(0, GROUP_MAX);
  const one = g => { const ids = all ? g : g.slice(0, NAME_MAX); return ids.map(id => `<button class="jump" type="button" data-jump="n:${esc(id)}">${esc(R.nodes[id].name)}</button>`).join(sep) + (ids.length < g.length ? ` <span class="muted">+${g.length - ids.length}</span>` : ''); };
  return `<div class="notice info"><b>${esc(t(kind + '.title', { n: groups.length }))}</b><span>${esc(t(kind + '.text'))}</span><div class="links">${shown.map(one).join('<span class="muted">·</span>')}</div>${big ? `<div><button class="btn" type="button" data-groups="${kind}" aria-expanded="${all}">${esc(t(all ? 'grp.less' : 'grp.all', { n: groups.length }))}</button></div>` : ''}</div>`;
}
function notesHtml(notes, textOnly = false) {
  const seen = new Set();
  if (pencere) notes = notes.filter(x => !x.desk);   // kayıt zamanı üst çubukta yazar
  return notes.map(x => noteText(t, x)).filter(x => { const k = x.title + x.text; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(x => `<div class="notice${esc(x.err ? ' err' : '')}">${textOnly ? '' : `<b>${esc(x.title)}</b>`}<span>${esc(x.text)}</span></div>`).join('');
}
function formulaHtml(n, R) {
  if (n.expr == null) return `<p class="muted m0">${esc(t('d.noFormula'))}</p>`;
  const html = tokenizeDax(n.expr).map(tok => {
    if (tok.t === 'comment') return `<span class="cm">${esc(tok.v)}</span>`;
    if (tok.t === 'string') return `<span class="st">${esc(tok.v)}</span>`;
    if (tok.t === 'ref') {
      const d = [...n.uses].map(i => R.nodes[i]).find(x => foldName(x.name) === foldName(tok.name) && (!tok.table || foldName(x.table) === foldName(tok.table) || x.kind === 'measure'));
      return d ? `<button class="jump" type="button" data-jump="n:${esc(d.id)}">${esc(tok.v)}</button>` : `<span class="rf">${esc(tok.v)}</span>`;
    }
    return esc(tok.v);
  }).join('');
  return `<pre class="dax">${html}</pre>`;
}
/* ---------- Pencere (Power BI Desktop düğmesi) ---------- */
const pencere = !!(desktopData || host); if (pencere) document.documentElement.classList.add('pencere');
function renderHead() {
  let h = $('#listCols'); if (!pencere) return;
  if (!h) { h = document.createElement('div'); h.id = 'listCols'; h.className = 'cols'; $('#list').before(h); }
  const hasSize = state.view && state.view.nodes.some(n => n.size > 0); document.documentElement.classList.toggle('boyutlu', !!hasSize);
  h.innerHTML = '<span></span>' + ['name', 'table', 'kind', 'status', 'uses', 'size'].map(k => `<button type="button" data-sort="${k}" class="c-${k}" aria-pressed="${state.sort.k === k}" title="${esc(t('col.' + k + '.t'))}">${esc(t('col.' + k))}<i aria-hidden="true">${state.sort.k === k ? (state.sort.dir > 0 ? '▲' : '▼') : ''}</i></button>`).join('') + `<span class="c-why">${esc(t('col.why'))}</span>`;
}
let livePlanOf = null;
function planNow(R) { const k = [R, [...state.selected].sort().join(), lang]; if (!livePlanOf || livePlanOf.k.some((x, i) => x !== k[i])) livePlanOf = { k, p: livePlan(R, selection(), t('live.step')) }; return livePlanOf.p; }
const liveCount = p => ['olcu', 'sutun', 'tablo'].filter(k => p.count(k)).map(k => t('live.n.' + k, { n: p.count(k) })).join(t('listSep'));
function triedHtml(d) {
  const ek = [d.calismayan && t('live.t.bad', { n: d.calismayan }), d.oynak && t('live.t.vol', { n: d.oynak }), d.atlanan && t('live.t.skip', { n: d.atlanan }), d.eksik && t('live.t.part', { n: d.eksik }), d.suzgecsiz && t('live.t.plain', { n: d.suzgecsiz })].filter(Boolean).join(' ');
  return d.kesin ? `<div class="impact" role="status" id="liveTried"><b>${esc(d.n ? t('live.t.ok', { n: d.ayni + d.oynak, m: d.n }) : t('live.t.none'))}</b><span>${esc([t('live.t.filter'), ek].join(' '))}</span><span id="liveNext"><b>${esc(t('live.t.save'))}</b> ${esc(d.yedek ? t('live.t.file', { path: d.yedek }) : t('live.t.backup'))}</span>${state.live.sum ? `<button class="btn" type="button" id="liveSum">${esc(t('sum.btn'))}</button>` : ''}</div>`
    : `<div class="impact warn" role="alert" id="liveTried"><b>${esc(t('live.t.diff', { n: d.fark }))}</b><ul class="warnlist">${d.farkli.map(f => `<li>${esc(f.ad)}: ${esc(f.neden)}</li>`).join('')}</ul></div>`;
}
/** Onay: yalnız ölçü silinirken kısa; veri taşıyan silmede kırmızı, neyin gideceği ve nasıl geri döneceği yazılı, yedek kutusu işaretlenmeden düğme açılmaz */
function liveAskHtml(R, P) {
  const boy = new Map(P.units.map((u, i) => [P.items[i], [...u.members].reduce((a, k) => a + (R.nodes[k].size || 0), 0)])), bas = (k, l) => `<li><b>${esc(t('live.n.' + k, { n: l.length }))}</b>: ${esc(l.slice(0, 60).map(x => (k === 'sutun' ? `${x.tablo}[${x.ad}]` : x.ad) + (boy.get(x) >= 102400 ? ` (${sizeText(boy.get(x))})` : '')).join(', '))}${l.length > 60 ? ' …' : ''}</li>`;
  const grup = ['tablo', 'sutun', 'olcu'].map(k => [k, P.items.filter(x => x.tur === k).sort((a, b) => boy.get(b) - boy.get(a))]).filter(([, l]) => l.length), top = [...boy.values()].reduce((a, b) => a + b, 0), hesap = P.units.some(u => u.kind === 'node' && R.nodes[u.id].kind === 'column' && R.nodes[u.id].calculated);
  const geri = [P.queries.length && t('live.w.col', { step: t('live.step') }), (P.count('tablo') || hesap) && t('live.w.tab'), t('live.w.other')].filter(Boolean);
  const dosya = deskFile();
  return `<div class="impact ${P.data ? 'warn' : 'part'}" id="liveAsk" role="alertdialog" aria-labelledby="liveAskT"><b id="liveAskT">${esc(t(P.data ? 'live.askTitleData' : 'live.askTitle', { list: liveCount(P) }))}</b>
    <details id="liveList" ${P.items.length <= 12 ? 'open' : ''}><summary>${esc(top >= 102400 ? t('live.listGain', { mb: sizeText(top) }) : t('live.list'))}</summary><ul>${grup.map(([k, l]) => bas(k, l)).join('')}</ul></details>
    <ul>${(P.data ? geri : [t('live.askUndo'), t('live.w.other')]).map(x => `<li>${esc(x)}</li>`).join('')}</ul><small class="muted">${esc(t('live.w.try'))} ${esc(t('live.w.page'))}</small>
    ${P.data || dosya ? `<label class="livebak"><input type="checkbox" id="liveBak" ${dosya && P.data ? 'checked' : ''}> ${esc(t(dosya ? 'live.bakAuto' : 'live.bak'))}</label>` : ''}
    <div class="btns two"><button class="btn" type="button" id="liveNo">${esc(t('live.no'))}</button><button class="btn danger" type="button" id="liveYes" ${P.data && !dosya ? 'disabled' : ''}>${esc(t(P.data ? (dosya ? 'live.yesBak' : 'live.yesData') : 'live.yes'))}</button></div></div>`;
}
/** Raporun dosyası biliniyorsa yedeği program alır; bilinmiyorsa kullanıcı kendisi alır ve işaretler */
const deskFile = () => !!(state.desk && !state.desk.why && state.desk.savedAt);
document.addEventListener('change', e => { if (e.target.id !== 'liveBak') return; const b = $('#liveYes'), P = planNow(state.res); if (!deskFile()) b.disabled = !e.target.checked; else if (P.data) b.textContent = t(e.target.checked ? 'live.yesBak' : 'live.yesData'); });
/** Silmeden önceki hâl özet için saklanır; sonuç gelince boyut farkıyla tamamlanır */
const modelBytes = R => R.nodes.reduce((s, n) => s + (n.size || 0), 0);
function startSum(R, P) { state.live.pre = { name: state.desk ? state.desk.name : '', before: modelBytes(R), queries: P.queries.length, step: t('live.step'), items: P.units.map((u, i) => ({ ...P.items[i], boyut: [...u.members].reduce((a, k) => a + (R.nodes[k].size || 0), 0) })) }; }
function endSum() { const L = state.live, p = L.pre; L.pre = null; L.sum = p && L.tried && L.tried.kesin && state.res ? { ...p, after: modelBytes(state.res), tried: L.tried, backup: L.tried.yedek || '', at: new Date().toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' }) } : null; }
document.addEventListener('click', e => { if (!e.target.closest('#liveSum') || !state.live.sum) return; const d = state.live.sum; download(new Blob([cleanupSummary(t, d, sizeText, lang)], { type: 'text/html;charset=utf-8' }), `${asciiName(d.name.replace(/\.(pbix|pbip)$/i, ''))}-${lang === 'tr' ? 'temizlik-ozeti' : 'cleanup-summary'}.html`); });
/** Gizlenip bekletilenler: kaç gündür gizli, hâlâ kullanılmıyor mu. Silme kararını kullanıcı verir, program kendiliğinden silmez. */
function waitHtml(R, busy) {
  const W = waitingItems(R); if (!W.length) return ''; const k = W.filter(w => w.used), bos = W.length - k.length;
  return `<details class="wait" id="wait" ${state.live.waitOpen ? 'open' : ''}><summary>${esc(t(W[0].gun ? 'wait.title' : 'wait.titleNew', { n: W.length, d: W[0].gun }))}</summary>${k.length ? `<p><b>${esc(t('wait.used', { n: k.length }))}</b></p>` : ''}
    <ul>${W.slice(0, 60).map(w => `<li>${esc(w.item.tur === 'tablo' ? w.item.ad : `${w.item.tablo}[${w.item.ad}]`)} · ${esc(t(w.gun ? 'wait.day' : 'wait.today', { n: w.gun }))}${w.used ? ` · <b>${esc(t('wait.now'))}</b>` : ''}</li>`).join('')}</ul>${W.length > 60 ? `<p>${esc(t('panel.more', { n: W.length - 60 }))}</p>` : ''}
    <div class="btns">${bos ? `<button class="btn" type="button" id="waitSel" ${busy ? 'disabled' : ''}>${esc(t('wait.sel', { n: bos }))}</button>` : ''}<button class="btn" type="button" id="waitShow" ${busy ? 'disabled' : ''}>${esc(t('wait.show', { n: W.length }))}</button></div></details>`;
}
document.addEventListener('toggle', e => { if (e.target.id === 'wait') state.live.waitOpen = e.target.open; }, true);
function liveHtml(R, plan) {
  const L = state.live, sz = plan.units.reduce((s, u) => s + [...u.members].reduce((a, i) => a + (R.nodes[i].size || 0), 0), 0), all = R.nodes.reduce((s, n) => s + (n.size || 0), 0);
  const gain = sz && all ? `<p class="gain" id="gain">${t('live.gain', { mb: esc(sizeText(sz)), p: esc(Math.max(1, Math.round(100 * sz / all))) })}</p>` : '';
  if (!host || notFullyRead(R)) return gain;
  const P = planNow(R), ms = P.items, busy = !!L.busy;
  const undo = L.undo && L.undoKind !== 'duzelt' ? `<button class="btn" type="button" id="liveUndo" ${busy ? 'disabled' : ''}>${esc(t('live.undo', { n: L.undo }))}</button>` : '';
  const msg = L.err ? `<div class="impact warn" role="alert"><b>${esc(L.err)}</b></div>` : L.msg ? `<div class="impact" role="status"><b>${esc(L.msg)}</b></div>` : '';
  const tried = L.tried ? triedHtml(L.tried) : '', dis_ = P.skipped.length ? `<details class="skipped"><summary>${esc(t('live.skip', { n: P.skipped.length }))}</summary><ul>${P.skipped.slice(0, 40).map(x => `<li><b>${esc(x.label)}</b> · ${esc(t('lv.no.' + x.code))}</li>`).join('')}</ul></details>` : '';
  const del = !ms.length ? '' : L.ask ? liveAskHtml(R, P)
    : `<button class="btn primary" type="button" id="liveDel" ${busy ? 'disabled' : ''}>${esc(t('live.del', { list: liveCount(P) }))}</button>`;
  const E = L.ask ? [] : tagPlan(R, selection()), etiket = E.length ? `<button class="btn" type="button" id="liveTag" title="${esc(t('wait.hint'))}" ${busy ? 'disabled' : ''}>${esc(t('wait.hide', { n: E.length }))}</button>` : '';
  const geri = L.undo && L.undoKind === 'duzelt' && L.tagged ? `<button class="btn" type="button" id="liveUndo" ${busy ? 'disabled' : ''}>${esc(t('wait.undo', { n: L.undo }))}</button>` : '';
  return gain + msg + tried + waitHtml(R, busy) + dis_ + (del || undo || etiket || geri ? `<div class="btns" id="live">${del}${etiket}${undo}${geri}</div>` : '');
}
function renderDesk() {
  if (!pencere) return;
  let b = $('#desk'); if (!b) { b = document.createElement('div'); b.id = 'desk'; b.className = 'desk'; $('.modebar').before(b); b.after($('.modebar')); }
  const d = state.desk, at = d && d.savedAt ? new Date(d.savedAt).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  b.innerHTML = `<b class="dname">${esc(d ? d.name : 'Power BI Desktop')}</b><span class="muted dinfo" title="${esc(at ? noteText(t, { code: 'desktopLive', args: { at } }).text : '')}">${esc(at ? t('desk.saved', { at }) : '')}</span>
    <span class="dright">${host ? `<button class="btn" type="button" id="deskRefresh" ${state.live.busy ? 'disabled' : ''}>${esc(t(state.live.busy ? 'desk.busy' : 'desk.refresh'))}</button>` : ''}<button class="link" type="button" id="deskLang" lang="${lang === 'tr' ? 'en' : 'tr'}">${esc(t('lang.switch'))}</button></span>`;
}
const send = m => host.postMessage(m);
function liveBusy(what) { state.live.busy = what; state.live.ask = false; state.live.fix = ''; state.live.err = ''; state.live.tried = null; renderDesk(); renderPanel(); if (state.mode === 'doc') renderDocBody(); }
document.addEventListener('click', e => {
  if (!pencere) return;
  const id = (e.target.closest('button') || {}).id;
  if (id === 'deskLang') { $('#langSwitch').click(); $('#deskLang').focus(); return; }
  const row = e.target.closest('.rowhead'); if (row && !e.target.closest('.pick, button')) { row.querySelector('[data-toggle]').click(); return; }   // satırın her yeri açar
  if (!host || state.live.busy) return;
  if (id === 'deskRefresh') { state.live.msg = ''; liveBusy('refresh'); send({ is: 'yenile' }); }
  if (id === 'liveDel') { state.live.ask = true; state.live.msg = state.live.err = ''; renderPanel(); $('#liveNo').focus({ preventScroll: true }); $('#liveAsk').scrollIntoView({ block: 'start' }); }
  if (id === 'liveTag') { const d = new Date(), gun = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, l = tagPlan(state.res, selection()).map(({ tur, ...x }) => ({ ...x, tur: 'etiket', oge: tur, yeni: gun })); if (!l.length) return; state.live.waitOpen = true; liveBusy('fix'); state.live.tagAsk = 'hide'; send({ is: 'duzelt', duzeltmeler: l }); }
  if (id === 'waitShow') { const l = waitingItems(state.res).map(({ item: { tur, ...x } }) => ({ ...x, tur: 'etiketsil', oge: tur })); liveBusy('fix'); state.live.tagAsk = 'show'; send({ is: 'duzelt', duzeltmeler: l }); }
  if (id === 'waitSel') { waitingItems(state.res).filter(w => !w.used).forEach(w => state.selected.add(w.key)); render(); $('#panel').focus({ preventScroll: true }); }
  if (id === 'liveNo') { state.live.ask = false; renderPanel(); $('#liveDel').focus(); }
  if (id === 'liveYes') { const P = planNow(state.res), bak = $('#liveBak'); if (!P.items.length || (bak && !bak.checked && !deskFile())) return; const kontrol = checkQueries(state.res, P, visualQueries(state.res)), yedek = deskFile() && !!bak && bak.checked; startSum(state.res, P); liveBusy('delete'); send({ is: 'silDene', ogeler: P.items, sorgular: P.queries, kontrol, yedek }); }
  // Sağlık bulgusunu açık modelde düzeltme: önce yapılacakların tamamı gösterilir, onaydan sonra gönderilir. Değerler maskelenmemiş sonuçtan alınır
  const fix = e.target.closest('[data-fix]'); if (fix) { state.live.fix = fix.dataset.fix; state.live.msg = state.live.err = ''; renderDocBody(); $('#fixNo').focus(); return; }
  if (id === 'fixNo') { const c = state.live.fix; state.live.fix = ''; renderDocBody(); const r = document.querySelector(`[data-rule="${c}"]`); if (r) { r.open = true; r.querySelector('[data-fix]').focus(); } }
  if (id === 'fixYes') { const c = e.target.closest('button').dataset.code, d = proposeFixes(state.res).filter(x => x.code === c).map(({ tur, tablo, ad, eski, yeni }) => ({ tur, tablo, ad, eski, yeni })); if (!d.length) return; liveBusy('fix'); send({ is: 'duzelt', duzeltmeler: d }); }
  // Düzenle sekmesi: önce plan gösterilir, onayla gönderilen gösterilenin aynısıdır (pendingEdits)
  const ed = state.edit, goster = k => { ed.ask = k; state.live.msg = state.live.err = ''; renderDocBody(); const b = $('#edNo'); if (b) b.focus(); }, birles = e.target.closest('[data-edmerge]');
  if (birles) { goster('m' + birles.dataset.edmerge); return; }
  if (id === 'edRen') goster('ren');
  if (id === 'edProp') goster('prop');
  if (id === 'edNo') { ed.ask = ''; renderDocBody(); const b = $('#edRen'); if (b) b.focus(); }
  if (id === 'edAll' || id === 'edClear') { const q = foldName(ed.q); if (id === 'edClear') ed.sel.clear(); else editable(state.res).filter(n => !q || [n.name, n.table, n.folder].some(x => foldName(x).includes(q))).forEach(n => ed.sel.add(n.id)); ed.ask = ''; renderDocBody(); $('#' + id).focus(); }
  if (id === 'edYes') { const d = pendingEdits(state.res, ed).edits.map(({ tur, tablo, ad, eski, yeni }) => ({ tur, tablo, ad, eski, yeni })); if (!d.length) return; liveBusy('fix'); send({ is: 'duzelt', duzeltmeler: d }); }
  if (id === 'fixUndo') { liveBusy('undo'); send({ is: 'geri' }); }
  if (id === 'liveUndo') { liveBusy('undo'); send({ is: 'geri' }); }
});
if (host) host.addEventListener('message', e => onHost(e.data).catch(x => { state.live.busy = ''; $('#notices').innerHTML = `<div class="notice err"><b>${esc(t('live.fail', { why: String(x && x.message || x) }))}</b></div>`; renderDesk(); document.documentElement.classList.add('hazir'); }));
async function onHost(m) {
  if (!m || typeof m !== 'object') return;
  const L = state.live;
  if (m.is === 'sonuc') { const f = waiting.get(m.no); waiting.delete(m.no); if (f) f(m); return; }
  if (m.is === 'veri') { L.busy = ''; state.doc.run = state.doc.times = state.doc.tests = state.doc.step = null; L.ask = false; L.fix = ''; L.undo = m.geri || 0; L.undoKind = m.geriTur || 'sil'; L.err = ''; state.edit = { ...yeniEdit(), q: state.edit.q }; L.tried = m.deneme || null; L.msg = m.deneme ? (m.deneme.kesin ? t('live.done', { n: m.deneme.oge }) : '') : m.silinen ? t('live.done', { n: m.silinen }) : m.duzelen ? t(L.tagAsk === 'hide' ? 'wait.done' : L.tagAsk === 'show' ? 'wait.shown' : 'fix.done', { n: m.duzelen }) : m.dondu ? t(m.donen === 'duzelt' ? 'fix.undone' : 'live.undone', { n: m.dondu }) : ''; L.tagged = !!(m.duzelen && L.tagAsk); L.tagAsk = ''; L.sum = null; await loadDesktop(m.veri); if (m.deneme) { endSum(); renderPanel(); } if (m.silinen || m.deneme || m.dondu || m.duzelen) { const p = $('#panel'); p.scrollTop = 0; if (state.mode !== 'doc') p.focus({ preventScroll: true }); } }
  if (m.is === 'ayar') {
    L.busy = ''; const U = state.setUi; U.msg = U.err = ''; state.desk.ayar = m.metin == null ? null : m.metin;
    if (state.deskX) state.deskX.settings = m.metin == null ? [] : [{ name: m.ad, text: m.metin, files: [...(state.desk.files || []), ...state.setBpa] }];
    if (m.kod === 'degisti') U.err = t('set.changed'); else if (m.kod) U.err = t('set.fail', { why: m.kod === 'dosyaYok' ? t('set.noFile') : m.hata || '' }); else { state.setOps = []; state.setLoose = []; U.msg = t('set.saved', { name: m.ad }); }
    readSettings(); applySettings(); render(); const b = $('#setSave'); if (b && state.mode === 'doc') b.focus(); return;
  }
  if (m.is === 'hata') { L.busy = ''; L.ask = false; L.fix = ''; L.err = m.kod === 'degisti' ? t('live.changed') : m.kod === 'baglanti' ? t('live.gone') : t('live.fail', { why: m.metin || '' }); if (m.veri) await loadDesktop(m.veri); else { render(); if (!state.res) { $('#notices').innerHTML = `<div class="notice err"><b>${esc(L.err)}</b></div>`; document.documentElement.classList.add('hazir'); } } }
}
/** Yenileme kullanıcının yerini bozmaz: seçim, süzgeç, sıralama ve açık satırlar adla geri konur. */
function rememberView() {
  const R = state.view; if (!R || !state.desk) return null;
  const lab = k => (k[0] === 't' ? 't|' + R.tables[+k.slice(2)].name : R.nodes[+k.slice(2)].kind + '|' + nodeLabel(R.nodes[+k.slice(2)]));
  return { tab: state.tab, filter: state.filter, q: state.q, limit: state.limit, answered: state.answered.has(state.pi), dtab: state.doc.tab, open: new Set([...state.open].map(lab)), sel: new Set([...state.selected].map(lab)) };
}
function restoreView(v) {
  const R = state.view; if (!v || !R) return;
  Object.assign(state, { tab: v.tab, filter: v.filter, q: v.q, limit: v.limit }); $('#search').value = v.q; state.doc.tab = v.dtab; if (v.answered) state.answered.add(state.pi);
  state.open = new Set(); state.selected = new Set();
  const put = (k, l) => { if (v.open.has(l)) state.open.add(k); if (v.sel.has(l)) state.selected.add(k); };
  R.nodes.forEach(n => put('n:' + n.id, n.kind + '|' + nodeLabel(n))); R.tables.forEach(x => put('t:' + x.id, 't|' + x.name));
  if (v.filter !== 'all' && !itemsOfTab().some(x => x.status === v.filter)) state.filter = 'all';
}
const jumpList = (ids, R) => `<div class="links">${[...ids].map(i => `<button class="jump" type="button" data-jump="n:${esc(i)}">${esc(nodeLabel(R.nodes[i]))}</button>`).join('')}</div>`;
function detailHtml(x, R) {
  const multi = R.reports.length > 1;
  if (x.nodes && Array.isArray(x.nodes)) {
    const mem = x.nodes.map(i => R.nodes[i]).sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
    const jn = i => `<button class="jump" type="button" data-jump="n:${esc(i)}">${esc(nodeLabel(R.nodes[i]))}</button>`, jt = i => `<button class="jump" type="button" data-jump="t:${esc(i)}">${esc(R.tables[i].name)}</button>`;
    const tableUse = [...x.usedByNodes].map(i => `${jn(i)} <span>· ${esc(t('d.formula'))}</span>`).concat([...x.usedByTables].map(i => `${jt(i)} <span>· ${esc(t('d.tableFormula'))}</span>`),
      [...x.mUsedBy].map(i => `${jt(i)} <span>· ${esc(t('what.mquery'))}</span>`), [...x.mUsedByExprs].map(n => `${esc(n)} <span>· ${esc(t('what.mquery'))}</span>`), x.structural.map(s => `${esc(s.label)} <span>· ${esc(t('what.' + s.what))}</span>`));
    return `<div class="detail">
      ${x.calculated && x.expr ? `<div><h3>${esc(t('d.tableFormula'))}</h3>${formulaHtml({ expr: x.expr, uses: new Set() }, R)}</div>` : ''}
      ${tableUse.length ? `<div><h3>${esc(t('d.where'))}</h3><ul class="uses">${tableUse.map(u => `<li>${u}</li>`).join('')}</ul></div>` : ''}
      <div><h3>${esc(t('d.members'))}</h3><ul class="members">${mem.map(m => `<li><span class="cell small" data-s="${esc(m.status)}"></span><button class="jump" type="button" data-jump="n:${esc(m.id)}">${esc(m.name)}</button><span class="muted">${esc(t('kind.' + m.kind))}</span></li>`).join('')}</ul></div>
    </div>`;
  }
  const where = x.usages.map(u => { const s = usageText(t, u, multi); return `<li>${esc(s.place)} <span>· ${esc(s.extra)}</span></li>`; });
  x.structural.forEach(s => where.push(`<li>${esc(s.label)} <span>· ${esc(t('what.' + s.what))}</span></li>`));
  [...new Set(x.textRefs.map(r => r.name))].forEach(nm => where.push(`<li>${esc(nm)} <span>· ${esc(t('d.textRef'))}</span></li>`));
  x.hierarchies.forEach(h => where.push(`<li>${esc(h.name)} <span>· ${esc(t('d.hier'))}</span></li>`));
  const formula = x.kind === 'measure' || x.calculated ? formulaHtml(x, R) : `<p class="muted m0">${esc(t('d.dataColumn'))}</p>`;
  return `<div class="detail">
    <div><h3>${esc(t('d.formula'))}</h3>${formula}</div>
    ${where.length ? `<div><h3>${esc(t('d.where'))}</h3><ul class="uses">${where.join('')}</ul></div>` : ''}
    ${x.unresolved.length ? `<div><h3>${esc(t('d.broken'))}</h3><ul class="uses">${x.unresolved.map(u => `<li>${esc(u)}</li>`).join('')}</ul></div>` : ''}
    ${x.duplicates.length ? `<div><h3>${esc(t('d.dups'))}</h3>${jumpList(x.duplicates, R)}</div>` : ''}
    ${x.sameExpr.length ? `<div><h3>${esc(t('d.sameExpr'))}</h3>${jumpList(x.sameExpr, R)}</div>` : ''}
    ${x.usedBy.size ? `<div><h3>${esc(t('d.usedBy'))}</h3>${jumpList(x.usedBy, R)}</div>` : ''}
    ${x.uses.size ? `<div><h3>${esc(t('d.uses'))}</h3>${jumpList(x.uses, R)}</div>` : ''}
    ${R.hasModel && x.origin !== 'reportOnly' ? `<div class="btns"><button class="btn" type="button" data-lin="node:${esc(x.id)}">${esc(t('d.lineage'))}</button>${CANDIDATE(x.status) ? `<button class="btn" type="button" data-keep="${esc(x.id)}">${esc(t(keptBy(x) ? 'set.unkeep' : 'set.keep'))}</button>` : ''}</div>` : ''}
  </div>`;
}
function renderList() {
  const R = state.view;
  $('#selCand').textContent = t(state.q.trim() || state.filter !== 'all' ? 'selCandHits' : 'selCand');
  if (!R) { $('#list').innerHTML = ''; $('#more').innerHTML = ''; return; }
  const rows = listed(sorted(), state.filter, state.q);
  const shown = rows.slice(0, state.limit);
  renderHead();
  $('#list').innerHTML = shown.length ? shown.map(x => {
    const k = rowKey(x), open = state.open.has(k), isTable = k[0] === 't';
    const tags = [];
    if (x.tag) tags.push(`<span class="tag wait">${esc(t('tag.wait'))}</span>`); else if (x.hidden) tags.push(`<span class="tag">${esc(t('tag.hidden'))}</span>`);
    if (!isTable && x.kind === 'column' && x.calculated) tags.push(`<span class="tag">${esc(t('tag.calc'))}</span>`);
    if (!isTable && x.origin === 'report') tags.push(`<span class="tag">${esc(t('tag.reportMeasure'))}</span>`);
    if (!isTable && x.duplicates && x.duplicates.length) tags.push(`<span class="tag dup">${esc(t('tag.dup'))}</span>`);
    const kept = CANDIDATE(x.status) && keptBy(x); if (kept) tags.push(`<span class="tag" title="${esc(kept.reason || '')}">${esc(t('set.kept'))}</span>`);
    if (!isTable && x.unresolved.length && R.hasModel) tags.push(`<span class="tag bad">${esc(t('tag.broken'))}</span>`);
    const sub = isTable ? '' : (x.table ? esc(x.table) + ' · ' : '');
    const disabled = (!isTable && x.origin === 'reportOnly') || !R.hasModel;
    return `<li class="row" id="row-${esc(k.replace(':', '-'))}">
      <div class="rowhead">
        <label class="pick"><input type="checkbox" id="sel-${esc(k.replace(':', '-'))}" data-sel="${esc(k)}" ${state.selected.has(k) ? 'checked' : ''} aria-label="${esc(t('row.select', { name: itemLabel(x) }))}" ${disabled ? 'disabled' : ''}></label>
        <button class="rowmain" type="button" data-toggle="${esc(k)}" aria-expanded="${esc(open)}">
          <span class="rowname">${esc(x.name)}${tags.join('')}</span>
          <span class="rowwhy">${sub}${esc(reasonText(t, x.reason))}</span>
        </button>
        ${pencere ? `<span class="c-table" title="${esc(x.table || '')}">${esc(isTable ? '' : x.table)}</span><span class="c-kind">${esc(kindOf(x))}</span>` : ''}
        <span class="pill" data-s="${esc(x.status)}">${esc(t('st.' + x.status))}</span>
        ${pencere ? `<span class="c-num">${useCount(x)}</span><span class="c-num">${sizeOf(x) ? esc(sizeText(sizeOf(x))) : ''}</span><span class="c-why" title="${esc(reasonText(t, x.reason))}">${esc(reasonText(t, x.reason))}</span>` : ''}
      </div>
      ${open ? detailHtml(x, R) : ''}
    </li>`;
  }).join('') : `<li class="empty">${esc(t('empty'))}</li>`;
  $('#more').innerHTML = rows.length > shown.length ? `<button class="btn morebtn" type="button" id="showMore">${esc(lang === 'tr' ? `${rows.length - shown.length} öğe daha göster` : `Show ${rows.length - shown.length} more`)}</button>` : '';
}
function selection() {
  return [...state.selected].map(k => ({ kind: k[0] === 't' ? 'table' : 'node', id: +k.slice(2) }));
}
function renderPanel() {
  const R = state.res, go = $('#toPanel');
  go.hidden = !R || !state.selected.size; go.textContent = t('panel.jump', { n: state.selected.size });
  if (!R) { $('#panel').innerHTML = `<h2>${esc(t('panel.title'))}</h2><p class="muted">${esc(t('panel.empty'))}</p>`; return; }
  // Okunamayan yer varken silme sırası, "bozulan bir şey yok" ve betik verilmez (olcu-elegi-3-04)
  const stop = notFullyRead(R);
  if (stop && state.selected.size) {
    $('#panel').innerHTML = `<h2>${esc(t('panel.title'))}</h2>
      <div class="impact warn" id="panelStop"><b>${esc(t('stop.' + stop))}</b><span>${esc(t('stop.why'))}</span></div>
      <button class="btn" type="button" data-copy="tsv">${esc(t('btn.tsv'))}</button>
      <div class="copied" id="copied" role="status"></div>
      <textarea id="out" readonly hidden aria-label="${esc(t('out.label'))}"></textarea>`;
    return;
  }
  const plan = removalPlan(R, selection()), secret = plan.units.length ? scriptWarning(t, teScript(R, plan, t)) : '';
  const warn = plan.warnings.map(w => {
    if (w.code === 'bareTail') return esc(t('w.bareTail', { n: w.n }));
    if (w.code === 'breaks') return t('w.breaks', { label: esc(w.label), names: esc(listNames(t, w.names, 3)) });
    if (w.code === 'inReport') return t('w.inReport', { label: esc(w.label), n: w.n });
    return t('w.structural', { label: esc(w.label), what: esc(t('what.' + w.what) + (w.what !== 'relationship' && w.detail ? ` (${w.detail})` : '')) });
  });
  const hasReport = plan.units.some(u => u.kind === 'node' && R.nodes[u.id].origin === 'report');
  const hasData = plan.units.some(u => u.kind === 'node' && R.nodes[u.id].kind === 'column' && !R.nodes[u.id].calculated);
  const ask = askReports() ? `<div class="impact part" id="askReports"><b>${esc(t('ask.title'))}</b><span>${esc(t(R.reports.length ? 'ask.text' : 'ask.none'))}</span>
      <div class="btns"><button class="btn" type="button" id="askAdd">${esc(t('ask.add'))}</button><button class="btn" type="button" id="askNo">${esc(t('ask.no'))}</button></div></div>` : '';
  $('#panel').innerHTML = `<h2>${esc(t('panel.title'))}</h2>
    ${ask}${pencere ? liveHtml(R, plan) : ''}
    ${plan.units.length ? `
      <p class="muted">${esc(t('panel.count', { n: plan.units.length }))}</p>
      <ol class="order">${plan.labels.map(l => `<li>${esc(l)}</li>`).join('')}</ol>
      ${warn.length ? `<div class="impact warn"><b>${esc(t('panel.warn'))}</b><ul>${warn.slice(0, 6).map(w => `<li>${w}</li>`).join('')}</ul>${warn.length > 6 ? `<span>${esc(t('panel.more', { n: warn.length - 6 }))}</span>` : ''}</div>`
        : ask ? '' : `<div class="impact"><b>${esc(t('panel.safe'))}</b><span>${esc(t('panel.safeSub'))}</span></div>`}
      ${secret ? `<div class="impact warn" id="scriptSecret"><b>${esc(secret)}</b></div>` : ''}
      <div class="btns">
        <button class="btn${host ? '' : ' primary'}" type="button" data-copy="script">${esc(t('btn.script'))}</button>
        ${hasData ? `<button class="btn" type="button" data-copy="pq">${esc(t('btn.pq'))}</button>` : ''}
        <button class="btn" type="button" data-copy="list">${esc(t('btn.list'))}</button>
      </div>
      ${hasData ? `<p class="muted fs13">${esc(t('panel.pqNote'))}</p>` : ''}
      ${hasReport ? `<p class="muted fs13">${esc(t('panel.reportNote'))}</p>` : ''}
    ` : warn.length ? `<div class="impact warn"><b>${esc(t('panel.warn'))}</b><ul>${warn.map(w => `<li>${w}</li>`).join('')}</ul></div>` : `<p class="muted">${esc(t('panel.empty'))}</p>`}
    <button class="btn" type="button" data-copy="tsv">${esc(t('btn.tsv'))}</button>
    <div class="copied" id="copied" role="status"></div>
    <textarea id="out" readonly hidden aria-label="${esc(t('out.label'))}"></textarea>
    ${plan.units.length && R.hasModel && R.source && !pencere ? cleanHtml(R) : ''}`;
}

/* ---------- Temizlenmiş kopya ---------- */
function resetClean() { if (state.clean && state.clean.url) URL.revokeObjectURL(state.clean.url); state.clean = null; }
function cleanHtml(R) {
  const fmt = R.source.format;
  let body;
  if (fmt === 'pbix') body = `<p class="muted fs135">${t('c.pbix')}</p>`;
  else {
    const c = state.clean;
    body = `<p class="muted fs135">${esc(t('c.lead'))}</p>
      <button class="btn" type="button" id="buildClean" ${c && c.busy ? 'disabled' : ''}>${esc(c && c.busy ? t('c.busy') : t('c.btn'))}</button>`;
    if (c && c.err) body += `<div class="impact warn"><b>${esc(t('c.err', { why: c.err }))}</b></div>`;
    if (c && c.none) body += `<p class="muted fs135">${esc(t('c.none'))}</p>`;
    if (c && c.v) {
      body += cleanResultHtml(t, c);
    }
    if (c && c.plan && c.plan.skipped.length) {
      body += `<details class="skipped"><summary>${esc(t('c.skippedTitle', { n: c.plan.skipped.length }))}</summary><ul>${c.plan.skipped.slice(0, 40).map(x => `<li><b>${esc(x.label)}</b> · ${esc(t('sk.' + x.code, { detail: x.code === 'structural' ? t('what.' + x.detail) : x.detail }))}</li>`).join('')}${c.plan.skipped.length > 40 ? `<li>…</li>` : ''}</ul></details>`;
    }
  }
  return `<div class="cleanbox"><h2>${esc(t('c.title'))}</h2>${body}</div>`;
}
const asciiName = x => x.replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => ({ ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' }[ch])).normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim() || 'model';
async function buildClean() {
  const R = state.res; resetClean(); state.clean = { busy: true }; renderPanel();
  try {
    const plan = cleanupPlan(R, selection());
    if (!plan.removedUnits.length) { state.clean = { none: true, plan }; renderPanel(); return; }
    const out = await buildCleanFiles(R, plan.rm);
    const v = await verifyCopy(R, R.source.group, out, plan);
    const bytes = await packCopy(R.source.group, out, window.JSZip);
    // Dosya adında Türkçe ve özel karakter kullanma: bazı tarayıcı ve sistemler adı bozar
    const ascii = asciiName;
    const base = ascii(R.source.group.label.replace(/\.(pbit|zip)$/i, ''));
    const name = R.source.format === 'pbit' ? `${base}.${lang === 'tr' ? 'temiz' : 'clean'}.pbit` : `${base}-${lang === 'tr' ? 'temiz' : 'clean'}.zip`;
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    state.clean = { plan, v, url, name, bytes };
  } catch (e) { state.clean = { err: redactSecrets(String(e && e.message || e), 'text') }; }
  renderPanel();
}
function renderMode() {
  document.querySelectorAll('[data-mode]').forEach(b => { b.setAttribute('aria-selected', String(b.dataset.mode === state.mode)); b.tabIndex = b.dataset.mode === state.mode ? 0 : -1; });
  const doc = state.mode === 'doc';
  $('#docmode').hidden = !doc; document.querySelector('.verdict').hidden = doc; $('#work').hidden = doc;
}
function renderDoc() {
  if (state.mode !== 'doc') return;
  $('#docScope').textContent = state.sample ? t('scope.sample') : '';
  $('#docBody').setAttribute('aria-labelledby', 'dtab-' + state.doc.tab);
  const d = docData();
  if (!d) { $('#docHead').textContent = ''; $('#docBody').innerHTML = ''; $('#dtabs').innerHTML = ''; $('#exportBox').innerHTML = ''; $('#docNotices').innerHTML = notesHtml(state.loadNotes); return; }
  $('#docHead').innerHTML = docHeadHtml(t, d.R, d.L);
  $('#docNotices').innerHTML = notesHtml(state.loadNotes);
  $('#exportBox').innerHTML = d.R.hasModel ? exportHtml(t, state.doc) : '';
  docLive(); $('#dtabs').innerHTML = d.R.hasModel ? docTabsHtml(t, state.doc) : '';
  $('#docBody').innerHTML = docBodyHtml(t, d.R, d.L, d.EX, state.doc); diagramHint();
}
/** Diyagram kutusuna sığmıyorsa yana kaydırılabildiği yazılır (gizli kaydırma çubuğunda başka işaret yok). */
function diagramHint() { const w = document.querySelector('.diagramwrap'), h = $('#dgHint'); if (w && h) h.hidden = w.scrollWidth <= w.clientWidth + 1; }
window.addEventListener('resize', diagramHint);
const yeniEdit = () => ({ ask: '', id: null, name: '', sel: new Set(), q: '', folder: '', format: '', description: '', hidden: '' });
state.edit = yeniEdit(); state.renCopy = {};
function docLive() { state.doc.live = host ? { ...state.live, ask: state.live.fix || '' } : null; state.doc.edit = state.edit; state.doc.copy = !host && state.res && state.res.hasModel && state.res.source && ['tmdl', 'pbit', 'bim'].includes(state.res.source.format) && state.res.source.group ? state.renCopy : null; state.doc.set = { ...state.setUi, dirty: state.setOps.length, names: state.setNames || [], host: !!host, ms: msOn() }; state.doc.liveRes = host ? state.res : null; if (!host && !state.doc.copy && state.doc.tab === 'edit') state.doc.tab = 'lineage'; }
// Yazılan değer çizimler arasında durur; alan değişince eski plan ekrandan kalkar (gösterilenden başkası uygulanmasın)
document.addEventListener('input', e => {
  const el = e.target, ed = state.edit, alan = { edId: 'id', edName: 'name', edFolder: 'folder', edFormat: 'format', edDesc: 'description', edHidden: 'hidden' }[el.id];
  if (alan && state.doc.copy) { resetRename(); document.querySelectorAll('#docBody .impact, #rcSave').forEach(x => x.remove()); }
  if (alan) { ed[alan] = alan === 'id' ? (el.value === '' ? null : +el.value) : el.value; if (alan === 'id' && ed.id != null) { ed.name = state.res.nodes[ed.id].name; $('#edName').value = ed.name; if (state.doc.copy) { renderDocBody(); $('#edId').focus(); return; } } }
  else if (el.dataset && el.dataset.edsel) { if (el.checked) ed.sel.add(+el.dataset.edsel); else ed.sel.delete(+el.dataset.edsel); $('#edProp').textContent = t('ed.previewN', { n: ed.sel.size }); }
  else if (el.id === 'edSearch') { ed.q = el.value; const at = el.selectionStart; renderDocBody(); const y = $('#edSearch'); y.focus(); y.setSelectionRange(at, at); return; } else return;
  if (ed.ask) { ed.ask = ''; const b = $('#edAsk') || document.querySelector('#docBody [role=alert]'); if (b) b.remove(); }
});
function renderDocBody() { docLive(); const d = docData(); if (!d) return; const ad = x => x.dataset.rule || x.id, acik = new Set([...document.querySelectorAll('#docBody details[open]')].map(ad)); $('#docBody').innerHTML = docBodyHtml(t, d.R, d.L, d.EX, state.doc); document.querySelectorAll('#docBody details').forEach(x => { if (ad(x) && acik.has(ad(x))) x.open = true; }); }   // kullanıcının açtığı kart kapanmasın
function render() { renderDesk(); renderMode(); renderTop(); renderList(); renderPanel(); renderDoc(); }
function setMode(m, opts = {}) {
  state.mode = m; renderMode(); if (m === 'doc') renderDoc(); else { renderTop(); renderList(); renderPanel(); }
  try { history.replaceState(null, '', m === 'doc' ? '#' + (lang === 'tr' ? 'belgele' : 'document') : location.pathname + location.search); } catch (e) { /* çerçeve izin vermeyebilir */ }
  if (opts.focus !== false) {
    const el = document.querySelector(`[data-mode="${m}"]`); if (el) el.focus({ preventScroll: true });
    // Telefonda mod içeriği ilk ekranın altında kalıyordu: seçim çubuğunu üste getir
    const bar = $('#modes'); if (bar && bar.getBoundingClientRect().top > innerHeight * 0.35) bar.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}
/** Belgele: bir başlangıçtan soyağacını aç */
function openLineage(kind, id) {
  docData(); state.doc.tab = 'lineage'; state.doc.start = { kind, id };
  if (state.mode !== 'doc') setMode('doc', { focus: false }); else renderDoc();
  const on = document.querySelector('.lchip.on') || $('#linStart'); if (on) on.focus({ preventScroll: true }); // ekran yeniden çizildi: klavye odağı seçilen öğede kalır
  const g = $('#docBody'); if (g) g.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-ok],[data-okundo],[data-keep],#okNo,#setDown,#setLoad,#setSave'); if (!el || !state.view) return;
  const U = state.setUi, R = state.view, ciz = sec => { renderDocBody(); const b = sec && document.querySelector(sec); if (b) b.focus(); };
  if (el.dataset.ok) { U.ask = el.dataset.ok + '|' + el.dataset.i; U.open = el.dataset.ok; U.msg = U.err = ''; ciz('#okReason'); return; }
  if (el.id === 'okNo') { const [c, i] = U.ask.split('|'); U.ask = ''; ciz(`[data-ok="${CSS.escape(c)}"][data-i="${i}"]`); return; }
  if (el.dataset.okundo) { const a = state.settings && state.settings.accepted[+el.dataset.okundo]; if (!a) return; decide({ del: a }); U.open = 'done'; ciz('#setDown'); renderList(); return; }
  if (el.dataset.keep) { const n = R.nodes[+el.dataset.keep], a = keptBy(n), k = key('node', n.id); decide(a ? { del: a } : { add: { rule: 'unused', item: nodeKeys(n)[0], model: R.label, reason: '', until: '' } }); if (!a) state.selected.delete(k); resetClean(); renderList(); renderPanel(); renderDoc(); const b = document.querySelector(`[data-keep="${n.id}"]`); if (b) b.focus(); return; }
  if (el.id === 'setDown') { download(new Blob([settingsText(state.settings || emptySettings())], { type: 'application/json;charset=utf-8' }), SETTINGS_FILE); U.msg = t('set.downed'); U.err = ''; ciz('#setDown'); return; }
  if (el.id === 'setLoad') { $('#setInput').click(); return; }
  if (el.id === 'setSave' && host && !state.live.busy) { U.msg = U.err = ''; state.setSent = settingsText(state.settings || emptySettings()); liveBusy('save'); send({ is: 'ayar', metin: state.setSent, onceki: state.desk ? state.desk.ayar : null }); }
});
// Sağlık: formülü bulgunun altında aç, konuya git, bulgularda ara
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fx],[data-hg]'); if (!b || !state.view) return;
  if (b.dataset.hg) { const h = document.getElementById('hg-' + b.dataset.hg); if (h) { h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return; }
  const li = b.closest('li'), eski = li.querySelector('pre.hfx'), n = state.view.nodes[+b.dataset.fx]; b.setAttribute('aria-expanded', String(!eski)); b.textContent = t(eski ? 'hl.fx' : 'hl.fxHide');
  if (eski) { eski.remove(); return; } const pre = document.createElement('pre'); pre.className = 'dax hfx'; pre.tabIndex = 0; pre.innerHTML = proofHtml(n && n.expr, b.dataset.p); li.append(pre); const m = pre.querySelector('mark'); if (m) pre.scrollTop = Math.max(0, m.offsetTop - pre.offsetTop - 40);
});
let hFindWait = 0;
document.addEventListener('input', e => { if (e.target.id !== 'hFind') return; const v = e.target.value; clearTimeout(hFindWait); hFindWait = setTimeout(() => { const at = $('#hFind') ? $('#hFind').selectionStart : v.length; state.setUi.q = v; renderDocBody(); const i = $('#hFind'); if (i) { i.focus(); i.setSelectionRange(at, at); } }, 180); });
document.addEventListener('submit', e => {
  const f = e.target.closest('#okForm'); if (!f) return; e.preventDefault();
  const bul = checkedHealth(state.view).found.find(x => x.code === f.dataset.code); if (!bul) return;
  decide({ add: { rule: bul.code, item: itemKey(bul.items[+f.dataset.i] ?? ''), model: state.view.label, reason: $('#okReason').value.trim(), until: $('#okUntil').value } });
  state.setUi.open = bul.code; renderDocBody(); const b = document.querySelector(`[data-ok="${CSS.escape(bul.code)}"]`) || $('#setDone summary'); if (b) b.focus();
});
$('#setInput').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 5e6 || !addSettingsText(f.name, await f.text())) { state.setUi.err = f.size > 5e6 ? noteText(t, { code: 'tooLarge', args: { name: f.name } }).title : noteText(t, state.loadNotes[0]).title; state.loadNotes = []; } render(); renderPanel(); });
/** Microsoft'un hazır kuralları: kutu işaretlenince ayar dosyasına "bpaFiles": ["microsoft"] olarak yazılır */
const msOn = () => state.setBpa.some(b => b.name === MS_NAME) || !!(state.settings && state.settings.raw && (state.settings.raw.bpaFiles || []).some(b => String(b).toLowerCase() === MS_NAME));
document.addEventListener('change', e => {
  if (e.target.id === 'msRules') { const on = e.target.checked, dosyada = !on && !state.setBpa.some(b => b.name === MS_NAME); if (dosyada) state.setUi.err = t('set.msInFile'); else state.setBpa = on ? [...state.setBpa, { name: MS_NAME, text: MS_RULES }] : state.setBpa.filter(b => b.name !== MS_NAME); if (!dosyada) Object.assign(state.setUi, { msg: t(on ? 'set.msOn' : 'set.msOff'), err: '' }); readSettings(); applySettings(); renderDocBody(); const b = $('#msRules'); if (b) b.focus(); }
  if (e.target.id === 'stepBy') { state.doc.stepBy = +e.target.value; state.doc.run = state.doc.run ? { ...state.doc.run, total: null, by: null, says: [], times: null } : null; renderDocBody(); const b = $('#stepBy'); if (b) b.focus(); }
});
/** Kopyalanan sorgu maskelenmemiş formülden kurulur; ekrandaki maskeli olabilir */
async function copyQuery(text, msg, pre) {
  const m = $(msg); try { await navigator.clipboard.writeText(text); m.textContent = t('dbg.copied'); }
  catch { m.textContent = t('dbg.select'); const p = pre && $(pre); if (p) { p.textContent = text; getSelection().selectAllChildren(p); p.focus(); } }
}
/* Power BI penceresinde açık raporda sorgu: yalnız okur. Sorgular sırayla gider, pencere aynı anda tek iş yapar. */
const waiting = new Map(); let askNo = 0;
const ask = (dax, o = {}) => new Promise(r => { const no = ++askNo; waiting.set(no, r); send({ is: 'sorgu', no, dax, rol: o.role || '', kullanici: o.user || '', soguk: !!o.cold }); });
function working(on) { state.live.busy = on ? 'run' : ''; renderDesk(); if (state.mode === 'doc') renderDocBody(); }
/** Ekrandaki kutunun sorgusu. Çalışan ve kopyalanan sorgu maskelenmemiş formülden kurulur. */
function stepNow(id, skip) { const D = state.doc, o = D.run && D.run.id === id ? D.run : {}, N = state.res.nodes; return { o, q: stepQuery(state.res, id, t, breakdowns(state.res, id)[D.stepBy || 0] || [], { deep: o.deep ? 3 : 0, filters: (o.cell || []).map(([c, v]) => [N[c.id], v]), skip: skip || (o.skip ? new Set(o.skip.map(b => b.no)) : null) }) }; }
async function runSteps(id) {
  if (!host || state.live.busy) return; const D = state.doc; if (!D.run || D.run.id !== id) D.run = { id }; const o = D.run, ben = D.run; Object.assign(o, { total: null, by: null, says: [], err: '', times: null, skip: null }); working(true);
  const r = await runStepQuery(async dax => { const k = await ask(dax, ben); return { error: k.hata || '', rows: k.satirlar || [] }; }, skip => stepNow(id, skip).q);
  ben.err = r.error; ben.skip = r.bad.length ? r.bad : null; ben.total = r.total; ben.by = r.by; ben.says = [...(r.total ? readSteps(r.q, r.total, t) : []), ...r.bad.map(b => t('dbg.r.bad', { x: b.name, why: b.why }))];
  working(false); const x = $('#stepRun'); if (x) x.focus();
}
async function timeSteps(id) {
  if (!host || state.live.busy) return; const { q } = stepNow(id), ben = state.doc.run; ben.times = []; working(true);
  for (const dax of q.each.slice(0, 30)) { const r = await ask(dax, { ...ben, cold: true }); if (state.doc.run !== ben) break; ben.times.push(r.hata ? '!' : r.ms); renderDocBody(); }
  working(false);
}
async function timeVisuals() {
  if (!host || state.live.busy) return; const l = visualQueries(state.res).slice(0, 200), T = state.doc.times = { n: l.length, rows: [], busy: true }; working(true);
  for (const v of l) { if (!T.busy || state.doc.times !== T) break; let r = await ask(v.dax, { cold: true }); if (r.hata && v.plain !== v.dax) r = await ask(v.plain, { cold: true }); T.rows.push({ page: v.page, visual: v.visual, meas: v.meas.map(m => m.name), ms: r.ms, err: r.hata }); if (state.mode === 'doc' && state.doc.tab === 'pages') renderDocBody(); }
  T.busy = false; working(false);
}
async function runTests() {
  if (!host || state.live.busy) return; const q = testQuery(state.res, state.settings.tests, t), kotu = q.bad.length ? ' ' + t('tst.bad', { list: q.bad.map(b => `${b.name}: ${b.why}`).join(', ') }) : ''; if (!q.rows.length) { state.doc.tests = { msg: kotu }; renderDocBody(); return; }
  working(true); const r = await runTestQuery(async dax => { const k = await ask(dax); return { error: k.hata || '', rows: k.satirlar || [] }; }, state.res, q, t); state.doc.tests = r.error ? { msg: t('dbg.err', { why: r.error }) } : { rows: r.rows, msg: t('tst.sum', { ok: r.rows.filter(k => k[4] === t('tst.ok')).length, n: r.rows.length + q.bad.length }) + kotu + r.failed.map(b => ' ' + t('dbg.err', { why: `${b.name}: ${b.why}` })).join('') }; working(false);
}
const runOpt = (id, o) => { const D = state.doc, eski = D.run && D.run.id === id ? D.run : { id }; D.run = { ...eski, total: null, by: null, says: [], err: '', times: null, skip: null, ...o }; };
document.addEventListener('change', e => {
  const k = e.target.id, id = state.doc.step; if (id == null || !['stepDeep', 'stepRole', 'stepUser'].includes(k)) return;
  runOpt(id, k === 'stepDeep' ? { deep: e.target.checked } : k === 'stepRole' ? { role: e.target.value } : { user: e.target.value.trim() }); renderDocBody(); const b = $('#' + k); if (b && k !== 'stepUser') b.focus();
});
document.addEventListener('click', e => {
  const hit = x => e.target.closest(x), s = hit('[data-step]'), c = hit('#stepCopy'), q = hit('#testCopy'), h = hit('[data-cell]'); if (!state.res) return;
  if (s) { const id = +s.dataset.step; state.doc.step = state.doc.step === id ? null : id; state.doc.stepBy = 0; state.doc.run = null; renderDocBody(); const b = document.querySelector(`[data-step="${id}"]`); if (b) b.focus(); }
  if (c) copyQuery(stepNow(+c.dataset.id).q.dax, '#stepMsg', '#stepDax');
  if (hit('#stepRun')) runSteps(+hit('#stepRun').dataset.id);
  if (hit('#stepTime')) timeSteps(+hit('#stepTime').dataset.id);
  if (hit('#timesRun')) timeVisuals();
  if (hit('#timesStop') && state.doc.times) state.doc.times.busy = false;
  if (hit('#testRun')) runTests();
  // Kırılımdaki bir satır: görselin o hücresi açılır, çağrılan ölçülere kadar inilir
  if (h && state.doc.run && state.doc.run.by) { const id = state.doc.step, cols = breakdowns(state.res, id)[state.doc.stepBy || 0] || [], r = state.doc.run.by[+h.dataset.cell]; runOpt(id, { cell: cols.map((x, i) => [x, r[i]]), deep: true }); runSteps(id); }
  if (hit('#cellNo')) { runOpt(state.doc.step, { cell: [] }); renderDocBody(); const b = $('#stepRun') || $('#stepCopy'); if (b) b.focus(); }
  if (q) { const r = testQuery(state.res, state.settings.tests, t); if (r.rows.length) copyQuery(r.dax, '#testMsg').then(() => { if (r.bad.length) $('#testMsg').textContent += ' ' + t('tst.bad', { list: r.bad.map(b => `${b.name}: ${b.why}`).join(', ') }); }); else $('#testMsg').textContent = t('tst.bad', { list: r.bad.map(b => `${b.name}: ${b.why}`).join(', ') }); }
});
/* ---------- Devir belgesi ---------- */
function exportDoc(kind) {
  const d = docData(); if (!d || !d.R.hasModel) return;
  const meta = { by: state.doc.by, to: state.doc.to, date: yerelGun(), file: state.sample ? sampleName(lang) : docFileName(state.projects, state.pi, state.extractions) };
  const ascii = x => x.replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => ({ ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' }[ch])).normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim() || 'model';
  const base = ascii((meta.file.split(',')[0] || 'model').replace(/\.(pbix|pbit|pbip|zip)$/i, '')) + (lang === 'tr' ? '-devir-belgesi' : '-handover');
  if (kind === 'md') {
    const text = handoverMarkdown(t, d.R, d.L, d.EX, meta), name = base + '.md';
    download(new Blob([text], { type: 'text/markdown;charset=utf-8' }), name);
    state.doc.msg = t('ex.done', { name });
  } else {
    const html = handoverHtml(t, d.R, d.L, d.EX, meta, lang), name = base + '.html';
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
    state.doc.msg = t('ex.doneHtml', { name });
  }
  const m = $('#exMsg'); if (m) m.textContent = state.doc.msg;
}
async function download(blob, name) {
  let dl = null;
  try { dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) { try { await dl.save({ filename: name, data: blob }); } catch (e) { /* kullanıcı vazgeçti */ } return; }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ---------- Kopyalama ---------- */
function outputs(kind) {
  const R = state.res, plan = removalPlan(R, selection());
  if (kind === 'list') return plan.labels.map((l, i) => `${i + 1}. ${l}`).join('\n');
  if (kind === 'script') return teScript(R, plan, t).script;
  if (kind === 'pq') return teScript(R, plan, t).powerQuery;
  return resultTsv(t, R);
}
async function copyOut(kind) {
  const text = outputs(kind), out = $('#out'), msg = $('#copied');
  try { await navigator.clipboard.writeText(text); msg.textContent = t('copied.' + kind); out.hidden = true; }
  catch (e) { out.hidden = false; out.value = text; out.focus(); out.select(); msg.textContent = t('copied.fail'); }
}

/* ---------- Olaylar ---------- */
function jumpTo(k) {
  const R = state.res; if (!R) return;
  const isTable = k[0] === 't', id = +k.slice(2);
  state.tab = isTable ? 'table' : R.nodes[id].kind; state.filter = 'all'; state.q = ''; $('#search').value = '';
  const idx = sorted().findIndex(x => rowKey(x) === k); if (idx >= state.limit) state.limit = idx + 1;
  state.open.add(k); renderTop(); renderList();
  const el = document.getElementById('row-' + k.replace(':', '-'));
  if (el) { el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el.querySelector('.rowmain').focus({ preventScroll: true }); }
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-jump],[data-toggle],[data-filter],[data-copy],[data-tab],[data-sort],[data-groups],#askAdd,#askNo,#showMore'); if (!el) return;
  if (el.id === 'showMore') { state.limit += PAGE; renderList(); return; }
  if (el.dataset.groups) { const k = el.dataset.groups; state.allGroups.has(k) ? state.allGroups.delete(k) : state.allGroups.add(k); renderTop(); document.querySelector(`[data-groups="${k}"]`).focus(); return; }
  if (el.id === 'askAdd') { $('#fileInput').click(); return; }
  if (el.id === 'askNo') { state.answered.add(state.pi); if (!state.selected.size) selectCandidates(); resetClean(); renderList(); renderPanel(); $('#panel').focus({ preventScroll: true }); return; }
  if (el.dataset.jump) { jumpTo(el.dataset.jump); return; }
  if (el.dataset.toggle) { const k = el.dataset.toggle; state.open.has(k) ? state.open.delete(k) : state.open.add(k); renderList(); const b = document.querySelector(`[data-toggle="${esc(k)}"]`); if (b) b.focus(); return; }
  if (el.dataset.sort) { const k = el.dataset.sort; state.sort = { k, dir: state.sort.k === k ? -state.sort.dir : (k === 'uses' || k === 'size') ? -1 : 1 }; state.limit = PAGE; renderList(); $(`[data-sort="${k}"]`).focus(); return; }
  if (el.dataset.tab) { state.tab = el.dataset.tab; state.filter = 'all'; state.limit = PAGE; renderTop(); renderList(); document.querySelector(`[data-tab="${esc(state.tab)}"]`).focus(); return; }
  if (el.dataset.filter) { state.filter = el.dataset.filter; state.limit = PAGE; renderTop(); renderList(); const b = document.querySelector(`[data-filter="${esc(state.filter)}"]`); if (b) b.focus({ preventScroll: true }); return; }
  if (el.dataset.copy) copyOut(el.dataset.copy);
});
document.addEventListener('click', e => {
  if (e.target.closest('#toPanel')) { const p = $('#panel'); p.focus({ preventScroll: true }); p.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  const x = e.target.closest('[data-drop]'); if (x) dropFile(+x.dataset.drop);
});
/** Yüklenen dosyalardan birini çıkarır; bakılan model duruyorsa ekranda kalır. */
function dropFile(i) {
  const p = state.projects[state.pi], keep = state.extractions.find((x, j) => j !== i && p && p.source && x.source === p.source.group);
  state.extractions.splice(i, 1); state.loadNotes = [];
  if (!state.extractions.length) loadSample(); else { setProjects(state.extractions, keep ? [keep] : []); render(); }
  ($(`[data-drop="${Math.min(i, state.extractions.length - 1)}"]`) || $('#pickFile')).focus();
}
/** Yeni ad: model ve raporun birlikte değiştiği kopya; doğrulamadan geçmeyen kopya indirilmez */
function resetRename() { if (state.renCopy.url) URL.revokeObjectURL(state.renCopy.url); state.renCopy = {}; }
async function buildRenameCopy() {
  const R = state.res, ed = state.edit, n = ed.id == null ? null : R.nodes[ed.id], ad = ed.name.trim(), block = copyRenameBlock(R, n, ad); resetRename(); if (block) { state.renCopy = { block }; renderDocBody(); return; }
  state.renCopy = { busy: true }; renderDocBody(); let c;
  try {
    const out = await buildRename(R, n, ad), v = await verifyRename(R, n, ad, out);
    if (!v.ok) c = { problems: v.problems.map(x => redactSecrets(x, 'text')) };
    else { const src = R.source, zip = src.group && !/^(?:bim)$/.test(src.format), bytes = zip ? await packCopy(src.group, out, window.JSZip) : [...out.changed.values()][0], ek = lang === 'tr' ? 'yeni-ad' : 'renamed', kok = asciiName((src.group ? src.group.label : 'model').replace(/\.(pbit|zip|bim)$/i, ''));
      c = { from: redactSecrets(n.name, 'text'), to: ad, places: out.places, uses: n.usages.length, bytes, name: src.format === 'pbit' ? `${kok}.${ek}.pbit` : zip ? `${kok}-${ek}.zip` : `${kok}.${ek}.bim` }; c.url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })); }
  } catch (e) { c = { err: redactSecrets(String(e && e.message || e), 'text') }; }
  if (state.res === R) { state.renCopy = c; renderDocBody(); const b = $('#rcSave') || $('#rcGo'); if (b) b.focus(); }
}
document.addEventListener('click', e => { if (e.target.closest('#rcGo')) buildRenameCopy(); if (e.target.closest('#rcSave')) saveClean(state.renCopy); });
document.addEventListener('click', e => { if (e.target.closest('#buildClean')) buildClean(); if (e.target.closest('#saveClean')) saveClean(); });
// Belgele olayları
document.addEventListener('click', e => {
  const el = e.target.closest('[data-mode],[data-dtab],[data-lin],[data-toclean],[data-export],[data-table]'); if (!el) return;
  if (el.dataset.mode) { if (el.dataset.mode !== state.mode) setMode(el.dataset.mode); return; }
  if (el.dataset.dtab) { state.doc.tab = el.dataset.dtab; renderDoc(); const b = document.querySelector(`[data-dtab="${esc(state.doc.tab)}"]`); if (b) b.focus(); return; }
  if (el.dataset.lin) { const [k, id] = el.dataset.lin.split(':'); openLineage(k, +id); return; }
  if (el.dataset.toclean) { setMode('clean', { focus: false }); jumpTo(el.dataset.toclean); return; }
  if (el.dataset.export) { exportDoc(el.dataset.export); return; }
  if (el.dataset.table != null) openLineage('table', +el.dataset.table);
});
document.addEventListener('keydown', e => {
  const g = e.target.closest && e.target.closest('[data-table]');
  if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openLineage('table', +g.dataset.table); }
  // Sekmeler arasında ok tuşlarıyla gezinme
  const cell = e.target.closest && e.target.closest('#sieve .cell');
  if (cell) {
    const all = [...cell.parentElement.children], i = all.indexOf(cell), to = mapStep(e.key, i, all.length, all.filter(c => c.offsetTop === all[0].offsetTop).length);
    if (to >= 0) { e.preventDefault(); all[i].tabIndex = -1; all[to].tabIndex = 0; all[to].focus(); }
    return;
  }
  const tab = e.target.closest && e.target.closest('[data-dtab],[data-mode],[data-tab]');
  if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const list = [...tab.parentElement.querySelectorAll(tab.dataset.dtab ? '[data-dtab]' : tab.dataset.tab ? '[data-tab]' : '[data-mode]')], i = list.indexOf(tab);
    const nx = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]; const a = Object.keys(nx.dataset)[0], v = nx.dataset[a];
    e.preventDefault(); nx.click(); const el = document.querySelector(`[data-${a}="${v}"]`); if (el) el.focus({ preventScroll: true }); // sekmeler yeniden çizilir
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'linStart') { const [k, id] = e.target.value.split(':'); state.doc.start = { kind: k, id: +id }; renderDocBody(); const s = $('#linStart'); if (s) s.focus(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'msNoExp') { state.doc.noExp = e.target.checked; renderDocBody(); const s = $('#msNoExp'); if (s) s.focus(); return; }
  if (e.target.id === 'msSearch') { state.doc.q = e.target.value; const pos = e.target.selectionStart; renderDocBody(); const s = $('#msSearch'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }
  if (e.target.id === 'exBy') state.doc.by = e.target.value;
  if (e.target.id === 'exTo') state.doc.to = e.target.value;
});

/** Kopyayı kaydet: claude.ai içinde "downloads" yeteneğiyle, kendi sitede normal indirme bağlantısıyla. */
async function saveClean(c = state.clean) {
  if (!c || !c.url) return;
  let dl = null;
  try { dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) {
    let name = c.name, data = new Blob([c.bytes]);
    if (/\.pbit$/i.test(name)) { const z = new window.JSZip(); z.file(name, c.bytes); data = await z.generateAsync({ type: 'blob' }); name += '.zip'; } // .pbit uzantısı burada indirilemiyor
    try { await dl.save({ filename: name, data }); c.saveMsg = /\.zip$/.test(name) && /\.pbit\.zip$/.test(name) ? t('c.savedZip') : t('c.saved'); }
    catch (e) { c.saveMsg = e && e.code === 'declined' ? '' : t('c.saveFail', { why: e && (e.code || e.message) || '' }); }
    renderPanel(); if (c === state.renCopy) renderDocBody(); return;
  }
  const a = document.createElement('a'); a.href = c.url; a.download = c.name; document.body.appendChild(a); a.click(); a.remove();
}
document.addEventListener('change', e => {
  if (e.target.dataset.sel) { const k = e.target.dataset.sel; e.target.checked ? state.selected.add(k) : state.selected.delete(k); resetClean(); renderPanel(); }
  if (e.target.id === 'modelSelect') { selectProject(+e.target.value); render(); }
});
$('#search').addEventListener('input', e => { state.q = e.target.value; state.limit = PAGE; renderList(); });
$('#selCand').addEventListener('click', () => {
  if (!state.res || !state.res.hasModel) return;
  listed(sorted(), state.filter, state.q).filter(x => CANDIDATE(x.status) && x.origin !== 'reportOnly').forEach(x => state.selected.add(rowKey(x)));
  resetClean(); renderList(); renderPanel();
});
$('#selNone').addEventListener('click', () => { state.selected = new Set(); resetClean(); renderList(); renderPanel(); });
$('#pickFile').addEventListener('click', () => $('#fileInput').click());
$('#pickDir').addEventListener('click', () => $('#dirInput').click());
$('#fileInput').addEventListener('change', e => { ingest([...e.target.files].map(file => ({ file, path: file.name }))); e.target.value = ''; });
$('#dirInput').addEventListener('change', e => { ingest([...e.target.files].map(file => ({ file, path: file.webkitRelativePath || file.name }))); e.target.value = ''; });
$('#reset').addEventListener('click', loadSample);
$('#langSwitch').addEventListener('click', () => {
  lang = lang === 'tr' ? 'en' : 'tr'; t = makeT(lang); store.set('measure-sieve.lang', lang);
  try { const u = new URL(location.href); if (lang === 'en') u.searchParams.set('lang', 'en'); else u.searchParams.delete('lang'); history.replaceState(null, '', u); } catch (e) { /* çerçeve izin vermeyebilir */ }
  applyStatic(); state.ex = null;
  if (state.sample) loadSample(); else render();
});
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
document.addEventListener('drop', async e => {
  e.preventDefault(); drop.classList.remove('over');
  const entries = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), out = [];
  if (entries.length) { for (const en of entries) await walkEntry(en, '', out); }
  else [...e.dataTransfer.files].forEach(file => out.push({ file, path: file.name }));
  ingest(out);
});

async function loadSample() {
  state.sample = true; state.loadNotes = [];
  state.extractions = [await extractGroup({ label: sampleName(lang), kind: 'zip', entries: sampleEntries(lang) })];
  setProjects(state.extractions); render();
  document.documentElement.classList.add('hazir');
}
/** Power BI Desktop'taki düğmeyle açıldı (desktop-dugmesi/measure-sieve.ps1): model açık Desktop'tan, sayfalar raporun kayıtlı dosyasından gelir. */
async function loadDesktop(d) {
  const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  const x = await extractGroup({ label: d.name, kind: 'zip', entries: d.entries.map(e => ({ path: e.path, read: async () => bytes(e.b64) })) });
  const keep = rememberView(); state.desk = { name: d.name, savedAt: d.savedAt, yan: d.yan || [], yanEksik: !!d.yanEksik, ayar: d.ayar == null ? null : d.ayar }; state.desk.files = (d.kurallar || []).map(k => ({ name: k.ad, text: k.metin })); if (d.ayar != null) x.settings = [{ name: 'measure-sieve.json', text: d.ayar, files: state.desk.files }];
  if (d.boyut && x.models[0]) { const by = new Map(d.boyut.map(([a, c, b]) => [a + '\u0001' + c, b])); x.models[0].model.tables.forEach(tb => tb.columns.forEach(c => { c.size = by.get(tb.name + '\u0001' + c.name) || 0; })); }
  // Motorun sayımları (farklı değer, satır, karşılığı olmayan anahtar): yalnız sağlık kuralları kullanır
  if (d.sayim && x.models[0]) { const by = new Map((d.sayim.sutun || []).map(([a, c, n, r]) => [a + '\u0001' + c, [n, r]])), ri = new Map(d.sayim.anahtar || []); x.models[0].model.tables.forEach(tb => { tb.missingKeys = ri.get(tb.name) || 0; tb.columns.forEach(c => { const s = by.get(tb.name + '\u0001' + c.name); if (s) { c.distinct = s[0]; tb.rows = Math.max(tb.rows || 0, s[1]); } }); }); }
  x.models.forEach(m => { m.format = 'pbix'; });   // elde dosyanın tamamı yok: temizlenmiş kopya buradan üretilmez, betik üretilir
  // Kullanıcının pencerede eklediği başka raporlar yenilemede kalır: yoksa onların kullandığı ölçü silinebilir görünürdü
  state.extractions = [x, ...(state.deskX ? state.extractions.filter(y => y !== state.deskX) : [])]; state.deskX = x; state.sample = false;
  const at = d.savedAt ? new Date(d.savedAt) : null;
  state.loadNotes = [!d.why ? { code: 'desktopLive', desk: true, args: { at: at ? at.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '?' } } : { code: d.why === 'noFile' ? 'desktopNoFile' : 'desktopUnread', err: true, args: { name: d.name } }];
  if (state.desk.yan.length) state.loadNotes.push({ code: 'deskSiblings', args: { n: state.desk.yan.length, names: listNames(t, state.desk.yan, 5) } }); if (state.desk.yanEksik) state.loadNotes.push({ code: 'deskSiblingsPart', err: true, args: {} });
  setProjects(state.extractions, [x]); restoreView(keep); applyStatic(); render();
  document.documentElement.classList.add('hazir');
}
applyStatic();
if (host && !desktopData) { state.live.busy = 'open'; state.sample = false; renderDesk(); $('#notices').innerHTML = `<div class="notice info" id="deskOpen"><b>${esc(t('desk.open'))}</b></div>`; send({ is: 'hazir', dil: lang }); }
else if (desktopData) loadDesktop(desktopData); else loadSample();
// Testler ve hata ayıklama için
window.__sieve = { state, ingest };

// Çevrimdışı çalışma ve "uygulama olarak yükle": yalnız HTTPS'te kaydedilir (Sırdaş ve İngilizce Atölyesi'ndeki gibi).
// Yerel http adresinde kaydedilmez: orada koşan tarayıcı testleri istekleri route() ile yönetir ve service worker'ın
// kendi istekleri route()'a uğramaz (ysfdurak.com hata defteri, 24 Aralık 2026). Çevrimdışı testi worker'ı kendisi kaydeder.
// Kayıt başarısız olursa uygulama aynen çalışır; yalnız internetsiz açılamaz. Tek dosyalık sürümde (bildirim bağı yok) denenmez.
if ('serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel="manifest"]')) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
