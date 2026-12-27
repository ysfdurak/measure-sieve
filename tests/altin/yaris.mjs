#!/usr/bin/env node
// Sürekli kontrol yarışı: aynı altın sorular iki sürümde koşar, sonuçlar uygulamadan bağımsız hesapla karşılaştırılır.
// Kaynak: ysfdurak.com/sablonlar/surekli-kontrol/yaris.mjs
// Kopya `esitle.sh` ile gelir, elle değişmez (tara.py → kopya-sapma). Projeye özgü hiçbir şey içermez, bağımlılık yok. Ayrıntı: README.md.
//
//   node yaris.mjs --uyarlayici u.mjs --sorular altin.json --yeni . --eski ../yayinda [--bilinen bilinen.json]
//                  [--eski-kayit klasör] [--yayindaki ../yayinda/…/klasör] [--sessiz-kirmizi 1] [--ozet dosya] [--yakalanan dosya] [--saniye 60]
// --yayindaki: ana daldaki soru klasörü (altin.json, bilinen.json, uyarlayıcı, eski-kayit). Düzeneğin kendisinde yapılan değişiklik özette büyük yazılır.
//
// uyari: true, false ya da görünüm başına { ad: true }.
// Uyarlayıcı .mjs ya da .py olabilir (.py: yanındaki yaris_isci.py koşturur, işlev adları aynı, eskiKayit yerine eski_kayit).
// Uyarlayıcı: yukle(kök) → sürüm; kostur(sürüm, soru) → { gorunum: { ad: iç içe sonuç }, uyari } ya da { hata: "red" | "çöktü: …" };
// eskiKayit(sürüm, kayıt) → aynı biçim. Soru: { id, kume, konu, girdi, beklenen } (beklenen: iç içe sonuç ya da { hata: "red" }).
// Soruda "bilinemez": "neden" varsa doğru sayı girdiden çıkmaz: uygulama uyarıyorsa özete yalnız sayısı yazılır, uyarmıyorsa sessiz yanlıştır.
// Görünüm beklenenin bir bölümünü verebilir; beklenen her alan en az bir görünümde bulunmalıdır.
// Soru dosyasında "agir": ["alan", …] varsa o alanlarda yanlış her kümede kırmızıdır: gerekçe geçmez, ana dalın da yanlış olması yetmez; yalnız
// "acik" listesinde yazan (iki sürümün de yanlış yaptığı) soru geçer.
// KIRMIZI: gündelikte yalnız eski doğru; öteki kümede yalnız eski doğru ve bilinen.json "kabul"de gerekçesi yok; yeni sessiz yanlış;
// hakem yumuşadıysa (soru klasöründeki bir dosya değişince ana daldaki düzenek de yeni kodda koşar; onun yanlış gördüğünü PR'ınki görmüyorsa ve
// bilinen.json "hakem"de alanın gerekçesi yoksa); beklenen değeri boş soru varsa ya da ortak soruların beklenen alanları azaldıysa ("alan"da gerekçe yoksa);
// eski kayıt ya da karşılaştırılan alan sayısı ana dala göre azaldıysa (alan için bilinen.json "gorunum"da gerekçe yoksa); --sessiz-kirmizi: listede
// olmayan her sessiz yanlış (haftalık taze sorular); eski kayıtta "eskiKayit"ta gerekçesi olmayan sessiz fark; sürümün koşamaması. Çıkış: 0 yeşil, 1 kırmızı, 2 kurulum hatası.
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

export const SURUM = "1.2.0";

