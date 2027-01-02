#!/usr/bin/env node
// Measure Sieve komut satırı: CI'da kalite kapısı ve rapor. Web ve MCP ile aynı çekirdek; ağa çıkmaz, modele yazmaz.
//
//   node cli.mjs <PBIP klasörü | dosya.pbix | dosya.pbit>... [seçenekler]
//     --esik yuksek|orta|bilgi|yok   (--fail-on high|medium|info|none) bu önemde ve üstünde bulgu varsa çıkış kodu 1 (varsayılan: yuksek)
//     --temel onceki.json            (--baseline) yalnız önceki sonuçta olmayan YENİ bulgular kapıya takılır
//     --json sonuc.json              makinece okunur sonuç; düzeltme önerisi eski ve yeni değeriyle yazılır (yapay zekâ ajanı için)
//     --sarif sonuc.sarif            GitHub "Code scanning" biçimi
//     --md rapor.md                  Markdown rapor (PR yorumu için)
//     --kapali kural1,kural2         (--off) yok sayılacak kurallar
//     --ayar measure-sieve.json      (--config) ekip ayarları: kapalı kurallar, bilerek kabul edilenler, kuruma özel kurallar. Yazılmazsa projenin yanında aranır
//     --bpa BPARules.json            hazır Best Practice Analyzer kural dosyası (Tabular Editor biçimi); virgülle birden çok. "microsoft" yazılırsa Microsoft'un yerleşik 71 kuralı
//     --dil tr|en                    (--lang)
// Önem: yüksek = modelde olmayan alan ya da kırık formül; orta = yanlış sayı riski, kaynak, formül; bilgi = kullanılmayan öğe, boyut, rapor, düzen.
// Çıkış kodu: 0 geçti, 1 kapıya takıldı, 2 kullanım hatası ya da okunamayan dosya.
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { analyzePaths, ruleFiles } from './files.mjs';
import { nodeLabel, norm, CANDIDATE, notFullyRead } from '../web/js/core.js';
import { checkedHealth, acceptedFor, nodeKeys, itemKey, ruleTitle, ruleWhy, ruleLevel, problemNote, skipText } from '../web/js/settings.js';
import { proposeFixes, fixText } from '../web/js/fixes.js';
import { healthItems, missingNames } from '../web/js/docview.js';
import { HEALTH_RULES } from '../web/js/health.js';
import { makeT, noteText, reasonText } from '../web/js/i18n.js';
import { redactedView, redactSecrets } from '../web/js/redact.js';

process.stdout.on('error', e => { if (e.code === 'EPIPE') process.exit(process.exitCode || 0); throw e; });
const ES = { 'fail-on': 'esik', baseline: 'temel', off: 'kapali', lang: 'dil', config: 'ayar', help: 'yardim' }, BAYRAK = new Set(['yardim']), GECERLI = new Set(['esik', 'temel', 'json', 'sarif', 'md', 'kapali', 'ayar', 'bpa', 'dil', 'yardim']);
const opt = {}, girdi = [], args = process.argv.slice(2), bilinmeyen = [];
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) { girdi.push(args[i]); continue; }
  const [h, esit] = args[i].slice(2).split(/=(.*)/s), ad = ES[h] || h; if (!GECERLI.has(ad)) { bilinmeyen.push(args[i]); continue; }
  opt[ad] = BAYRAK.has(ad) ? true : esit !== undefined ? esit : args[++i];
}
const dil = /^en/i.test(opt.dil || '') ? 'en' : 'tr', t = makeT(dil), L = (tr, en) => (dil === 'tr' ? tr : en), yaz = (tr, en) => console.log(L(tr, en));
const cik = (tr, en) => { console.error(L(tr, en)); process.exit(2); };
const DUZEY = { yuksek: 0, high: 0, orta: 1, medium: 1, mid: 1, bilgi: 2, info: 2, yok: -1, none: -1 }, AD = [L('yüksek', 'high'), L('orta', 'medium'), L('bilgi', 'info')];
if (bilinmeyen.length) cik(`Tanınmayan seçenek: ${bilinmeyen.join(', ')}. Geçerli: ${[...GECERLI].map(x => '--' + x).join(' ')}`, `Unknown option: ${bilinmeyen.join(', ')}. Valid: --fail-on --baseline --json --sarif --md --off --config --bpa --lang`);
if (!girdi.length || opt.yardim) { yaz('Kullanım: node cli.mjs <PBIP klasörü|dosya.pbix|dosya.pbit>... [--esik yuksek|orta|bilgi|yok] [--temel onceki.json] [--json sonuc.json] [--sarif sonuc.sarif] [--md rapor.md] [--kapali kural1,kural2] [--ayar measure-sieve.json] [--bpa BPARules.json] [--dil tr|en]', 'Usage: node cli.mjs <PBIP folder|file.pbix|file.pbit>... [--fail-on high|medium|info|none] [--baseline previous.json] [--json result.json] [--sarif result.sarif] [--md report.md] [--off rule1,rule2] [--config measure-sieve.json] [--bpa BPARules.json] [--lang tr|en]'); process.exit(opt.yardim ? 0 : 2); }
const esik = DUZEY[String(opt.esik ?? 'yuksek').toLowerCase()]; if (esik === undefined) cik(`--esik değeri geçersiz: ${opt.esik}`, `Invalid --fail-on value: ${opt.esik}`);
for (const g of girdi) if (!await fs.stat(g).catch(() => null)) cik(`Bulunamadı: ${g}`, `Not found: ${g}`);
let temel = null; if (opt.temel) { try { temel = JSON.parse(await fs.readFile(opt.temel, 'utf8')); if (!Array.isArray(temel.findings)) throw 0; } catch { cik(`Önceki sonuç okunamadı: ${opt.temel}`, `Baseline could not be read: ${opt.temel}`); } }

