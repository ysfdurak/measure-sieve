// Gerçek bir modelin tanımını (model.bim) sentetik satırlarla doldurur: node buyuk-model.mjs <giriş.bim> <çıkış.bim> [en büyük tablonun satırı] [model adı]
// Tablolar, sütunlar, ilişkiler, ölçüler, hesap grupları ve roller aynen kalır; yalnız verinin geldiği yer değişir: her tablo,
// ilişkilerle tutarlı değer üreten bir hesaplanmış tabloya çevrilir. Ölçülerde geçen metinler sütunun değerleri arasına konur ki koşullar boş kalmasın.
import { readFile, writeFile } from 'node:fs/promises';
const [giris, cikis, satir = '5000000', modelAdi = 'model'] = process.argv.slice(2), BUYUK = +satir;
const db = JSON.parse((await readFile(giris, 'utf8')).replace(/^\uFEFF/, '')), m = db.model, metin = e => (Array.isArray(e) ? e.join('\n') : String(e || '')), k = (t, c) => (t + '\u0001' + c).toLowerCase(), tirnak = s => '"' + String(s).replace(/"/g, '""') + '"';
const rel = m.relationships || [], tek = new Set(), cok = new Map(); // tek: "bir" tarafındaki sütun · cok: "çok" tarafı → bağlandığı sütun
for (const r of rel) { const [a, b] = [[r.fromTable, r.fromColumn], [r.toTable, r.toColumn]]; if ((r.toCardinality || 'one') === 'one') { tek.add(k(...b)); if (!cok.has(k(...a))) cok.set(k(...a), b); } if (r.fromCardinality === 'one') tek.add(k(...a)); }
// Ölçülerin, hesaplanan sütunların ve rollerin sorduğu sabitler
const sabit = new Map(), hepsi = [...m.tables.flatMap(t => [...(t.measures || []), ...(t.columns || []), ...((t.calculationGroup || {}).calculationItems || [])].map(x => metin(x.expression))), ...(m.roles || []).flatMap(r => (r.tablePermissions || []).map(p => metin(p.filterExpression)))].join('\n');
for (const x of hepsi.matchAll(/(?:'([^']+)'|([\p{L}_][\p{L}\p{N}_]*))\[([^\]]+)\]\s*(?:={1,2}|<>|IN)\s*(\{[^}]{1,600}\}|"[^"\n]{1,80}"|-?\d+)/giu)) { const a = k(x[1] || x[2], x[3]); if (!sabit.has(a)) sabit.set(a, new Set()); for (const v of x[4].matchAll(/"([^"]*)"|-?\d+/g)) if (sabit.get(a).size < 24) sabit.get(a).add(v[1] ?? v[0]); }
const gelen = t => rel.filter(r => r.toTable === t.name).length, giden = t => rel.filter(r => r.fromTable === t.name).length, ham = t => (t.partitions || []).filter(p => p.source && p.source.type === 'calculated').map(p => metin(p.source.expression)).join(' ');
// Hesap grubu, alan parametresi ve sabit liste aynen kalır; öteki hesaplanmış tablolar da doldurulur (boş kaynağa bakıp hata verirler, motor bütün yenilemeyi geri alır)
const hesap = t => t.calculationGroup || /\bNAMEOF\b/i.test(ham(t)) || /^\s*(?:\{|DATATABLE|ROW|GENERATESERIES)/i.test(ham(t));
const olgu = m.tables.filter(t => !hesap(t) && giden(t) && !gelen(t)).sort((a, b) => giden(b) - giden(a) || (b.columns || []).length - (a.columns || []).length), N = new Map(); // olgu tablosu: dışarı bağlanan, kendisine bağlanılmayan
olgu.forEach((t, i) => N.set(t.name, i === 0 ? BUYUK : i < 4 ? Math.round(BUYUK / 5) : 50000));
const tarihMi = t => (t.columns || []).some(c => c.dataType === 'dateTime' && tek.has(k(t.name, c.name)));
m.tables.forEach(t => { if (!N.has(t.name)) N.set(t.name, tarihMi(t) ? 1461 : gelen(t) ? 20000 : 500); });
const anahtar = (tip, x) => (tip === 'string' ? `"K" & ${x}` : tip === 'dateTime' ? `DATE(2023, 1, ${x})` : tip === 'boolean' ? `MOD(${x}, 2) = 0` : tip === 'double' || tip === 'decimal' ? `${x} * 1.0` : x);
const sutun = new Map(m.tables.flatMap(t => (t.columns || []).map(c => [k(t.name, c.name), { c, t }])));
function deger(t, c, i) {
  const a = k(t.name, c.name), tip = c.dataType, x = '[Value]', s = [...(sabit.get(a) || [])], ad = c.name.toLowerCase();
  if (tek.has(a)) return anahtar(tip, x);
  const b = cok.get(a); if (b) { const h = sutun.get(k(...b)), n = h ? N.get(h.t.name) || 500 : 500; return anahtar(h ? h.c.dataType : tip, `(MOD(${x} * ${7919 + i * 2}, ${n}) + 1)`); } // 7919 asal: satırlar anahtarlara eşit dağılır
  if (tarihMi(t) && tip === 'int64') { const g = `DATE(2023, 1, ${x})`; if (/year|yıl|ano|année|jahr/.test(ad)) return `YEAR(${g})`; if (/quarter|çeyrek|trimestre/.test(ad)) return `QUARTER(${g})`; if (/month|ay\b|mes|mois/.test(ad)) return `MONTH(${g})`; if (/day|gün|dia|jour/.test(ad)) return `DAY(${g})`; }
  if (tip === 'string') { const l = [...s, ...Array.from({ length: Math.max(3, 30 - s.length) }, (_, j) => `${c.name.slice(0, 12)} ${j + 1}`)]; return `SWITCH(MOD(INT(${x} / ${1 + (i % 7)}) + ${i}, ${l.length}), ${l.slice(0, -1).map((v, j) => `${j}, ${tirnak(v)}`).join(', ')}, ${tirnak(l.at(-1))})`; }
  if (tip === 'dateTime') return `DATE(2023, 1, 1) + MOD(${x} * ${13 + i}, 1461)`;
  if (tip === 'boolean') return `MOD(${x} * ${3 + i}, 3) = 0`;
  if (tip === 'int64') { const u = s.filter(v => /^-?\d+$/.test(v)); return u.length > 1 ? `SWITCH(MOD(${x}, ${u.length}), ${u.slice(0, -1).map((v, j) => `${j}, ${v}`).join(', ')}, ${u.at(-1)})` : `MOD(${x} * ${7919 + i * 6}, 1000)`; }
  if (tip === 'decimal' || tip === 'double') return `DIVIDE(MOD(${x} * ${104729 + i * 2}, 100000), 100)`;
  return `"x"`;
}
m.tables = m.tables.filter(t => !/^(?:LocalDateTable|DateTableTemplate)_/.test(t.name)); { const v = new Set(m.tables.map(t => t.name)); m.relationships = rel.filter(r => v.has(r.fromTable) && v.has(r.toTable)); } let toplam = 0;
for (const t of m.tables) {
  delete t.annotations; delete t.refreshPolicy; delete t.lineageTag; delete t.changedProperties; delete t.extendedProperties;
  for (const c of [...(t.columns || []), ...(t.measures || [])]) { delete c.annotations; delete c.variations; delete c.changedProperties; delete c.extendedProperties; delete c.relatedColumnDetails; delete c.alternateOf; }
  delete t.excludeFromModelRefresh; // hesaplanmış tabloda bu işaretle model kurulmaz
  (t.columns || []).forEach(c => { delete c.sortByColumn; if (c.type === 'calculated' && tek.has(k(t.name, c.name))) { c.type = 'data'; delete c.expression; if (!c.dataType) c.dataType = 'string'; } }); // üretilen veri sıralama kuralına uymaz; ilişkinin "bir" ucu tekil olmalı
  if (hesap(t)) continue;
  const veri = (t.columns || []).filter(c => c.type !== 'calculated' && c.type !== 'rowNumber'), n = N.get(t.name); toplam += n;
  if (!veri.length) { // yalnız ölçü taşıyan tablo
    t.columns = [...(t.columns || []), { type: 'calculatedTableColumn', name: '_', dataType: 'int64', isHidden: true, sourceColumn: '[_]' }]; t.partitions = [{ name: t.name, mode: 'import', source: { type: 'calculated', expression: 'ROW("_", 1)' } }]; continue;
  }
  veri.forEach(c => { c.type = 'calculatedTableColumn'; if (!['string', 'int64', 'double', 'decimal', 'dateTime', 'boolean'].includes(c.dataType)) c.dataType = 'string'; c.sourceColumn = `[${c.name.replace(/]/g, ']]')}]`; delete c.sourceProviderType; delete c.encodingHint; delete c.isNameInferred; delete c.isDataTypeInferred; });
  t.partitions = [{ name: t.name, mode: 'import', source: { type: 'calculated', expression: `SELECTCOLUMNS(\n    GENERATESERIES(1, ${n}),\n    ${veri.map((c, i) => `${tirnak(c.name)}, ${deger(t, c, i)}`).join(',\n    ')}\n)` } }];
}
// Aynı sütunda farklı tür: ilişki kurulamaz. Anahtarın türü karşı tarafınkine çekilir
for (const r of rel) { const a = sutun.get(k(r.fromTable, r.fromColumn)), b = sutun.get(k(r.toTable, r.toColumn)); if (a && b && a.c.type === 'calculatedTableColumn') a.c.dataType = b.c.dataType; for (const x of ['annotations', 'changedProperties', 'relyOnReferentialIntegrity', 'joinOnDateBehavior']) delete r[x]; }
delete m.expressions; delete m.dataSources; delete m.annotations; delete m.queryGroups; delete m.cultures; delete m.perspectives; delete m.defaultPowerBIDataSourceVersion; delete m.sourceQueryCulture; delete m.bindingInfoCollection;
for (const r of m.roles || []) { delete r.members; delete r.annotations; }
m.defaultMode = 'import'; db.name = modelAdi; delete db.id; await writeFile(cikis, JSON.stringify(db));
console.log(`Model: ${m.tables.length} tablo, ${rel.length} ilişki, ${m.tables.reduce((a, t) => a + (t.measures || []).length, 0)} ölçü, ${(m.roles || []).length} rol; ${toplam.toLocaleString('tr-TR')} satır üretilecek, en büyük tablo ${olgu[0] ? olgu[0].name : '-'} (${BUYUK.toLocaleString('tr-TR')})`);
