# Sürüm notları

## Sıradaki sürüm (yayımlanmadı)

- **Düzeltme (yanlış "kullanılmıyor"): modelin okunmayan dört yeri artık okunuyor.** Tablonun varsayılan ayrıntı satırları ifadesi (`defaultDetailRowsDefinition`; TMDL, model.bim ve PBIX), bölümün veri kapsamı ifadesi (`dataCoverageDefinition`), `relationships.tmdl` dışındaki dosyada tanımlı ilişki (model.tmdl ya da `relationships/<kimlik>.tmdl`) ve Tabular Editor'ın "nesne başına dosya" TMDL düzeni (`ref table …` ile başlayan ölçü, sütun, bölüm dosyaları; `functions/<ad>.tmdl`). Önceden yalnız buralarda geçen sütun ve ölçü "kullanılmıyor" çıkıyor, temizlenmiş kopya ayrıntı ifadesinin kullandığı ölçüyü ve hesaplanmış sütunu siliyor, kendi doğrulaması da "sorun yok" diyordu.
- **Tanınmayan parça varken silme önerisi yok.** Modelde bu aracın okumayı bilmediği bir nesne türü ya da ifade özelliği bulunursa (TMDL'de tanınmayan başlık, model.bim'de adı "expression" ya da "definition" ile biten tanınmayan alan, PBIX'te sahibi bulunamayan ifade satırı) hiçbir öğe aday olmaz, neyin tanınmadığı uyarıda yazar ve temizlenmiş kopya hiçbir şey silmez.
- **Düzeltme (yanlış "kullanılmıyor"): anlaşılmayan satır tablonun kalanını götürmez.** TMDL dosyasında girintisiz ve harfle başlamayan bir satır (çözülmemiş git çakışma işareti `<<<<<<<`, şablon yer tutucusu, alt satıra kaymış ayraç) ya da 1-3 boşlukla girintili bir satır varsa okuma sürer: o satır dosya adı ve satır numarasıyla bildirilir, tablonun sonraki ölçü ve sütunları okunur. Böyle bir satır, boş ya da yarıda kesilmiş (kapanmamış çit, açık parantez ya da satır sonuyla bitmeyen) bir dosya ya da yeri kaymış bir ölçü, sütun, bölüm varken model "tam okunamadı" sayılır: hiçbir öğe aday olmaz, temizlenmiş kopya hiçbir şey silmez. Yalnız CR satır sonlu dosyalar da okunur (LF ve CRLF gibi) ve kopyası aynı satır sonuyla yazılır.
- **Düzeltme (yanlış "kullanılmıyor"): başlığı silinmiş ya da kaymış ilişki.** `relationships.tmdl` içinde bir ilişkinin başlığı eksikse satırları önceki ilişkinin üstüne yazılıyor, önceki ilişkinin anahtar sütunları "kullanılmıyor" çıkıyordu. Bir nesnede ikinci kez yazılan ayar artık bildirilir ve aday çıkmaz. Rolle aynı dosyada duran tablo da artık okunur.
- **Model ya da rapor tam okunamadıysa silme önerilmez.** Ekranın başlığı "0 tanesi kullanılmıyor" yerine bunu söyler; altındaki tek satır yeri, nedeni ve ne yapılacağını yazar. Bu durumda "bozulan bir şey yok" yazmaz, Tabular Editor betiği, Power Query adımı ve silme listesi verilmez (MCP `silme_plani` da aynı).
- **Düzeltme (yanlış "kullanılmıyor"): tümden okunamayan rapor.** Modele bağlı raporlardan biri açılamıyorsa (yarıda kesilmiş report.json, bozuk PBIX) o modelde aday, betik ve temizlenmiş kopya verilmez; dosya listede "×" ile çıkarılabilir. Önceden not çıkıyor ama yalnız o raporda kullanılan ölçü silinecekler arasında kalıyordu.
- **Düzeltme (yanlış "kullanılmıyor"): bozuk süzgeç metni.** Eski biçim report.json içindeki süzgeç, sorgu, ayar, yer imi ve detaya inme metinlerinden biri çözülemezse nerede olduğu yazılır ve hiçbir öğe aday olmaz. Önceden hiçbir uyarı çıkmıyordu.
- **Düzeltme (yanlış "kullanılmıyor"): `ref role` altındaki satır filtresi** hangi dosyada olursa olsun okunur. **Aynı adlı rapor ölçüsü** iki raporda farklı formül taşıyorsa ikisi de okunur; önceden ikincisinin kullandığı ölçü "kullanılmıyor" çıkıyordu.
- **Sağlam dosya boş yere kapanmaz (2).** Hiçbir TMDL dosyası satır sonuyla bitmeyen model artık okunur ve ölçüler için öneri verilir. Dosyaların sonu eksik olabileceği için sütun ve tablo önerilmez, elle seçilse de betiğe ve kopyaya girmez; modeli Power BI Desktop'ta yeniden kaydetmek yeter. Tek dosyada satır sonu eksikse database, rol, Direct Lake tablosu ve (sorgu listesi tamsa) ifade dosyası da tam sayılır.
- **Sağlam dosya boş yere kapanmaz.** Bütün ilişkileri kaldıran temizlenmiş kopya yeniden yüklenince tam okunur; son ifadesi Türkçe harfle biten ya da adında parantez geçen dosya açık ifade sayılmaz; ek açıklamayla biten tek tablolu dosya ve `ref` satırıyla biten model.tmdl satır sonuyla bitmese de tam sayılır.
- **Dağınık dosya düzeninde temizlenmiş kopya üretilmez.** Nesneler olağan dosyaların dışındaysa (nesne başına dosya, model.tmdl içinde ilişki, tek dosyada iki tablo) analiz tamdır, ama kopyadan silme yapılmaz ve nedeni söylenir; Tabular Editor betiği kullanılabilir.
- **English.** Fixed false "unused" results: the table's default detail rows expression, the partition's data coverage expression, relationships defined outside `relationships.tmdl`, and Tabular Editor's one-file-per-object TMDL layout are now read. If the model contains an object or expression the tool does not recognise, nothing is marked unused, a warning names it, and the cleaned copy removes nothing. A line the reader cannot make sense of (merge conflict marker, stray bracket, bad indentation) no longer hides the rest of the table: it is reported by file and line, and so are empty or cut-off files; CR-only line endings are read. A relationship whose header is missing or shifted is reported instead of overwriting the previous one, and a table that shares a file with a role is read. When the model or report could not be read in full, the page says so first, gives the reason in one line, and offers no removal script. The same now applies when one of the connected reports cannot be opened at all, or when a filter, query, bookmark or setting stored as text inside report.json is broken. Row filters under `ref role` are read in any file, and report measures that share a name across two reports are read separately. A model whose TMDL files all lack a final line break is no longer closed entirely: measures are suggested, columns and tables are not, until the model is saved again in Power BI Desktop.
- **Uygulama olarak yüklenir, internetsiz çalışır.** Chrome ve Edge'de adres çubuğundaki "Yükle" ile kendi penceresinde açılır; ilk açılıştan sonra internet olmadan da çalışır. Yönetici izni istemez. Power BI dosyaları önbelleğe girmez. Kurum paketinde alt klasöre kurulduğunda da aynıdır.
- **Açılış sayfası üç kullanım yoluyla başlıyor:** Dene, Kendi bilgisayarında çalıştır, Kurumda kur.
- **Düzeltme (belge):** Kurulum belgesi "telefona kurulabilir ve çevrimdışı çalışır" diyordu, ama uygulamada bu yoktu. Artık var ve her değişiklikte sınanıyor.
- **English.** Installable from the browser (Chrome, Edge) and works offline after the first visit; no administrator rights. The README now opens with three ways to use it: try it, run it on your own computer, deploy it in your organisation.
- **Düzeltme (silme betiği): betiğin silemediği öğenin kullandıkları da kalır.** Elle bir ölçü ile onu formülünde kullanan hesaplanmış tablonun (ya da alan parametresinin) sütunu birlikte seçilince betik ölçüyü siliyor, tablo bozuluyordu. Aynısı rapor ölçüsünün kullandığı ölçüde ve sıralama sütununda da vardı. Artık hiçbiri silinmez, betik nedenini yazar; görselde kullanılan hiyerarşinin düzeyi de silinmez. Yapay zekâ bağlantısında (MCP) elle seçim gerekmiyordu: silme planı tablolar istenmeden (`kapsam: measure, sutun`) hazırlanınca da olurdu.
- **English.** Fixed the removal script: when a measure and a column of the calculated table that uses it were both picked by hand, the script deleted the measure and broke the table. The MCP removal plan did the same without any hand picking when tables were left out of the scope. Items used by something the script cannot remove now stay, with the reason in the script.
- **Sürekli kontrol.** Her değişiklikte 670 örnek model hem yeni kodla hem yayındaki kodla taranır. Doğru liste ayrıca hesaplanır; kullanılan bir öğeye "kullanılmıyor" denirse değişiklik kırmızı olur (`tests/altin/BENI-OKU.md`).

## 1.4.4 · 24 Aralık 2026

- **Başka rapor var mı?** Modele bağlı tek rapor yüklüyken (ya da hiç rapor yokken) temizlik listesi bunu sorar. "Yok, bu kadar" deyince adaylar seçilir, "Rapor ekle" deyince öbür raporu da okur. Önceden adaylar baştan seçili gelir ve yeşil kutuda "bozulan bir şey yok" yazardı; başka bir raporun kullandığı ölçü bu yüzden silinebilirdi. MCP'nin silme planı da aynı uyarıyı yazar.
- **Büyük modelde liste yukarıda.** Aynı formüle sahip ölçü gruplarının ilk beşi görünür, gerisi "Tümünü göster (560)" düğmesinin altındadır.
- **English.** With only one report loaded, the cleanup list asks whether other reports use the model before it preselects anything or says nothing breaks. The first five groups of measures with the same formula are shown, the rest behind "Show all".

## 1.4.3 · 22 Aralık 2026 (kurum paketi)

- **Kurum paketi: nginx örneği düzeldi.** Örnek ayarla kurulunca tarayıcı uygulamayı açmak yerine dosyayı indiriyordu. Önceki paketi nginx'e kuranlar `types {` satırının üstüne `include /etc/nginx/mime.types;` ekleyerek de düzeltebilir.

## 1.4.2 · 20 Aralık 2026

- **MCP: her parametrenin açıklaması ve araçlar arası yönlendirme.** Açıklamasız kalan ortak parametreler açıklandı; her araç ne zaman, hangisinden önce ya da yerine kullanılacağını söylüyor. Yapay zekâ doğru aracı daha az denemeyle seçer.
- **English.** Every MCP parameter now has a description, and each tool says when to use it and which tool comes before or instead of it.

## 1.4.1 · 19 Aralık 2026

- **MCP araç açıklamaları İngilizce.** Yapay zekâ aracı açıklamaya bakarak seçer; dizinlerde (Glama) İngilizce kullanan da ne yaptığını görür. Araç adları ve yanıt dili (`dil`) değişmedi.
- **English.** MCP tool and parameter descriptions are now in English; tool names and the answer language are unchanged.

## 1.4.0 · 16 Aralık 2026 (güvenli silme)

Çok gözlü denetimde, kullanılan öğelere "kullanılmıyor gibi" denebildiği ve doğrulamanın bunu fark etmediği durumlar bulundu. İlke: emin olunmayan öğe aday olmaz; "dolaylı kullanım" ya da "kontrol et" olur ve nedeni yazılır.

**Artık kullanım sayılanlar**

- Formülde bütün olarak anılan tablo: `COUNTROWS(T)`, `TOPN(5, T)`, `ALL(T)`, `ISFILTERED(T)`. Yaşayan bir hesaplanmış tablonun formülündeki öğeler de yaşar.
- İki kullanılan tablo arasında filtreyi taşıyan ara tablolar, kaç adım olursa olsun (kar tanesi, köprü).
- Türkçe İ/i ve I/ı farkıyla yazılmış başvurular. Motorun hangi eşlemeyi kullandığı dosyadan kesin bilinemediği için iki eşleme de kullanım sayılır.
- Raporun okunamayan bir parçası (birleştirme çakışması kalmış `visual.json`, bozuk görsel ayarı) varsa hiçbir öğe aday olmaz; uyarı okunamayan dosyayı adıyla söyler (18 Aralık ön testi).
- Hesaplama grubunun seçim ifadeleri, takvim tanımındaki sütunlar, gruplama sütunu ve alan parametresinin gizli sütunları, artımlı yenileme kuralı, dinamik M parametresinin değer sütunu, toplama tabloları.
- Power Query: başka sorgunun kaynağı olan tablo, orada birleştirilen ya da genişletilen sütun.
- Nesne güvenliği (OLS) tanımlı sütun ve tablo; PBIR telefon düzeni (`mobile.json`); bir düğmenin açtığı ya da araç ipucu olan gizli sayfa. Görseldeki hiyerarşinin öbür düzeyleri "kontrol et".

**Betik, kopya ve doğrulama**

- Betik ve kopya aynı engelleme kuralını kullanır; kalan bir şeyi bozacak satır yorum olarak yazılır.
- Kopyada silinen öğeye işaret eden perspektif, hiyerarşi ve çeviri kaydı kalmaz (PBIT ve TMDL); doğrulamaya bunu denetleyen altıncı madde eklendi.
- Doğrulama ayrı yüklenen raporları da katar, tablo başvurularını çözer, aslında da kırık olanları ayrıca yazar. Seçimin bir bölümü kaldırılamadıysa başlık bunu söyler. Sorun varsa indirme ikinci plana düşer ve hangi işaretin kaldırılacağı yazılır.
- Modelde olmayan öğeye başvuran formüller Temizle, Belgele, devir belgesi ve MCP'de görünür.
- "Aynı formül" karşılaştırması `"0 %"` ile `"0%"` ve `[a b]` ile `[ab]` farkını görür; biçimi, KPI'sı ya da detay satırı farklı ölçüler ayrı listelenir.

**Belgele ve dışa aktarma**

- Parola ve anahtara benzeyen değerler (bağlantı dizesi, adres, webhook adresi, parametre, M kodu, DAX formülü ve yorumu, rol filtresi, açıklama) ekranda, devir belgesinde, Excel kopyasında ve MCP çıktısında *** ile gizlenir. `AppKey`, `SubscriptionKey`, `Anahtar` gibi adlar tanınır; `CustomerKey`, `DateKey`, `KeyAccount`, `Anahtar Müşteri` okunur kalır. Kural ada ve biçime bakan bir tahmindir: belge paylaşılmadan önce gözden geçirilmeli. Betik ve temizlenmiş kopya maskelenmez; betikte gizliye benzeyen bir değer varsa uyarı çıkar.
- Kaynaklar: parametre ve adımla kurulan konumlar, `RelativePath`, Fabric Warehouse ve Lakehouse, SAP HANA, DirectLake, eski tarz veri kaynağı, tarih parametreleri okunur; birleştirilen sorgunun kaynağı soyağacına girer. Web adresi "Dosya" yerine "Web / API".
- Soyağacı ölçünün durduğu tabloyu değil kullandığını izler. Ölçü açıklamaları ve devir belgesi her ölçünün durumunu ve "… üzerinden" yolunu yazar; OLS roller bölümünde.
- Excel kopyası formülün tırnağını ve satır sonunu korur.
- Devir belgesine bütün sütunlar (tür, durum, açıklama) ile hesaplanmış sütun, hesaplanmış tablo ve hesaplama grubu formülleri eklendi. KPI hedefi, KPI durumu ve dinamik biçim ifadesi ölçünün yanında yazar.
- İlişki çizgileri kutuların arkasından geçmez, aynı iki tablonun ilişkileri yan yana çizilir. 40'tan fazla ilişkili tabloda ilişki listesi gerçekten gelir; küçük modelde de açılır liste olarak durur.
- Alanı modelde olmayan görsel artık metin kutusu sayılmaz: sayfa listesinde eksik alanıyla görünür. Sayfalar raporun kendi sırasındadır.
- `SWITCH(TRUE(), …)` açıklaması koşulları ve sonuçları yazar; koşullardan biri okunamıyorsa ölçü "açıklanamadı" sayılır. Adında "Return" geçen sütunu kullanan ölçü açıklanır. `COUNT` açıklamasındaki "sayısal" sözü yanlıştı, kalktı.
- İlişkisiz tablolar tek satırda toplanır, kullanılmayanlar ayrı yazılır. Otomatik tarih tablosu varsa belgede söylenir. Raporda tanımlı ölçüler modeldekilerden ayrı sayılır.

**Ekran**

- Model seçici Belgele'de de görünür; iki model yüklüyken devir belgesi yalnız belgelenen modelin dosyasını anar. Yüklenen dosya tek başına çıkarılabilir; aynı dosya ikinci kez eklenmez.
- Arama İ, I, ı ve i ayırmaz: "SATIŞ" yazınca "Satış" bulunur. "Adayları seç" arama ya da süzgeç açıkken yalnız listede duranları seçer. "Seçimi temizle" bütün sekmeleri boşalttığı için adı "Tüm seçimi kaldır" oldu.
- Tablolar sekmesindeki "n/m öğesi kullanılıyor" sayısı Ölçüler ve Sütunlar sekmeleriyle aynıdır.
- Klavye: elek haritası tek duraktır, kareler arasında ok tuşlarıyla gezilir; sekmelerde ok tuşları çalışır; süzgeç ve soyağacında odak kaybolmaz. Telefonda uzun formül sayfayı genişletmez, seçim varken temizlik listesine giden bir düğme üstte durur.
- Raporda kullanılıp modelde olmayan alan uyarısı üste taşındı, sayfa ve görsel adını söyler. Tablosu olmayan model "modelde tablo yok" der.
- İngilizce metinlerde tekil ve çoğul ayrılır.

**Yükleme**

- Sonuç son yüklenen dosyaya geçer. Kendi modeli okunamayan PBIX başka modele bağlanmaz. `model.bim` + `report.json` birlikte seçilince gereksiz uyarı çıkmaz. Adı farklı eski biçim rapor içeriğinden tanınır, okunmayan `.json` adıyla söylenir. Yarıda kesilmiş `model.bim` "model yok" değil "yarıda bitiyor" der.

Takvim, toplama ve seçim ifadesi kayıtlarının PBIX içindeki (sıkıştırılmış model) okunuşu gerçek bir dosyada denenmedi; PBIT, `.bim` ve TMDL okuyucuları testlidir. Çekirdek değiştiği için Sorgu Haritası'ndaki ortak kopya yeniden eşitlenmelidir.

## 1.3.2 · 8 Aralık 2026 (ortak sözlük)

- **"Ölçü".** Türkçe arayüzde "measure" yerine Power BI'ın Türkçe arayüzündeki terim "ölçü" kullanılıyor. Aynı okuyucuyu kullanan Sorgu Haritası ve Kesit Power BI zaten "ölçü" diyordu; iki araç arasında geçen kullanıcı aynı şeye iki ad görüyordu. Arama motoru açıklamasında "ölçü (measure)" birlikte geçer. İngilizce arayüz değişmedi; ürün adı Measure Sieve olarak kalır.
- **"Kaynak kod".** Depo bağlantısı bütün portföyde aynı adla görünür (ysfdurak.com `docs/ORTAK_ARAYUZ.md`).

## 1.3.1 · 2 Aralık 2026 (Sorgu Haritası ile ortak yapı)

Measure Sieve'in Power BI okuyucusu ve "kullanılmıyor" kararı artık Sorgu Haritası'nda da kullanılıyor. Tek kaynak burası; Sorgu Haritası kopyayı `tools/ortak-esitle.mjs` ile alıyor ve kopya elle değişirse testi kırmızı yanıyor. İki aracı aynı dosyalarda karşılaştırırken bulunanlar:

- **Alt klasördeki PBIR sayfası.** Power BI bazı sayfaları `pages/<sayfa>/<alt sayfa>/` altına koyuyor. Görseller okunuyordu ama sayfa adı "?" görünüyordu; artık adıyla görünüyor.
- **Claude bağlantısında (MCP) klasör.** İçinde .pbit ya da .pbix olan bir klasör verilince bu dosyalar atlanıyor ve hata vermeden boş sonuç dönüyordu. Artık her biri ayrıca okunuyor.
- **Kardeş araca bağlantı.** Belgele → Kaynaklar sekmesinde veritabanı kaynağı varsa Sorgu Haritası'na bağlantı görünür: SQL tarafındaki soy (yordam, görünüm, dbt) oradadır. Sorgu Haritası da kullanılmayan listesinin yanında "Measure Sieve'de temizle" bağlantısı veriyor.
- **`readPbirTexts`.** PBIR okuyucusunun metin alan eşzamanlı çekirdeği (davranış aynı). Sorgu Haritası taramasını eşzamanlı yaptığı için gerekti.

## 1.3.0 · 30 Kasım 2026 (güvenlik rolü denetimi)

Güncellik Radarı: Tabular Editor 3 v28 (Kasım 2026) Best Practice Analyzer'a güvenlik kuralları ekledi. Measure Sieve aynı soruyu "temizlik" gözüyle soruyor: **bu rol gerçekten bir şeyi kısıtlıyor mu?**

- **Boş rol:** ne satır filtresi (RLS) ne nesne güvenliği (OLS) var; üyesi bütün veriyi görür.
- **Her zaman doğru filtre:** `TRUE()`, `1=1` gibi; satır süzmez.
- **İlişkisiz tabloya filtre:** filtre ilişkiler üzerinden yayılır; ilişkisi olmayan tablodaki filtre olgu tablosunu süzmez.
- **Read dışı izin:** Power BI rollerinde yalnız Read beklenir.
- Bulgular üstteki bildirimlerde, devir belgesinin "Dikkat edilecekler" bölümünde ve MCP `modeli_tara` çıktısında görünür. PBIX, TMSL (`.bim`, PBIT) ve TMDL rol dosyaları okunur. Kullanım analizi değişmedi.
- Testler: `.bim` ve TMDL modellerinde dört kural ve temiz roller (37 test).
- Node 26 (CI).

## 1.2.1 · Kasım 2026 (Windows testi düzeltmeleri)

Gerçek bir Power BI Desktop dosyasıyla (Store Sales örneği, PBIX ve PBIP) yapılan Windows testinde bulunanlar:

- **Görsel sayısı iki ekranda farklıydı** (Temizle 14, Belgele 13). Temizle rapordaki bütün görselleri sayar, Belgele modelden veri kullananları. Belgele artık farkı söylüyor: "13 görsel (+1 metin kutusu, resim ya da şekil)". Gruplar görsel sayılmıyor.
- **Aynı sayfada aynı tür ve başlıktaki görseller birleşiyordu** (ör. başlıksız iki kart tek görsel sayılırdı). Görseller artık rapordaki adlarıyla ayrılıyor.
- **SQL Server kaynağı "." diye görünüyordu.** ".", "(local)", "localhost" artık "bu bilgisayardaki yerel sunucu" diye açıklanıyor.
- **PBIP dosyaları "Dosya seç" ile tek tek seçilince** rapor sessizce kayboluyordu ("Rapor bulunamadı"). Artık ne olduğunu ve ne yapılacağını (klasör seç ya da ZIP'le) söyleyen bir uyarı çıkıyor; yüklenen ad da ".platform" yerine `.pbip` dosyasının adı.

## 1.2.0 · Kasım 2026 (Belgele modu)

- Yeni **Belgele** modu: Temizle'nin yanında. Aynı dosya, ikinci soru: "bu model ne yapıyor?"
- **Veri soyağacı:** kaynak → Power Query sorgusu → tablo → measure/sütun → görsel, iki yönde. Kaynaklar M kodundan kural tabanlı okunur (Excel, CSV, SQL, SharePoint, web, klasör, elle girilen veri ve 15+ bağlayıcı); kod çalıştırılmaz, tanınmayan bağlayıcı tahmin edilmez.
- Okuyucular artık Power Query bölümlerini, paylaşılan sorguları ve parametreleri, ilişki kardinalitesi ve filtre yönünü, nesne açıklamalarını da okuyor (PBIX, TMSL, TMDL). Aynı rapor 5 biçimde bayt bayt aynı M kodunu veriyor.
- **İlişki diyagramı** ve uyarılar: çift yönlü, çoka çok, pasif, bire bir ilişki; ilişkisiz tablo.
- **Measure açıklamaları:** modeldeki açıklama önce; yoksa formülden kural tabanlı TR/EN cümle. 20 ölçülük doğruluk seti 20/20; gerçek 733 measure'ın %77'si açıklanıyor, 46 örneklemde yanlış açıklama yok.
- **Devir belgesi:** Markdown ve yazdırılabilir HTML; betiksiz, sıkı CSP. Dosyada olmayan bilgiler (kaynak erişimi, yenileme zamanı, ağ geçidi, çalışma alanı, sahip, rol atamaları) için elle doldurulacak **devralan kontrol listesi**; hiçbiri tahmin edilmez.
- MCP: `soyagaci` ve `devir_belgesi` araçları.
- Temizle ↔ Belgele iki yönlü geçiş; `#belgele` bağlantısıyla doğrudan açılış.
- Güvenlik: tüm adlar kaçışlanıyor; kötü niyetli adlarla XSS denemesi sayfada ve indirilen belgede sonuçsuz. Portföy güvenlik taraması temiz.

## 1.1.5 · Kasım 2026 (Windows test turu 2)

- Tabular Editor betiği artık, silinmeyecek bir öğenin kullandığı öğeyi silmiyor; o satır açıklamasıyla yorum olarak kalıyor. Gerçek Desktop'ta bulundu: silinmeyen bir hesaplanmış tablo bozuluyordu.
- Power Query adımı, sütunun Power Query'deki adını (sourceColumn) kullanıyor; hesaplanmış tablo sütunları adıma girmiyor.
- `.ps1` dosyaları BOM'lu UTF-8: Windows PowerShell 5.1'de Türkçe iletiler bozulmuyor.
- Yeni test araçları: `desktop-e2e-ek.mjs` (Desktop'ın kaydettiği gerçek PBIP/PBIT, MCP, negatif test) ve `desktop-e2e-te.mjs` (Tabular Editor 2).

## 1.1.4 · Kasım 2026 (ilk Windows testi)

- Windows'ta `npm test` ve Desktop uçtan uca testi, `import()` mutlak yolu kabul etmediği için duruyordu; yollar file:// URL'ye çevrildi.
- Gerçek Power BI Desktop'ta (2.159, Microsoft Store) otomatik test: 10/10 adım geçti. PBIX measure listesi Desktop ile aynı, silme sonrası rakamlar aynı, temizlenmiş PBIP kopyaları Desktop'ta açılıyor.
- Canlı sitede güvenlik başlıkları, 404 ve İngilizce sürüm doğrulandı.

## 1.1.3 · Kasım 2026 (güvenlik temeli)

- Yazı tipleri depoda (Google Fonts kaldırıldı); sayfa hiçbir dış adrese istek atmıyor.
- Sıkı içerik güvenlik politikası (satır içi stil dahil yok), HSTS, X-Frame-Options, COOP, Permissions-Policy.
- Dosya okumada boyut sınırları: zip girdileri açılırken sayılır; PBIX parça ve SQLite kayıt boyutları denetlenir.
- Excel'e kopyalamada formül enjeksiyonuna karşı koruma; HTML özniteliklerine giden her değer kaçışlanıyor.
- Gizlilik notu, dependabot, GitHub Actions testi (izin: yalnız okuma), zod güvenlik güncellemesi (4.6.7).
- Portföy güvenlik taraması temiz; tarayıcı kaydı zehirleme testi: tetiklenen yok.

## 1.1.2 · Kasım 2026

- Otomatik Desktop testi (`tools/desktop-e2e.mjs`, `npm run desktop-test`): örnekleri indirir, Desktop'ı kendisi açar, PBIX okuyucuyu Desktop'ın gördüğü measure listesiyle karşılaştırır, değerleri ölçer, aday measure'ları bellekteki modelden silip rakamları karşılaştırır, temizlenmiş PBIP kopyalarını açar; rapor yazar.
- `tools/desktop-e2e-kur.ps1`: testi bir sonraki oturum açılışında bir kez çalışacak şekilde kurar.

## 1.1.1 · Kasım 2026 (Desktop testi öncesi)

- Desktop köprüsü: veri UTF-8 geçici dosyalarla taşınıyor (Türkçe karakterler bozulmaz); ADOMD istemcisi çalışan Desktop'ın klasöründen de bulunuyor; sınıf adı DLL içinden okunuyor; eski Desktop sürümlerinde tek açık pencere otomatik seçiliyor.
- Temizlenmiş kopya: veri önbelleği (cache.abf) korunuyor; Q&A dil verisi ve model diyagramı temizleniyor; PBIT'te SecurityBindings çıkarılıyor.
- claude.ai sayfasında kopya indirme çalışıyor (PBIT, ZIP içinde iner).
- `npm run web` ile yerel sunucu; Desktop test planı (docs/DESKTOP_TEST_PLANI.md).

## 1.1.0 · Kasım 2026

- Ad değişti: **Ölçü Eleği → Measure Sieve** (Power BI'da kullanılan terim; adres measure-sieve.ysfdurak.com). Türkçe arayüzde de "measure" kullanılıyor.
- **PBIX modeli tam okunuyor:** Xpress9 çözücüsü, ABF içindekiler ve SQLite okuyucu tarayıcıda; PBIT almaya gerek yok. 17 gerçek PBIX'te pbixray ile birebir aynı sonuç.
- **Temizlenmiş kopya:** PBIT, PBIP (TMDL/TMSL) ve model.bim için seçilen measure, hesaplanmış sütun ve hesaplanmış tabloları çıkarılmış yeni dosya. Güvenle kaldırılamayanlar gerekçesiyle listelenir.
- **Yapısal doğrulama:** Kopya yeniden taranıp aslıyla beş noktada karşılaştırılır.
- **Sayısal doğrulama (MCP, Windows):** açık Power BI Desktop'ta görsel değerlerini önce/sonra hesaplatıp karşılaştırma (`degerleri_olc`, `degerleri_karsilastir`).
- MCP'ye yeni araçlar: `temiz_kopya_olustur`, `desktop_listele`, `degerleri_olc`, `degerleri_karsilastir`.
- İndirilen dosya adlarında Türkçe karakter kullanılmıyor.

## 1.0.0 · Kasım 2026

İlk yayın (Ölçü Eleği adıyla): measure, sütun ve tablo kullanım analizi; PBIT/PBIP okuma; silme sırası ve Tabular Editor betiği; TR/EN arayüz; salt okunur MCP sunucusu.