let ayar = null; if (opt.ayar) { const text = await fs.readFile(opt.ayar, 'utf8').catch(() => null); if (text === null) cik(`Ayar dosyası bulunamadı: ${opt.ayar}`, `Settings file not found: ${opt.ayar}`); ayar = { name: path.resolve(opt.ayar), text, files: await ruleFiles(path.dirname(path.resolve(opt.ayar)), text) }; }
const bpa = []; for (const b of String(opt.bpa || '').split(',').map(x => x.trim()).filter(Boolean)) { if (b.toLowerCase() === 'microsoft') { bpa.push({ name: 'microsoft', text: '' }); continue; } const text = await fs.readFile(b, 'utf8').catch(() => null); if (text === null) cik(`Kural dosyası bulunamadı: ${b}`, `Rule file not found: ${b}`); bpa.push({ name: b, text }); }

const r = await analyzePaths(girdi.map(g => path.resolve(g)), { settings: ayar, bpa });
// Yanlış yazılmış ayar satırı kapıyı sessizce gevşetmesin ya da sıkmasın: ne olduğu yazılır, dosyanın tamamı okunamadıysa durulur
(r.settingsProblems || []).map(p => noteText(t, problemNote(p))).forEach(n => console.error(`! ${n.title}. ${n.text}`)); if (r.settingsProblems.some(p => ['json', 'bpaMissing', 'bpaBad'].includes(p.code))) process.exit(2);
const kapali = new Set(String(opt.kapali || '').split(',').map(x => x.trim()).filter(Boolean));
// Bulgunun yazıldığı dosya: PBIP'te öğenin tablosunun .tmdl dosyası, tek dosyada dosyanın kendisi. Yol çalışma klasörüne göredir (GitHub'ın beklediği).
const goreli = p => { const y = path.relative(process.cwd(), p).split(path.sep).join('/'); return !y || /^(\.\.|[a-z]:)/i.test(y) ? path.basename(p) : y; };
const tmdl = []; // { yol, tablolar, satirlar }
async function tmdlTara(d) { for (const e of await fs.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(\.git|node_modules|\.pbi)$/.test(e.name)) await tmdlTara(p); } else if (/\.tmdl$/i.test(e.name)) tmdl.push({ yol: p, satirlar: (await fs.readFile(p, 'utf8')).split(/\r\n|\r|\n/) }); } }
for (const g of girdi) if ((await fs.stat(g)).isDirectory()) await tmdlTara(path.resolve(g));
const ciplak = s => s.trim().replace(/^'((?:[^']|'')*)'$/, (_, x) => x.replace(/''/g, "'")).toLowerCase();
// Başlıklar bir kez okunur: her bulguda bütün satırları taramak 3.000 ölçülü modelde dakikalar sürüyordu (1 Ocak 2027)
const BASLIK = /^\s*(?:createOrReplace\s+|ref\s+)?(table|measure|column)\s+('(?:[^']|'')*'|[^=\s]+(?:\s+[^=\s]+)*)/i;
for (const f of tmdl) {
  f.tablo = new Map(); f.oge = new Map(); // ad → ilk satır · tür + ad → satırlar
  f.satirlar.forEach((l, i) => { const m = BASLIK.exec(l); if (!m) return; const tur = m[1].toLowerCase(), ad = ciplak(m[2]); if (tur === 'table') { if (!f.tablo.has(ad)) f.tablo.set(ad, i); } else { const k = tur + ' ' + ad; f.oge.has(k) ? f.oge.get(k).push(i) : f.oge.set(k, [i]); } });
  f.satirlar = null;
}
const tabloDosyalari = new Map(); for (const f of tmdl) for (const ad of f.tablo.keys()) tabloDosyalari.has(ad) ? tabloDosyalari.get(ad).push(f) : tabloDosyalari.set(ad, [f]);
function yer(n) {
  const ad = n && (n.table || n.name || '').toLowerCase();
  if (n) for (const f of tabloDosyalari.get(ad) || []) {
    const b = f.tablo.get(ad); if (n.kind === 'table') return { file: goreli(f.yol), line: b + 1 };
    const k = (f.oge.get((n.kind === 'measure' ? 'measure' : 'column') + ' ' + n.name.toLowerCase()) || []).find(i => i > b); if (k !== undefined) return { file: goreli(f.yol), line: k + 1 };
  }
  return { file: goreli(path.resolve(girdi[0])), line: 1 };
}

