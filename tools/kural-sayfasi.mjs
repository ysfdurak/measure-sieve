// Kural sayfaları: web/kurallar.html (TR) ve web/rules.html (EN). Her kural kendi bağlantısıyla (#neverTrue): ne olur, neden, ne yapmalı; varsa hatalı ve düzelmiş yazım.
// Metinler uygulamanın kendi metnidir, örnekler testte denenen örneklerdir (tools/kural-ornekleri.mjs); sayfa elle yazılmaz ki kuralla ayrı düşmesin.
// Kullanım: node tools/kural-sayfasi.mjs          (denetler; fark varsa hata verir, CI kapısı)
//           node tools/kural-sayfasi.mjs --yaz
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEALTH_RULES, HEALTH_GROUPS } from '../web/js/health.js';
import { makeT } from '../web/js/i18n.js';
import { ORNEK } from './kural-ornekleri.mjs';

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SITE = 'https://measure-sieve.ysfdurak.com/';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TR = { Sales: 'Satış', Revenue: 'Ciro', Cost: 'Maliyet', Units: 'Adet', Kind: 'Kanal', Qty: 'Miktar', Price: 'Fiyat', ProductID: 'ÜrünKodu', Product: 'Ürün', Name: 'Ad', ID: 'Kod', Date: 'Tarih', Online: 'İnternet', Store: 'Mağaza', Return: 'İade', Cancelled: 'İptal', Low: 'Düşük', High: 'Yüksek', Prev: 'Önceki', Total: 'Toplam', Income: 'Gelir', Result: 'Sonuç', Old: 'Eski', Year: 'Yıl', MonthNo: 'AyNo' };
const cevir = (s, lang, tur) => (lang === 'tr' && tur !== 'sorgu' && tur !== 'ikinci' ? s.replace(/[A-Za-z]+/g, w => TR[w] || w) : s);
const M = {
  tr: { dosya: 'kurallar.html', diger: 'rules.html', digerAd: 'English', uyg: 'Measure Sieve', geri: './', baslik: 'Model sağlığı kuralları', acik: 'Measure Sieve kuralları: Power BI modelinde yanlış sayıya, yavaşlığa ve kafa karışıklığına yol açan yazımlar, nedeni ve çözümü.', giris: n => `${n} kural. Her biri ne olduğunu, neden sorun olduğunu ve ne yapılacağını söyler. Dosya tarayıcıda okunur, hiçbir yere gönderilmez; veri satırlarına bakılmaz.`, sira: 'Önemli olan önce: yanlış sayı riski en üstte, düzen önerileri en altta.', ara: 'Kural ara', bos: 'Bu sözcükle kural bulunamadı.', kotu: 'Uyarı çıkar', iyi: 'Uyarı çıkmaz', ad: 'Ölçünün adı', sirala: 'Ay sütununun sıralama sütunu', bicim: 'Biçim', h2: 'Kuralı kapatma, bulguyu kabul etme', kapat: 'Modelin yanına measure-sieve.json koy. Kapattığın kural hiçbir yerde çıkmaz; bilerek bırakılan bulgu nedeniyle birlikte ayrı listede durur.', neden: 'Sözleşme gereği iki yön gerekli', yardim: 'Ekip ayarları' },
  en: { dosya: 'rules.html', diger: 'kurallar.html', digerAd: 'Türkçe', uyg: 'Measure Sieve', geri: './?lang=en', baslik: 'Model health rules', acik: 'Measure Sieve rules: patterns in a Power BI model that lead to wrong numbers, slow reports and confusion, with the reason and the fix.', giris: n => `${n} rules. Each one says what happens, why it matters and what to do. The file is read in your browser and sent nowhere; data rows are not read.`, sira: 'Most important first: risk of wrong numbers on top, tidiness at the bottom.', ara: 'Search rules', bos: 'No rule matches this word.', kotu: 'Triggers the warning', iyi: 'No warning', ad: 'Measure name', sirala: 'Sort-by column of Month', bicim: 'Format', h2: 'Turn a rule off, accept a finding', kapat: 'Put measure-sieve.json next to the model. A rule you turn off appears nowhere; a finding you keep on purpose stays in a separate list with its reason.', neden: 'Both directions are needed by contract', yardim: 'Team settings (Turkish)' }
};
export function sayfa(lang) {
  const m = M[lang], t = makeT(lang);
  const kart = ([k]) => { const o = ORNEK[k], not = !o ? '' : o.tur === 'sirala' ? m.sirala : o.format && /%/.test(o.format) ? `${m.bicim}: ${o.format}` : ['periodName', 'countFact', 'fixedDays'].includes(k) ? `${m.ad}: ${k === 'countFact' ? (lang === 'tr' ? 'Satılan ürün' : o.ad) : lang === 'tr' ? o.ad.replace('Revenue', 'Ciro') : o.ad}` : '';
    return `<article class="kural" id="${k}"><header><h3>${esc(t('hl.' + k))}</h3><a class="kk" href="#${k}"><code>${k}</code></a></header>
<p>${esc(t(`hl.${k}.why`))}</p>
${o ? `${not ? `<p class="muted">${esc(not)}</p>\n` : ''}<div class="ikili"><div><h4>${m.kotu}</h4><pre>${esc(cevir(o.kotu, lang, o.tur))}</pre></div><div><h4>${m.iyi}</h4><pre>${esc(cevir(o.iyi, lang, o.tur))}</pre></div></div>\n` : ''}</article>`; };
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${m.baslik} · ${m.uyg}</title>
<meta name="description" content="${esc(m.acik)}">
<link rel="canonical" href="${SITE}${m.dosya.replace('.html', '')}">
<link rel="alternate" hreflang="tr" href="${SITE}kurallar"><link rel="alternate" hreflang="en" href="${SITE}rules">
<meta property="og:title" content="${m.baslik} · ${m.uyg}"><meta property="og:description" content="${esc(m.acik)}"><meta property="og:url" content="${SITE}${m.dosya.replace('.html', '')}">
<link rel="icon" href="ikon/192.png"><link rel="apple-touch-icon" href="ikon/192.png"><link rel="stylesheet" href="fonts/fonts.css"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="kurallar.css"></head>
<body><div class="wrap">
<nav class="bar"><a href="${m.geri}">${m.uyg}</a><a href="${m.diger}" hreflang="${lang === 'tr' ? 'en' : 'tr'}" lang="${lang === 'tr' ? 'en' : 'tr'}">${m.digerAd}</a></nav>
<header class="kbas"><h1>${m.baslik}</h1><p>${m.giris(HEALTH_RULES.length)}</p><p class="muted">${m.sira}</p>
<label class="kara"><span>${m.ara}</span><input type="search" id="ara" autocomplete="off"></label><p id="bos" role="status" hidden>${m.bos}</p></header>
<main class="kliste">
${HEALTH_GROUPS.map(g => `<section class="kgrup"><h2>${esc(t('hl.g.' + g))}</h2>\n${HEALTH_RULES.filter(r => r[1] === g).map(kart).join('\n')}</section>`).join('\n')}
</main>
<section class="kekip"><h2>${m.h2}</h2><p>${m.kapat} <a href="https://github.com/ysfdurak/measure-sieve/blob/main/docs/EKIP_AYARLARI.md">${m.yardim}</a></p>
<pre>{ "off": ["noDesc"], "accepted": [{ "rule": "bidi", "item": "*", "reason": "${m.neden}" }] }</pre></section>
<footer class="bar"><a href="https://github.com/ysfdurak/measure-sieve">GitHub</a><a href="https://ysfdurak.com">ysfdurak.com</a></footer>
</div><script src="js/kurallar.js" type="module"></script></body></html>
`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let hata = 0;
  for (const lang of ['tr', 'en']) { const y = path.join(KOK, 'web', M[lang].dosya), yeni = sayfa(lang); let eski = ''; try { eski = readFileSync(y, 'utf8'); } catch { /* ilk yazım */ }
    if (process.argv.includes('--yaz')) writeFileSync(y, yeni); else if (eski !== yeni) { console.error(`web/${M[lang].dosya} güncel değil: node tools/kural-sayfasi.mjs --yaz`); hata = 1; } }
  console.log(`${HEALTH_RULES.length} kural, ${Object.keys(ORNEK).length} örnek`); process.exitCode = hata;
}
