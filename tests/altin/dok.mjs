// Ölçü Eleği'ni verilen köklerden çalıştırır ve çıktısını olduğu gibi döker (yargı yok; yargı hesap.py'de).
//   node dok.mjs <kök>     girdi: satır başına bir JSON { files, mcp?, ogeler?, secilen?, tam?, boz? }, çıktı: satır başına bir JSON
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const KOK = path.resolve(process.argv[2]), al = p => import(pathToFileURL(path.join(KOK, p)).href);
const c = await al('web/js/core.js'), cl = await al('web/js/clean.js'), { makeT } = await al('web/js/i18n.js'), t = makeT('tr');
const enc = s => (typeof s === 'string' ? new TextEncoder().encode(s) : new Uint8Array(Buffer.from(s.u16, 'utf16le')));
const key = n => (n.kind === 'measure' ? 'm' : 'c') + '|' + n.table + '|' + n.name;

async function cekirdek(files, boz) {
  const entries = Object.entries(files).map(([p, s]) => ({ path: p, read: async () => enc(s) }));
  const g = await c.extractGroup({ label: 'soru', kind: 'DataModelSchema' in files ? 'zip' : 'folder', entries });
  const { projects, notes } = c.buildProjects([g]), o = { notlar: notes.map(n => [n.code, !!n.err]), pr: [] };
  for (const p of projects) {
    const r = c.analyze(p), x = { label: r.label, model: r.hasModel, rapor: r.hasReport, notlar: r.notes.map(n => [n.code, !!n.err]), kapali: c.notFullyRead ? c.notFullyRead(r) : null };
    o.pr.push(x);
    if (!r.hasModel) continue;
    const C = c.CANDIDATE, sec = [...r.tableItems.filter(q => C(q.status)).map(q => ({ kind: 'table', id: q.id })), ...r.items.filter(n => C(n.status) && n.origin === 'model').map(n => ({ kind: 'node', id: n.id }))];
    x.ogeler = r.items.filter(n => n.origin === 'model').map(n => [key(n), n.status]);
    x.tablolar = r.tableItems.map(q => [q.name, q.status]);
    x.kirik = r.broken.flatMap(b => b.refs);
    x.eksik = r.missing.map(m => `${m.table}[${m.name}]`);
    const sc = c.teScript(r, c.removalPlan(r, sec), t);
    Object.assign(x, { betik: sc.script, pq: sc.powerQuery });
    // Kullanıcı aday olmayanı da elle seçebilir: okunamayan modelde betik yine verilmemeli
    if (x.kapali) x.elleBetik = c.teScript(r, c.removalPlan(r, r.items.filter(n => n.origin === 'model').map(n => ({ kind: 'node', id: n.id }))), t).script;
    const hepsi = r.items.filter(n => n.origin === 'model').map(n => ({ kind: 'node', id: n.id }));
    if (x.kapali) x.elleKopya = cl.cleanupPlan(r, hepsi).removedUnits.length;
    // Elle seçimde öğelerin yarısı, sonra öteki yarısı: kalan bir formülün kullandığı öğe betiğe girmemeli
    else x.yarim = [0, 1].map(k => { const e = c.teScript(r, c.removalPlan(r, hepsi.filter((_, i) => i % 2 === k)), t); return [e.script, e.powerQuery]; });
    const cp = cl.cleanupPlan(r, sec);
    x.kaldirilan = cp.removedUnits.map(u => (u.kind === 'table' ? 't|' + r.tables[u.id].name : key(r.nodes[u.id])));
    if (!cp.removedUnits.length) continue;
    const b = await cl.buildCleanFiles(r, cp.rm);
    x.degisen = Object.fromEntries([...b.changed].map(([p_, v]) => [p_, v == null ? null : c.decode(v)]));
    x.cikan = [...b.deleted];
    const v = await cl.verifyCopy(r, r.source.group, b, cp);
    x.dogrulama = v.ok ? 'tamam' : JSON.stringify(v.checks.filter(q => !q.ok)).slice(0, 300);
    if (!boz) continue;
    // Bilerek bozulmuş kopya: kullanılan bir sütun adını yitirir. Doğrulama bunu yakalamalı
    let n = 0;
    const changed = new Map([...b.changed].map(([p_, v_]) => {
      if (v_ == null) return [p_, v_];
      const eski = c.decode(v_), yeni = boz.reduce((m, [a, z]) => m.replace(a, z), eski);
      n += eski !== yeni;
      return [p_, typeof v_ === 'string' ? yeni : enc(yeni)];
    }));
    x.sahteOnay = !n ? 'bozulamadı' : (await cl.verifyCopy(r, r.source.group, { ...b, changed }, cp)).ok ? 'bozuk kopya onaylandı' : 'yakalandı';
  }
  return o;
}