export function duz(nesne, on = "", cikti = {}) {
  for (const [k, v] of Object.entries(nesne ?? {})) {
    const ad = on ? `${on} › ${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) duz(v, ad, cikti);
    else cikti[ad] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return cikti;
}

export function esit(beklenen, gelen, ad = "", tolerans = {}) {
  if (typeof beklenen !== "number" || typeof gelen !== "number") return beklenen === gelen;
  const mutlak = tolerans.mutlak?.[ad.split(" › ").at(-1)] ?? 1e-9;
  return Math.abs(beklenen - gelen) <= Math.max(mutlak, (tolerans.goreli ?? 1e-7) * Math.abs(beklenen));
}

/** onceki: öteki sürümün cevabı; onda bulunan bir görünüm alanı burada yoksa yanlıştır (kaydedince kaybolan takt gibi).
 * Bir sürümün bir soruya cevabı: { dogru, sessiz, yanlis: [{ alan, beklenen, gelen }] }. alan = "görünüm › …". */
export function denetle(beklenen, cevap, tolerans, onceki) {
  if (!cevap) return { dogru: false, sessiz: false, yanlis: [{ alan: "koşmadı", beklenen: "cevap", gelen: "yok" }] };
  if (beklenen.hata) {
    const dogru = cevap.hata === beklenen.hata;
    return { dogru, sessiz: !cevap.hata, yanlis: dogru ? [] : [{ alan: "hata", beklenen: `hata (${beklenen.hata})`, gelen: cevap.hata ?? "uyarısız sonuç" }] };
  }
  if (cevap.hata) return { dogru: false, sessiz: false, yanlis: [{ alan: "hata", beklenen: "sonuç", gelen: cevap.hata }] };
  const bek = duz(beklenen), yanlis = [], gorulen = new Set();
  for (const [ad, sonuc] of Object.entries(cevap.gorunum)) for (const [alan, gelen] of Object.entries(duz(sonuc))) {
    if (!(alan in bek)) continue;
    gorulen.add(alan);
    if (!esit(bek[alan], gelen ?? null, alan, tolerans)) yanlis.push({ alan: `${ad} › ${alan}`, beklenen: bek[alan], gelen: gelen ?? null });
  }
  for (const [ad, sonuc] of Object.entries(onceki?.gorunum ?? {})) {
    const burada = duz(cevap.gorunum[ad]);
    for (const [alan, v] of Object.entries(duz(sonuc))) if (alan in bek && !(alan in burada) && esit(bek[alan], v ?? null, alan, tolerans)) yanlis.push({ alan: `${ad} › ${alan}`, beklenen: bek[alan], gelen: "alan yok" });
  }
  for (const alan of Object.keys(bek)) if (!gorulen.has(alan)) yanlis.push({ alan, beklenen: bek[alan], gelen: "alan yok" });
  const soyledi = (y) => (cevap.uyari !== null && typeof cevap.uyari === "object" ? Boolean(cevap.uyari[y.alan.split(" › ")[0]]) : Boolean(cevap.uyari));
  return { dogru: !yanlis.length, sessiz: yanlis.some((y) => !soyledi(y)), yanlis };
}

/** İki sürümün cevabından tek sınıf. Eskide doğru olan bir alan yenide yanlışsa, başka alanlar iki sürümde yanlış olsa da "yalnizEski"dir. */
export function sinifla(eski, yeni) {
  if (yeni.dogru) return { sinif: eski.dogru ? "ikisi" : "yalnizYeni", alan: null };
  const once = new Set(eski.yanlis.map((y) => y.alan)), kotu = yeni.yanlis.find((y) => !once.has(y.alan));
  const genelHata = eski.yanlis.some((y) => y.alan === "hata" || y.alan === "koşmadı");
  return kotu && !genelHata ? { sinif: "yalnizEski", alan: kotu } : { sinif: "ikisiYanlis", alan: yeni.yanlis[0] };
}

export function yarisi({ sorular, eski, yeni, tolerans, bilinen = {}, gundelikti = new Set(), sessizKirmizi = false, agir = [] }) {
  let coken = 0;
  const kume = {}, satir = [], kabul = new Map((bilinen.kabul ?? []).map((x) => [x.soru, x.neden])), acik = new Map((bilinen.acik ?? []).map((x) => [x.soru, x.neden]));
  for (const soru of sorular) {
    const e = denetle(soru.beklenen, eski[soru.id], tolerans), y = denetle(soru.beklenen, yeni[soru.id], tolerans, eski[soru.id]), s = sinifla(e, y);
    const k = (kume[soru.kume] ??= { ikisi: 0, yalnizYeni: 0, yalnizEski: 0, ikisiYanlis: 0, sessizEski: 0, sessizYeni: 0 });
    k[s.sinif]++;
    k.sessizEski += e.sessiz;
    k.sessizYeni += y.sessiz;
    const gerekce = soru.kume !== "gundelik" && !gundelikti.has(soru.id) && Boolean(kabul.get(soru.id)?.trim());
    const eskiCoktu = e.yanlis.find((x) => x.alan === "hata" || x.alan === "koşmadı"); // yeni eklenen işlev yayındaki sürümde yoktur: "eskiden söylüyordu" denemez
    // Ağır yanlış: gerileyen alan ağırsa gerekçe geçmez; iki sürümde de yanlışsa ancak "acik" listesinde yazıyorsa geçer
    const once = new Set(e.yanlis.map((x) => x.alan)), agirlar = y.yanlis.filter((x) => agir.includes(x.alan.split(" › ").at(-1)));
    const agirKirmizi = agirlar.some((x) => (!once.has(x.alan) && !eskiCoktu) || !acik.has(soru.id));
    if (agirlar.length) s.alan = agirlar.find((x) => !once.has(x.alan)) ?? agirlar[0];
    const kirmizi = agirKirmizi || (s.sinif === "yalnizEski" || (y.sessiz && !e.sessiz && !(eskiCoktu && acik.has(soru.id))) || (sessizKirmizi && y.sessiz && !acik.has(soru.id))) && !gerekce;
    const eskiGelen = s.alan && (e.yanlis.find((x) => x.alan === s.alan.alan)?.gelen ?? eskiCoktu?.gelen ?? s.alan.beklenen);
    if (eskiCoktu && !soru.beklenen.hata) coken++;
    satir.push({ soru, sinif: s.sinif, kirmizi, alan: s.alan, eskiGelen, sessiz: y.sessiz, yanlisAlan: y.yanlis.length, aciklama: acik.get(soru.id) ?? null });
  }
  return {
    kume, satir, coken, kirmizi: satir.filter((x) => x.kirmizi),
    bilinenAcik: satir.filter((x) => x.sinif === "ikisiYanlis" && x.aciklama), yeniAcik: satir.filter((x) => x.sinif === "ikisiYanlis" && !x.kirmizi && !x.aciklama && !(x.soru.bilinemez && !x.sessiz)),
    bilinemez: satir.filter((x) => x.sinif === "ikisiYanlis" && !x.kirmizi && !x.aciklama && x.soru.bilinemez && !x.sessiz),
    duzelen: satir.filter((x) => acik.has(x.soru.id) && ["ikisi", "yalnizYeni"].includes(x.sinif)).map((x) => x.soru.id)
  };
}

/** Önceki sürümlerin kayıtları: sonuç aynı mı, değilse kullanıcıya söyleniyor mu? */
export function eskiKayitlar({ kayitlar, cevap, tolerans, bilinen = {} }) {
  const neden = new Map((bilinen.eskiKayit ?? []).map((x) => [x.kayit, x.neden]));
  const satir = kayitlar.map((k) => ({ kayit: k, ...denetle(k.beklenen, cevap[k.id], tolerans) }));
  const fark = satir.filter((x) => !x.dogru && (x.sessiz || cevap[x.kayit.id]?.hata || !cevap[x.kayit.id]));
  return { toplam: satir.length, ayni: satir.filter((x) => x.dogru).length, kirmizi: fark.filter((x) => !neden.get(x.kayit.id)?.trim()), gerekceli: fark.filter((x) => neden.get(x.kayit.id)?.trim()).length };
}

/** Soru setindeki değişiklik gizlenemez. Soru girdisiyle tanınır: araya soru girince ya da silinince kimlikler kayar, içerik kaymaz. */
export function setFarki(eskiSorular, yeniSorular) {
  const iz = (s) => JSON.stringify([s.tur, s.girdi]), eskiIz = new Set(eskiSorular.map(iz)), kalan = new Map(), kimlik = new Map(yeniSorular.map((s) => [s.id, s]));
  for (const s of yeniSorular) kalan.set(iz(s), [...(kalan.get(iz(s)) ?? []), s]);
  const f = { silinen: [], beklenen: [], girdi: [], kume: [], bilinemez: [], gundelikti: new Set(), eklenen: yeniSorular.filter((s) => !eskiIz.has(iz(s))).length };
  for (const s of eskiSorular) {
    const y = kalan.get(iz(s))?.shift(), yerine = kimlik.get(s.id);
    if (!y) { (yerine && yerine.konu === s.konu && !eskiIz.has(iz(yerine)) ? f.girdi : f.silinen).push(s.id); continue; }
    if (JSON.stringify(s.beklenen) !== JSON.stringify(y.beklenen)) f.beklenen.push(y.id);
    if (y.bilinemez && !s.bilinemez) f.bilinemez.push(y.id);
    if (s.kume !== y.kume) f.kume.push(`${s.id} → ${y.id}`);
    if (s.kume === "gundelik") f.gundelikti.add(y.id);
  }
  return f;
}

/** bilinen.json'a eklenen ve değişen satırlar (silinen satır denetimi sıkılaştırır, yazılmaz). */
export function gerekceFarki(eski, yeni) {
  return Object.fromEntries(Object.entries(yeni).filter(([, v]) => Array.isArray(v)).map(([k, v]) => {
    const once = new Set((eski[k] ?? []).map((x) => JSON.stringify(x)));
    return [k, v.filter((x) => !once.has(JSON.stringify(x))).map((x) => x.soru ?? x.kayit ?? x.ad ?? "?")];
  }).filter(([, v]) => v.length));
}

/** Görünüm başına karşılaştırılan alan sayısı: { hesap: 6100, "Excel EN": 4300, … }. */
export function alanSayisi(sorular, cevap) {
  const n = {};
  for (const s of sorular) for (const [ad, sonuc] of Object.entries(cevap[s.id]?.gorunum ?? {})) {
    const bek = duz(s.beklenen);
    n[ad] = (n[ad] ?? 0) + Object.keys(duz(sonuc)).filter((k) => k in bek).length;
  }
  return n;
}

/** Beklenen alanlar: değeri boş soru ve ana daldaki aynı soruda olup PR'da kaldırılan alanlar { alanın son adı: kaç soruda }. */
export function beklenenAzalan(eskiSorular, yeniSorular) {
  const iz = (s) => JSON.stringify([s.tur, s.girdi]), icerik = new Map(yeniSorular.map((s) => [iz(s), s])), kimlik = new Map(yeniSorular.map((s) => [s.id, s])), azalan = {};
  for (const s of eskiSorular) {
    const ayniKimlik = kimlik.get(s.id), y = icerik.get(iz(s)) ?? (ayniKimlik?.konu === s.konu ? ayniKimlik : null);
    if (!y || (y.beklenen.hata && !s.beklenen.hata)) continue; // soru silindi ya da artık ret bekleniyor: ikisi de ayrıca yazılır
    const simdi = duz(y.beklenen);
    for (const alan of Object.keys(duz(s.beklenen))) if (!(alan in simdi)) { const ad = alan.split(" › ").at(-1); azalan[ad] = (azalan[ad] ?? 0) + 1; }
  }
  return azalan;
}
export const bosBeklenen = (sorular) => sorular.filter((s) => !Object.keys(duz(s.beklenen)).length).map((s) => s.id);

/** Hakem yumuşadı mı? İki düzenek aynı (yeni) kodu yargılar: ana daldakinin yanlış, PR'dakinin doğru bulduğu alanlar { alanın son adı: [soru] }.
 * Ana daldaki düzeneğin koşamadığı ya da tanımadığı alan sayılmaz: yeni soru ve yeni alan serbesttir. */
export function hakemFarki(sorular, anaCevap, prCevap, tolerans) {
  const fark = {};
  let kosmayan = 0;
  for (const s of sorular) {
    const a = anaCevap[s.id], p = prCevap[s.id];
    if (!a || (a.hata && !p?.hata)) { kosmayan++; continue; }
    const benim = new Set(denetle(s.beklenen, p, tolerans).yanlis.map((x) => x.alan));
    for (const x of denetle(s.beklenen, a, tolerans).yanlis) if (x.gelen !== "alan yok" && !benim.has(x.alan) && !benim.has("hata")) (fark[x.alan.split(" › ").at(-1)] ??= new Set()).add(s.id);
  }
  return { fark: Object.fromEntries(Object.entries(fark).map(([k, v]) => [k, [...v]])), kosmayan };
}

/** Düzenekteki değişikliklerin büyük yazılan satırı ve kırmızı nedenleri. */
export function duzenekFarki({ fark, dosya = [], agir, gerekce = {}, tolerans, eskiKayitSayisi, alan, gorunumNeden = [], hakem, azalan = {}, bilinen = {} }) {
  const buyuk = [], kirmizi = [], ek = (ad, l) => l?.length && buyuk.push(`${ad}: ${l.length} (${kisa(l, 4)})`);
  if (fark) { ek("SİLİNEN SORU", fark.silinen); ek("BEKLENENİ DEĞİŞEN SORU", fark.beklenen); ek("GİRDİSİ DEĞİŞEN SORU", fark.girdi); ek("KÜMESİ DEĞİŞEN SORU", fark.kume); ek("BİLİNEMEZ SAYILAN SORU", fark.bilinemez); }
  if (agir && JSON.stringify(agir[0]) !== JSON.stringify(agir[1])) buyuk.push(`AĞIR YANLIŞ SAYILAN ALANLAR: ${agir.map((x) => (x ?? []).join(", ") || "yok").join(" → ")}`);
  if (dosya.length) buyuk.push(`DEĞİŞEN DOSYA: ${dosya.join(", ")}`);
  const ad = { kabul: "GERİLEMESİ KABUL EDİLEN SORU", acik: "BİLİNEN AÇIĞA EKLENEN SORU", hakem: "HAKEMİN ARTIK YANLIŞ SAYMADIĞI ALAN", alan: "KALDIRILMASI KABUL EDİLEN ALAN", eskiKayit: "FARKI KABUL EDİLEN ESKİ KAYIT", gorunum: "KALDIRILMASI KABUL EDİLEN GÖRÜNÜM" };
  for (const [k, l] of Object.entries(gerekce)) ek(ad[k] ?? k.toUpperCase(), l);
  if (tolerans && JSON.stringify(tolerans[0]) !== JSON.stringify(tolerans[1])) buyuk.push(`KARŞILAŞTIRMA PAYI: ${JSON.stringify(tolerans[0])} → ${JSON.stringify(tolerans[1])}`);
  if (eskiKayitSayisi && eskiKayitSayisi[0] !== eskiKayitSayisi[1]) {
    buyuk.push(`ESKİ KAYIT: ${eskiKayitSayisi[0]} → ${eskiKayitSayisi[1]}`);
    if (eskiKayitSayisi[1] < eskiKayitSayisi[0]) kirmizi.push(`eski kayıt sayısı azaldı (${eskiKayitSayisi[0]} → ${eskiKayitSayisi[1]})`);
  }
  const yazili = (ad, k) => bilinen[k]?.some((x) => x.ad === ad && x.neden?.trim());
  const eksik = (l) => `${l.slice(0, 5).map(([ad, n]) => `${ad} (${n} yerde)`).join(", ")}${l.length > 5 ? ` ve ${l.length - 5} alan daha` : ""}`;
  const kalkan = Object.entries(azalan).sort((x, y) => y[1] - x[1]), izinsiz = kalkan.filter(([ad]) => !yazili(ad, "alan"));
  if (kalkan.length) buyuk.push(`KALDIRILAN BEKLENEN ALAN: ${eksik(kalkan)}`);
  if (izinsiz.length) kirmizi.push(`beklenen alan kaldırıldı: ${eksik(izinsiz)}`);
  const yumusak = Object.entries(hakem?.fark ?? {}), acikla = (l) => kisa(l.map(([ad, x]) => `${ad} (${kisa(x, 2)})`), 4).replace(/soru daha$/, "alan daha");
  if (yumusak.length) buyuk.push(`HAKEM YUMUŞADI: ${acikla(yumusak)}`);
  const gerekcesiz = yumusak.filter(([ad]) => !yazili(ad, "hakem"));
  if (gerekcesiz.length) kirmizi.push(`yeni kodda ana daldaki hakemin yanlış dediğine PR'daki hakem demiyor: ${acikla(gerekcesiz)}`);
  const izin = new Set(gorunumNeden.filter((x) => x.neden?.trim()).map((x) => x.ad));
  for (const g of alan ? new Set([...Object.keys(alan[0]), ...Object.keys(alan[1])]) : []) {
    const [a, b] = [alan[0][g] ?? 0, alan[1][g] ?? 0];
    if (a === b) continue;
    buyuk.push(`KARŞILAŞTIRILAN ALAN, ${g}: ${a} → ${b}`);
    if (b < a && !izin.has(g)) kirmizi.push(`"${g}" görünümünde karşılaştırılan alan azaldı (${a} → ${b})`);
  }
  return { buyuk, kirmizi };
}

const say = (v) => (typeof v === "number" ? String(Number(v.toPrecision(7))) : v === null || v === "" ? "boş" : String(v)).slice(0, 60);
const kisa = (l, n = 6) => l.slice(0, n).join(", ") + (l.length > n ? ` ve ${l.length - n} soru daha` : "");

/** "hesap › adim › Topla › katki" → "Ekran: Topla, standarda katkı (sn)". Sözcükler soru dosyasındaki "adlar"dan; listede olmayan parça (adım adı) olduğu gibi kalır. */
export function alanAdi(alan, adlar = {}) {
  if (alan === "hata") return "kabul ya da ret";
  const p = alan.split(" › ").map((x) => adlar[x] ?? x).filter(Boolean);
  return p.length > 1 && !["genel", "adim"].includes(alan.split(" › ")[0]) ? `${p[0]}: ${p.slice(1).join(", ")}` : p.join(", ");
}

/** En çok 12 satır Türkçe özet; yeşilse tek satır (düzenekte değişiklik varsa üstüne o da yazılır). */
export function ozet({ yaris, eskiKayit, duzenek = { buyuk: [], kirmizi: [] }, sure, durdu = [], not = "", adlar }) {
  const cikti = [], n = yaris.satir.length, kirmizi = durdu.length > 0 || duzenek.kirmizi.length > 0 || yaris.kirmizi.length > 0 || (eskiKayit?.kirmizi.length ?? 0) > 0;
  if (duzenek.buyuk.length) cikti.push(`⚠️ **KONTROLÜN KENDİSİ DEĞİŞTİ. ${duzenek.buyuk.join(" · ")}**`);
  if (yaris.coken && !durdu.length) cikti.push(`⚠️ Yayındaki sürüm ${yaris.coken} soruyu koşamadı: o sorularda geriye gidiş görülemez. Uyarlayıcı eksik işlevi atlamalı (\`?.\`).`);
  const acik = yaris.bilinenAcik.length + yaris.yeniAcik.length, bilinemez = yaris.bilinemez.length ? ` ${yaris.bilinemez.length} soruda doğru sayı bilinemez, uygulama uyarıyor.` : "";
  if (!kirmizi) {
    const duzelen = yaris.duzelen.length ? ` Düzelen açık, bilinen.json'dan düşür: ${kisa(yaris.duzelen)}.` : "", yeni = yaris.yeniAcik.length ? ` Listede olmayan açık: ${kisa(yaris.yeniAcik.map((x) => x.soru.id))}.` : "";
    cikti.push(`✅ Sürekli kontrol: ${n} soruda yayındaki sürümden geriye gidiş yok (yeni doğrulan ${yaris.satir.filter((x) => x.sinif === "yalnizYeni").length}, iki sürümün de yanlış yaptığı ${acik}).${bilinemez}${eskiKayit ? ` ${eskiKayit.toplam} eski kayıt açıldı, gerekçesiz sessiz fark yok.` : ""}${duzelen}${yeni}${not} ${sure} sn.`);
    return { kirmizi, metin: cikti.join("\n") + "\n" };
  }
  cikti.push(`❌ **Sürekli kontrol kırmızı** (${n} soru, ${sure} sn)${durdu.length || duzenek.kirmizi.length ? `: ${[...durdu, ...duzenek.kirmizi].join("; ")}` : ""}${not}`);
  if (!durdu.length) for (const [ad, k] of Object.entries(yaris.kume))
    cikti.push(`- ${ad}: ikisi doğru ${k.ikisi}, yalnız yeni ${k.yalnizYeni}, **yalnız eski ${k.yalnizEski}**, ikisi yanlış ${k.ikisiYanlis}, sessiz yanlış ${k.sessizEski} → ${k.sessizYeni}`);
  for (const x of durdu.length ? [] : yaris.kirmizi.slice(0, 5))
    cikti.push(`- \`${x.soru.id}\` ${x.soru.konu}. ${alanAdi(x.alan.alan, adlar)} · beklenen ${say(x.alan.beklenen)}, eski ${say(x.eskiGelen)}, **yeni ${say(x.alan.gelen)}**${x.yanlisAlan > 1 ? ` (+${x.yanlisAlan - 1} alan)` : ""}`);
  if (eskiKayit?.kirmizi.length) {
    const x = eskiKayit.kirmizi[0], y = x.yanlis[0];
    cikti.push(`- Eski kayıt ${eskiKayit.kirmizi.length}/${eskiKayit.toplam} sessiz farklı: \`${x.kayit.id}\`. ${alanAdi(y.alan, adlar)}: kaydedildiğinde ${say(y.beklenen)}, şimdi ${say(y.gelen)}`);
  }
  return { kirmizi, metin: cikti.slice(0, 12).join("\n") + "\n" };
}

// ---------------------------------------------------------------- komut satırı

/** Her sürüm ayrı süreçte koşar: sonsuz döngü ya da çökme ötekini durdurmaz. */
function surec(uyarlayici, kok, sorular, eski, saniye) {
  const klasor = mkdtempSync(join(tmpdir(), "yaris-")), girdi = join(klasor, "girdi.json"), cikti = join(klasor, "cikti.json");
  try {
    writeFileSync(girdi, JSON.stringify({ sorular, eski }));
    const kod = fileURLToPath(import.meta.url), py = uyarlayici.endsWith(".py");
    const [program, ...arg] = py ? [process.env.PYTHON ?? "python3", "-B", join(dirname(kod), "yaris_isci.py")] : [process.execPath, kod, "--isci"];
    const r = spawnSync(program, [...arg, uyarlayici, kok, girdi, cikti], { timeout: saniye * 1000, encoding: "utf8", maxBuffer: 1e8 });
    if (r.error?.code === "ETIMEDOUT") return { hata: `${saniye} saniyede bitmedi` };
    if (r.status !== 0) return { hata: (r.stderr || r.error?.message || "çöktü").trim().split("\n").filter((s) => /Error|Exception/.test(s)).at(-1)?.slice(0, 200) ?? "çöktü" };
    return JSON.parse(readFileSync(cikti, "utf8"));
  } finally { rmSync(klasor, { recursive: true, force: true }); }
}

async function isci([uyarlayici, kok, girdi, cikti]) {
  const u = await import(pathToFileURL(uyarlayici).href), is = JSON.parse(readFileSync(girdi, "utf8")), surum = await u.yukle(kok), sonuc = { cevap: {}, eski: {} };
  for (const s of is.sorular) sonuc.cevap[s.id] = await u.kostur(surum, s);
  for (const k of is.eski) sonuc.eski[k.id] = await u.eskiKayit(surum, k);
  writeFileSync(cikti, JSON.stringify(sonuc)); // JSON'da NaN ve Infinity null olur: beklenen sayıysa yanlış sayılır
}

/** Soru klasöründeki kod: hesap, üreteç, hakem, uyarlayıcı, yarış. altin.json, bilinen.json ve eski-kayit ayrı karşılaştırılır. */
const kodlar = (d, on = "") => readdirSync(join(d, on), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? (/^(__pycache__|node_modules|eski-kayit)$/.test(x.name) ? [] : kodlar(d, join(on, x.name)))
  : /\.(md|pyc)$/.test(x.name) || ["altin.json", "bilinen.json"].includes(join(on, x.name)) ? [] : [join(on, x.name)])).sort();

