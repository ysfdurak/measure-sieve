# Kural karşılaştırması: açık kaynak iki listeye göre neyimiz eksik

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
