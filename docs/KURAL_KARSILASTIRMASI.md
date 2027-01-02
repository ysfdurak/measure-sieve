# Kural karşılaştırması: açık kaynak iki listeye göre neyimiz eksik

## Öteki araçların sahasında: kendi test dosyaları ve örnekleri (2 Ocak 2027, 1.11.0)

Aşağıdaki iş hatası sınavında kalıpları biz seçtik. Burada tersi: dosyaları ve "bunu bulurum" denen örnekleri öteki araçlar yazdı. İlk koşu, o dosyalara bakılarak kural yazılmadan önceki sonuçtur.

| Kimin dosyası | Ölçülen | İlk koşu | 1.11.0 |
|---|---|---|---|
| DAX denetleyicisinin kendi testleri (modele uygulanan kurallar) | uyarılması gereken 51 yazım | 16 | **47** |
| | uyarılmaması gereken 61 yazım | 54 | **61** |
| Öteki araç (0.3.4): 17 test projesi ve gösteri raporu | hata türündeki 101 bulgusu | 91 | **92** |
| | 2.187 bulgusunun tamamı, yalnız bizim kurallarla | 699 | **752 (%34)** |
| | tamamı, yerleşik Microsoft kuralları da açıkken | 1.803 | **1.856 (%85)** |
| | okunmayan yazı: 30 bulgusu | 1 | **30** |
| Öteki araç, 357 gerçek raporda | okunmayan yazı: üzerinde yazı olan 1.321 görselin | 1.085 (1.11.0) | **1.150 (%87, 1.12.0)** |
| PBI Inspector: "fails" raporundaki 11 temel kural | | 10 | **10** |

- **Sonradan iyileşen sayı bağımsız değildir:** 16 → 47, kaçanlar görülüp kural yazıldıktan sonraki sonuçtur. Bağımsız olan ilk sayıdır.
- **Bilerek almadıklarımız (4):** tarihe 30 ya da 90 gün eklemek (vade hesabı da böyle yazılır), iki katlı IF, `COALESCE ( x, 0 )`. Sonuncusu denendi, gerçek modellerde 425 uyarı getirdi ve geri alındı; öteki araçta da varsayılan kapalıdır.
- **%32 neden düşük?** Öteki aracın 2.187 bulgusunun 553'ü eksik açıklama, 467'si biçim. Biz açıklamayı yalnız rapordaki ölçülerde ararız, otomatik tarih tablolarını ve gizli nesneleri saymayız. Biçim kurallarını isteyen ekip Microsoft kurallarını tek kutuyla açar.
- **Düzeltme (2 Ocak 2027):** 1.11.0'da bu satır "2.082 görselin 1.846'sı" diyordu. Görsellerin 761'i, üzerinde hiç yazı olmayan düğmeydi: iki araç da aynı yersiz uyarıyı veriyordu, biz onu başarı saymıştık. Boş düğmeler çıkarıldı; 1.12.0 onları söylemiyor.
- **Okunmayan yazıda kalan fark:** öteki araç veri etiketine, satıra göre değişen renge ve Power BI'ın varsayılan rengine de bakıyor. Yalnız bizim söylediğimiz 139 görselin çoğu dolgulu düğme, alt başlık ve eksen yazısı.
- **Hata ayıklama ve ölçü sınaması:** DAX denetleyicisinde modele bağlanan bir hata ayıklayıcı var. Bizde sorgu üretilir; Desktop'ın sorgu görünümünde ya da MCP ile çalışır. Gerçek Power BI Desktop'ta sekiz ağır raporun 400 ölçüsünde 668 adım çalıştırıldı, hata yok; 40 bölmede pay ve payda sonuca eşit çıktı.
- **Silme, ağır gerçek raporlarda (2 Ocak 2027, 1.13.0):** sekiz açık raporun yedisinde silinecek öğe vardı: 412 öğe (ölçü, sütun, tablo) gerçek Power BI Desktop'ta silindi, 636 rapor sorgusunun hepsi aynı sonucu verdi. Altı raporda bilerek kullanılan bir sütun silinmek istendi; altısında da işlem geri alındı, tanım ve satır sayıları aynı kaldı. İlk ölçüm süzgeçsizdi. Süzgeçler eklenince aynı raporlarda süzgeci olan 377 sorgunun hepsi çalıştı; 221'inin sonucu süzgeçsizden farklıydı, yani süzgeçsiz karşılaştırma kullanıcının gördüğü sayıyı ölçmüyordu. Bilerek yapılan yanlış silmede yakalanan görsel sayısı bir raporda 2'den 13'e çıktı.
- **Büyük modellerde (2 Ocak 2027, 1.12.0):** beş açık model (38–235 tablo, 206–1.714 ölçü) 8,5–10,3 milyon üretilmiş satırla Power BI Desktop'ın kendi motorunda denendi: 1.556 ölçü, 13.018 adım, 1.395 hücre, yanlış ya da çalışmayan sonuç yok. Satırlar üretilmiştir, gerçek verinin dağılımını taklit etmez. Süre sınırı yüzünden iki büyük modelde ölçülerin bir bölümü denendi (1.712'den 328, 1.146'dan 165).
- **1.12.0'da kapananlar:** rol ve kullanıcı adına çalıştırma, görsel ve adım süresi, görselin bir hücresinden başlayıp çağrılan ölçülere inme.
- **Hâlâ bizde olmayan:** buluttaki (Fabric) modele bağlanma, motorun iç süreleri (formül ve depolama motoru ayrı), dosyadaki görsel süzgecini hücreye kendiliğinden uygulama.