const findings = [], kabul = [], bosta = [], atlanan = [], modeller = [], temiz = s => redactSecrets(String(s ?? ''), 'text');
for (const asil of r.results) {
  if (!asil.hasModel && !asil.hasReport) continue;
  const x = redactedView(asil), eksik = notFullyRead(asil), S = x.settings, { found, accepted, stale, skipped } = checkedHealth(x), saglik = found.filter(f => !kapali.has(f.code)), duz = new Map(proposeFixes(asil, found).map(f => [f.code + '|' + f.id, f]));
  accepted.filter(k => !kapali.has(k.f.code)).forEach(k => kabul.push({ model: x.label, rule: k.f.code, id: temiz(itemKey(k.f.items[k.i] ?? '')), reason: temiz(k.by.reason), ...(k.by.until ? { until: k.by.until } : {}) }));
  skipped.forEach(k => atlanan.push({ model: x.label, rule: k.id, why: k.code, ...(k.n ? { items: k.n } : {}), text: temiz(skipText(t, k)) }));
  stale.forEach(a => bosta.push(t('set.' + a.why, a)));
  const kapaliMi = c => kapali.has(c) || (S && S.off.includes(c));
  // id: ayar dosyasındaki "item" alanına yazılacak, dilden bağımsız ad
  const ekle = (rule, asilDuzey, title, item, why, n, fix, id = item) => {
    const by = ['missing', 'broken', 'unused'].includes(rule) && acceptedFor(S, rule, [id, ...nodeKeys(n)], x.label), sev = S && S.severity[rule] !== undefined ? S.severity[rule] : asilDuzey;
    if (by) { kabul.push({ model: x.label, rule, id: temiz(id), reason: temiz(by.reason), ...(by.until ? { until: by.until } : {}) }); return; }
    findings.push({ model: x.label, rule, severity: ['high', 'medium', 'info'][sev], title: temiz(title), item: temiz(item), why: temiz(why), ...yer(n), id: temiz(id), ...(fix ? { fix } : {}), key: `${x.label}|${rule}|${temiz(item)}` });
  };
  if (!kapaliMi('missing')) missingNames(t, x).forEach((m, i) => ekle('missing', 0, L('Raporda kullanılan alan modelde yok', 'Field used in the report is not in the model'), m, L('Görsel hata verir ya da boş çıkar.', 'The visual shows an error or stays empty.'), null, null, x.missing[i].type === 'measure' ? x.missing[i].name : `${x.missing[i].table}[${x.missing[i].name}]`));
  if (!kapaliMi('broken')) x.broken.forEach(b => ekle('broken', 0, L('Formül modelde olmayan bir öğeye başvuruyor', 'Formula refers to something that is not in the model'), `${b.from} → ${b.refs.join(', ')}`, L('Ölçü hata verir.', 'The measure returns an error.'), x.nodes.find(n => nodeLabel(n) === b.from || n.name === b.from), null, b.from));
  for (const f of saglik) healthItems(t, f).forEach((it, i) => {
    const n = f.items.length === f.nodes.length ? x.nodes[f.nodes[i]] : null, d = n && duz.get(f.code + '|' + n.id);
    ekle(f.code, ruleLevel(f), ruleTitle(t, f), it, ruleWhy(t, f), n, d ? { kind: { gizle: 'isHidden', toplama: 'summarizeBy', bicim: 'formatString', formul: 'expression' }[d.tur], table: d.tablo, name: d.ad, before: temiz(d.eski), after: temiz(d.yeni), text: temiz(fixText(t, d)) } : null, itemKey(f.items[i] ?? ''));
  });
  const aday = eksik || !x.hasReport ? [] : [...x.items, ...x.tableItems.map(z => ({ ...z, kind: 'table' }))].filter(n => CANDIDATE(n.status));
  if (!kapaliMi('unused')) aday.forEach(n => ekle('unused', 2, L('Kullanılmıyor', 'Not used'), n.kind === 'table' ? n.name : nodeLabel(n), reasonText(t, n.reason), n, null, nodeKeys(n)[0]));
  modeller.push({ name: x.label, measures: x.items.filter(n => n.kind === 'measure').length, columns: x.items.filter(n => n.kind === 'column').length, tables: x.tableItems.length, unused: aday.length, reportRead: x.hasReport && !eksik });
}
const hatalar = [...r.errors.map(e => noteText(t, { code: e.error, err: true, args: { name: e.label } })), ...r.notes.map(n => noteText(t, n))].map(n => `${n.title}: ${n.text}`);
if (!modeller.length) { hatalar.forEach(h => console.error('! ' + h)); cik('Okunabilir model bulunamadı.', 'No readable model was found.'); }

