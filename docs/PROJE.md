# Measure Sieve · Proje dokümanı

Bu belge, projeyi anlatabilmen ve sorulara cevap verebilmen için yazıldı. Kod okumadan da takip edilebilir; kod parçaları yalnızca "nerede" sorusunu yanıtlamak için var. Kod değişince belge de aynı değişiklikte güncellenir.

**Nasıl okunur:** 15 dakikan varsa bu tablo, 1, 4 ve 6. bölüm yeter. Bir saatin varsa 2, 8, 9 ve 14'ü ekle. Mülakattan önce 13. bölümü ve "Kendini test et"i kapalı kitap dene.

| | |
|---|---|
| Ne | Power BI modelinde kullanılmayan ölçü, sütun ve tabloları nedeniyle bulan (Temizle) ve modelin devir belgesini çıkaran (Belgele) tarayıcı aracı |
| Kimin için | Rapor geliştiren ya da başkasından rapor devralan kişi |
| Canlı | https://measure-sieve.ysfdurak.com |
| Depo | github.com/ysfdurak/measure-sieve · Apache-2.0 |
| Durum | 1.5.0 (28 Aralık 2026); güncel durum `DURUM.md`'de |
| Sunucu | Yok. Dosya tarayıcıda okunur, hiçbir yere gönderilmez |
| Claude ile | Bilgisayarda çalışan MCP sunucusu, 13 araç |

## 1. Problem ve çözüm, bir cümlede

Power BI modelleri zamanla denenmiş ama kullanılmamış measure'larla, hiç görsele girmemiş sütunlarla dolar. Bu, modeli ağırlaştırır ve yeni gelenin kafasını karıştırır. Measure Sieve, modeli ve raporu okuyup **her öğenin nerede kullanıldığını bir bağımlılık grafiğinde** izler; hiçbir yere ulaşmayanları "kullanılmıyor gibi" diye işaretler ve **hangi sırayla silineceğini** söyler.

1.2.0'dan beri ikinci bir soruya da cevap veriyor: **"Bu model ne yapıyor?"** Belgele modu aynı grafiği ters yönde kullanır: bir sayının hangi kaynaktan geldiğini gösterir ve raporu devralacak kişi için devir belgesi üretir (bkz. bölüm 14).

## 2. Power BI dosyası içinde ne var?

| Dosya | Ne olduğu | Bizim okuduğumuz |
|---|---|---|
| PBIX | ZIP. İçinde `DataModel` (sıkıştırılmış ikili model, veri dahil) ve `Report/Layout` (rapor) | Model + rapor. Model ikili ve Xpress9 ile sıkıştırılmış; tarayıcıda açılıyor (aşağıda dört adım). Veri satırları okunmaz, dosyaya yazılmaz |
| PBIT | ZIP. Veri yok; model `DataModelSchema` adlı JSON (TMSL biçimi) | Model + rapor |
| PBIP | Klasör. `X.SemanticModel/` (model.bim ya da `definition/*.tmdl`) ve `X.Report/` (report.json ya da PBIR: sayfa/görsel başına JSON) | Model + rapor |

- **TMSL**: modeli tek büyük JSON olarak yazar.
- **TMDL**: modeli girintili metin dosyalarına böler (her tablo bir dosya). Git'te değişiklik görmek kolay olsun diye.
- **PBIR**: raporun yeni biçimi; her sayfa ve görsel ayrı `visual.json`.
- `X.Report/definition.pbir` dosyası raporun **hangi modele bağlı** olduğunu yazar (`byPath: "../Model01.SemanticModel"`). Çok modelli klasörlerde eşleştirmeyi bununla yapıyoruz.

