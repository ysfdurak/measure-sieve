# Sürüm notları

## 1.13.0 · 2 Ocak 2027

**Fazlalığı güvenle sil: sütun ve tablo da açık rapordan silinir, silmeden önce raporun sayıları karşılaştırılır.**

- **Sütun ve tablo silme.** Power BI Desktop'taki Measure Sieve penceresi artık yalnız ölçüyü değil, kullanılmayan sütunu ve tabloyu da açık modelden siler. Veri sütununda sorguya "Kullanılmayan sütunlar çıkarıldı" adımı da yazılır; yoksa sütun bir sonraki yenilemede geri gelirdi. Silinemeyenlerin nedeni yazar: ilişki, DirectQuery, artımlı yenileme, başka sorgunun kullandığı tablo.
- **Önce dener, sonra siler.** Silme motorda geçici olarak yapılır, görsellerin sorguları önce ve sonra çalıştırılır. Bir sayı bile değişirse silinmez, nerede değiştiği yazar. Karşılaştırma görsel, sayfa ve rapor süzgeçleriyle, dilimleyicilerin kayıtlı seçimiyle yapılır; uygulanamayan süzgeç varsa kaç görselde olduğu yazar.
- **Yedeği kendisi alır.** Silmeden önce rapor dosyasının son kaydedilen hâli aynı klasöre kopyalanır; kopya alınamazsa hiçbir şey silinmez.
- **Temizlik özeti.** Silme bitince tek sayfalık özet iner: ne silindi, bellekte ne kadar yer açıldı, kaç sorgu aynı sonucu verdi, yedek nerede.
- **Önce gizle, sonra karar ver.** Emin değilsen silmek yerine gizle: öğe raporlayanların listesinden çıkar, tarihi modele yazılır. Pencere kaç gündür beklediğini gösterir; bu arada kullanılmaya başlayan olursa uyarır. Silme kararı senindir, program kendiliğinden silmez.
- **Yan klasördeki raporlar.** PBIP projesinde aynı modele bağlı öteki raporlar kendiliğinden bulunur ve birlikte okunur. Onların kullandığı hiçbir şey silinebilir görünmez, karşılaştırma onların görsellerini de kapsar.
- **Görsel süreleri de süzgeçli.** Belgele › Sayfalar'daki sorgu süreleri artık kayıtlı süzgeçlerle ölçülür.
- **Geri almanın sınırı.** Ölçü silme pencereden geri alınır. Sütun ve tabloda veri de gittiği için alınmaz; vazgeçersen Power BI'ı kaydetmeden kapatırsın. Onay ekranında yazar.
- **Görselde kullanılan ölçünün adı.** PBIP klasörü, PBIT ya da model.bim'i siteye bırak, Belgele › Düzenle: ad; formüllerde, görsellerde, filtrelerde, yer imlerinde, rollerde ve çevirilerde birlikte değişir. Sonuç yeni bir kopyadır; kopya baştan okunur, bir fark varsa verilmez. Claude ile: `olcu_adini_degistir`.
- MCP `soyagaci` boş ad verilince rastgele bir tablonun zincirini döndürmez, ad ister.
- 20.000'den fazla dosyalı klasörde komut satırı ve MCP çökmez; klasörün neden okunmadığını ve ne seçileceğini yazar.
- Power Query kaynağı `source =` satırından bir düzey içeride yazılmış modeller artık tam okunur. Microsoft'un TMDL belgesindeki örnek de böyledir; önceden "model tam okunamadı" denip kullanım sonucu bekletiliyordu.
- **English.** The Power BI Desktop window now deletes unused columns and tables too, and adds a step to the query so the column does not come back on refresh. The delete is tried first: the queries of the visuals run before and after, and if even one number changes nothing is deleted. Visual, page, report and slicer filters are applied in that comparison. The report file is backed up first, and a one-page cleanup summary can be downloaded afterwards. Not sure yet? Hide the items first: the date is noted in the model and the window shows how long they have been waiting. Other PBIP reports in the folder that use the same model are found and read by themselves. Measures can be undone from the window; columns and tables cannot, because their data goes too. A measure used in visuals can be renamed in a copy of a PBIP folder, PBIT or model.bim: formulas, visuals, filters, bookmarks, roles and translations change together and the copy is checked before you get it. Models whose Power Query source is indented one level below `source =`, as in Microsoft's TMDL documentation, are now read in full. The MCP `soyagaci` tool asks for a name instead of returning the chain of a random table. In a folder with more than 20,000 files the command line and the MCP server no longer crash; they say why the folder was not read.

