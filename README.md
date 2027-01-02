# Measure Sieve

**Find and safely remove unused measures, columns and tables in Power BI, and document what the model does.** Reads PBIX, PBIT and PBIP in your browser. Your file never leaves your computer.

| | Three ways to use it |
|---|---|
| **1. Try it** | Open [measure-sieve.ysfdurak.com](https://measure-sieve.ysfdurak.com/?lang=en). A sample model loads by itself: nothing to install, no account. |
| **2. Run it on your own computer** | Open the same address in Chrome or Edge and choose **Install** (icon in the address bar, or menu → *Install Measure Sieve*). It gets its own window and keeps working without internet; no administrator rights needed. Your Power BI file is read inside the browser and is never uploaded. To check: load the page once, switch off the network, open your file. |
| **3. Deploy it in your organisation** | A package for your own intranet web server, with checksums and an IT fact sheet: [KURULUM.md](KURULUM.md) (English summary at the end). |

[![Live demo](https://img.shields.io/badge/live%20demo-try%20it-0f766e)](https://measure-sieve.ysfdurak.com/?lang=en)
[![MCP server](https://img.shields.io/badge/MCP-server-6b46c1)](docs/MCP.md)
[![Tests](https://github.com/ysfdurak/measure-sieve/actions/workflows/test.yml/badge.svg)](https://github.com/ysfdurak/measure-sieve/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

[![Measure Sieve MCP server – quality and maintenance score on Glama](https://glama.ai/mcp/servers/ysfdurak/measure-sieve/badges/card.svg)](https://glama.ai/mcp/servers/ysfdurak/measure-sieve)

![Measure Sieve: unused measures with reasons, a safe removal order and a verified cleaned copy](docs/media/demo.gif)

| Where does this number come from? | Cleaned copy, verified |
|---|---|
| ![Data lineage](docs/media/lineage.webp) | ![Verification](docs/media/verify.webp) |

**Clean up:** unused measures, columns and tables with the reason and a safe removal order, a cleaned copy (PBIT/PBIP) checked against the original, Tabular Editor script · **Document:** data lineage in both directions, relationship diagram, measure explanations, one-file handover document · **MCP:** ask Claude "which measures are unused?"

**→ [Full description in English](#english)** · Türkçe açıklama aşağıda.

---

Power BI modelini iki açıdan ele alır:

- **Temizle:** Hangi measure, sütun ve tabloların gerçekten kullanıldığını bulur. Kullanılmayanları nedenleriyle ve güvenli silme sırasıyla listeler, istersen bunları çıkarılmış bir kopya üretir ve kopyanın bozulmadığını doğrular.
- **Belgele:** Modelin ne yaptığını gösterir. Bir sayının hangi kaynaktan geldiğini (veri soyağacı), tabloların nasıl bağlandığını, measure'ların ne hesapladığını anlatır ve raporu devralacak kişi için tek dosyalık bir devir belgesi üretir.

**Canlı:** https://measure-sieve.ysfdurak.com · [English](#english)

| | Üç kullanım yolu |
|---|---|
| **1. Dene** | [measure-sieve.ysfdurak.com](https://measure-sieve.ysfdurak.com/) adresini aç. Örnek model kendiliğinden yüklenir: kurulum yok, hesap yok. |
| **2. Kendi bilgisayarında çalıştır** | Aynı adresi Chrome ya da Edge'de aç, **Yükle**'yi seç (adres çubuğundaki simge ya da menü → *Measure Sieve'i yükle*). Kendi penceresinde açılır ve internetsiz de çalışır; yönetici izni istemez. Power BI dosyan tarayıcının içinde okunur, hiçbir yere yüklenmez. Sınamak için: sayfayı bir kez aç, interneti kapat, dosyanı aç. |
| **3. Kurumda kur** | Kendi iç ağ sunucun için paket, özet değerleri ve BT bilgi tablosu: [KURULUM.md](KURULUM.md). |


- **Dosyan bilgisayarından çıkmaz.** Analiz tarayıcıda yapılır, sunucu yoktur. Veri satırları hiç okunmaz; yalnızca model tanımı.
- **PBIX, PBIT, PBIP** (TMSL ve TMDL; eski ve PBIR rapor biçimi) ve model.bim okur. PBIX'in sıkıştırılmış modeli tarayıcıda açılır.
- Aynı klasörde birden çok model ve rapor varsa her raporu kendi modeline bağlar.
- Aynı formüle sahip measure'ları, modelde olmayan bir öğeye başvuran formülleri ve raporda kullanılıp modelde artık bulunmayan alanları bildirir.
- **Kuşkuda silme demez.** Bütün olarak anılan tablo, filtreyi taşıyan ara tablo, takvim, artımlı yenileme, Power Query birleştirmesi, nesne güvenliği ve telefon düzeni de kullanım sayılır; emin olunmayan öğe "Kontrol et" olur.
- **Temizlenmiş kopya:** PBIT ve PBIP için seçilen measure, hesaplanmış sütun ve hesaplanmış tabloları çıkarılmış yeni bir dosya üretir. Aslına dokunmaz.
- **Yapısal doğrulama:** Kopyayı yeniden tarar ve aslıyla karşılaştırır. Rapor alanları yerinde mi, formüllerde yeni kırık başvuru var mı, güvenlik ve çeviri kayıtları boşa düştü mü, kullanılan bir şey kayboldu mu?
- **Sayısal doğrulama (MCP, Windows):** Açık Power BI Desktop'ta görsellerin değerlerini temizlikten önce ve sonra hesaplatıp karşılaştırır.
- **Power BI Desktop düğmesi (Windows):** Dış Araçlar sekmesindeki düğme, açık raporu dosya seçtirmeden kendi penceresinde açar (tarayıcı değil). Kaydedilmemiş model değişiklikleri de görünür. Kullanılmayan ölçüyü onayınla açık modelden siler ve geri alır; önce modelin tanımını yedekler. İnternete çıkmaz. Kurulum: [desktop-dugmesi/README.md](desktop-dugmesi/README.md)
- Tabular Editor C# betiği ve Power Query `Table.RemoveColumns` adımı üretir.
- **Komut satırı ve GitHub eylemi:** PBIP klasörünü her PR'da denetler; bulgu ilgili `.tmdl` satırının yanında çıkar ([kurulum](docs/MCP.md#komut-satırı-ve-github-eylemi)).
- Aynı çekirdek bir MCP sunucusu olarak da çalışır; Claude'a "bu raporda kullanılmayan measure'lar hangileri?" ya da "Ciro kartındaki sayı nereden geliyor?" diye sorabilirsin.

## Belgele

| Bölüm | Ne gösterir |
|---|---|
| Soyağacı | Kaynak → Power Query sorgusu → tablo → measure/sütun → görsel. Görselden kaynağa ("bu sayı nereden geliyor?") ve kaynaktan görsele ("bu dosya değişirse ne etkilenir?") |
| Kaynaklar | Excel, CSV, SQL, SharePoint, web vb. konumlar, parametreler, kaynağı doğrudan görünmeyen sorgular ve M kodu |
| Tablolar ve ilişkiler | İlişki diyagramı (filtre yönü, kardinalite), çift yönlü / çoka çok / pasif ilişki ve ilişkisiz tablo uyarıları; ilişkiler liste olarak da açılır |
| Sağlık | 127 kural ([tam liste](https://measure-sieve.ysfdurak.com/kurallar)), altı başlıkta: yanlış sayı riski, veri kaynağı, formüller, boyut, rapor, düzen. Önceliği düşük düzen önerileri en sonda. Örnek: kopyalanıp değiştirilmemiş dal, hiç sağlanmayan koşul, önceki dönem yerine bu döneme bölünen artış oranı, CALCULATE içinde süzülmeyen değişken, ALL olmadan RANKX, oran sütununun düz ortalaması, bir kişinin bilgisayarındaki dosya, hatalı satırları atan sorgu… Her bulguda neden, ne yapılacağı ve hatalı yeri boyalı formül; bulgularda arama. PBIX'te sütunların boyutu ve kullanılmayanların kaç MB tuttuğu |
| Ölçüler | **Adım adım sına:** ölçünün her değişkenini, payını, paydasını ve süzgeçleri tek tek çıkarılmış hâlini gösteren hazır DAX sorgusu. Değerin nerede boşaldığını görmek için Power BI Desktop penceresinde açık raporda çalışır: tek hücre, rol ve süre de ölçülür. Tarayıcıda sorguyu DAX sorgu görünümüne yapıştırırsın; model değişmez. Ayar dosyasına beklenen değer yazılırsa hepsini tek sorgu sınar |
| Ekip ayarları | Bulguyu nedeniyle "bilerek böyle" diye kabul et (istersen bitiş tarihiyle), kural kapat, kuruma özel kuralı kod yazmadan ekle, Tabular Editor için yazılmış `BPARules.json` dosyanı olduğu gibi kullan. Tek dosya (`measure-sieve.json`): ekran, komut satırı, GitHub eylemi ve MCP aynısını okur ([nasıl](docs/EKIP_AYARLARI.md)) |
| Measure açıklamaları | Modeldeki açıklama varsa o; yoksa formülden **kural tabanlı** Türkçe/İngilizce açıklama. Emin olunmayan formül açıklanmaz |
| Sayfalar | Sayfa sayfa görseller ve kullandıkları alanlar |
| Devir belgesi | Kaynaklar, ilişkiler, ölçüler, sayfalar, bütün sütunlar ve hesaplama formülleri. Markdown ya da yazdırılabilir HTML (tarayıcıdan PDF). Betik içermez, açıldığında hiçbir yere bağlanmaz |

Kaynaklar M kodundan metin olarak okunur; M kodu hiçbir zaman çalıştırılmaz. Parola ve anahtara benzeyen değerler (parametre, adres, webhook, bağlantı dizesi, M kodu, DAX formülü, rol filtresi, açıklama) ekranda, belgede, Excel kopyasında ve MCP çıktısında *** ile gizlenir. Bu, ada ve biçime bakan bir tahmindir, her gizli değeri yakalamayabilir; belgeyi paylaşmadan önce gözden geçir. Tabular Editor betiği ve temizlenmiş kopya çalışır kalmak zorunda olduğu için maskelenmez. Doğrudan açmak için: https://measure-sieve.ysfdurak.com/#belgele

## Sonuç durumları

| Durum | Anlamı |
|---|---|
| Kullanılıyor | Görselde, filtrede, koşullu biçimlendirmede ya da dinamik başlıkta doğrudan kullanılıyor. |
| Dolaylı kullanım | Kullanılan bir measure'ın formülünde, ilişkide, sıralama sütununda, güvenlik rolünde ya da hesaplama grubunda. |
| Kontrol et | Yalnızca gizli sayfada, yer iminde ya da metin olarak geçiyor; ya da silinirse satırları tek tek gezen bir formülün toplamı değişebilir. Karar senin. |
| Zincirleme | Yalnızca kullanılmayan başka öğelerin içinde. Onlarla birlikte silinebilir. |
| Kullanılmıyor gibi | Yüklenen dosyalarda hiçbir kullanımı yok. |

"Kullanılmıyor gibi" kesin hüküm değildir: yüklemediğin raporlar, Excel pivotları, sayfalandırılmış raporlar ve modele dışarıdan yazılan sorgular görülemez.

## Dosya türleri

| Dosya | Measure, sütun, formül | Rapordaki kullanım | Temizlenmiş kopya |
|---|---|---|---|
| PBIX | Var | Var | Yok (aşağıya bak) |
| PBIT | Var | Var | Var |
| PBIP klasörü (veya ZIP'i) | Var | Var | Var |
| model.bim + report.json | Var | Var | Var |

**PBIX'e neden yazılmıyor?** Model, veriyle birlikte özel bir sıkıştırmayla saklanıyor ve Microsoft PBIX'in içini değiştirmeyi desteklemiyor; dosya bozulursa veri de gider. İki yol var:
1. Power BI Desktop'ta **Dosya › Farklı kaydet › Power BI projesi (.pbip)**, klasörü yükle, temizlenmiş kopyayı oluştur.
2. Açık dosyada Tabular Editor ile üretilen betiği çalıştır.

Duyarlılık etiketiyle şifrelenmiş dosyalar açılamaz; uygulama bunu söyler.

## Neler otomatik kaldırılır?

| Öğe | Otomatik | Neden |
|---|---|---|
| Model measure'ı | Evet | |
| Hesaplanmış sütun | Evet | |
| Hesaplanmış tablo, alan parametresi | Evet | İlişkileri ve perspektif kayıtları da temizlenir |
| Veri sütunu | Hayır | Power Query'de kaldırılmalı; adım üretilir |
| İçe aktarılan tablo | Hayır | Sorgusu Power Query'de kaldırılmalı |
| Rapor measure'ı | Hayır | Raporun içinden kaldırılmalı |
| Raporda, rolde, ilişkide kullanılan ya da kalan bir öğeyi bozan | Hayır | Güvenlik |

## Klasör yapısı

```
web/             Tarayıcı sürümü (Cloudflare'de measure-sieve.ysfdurak.com)
  js/core.js     Analiz çekirdeği: okuyucular, bağımlılık grafiği, silme planı
  js/pbix.js     PBIX modeli: Xpress9 açma, ABF içindekiler, metadata SQLite okuyucu
  js/xpress9.js  Microsoft'un Xpress9 çözücüsü (JavaScript'e derlenmiş; tools/xpress9)
  js/clean.js    Temizlenmiş kopya (TMSL/TMDL) ve yapısal doğrulama
  js/lineage.js  Belgele: M kodundan kaynak çıkarma, iki yönlü soyağacı, ilişki uyarıları
  js/explain.js  Belgele: kural tabanlı DAX açıklaması (küçük ayrıştırıcı + TR/EN kalıplar)
  js/diagram.js  Belgele: bağımlılıksız SVG ilişki diyagramı
  js/docview.js  Belgele sekmesinin HTML'i
  js/docgen.js   Devir belgesi: Markdown ve yazdırılabilir HTML
  js/i18n.js     TR/EN metinler; web ve MCP aynı cümleleri kullanır
  js/sample.js   Örnek rapor
  js/app.js      Arayüz
mcp/             MCP sunucusu (Node, stdio)
  desktop.mjs    Sayısal doğrulama: sorgu üretimi ve karşılaştırma
  desktop.ps1    Power BI Desktop'a bağlanan PowerShell köprüsü (yalnız EVALUATE)
tests/           Otomatik testler ve gerçek dosya deneme betiği
tools/           Tek dosyalık sürüm üretici, Xpress9 derleme betiği
docs/            Proje rehberi, MCP kurulumu, gerçek dosya test sonuçları
```

## Geliştirme

```bash
cd mcp && npm install && npm test          # çekirdek, PBIX okuyucu, temizlik, sayısal doğrulama, MCP
node tests/gercek-dosyalar.mjs Rapor.pbix    # kendi dosyanla dene
npm run desktop-test                         # (mcp klasöründe, Windows) Power BI Desktop ile otomatik uçtan uca test
npm run web                                  # (mcp klasöründe) tarayıcı sürümü: http://localhost:8080
node tools/build-artifact.mjs               # dist/measure-sieve.html
```

Ayrıntılı anlatım: [docs/PROJE.md](docs/PROJE.md) · Desktop test planı: [docs/DESKTOP_TEST_PLANI.md](docs/DESKTOP_TEST_PLANI.md) · Claude ile kullanım: [docs/MCP.md](docs/MCP.md) · Test sonuçları: [docs/GERCEK_DOSYA_TESTLERI.md](docs/GERCEK_DOSYA_TESTLERI.md)

## Güvenlik ve gizlilik

- Dosyan ve sonuçlar hiçbir sunucuya gönderilmez; sayfa çerez, analitik ya da dış yazı tipi kullanmaz.
- Sıkı içerik güvenlik politikası ve tarayıcı güvenlik başlıkları (`web/_headers`).
- Dosya okurken boyut sınırları açılırken sayılarak uygulanır (zip bombasına karşı).
- MCP sunucusu yalnızca izin verilen klasörleri okur; tek yazan araç yeni bir kopya oluşturur, var olan dosyanın üzerine yazmaz.

## Lisans

Bu proje [Apache License 2.0](LICENSE) ile yayınlanır: açık kaynaktır.

- **Serbest:** Kişiler, okullar ve şirketler ücretsiz kullanabilir, değiştirebilir, dağıtabilir ve kendi ürünlerinde kullanabilir. İzin almak gerekmez.
- **Şartlar:** Dağıtılan kopyalarda lisans metni ve [NOTICE](NOTICE) dosyası korunur; değiştirilen dosyalarda değişiklik belirtilir. Lisans "Measure Sieve" adını ve logosunu kullanma hakkı vermez.
- **Garanti yok:** Yazılım olduğu gibi sunulur. Bağlayıcı olan İngilizce lisans metnidir.
- 14 Aralık 2026'dan önce yayımlanan kod ve paketler PolyForm Shield 1.0.0 ile yayınlanmıştı ve o lisansla kalır; bu tarihten itibaren yayımlanan her şey Apache-2.0'dır.
- Üçüncü taraf bileşenler kendi lisanslarına tabidir: JSZip (MIT), Xpress9 çözücüsü (Microsoft, MIT). PBIX okuma mantığı pbixray (MIT) projesinden yararlanılarak yazılmıştır. Bkz. `web/vendor/README.md`.

**Kurum içinde kullanım:** Tarayıcı sürümü sunucu gerektirmez; `web/` klasörünü kurumunuzun iç ağındaki herhangi bir web sunucusunda (IIS, nginx, Apache) yayınlamanız yeterlidir. Power BI dosyaları kullanıcının tarayıcısında kalır. MCP sunucusu her kullanıcının kendi bilgisayarında çalışır ve ağa çıkmaz.

Kurumunuzda kullanıyorsanız haber verirseniz sevinirim: kurulumda yardımcı olabilir, kurumunuza özel ihtiyaçları birlikte değerlendirebiliriz. İletişim: iletisim@ysfdurak.com

Kullanıyorsanız iki dakikalık [kullanım notu](https://github.com/ysfdurak/measure-sieve/issues/new?template=1-kullanim.yml) bırakmanız neyin geliştirileceğini belirliyor.

---

## English

Measure Sieve looks at a Power BI model in two ways. **Clean up** finds which measures, columns and tables are really used, lists the unused ones with the reason and a safe removal order, can build a copy without them and verifies that the copy is not broken. **Document** shows what the model does: where a number comes from (data lineage from source through Power Query, tables and measures to the visual, in both directions), how tables are related (diagram and warnings), what each measure calculates (the model's own description, or a rule-based explanation from the formula), and builds a one-file handover document (Markdown or printable HTML).

**Live:** https://measure-sieve.ysfdurak.com/?lang=en

- Your file never leaves your computer. The analysis runs in the browser; no data rows are read, only the model definition.
- Reads **PBIX, PBIT, PBIP** (TMSL and TMDL, legacy and PBIR reports) and model.bim. The compressed PBIX model is opened in the browser.
- **Cleaned copy** for PBIT and PBIP: removes the selected measures, calculated columns and calculated tables into a new file; the original is untouched.
- **Health check:** 127 rules ([full list](https://measure-sieve.ysfdurak.com/rules)), each with the reason and what to do, in six groups: risk of wrong numbers, data source, formulas, size, report and tidiness (low priority, kept last). Each finding opens the formula with the wrong part highlighted, and you can search the findings. Examples: a copied branch that was not changed, a condition that is never met, growth divided by the wrong period, a variable inside CALCULATE that is not filtered, RANKX without ALL, a plain average of a ratio column, a source file on one person's computer, a query that drops rows with errors. For PBIX, column sizes and how many MB the unused columns take.
- **Several reports at once:** all reports loaded with a model are checked together.
- **Team settings:** mark a finding as "on purpose" with a reason and an optional end date, turn rules off, and write your own team rules without code. An existing Tabular Editor rule file (`BPARules.json`) runs as it is. One file, `measure-sieve.json`, is shared by the page, the command line, the GitHub Action and the MCP server ([how](docs/EKIP_AYARLARI.md)).
- **Structural verification:** scans the copy again and compares it with the original (report fields, broken formula references, lost items).
- **Step-by-step measure debugging:** shows every variable, numerator, denominator and the result without each filter, so you can see where a value goes blank. The Power BI Desktop window runs it in the open report, opens a single cell of a visual, tries a security role and times each step and visual. In the browser you get the same query to paste into the DAX query view. The model is not changed.
- **Measure tests:** write expected values under `"tests"` in `measure-sieve.json` and run them all with one query.
- **Microsoft's 71 Best Practice Analyzer rules** are built in; one checkbox, or `--bpa microsoft`.
- **Numeric verification (MCP, Windows):** computes visual values in an open Power BI Desktop before and after cleanup and compares them.
- **Power BI Desktop button (Windows):** a button on the External Tools tab opens the current report in its own window without picking a file. Unsaved model changes are included; it never goes online. Unused measures can be deleted from the open model after you confirm, with undo and a backup. Setup: [desktop-dugmesi/README.md](desktop-dugmesi/README.md)
- PBIX files are never written; save as PBIP (File › Save as › Power BI project) or run the generated script in Tabular Editor.
- **Command line and GitHub Action:** `uses: ysfdurak/measure-sieve@v1.11.0` checks a PBIP folder in every pull request and shows findings next to the `.tmdl` line ([setup](docs/MCP.md#komut-satırı-ve-github-eylemi)).
- The same core runs as an MCP server for Claude.

### Licence

Released under the [Apache License 2.0](LICENSE): open source.

- **Free:** individuals, schools and companies may use it, change it, redistribute it and build it into their own products. No permission needed.
- **Conditions:** keep the licence text and the [NOTICE](NOTICE) file in copies you distribute and mark files you change. The licence does not grant use of the "Measure Sieve" name or logo.
- **No warranty:** provided as is.
- Code and packages published before 14 December 2026 were released under PolyForm Shield 1.0.0 and stay under that licence; everything published from that date on is Apache-2.0.

**Running it inside your organisation:** the browser version needs no server; publish the `web/` folder on any internal web server (IIS, nginx, Apache). Power BI files stay in the user's browser. The MCP server runs on each user's own computer and makes no network calls.

If your organisation uses it, I would be glad to hear from you: I can help with setup and discuss your needs. Contact: contact@ysfdurak.com

Using it? A two-minute [usage note](https://github.com/ysfdurak/measure-sieve/issues/new?template=1-kullanim.yml) decides what gets improved next.

## Kurumda kurulum

Tarayıcıda çalışır; kurum ağındaki herhangi bir web sunucusuna (IIS, nginx) kopyalanması yeter, sunucu programı ya da
veritabanı gerekmez. Kurum paketinde kullanım ölçümü yoktur. Adımlar ve BT için "veri nerede, dışarıya ne gider"
tablosu: [KURULUM.md](KURULUM.md) · paketler: [Sürümler](https://github.com/ysfdurak/measure-sieve/releases).
Kurumunuzda kullanıyorsanız haber verirseniz sevinirim: iletisim@ysfdurak.com

**Organisation install:** runs in the browser; copy the release package to any internal web server. See
[KURULUM.md](KURULUM.md) (English summary at the end).
