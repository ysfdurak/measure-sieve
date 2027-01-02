// Adım adım sınama sorguları gerçek motorda: açık Power BI Desktop'taki raporun her ölçüsü için üretilen sorgu çalıştırılır.
// Kullanım: node desktop-dugmesi/test/adimlar.mjs <port> <rapor.pbix|klasör> [model adı] [saniye]. Ölçünün kendisi çalışmıyorsa (modelin hatası) sayılmaz.
import { readPath } from '../../mcp/files.mjs';
import { runQueries } from '../../mcp/desktop.mjs';
import { buildProjects, analyze, nodeLabel } from '../../web/js/core.js';
import { breakdowns, runStepQuery, stepQuery, compareQuery, testQuery, visualQueries } from '../../web/js/sorgu-uret.js';
import { makeT } from '../../web/js/i18n.js';

const [port, dosya, db = '', saniye = '150'] = process.argv.slice(2), t = makeT('tr'), sure = Date.now() + saniye * 1000; // süre bitince kalan ölçüler sayıyla söylenir
const r = await readPath(dosya), x = buildProjects([r.extraction]).projects.map(analyze).find(p => p.hasModel), br = s => '[' + s.replace(/]/g, ']]') + ']';
// En zor ölçüler önce: uzun formül ve çok ölçü çağıran
const olcu = x.nodes.filter(n => n.kind === 'measure' && n.expr && n.origin === 'model').sort((a, b) => b.expr.length + 100 * b.uses.size - a.expr.length - 100 * a.uses.size), O = { db, limit: db ? 25 : 120, timeoutMs: 280000 }, bir = q => runQueries(+port, q, O), GRUP = db ? 4 : 8;
const yavas = e => /timeout|timed out|memory|resources|zaman|cancel/i.test(e || '');
// Raporda görseli olmayan ölçü için kırılım: bir boyut tablosunun metin sütunu ve takvimin yılı
const bire = new Set(x.relationships.map(k => k.toTable)), boyut = x.nodes.find(n => n.kind === 'column' && bire.has(n.table) && n.dataType === 'string' && !n.calculated && !n.hidden), yil = x.nodes.find(n => n.kind === 'column' && bire.has(n.table) && /^(?:year|yıl|ano|année|jahr)$/i.test(n.name)), yedek = [boyut, yil].filter(Boolean), kir = n => (breakdowns(x, n.id)[0] || (db ? yedek : []));
let bak = 0, agir = 0, bozuk = 0, kesilen = 0, ayrilan = 0, calisan = null, enUzun = 0, enCok = 0, enMs = 0, adim = 0, kirilim = 0, hucre = 0, bolme = 0, hata = 0; const yaz = (n, q, e) => { if (++hata <= 12) console.log(`HATA  ${nodeLabel(n)}: ${String(e).slice(0, 300)}\n${q}`); }, bilinen = [];
for (let i = 0; i < olcu.length && Date.now() < sure; i += GRUP) {
  const L = olcu.slice(i, i + GRUP), Q = L.map((n, j) => stepQuery(x, n.id, t, kir(n), { deep: j % 2 ? 3 : 0 })), C = L.map(n => compareQuery(x, n.id, n.expr, t, []));
  const s = new Map((await bir(L.flatMap((n, j) => [{ id: `v${j}`, dax: `EVALUATE ROW("v", ${br(n.name)})` }, { id: `t${j}`, dax: Q[j].total }, ...(Q[j].by ? [{ id: `b${j}`, dax: Q[j].by }] : []), { id: `c${j}`, dax: C[j].total }]))).map(k => [k.id, k]));
  // Bir adımı tek başına çalışmayan ölçü: kullanıcının gördüğü yol (hata veren adımı ayırıp kalanı çalıştırmak) burada da geçerli
  for (let j = 0; j < L.length; j++) { const a = s.get(`t${j}`), b = s.get(`b${j}`); if (s.get(`v${j}`).error || !(a.error || (b && b.error)) || yavas(a.error || b.error)) continue; const z = await runStepQuery(async dax => (await bir([{ id: 'x', dax }]))[0], skip => stepQuery(x, L[j].id, t, kir(L[j]), { deep: j % 2 ? 3 : 0, skip })); if (z.bad.length && z.total) { ayrilan += z.bad.length; Q[j] = z.q; s.set(`t${j}`, { rows: [z.total] }); if (b) s.set(`b${j}`, z.by ? { rows: z.by } : { error: z.error }); } }
  // Kırılımdaki bir satır tek hücre olarak açılınca aynı sayıyı vermeli
  const H = L.map((n, j) => { const b = s.get(`b${j}`); if (!b || b.error || !b.rows.length) return null; const k = b.rows[Math.floor(b.rows.length / 2)], c = Q[j].cols; return { n, bek: k[c.length], hucre: skip => stepQuery(x, n.id, t, c, { filters: c.map((q, z) => [q, k[z]]), skip }) }; }), hs = H.some(Boolean) ? new Map((await bir(H.flatMap((h, j) => (h ? [{ id: `h${j}`, dax: h.hucre(null).total }] : [])))).map(k => [k.id, k])) : new Map();
  for (let j = 0; j < H.length; j++) { const h = H[j], k = h && hs.get(`h${j}`); if (!h) continue; h.dax = h.hucre(null).total; if (!k.error || yavas(k.error)) continue; const z = await runStepQuery(async dax => (await bir([{ id: 'x', dax }]))[0], h.hucre); if (z.bad.length && z.total) { ayrilan += z.bad.length; h.dax = z.q.total; hs.set(`h${j}`, { rows: [z.total] }); } }
  H.forEach((h, j) => { if (!h) return; const k = hs.get(`h${j}`), v = k.rows && k.rows[0] && k.rows[0][0]; if (k.error && yavas(k.error)) { kesilen++; return; } hucre++; if (k.error) yaz(h.n, h.dax, k.error); else if (!/RAND|NOW|TODAY/i.test(h.n.expr) && !(v === h.bek || (v == null && h.bek == null) || Math.abs(v - h.bek) <= 1e-9 * Math.max(1, Math.abs(h.bek)))) yaz(h.n, h.dax, `hücre ${v}, kırılımda ${h.bek}`); });
  L.forEach((n, j) => {
    const v = s.get(`v${j}`), a = s.get(`t${j}`), b = s.get(`b${j}`), c = s.get(`c${j}`); if (v.error) { if (yavas(v.error)) agir++; else bozuk++; return; } bak++; calisan ??= n; enUzun = Math.max(enUzun, n.expr.length); enCok = Math.max(enCok, Q[j].steps.length); enMs = Math.max(enMs, v.ms || 0); adim += Q[j].steps.length;
    if (a.error && yavas(a.error)) kesilen++; else if (a.error) yaz(n, Q[j].total, a.error); else {
      if (a.rows[0][0] !== v.rows[0][0] && !/RAND|NOW|TODAY/i.test(n.expr)) yaz(n, Q[j].total, `sonuç ${a.rows[0][0]}, tek başına ${v.rows[0][0]}`);
      const P = Q[j].steps.findIndex(k => !k.level && k.label === t('dbg.num')), D = Q[j].steps.findIndex(k => !k.level && k.label === t('dbg.den')), [p, d, z] = [a.rows[0][P + 1], a.rows[0][D + 1], a.rows[0][0]];
      if (P >= 0 && D >= 0 && [p, d, z].every(k => typeof k === 'number') && d) { bolme++; if (Math.abs(p / d - z) > 1e-6 * Math.max(1, Math.abs(z))) yaz(n, Q[j].total, `pay ${p} / payda ${d} ≠ sonuç ${z}`); }
      if (typeof z === 'number' && bilinen.length < 20) bilinen.push({ measure: n.name, expect: z });
    }
    if (b) { kirilim++; if (b.error && yavas(b.error)) kesilen++; else if (b.error) yaz(n, Q[j].by, b.error); }
    if (c.error && yavas(c.error)) kesilen++; else if (c.error) yaz(n, C[j].total, c.error); else if (c.rows.length && !/RAND|NOW|TODAY/i.test(n.expr)) yaz(n, C[j].total, 'aynı formül farklı göründü');
  });
}
if (bilinen.length) { // beklenen değer sınaması: doğru değer geçer, yanlış değer kalır
  const q = testQuery(x, [...bilinen, { ...bilinen[0], expect: bilinen[0].expect * 1.0001 + 1 }], t), [s] = await bir([{ id: 's', dax: q.dax }]), d = (s.rows || []).map(k => k[4]);
  if (s.error || d.slice(0, -1).some(k => k !== t('tst.ok')) || d.at(-1) !== t('tst.fail')) yaz({ kind: 'measure', name: 'sınama' }, q.dax, s.error || d.join(', '));
}
// Rol adına: modelde rol varsa sorgu o rolle çalışır; ayraç taşıyan ad bağlantıya giremez
for (const r of (calisan && x.roleDefs || []).slice(0, 12)) { const z = await runStepQuery(async dax => (await runQueries(+port, [{ id: 'r', dax }], { ...O, role: r.name }))[0], skip => stepQuery(x, calisan.id, t, [], { skip })), k = { error: z.total ? '' : z.error };  console.log(`Rol ${r.name}: ${k.error ? 'çalışmadı: ' + k.error.slice(0, 200) : 'çalıştı'}`); }
if (await runQueries(+port, [{ id: 'r', dax: 'EVALUATE ROW("v", 1)' }], { ...O, role: 'a;Password=b' }).then(() => true, () => false)) yaz({ kind: 'measure', name: 'rol' }, '', 'ayraçlı rol adı reddedilmedi');
{ const V = visualQueries(x).slice(0, 40), z = V.length ? await runQueries(+port, V, { ...O, cold: true }) : [], iyi = z.filter(k => !k.error); console.log(`Görsel süreleri: ${V.length} görselden ${iyi.length} tanesi ölçüldü, en yavaşı ${Math.max(0, ...iyi.map(k => k.ms))} ms`); if (V.length && (iyi.length < V.length / 2 || !iyi.some(k => k.ms > 0))) yaz({ kind: 'measure', name: 'süre' }, '', z.find(k => k.error)?.error || 'süre ölçülmedi'); }
if (!bak) yaz({ kind: 'measure', name: 'model' }, '', 'hiçbir ölçü çalışmadı');
console.log(`En uzun formül ${enUzun} harf, bir ölçüde en çok ${enCok} adım, en yavaş ölçü ${enMs} ms; kendisi çalışmayan ${bozuk}, kendisi süreye sığmayan ${agir} ölçü, süreye sığmayan sınama sorgusu ${kesilen}; tek başına çalışmadığı için ayrılan adım ${ayrilan}`);
console.log(`Adım adım sınama: ${olcu.length} ölçüden ${bak} çalışanı denendi, ${adim} adım, ${kirilim} kırılımlı sorgu, ${hucre} hücre, ${bolme} bölme doğrulandı, ${bilinen.length} değer sınaması, ${hata} hata`);
process.exit(hata ? 1 : 0);