Paket: `measure-sieve-1.13.0-desktop.zip` → çıkar, `Kur.cmd`.

## 1.12.0 · 2 Ocak 2027

**Ölçüyü Power BI Desktop penceresinden, açık raporda adım adım hesaplat.**

- **Çalıştır düğmesi.** Power BI Desktop'taki Measure Sieve penceresinde Belgele › Ölçüler › **Adım adım sına** artık sorguyu kendisi çalıştırır. Her değişken, pay, payda ve süzgeçsiz sonuç değeriyle görünür; değerin ilk nerede boşaldığı yazıyla söylenir. Yalnız okunur, model değişmez.
- **Bir hücreyi aç.** Kırılımdaki satırı seç: o hücre tek başına hesaplanır ve çağrılan ölçülerin adımlarına kadar inilir.
- **Rol adına dene.** Satır güvenliği rolünü ve kullanıcı adını seç, ölçü o kişinin göreceği değeri versin.
- **Yavaş olanı bul.** Belgele › Sayfalar'da bütün görsellerin sorgu süresi ölçülür, en yavaşı başa gelir. Ölçüde her adımın süresi ayrı ayrı ölçülür. Çizim süresi, görsel ve sayfa süzgeçleri sayılmaz.
- **Ölçü sınamaları** pencerede tek düğmeyle çalışır.
- **Claude ile.** `olcu_adimlari` aracına hücre, rol, süre ve çağrılan ölçülere inme eklendi; yeni araç `gorsel_sureleri`.
- **Daha az gereksiz uyarı.** Üzerinde yazı olmayan düğme "okunmuyor" diye gösterilmiyor. Düğmenin fare üzerindeyken ve basılıyken aldığı renge de bakılır.
- **English.** The Power BI Desktop window now runs the step-by-step debugger itself: every part of a measure with its value, the first step that goes blank, one cell of a visual opened down to the measures it calls, and the same measure seen as a security role. It also times the query of every visual and every step of a measure. All of it is read only. Buttons without text are no longer reported as hard to read.

Paket: `measure-sieve-1.12.0-desktop.zip` → çıkar, `Kur.cmd`.

## 1.11.0 · 2 Ocak 2027

**Formül çalışıyor ama sonuç yanlış: iş hayatında en sık yapılan hataları bulan 36 yeni kural (91 → 127) ve ölçüyü adım adım sınama.**

