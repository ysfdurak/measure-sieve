# Sürekli kontrol: altın sorular

Her PR'da aynı modeller iki koda sorulur: PR'ın kodu ve ana daldaki kod. Doğru liste uygulamadan **bağımsız** bulunur. Doğru yapılan bir soru yanlışa dönerse iş akışı kırmızıdır (`.github/workflows/surekli-kontrol.yml`).

En ağır hata, kullanılan bir ölçü, sütun ya da tabloya "kullanılmıyor" denmesi ve onu silen betiktir. Bu dört alan (`altin.json` → `agir`) hangi kümede yanlış çıkarsa çıksın kırmızıdır; gerekçe yazmak yetmez.

| Dosya | İş |
|---|---|
| `model.py`, `model2.py` | Rastgele ama her seferinde aynı modeli kurar ve dosyaya yazar: TMDL, model.bim, PBIT; rapor PBIR ve eski biçim |
| `defter.py` | Hata defterindeki kullanım hatalarının küçük örnekleri |
| `envanter.py` | Kural envanteri: uygulamanın "kullanılıyor" saydığı her yer için tetikleyen ve komşu öğe taşıyan küçük model |
| `hesap.py` | Doğru liste ve çıktının yargısı. Uygulama kodunu çalıştırmaz |
| `uret.py` | `altin.json`'u yazar. `--tohum N --cikti dosya`: taze sorular. `--yaz zor-012 klasör`: bir modeli diske çıkarır |
| `dok.mjs`, `uyarlayici.py` | Modeli uygulamaya verir, çıktısını toplar |
| `yaris.mjs`, `yaris_isci.py` | Karşılaştırma ve karar. Ortak şablondan kopyalanır, burada değiştirilmez (`ysfdurak.com/sablonlar/surekli-kontrol`) |
| `bilinen.json` | `acik`: iki sürümün de yanlış yaptığı sorular. `kabul`: gerekçeli gerileme |

```bash
npm ci --prefix mcp --ignore-scripts && npm ci --prefix ../yayinda/mcp --ignore-scripts   # ana dalın kopyası ../yayinda klasöründeyse
a=tests/altin
node $a/yaris.mjs --uyarlayici $a/uyarlayici.py --sorular $a/altin.json --bilinen $a/bilinen.json --yeni . --eski ../yayinda --ayrintili 1
```

## Doğru liste nasıl bulunur

Modeli kuran betik bir formülü, süzgeci ya da rolü yazarken neyi kullandığını da kaydeder. `hesap.gercek` bu kayıttan yürür; dosya metni okunmaz, formül çözülmez. Kök yerler: görsel, süzgeç, yer imi, detaya inme, koşullu biçim, dinamik başlık, sıralama, telefon düzeni, rapor ölçüsü, rol, nesne güvenliği, hesaplama grubu, takvim, ayrıntı satırları, veri kapsamı, model işlevi, toplama tablosu. Oradan ölçü, hesaplanmış sütun, sıralama, gruplama, hiyerarşi, alan parametresi ve ilişki yoluyla kullanılanlar bulunur.

Her öğe üç durumdan birindedir: **kullanılıyor** (aday olursa yanlış), **boş** (aday olmazsa kaçmış), **sorulmaz**:

- hiç kullanılmayan tablonun kendisi, ilişki anahtarları ve tarih anahtarı; hesaplama grubunun kendi sütunları,
- yalnız `COUNTROWS(T)` ile anılan tablonun sütunları: tablo durmalı, hangi sütunun kalacağına insan karar verir,
- yalnız hiçbir görselde olmayan rapor ölçüsünün kullandıkları,
- hiçbir TMDL dosyası satır sonuyla bitmeyen modelde sütun ve tablo: uygulama bilerek yalnız ölçü önerir.

## Ne sorulur

