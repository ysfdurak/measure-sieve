// Bozma testi (27 Aralık 2026, olcu-elegi-2-01 ve türdeşleri; ortak kural K5): geçerli bir TMDL modeli tohumlu olarak bozulur
// (satır sil, girintiyi boz, çakışma işareti ekle, girintisiz anlamsız satır ekle, dosyayı kes, satır sonunu değiştir).
// Kural: bozuk modelde, sağlam modelde aday olmayan bir öğe "kullanılmıyor" çıkıyorsa ya "model tam okunamadı" notu vardır
// ya da o öğenin adı dosyalardan gerçekten eksilmiştir (başvuruyu taşıyan satır silinmiş ya da kesilen kısımda kalmıştır)
// ya da onu kullanan bütün ölçüler aynı nedenle gitmiştir (zincir). İkinci ve üçüncü koşul okuyucudan bağımsız sayılır:
// ad düz metin aramasıyla, "kim kimi kullanıyor" bilgisi modeli kuran işlevin kendi listesinden. Deneme sayısı: yerelde 500, CI'da 100 (BOZMA_DENEME ile değişir).
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGroup, buildProjects, analyze, CANDIDATE } from '../web/js/core.js';

const DENEME = Number(process.env.BOZMA_DENEME) || (process.env.CI ? 100 : 500), TOHUM = Number(process.env.BOZMA_TOHUM) || 20261227;
const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const enc = s => new TextEncoder().encode(s);
const entry = (path, data) => ({ path, read: async () => enc(typeof data === 'string' ? data : JSON.stringify(data)) });
const TABLO = 6, no = n => String(n).padStart(2, '0');

/** Model: 6 tablo; her tabloda 6 ölçü, 5 veri sütunu, 1 hesaplanmış sütun. Adlar tekil ve birbirinin parçası değil.
    Elle kurulan kullanım (t = tablo, s = sonraki tablo):
      Olcu_t_4 raporda. Olcu_t_4 → Olcu_t_2, Olcu_t_3. Olcu_t_2 (çok satırlı) → Sutun_t_2, Olcu_t_1. Olcu_t_1 → Sutun_s_1. Olcu_t_3 (çitli) → Sutun_s_3.
      Sutun_t_1 ayrıca ilişki anahtarı. Olcu_t_5 → Sutun_t_4 (ikisi de aday: zincir). Olcu_t_6, Sutun_t_5, Hesap_t aday.
    Beklenen aday listesi buradan, okuyucudan bağımsız yazıldı. */
function model() {
  const files = {}, aday = [], kullanan = {};
  const kul = (ad, ...kim) => { (kullanan[ad] = kullanan[ad] || []).push(...kim); };
  for (let t = 1; t <= TABLO; t++) {
    const T = 'T' + no(t), s = no(t % TABLO + 1), k = no(t), O = i => `Olcu_${k}_${i}`, C = i => `Sutun_${k}_${i}`;
    const L = [`table ${T}`, `\tlineageTag: t-${k}`, '',
      `\tmeasure ${O(1)} = SUM ( T${s}[Sutun_${s}_1] )`, '\t\tformatString: 0', `\t\tlineageTag: o-${k}-1`, '',
      `\t/// çok satırlı ifade`, `\tmeasure ${O(2)} =`, `\t\t\tVAR x = SUM ( ${T}[${C(2)}] )`, '\t\t\tRETURN', `\t\t\t    x + [${O(1)}]`, '\t\tformatString: #,0.00', `\t\tlineageTag: o-${k}-2`, '',
      `\tmeasure ${O(3)} = \`\`\``, `\t\t\tCALCULATE (`, `\t\t\t\tMAX ( T${s}[Sutun_${s}_3] )`, '\t\t\t)', '\t\t\t```', `\t\tlineageTag: o-${k}-3`, '',
      `\tmeasure ${O(4)} = DIVIDE ( [${O(2)}], [${O(3)}] )`, `\t\tlineageTag: o-${k}-4`, '',
      `\tmeasure ${O(5)} = MIN ( ${T}[${C(4)}] )`, `\t\tlineageTag: o-${k}-5`, '', `\tmeasure ${O(6)} = 1`, `\t\tlineageTag: o-${k}-6`, ''];
    for (let c = 1; c <= 5; c++) L.push(`\tcolumn ${C(c)}`, '\t\tdataType: double', `\t\tlineageTag: s-${k}-${c}`, '\t\tsummarizeBy: none', `\t\tsourceColumn: ${C(c)}`, '', `\t\tannotation SummarizationSetBy = Automatic`, '');
    L.push(`\tcolumn Hesap_${k} = 2 * 3`, '\t\tdataType: int64', `\t\tlineageTag: h-${k}`, '', `\tpartition ${T} = m`, '\t\tmode: import', '\t\tsource =', '\t\t\t\tlet', `\t\t\t\t    Kaynak = Table.FromRows({}, {"a"})`, '\t\t\t\tin', '\t\t\t\t    Kaynak', '', '\tannotation PBI_ResultType = Table', '');
    files[`tables/${T}.tmdl`] = L.join('\n');
    aday.push(O(5), O(6), C(4), C(5), `Hesap_${k}`);
    kul(O(2), O(4)); kul(O(3), O(4)); kul(C(2), O(2)); kul(O(1), O(2)); kul(`Sutun_${s}_1`, O(1)); kul(`Sutun_${s}_3`, O(3)); kul(C(4), O(5));
  }
  const rel = []; for (let t = 1; t < TABLO; t++) rel.push(`relationship r-${no(t)}`, `\tfromColumn: T${no(t)}.Sutun_${no(t)}_1`, `\ttoColumn: T${no(t + 1)}.Sutun_${no(t + 1)}_1`, '');
  files['relationships.tmdl'] = rel.join('\n');
  files['model.tmdl'] = ['model Model', '\tculture: tr-TR', '', ...Array.from({ length: TABLO }, (_, i) => `ref table T${no(i + 1)}`), ''].join('\n');
  return { files, aday: aday.sort(), kullanan };
}
const P = 'R.Report/definition/pages/p1/';
const report = [entry('R.Report/definition.pbir', { datasetReference: { byPath: { path: '../M.SemanticModel' } } }), entry(P + 'page.json', { name: 'p1', displayName: 'Sayfa' }),
  ...Array.from({ length: TABLO }, (_, i) => entry(`${P}visuals/v${i}/visual.json`, { name: 'v' + i, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ field: { Measure: { Expression: { SourceRef: { Entity: 'T' + no(i + 1) } }, Property: `Olcu_${no(i + 1)}_4` } } }] } } } } }))];