- **Kopyalanıp değiştirilmemiş yerler.** Aynı koşul iki kez yazılmış dal, başka seçeneğin sonucunu veren dal, kendisine bölünen ya da kendisinden çıkarılan ölçü, kaynağı değiştirilmemiş kopya tablo.
- **Hiç sağlanmayan ya da her satırı geçiren koşul.** `Kanal = "A"` ile `Kanal = "B"` birlikte; `<> … || <> …`; kendisiyle karşılaştırılan sütun. Ölçüde, Power Query süzgecinde ve satır güvenliğinde.
- **Yanlış hesap.** Önceki dönem yerine bu döneme bölünen artış oranı, CALCULATE içinde süzülmeyen değişken, SUMX içinde genel toplam, satır satır çarpmak yerine toplamların çarpımı, iki kez uygulanan yüzde, RETURN'de unutulan deneme değişkeni.
- **Adı ile hesabı uyuşmayan ölçü.** YTD adıyla ay başından bugüne, önceki yıl adıyla bir yıl ileri, "müşteri sayısı" adıyla işlem satırı.
- **Power Query'de işi kaybolan adım.** Süzme adımı duruyor ama sonraki adım ondan öncekini okuyor.
- **Formül bulgunun yanında.** "Formül" düğmesi ölçüyü açar, hatalı yer boyalıdır. Büyük modelde bulgularda arama ve konu özeti.
- **Kural sayfası.** 127 kuralın tamamı, nedeni ve örnekleriyle: [Türkçe](https://measure-sieve.ysfdurak.com/kurallar), [English](https://measure-sieve.ysfdurak.com/rules).
- **Gün adı da sıralanmalı.** Ay adı kuralı artık "Pazartesi, Salı…" sütununu da söylüyor.
- **Tarih ve LOOKUPVALUE tuzakları.** 29 Şubat'ta kayan geçen yıl hesabı, çift yönlü ilişki yüzünden boş dönen LOOKUPVALUE, DirectQuery'de desteklenmeyen kullanım.
- **Ölçüyü adım adım sına.** Belgele › Ölçüler'deki düğme, ölçünün her parçasını ayrı sütunda gösteren bir DAX sorgusu verir: değişkenler, pay, payda, her süzgeç çıkarılınca çıkan sonuç. Değerin nerede boşaldığı görülür. Sorguyu Power BI Desktop'ın DAX sorgu görünümüne yapıştırırsın; Claude ile kullanıyorsan MCP açık Desktop'ta kendisi çalıştırır ve yeni bir formülün aynı sayıyı verip vermediğine de bakar. Model değişmez.
- **Ölçü sınamaları.** `measure-sieve.json` içine beklenen değeri yaz, hepsi tek sorguyla sınansın ([nasıl yazılır](docs/EKIP_AYARLARI.md)).
- **Microsoft'un 71 kuralı programın içinde.** Dosya aramadan tek kutuyla açılır; bizim aynı öğede söylediğimiz iki kez yazılmaz. Komut satırında `--bpa microsoft`.
- **Yalnız rapor dosyası da denetlenir.** Modele canlı bağlı raporda artık 25 rapor kuralı çalışıyor; eskiden sağlık ekranı boş kalıyordu.
- **Okunmayan yazı.** Renk kuruluşun temasından, Power BI temasından ve sayfa zemininden de okunur; düğme, tablo, kart ve dilimleyici yazılarına bakılır. Zemin kesin bilinmiyorsa söylenmez.
- **Rapor düzeni.** Klavye sırası, ilk sayfada açılmayan rapor, seçili kaydedilmiş dilimleyici, adı verilmemiş sayfa, raporda yazılı kalan ölçü ve birçok sorguda elle yazılmış sunucu adı.
- **Rapor.** Dilimleyicide unutulmuş arama, hiçbir yer iminin açmadığı gizli görsel, sayfadan taşan metin kutusu.
- **Daha az gereksiz uyarı.** Paydası sıfır olamayan bölme (`IF ( x > 0, a / x )`, `MAX ( x, 1 )`, sabit değişken) ve sütun süzgeciyle aynı olmayan `FILTER ( tablo )` artık söylenmiyor.
- **Düzeltme.** Açık Desktop'ta değer ölçerken bir ölçü hesaplanırken hata verirse bütün ölçüm düşüyordu; artık yalnız o ölçü "çalışmadı" diye yazılır. `RETURN [Ciro]` yazımında RETURN tablo adı sanılıyordu. Aynı kuralda ölçü ile sorgu birlikte çıkınca ölçü adıyla verilen "bilerek böyle" kararı tutmuyordu.

Öteki araçların kendi test dosyalarında: bir DAX denetleyicisinin 51 örneğinden 47'si bulundu (ilk koşuda 16), uyarılmaması gereken 61 yerin hepsinde susuldu (ilk koşuda 54). Daha önce bakılmamış 90 karmaşık gerçek modele 3.273 hata yerleştirildi; 1.10.1 %43'ünü, bu sürüm %92'sini buldu. Kalıpları biz seçtik; ayrıntı ve öteki araçlar: [docs/KURAL_KARSILASTIRMASI.md](docs/KURAL_KARSILASTIRMASI.md).

- **English.** 36 new rules (91 → 127) for formulas that run but return the wrong number: branches copied and not changed, conditions that are never met or let every row through, growth divided by the wrong period, a variable inside CALCULATE that is not filtered, a grand total inside SUMX, a percentage applied twice, a measure whose name and period differ, and a Power Query step whose work is lost. A new button builds a DAX query that debugs a measure step by step (every variable, numerator, denominator and the result without each filter), expected values can be written in the settings file and tested with one query, Microsoft's 71 rules are built in, reports without a model are checked too, and hard-to-read text is found through theme colours. Each finding now opens the formula with the wrong part highlighted, findings can be searched, and every rule has its own [page](https://measure-sieve.ysfdurak.com/rules). We planted 3,273 mistakes in 90 complex real models we had not looked at before: 1.10.1 found 43% of them, this version 92%. We chose the patterns ourselves.

Paket: `measure-sieve-1.11.0-desktop.zip` → çıkar, `Kur.cmd`.

## 1.10.1 · 1 Ocak 2027

**Acil düzeltme: birçok raporun bağlandığı ortak model dosyası.**

- **Düzeltme: ortak model dosyasında ölçüler "kullanılmıyor" görünmüyor.** Raporunda veri gösteren görsel olmayan dosya (birçok raporun bağlandığı ortak model) artık rapor yok gibi okunur: silme adayı çıkmaz, bağlı raporları eklemeniz istenir. MCP eskiden uyarmadan bütün ölçüleri silinmiş bir kopya yazıyordu. Tek rapor okunduğunda kopya çıktısı da başka rapor olabileceğini söyler.
- **English.** A file whose report shows no data (a shared model several reports connect to) is now read as "no report": no removal candidates, and you are asked to add the connected reports. Before this fix, the MCP server could write a copy of such a file with every measure removed.

Paket: `measure-sieve-1.10.1-desktop.zip` → çıkar, `Kur.cmd`.

## 1.10.0 · 1 Ocak 2027

**Sonuçlar Tabular Editor'ın ve PBI Inspector'ın kendi çıktılarıyla karşılaştırıldı; çıkan farklar kapatıldı. Altı yeni kural (85 → 91).**

- **Hazır kural dosyan daha doğru çalışır.** Perspektif ve çeviri dosyaları artık okunur; önceden bu kurallar hiç bulgu vermeden geçiyordu. Başka tablonun sütunu formülde tablo adı yazılmadan kullanılmışsa da tanınır. Microsoft'un 71 kuralında Tabular Editor'ın 911 bulgusundan 896'sı aynı, fazladan bulgu yok.
- **Rapor sınırları.** 10'dan çok görünen sayfa, 6'dan çok alanlı grafik, dörtten çok görselde ilk N ya da gelişmiş süzgeç, ekrana sığmayan yüksek sayfa, tema yerine elle yazılmış renk. Tercih oldukları için en sondaki düzen başlığında dururlar; istemezsen ekip ayarından kapatırsın.
- **Gizli görsel sayılmaz.** "20'den çok görselli sayfa" kuralı gizlenmiş görselleri de sayıyordu.

Paket: `measure-sieve-1.10.0-desktop.zip` → çıkar, `Kur.cmd`.

- **English.** Results were compared with the output of Tabular Editor and PBI Inspector, and the differences were closed. Your own Best Practice Analyzer file is now checked against perspectives and translations as well; before, those rules passed without looking. On Microsoft's 71 rules, 896 of Tabular Editor's 911 findings are identical and there are no extra ones. Six new report rules cover too many pages, crowded charts, many Top N or advanced filters, tall pages and hand-typed colours. They sit in the last group and can be turned off. Hidden visuals no longer count towards "more than 20 visuals".

## 1.9.0 · 1 Ocak 2027

**"Bunu bilerek yaptık" diyebilirsin, kendi kuralını yazabilirsin. Raporun kendisi de denetleniyor: sekiz yeni sağlık kuralı (77 → 85).**

- **Bilerek böyle.** Bulgunun yanındaki düğmeye bas, nedenini ve istersen son gününü yaz. Sayımdan çıkar ama listede nedeniyle durur; süresi dolunca geri gelir.
- **Ekip ayar dosyası.** Kararlar `measure-sieve.json` dosyasında durur. Ekran, komut satırı, GitHub eylemi ve MCP aynı dosyayı okur. Power BI Desktop penceresi raporun yanına kaydeder; dosya arada değiştiyse üzerine yazmaz.
- **Kuruma özel kural.** Kod yazmadan: "ölçüler şu tabloda durur", "kullanılan ölçünün açıklaması olur" gibi. Örnekler: [docs/EKIP_AYARLARI.md](docs/EKIP_AYARLARI.md)
- **Hazır kural dosyanı getir.** Tabular Editor için yazılmış `BPARules.json` olduğu gibi okunur; Microsoft'un 71 kuralının hepsi çalışır. Çalıştırılamayan kural temiz sayılmaz, nedeniyle söylenir.
- **Alternatif metni olmayan görsel.** Ekran okuyucu kullananlar için. Hiç yazılmamış raporda tek satır, yazılmaya başlanmış raporda eksik sayfalar.

- **Basınca bir yere gitmeyen düğme.** Sayfa, yer imi ya da web adresi eylemi açık ama hedefi boş ya da silinmiş.
- **Silinmiş sayfayı ya da görselleri arayan yer imi.**
- **Gizli ya da silinmiş sayfayla açılan rapor.**
- **Yılı elle sabitlenmiş süzgeç.** Yeni yıl başlayınca rapor eski yılda kalır. Dilimleyicideki seçim sayılmaz.
- **Alanı olmayan görsel** ve **sayfanın kenarından taşan görsel.** Birkaç piksellik taşma söylenmez.
- **Gizlilik düzeylerinin yok sayılması.** Bilgisayarda çalışan yenileme hizmette hata verebilir.
- **Değişen kaynak adresi** yalnız web adresinde değil, dosya, klasör ve OData kaynağında da bulunur.
- **MCP.** Klasördeki bir dosya değişince sonuç yenilenir; önceden sunucu yeniden başlayana kadar eski sonuç gelebiliyordu.
- **Komut satırı.** 3.000 ölçülü gerçek bir projede 200 saniyede bitmiyordu, şimdi 2 saniyenin altında. Bulgular aynı.

Paket: `measure-sieve-1.9.0-desktop.zip` → çıkar, `Kur.cmd`.

- **English.** You can now mark a finding as "on purpose" with a reason and an optional last day, and write your own team rules without code. An existing Best Practice Analyzer file (`BPARules.json`, Tabular Editor format) runs as it is, including all 71 Microsoft rules; a rule that cannot run is reported, never counted as clean. Everything lives in `measure-sieve.json`, read by the page, the command line, the GitHub Action and the MCP server; the Power BI Desktop window saves it next to the report. The report itself is now checked too: eight new health rules (77 to 85), including visuals without alternative text. Buttons that go nowhere, bookmarks that look for a deleted page or visuals, reports that open on a hidden or deleted page, filters with a year picked by hand, visuals with no fields, visuals running over the page edge, and ignored privacy levels. Changing source addresses are found for files, folders and OData as well as web addresses. The command line finishes in under 2 seconds on a real 3,000-measure project that did not finish in 200 seconds before, with the same findings. Package: `measure-sieve-1.9.0-desktop.zip`, unzip and run `Kur.cmd`.

## 1.8.0 · 1 Ocak 2027

**Düzenle sekmesi: açık modelde ad değiştirme, tekrarları birleştirme, toplu özellik.** Power BI Desktop düğmesinin penceresinde, Belgele modunda. Her değişiklik önce satır satır yazar, onaydan sonra yapılır, Geri al ile döner.

- **Ad değiştir.** Adı kullanan bütün formüller birlikte değişir; yorumdaki ve metin içindeki ad durur. Görselde, satır güvenliğinde ya da hesaplanmış tabloda kullanılan ölçünün adı buradan değişmez ve nedeni yazar: Power BI, dışarıdan değişen adı görsellere taşımaz.
- **Tekrarlanan ölçüleri birleştir.** Birebir aynı ölçülerden biri kalır, ötekiler silinir, kullanan formüller kalana bağlanır.
- **Toplu özellik.** Seçilen ölçülere klasör, biçim, açıklama ve görünürlük verilir. Boş bırakılan alan değişmez.
- **Dokuz yeni sağlık kuralı (68 → 77), çoğu Power Query'de.** Sıralayıp tekrarları silerken yanlış satırın kalması, artımlı yenilemede sınırın iki kez ya da hiç alınmaması, sorguda unutulan bitiş tarihi, sorguya yazılmış parola, hizmette yenilenmeyen adres, Python/R betiği, eski `.xls`, büyük harfli uzantıyı atlayan süzgeç ve birebir aynı ölçüler. Rapor yüklenmemişken de ay adı sıralaması denetlenir; sürücü harfiyle yazılmış her yol bulunur.
- **Bozulan ölçü bırakılmaz.** Değişiklikten sonra Power BI herhangi bir ölçüde yeni bir hata bildirirse hepsi geri alınır ve bozulan ölçünün adı yazar.

Paket: `measure-sieve-1.8.0-desktop.zip` → çıkar, `Kur.cmd`.

- **English.** New Edit tab in the Power BI Desktop window: rename a measure together with every formula that uses it, merge measures that are exactly the same, and set folder, format, description and visibility for many measures at once. Every change is listed first, applied after you confirm, and can be undone. Measures used in visuals, row-level security or calculated tables are not renamed here, and the reason is shown, because Power BI does not carry an outside rename into visuals. If Power BI reports a new error in any measure, everything is rolled back. Nine new health rules (68 to 77), mostly for Power Query: removing duplicates after a sort that may keep the wrong row, incremental refresh that takes the boundary twice or not at all, a fixed end date left in a query, passwords written in a query, addresses the service cannot refresh, Python/R scripts, old `.xls` files, extension filters that skip capital letters, and identical measures. Package: `measure-sieve-1.8.0-desktop.zip`, unzip and run `Kur.cmd`.

## 1.7.0 · 31 Aralık 2026

**Power BI Desktop düğmesi kendi penceresinde açılır.** Her basışta yeni tarayıcı sekmesi yok: pencere Desktop'ın yanında durur, ikinci basış aynı pencereyi yeniler. İlk ekranda sıralanabilir liste vardır.

- **Yerinde silme ve geri alma.** Kullanılmayan ölçüler onayla açık modelden silinir, Geri al ile döner. Silmeden önce modelin tanımı yedeklenir; model arada değiştiyse silinmez.
- **Bulguyu tek adımda düzeltme.** Sağlık sekmesinde dört bulgu açık modelde düzeltilir: `/` yerine `DIVIDE`, kod sütununda toplamayı kapatma, biçimsiz orana biçim verme, anahtar sütununu gizleme. Önce ne değişeceği satır satır yazar, onaydan sonra yapılır, Geri al ile döner. Formül birden çok işlem içeriyorsa dokunulmaz.
- **Komut satırı ve GitHub eylemi.** `node mcp/cli.mjs <klasör>` raporu denetler; sınır aşılınca durur. Bulgu PR'da ilgili `.tmdl` satırının yanında çıkar. JSON çıktısında düzeltmenin eski ve yeni değeri yazar; bir yapay zekâ ajanı bununla düzeltebilir. Kurulum: [docs/MCP.md](docs/MCP.md#komut-satırı-ve-github-eylemi).
- **Sağlık: 15'ten 68 kurala.** Yeniler arasında: veri yokken %100 çıkan `1 - DIVIDE`, SWITCH'te hiç çalışmayan koşul, işaretlenmemiş takvim, hiçbir şeyi değiştirmeyen dilimleyici, sekmelerde görünen ipucu sayfası, kullanılmayan özel görsel, biçimsiz oran, karşı tabloda bulunmayan kod, 9999 gibi uç tarih. Önceliği düşük düzen önerileri en sonda.
- **Satır satır gezilen tabloda daha dikkatli.** `SUMX(Tablo, [Ölçü])` gibi formülde satırı ayıran sütun aday olmaz, "Kontrol et" der.
- **Düzeltme.** Tarih tablosu olarak işaretli takvimde tarih hesabı uyarısı artık çıkmaz.
- Neyimiz eksik: [kural karşılaştırması](docs/KURAL_KARSILASTIRMASI.md).

Paket: `measure-sieve-1.7.0-desktop.zip` → çıkar, `Kur.cmd`.

- **English.** The Power BI Desktop button now opens in its own window instead of the browser; pressing it again refreshes the same window. Unused measures can be deleted from the open model after you confirm, with undo and a backup. Four health findings can be fixed in the open model in one step (DIVIDE instead of `/`, default summarization on ID columns, missing formats, visible key columns): every change is listed first and can be undone. New command line and GitHub Action: they stop a pull request at the level you choose and show findings next to the `.tmdl` line; the JSON output carries the value before and after each fix, ready for an AI agent. Health rules grew from 15 to 68, including `1 - DIVIDE` that shows 100% without data, SWITCH conditions that never run, an unmarked calendar, slicers that change nothing, visible tooltip pages, unused custom visuals and ratios without a format. Low-priority tidiness hints come last. Columns that keep rows apart in `SUMX(Table, [Measure])` are now "Check" instead of candidates. Package: `measure-sieve-1.7.0-desktop.zip`, unzip and run `Kur.cmd`.

## 1.6.0 · 30 Aralık 2026

- **Sağlık sekmesi (Belgele).** Modelin tanımına bakan 15 kural: farklı veri türündeki sütunları bağlayan ilişki, hiçbir formülün açmadığı pasif ilişki, satır güvenliğiyle çakışan USERELATIONSHIP, kendiliğinden toplanan yıl ve kod sütunu, alfabetik sıralanan ay adı, otomatik tarih tabloları, RELATED ile kopyalanan sütun, double sütun, kullanılmayan Power Query sorgusu, `/` ile bölme, IFERROR, tekrar eden ölçü, EVALUATEANDLOG, sayfa dışındaki görsel ve açıklamasız ölçü. Her bulguda neden ve ne yapılacağı yazar.
- **Sütun boyutu (PBIX).** En büyük on sütun ve kullanılmayan sütunların kaç MB tuttuğu.
- **Copilot'un doğrulanmış yanıtlarında geçen ölçü ve sütun kullanılmış sayılır** (PBIP).
- **Başka sorguların dayandığı tek sütunlu tablonun sütunu** artık aday olmaz.
- **Daha az "Kontrol et".** Adı yalnız başka bir ölçüde tırnak içinde geçen ölçü artık aday; DAX'ta metin başvuru değildir.

- **English.** New Health tab with 15 model rules, each with a reason and a fix; column sizes for PBIX and how many MB unused columns take. Measures used only in Copilot verified answers now count as used (PBIP). The only column of a table other queries depend on is no longer a candidate. Fewer "Check" results: a measure name inside quotes is not a reference in DAX.

## 1.5.0 · 28 Aralık 2026

- **Daha az yanlış "kullanılmıyor".** Artık şuralarda geçen ölçü ve sütunlar da kullanılmış sayılır: tablonun ayrıntı satırları ifadesi, bölümün veri kapsamı, `relationships.tmdl` dışındaki ilişkiler, `ref role` altındaki satır filtresi, iki raporda aynı adlı ama farklı formüllü rapor ölçüsü ve Tabular Editor'ın "nesne başına dosya" düzeni.
- **Tam okunamayan modelde silme önerilmez.** Satır ortasında kesilmiş dosya, çakışma işareti, açılamayan rapor ya da tanınmayan bir model parçası varsa ekran önce bunu, yerini ve ne yapılacağını yazar; aday, betik ve temizlenmiş kopya verilmez. Eskiden uyarısız aday çıkabiliyordu. Tam satır sonunda kesilmiş dosya anlaşılamaz.
- **Silme betiği kalan formülü bozmaz.** Hesaplanmış tablonun ya da alan parametresinin kullandığı ölçü, tablo silinmiyorsa silinmez; nedeni betikte yazar. MCP'nin silme planı da aynı.
- **Dağınık dosya düzeninde** (nesne başına dosya, model.tmdl içinde ilişki) analiz ve betik çalışır, temizlenmiş kopya üretilmez.
- **Uygulama olarak yüklenir, internetsiz çalışır.** Chrome ve Edge'de adres çubuğundaki "Yükle". Yönetici izni istemez; dosyaların önbelleğe girmez.

**Eski dosyalarında ne değişir?** Araç sonuç saklamaz. Aynı modeli yeniden taradığında bazı adaylar listeden düşebilir; bunlar gerçekte kullanılıyordu. Eski sürümden kalan ve henüz çalıştırmadığın silme betiğini kullanma, yeniden üret. Eski sürümle temizlediğin modelde hesaplanmış tabloların ve ayrıntı satırlarının ("Show details") çalıştığına bir kez bak.

- **English.** Fewer false "unused" results: detail rows expressions, partition data coverage, relationships outside `relationships.tmdl`, row filters under `ref role`, same-named report measures and Tabular Editor's one-file-per-object layout are now read. When a model or report cannot be read in full, the page says where and why and offers nothing for removal. A file cut exactly at the end of a line cannot be detected. The removal script no longer deletes a measure that a remaining calculated table uses. The app can be installed and works offline. Rescan before running a script made with an older version.

Geliştirici ayrıntısı: `docs/PROJE.md` ve `tests/altin/BENI-OKU.md` (her değişiklikte 670 örnek modelle sürekli kontrol).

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