| Görünüm | Soru |
|---|---|
| Liste | Yanlış aday, kaçan aday, listede olmayan öğe, gereksiz "okunamadı" uyarısı, kırık başvuru; envanterde durum adı (kullanılıyor, dolaylı, kontrol et) |
| Silme betiği | Tabular Editor betiği ve Power Query adımı küçük bir okuyucuyla açılır: kullanılanı siliyor mu, silince formül bozuluyor mu, aday eksik mi, önce kullananı mı siliyor; elle yarım seçimde kalan formülü bozuyor mu |
| Temiz kopya | Kopya, asıl dosya eksi silinenler mi; doğrulama geçiyor mu; bilerek bozulan kopyayı yakalıyor mu |
| MCP | Gerçek sunucu süreci, Türkçe ve İngilizce: aynı liste, aynı betik; okunamayan modelde adıyla istenen öğe için de betik yok. Küçük modellerde ve büyüklerin üçte birinde: dar `kapsam`, `ogeler`, diske yazılan kopya |
| Metin | Parola maskeleme, Excel'e yapıştırma |

**Kümeler:** `gundelik` olağan modeller; `zor` seyrek ama geçerli yazımlar; `bozuk` okunamayan yeri olan modeller (hiç aday, betik ve temizlik olmamalı, hasar söylenmeli); `defterden` hata defteri örnekleri; `envanter` her kullanım yeri için iki küçük model (TMDL + PBIR, BIM + eski rapor).
`bozuk`ta iki istisna (`uret.py` → `YALNIZ_AGIR`): bağlantısı bozuk rapor yüklenen tek modele bağlanıyor; satır sonu hiç kullanmayan modelde tam sözcükte kesilmiş rol ya da ifade sağlamından ayırt edilemiyor. Bunlarda yalnız ağır yanlış aranır.

## Envanter

**Kullanım yerleri** (`envanter.py` → `MODEL`, `RAPOR`; `defter.py`). Her modelde "Boş Ölçü" ve "Not" da durur ve aday çıkmalıdır.

| Yer | Tetikleyen | Komşu |
|---|---|---|
| Formül yazımı | nitelikli, niteliksiz, boşluklu, tırnaksız, `]]`, `''`, bitişik `RETURN`, `NAMEOF`, büyük/küçük harf, İ/ı | yorumdaki ve metindeki ad, aynı adlı öteki sütun, üretilen sütun, işlev adıyla aynı adlı tablo |
| Bütün tablo | `COUNTROWS`, `DISTINCT`, `UNION` | yalnız sayılan tablonun sütunu "kontrol et" |
| Ölçünün öteki ifadeleri | KPI hedef, durum, eğilim; dinamik biçim; ayrıntı satırları | - |
| Tablonun öteki ifadeleri | ayrıntı satırları, veri kapsamı, artımlı yenileme (kaynak, değişiklik sorgusu) | - |
| Sütun bağları | sıralama, gruplama, hesaplanmış sütun zinciri, toplama tablosu (sütun, satır sayısı), anahtar | aynı adlı ölçü, birlikte giden sıralama sütunu |
| Tablo bağları | hesaplanmış tablo (bütün tablo, `SELECTCOLUMNS`, zincir), alan parametresi, köprü, üç adımlık yol, otomatik tarih | kullanılmayan boyut, kullanılmayan hesaplanmış tablo |
| Power Query | tırnaklı ad, ortak ifade, açılan sütun listesi, dinamik parametre | yorum, metin, yerel adım, kayıt alanı |
| Güvenlik, gruplar | satır filtresi, sütun ve tablo gizleme; öğe, biçim, seçim yok, çoklu seçim, ölçü adı metni | `TRUE()` süzgeci, perspektif, çeviri |
| Hiyerarşi | düzey, düzey adı sütundan farklı, düzey adı başka sütunun adı | görselde olmayan hiyerarşi |
| Rapor | alan, toplama, grup, otomatik tarih, görsel hesaplama, süzgeçler, sıralama, renk, başlık, alt başlık, eksen sınırı, rapor ayarı, telefon düzeni, yer imi (gruplu), detaya inme, ipucu, düğmeyle açılan sayfa, rapor ölçüsü (zincir, süzgeçte, aynı adlı), ikinci rapor | gizli sayfa "kontrol et" |

**Çıktılar:** ekrandaki liste ve durum adı; Tabular Editor betiği; Power Query adımı; temiz kopya ve doğrulaması; MCP `modeli_tara` (`model`, `dil`, `tumu`), `silme_plani` (`kapsam`: verilmez, ölçü + sütun, sütun, tablo, hepsi; `ogeler`; bulunamayan ad), `temiz_kopya_olustur` (`kapsam`, `ogeler`, `hedef`).
Betik ve Power Query çıktısı ayrıştırılıp anlamına bakılır: boşluk, satır bölme, yorum ve sütun sırası fark sayılmaz.