// ---- MCP: gerçek sunucu süreci, gerçek dosyalar
let istemci = null, tmp = null;
async function mcpAc() {
  const iste = createRequire(path.join(KOK, 'mcp/package.json')), im = async s => import(pathToFileURL(iste.resolve(s)).href);
  const { Client } = await im('@modelcontextprotocol/client'), { StdioClientTransport } = await im('@modelcontextprotocol/client/stdio');
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'altin-')));
  istemci = new Client({ name: 'altin', version: '1' });
  await istemci.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(KOK, 'mcp/server.mjs'), tmp] }));
}
let sira = 0;
async function mcp(files, modeller, ogeler, secilen, tam) {
  if (!istemci) await mcpAc();
  const d = path.join(tmp, 's' + sira++), cagir = async (name, a) => (await istemci.callTool({ name, arguments: { yollar: [d], ...a } })).content[0].text;
  for (const [p, s] of Object.entries(files)) { const y = path.join(d, p); fs.mkdirSync(path.dirname(y), { recursive: true }); fs.writeFileSync(y, enc(s)); }
  const cikti = {};
  for (const dil of ['tr', 'en']) {
    const td = makeT(dil), ters = Object.fromEntries(c.STATUS_ORDER.map(s => [td('st.' + s), s]));
    cikti[dil] = [];
    for (const m of modeller) {
      const ek = modeller.length > 1 ? { model: m } : {}, liste = await cagir('modeli_tara', { tumu: true, dil, ...ek }), plan = await cagir('silme_plani', { ...(ogeler ? { ogeler } : { kapsam: ['measure', 'sutun', 'tablo'] }), dil, ...ek });
      const satir = liste.split('\n').map(l => /^- \[([^\]]+)\] (.*?) — /.exec(l)).filter(Boolean).map(([, durum, ad]) => [ters[durum] ?? durum, ad.replace(/ \((gizli|hidden)\)$/, '')]);
      const kod = d_ => (new RegExp('```' + d_ + '\\n([\\s\\S]*?)\\n```').exec(plan) ?? [, ''])[1];
      cikti[dil].push({ satir, betik: kod('csharp'), pq: kod('powerquery') });
      if (dil === 'en' || !tam) continue;
      // Dar kapsam: verilmeyince yalnız ölçü; tablo istenmeyince tablonun formülünü bozacak öğe de çıkmamalı
      cikti.dar ??= [];
      const dar = {};
      for (const [k, kapsam] of [['m', undefined], ['mc', ['measure', 'sutun']], ['c', ['sutun']], ['t', ['tablo']]]) {
        const p = await cagir('silme_plani', { ...(kapsam ? { kapsam } : {}), dil, ...ek }), al_ = d_ => (new RegExp('```' + d_ + '\\n([\\s\\S]*?)\\n```').exec(p) ?? [, ''])[1];
        dar[k] = { betik: al_('csharp'), pq: al_('powerquery') };
      }
      cikti.dar.push(dar);
    }
  }
  if (secilen) {
    const p = await cagir('silme_plani', { ogeler: secilen, dil: 'tr' }), al_ = d_ => (new RegExp('```' + d_ + '\\n([\\s\\S]*?)\\n```').exec(p) ?? [, ''])[1];
    cikti.secilen = { metin: p, betik: al_('csharp'), pq: al_('powerquery') };
  }
  if (modeller.length === 1 && tam) {
    // Kopyayı sunucu diske yazar: değişen dosyalar geri okunur
    const kopyala = async (ek, no) => {
      const hedef = path.join(tmp, `k${sira}-${no}`), y = await istemci.callTool({ name: 'temiz_kopya_olustur', arguments: { yol: d, hedef, dil: 'tr', ...ek } });
      const k = { yazildi: fs.existsSync(hedef), metin: y.content[0].text.slice(0, 200), degisen: {}, eksik: [] };
      if (k.yazildi) for (const [p, s] of Object.entries(files)) {
        const f = path.join(hedef, p);
        if (!fs.existsSync(f)) k.eksik.push(p);
        else { const b = fs.readFileSync(f); if (!b.equals(Buffer.from(enc(s)))) k.degisen[p] = c.decode(new Uint8Array(b)); }
      }
      fs.rmSync(hedef, { recursive: true, force: true });
      return k;
    };
    cikti.kopya = await kopyala({ kapsam: ['measure', 'sutun', 'tablo'] }, 0);
    cikti.darKopya = { olcu: await kopyala({}, 1), ...(secilen ? { secilen: await kopyala({ ogeler: secilen }, 2) } : {}) };
  }
  fs.rmSync(d, { recursive: true, force: true });
  return cikti;
}

for await (const l of readline.createInterface({ input: process.stdin })) {
  let o;
  try {
    const k = JSON.parse(l);
    if (k.gizli !== undefined) { const { redactSecrets } = await al('web/js/redact.js'); o = { gizli: redactSecrets(k.gizli, k.tur ?? 'text') }; }
    else if (k.hucre !== undefined) o = { hucre: c.tsvCell(k.hucre) };
    else { o = await cekirdek(k.files, k.boz); if (k.mcp) o.mcp = await mcp(k.files, k.mcp, k.ogeler, k.secilen, k.tam); }
  } catch (e) { o = { cokme: String(e?.stack ?? e).split('\n').slice(0, 2).join(' ').slice(0, 300) }; }
  process.stdout.write(JSON.stringify(o) + '\n');
}
if (istemci) { await istemci.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