const load = async files => { const g = await extractGroup({ label: 'r', kind: 'zip', entries: [...Object.entries(files).map(([p, t]) => entry('M.SemanticModel/definition/' + p, t)), ...report] }); return analyze(buildProjects([g]).projects[0]); };
const candidates = r => r.items.filter(n => CANDIDATE(n.status)).map(n => n.name).sort();
const say = (files, ad) => Object.values(files).join('\n').split(ad).length - 1;

const COP = ['}', ')', '{{YER_TUTUCU}}', '// yorum', '42', '"metin"', '];', '<<<<<<< HEAD', '=======', '>>>>>>> dal', '||||||| ata'];
function boz(text, r) {
  const pick = n => Math.floor(r() * n), ls = text.split('\n'), tur = ['sil', 'girinti', 'catisma', 'cop', 'kes', 'satirsonu'][pick(6)];
  if (tur === 'sil') { for (let k = 1 + pick(3); k > 0 && ls.length > 1; k--) ls.splice(pick(ls.length), 1); return [tur, ls.join('\n')]; }
  if (tur === 'girinti') { for (let k = 1 + pick(2); k > 0; k--) { const i = pick(ls.length), nasil = pick(4); ls[i] = nasil === 0 ? ' '.repeat(1 + pick(3)) + ls[i].replace(/^\t+/, '') : nasil === 1 ? ls[i].replace(/^\t/, '') : nasil === 2 ? '\t' + ls[i] : ls[i].replace(/^\t+/, ''); } return [tur, ls.join('\n')]; }
  if (tur === 'catisma') { const a = pick(ls.length), b = a + 1 + pick(6), c = b + 1 + pick(6); ls.splice(Math.min(c, ls.length), 0, '>>>>>>> dal'); ls.splice(Math.min(b, ls.length), 0, '======='); ls.splice(a, 0, '<<<<<<< HEAD'); return [tur, ls.join('\n')]; }
  if (tur === 'cop') { ls.splice(pick(ls.length), 0, COP[pick(COP.length)]); return [tur, ls.join('\n')]; }
  if (tur === 'kes') return [tur, text.slice(0, pick(text.length + 1))];
  const nl = pick(3); return [tur, nl === 2 ? ls.map(l => l + (r() < .5 ? '\r\n' : '\r')).join('') : ls.join(nl ? '\r' : '\r\n')];
}

test(`Bozma: ${DENEME} bozuk modelde uyarısız yeni "kullanılmıyor" çıkmaz (tohum ${TOHUM})`, async () => {
  const { files, aday, kullanan } = model(), r0 = await load(files);
  assert.equal(r0.items.length, TABLO * 12, 'elle sayım: tablo başına 6 ölçü + 6 sütun');
  assert.deepEqual(candidates(r0), aday, 'sağlam modelin aday listesi elle kurulan listeyle aynı olmalı');
  assert.deepEqual(r0.modelUnread, [], 'sağlam modelde uyarı çıkmamalı');
  const r = rnd(TOHUM), paths = Object.keys(files), base = new Set(aday), T = { uyari: 0, ayni: 0, eksilen: 0 }, hata = [];
  for (let n = 0; n < DENEME; n++) {
    const p = paths[Math.floor(r() * paths.length)], [tur, yeni] = boz(files[p], r), f = { ...files, [p]: yeni };
    const res = await load(f), fazla = candidates(res).filter(x => !base.has(x));
    if (res.modelUnread.length) { T.uyari++; assert.ok(res.notes.some(x => x.code === 'modelPartUnreadable')); assert.deepEqual(candidates(res), [], `deneme ${n}: uyarı varken aday çıkmamalı`); continue; }
    if (!fazla.length) { T.ayni++; continue; }
    const var_ = new Set(res.items.map(x => x.name)), yeniAday = new Set(candidates(res));
    // Haklı: adı eksilmiş, ya da bütün kullananları (ölçü) ya yok ya aday ve onlar da haklı
    const hakli = (x, d = 0) => say(f, x) < say(files, x) || (d < 8 && (kullanan[x] || []).length > 0 && kullanan[x].every(u => (!var_.has(u) || yeniAday.has(u)) && hakli(u, d + 1)));
    const haksiz = fazla.filter(x => !hakli(x));
    if (haksiz.length) hata.push(`deneme ${n} (${tur}, ${p}): ${haksiz.join(', ')}`); else T.eksilen++;
  }
  assert.deepEqual(hata, [], `uyarısız yeni aday: ${hata.length}/${DENEME}`);
  console.log(`# bozma: ${DENEME} deneme, ${T.uyari} uyarılı, ${T.ayni} aday artmadı, ${T.eksilen} adayın metni dosyadan eksilmişti`);
});