**Sorulmayan çıktılar:** gerekçe metinleri, `oge_detayi`, `soyagaci`, `devir_belgesi`, Desktop araçları, `temiz_kopya_olustur` → `raporlar` ve tek dosya (PBIT, model.bim) yazımı; bunlar `tests/*.test.mjs`'te.

## Bilinen açıklar ve sorulmayanlar

- **Tabular Editor JSON klasörü** okunmuyor, uygulama söylüyor. **Tek dosyasının sonunda satır sonu olmayan model** gereksiz yere kapalı kalıyor, nedeni yazıyor. İkisi de `bilinen.json`'da.
- **Uygulama hatası, düzeltmesi PR 63'te:** hesaplanmış tablonun formülündeki ölçü ya da sütun silinir, tablo kalır; formülü bozulur. İki yoldan olur: elle ölçüyle o tablonun sütunu birlikte seçilince (`defterden-015`, `-016`) ve hiç seçim yapmadan, MCP'de `silme_plani` tablo kapsamı olmadan istenince (`gundelik-163`, `zor-001`, `zor-037`). PR 63 birleşince beşi de `bilinen.json`'dan silinir.
- **Tam satır sonunda kesilmiş TMDL dosyası** kesildiğini belli etmez; uygulama yanlış aday verebilir. Sorulmuyor, çünkü doğru cevabı dosyadan bulmanın yolu yok.
- **Defterde olup burada sorulmayanlar:** ekrandaki sayı, düğme, metin ve düzen kayıtları (`tests/ekran`, `tests/ekran-ve-belge.test.mjs`); görsel sayımı ve başlıksız görseller (`tests/lineage.test.mjs`); PBIX okuma ve Desktop bağlantısı (`tests/pbix-clean.test.mjs`, `tests/desktop.test.mjs`); MCP'nin klasör sınırı (`tests/mcp.test.mjs`); yayın ve sürüm kayıtları.
- Modeller üretilmiştir, gerçek kurum modeli yoktur. PBIX (ikili) sorulmaz.

## Kırmızı olunca

1. Özetteki soruyu diske yaz: `python3 -B tests/altin/uret.py --yaz zor-012 /tmp/model`; uygulamada aç.
2. Yanlış aday ya da betik varsa kodu düzelt. Bu alanlar için gerekçe kabul edilmez.
3. Hakemin kendisi yanlışsa `hesap.py` ya da `uyarlayici.py` düzeltilir. Bu klasörde bir dosya değişince ana daldaki hakem de yeni kodu yargılar; onun yanlış dediği alan `bilinen.json` → `hakem`'e `{"ad": "silinmeyen", "neden": "..."}` diye yazılmadan geçmez.
4. Başka bir alanda bilerek değişen davranışsa `bilinen.json` → `kabul`'e soru ve neden yazılır (`gundelik`te geçmez). Beklenen yanlışsa `hesap.py` düzeltilir ve `python3 -B tests/altin/uret.py` çalıştırılır; özet bunu büyük yazar.

Haftada bir (pazar 03:47) aynı üreteç yeni modeller kurar ve ana daldaki kod son sürüm etiketiyle yarışır. Yakalanan sorular iş akışının çıktısında durur.

## Ölçüm (28 Aralık 2026)

- **Mutasyon taraması:** çekirdek, temiz kopya ve MCP sunucusunda 2.555 olası bozmadan rastgele 230'u denendi; **144'ü (%63) yakalandı.** Kaçan 86'nın elle okunmasına göre 59'u sonucu değiştirmiyor (gerekçe metni, kaynak bilgisi, başka korumanın örttüğü koşul). Kalan 27'nin 11'ini deponun kendi testleri yakalıyor; 16'sı hiçbir yerde yakalanmıyor: Power Query'nin seyrek iç içe yazımları, hasarın yerini gösteren satır, doğrulamanın bazı koşulları.
- Bağımsız ölçümde kaçan hatalardan KPI eğilimi, düzey adı, tırnaklı sorgu adı, eski detaya inme ve MCP kapsamı artık kırmızı. Alt alta yazılan Power Query listesi, bölünen betik satırı ve sütun sırası yeşil.
- `hesap.py`'de yargıyı boşaltmak, uygulama hatasıyla birlikte de tek başına da kırmızı.
