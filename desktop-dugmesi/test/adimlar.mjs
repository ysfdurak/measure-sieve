// Adım adım sınama sorguları gerçek motorda: açık Power BI Desktop'taki raporun her ölçüsü için üretilen sorgu çalıştırılır.
// Kullanım: node desktop-dugmesi/test/adimlar.mjs <port> <rapor.pbix>. Ölçünün kendisi çalışmıyorsa (modelin hatası) sayılmaz.
import { readPath } from '../../mcp/files.mjs';
import { runQueries } from '../../mcp/desktop.mjs';
import { buildProjects, analyze, nodeLabel } from '../../web/js/core.js';
import { stepQuery, compareQuery, testQuery } from '../../web/js/sorgu-uret.js';
import { makeT } from '../../web/js/i18n.js';

const [port, dosya] = process.argv.slice(2), t = makeT('tr'), sure = Date.now() + 150000; // neden: rapor başına iki buçuk dakika; kalan ölçüler sayıyla söylenir
const r = await readPath(dosya), x = buildProjects([r.extraction]).projects.map(analyze).find(p => p.hasModel), br = s => '[' + s.replace(/]/g, ']]') + ']';
const olcu = x.nodes.filter(n => n.kind === 'measure' && n.expr && n.origin === 'model'), bir = async q => (await runQueries(+port, q, { timeoutMs: 140000 }));
let bak = 0, adim = 0, kirilim = 0, bolme = 0, hata = 0; const yaz = (n, q, e) => { if (++hata <= 12) console.log(`HATA  ${nodeLabel(n)}: ${String(e).slice(0, 300)}\n${q}`); }, bilinen = [];
for (let i = 0; i < olcu.length && Date.now() < sure; i += 8) {
  const L = olcu.slice(i, i + 8), Q = L.map(n => stepQuery(x, n.id, t)), C = L.map(n => compareQuery(x, n.id, n.expr, t));
  const s = new Map((await bir(L.flatMap((n, j) => [{ id: `v${j}`, dax: `EVALUATE ROW("v", ${br(n.name)})` }, { id: `t${j}`, dax: Q[j].total }, ...(Q[j].by ? [{ id: `b${j}`, dax: Q[j].by }] : []), { id: `c${j}`, dax: C[j].total }]))).map(k => [k.id, k]));
  L.forEach((n, j) => {
    const v = s.get(`v${j}`), a = s.get(`t${j}`), b = s.get(`b${j}`), c = s.get(`c${j}`); if (v.error) return; bak++; adim += Q[j].steps.length;
    if (a.error) yaz(n, Q[j].total, a.error); else {
      if (a.rows[0][0] !== v.rows[0][0] && !/RAND|NOW|TODAY/i.test(n.expr)) yaz(n, Q[j].total, `sonuç ${a.rows[0][0]}, tek başına ${v.rows[0][0]}`);
      const P = Q[j].steps.findIndex(k => k.label === t('dbg.num')), D = Q[j].steps.findIndex(k => k.label === t('dbg.den')), [p, d, z] = [a.rows[0][P + 1], a.rows[0][D + 1], a.rows[0][0]];
      if (P >= 0 && D >= 0 && [p, d, z].every(k => typeof k === 'number') && d) { bolme++; if (Math.abs(p / d - z) > 1e-6 * Math.max(1, Math.abs(z))) yaz(n, Q[j].total, `pay ${p} / payda ${d} ≠ sonuç ${z}`); }
      if (typeof z === 'number' && bilinen.length < 20) bilinen.push({ measure: n.name, expect: z });
    }
    if (b) { kirilim++; if (b.error && !/timeout|memory|resources|zaman|cancel/i.test(b.error)) yaz(n, Q[j].by, b.error); }
    if (c.error) yaz(n, C[j].total, c.error); else if (c.rows.length && !/RAND|NOW|TODAY/i.test(n.expr)) yaz(n, C[j].total, 'aynı formül farklı göründü');
  });
}
if (bilinen.length) { // beklenen değer sınaması: doğru değer geçer, yanlış değer kalır
  const q = testQuery(x, [...bilinen, { ...bilinen[0], expect: bilinen[0].expect * 1.0001 + 1 }], t), [s] = await bir([{ id: 's', dax: q.dax }]), d = (s.rows || []).map(k => k[4]);
  if (s.error || d.slice(0, -1).some(k => k !== t('tst.ok')) || d.at(-1) !== t('tst.fail')) yaz({ kind: 'measure', name: 'sınama' }, q.dax, s.error || d.join(', '));
}
console.log(`Adım adım sınama: ${olcu.length} ölçüden ${bak} çalışanı denendi, ${adim} adım, ${kirilim} kırılımlı sorgu, ${bolme} bölme doğrulandı, ${bilinen.length} değer sınaması, ${hata} hata`);
process.exit(hata ? 1 : 0);