**Gerçek dosyalarda:** 2.430 model ve rapor grubunda bölme kuralından 49, FILTER kuralından 58 gereksiz uyarı kalktı. Yeni kurallardan en çok konuşan "tablosuz sütun yazımı" (1.108) düzen başlığındadır; yanlış sayı başlığındaki yeniler toplam 33 kez konuştu.

## İş hatası sınavı: aynı zor modellerde dört denetim (2 Ocak 2027, 1.11.0)

Soru: gerçek ve karmaşık bir modelde biri iş hayatında yapılan bir hatayı yaparsa araç söylüyor mu?

- **Modeller:** GitHub'da bulunan, daha önce hiç bakmadığımız 90 depodan birer model. Ortancası 15 tablo, 11 ilişki, 90 ölçü, 103 sütun. En büyükleri 100 tablonun ve 37.000 karakterlik ölçülerin üzerinde.
- **Hatalar:** 37 kalıp, 3.273 hata (`tools/hata-kaliplari.mjs`). Kopyalanan dalın koşulu değişmemiş, artış oranı yanlış döneme bölünmüş, `&&` yerine `||` yazılmış, sorguda bir adım atlanmış gibi. Yerleştirici bizim okuyucumuzu kullanmaz.
- **Sıra:** Kurallar yalnız eski 60 modele bakılarak yazıldı; 90 model o sırada kapalıydı. Aşağıdaki sayı ilk koşunun sayısıdır (ilk koşu 3.024, bu tablo 3.019; sonraki kurallarla 3.031).
- **Sayma:** Her araçta, hata yerleştirilince aynı öğe için çıkan **her** yeni bulgu yakalandı sayıldı; bulgunun konuyu doğru söyleyip söylemediğine bakılmadı. Yalnız biçim ve açıklama uyarıları sayılmadı.

| Hata türü | Yerleştirilen | 1.10.1 | **1.11.0** | Öteki araç (0.3.4, 123 kural) | Microsoft'un 71 kuralı |
|---|---|---|---|---|---|
| Kopyalanıp değiştirilmemiş (dal, sonuç, payda, tablo) | 798 | 181 | **717** | 9 | 9 |
| Çelişen ya da hep doğru koşul (ölçü ve sorgu) | 549 | 73 | **549** | 58 | 53 |
| Yanlış hesap (büyüme paydası, VAR, SUMX, yüzde, RETURN) | 431 | 7 | **428** | 4 | 4 |
| Adı ile hesabı farklı (dönem, yön, sayım) | 112 | 5 | **64** | 4 | 4 |
| Formül alışkanlığı (`/`, IFERROR, `= BLANK()`) | 445 | 349 | **351** | 316 | 316 |
| Model (ilişki, sıralama, kendiliğinden toplama) | 639 | 558 | **611** | 578 | 580 |
| Power Query (kayıp adım, sabit tarih, ilk N, atılan satır) | 299 | 223 | **299** | 184 | 54 |
| **Toplam** | **3.273** | **1.396 (%43)** | **3.019 (%92)** | **1.153 (%35)** | **1.020 (%31)** |

**Bu tabloyu okurken:**