const SIRA = { high: 0, medium: 1, info: 2 }; findings.sort((a, b) => SIRA[a.severity] - SIRA[b.severity]);
const eski = temel ? new Set(temel.findings.map(f => f.key)) : null, yeni = eski ? findings.filter(f => !eski.has(f.key)) : findings, takilan = esik < 0 ? [] : yeni.filter(f => SIRA[f.severity] <= esik);
const say = k => findings.filter(f => f.severity === k).length;
modeller.forEach(m => yaz(`Measure Sieve · ${m.name}: ${m.measures} ölçü, ${m.columns} sütun, ${m.tables} tablo; ${m.reportRead ? `${m.unused} kullanılmayan öğe` : 'rapor okunmadı, kullanılmayan öğe aranmadı'}`, `Measure Sieve · ${m.name}: ${m.measures} measures, ${m.columns} columns, ${m.tables} tables; ${m.reportRead ? `${m.unused} unused items` : 'no report read, unused items were not checked'}`));
hatalar.forEach(h => console.log('! ' + h));
yaz(`Bulgular: ${say('high')} yüksek, ${say('medium')} orta, ${say('info')} bilgi${eski ? `; önceki sonuçta olmayan ${yeni.length}` : ''}.`, `Findings: ${say('high')} high, ${say('medium')} medium, ${say('info')} info${eski ? `; ${yeni.length} not in the baseline` : ''}.`);
if (r.settingsFiles.length) yaz(`Ekip ayarları: ${r.settingsFiles.map(goreli).join(', ')}. Bilerek kabul edilen ${kabul.length} bulgu sayılmadı.`, `Team settings: ${r.settingsFiles.map(goreli).join(', ')}. ${kabul.length} accepted findings were not counted.`);
{ const k = atlanan.filter(a => a.why !== 'partial'), p = atlanan.length - k.length; k.slice(0, 20).forEach(a => console.log(`! ${L('Kural çalıştırılamadı', 'Rule could not run')}: ${a.rule}. ${a.text}`)); if (k.length > 20) yaz(`… ve ${k.length - 20} kural daha`, `… and ${k.length - 20} more rules`); if (p) yaz(`${p} kuralda bazı öğeler değerlendirilemedi: gereken değer model dosyasında yazmıyor. Ayrıntı --json çıktısında.`, `${p} rules could not judge some items: the value they need is not in the model file. Details are in the --json output.`); }
bosta.slice(0, 20).forEach(b => console.log('! ' + b)); if (bosta.length > 20) yaz(`… ve ${bosta.length - 20} kabul daha`, `… and ${bosta.length - 20} more`);
const kacis = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'), kacisO = s => kacis(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const gosterilen = yeni.filter(f => f.severity !== 'info' || esik === 2);
gosterilen.slice(0, 60).forEach(f => {
  console.log(`${SIRA[f.severity] <= esik ? '✗' : '·'} ${f.file}:${f.line} [${AD[SIRA[f.severity]]}] ${f.title}: ${f.item}`);
  if (process.env.GITHUB_ACTIONS && f.severity !== 'info') console.log(`::${f.severity === 'high' ? 'error' : 'warning'} file=${kacisO(f.file)},line=${f.line},title=${kacisO(f.title)}::${kacis(f.item + ' · ' + f.why)}`);
});
if (gosterilen.length > 60) yaz(`… ve ${gosterilen.length - 60} bulgu daha`, `… and ${gosterilen.length - 60} more`);
if (opt.json) await fs.writeFile(opt.json, JSON.stringify({ tool: 'measure-sieve', version: 1, date: new Date().toISOString(), models: modeller, counts: { high: say('high'), medium: say('medium'), info: say('info') }, accepted: kabul, skippedRules: atlanan, findings }, null, 1));
if (opt.sarif) {
  const kurallar = [...new Map(findings.map(f => [f.rule, f])).values()];
  await fs.writeFile(opt.sarif, JSON.stringify({ $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: [{ tool: { driver: { name: 'Measure Sieve', informationUri: 'https://measure-sieve.ysfdurak.com', rules: kurallar.map(f => ({ id: f.rule, ...(HEALTH_RULES.some(([k]) => k === f.rule) ? { helpUri: `https://measure-sieve.ysfdurak.com/${L('kurallar', 'rules')}#${f.rule}` } : {}), shortDescription: { text: f.title }, fullDescription: { text: f.why }, defaultConfiguration: { level: { high: 'error', medium: 'warning', info: 'note' }[f.severity] } })) } },
    results: findings.map(f => ({ ruleId: f.rule, level: { high: 'error', medium: 'warning', info: 'note' }[f.severity], message: { text: `${f.title}: ${f.item}. ${f.why}` }, partialFingerprints: { measureSieve: f.key }, locations: [{ physicalLocation: { artifactLocation: { uri: encodeURI(f.file) }, region: { startLine: f.line } } }] })) }] }, null, 1));
}
if (opt.md) {
  const h = s => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').replace(/</g, '&lt;'), sat = [`# Measure Sieve`, '', ...modeller.map(m => `- **${h(m.name)}**: ${m.measures} ${L('ölçü', 'measures')}, ${m.columns} ${L('sütun', 'columns')}, ${m.unused} ${L('kullanılmayan', 'unused')}`), '', L(`${say('high')} yüksek, ${say('medium')} orta, ${say('info')} bilgi.`, `${say('high')} high, ${say('medium')} medium, ${say('info')} info.`), ''];
  if (yeni.length) sat.push(`| ${L('Önem', 'Severity')} | ${L('Bulgu', 'Finding')} | ${L('Öğe', 'Item')} | ${L('Düzeltme', 'Fix')} |`, '|---|---|---|---|', ...yeni.slice(0, 200).map(f => `| ${AD[SIRA[f.severity]]} | ${h(f.title)} | ${h(f.item)} | ${f.fix ? h(f.fix.text) : ''} |`), ...(yeni.length > 200 ? ['', L(`… ve ${yeni.length - 200} bulgu daha`, `… and ${yeni.length - 200} more`)] : []));
  if (kabul.length) sat.push('', `### ${t('set.done', { n: kabul.length })}`, '', ...kabul.slice(0, 100).map(k => `- ${h(k.rule)}: ${h(k.id)}${k.reason ? ' · ' + h(k.reason) : ''}`));
  await fs.writeFile(opt.md, sat.join('\n') + '\n');
}
if (takilan.length) { yaz(`Kalite kapısı: ${takilan.length} ${eski ? 'yeni ' : ''}bulgu sınırı aşıyor (--esik ${opt.esik || 'yuksek'}).`, `Quality gate: ${takilan.length} ${eski ? 'new ' : ''}findings at or above the limit (--fail-on ${opt.esik || 'high'}).`); process.exit(1); }
yaz('Kalite kapısı geçti.', 'Quality gate passed.');