Soru: *"PBIX'i nasıl okuyorsun?"* → `web/js/pbix.js` dört adımda çalışır:
1. **Xpress9 açma.** `DataModel` dosyası Microsoft'un Xpress9 algoritmasıyla parçalar hâlinde sıkıştırılmış. Microsoft'un MIT lisanslı C kodunu WebAssembly'ye, oradan düz JavaScript'e derledik (`web/js/xpress9.js`, nasıl üretildiği `tools/xpress9/build.sh`). Düz JavaScript olduğu için her tarayıcıda ve Node'da aynı çalışır.
2. **ABF içindekiler.** Açılan veri bir Analysis Services yedeği (ABF). Başındaki XML başlık ve içindekiler listesi, `metadata.sqlitedb` dosyasının nerede durduğunu söyler.
3. **SQLite okuma.** Model tanımı (tablolar, sütunlar, measure'lar, ilişkiler...) bu küçük SQLite veritabanında. Kütüphane kullanmadan, yalnızca okuyan 100 satırlık bir SQLite okuyucusu yazdık.
4. **Model.** Tablolar çekirdeğin anladığı biçime çevrilir; PBIT'ten okunan modelle aynı şekil.

Veri satırları (VertiPaq) hiç açılmaz. 17 gerçek PBIX'te sonuç, Python'daki pbixray aracıyla birebir aynı çıktı.

Soru: *"PBIX'e neden yazmıyorsun?"* → Okumak güvenli, yazmak değil: modeli değiştirmek için veriyle birlikte yeniden sıkıştırmak gerekir ve Microsoft bunu desteklemiyor. Bozulursa kullanıcı verisini kaybeder. Bunun yerine PBIP'e kaydetmeyi ya da Tabular Editor'u öneriyoruz.

## 3. Akış

```
dosyalar ──▶ extractGroup()  ──▶ buildProjects() ──▶ analyze() ──▶ removalPlan() ──▶ teScript()
            (oku: model+rapor)  (raporu modele bağla)  (grafik + durum)  (silme sırası)   (betik)
```

Aynı akış ekrandan bakınca:

```mermaid
flowchart LR
  D[PBIX, PBIT, PBIP] --> O[Okuyucular<br/>pbix.js, core.js]
  O --> G[Bağımlılık grafiği<br/>analyze]
  G --> T[Temizle<br/>liste, silme planı]
  G --> B[Belgele<br/>soyağacı, devir belgesi]
  T --> S{Başka rapor<br/>var mı?}
  S -->|ekle| O
  S -->|yok| P[Betik ya da<br/>temizlenmiş kopya]
  G --> M[MCP: Claude]
```

Hepsi `web/js/core.js` içinde. Bu dosya DOM'a, ağa, diske dokunmaz; sadece "giriş" listesi alır: `{ path, read() }`. Bu sayede:
- tarayıcı (ZIP'i JSZip ile açar, klasörü dosya seçiciyle okur),
- MCP sunucusu (diskten okur, `mcp/files.mjs`),
- testler (bellekte üretir)

aynı çekirdeği kullanır. Buna **"tek çekirdek, iki arayüz"** diyoruz: insan için web, yapay zekâ için MCP.

## 4. Analizin kalbi: bağımlılık grafiği

Her measure ve her sütun bir **düğüm**. Kenarlar "A, B'yi kullanır" demek:

- Measure formülü: `[Brüt Kâr] = [Toplam Satış] - [Toplam Maliyet]` → Brüt Kâr iki measure'a bağlı.
- KPI, dinamik biçim dizesi, detay satırları formülleri de measure'ın parçası sayılır.
- Hesaplanmış sütun formülü, hesaplanmış tablo formülü.
- **Sıralama sütunu**: "Ay Adı", "Ay No"ya göre sıralanıyorsa Ay Adı → Ay No.
- **Gruplama sütunu**: alan parametresinin gizli "Alanlar" sütunu gibi, görünen sütunun dayandığı sütun.
- **Bütün olarak anılan tablo**: `COUNTROWS(Senaryo)`, `ALL(Kanal)`. Tablolar da grafiğin durağıdır; yaşayan bir hesaplanmış tablonun formülü de yaşar.

**Kök** (kesin kullanılan) noktalar:
- Rapordaki kullanımlar: görsel alanı, filtre (rapor/sayfa/görsel), koşullu biçimlendirme, dinamik başlık, görsel hesaplama, grup/küme.
- Modelin "yapısal" kullanımları: ilişki anahtarları, güvenlik rolü filtreleri (RLS) ve nesne güvenliği (OLS), hesaplama grupları ve seçim ifadeleri, takvim tanımları, artımlı yenileme kuralı, dinamik M parametresi, toplama tabloları, tablo anahtarı, başka bir Power Query sorgusunun birleştirdiği ya da genişlettiği sütun.

Sonra kökten başlayıp kenarlar boyunca yayılırız (graf taraması). Ulaşılan her şey kullanılıyordur. Ulaşılamayanlar:
- Kimse kullanmıyorsa → **Kullanılmıyor gibi**
- Yalnızca kullanılmayanlar kullanıyorsa → **Zincirleme** (ör. Eski Hedef, sadece kullanılmayan Hedefe Uzaklık'ta geçiyor)
- Yalnızca gizli sayfada, yer iminde ya da metin içinde geçiyorsa, görselde kullanılan bir hiyerarşinin öbür düzeyiyse ya da tablosu yalnız bütün olarak sayılıyorsa (`COUNTROWS(T)`) → **Kontrol et**. İki yer daha aynı sonucu verir: anahtarı olmayan tabloyu satır satır gezip ölçü çağıran bir formül varsa tablonun boş kaynak sütunları (motor satırı bütün sütunlarıyla tanır; sütun silinirse iki satır aynılaşıp toplam değişebilir) ve raporun başka bir tablonun adıyla aradığı ölçü

Soru: *"Neden sadece görsellere bakmıyorsun?"* → Görselde olmayan bir measure başka bir measure'ın içinde, koşullu biçimlendirmede ya da güvenlik rolünde kullanılıyor olabilir. Silersen o görsel ya da kural bozulur. Grafik bu zinciri yakalar.

Soru: *"Gizli sayfa neden 'kontrol et'?"* → Gizli sayfa bazen detay/araç ipucu sayfasıdır (bunları, bir düğmenin açtığı ya da görsel ipucu olan sayfaları tanıyıp "kullanılıyor" sayıyoruz), bazen unutulmuş taslaktır. Hangisi olduğunu dosyadan anlayamayız; karar kullanıcının.

### DAX okuyucu (`tokenizeDax`)

Tam bir DAX ayrıştırıcı değil; sadece başvuruları bulur: `[Ad]`, `Tablo[Ad]`, `'Boşluklu Tablo'[Ad]`. Önemli ayrıntılar:
- `"metin içindeki [Ad]"` ve `-- yorumdaki [Ad]` başvuru **sayılmaz**.
- `[Ad]` tek başınaysa önce measure aranır, bulunamazsa sütun (`SUMX(Satış, [Tutar])` gibi). Belirsizse aynı adlı tüm sütunlar kullanılıyor sayılır: yanlışlıkla "silinebilir" demektense ihtiyatlı davranırız.
- **Türkçe İ/i ve I/ı** (`foldName`): motor Türkçe modelde `[SATIŞ İADESİ]` ile `[Satış İadesi]` adını eşler, başka dilde eşlemeyebilir. Hangi kuralın geçerli olduğunu dosyadan kesin bilemediğimiz için iki eşleme de kullanım sayılır. Ad aynen yazılmışsa yalnız o öğe alınır. Bu kural Analysis Services motorunda denenmedi; bilerek ihtiyatlı taraf seçildi.

### Sonuç nesnesi (veri modeli)

Veritabanı yok; dosya kapanınca her şey silinir. `analyze()` tek bir nesne döndürür, web ve MCP bunu okur:

| Alan | İçinde ne var |
|---|---|
| `nodes` | Bütün ölçü ve sütunlar: adı, tablosu, formülü, durumu (`unused`, `chain`, `review`, `indirect`, `used`) ve nedeni, `uses` ve `usedBy` |
| `items`, `tableItems` | Ekranda görünen ölçü/sütunlar ve tablolar |
| `duplicates`, `sameExpr` | Aynı formüllü gruplar; ikincisi biçimi farklı olanlar |
| `broken`, `missing` | Kırık formül başvuruları ve raporda olup modelde olmayan alanlar |
| `reports` | Yüklenen raporlar, sayfa ve görsel sayısı. Birden azsa "başka rapor var mı?" sorusu çıkar |

## 5. Tablolar

Bir tablo, içindeki hiçbir measure ya da sütun "içerik olarak" kullanılmıyorsa adaydır. İlişki anahtarları sayılmaz; yoksa ilişkisi olan her tablo kullanılıyor görünürdü. İstisna: iki kullanılan tabloyu birbirine bağlayan **köprü tablo** silinmez. Daha uzun yolda (kar tanesi: Kategori → Alt kategori → Ürün → Satış) filtre bir uçtan girip öbüründen çıkabiliyorsa aradaki her tablo korunur; silinse hata çıkmaz ama rakamlar değişirdi. Bir ölçüde bütün olarak anılan ya da başka bir Power Query sorgusunun kaynağı olan tablo da kullanılıyor sayılır. Otomatik tarih tabloları (`LocalDateTable_...`) listede gösterilmez; sayıları bilgi notu olarak verilir.

## 6. Silme planı

`removalPlan()` seçilen öğeleri **topolojik sırayla** dizer: bir öğeyi kullanan öğe ondan önce silinir (önce Hedefe Uzaklık, sonra Eski Hedef). Seçim başka bir öğeyi bozacaksa ("Toplam Maliyet silinirse Brüt Kâr bozulur") uyarır.

`teScript()` iki çıktı üretir:
- **Tabular Editor C# betiği**: measure, hesaplanmış sütun ve tablo silme komutları.
- **Power Query adımı**: veri sütunları için `Table.RemoveColumns`. Neden? Veri sütununu sadece modelden silersen sorgu hâlâ onu getirir; doğru yer Power Query.

**Tek raporla karar verilmez (1.4.4).** Kurumda bir modele birkaç rapor bağlanır. Yalnız biri yüklüyken "kullanılmıyor" sonucu o rapor için doğrudur, model için değil. Eskiden adaylar baştan işaretli gelir ve yeşil kutuda "Yüklenen dosyalarda bozulan bir şey yok" yazardı; cümle doğruydu ama kullanıcı onu "silebilirsin" diye okurdu. Şimdi önce soru gelir:

```js
const askReports = () => !!state.res && state.res.hasModel && !state.sample && state.res.reports.length < 2 && !state.answered.has(state.pi);
```

Satır satır: model okunmuş olmalı, örnek dosya olmamalı (örnekte başka rapor yoktur), ikiden az rapor yüklü olmalı ve bu model için cevap verilmemiş olmalı. "Yok, bu kadar" denince adaylar seçilir; "Rapor ekle" dosya seçiciyi açar, yeni rapor gelince her şey baştan hesaplanır. **Yanlış yol** olurdu: uyarıyı gri küçük yazıyla kenara koymak. Önceden öyleydi; denetimde yeşil kutunun o notu bastırdığı görüldü.

Uygulama hiçbir zaman dosyayı kendisi değiştirmez. Bu bilinçli: silme geri dönüşü zor bir işlem, son karar ve son tuş kullanıcıda.

## 7. Ek kontroller

- **Aynı formül**: Yorum ve anlamsız boşluklar atılıp küçük harfe çevrilen formüller karşılaştırılır (`"0 %"` ve `[a b]` içindeki boşluğa dokunulmaz). Biçimi, KPI'sı ya da detay satırları farklı olanlar ayrı listelenir, birleştirme önerilmez. `SUM(Satış[Tutar])` ile `sum( Satış[Tutar] )` aynı sayılır. Kafa karışıklığının en sık nedeni. Büyük modelde yüzlerce grup çıkabilir; ilk 5'i yazılır, gerisi düğmenin altındadır (`groupsHtml`). 560 grubun hepsi açıkken ilk işaretlenebilir ölçü sayfanın 3.432. pikselindeydi.
- **Raporda olup modelde olmayan alan**: Silinmiş ya da adı değişmiş bir sütuna bakan görsel/filtre. Gerçek bir Microsoft örneğinde bile çıktı.
- **Kırık formül**: Modelde olmayan bir öğeye başvuran formül (silinmiş ölçü, adı değişmiş sütun). Formülün kendi ürettiği sütunlar (`ADDCOLUMNS(…, "Ad", …)`) ayrılır.
- **Parola ve anahtar** (`web/js/redact.js`): tek kural dosyası. `redactedView(res)` sonucun maskelenmiş görünümünü verir (formül, KPI ve biçim ifadesi, rol filtresi, açıklama, görsel başlığı); ekran, devir belgesi, Excel kopyası ve MCP yalnız bunu okur. Kaynak ve parametreler soyağacı kurulurken aynı kuraldan geçer. Asıl sonucu yalnız silme planı, Tabular Editor betiği ve temizlenmiş kopya kullanır: çalıştırılacak ya da yeniden yüklenecek şey maskelenmez, betikte gizliye benzeyen değer varsa uyarı çıkar. Ad kuralı sözcüğe bakar: `AppKey` ve `Anahtar` gizlidir, `CustomerKey`, `KeyAccount` ve `Anahtar Müşteri` değildir; niteliği bilinmeyen anahtarda değerin biçimine bakılır. DAX'ta yalnız metinler ve yorumlar değişir, başvurular değişmez. Ada ve biçime bakan bir tahmindir, her gizli değeri tanıyacağı garanti değildir; arayüz de bunu söyler.
- **Şifreli dosya**: Duyarlılık etiketli dosyaların ilk baytları ZIP değil; bunu tanıyıp açık bir mesaj veriyoruz.
- **Güvenlik rolü denetimi (1.3.0)**: `roleAudit(model)` dört durumu bildirir: boş rol (RLS ve OLS yok), her zaman doğru filtre, ilişkisiz tabloya filtre, Read dışı izin. Mantık: etkisiz bir rol, kullanılmayan bir measure gibi "temizlenecek" bir nesnedir ama tehlikesi daha büyüktür; rapor paylaşılırken sessiz veri sızıntısı demektir. Okuyucular rol tanımını ayrıca (`roleDefs`) toplar; kullanım analizindeki `roles` listesi değişmedi. PBIX'te OLS değeri kesin bilinmediğinde OLS var sayılır, böylece yanlış "boş rol" uyarısı çıkmaz.
  - **Şöyle daha iyi olur:** Rol üyeleri dosyada yok (Service'te atanır); "üyesi olmayan rol" denetimi ancak Service API ile yapılabilir.
  - **Burada bir test daha yapalım:** Gerçek bir PBIX'te RLS rolü olan bir rapor (Windows testi) ile `.pbix` okuyucusundaki `ModelPermission` eşlemesini doğrula.
  - Tabular Editor 3 v28'in "nesne başına bir dosya" TMDL düzeni okunuyor (27 Aralık 2026, `tests/okunmayan-model-parcasi.test.mjs`): okuyucu dosya adına değil içeriğe bakar, `ref table …` ile başlayan dosyadaki ölçü, sütun ve bölümü tablosuna ekler; ilişki ve işlev hangi dosyada olursa olsun okunur. Düzen Tabular Editor belgesine göre elle kuruldu; gerçek Tabular Editor çıktısıyla denenmedi. Bu düzende temizlenmiş kopya üretilmez (`splitLayout`).
  - **Anlaşılmayan satır tablonun kalanını götürmez (27 Aralık 2026, ikinci tur):** TMDL dosyası üst düzey nesnelere `tmdlTop` ile bölünür; yalnız harfle başlayan girintisiz satır yeni nesne açar. Girintisiz ama harfle başlamayan satır (çakışma işareti, yer tutucu, kaymış ayraç) ve 1-3 boşlukla girintili satır içinde bulunduğu nesnenin parçası kalır, alt düzey okuyucu orada yalnız o anki bloğu kapatır. `tmdlOdd` bu satırları, boş ve kesik dosyayı, yeri kaymış ölçü/sütun/bölümü `dosya:satır «metin»` biçiminde `model.unread`'e yazar. Satırlar `tmdlLines` ile bölünür (LF, CRLF, yalnız CR). Okuyucuya dokunan her değişiklikte `tests/tmdl-bozma.test.mjs` koşar: tohumlu bozmada uyarısız yeni aday çıkarsa kırmızı. İlk yazımda harfle başlamayan başlık "nesne değil" diye uyarısız atlanıyor, tablonun kalanı onunla gidiyordu.
  - **Yinelenen ayar, rol ve son satır (27 Aralık 2026, üçüncü tur):** `tmdlOdd` her nesnenin ayarlarını izler; ikinci `fromColumn`, `dataType` gibi tekil bir ayar arada bir başlığın silindiğini gösterir (yinelenebilenler `TMDL_MULTI`). Her kaydın nedeni `model.unreadWhy`'dadır; not tek satırda en açık nedeni söyler. Rol yalnız kendi bloğundan okunur. Satır sonuyla bitmeyen dosya yalnız `tmdlWholeTail`'in iki kesin biçiminde tam sayılır: ikisinde de devamda öğe kullanan bir şey olamaz. `notFullyRead(res)` doluyken betik, Power Query adımı ve temiz kopya hiçbir şey vermez. Testler: `tests/tmdl-kalanlar.test.mjs`.
  - **Okunamayan rapor, gömülü metin ve son satır (27 Aralık 2026, dördüncü tur):** Tümden okunamayan rapor `extractGroup` içinde `lostReports`'a yazılır, `buildProjects` onu bağlı olduğu modele (bağı bilinmiyorsa her modele) taşır; `analyze` bunu `reportUnread` sayar. Eski biçimde JSON metni olarak saklanan her alan `embedded` ile açılır: dolu metin nesne ya da dizi vermiyorsa yeri bildirilir. `ref role` izinleri asıl role eklenir. Aynı adlı rapor ölçüsü, formülü farklıysa rapor başına ayrı düğümdür (`extOf`, `ownExt`). Satır sonu olmayan dosyada karar modelin bütününe bakar (`tmdlContext`): bütün dosyalar öyleyse bu yazım alışkanlığıdır ve son satırın kendisi sınanır (`tmdlBareTail`), kaybolmuş bir ilişki ya da filtre anlaşılamayacağı için sütun ve tablo aday olmaz (`bareTail`, `tailClosed`; ölçüler olur), tek dosyaysa kesik izidir (`tmdlWholeTail`).
  - **Okunmayan parça "yok" sonucu doğurmaz (ortak kural K5):** okuyucunun tanımadığı nesne türü ya da ifade özelliği `model.unread` listesine yazılır; liste doluyken `analyze` hiçbir öğeyi aday yapmaz (`modelPartUnread`), not çıkar (`modelPartUnreadable`) ve `cleanupPlan` her seçimi `modelUnread` koduyla atlar. Yeni bir ifade özelliği eklerken: okuyucuya ekle, model.bim için `BIM_EXPR` listesine yolunu yaz.

## 8. Temizlenmiş kopya

`web/js/clean.js` aslına dokunmadan yeni bir dosya üretir.

**Önce ne kaldırılabilir, ona karar verilir (`cleanupPlan`).** Yalnızca model measure'ları, hesaplanmış sütunlar ve hesaplanmış tablolar otomatik kaldırılır. Bir öğe raporda (gizli sayfa ya da yer imi dahil), güvenlik rolünde ya da ilişkide kullanılıyorsa, ya da kalan bir öğe onu kullanıyorsa kaldırılmaz. Atlanan her öğe başka öğeleri de etkileyebileceği için bu kontrol, sonuç değişmeyene kadar tekrarlanır.

**Sonra dosya yazılır:**
- **TMSL (PBIT, model.bim):** JSON'dan öğe çıkarılır. Kaldırılan sütuna bakan sıralama ayarları, hiyerarşi düzeyleri, ilişkiler, perspektif, çeviri ve rol kayıtları da temizlenir. PBIT'teki dosya aynı karakter kodlamasıyla (UTF-16) geri yazılır.
- **TMDL (PBIP):** Metin dosyalarından ilgili bloklar silinir (üstündeki `///` açıklamalarıyla birlikte). Silinen hesaplanmış tablonun dosyası kaldırılır, `model.tmdl`'deki `ref table` satırı da.
- **Her iki biçimde:** Q&A dil verisindeki (cultures) ilgili kayıtlar ve model diyagramındaki kutular da çıkarılır. Veri önbelleği (`.pbi/cache.abf`) korunur, böylece Desktop kopyayı yenilemeden açar. PBIT'te bu bilgisayara bağlı `SecurityBindings` dosyası çıkarılır; içerik değişince geçersiz kalır.

**Yapısal doğrulama (`verifyCopy`).** Kopya baştan, aslıyla aynı okuyucuyla taranır ve altı şey kontrol edilir. Ayrı yüklenen raporlar da yeniden katılır:
1. Kaldırılan öğeler kopyada yok.
2. Başka hiçbir öğe kaybolmadı.
3. Temizlik yüzünden raporda modelsiz kalan alan yok.
4. Kalan formüllerde yeni bir kırık başvuru yok.
5. Güvenlik, perspektif ve çeviri kayıtları silinen öğeye işaret etmiyor.
6. Önce kullanılan her öğe hâlâ kullanılıyor.

Altısı da geçer ve seçimin tamamı kaldırıldıysa "Doğrulama geçti" yazar. Bir bölümü elle yapılacaksa başlık bunu söyler ("9 öğe kaldırıldı ve doğrulandı, 18 öğe elle yapılacak"). Aslında da kırık olan başvurular satırın yanında ayrıca yazılır. Sorun çıkarsa indirme ikinci plana düşer ve hangi işaretin kaldırılacağı söylenir.

## 9. Sayısal doğrulama

Yapısal doğrulama "bir şey kırılmadı" der, ama rakamları görmez. Rakam hesaplamak için veriyle çalışan bir motor gerekir; tarayıcıda yok. Bu yüzden MCP sunucusu açık Power BI Desktop'ın kendi motoruna bağlanır (`mcp/desktop.mjs`, `mcp/desktop.ps1`):

- Her görselin alanlarından bir DAX sorgusu kurulur: `SUMMARIZECOLUMNS` ile sütunlar ve measure'lar, en fazla 500 satır. Ayrıca her kullanılan measure'ın toplamı.
- Temizlikten önce çalıştırılıp kaydedilir, sonra tekrar çalıştırılıp satır satır karşılaştırılır.
- Yalnızca `EVALUATE` sorgusu gönderilir; model değişmez.
- Görsel ve sayfa filtreleri uygulanmaz. Amaç raporu birebir kopyalamak değil, önce ve sonrayı karşılaştırmak.

Soru: *"Silinen şeyler hiçbir görsele ulaşmıyorsa rakam neden değişsin?"* → Beklenen, değişmemesi. Bu adım bunu varsaymak yerine kanıtlar. Örneğin yüklenmemiş bir rapor ya da gözden kaçan bir yapı varsa burada yakalanır.

## 10. MCP sunucusu

`mcp/server.mjs`, aynı çekirdeği Claude'a on üç araçla açar: `modeli_tara`, `oge_detayi`, `soyagaci`, `devir_belgesi`, `silme_plani`, `olcu_adimlari` (ölçüyü adım adım sınar), `olcu_testleri` (beklenen değerler), `gorsel_sureleri` (en yavaş görsel), `temiz_kopya_olustur`, `olcu_adini_degistir` (görsellerle birlikte), `desktop_listele`, `degerleri_olc`, `degerleri_karsilastir`. Kurulum: [MCP.md](MCP.md).

- **Neden yerel (stdio)?** Power BI dosyaları şirket verisi taşıyabilir. Sunucu kullanıcının bilgisayarında çalışır, ağa çıkmaz. VPS gerekmez.
- **Neden yazma sınırlı?** Yapay zekânın asıl dosyayı değiştirmesini istemiyoruz. Tek yazan araç yeni bir kopya oluşturur, var olan dosyanın üzerine yazmaz.
- **Güvenlik:** Sadece başlatırken verilen klasörlerin altı okunabilir ve yazılabilir.

## 11. Testler

`cd mcp && npm test` 14 dosyada 125 test çalıştırır (biri PowerShell ister, yoksa atlanır). CI ayrıca iki tarayıcı testi koşar: `tests/ekran/ekran_testleri.py` (aynı sayı her yerde aynı mı, TR/EN, telefon) ve `tests/ekran/temizlik_testi.py` (tek raporla silme sorusu, 4.000 ölçülü modelde listenin yeri).

- `tests/core.test.mjs`: örnek rapor, çok modelli PBIP, TMDL, PBIX, DAX okuyucu, silme sırası, İngilizce metinler.
- `tests/pbix-clean.test.mjs`: SQLite okuyucu (taşma sayfaları dahil), PBIX metadata eşlemesi, temizlenmiş kopya ve doğrulama, TMDL düzenlemeleri.
- `tests/guvenli-silme.test.mjs`: "güvenle silinebilir" sözü. Kullanımın gizlenebildiği her yer (bütün tablo, ara tablo, takvim, Power Query, OLS, telefon düzeni…), kopyada artık kayıt, doğrulamanın ne kadarını söylediği.
- `tests/kaynak-ve-belge.test.mjs`: parola maskeleme (ekran, belge, MCP), kaynak okuma, ölçünün görsele ulaşan yolu.
- `tests/gizli-bilgi.test.mjs`: maskelenen ve maskelenmemesi gereken adlar, adres ve webhook, DAX, rol filtresi, açıklama; ekran, Markdown, HTML, Excel kopyası ve MCP'nin hepsinde aynı denetim; kopya ve betiğin maskelenmediği.
- `tests/ekran-ve-belge.test.mjs`: Temizle ekranının davranışı (arama, toplu seçim, klavye), diyagram çizgileri, sayfa sırası, devir belgesinin içeriği; ayrıca aşırı ihtiyat denetimi: gerçekçi bir modelde gerçekten kullanılmayan 6 ölçü, 16 sütun ve 2 tablonun hepsi, yalnız onlar aday olmalı.
- `tests/mcp.test.mjs`: sunucuyu gerçekten başlatır, araçları MCP protokolüyle çağırır, izinli klasör dışını ve üzerine yazmayı reddettiğini doğrular. `MEASURE_SIEVE_PWSH` verilirse PowerShell köprüsünü sahte motorla uçtan uca dener.
- `tests/lineage.test.mjs`: M kodundan kaynak çıkarma (yorum/metin içi, iç içe çağrı, parametre, önceki adım), iki yönlü soyağacı, ilişki uyarıları.
- `tests/explain.test.mjs`: 20 ölçülük doğruluk seti, açıklanmaması gereken kalıplar, parantez (gruplama) korunumu.
- `tests/okunamayan-parca.test.mjs`, `tests/tur2.test.mjs`, `tests/bagimlilik-guvenligi.test.mjs`: okunamayan rapor parçasında aday çıkmaması, kırık bağlantıyla izinli klasör dışına yazılmaması, bağımlılık zinciri.
- `tests/altin/`: sürekli kontrol. Üretilmiş 670 model yeni ve yayındaki koda sorulur; doğru liste modeli kuran betiğin kaydından çıkar. Liste, silme betiği, temiz kopya ve MCP çıktısı karşılaştırılır. Yöntem: [BENI-OKU](../tests/altin/BENI-OKU.md).
- `tests/gercek-dosyalar.mjs`: elle deneme betiği. Sonuçlar: [GERCEK_DOSYA_TESTLERI.md](GERCEK_DOSYA_TESTLERI.md).

### Ölçülmüş sayılar

| Ne | Sonuç | Kaynak |
|---|---|---|
| Microsoft'un örnek dosyaları | 59 dosya, 922 ölçü; "kullanılmıyor" denen 1.923 öğede yanlış aday 0; en uzunu 1,2 sn | `GERCEK_DOSYA_TESTLERI.md`, 22 Aralık 2026 |
| Gerçek Desktop motoru | Store Sales'te 12 ölçü silindi, 27 sorguda fark yok; bilerek bozulan ölçü 22 sorguda yakalandı | `TEST_MATRISI.md` 7.3 ve 7.4 |
| Kaynağı bulunan sorgu | 258 sorgunun 253'ü | bölüm 14 |
| Otomatik açıklama | 733 ölçünün %77'si; 46 örneklemde yanlış yok | bölüm 14 |

### Şunu değiştirmek istersem

| İstek | Dokunulacak yer |
|---|---|
| Ekrandaki bir cümle | `web/js/i18n.js`, iki dilde; MCP aynı cümleyi kullanır |
| Yeni bir "kullanım" yeri tanınsın | `core.js` → `analyze`; test `tests/guvenli-silme.test.mjs`. Sonra Sorgu Haritası'nda `node tools/ortak-esitle.mjs` (bölüm 15) |
| Yeni veri kaynağı bağlayıcısı | `lineage.js` → `sourcesOfM`; test `tests/lineage.test.mjs` |
| Yeni DAX işlevi açıklansın | `explain.js`; test `tests/explain.test.mjs` |
| Gizli sayılacak yeni ad | `redact.js`; test `tests/gizli-bilgi.test.mjs` |
| Yeni sürüm | `mcp/package.json`, `package-lock.json`, `server.mjs`, `RELEASE_NOTES.md`, `DURUM.md`; `node tools/durum-kontrol.mjs` |

### Yayın ve sorun giderme

`main`'e giren değişikliği Cloudflare statik dosya olarak yayımlar (`wrangler.jsonc`); `DURUM.md` sürümü artınca kurum paketi GitHub'da kendiliğinden oluşur.

| Belirti | Olası neden | Ne yap |
|---|---|---|
| "Geçerli dosya değil" ya da korumalı uyarısı | Duyarlılık etiketi dosyayı şifrelemiş | Etiketi kaldırıp yeniden kaydet |
| Rapor yok görünüyor | PBIP parçaları tek tek seçildi, klasör yolu kayboldu | "Klasör seç" ya da sürükle bırak |
| Hiç aday çıkmıyor | Rapor ya da model tam okunamadı; emin olunmadığı için hepsi "kontrol et" | Uyarıdaki dosyayı düzelt |
| Hepsi kullanılmıyor görünüyor | Yalnız model yüklendi | Raporları ekle |
| MCP "dosya erişimi kapalı" | Başlatırken klasör verilmedi | Ayara izinli klasörü ekle ([MCP.md](MCP.md)) |

## 12. Bilinen sınırlar

- Sağlık kuralları (`web/js/health.js`) yalnız modelin tanımına bakar, veriyi okumaz: paydanın gerçekten sıfır olup olmadığını ya da farklı türdeki anahtarların eşleşip eşleşmediğini bilmez, bu yüzden "risk" der. Ad ve sayı biçimi gibi zevke bağlı kurallar bilerek yok. 68 kuralın 25'i 30 Aralık, 28'i 31 Aralık 2026'da eklendi (eksik kalanlar ve nedeni: `docs/KURAL_KARSILASTIRMASI.md`); 30 Aralık'takiler 26 PBIP ile 88 PBIX dosyasında denendi, ertesi gün çok daha büyük bir kümede (aşağıda). Türkçe gerçek model az olduğu için ad kalıpları (oran, yıl) en çok İngilizce modellerde sınandı. Silme adayı öğeler kurallara girmez.
- **Power BI Desktop düğmesi (`desktop-dugmesi/`, 31 Aralık 2026):** Desktop, Dış Araçlar düğmesine yalnız motorun adresini ve veritabanı adını verir; dosyanın yolunu vermez. Bu yüzden model motordan (Desktop'la gelen TOM kitaplığıyla), sayfalar kayıtlı dosyadan okunur. **Neden kurulu bir program değil:** imzasız bir .exe kurumda engellenir; PowerShell Windows'ta hazırdır ve betik okunabilir. **Neden tarayıcı değil:** her basışta yeni bir sekme açılması çalışmayı bölüyordu; sonuç bir web sitesi gibi tanıtımla başlıyor, liste ilk ekrana sığmıyordu. Şimdi WebView2 (Microsoft imzalı, pakette) ile kendi penceresi açılır, Desktop'ın yanında durur, ikinci basış aynı pencereyi yeniler. WebView2 yoksa Edge'in uygulama kipi yedektir. **Modele yazma:** yalnız kullanıcı onaylayınca, yalnız başka hiçbir şeyi bozmayan aday ölçüler silinir. Önce modelin tanımı yedeklenir; tanım son okumadan sonra değişmişse silinmez. Perspektifte ya da çeviride geçen ölçü silinmez: geri alınınca o bağ yitirilirdi. Sütun silinmez: kaynak sütunu Power Query adımı ister. **Kararın bedeli:** kaydedilmemiş görsel değişikliği görülemez, bu yüzden son kayıt saati ekranda yazar. Dosya kesin bulunamazsa tahmin edilmez, sorulur: yanlış dosyanın sayfalarıyla "kullanılmıyor" demek yanlış silmeye yol açar.
- **Sağlık kuralları gerçek dosyalarda (31 Aralık 2026):** GitHub'daki 853 açık kaynak depodan 2.227 farklı model (23.251 tablo, 83.726 ölçü) tarandı; çökme yok. 40 kuralın 39'u en az bir gerçek modelde bulundu. Hiç çıkmayan tek kural `rankTable` (RANKX'e tabloyu ALL olmadan vermek): kural duruyor ama gerçek dosyada henüz görülmedi. Bulgular formülüyle okununca dokuz kuralda yanlış alarm çıktı ve giderildi: sıfıra karşı sınanmış payda (`IF(t = 0, BLANK(), a / t)`) ve `MONTH` gibi sıfır vermeyen payda, metin üreten ölçüde `= BLANK()`, etiket ve tarih için yazılmış `FORMAT`, satır gezen işlevlerin içindeki tekrar, sonuna aranan harfin eklendiği `FIND`, `Table.FirstN(x, 0)` ve `(x, 1)`, adresin yolundaki `dev1_`, ölçü kullanmayan hesaplanmış sütun, süzgeci kaldırılmış `DATESINPERIOD`. Modeller depoya konmadı.
- Sütun boyutu PBIX'teki sütun, sözlük ve sıralama dosyalarının toplamıdır (pbixray ile bileşen bileşen aynı); ilişki dizinleri sayılmaz.
- Yüklenmeyen raporlar, Excel pivotları, sayfalandırılmış raporlar, dışarıdan yazılan DAX sorguları görünmez. Bu yüzden "kullanılmıyor" değil "kullanılmıyor gibi" diyoruz.
- `SELECTEDMEASURE()` kullanan hesaplama grupları her measure'a uygulanabilir; grubun içindeki açık başvurular izlenir.
- PBIX'e yazılmaz; temizlenmiş kopya PBIT ve PBIP için.
- Sayısal doğrulama yalnızca Windows'ta, Power BI Desktop açıkken çalışır. Microsoft Store sürümüyle denendi (23–24 Kasım 2026); yükleyici sürümü denenmedi.
- Başka rapor olup olmadığını araç bilemez, yalnız sorar; cevap kullanıcının sorumluluğundadır.
- Temizlenmiş kopyada veri sütunları ve içe aktarılan tablolar otomatik kaldırılmaz, Power Query adımı üretilir. Açık Power BI Desktop'ta silinirler (1.13.0).
- Q&A (doğal dil sorusu) önerileri ve görsel dışı kişisel ayarlar izlenmez.
- Copilot'un doğrulanmış yanıtları yalnız PBIP'te (`Copilot/VerifiedAnswers`) okunur; PBIX ve PBIT'te görülmez. AI şema seçimi (`schema.json`) kullanım sayılmaz, çünkü alan seçimidir. Biçim belgeye göre kurulan örnekle sınandı, gerçek bir doğrulanmış yanıt dosyasıyla değil.

## 13. Sık sorulabilecek sorular

**"Measure Killer varken neden bu?"** Kurulum istemiyor, dosya bilgisayardan çıkmıyor, Türkçe; her sonucun nedenini cümleyle söylüyor, temizlenmiş kopyayı kendisi üretip doğruluyor ve aynı analizi Claude'a MCP olarak açıyor.

**"Bir measure'ı yanlışlıkla 'kullanılmıyor' derse?"** En sık neden, aynı modeli kullanan başka bir raporun yüklenmemiş olmasıdır. O raporları da ekleyince sonuç güncellenir. Ayrıca betik çalıştırmadan önce kopya almak her ekranda hatırlatılıyor.

**"Tek raporla silme kararı verilir mi?"** Verilmez. Araç bu yüzden tek rapor yüklüyken aday seçmiyor, önce modele bağlı başka rapor olup olmadığını soruyor. Çünkü "bu dosyada kullanılmıyor" ile "hiç kullanılmıyor" aynı şey değil.

**"Neden sütunları da gösteriyor?"** Measure'lar kafa karıştırır, kullanılmayan sütunlar ise modeli büyütür (her sütun bellekte yer kaplar). İkisi birlikte temizlenince fayda büyür.

**"Kişisel veri ya da dosya içeriği topluyor mu?"** Hayır. Uygulamanın kendisi yalnızca dil seçimini tarayıcıda saklar; dosya içeriği hiçbir yere gönderilmez. Sayfa güvenlik başlıkları (`web/_headers`) başka sitelere bağlantıyı da engeller.

## 14. Belgele modu (1.2.0, Kasım 2026)

### Bir bakışta

Aynı dosya yüklenir, üstteki seçimle **Temizle** ("neyi silebilirim?") ya da **Belgele** ("bu model ne yapıyor?") açılır. Belgele altı bölümden oluşur: Soyağacı, Kaynaklar, Tablolar ve ilişkiler, Sağlık, Measure açıklamaları, Sayfalar. En altta devir belgesi (Markdown ya da yazdırılabilir HTML) iner. Doğrudan bağlantı: `https://measure-sieve.ysfdurak.com/#belgele`.

### Kararlar ve nedenleri

| Karar | Neden | Elenen seçenek |
|---|---|---|
| Ayrı "Power BI Belgeleyici" projesi yerine Measure Sieve'e mod | İki iş sahada aynı dosyada art arda yapılır; kodun yaklaşık %70'i (okuyucular, bağımlılık grafiği, rapor kullanımı) ortak; portföyde tek derin araç iki ince araçtan güçlü durur | Ayrı depo: kopya kod, iki bakım |
| Ad değişmedi | Canlı adres, video, Search Console kaydı yeni; DAX Kural Defteri de katılacağı için ad bir kez, kapsam kesinleşince değişir | Hemen yeniden adlandırma |
| Açıklama kural tabanlı, yapay zekâsız | 1. aşama ilkesi: sunucu ve API yok, veri cihazdan çıkmaz. Emin olunmayan formül açıklanmaz | API ile açıklama (maliyet, gizlilik) |
| M kodu çalıştırılmaz, metin olarak okunur | Güvenlik: dosya içindeki kod hiçbir zaman yürütülmez; kaynak bilgisi metinden çıkarılabiliyor | Power Query motorunu taklit etmek |
| Diyagram için dış kütüphane yok | Sitenin "dış bağımlılık yok" ilkesi ve CSP; 40 tabloya kadar basit yerleşim yeterli | Graphviz/D3 gibi kütüphaneler |
| Devir belgesi betiksiz HTML + sıkı CSP | Belge e-postayla dolaşır; açıldığında hiçbir şey çalışmamalı, hiçbir yere bağlanmamalı | PDF kütüphanesi (ağır), Word (V1.1'e) |

### Mimari

```
dosya ─► core.js (okuyucular + analyze) ─► sonuç (düğümler, tablolar, ilişkiler, M sorguları)
                                              │
              ┌───────────────────────────────┼────────────────────────────┐
              ▼                               ▼                            ▼
        lineage.js                       explain.js                   diagram.js
  M → kaynak, iki yönlü iz,        DAX → ağaç → TR/EN cümle        ilişki yerleşimi → SVG
  ilişki uyarıları                 (tanınmazsa açıklama yok)
              └───────────────┬───────────────┴────────────────────────────┘
                              ▼
            docview.js (sekme HTML'i)      docgen.js (Markdown / HTML belge)
                    ▼                                 ▼
              app.js (web)                  mcp/server.mjs (soyagaci, devir_belgesi)
```

Web ve MCP aynı modülleri kullanır; bu yüzden MCP'nin `devir_belgesi` aracı web'deki "Markdown indir" ile aynı belgeyi verir.

### Kod turu

- **`core.js` / `pbix.js` genişletmesi:** Okuyucular artık Power Query bölümlerini (`partition … = m`, TMSL `source.type: "m"`, PBIX `Partition.Type = 4`), paylaşılan sorgu ve parametreleri (`expressions`), ilişki kardinalitesi ve filtre yönünü, `description` alanlarını okuyor. TMDL'de açıklama, nesnenin üstündeki `///` satırlarıdır. Doğrulama: aynı rapor PBIX, PBIT, PBIP-TMSL, PBIP-TMDL ve PBIR biçimlerinde bayt bayt aynı M kodunu verdi.
- **`lineage.js` → `sourcesOfM`:** M metninde 25 bağlayıcı kalıbı aranır (Excel, CSV, SQL, SharePoint, web, klasör, `#table` gibi elle girilen veri…). Önemli inceliklerin her biri gerçek bir hatadan çıktı:
  - Metinlerin içi aramadan önce maskelenir; `"Sql.Database(…)"` yazan bir metin kaynak sayılmaz.
  - `Excel.Workbook(File.Contents(…))` tek kaynaktır; iç çağrı ayrıca sayılmaz (aralık takibi).
  - `Csv.Document(Dosya)` gibi aynı sorgunun önceki adımını okuyan bağlayıcı yeni kaynak değildir (örnek raporda yakalandı).
  - `[#"Sütun Adı"]` alan erişimidir, başka sorguya başvuru değildir (gerçek dosyada yakalandı).
  - Parametre (`Sunucu`) değeriyle birlikte gösterilir; tanınmayan bağlayıcı tahmin edilmez, adıyla bildirilir.
- **`traceUp` / `traceDown`:** Yukarı iz, düğümlerin `uses` kümesini izler ve tablodan sorguya, sorgudan kaynağa çıkar. Aşağı iz `usedBy` ile görsellere iner. Kaynaktan aşağı inerken tablonun bütün veri sütunları gelir; görsele ulaşmayanlar sayı olarak gizlenir (`hiddenCols`).
- **`explain.js`:** Küçük bir DAX ayrıştırıcı (sözcükler → işlem önceliğiyle ağaç) ve her düğüm için cümle kalıbı. Herhangi bir düğüm tanınmazsa `NOPE` atılır ve **hiç açıklama üretilmez**. Gruplama korunur: `[A]/([A]+[B])` için parantez cümlede de kalır (örneklemde bulunan anlam kayması buydu).
- **`diagram.js`:** Olgu tablosu = ilişkilerde "çok" tarafında olan. Olgular ortada, boyutlar BFS uzaklığına göre sağa ve sola, kar tanesi boyutları bir sütun dışarıda. Filtre yönü ok, pasif ilişki kesik çizgi, riskli ilişki turuncu.
- **`docgen.js`:** Belge içeriği tek bir ara yapıdan (`handoverModel`) üretilir; Markdown ve HTML bu yüzden hep tutarlıdır. Markdown'da biçim karakterleri kaçışlanır, formüller kod bloğunda (çit uzunluğu içerikteki ters tırnaktan uzun). HTML'de `default-src 'none'`.

### Testler (örneklem)

| Adım | Beklenen | Gözlenen | Durum |
|---|---|---|---|
| `npm test` (1.2.0'da) | Tüm testler geçer | 35/35 | ✓ |
| Aynı rapor 5 biçimde M ve parametre karşılaştırması | Aynı özet | 5/5 aynı | ✓ |
| 25 gerçek PBIX'te tablo sorgusu kaynağı | Çoğu bulunur, kalan açıklanır | 258 sorgunun 253'ü; kalan 5 başka sorgu/fonksiyondan üretiliyor | ✓ |
| Açıklama kapsaması ve doğruluğu (gerçek 733 measure) | Yanlış açıklama yok | %77 açıklamalı; 46 örneklemde yanlış yok | ✓ |
| 33 gerçek modelde diyagram | Taşma ve üst üste binme yok | 0 sorun | ✓ |
| Kötü niyetli adlar (`<script>`, `onerror`) | Hiçbir kod çalışmaz | Sayfada, indirilen HTML'de ve Markdown'da çalışmadı | ✓ |
| Telefon 390 px, koyu tema, İngilizce | Taşma yok, hata yok | Taşma yok, konsol hatası yok | ✓ |
| Tek dosyalık sürüm (`dist/measure-sieve.html`) | Belgele açılır | Açıldı, hata yok | ✓ |
| Portföy güvenlik taraması | Temiz | Temiz | ✓ |
| Windows'ta Power BI Desktop ile kaydedilmiş PBIX/PBIP (Store Sales örneği, 28 Kasım 2026) | Kaynaklar ve diyagram doğru, iki biçim aynı sonuç | 7 tablo, 32 measure, 1 kaynak, 3 sayfa; PBIX ve PBIP klasörü aynı. 3 bulgu → 1.2.1'de düzeltildi | ✓ |
| PBIP dosyaları klasörsüz seçilince (1.2.1) | Açık uyarı, model yine okunur | Uyarı çıktı, model okundu | ✓ |
| Canlı sitede `#belgele` ve güvenlik başlıkları | Açılır, başlıklar gelir | **[yayından sonra]** | — |

### Windows testinden ders (1.2.1)

- **İki ekran aynı kelimeyi farklı sayıyordu.** Temizle "görsel"i rapordaki kapsayıcı olarak (`rep.visuals++`, her `visual.json` için) sayıyor, Belgele soyağacındaki görselleri (modelden alan kullananlar). İkisi de doğru ama kullanıcı yan yana görünce "hangisi?" der. Çözüm sayıyı değiştirmek değil, farkı adlandırmak: `docHead()` toplamdan farkı "metin kutusu, resim ya da şekil" diye yazar.
- **Anahtar seçimi gizli bir hataydı.** `visualKey` görseli "rapor + sayfa + tür + başlık" ile tanıyordu; başlıksız iki kart aynı anahtarı alıp birleşiyordu. Test verisinde her görselin başlığı olduğu için hiçbir test yakalamadı. Doğrusu, rapordaki benzersiz adı (`visual.json` › `name`, eski biçimde `config.name`) kullanmak.
- **Tarayıcı dosya seçicisi klasör yolu vermez.** `<input type=file multiple>` yalnız dosya adını verir (`webkitRelativePath` boş); PBIP'in anlamı klasör yapısında olduğu için rapor eşlenemez. Böyle bir girdiyi sessizce yarım okumak yerine söylemek gerekir.

### Kullanıcı gözüyle inceleme

- **Telefonda içerik ilk ekranın altındaydı:** Mod değişince Belgele başlığı 605 px'teydi (ekran 844 px, üstte dosya yükleme alanı). Mod değişince seçim çubuğu üste kayıyor; başlık 96 px'e geldi.
- **Diyagram ekran okuyucuya kapalıydı:** `role="img"` içindeki düğmeler okunmaz. Tıklanabilir diyagramda `role="group"` ve her tabloya etiket verildi.
- **Devir bir süreç, rapor değil (alan uzmanı):** Devralan kişi en çok açıklaması olmayan measure'larda takılır. "Yalnız açıklaması olmayanlar" süzgeci eklendi; hazırlayan devirden önce bunları doldurur.
- **Gizlilik:** Belge sunucu adı ve kullanıcı adı içeren dosya yolları taşır; dışa aktarma kutusuna "paylaşmadan önce göz at" notu eklendi.
- **Gerçek dosyada bulunan hata:** Aynı sütundaki iki tablo arasındaki ilişki yayı kesiliyordu; çizim alanına pay eklendi.
- **Ders:** Bu dördünü teknik testler bulmadı; görev odaklı gezinti ve gerçek dosya buldu.

### Bilinen sınırlar

- Yenileme zamanı, ağ geçidi, çalışma alanı ve rapor sahibi dosyada yoktur; belge bunları uydurmaz. Bunun yerine devir belgesinde elle doldurulacak bir **devralan kontrol listesi** var (kullanıcı onayıyla eklendi). Ağ geçidi maddesi yalnız yerel dosya ya da şirket içi sunucu kaynağı varsa çıkar.
- Yüklenmeyen ara sorgular (`#"Fact A"` gibi) adıyla bildirilir ama kaynağı bilinemez.
- 40'tan fazla ilişkili tabloda diyagram yerine ilişki listesi gösterilir.
- Açıklama kalıpları yaygın DAX'ı kapsar; `VAR/RETURN`, `RANKX`, `TREATAS` gibi formüller bilerek açıklanmaz.
- Word (.docx) çıktısı V1.1'e kaldı.

### Mülakat soruları

**"Kaynağı M kodundan nasıl buluyorsun, kodu çalıştırıyor musun?"** Hayır, çalıştırmıyorum; metin olarak okuyorum. Önce yorumları atıp metinleri maskeliyorum, sonra bilinen bağlayıcı çağrılarını arıyorum ve argümanlarını parantez derinliğine göre ayırıyorum. Argüman bir parametreyse değerini parametre sorgusundan alıyorum. Tanımadığım bağlayıcıyı tahmin etmiyorum, adıyla bildiriyorum.

**"Otomatik açıklama yanlış bir şey söylerse?"** Tasarım gereği, emin olmadığı formülü açıklamıyor: ağaçta tek bir tanınmayan parça varsa sonuç boş kalıyor. 20 ölçülük sette 20/20 doğru, gerçek dosyalarda %77 kapsama ve 46 örneklemde sıfır yanlış. Örneklemde bir parantez kaybı bulup düzelttim; o yüzden gruplama artık testle korunuyor. Belgede de "otomatik" etiketi var.

**"Neden ayrı bir ürün yapmadın?"** İki iş aynı dosya üzerinde art arda yapılıyor ve kodun çoğu ortak. Ayrı ürün, kopya kod ve iki bakım demekti; portföyde de "proje sayısını şişirmiş" gibi okunurdu.

**"Diyagramı nasıl yerleştiriyorsun?"** İlişkilerin "çok" tarafındaki tabloları olgu sayıp ortaya koyuyorum; boyutları olgulardan uzaklığa göre sağa ve sola dağıtıyorum. Kütüphane kullanmadım çünkü sitenin CSP'si dış kaynağa izin vermiyor ve bu ölçekte basit bir yerleşim yetiyor.

**"Güvenliği nasıl sağladın?"** Dosyadaki her ad ve formül kaçışlanıyor. İndirilen HTML'de betik yok ve CSP her şeyi yasaklıyor. Adlarına `<script>` ve `onerror` konmuş bir dosyayla denedim; ne sayfada ne belgede bir şey çalıştı.

### Kendini test et

<details><summary>1. Örnek raporda "Mağaza" tablosunun kaynağı neden CSV değil SharePoint görünüyor?</summary>Sorguda `Csv.Document(Dosya)` var ama `Dosya` aynı sorgunun önceki adımı (SharePoint'ten gelen dosya). Önceki adımı okuyan bağlayıcı yeni kaynak sayılmaz.</details>

<details><summary>2. `[A]/([A]+[B])` parantezsiz açıklansaydı ne olurdu?</summary>"A bölü A artı B" diye okunur, yani (A/A)+B gibi anlaşılırdı: anlam değişir. Bu yüzden düşük öncelikli alt işlem paranteze alınıyor.</details>

<details><summary>3. Bir kaynaktan aşağı inince neden bazı sütunlar "+N sütun" diye gizleniyor?</summary>Kaynak bir tabloyu besler, tablonun bütün sütunları gelir. Görsele hiç ulaşmayan veri sütunları listeyi boğmasın diye sayı olarak gösteriliyor.</details>

<details><summary>4. PBIT'te parametre değeri neden "değer yok" görünüyor?</summary>Şablon dosyası parametre değerlerini bilerek boşaltır (`null meta [...]`); PBIX ve PBIP'te değer görünür.</details>

<details><summary>5. Tek rapor yüklüyken "bozulan bir şey yok" cümlesi doğruydu. Neden kaldırıldı?</summary>Cümle yalnız yüklenen dosya için doğruydu; okuyan ise bütün kurum için doğru sanıyordu. Doğru ama yanlış anlaşılan bilgi silme kararında tehlikelidir.</details>

### Elle yapılacak alıştırma

1. `web/js/explain.js` içinde `L.tr.agg` nesnesine `MEDIAN: c => \`${c} sütununun ortancası\`` ekle; İngilizce için `MEDIAN: c => \`the median of ${c}\``.
2. `tests/explain.test.mjs`'e bir satır ekle: `assert.equal(explainDax('MEDIAN(Satış[Tutar])', 'tr', M), 'Satış[Tutar] sütununun ortancası.')`.
3. `cd mcp && npm test` ile çalıştır; geçmezse farkın nereden geldiğini bul.

**5 dakikalık demo akışı:**
1. Örnek raporla aç, Temizle'de 5 aday measure'ı göster (30 sn).
2. Belgele'ye geç: "Ürün Tablosu" görselinin 2 kaynaktan (SQL ve Excel) geldiğini göster (1 dk).
3. Excel kaynağına tıkla: "bu dosya değişirse 2 görsel etkilenir" (30 sn).
4. Tablolar ve ilişkiler: çift yönlü filtre uyarısını göster (1 dk).
5. Measure açıklamaları: biri modeldeki açıklama, biri formülden otomatik (1 dk).
6. Devir belgesini indir, yazdırma önizlemesini aç (1 dk).

### Kavram sözlüğü

| Terim | Sade anlamı |
|---|---|
| Ölçü (measure) | Formülle hesaplanan değer; veri değil tarif saklar |
| Bağımlılık grafiği | Kimin kimi kullandığını gösteren harita; ürün ağacı gibi |
| Kök | Kesin kullanıldığı bilinen yer: görsel, filtre, güvenlik rolü |
| Zincirleme | Yalnız kullanılmayan bir öğenin kullandığı öğe |
| Topolojik sıra | Önce kullananı, sonra kullanılanı silme sırası; kolinin üstündekini önce almak gibi |
| PBIP, TMDL, PBIR | Power BI dosyasının klasör ve metin hâli; değişiklik satır satır görülür |
| Tabular Editor | Modeli betikle değiştiren ayrı bir program |
| MCP | Claude'un bu aracı kullanmasını sağlayan bağlantı biçimi |

### Değişiklik günlüğü

- **2 Ocak 2027 · 1.13.0:** Açık modelden sütun ve tablo silme, silmeden önce sayı karşılaştırma, görselde kullanılan ölçünün adı.
  - **Neden önce deniyor?** Kullanıcı gereksizi bulmakta değil, silmekte çekiniyor. `Remove-Tried` motorda işlem (transaction) açar, siler, aynı oturumda görsellerin sorgularını çalıştırır ve silinmemiş hâlle karşılaştırır. Fark yoksa kesinleşir, varsa geri alınır. Sorgular raporun kayıtlı süzgeçleriyle çalışır (`web/js/suzgec.js`: görsel, sayfa, rapor ve dilimleyici seçimi DAX'a çevrilir; çevrilemeyen sayılıp ekranda yazılır, sorgu çalışmazsa süzgeçsizi denenir). Süzgeçsiz karşılaştırma yetmezdi: yalnız süzgeçte kullanılan bir sütun silinse toplam aynı kalır ama görsel bozulurdu. Silmeden önce `Backup-File` rapor dosyasını kopyalar; kopya alınamazsa silme başlamaz. `web/js/ozet.js` bitince tek sayfalık özet üretir. Emin olmayan için ara yol vardır: öğe gizlenir ve `MeasureSieve_Bekliyor` notu (gün, önceki görünürlük) modelin içine yazılır; not raporla birlikte kaydedildiği için başka bilgisayarda da görünür. PBIP'te `Read-Siblings` aynı modele bağlı öteki raporları bulur; yalnız açık rapora bakılsaydı onların kullandığı ölçü gereksiz görünürdü. Gerçek Desktop'ta ölçüldü: geri alınan işlemde sütunun verisi eksiksiz durur.
  - **Ağır raporların gösterdiği iki hata.** Silinen sütun kullanılmayan bir hiyerarşinin düzeyiyse motor silmeyi reddediyordu; düzey (boşalırsa hiyerarşi) artık birlikte gider. Tablo silerken bütün modeli yeniden hesaplatmak `RANDBETWEEN` kullanan tabloları değiştiriyor, silme boşuna iptal ediliyordu; yeniden hesap yalnız ilişki gidince istenir.
  - **Onay ekranı neden iki türlü?** Her silmede aynı uyarı çıkarsa okunmaz. Yalnız ölçüde kısa; veri taşıyan silmede kırmızı, silinecekler adıyla, geri dönüş yolu ve yedek kutusuyla. Başka raporların görülemediği de burada yazar: sayı karşılaştırması yalnız açık raporu korur.
  - **Neden sütun silmede "geri al" yok?** Kesinleşmiş silmeden sonra sütunun tanımı geri eklenebilir ama verisi boş gelir (104 satırda 9 farklı değer 1'e indi). Veri ancak kaynaktan yenilenince döner; kaynağa ulaşılamıyorsa dönmez. Çalışmayan bir düğme koymak yerine sınır onay ekranında yazar.
  - **Neden sorguya adım da yazılıyor?** Sütun Power Query'den gelir. Yalnız modelden silinirse sorgu onu üretmeyi sürdürür. `removeColumnsStep` son adımdan sonra `Table.RemoveColumns` ekler.
  - **Kendiliğinden değişen sonuç.** Rastgele sayı ya da şimdiki zaman kullanan sorgu her koşuda farklıdır. Fark çıkınca silinmemiş model bir kez daha sorulur; orada da değiştiyse fark silmeden sayılmaz.
  - **Ad neden dosyada değişiyor?** Açık Desktop'ta dışarıdan değişen ad görsellere taşınmaz. `web/js/ad-degistir.js` model ve rapor dosyalarını birlikte değiştirir, kopyayı baştan okuyup her öğenin kullanım sayısını karşılaştırır. 261 açık projede 703 denemenin 698'i temizdi; kalan 5'inde doğrulama farkı yakaladı ve kopya verilmedi. Kopya gerçek Desktop'ta da açılır: bilerek kırılan kopyada "Something's wrong with one or more fields" uyarısı çıkar, yeni adlı kopyada çıkmaz (`ad-degistir.ps1`).
- **2 Ocak 2027 · 1.12.0:** Adım adım sınama Power BI Desktop penceresinde açık raporda çalışır.
  - **Nasıl?** Sayfa (`web/js/app.js` → `ask`) sorguyu pencere betiğine yollar, betik (`desktop-dugmesi/measure-sieve.ps1` → `Invoke-Dax`) Desktop'ın kendi motorunda çalıştırıp satırları geri verir. Sorgular sırayla gider; betik aynı anda tek iş yapar.
  - **Neden yalnız EVALUATE?** Pencere modeli değiştirebilen bir bağlantıya sahip. Sorgu kapısından yalnız okuma geçsin diye metnin başı denetlenir; rol ve kullanıcı adı bağlantı metnine girdiği için `;` ve `=` taşıyan ad reddedilir.
  - **Hücre.** Görselin kendi sorgusu (`SUMMARIZECOLUMNS`) çalışır, sonra tek satıra süzülür. `CALCULATETABLE` ile taklit denendi: ALLSELECTED ve yıl başından beri hesaplarında beş ölçü başka sayı verdi. Boşalan adım bir ölçüyse onun adımlarına inilir; "ilk nerede boşaldı" sorusunun cevabı böyle derinden gelir.
  - **Süre neye denk?** Yalnız sorgu süresi: önbellek boşaltılır, motorun cevabı ölçülür. Çizim ve görsel süzgeci yoktur; sıralama için doğru, kullanıcının beklediği süre için değil.
  - **Bir adım çalışmazsa.** Bütün adımlar tek sorgudadır; motor birinin hatasında hepsini bırakır. `runStepQuery` o zaman adımları tek tek dener, çalışmayanı nedeniyle yazar, kalanını gösterir. Ölçü sınamalarında `runTestQuery` aynısını yapar.
  - **Büyük modelde sınama.** `.github/workflows/buyuk-model.yml` beş açık modeli (38–235 tablo) 8,5–10,3 milyon üretilmiş satırla gerçek motorda dener. Küçük modellerin göstermediği iki hatayı buldu; düzeltmeden sonra 1.556 ölçüde 13.018 adım ve 1.395 hücre hatasız. Satırlar üretilmiştir; gerçek verinin dağılımını taklit etmez.
  - **Ders.** 1.11.0'da okunmayan yazı için "öteki aracın 2.082 görselinden 1.846'sı" yazıldı. 761'i üzerinde yazı olmayan düğmeydi: iki araç aynı yanlışı yapınca örtüşme başarı gibi görünür. Karşılaştırmadan önce öteki aracın bulgusu da doğru mu diye bakılır.
- **2 Ocak 2027 · 1.11.0:** İş hatası kuralları (`web/js/is-hatasi.js`, 20 kural). Formül çalışır ama sayı yanlıştır.
  - **Nasıl bulundu?** Önce sınav yazıldı, sonra kural: gerçek modellere hata yerleştiren araç (`tools/hata-kaliplari.mjs`) bizim okuyucumuzu bilerek kullanmaz. Kullansaydı, yanlış okuduğumuz yerde sınav da aynı yanlışı yapardı.
  - **Çelişki nasıl anlaşılıyor?** Koşul, ayraç ve virgüle göre parçalara ayrılır; aynı sol taraf için sabitler karşılaştırılır. `x > 5 && x < 3` gibi aralıkların kesişimi boşsa koşul hiç sağlanmaz.
  - **Kanıt ilkesi.** "Kopya dal başka seçeneğin sonucunu veriyor" kuralı ancak öteki dallarda seçenek adı ölçü adında geçiyorsa ve kastedilen ölçü modelde varsa konuşur. Yoksa aynı ölçüyü iki adla göstermek (Ciro, Hasılat) uyarı olurdu.
  - **Zor girdi dersi.** 3.000 iç içe ayraçta tarama dakikalarca sürdü: iç parça hem kendi başına hem dıştakinin içinde işleniyordu. Her parça artık bir kez işlenir; test süre sınırıyla kalıcı.
  - **Öteki araçların sahası.** Kendi seçtiğimiz kalıplarda %92 alınca bir de onların test dosyalarında koşuldu: 51 örnekten yalnız 16'sı bulundu. Kaçanlardan 10 kural daha çıktı (`web/js/formul-riski.js`). Ders: kendi sınavını kendin yazarsan iyi görünürsün; başkasının örneği eksikleri gösterir.
  - **Bölme kuralı neden yeniden yazıldı?** "Payda sınandı mı" sorusu yere bağlıdır: `IF ( x > 0, 1, a / x )` yanlış daldadır, `CALCULATE` içindeki ölçü dışarıda sınanan değer değildir. Artık her dalın bildiği koşullar taşınır.
  - **Hata ayıklayıcı nasıl kuruldu?** (`web/js/sorgu-uret.js`) Ölçünün ara değeri dışarıdan okunamaz; onun yerine her parça için `DEFINE MEASURE` ile yalnız o sorguda yaşayan bir ölçü yazılır. VAR bölümü aynen durur, yalnız RETURN değişir. CALCULATE'te her süzgeç sırayla çıkarılır: hangisi çıkınca değer geliyorsa boşluğu o yapıyordur. Alternatif, modele bağlanan bir ayıklayıcıydı; tarayıcıda çalışan, model değiştirmeyen araca uymazdı.
  - **Sorgu doğru mu, nasıl bilindi?** CI'daki gerçek Power BI Desktop'ta sekiz ağır raporun ölçülerinde sorgular çalıştırılır (`desktop-dugmesi/test/adimlar.mjs`): adımlı sorgunun sonucu ölçünün tek başına sonucuyla aynı, pay bölü payda sonuca eşit, aynı formül kendisiyle farksız olmalı. İlk koşuda birim testlerin göremediği üç hata çıktı: satır okurken çöken ölçü bütün sonucu bozuyordu, girinti çok satırlı metnin içine giriyordu, büyük sayıda izin verilen fark 28 bin liraydı.
  - **Okunmayan yazı.** (`web/js/okunurluk.js`) Renk üç yerde yazılabilir: görsel, kuruluş teması, ana tema. Zemin de saydamlıkla alttakine karışır. Zemin kesin değilse susulur. İlk sürüm gerçek raporlarda 352 görseli yalnız başına gösteriyordu; öteki araçla tek tek karşılaştırınca boş alt başlık ve bilinmeyen yazı boyutu gibi yersizler ayıklandı.
  - **Ekran.** Bulgunun yanındaki "Formül" düğmesi ölçüyü açar, hatalı yer boyalıdır (`proofHtml`). Büyük modelde arama ve konu özeti. Kurallar sayfası testteki örneklerden üretilir (`tools/kural-sayfasi.mjs`).
- **1 Ocak 2027 · 1.10.1:** Ortak model dosyası (raporunda veri gösteren görsel yok) rapor yok sayılır. Önceden MCP bütün ölçüleri silinmiş bir kopya yazabiliyordu.
- **1 Ocak 2027 · 1.10.0:** Rakiplerin kendi cevaplarıyla sınama. Tabular Editor'ın 9 modelde verdiği 911 bulgudan 894'ü aynıydı, 3'ü fazlaydı; şimdi 896 aynı, fazla yok. Perspektif ve çeviri dosyaları (`YAN_TMDL`) okunmadığı için hazır kural sessizce temiz görünüyordu. Rapor sınırları (`gorselSinir`, `sayfaBilgi`) PBI Inspector'ın eşikleriyle eklendi; tercih oldukları için düzen başlığında. Ders: "kural çalıştı, bulgu yok" ile "kuralın baktığı dosya okunmadı" ayrı şeydir.
- **1 Ocak 2027 · 1.9.0:** Ekip ayarları (`web/js/settings.js`) ve rapor bağlantıları denetleniyor (`web/js/core.js` → `navProblems`, `pinnedYear`; `web/js/health.js`).
  - **Neden kabul edilen bulgu silinmiyor da ayrı listede duruyor?** Sessizce kaybolan uyarı bir süre sonra kimsenin bilmediği bir risk olur. Neden, tarih ve "karşılığı kalmadı" notu listeyi canlı tutar.
  - **Neden karar tarayıcıda saklanmıyor?** Ölçü adları şirketin bilgisidir ve sayfa "hiçbir şey saklanmaz" der. Karar dosyada durursa ekip ve GitHub da aynı kararı görür.
  - **Hazır kural dosyası nasıl çalışıyor?** (`web/js/bpa.js`) Dosyadaki ifade bir sorgu dilidir. Çalıştırmak yerine sözcüklere ayrılır, ağaca çevrilir ve ağaç modelin nesneleri üzerinde yürütülür. Yalnız listedeki özellik ve işlevler vardır; başkasının dosyası sayfada kod çalıştıramaz. "Her ölçüyü her ölçüyle karşılaştır" kuralı eşitlik varsa dizinle aranır, yoksa büyük modelde dakikalar sürerdi.
  - **Neden özel kural kod değil, koşul?** Başkasının projesindeki kod sayfada çalışmamalı. Yavaşlatabilecek kalıplar (iç içe yineleme) da kabul edilmez.
  - **Neden "silinmiş" demeden önce raporun tamamı aranıyor?** Okunamayan bir sayfa dosyası varsa hedef orada olabilir; o durumda düğme ve yer imi için "yok" denmez.
  - **Neden dilimleyicideki yıl sayılmıyor?** Onu okuyucu değiştirir. Süzgeç bölmesindeki yıl ise çoğu raporda gizlidir ve kimse fark etmeden eski kalır.
  - **Komut satırı neden takılıyordu?** Her bulgu için bütün dosyanın bütün satırları yeniden aranıyordu: 3.000 ölçü × 500.000 satır. Başlıklar artık bir kez okunup dizine yazılıyor.
- **1 Ocak 2027 · 1.8.0:** Düzenle sekmesi (`web/js/edit.js` plan çıkarır, `desktop-dugmesi/measure-sieve.ps1` → `Update-Model` uygular).
  - **Neden görselde kullanılan ölçünün adı değişmiyor?** Ad değişikliğini Power BI'ın kendi ekranı görsellere taşır; dışarıdan modele yazılan ad taşınmaz ve görsel kırılır. Bu yüzden iş yapılmaz, neden yazılır.
  - **Neden önce plan, sonra uygulama?** Ekrandaki liste ile gönderilen liste aynı işlevden (`pendingEdits`) gelir; kullanıcı ne gördüyse o yapılır.
  - **Sınamanın bulduğu:** 1.501 gerçek modelde ad değişip model yeniden çözümlenince, kendi dinamik biçiminde ya da KPI hedefinde adı geçen ölçüde biçimin bozulduğu görüldü; bu ölçülerin adı artık buradan değişmiyor.
- **28 Aralık 2026 · 1.5.0:** Okunmayan model yerleri okunuyor; tam okunamayan modelde ve raporda aday, betik, kopya yok; silme betiği kalan formülü bozmuyor; sürekli kontrol (670 model); uygulama olarak yükleme ve internetsiz çalışma.
- **24 Aralık 2026 · 1.4.4:** Tek raporla silme sorusu; aynı formül gruplarının ilk 5'i. Belge `PROJE_REHBERI.md` adından `PROJE.md`'ye geçti; bakış tablosu, veri modeli, değişiklik haritası, sorun giderme ve sözlük eklendi.

- **22 Aralık 2026 · ortak çatı:** Rapor tarihi cihazın gününe göre (ortak tarih parçası): gece 00.00–03.00 arası bir önceki gün yazılıyordu.

- **28 Kasım 2026 · 1.2.1:** Windows testi bulguları: görsel sayısı iki ekranda tutarlı (metin kutusu farkı söyleniyor, gruplar sayılmıyor), aynı başlıklı görseller ayrı, yerel SQL sunucusu ("."), klasörsüz seçilen PBIP için uyarı.

- **26 Kasım 2026 · 1.2.0 (ek):** Devir belgesine devralan kontrol listesi.
- **26 Kasım 2026 · 1.2.0:** Belgele modu; okuyucuya M, ilişki ayrıntısı ve açıklamalar; `soyagaci` ve `devir_belgesi` MCP araçları; kullanıcı gözüyle inceleme düzeltmeleri.

## 15. Sorgu Haritası ile ortak yapı (1.3.1, Aralık 2026)

**Ne oldu?** Sorgu Haritası 0.6.0'da Power BI'ı da okumaya başladı ve kendi "kullanılmayan ölçü" hesabını yazdı. Aynı işi yapan iki kod oluştu. İkisi aynı dosyada farklı sayı verirse ikisine de güvenilmez.

**Karar.** Ürünler ayrı kaldı (Measure Sieve modeli temizler, Sorgu Haritası SQL'den rapora zinciri çizer). Power BI okuyucu ve "kullanılmıyor" kararı ortak oldu ve **kaynağı burası**:

```
measure-sieve/web/js/{pbix.js, xpress9.js, core.js}   ← tek kaynak (değişiklik burada yapılır)
        │  node tools/ortak-esitle.mjs ../measure-sieve   (Sorgu Haritası deposunda)
        ▼
sorgu-haritasi/web/js/ortak/{…} + KAYNAK.json (commit ve SHA-256)
        └─ test: kopya elle değişirse kırmızı · CI: Measure Sieve main'inden ayrışırsa uyarı
```

**Karşılaştırma ne buldu?** İki araç birbirinin bağımsız referansı oldu:
- Sorgu Haritası alt klasördeki PBIR sayfalarını okumuyordu (5 sütun yanlışlıkla "kullanılmıyor").
- Measure Sieve aynı sayfaların adını "?" gösteriyordu; MCP'de klasördeki .pbit/.pbix atlanıyordu.
- Hiyerarşi düzeyi, tablo anahtarı ve tablosuz sütun başvurusunda Measure Sieve haklıydı. Bu yüzden karar motoru da ortak yapıldı, Sorgu Haritası kendi hesabını bıraktı.

**Ders.** "Aynı işi yapan iki araç" bir risk gibi görünür ama karşılaştırılınca iki yönlü bir test olur. Farkı bulunca kimin haklı olduğuna dosyanın kendisine bakarak karar verilir, sonra tek kaynağa geçilir.