- Hata kalıplarını **biz seçtik** ve eksik olanlar için kural yazdık; sınav bize yakındır. Öteki araçların amacı da bu değildir: onlar modeli en iyi uygulama listesine göre denetler. Tablo "hangi araç daha iyi" değil, "bu hataları kim söylüyor" sorusunun cevabıdır.
- Microsoft'un kuralları Tabular Editor'da değil, bizim kural motorumuzda koştu (aşağıda: 911 bulgunun 896'sı aynı).
- Kaçırdıklarımızın çoğu dosyadan anlaşılmaz: tekrar eden bir sütunu saymak bilerek de yapılabilir, metin döndüren ölçüde `= BLANK()` zararsızdır, gizli sütunun sıralaması kimseye görünmez.
- Yeni bir açık kaynak DAX denetleyicisi (36 kurallı, Aralık 2026) çalıştırılmadı; yayımlanan listesine göre bu kalıplardan kullanılmayan değişkeni, CALCULATE içindeki değişkeni, `/`, IFERROR ve ilişki türünü söyler. `LOOKUPVALUE` yerine ilişki kuralını onun listesinden öğrendik.

### Gereksiz uyarı: dokunulmamış 1.797 model, 76.643 ölçü

İş hatası grubundaki ilk 20 kural toplam 872 kez konuştu; 710'u düzen başlığındaki "kullanılmayan değişken". Kalan 162 bulgudan, her kural ve depo için en çok üçü tek tek okundu. 45'i tek depoda aynı satır güvenliği koşulunun tekrarı: koşul gerçekten herkese her şeyi gösteriyor, ama bilerek mi yazıldığı bilinemez. Ötekiler arasında açık hatalar var: bir yıl ileri giden "Order PY", CALCULATE içinde süzülmeyen haziran satışı, yüzde biçimiyle birlikte 100 ile çarpılan kâr oranı, kendisine bölünen pay. Gereksiz görünenler: aynı şehir listesini kalkış ve varış için iki kez yükleyen tablolar, resim çizen ölçüde `DIVIDE(x, x)`.

Bu sayım üç hatamızı da buldu (uç değerde yanlış çelişki, ölçü tutucu boş tabloların "aynı sorgu" sayılması, adı döndürülen değişkenle aynı olan ölçü); hepsi yayından önce düzeltildi ve teste girdi.

## Rakibin kendi cevabıyla (1 Ocak 2027, 1.10.0)

Cevap anahtarı onların: açık kaynak bir araç, deposunda Tabular Editor'ın ve PBI Inspector'ın ürettiği sonuçları saklıyor. Aynı dosyalar bizim programdan geçirildi.

| | 1.9.0 | 1.10.0 |
|---|---|---|
| Tabular Editor, Microsoft'un 71 kuralı, 9 model: 911 bulgudan aynı olan | 894 | 896 |
| Tabular Editor'ın söylemediği fazla bulgu | 3 | 0 |
| PBI Inspector'ın 11 rapor kuralından karşılığı olan | 5 | 11 |
| Aynı 5 raporda kural kararı aynı | ölçülmedi | 47 / 55 |

- **Tabular Editor'da kalan 15:** 12'si türü yazılmamış sütun ya da yapılandırılmış kaynak; program bunları "denetlenemedi" diye söyler. Üçünde bilerek ayrılıyoruz: alan parametresinin arkasındaki sütun silinirse parametre bozulur, işlev içinde adı geçen sütun da kullanılıyor sayılır.
- **PBI Inspector'da kalan 8:** hepsi bilerek. Yedi sütunlu tablo, uygulanmamış süzgeç kartı, metin kutusunun alternatif metni, özel görselin kendi tanımındaki renk kodu, gizli sayfa ve ekrana sığdırılan yatay sayfa bizde bulgu değildir.

Aşağısı önceki ölçümlerdir; "eksik" listesindeki rapor sınırları 1.10.0'da eklendi.

## İki açık kaynak liste (31 Aralık 2026)

31 Aralık 2026. Karşılaştırılan listeler: Microsoft'un "Best Practice Rules" dosyası (71 kural) ve PBI Inspector'ın temel rapor kuralları (11 kural). Sorular onların listesinden gelir, bizim seçimimiz değildir. Araçlar aynı modelde çalıştırılıp sonuçları karşılaştırılmadı; yalnız "bu konuyu söylüyor muyuz" sorusuna bakıldı.

| | Kural | 1.6.0 | Şimdi |
|---|---|---|---|
| Microsoft listesi | 71 | 23 | 49 |
| PBI Inspector | 11 | 1 | 4 |
| **Toplam** | **82** | **24** | **53** |

Bizde olup iki listede de olmayanlar da var (örnek: SWITCH'te hiç çalışmayan koşul, veri yokken %100 çıkan `1 - DIVIDE`, hatalı satırları atan sorgu, bir kişinin bilgisayarındaki dosya, hiçbir şeyi değiştirmeyen dilimleyici).

## Eksik kalan 29 kural ve nedeni

Bu listenin ilk hâlinde 43 eksik vardı; "yapılabilir" dediğimiz 9 ve "canlı veri ister" dediğimiz 5 kural aynı gün eklendi. İkinci grupta yanılmışız: satır sayısı, farklı değer sayısı ve karşılığı olmayan anahtar bilgisi PBIX'in kendi tablosunda yazılıdır. Yalnız PBIP ve PBIT'te yoktur; orada bu kurallar susar.

**Desktop'tan değiştirilemeyen ayarlar (4).** IsAvailableInMdx (iki kural) · birincil anahtar işareti · sağlayıcı türü bölümler.

**Sunucuda görünen (1).** Üyesi olmayan rol: üyeler Power BI hizmetinde atanır, dosyada hep boştur.

**Zaten Desktop'ın engellediği (3).** Kaynağı olmayan sütun · formülü olmayan ölçü · boş perspektif.

**Yazım ve biçim tercihi (14).** Sütunu tablo adıyla, ölçüyü tablo adı olmadan yazma · tarih, ay, yüzde ve tam sayı biçimi (4) · bayrak sütununu Evet/Hayır yapma · ilk harf büyük · bölüm adı tablo adıyla aynı · açıklamada görünmeyen karakter · işlem tablosu sütunlarını gizleme · dinamik satır güvenliği gerekli mi · hesaplanmış tablo azaltma · Power Query adımı azaltma. Eklersek uyarı sayısını katlar, sonucu değiştirmez.

**Rapor sınırları (7).** Sayfada 10'dan çok sekme · görselde 6'dan çok alan · sayfada 4'ten çok TopN ya da gelişmiş süzgeç (2) · tema dışı renk · 720 pikselden yüksek sayfa · alternatif metin (onlarda da kapalı gelir). Sınır sayıları tercihe bağlıdır; yüksek sayfa, "sayfaya sığdır" açıkken kaymaz.

## Gerçek modellerde (1.217 farklı model, 397'si raporlu)

- 28 yeni kuralın 25'i en az bir gerçek modelde çıktı; çökme yok. Üçü (çok sayıda uzun metin, saatiyle saklanan tarih, 25 milyonu aşan tablo) elimizdeki dosyalarda görülmedi, yalnız birim testte denendi.
- Listelerde olmayan bir kural bu sırada bulundu: otomatik tarih tablosu 369.260 gün, çünkü sütunda çok uzak bir tarih var.
- Bulguların %83'ü altı düzen kuralından geliyordu (açıklaması olmayan ölçü, double sütun, görünen anahtar …) ve asıl riskleri aşağı itiyordu. Artık ayrı başlıkta, en sonda.
- `dateMark` ilk hâliyle 61 modelde çıktı. Test, tarih tablosu işaretinin sonuç nesnesine hiç taşınmadığını gösterdi; düzeltince 8 modele indi. Aynı eksik `tiFactDate` kuralını da etkiliyordu.

## Başka bir aracın kendi örnek modellerinde (1 Ocak 2027)

Açık kaynak bir Power BI denetim aracının depodaki örnek modelleri bizim komut satırımızla okundu; beklenen sonuçlar da onlarındır. Araçları çalıştırmadık, kodlarına bakmadık.

| Örnek model | Onlarda beklenen kural türü | 1.7.0 | 1.8.0 |
|---|---|---|---|
| Power Query örnekleri | 15 | 1 | 10 |
| Microsoft listesinin örnekleri (sonuçlar Tabular Editor'dan) | 46 | 21 | 22 |

- **Power Query'de kalan 5:** sunucu adının koda yazılması, varsayılan adım adları, gizlilik düzeylerinin yok sayılması, başlıkların `Excel.Workbook` içinde açılması, hazır bağlayıcısı varken ODBC. İlk ikisi tercih; öteki üçü yapılabilir (gizlilik düzeyleri 1.9.0'da eklendi).
- **Microsoft örneklerinde kalan 24:** yukarıdaki "eksik kalan" nedenlerle aynı.
- **Gürültü:** yeni kurallar 1.795 farklı gerçek modelde denendi. "Yanlış satırı tutan sorgu" 22, "sınırı iki kez alan yenileme" 13, "sabit bitiş tarihi" 6 modelde çıktı; okunan örneklerin hepsi yerindeydi. Parola kuralı ilk hâliyle 43 modelde çıkıyordu ve çoğu gömülü veriydi; daraltılınca kalanlar gerçek anahtar ya da deneme değeri.

## Aynı araçla yan yana, gerçek projelerde (1 Ocak 2027)

Bu kez aracı da çalıştırdık (0.3.4, 123 kural; yalnız olağan kullanım, koduna bakmadık). İkisine de raporu olan 296 farklı açık PBIP projesi verildi. Projeleri biz seçmedik: elimizdeki bütün raporlu PBIP projeleri.

| | Öteki araç | Measure Sieve |
|---|---|---|
| Proje başına bulgu (ortanca) | 286 | 2 (bilgi düzeyi hariç) |
| Proje başına süre (ortanca) | 0,65 sn | 0,66 sn |
| En uzun proje | 6,6 sn | 200 sn'de bitmiyordu; 1.9.0'da 1,7 sn |

- **İki sayı aynı şeyi ölçmez.** Onların bulgularının çoğu alternatif metin, tema rengi, açıklama ve biçim gibi düzen kurallarıdır; bizde bunların bir kısmı yok, bir kısmı bilgi düzeyindedir.
- **Kullanılmayan alan:** 14.581 alanda iki araç aynı kararı verdi. 1.748 alanı yalnız onlar işaretledi; bizde bunların çoğu hiyerarşi, ilişki ya da dolaylı kullanım nedeniyle "yapısal" veya "kontrol et" sayılır. Bir projede eski biçimli raporu okumadıkları için kullanılan yaklaşık 140 alanı kullanılmıyor gösterdiler. Yalnız bizim işaretlediğimiz 104 sütun ve ölçü tek tek arandı; yanlış karar çıkmadı.
- **Pasif ilişki:** beş projede yalnız onlar uyardı; beşinde de ilişkiyi bir formül açıyor, yalnız sütunları ters sırayla yazmış.
- **Bizde eksik çıkıp 1.9.0'da eklenenler:** hedefsiz düğme, kopuk yer imi, gizli açılış sayfası, sabit yıl süzgeci, alansız görsel, kenardan taşan görsel, gizlilik düzeyi. Hedefsiz düğmede iki araç aynı 12 projede aynı 134 bulguyu, gizlilik düzeyinde aynı 14 projeyi buldu.
- **Bilerek dar tutulanlar:** sabit yılda yalnız son iki yıla kadar seçilenler yazılır (2011–2013 verisiyle yapılmış örnekte süzgeç doğaldır); taşmada %10'un altı ve süs şekilleri yazılmaz; seçili görsellerinden yalnız biri silinmiş yer imi çalıştığı için yazılmaz.
- **Aynı sürümde kapatılan özellik farkı:** tek öğede kuralı susturma (bizde nedeni ve bitiş tarihiyle), kuruma özel kural yazma, alternatif metin kuralı. Bilerek kabul mekanizması 400 gerçek modelde denendi: 19.117 bulgunun hepsi kabul edilince sıfır bulgu kaldı.
- **Hâlâ onlarda olup bizde olmayan:** tema rengi ve renk karşıtlığı kuralları (tercih ya da yargı ister). Sekme sırası 279 projedeki 14.443 görselin yalnız birinde bozuktu, kural yapılmadı.
- **Gürültü:** yeni kurallar 2.004 gerçek modelde denendi. En sık çıkan gizlilik düzeyi 53, hedefsiz düğme 32, kopuk yer imi 18, sabit yıl 13, gizli açılış sayfası 12, taşan görsel 9, alansız görsel 4 modelde çıktı. Gizli açılış sayfası ilk hâliyle 11 projenin 6'sında yanlıştı: görünen detaya inme sayfasını gizli sayıyordu; düzeltildi.

## Hazır kural dosyası (Best Practice Analyzer) okuma, 1 Ocak 2027

Microsoft'un 71 kuralının hepsi okunuyor. Aynı kuralları içeren öteki araçla 296 projede karşılaştırıldı: **78.607 bulguda iki araç aynı sonucu verdi.** 1.812 bulgu yalnız bizde, 142 bulgu yalnız onlarda. Yalnız bizdekilerin 1.522'si tek kuraldan: dosyadaki ifade biçimi olmayan her ölçüyü ister, öteki araç metin ölçülerini dışarıda bırakır. Geri kalanların çoğu girintisi sekme yerine boşluk olan dosyalardandır; öteki araç onları okuyamadı. Yalnız onlardakilerin çoğu, kural dosyasındaki ifadenin harfi harfine uygulanınca bulmadığı yazımlardır (ör. `Table.AddColumn (` boşlukla).

2.047 gerçek modelin okunabilen 2.004'ünde Microsoft ve Tabular Editor'ün dosyaları birlikte çalıştırıldı, çökme yok. 1.427 ölçülü, 3.534 sütunlu modelde 100 kural 3 saniyenin altında.