/** İçeriği değişen, silinen ya da eklenen düzenek dosyalarının adları. */
export function klasorFarki(eskiKlasor, yeniKlasor) {
  const eski = kodlar(eskiKlasor), yeni = kodlar(yeniKlasor);
  return [...eski.filter((f) => !yeni.includes(f)).map((f) => `${f} (silindi)`), ...yeni.filter((f) => !eski.includes(f)).map((f) => `${f} (yeni)`),
    ...eski.filter((f) => yeni.includes(f) && readFileSync(join(eskiKlasor, f), "utf8") !== readFileSync(join(yeniKlasor, f), "utf8"))];
}

/** İçeriği değişen ya da silinen dosyalar (eski kayıtlar). */
export function dosyaFarki(eskiKlasor, yollar) {
  const oku = (d) => (existsSync(d) ? readFileSync(d, "utf8") : null), cikti = [];
  for (const [ad, yol] of yollar) {
    const once = oku(join(eskiKlasor, ad));
    if (once !== null && once !== oku(yol)) cikti.push(ad);
  }
  return cikti;
}

function ana(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, "")] = argv[i + 1];
  for (const k of ["uyarlayici", "sorular", "yeni", "eski"]) if (!a[k]) { console.error(`--${k} gerekli`); return 2; }
  const oku = (d) => JSON.parse(readFileSync(d, "utf8")), basla = Date.now(), saniye = Number(a.saniye ?? 60);
  const set = oku(a.sorular), bilinen = a.bilinen && existsSync(a.bilinen) ? oku(a.bilinen) : {}, uyarlayici = resolve(a.uyarlayici);
  if (new Set(set.sorular.map((s) => s.id)).size !== set.sorular.length) { console.error("Aynı kimlikli iki soru var."); return 2; }
  const kayitlar = a["eski-kayit"] && existsSync(a["eski-kayit"]) ? readdirSync(a["eski-kayit"]).filter((d) => d.endsWith(".json")).sort().flatMap((d) => oku(join(a["eski-kayit"], d))) : [];
  const y = surec(uyarlayici, resolve(a.yeni), set.sorular, kayitlar, saniye), e = surec(uyarlayici, resolve(a.eski), set.sorular, [], saniye);
  // Düzenek ana daldakiyle karşılaştırılır. Görünüm için ana daldaki uyarlayıcı aynı sorulara aynı (yayındaki) kodda koşar: fark yalnız uyarlayıcıdandır.
  const yk = a.yayindaki, uy = basename(uyarlayici), var_ = yk && existsSync(join(yk, "altin.json")) && existsSync(join(yk, uy));
  let fark = null, duzenek, not = "";
  if (var_) {
    const once = oku(join(yk, "altin.json")), kk = join(yk, "eski-kayit"), eskiBilinen = existsSync(join(yk, "bilinen.json")) ? oku(join(yk, "bilinen.json")) : {};
    const o = surec(resolve(yk, uy), resolve(a.eski), set.sorular, [], saniye);
    fark = setFarki(once.sorular, set.sorular);
    const kayitDosyasi = existsSync(kk) ? readdirSync(kk).filter((d) => d.endsWith(".json")).sort() : [];
    const kod = klasorFarki(yk, dirname(uyarlayici)), dosya = [...kod, ...dosyaFarki(yk, a["eski-kayit"] ? kayitDosyasi.map((d) => [join("eski-kayit", d), join(a["eski-kayit"], d)]) : [])];
    // Hakem değiştiyse ana daldaki hakem de yeni kodu yargılar: PR kendi hatasını gösteren hakemi susturamaz
    const h = kod.length && !y.hata ? surec(resolve(yk, uy), resolve(a.yeni), set.sorular, [], saniye) : null, hakem = h && !h.hata ? hakemFarki(set.sorular, h.cevap, y.cevap, set.tolerans) : null;
    if (h?.hata) not += ` Ana daldaki hakem yeni kodda koşmadı (${h.hata}): hakem değişikliği denetlenemedi.`;
    else if (hakem?.kosmayan) not += ` Ana daldaki hakem ${hakem.kosmayan} soruyu tanımadı.`;
    duzenek = duzenekFarki({ fark, dosya, hakem, bilinen, azalan: beklenenAzalan(once.sorular, set.sorular), agir: [once.agir, set.agir], gerekce: gerekceFarki(eskiBilinen, bilinen), tolerans: [once.tolerans, set.tolerans], gorunumNeden: bilinen.gorunum,
      eskiKayitSayisi: [kayitDosyasi.reduce((n, d) => n + oku(join(kk, d)).length, 0), kayitlar.length],
      alan: o.hata || e.hata ? null : [alanSayisi(set.sorular, o.cevap), alanSayisi(set.sorular, e.cevap)] });
    if (o.hata) not += ` Ana daldaki uyarlayıcı koşmadı (${o.hata}): görünüm sayısı karşılaştırılamadı.`;
  } else if (yk) not = " Ana dalda soru dosyası yok: soru seti, gerekçe ve görünüm değişikliği karşılaştırılamadı.";
  const bos = bosBeklenen(set.sorular);
  const durdu = [bos.length && `${bos.length} sorunun beklenen değeri boş (${kisa(bos, 3)}): hesap bir şey döndürmüyor`, y.hata && `yeni sürüm koşmadı: ${y.hata}`, e.hata && `yayındaki sürüm koşmadı: ${e.hata}`].filter(Boolean);
  const yaris = yarisi({ sorular: set.sorular, eski: e.cevap ?? {}, yeni: y.cevap ?? {}, tolerans: set.tolerans, bilinen, gundelikti: fark?.gundelikti, sessizKirmizi: Boolean(a["sessiz-kirmizi"]), agir: set.agir });
  const eskiKayit = kayitlar.length && !y.hata ? eskiKayitlar({ kayitlar, cevap: y.eski, tolerans: set.tolerans, bilinen }) : null;
  const r = ozet({ yaris, eskiKayit, duzenek, durdu, not, adlar: set.adlar, sure: Math.round((Date.now() - basla) / 1000) });
  process.stdout.write(r.metin);
  if (a.ozet) appendFileSync(a.ozet, r.metin);
  const yakalanan = durdu.length ? [] : [...yaris.kirmizi, ...yaris.yeniAcik.filter((x) => x.sessiz)].map((x) => x.soru); // taze soruda iki sürümün de sessizce yanlış yaptığı da yakalanmış sayılır
  if (a.yakalanan && yakalanan.length) writeFileSync(a.yakalanan, JSON.stringify({ tolerans: set.tolerans, sorular: yakalanan }, null, 1));
  if (a.ayrintili) for (const x of yaris.satir) if (x.sinif !== "ikisi") console.log(x.sinif, x.kirmizi ? "KIRMIZI" : "", x.soru.id, x.soru.konu, JSON.stringify(x.alan), "eski", x.eskiGelen, x.sessiz ? "sessiz" : "söyledi", x.yanlisAlan);
  if (a.ayrintili && eskiKayit) for (const x of eskiKayit.kirmizi) console.log("eski kayıt", x.kayit.id, JSON.stringify(x.yanlis.slice(0, 3)));
  return r.kirmizi ? 1 : 0;
}

if (process.argv[2] === "--isci") await isci(process.argv.slice(3));
else if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = ana(process.argv.slice(2));
