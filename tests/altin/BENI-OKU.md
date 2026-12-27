# Sürekli kontrol: altın sorular

Her PR'da aynı modeller iki koda sorulur: PR'ın kodu ve ana daldaki kod. Doğru liste uygulamadan **bağımsız** bulunur. Doğru yapılan bir soru yanlışa dönerse iş akışı kırmızıdır (`.github/workflows/surekli-kontrol.yml`).

En ağır hata, kullanılan bir ölçü, sütun ya da tabloya "kullanılmıyor" denmesi ve onu silen betiktir. Bu dört alan (`altin.json` → `agir`) hangi kümede yanlış çıkarsa çıksın kırmızıdır; gerekçe yazmak yetmez.

| Dosya | İş |
|---|---|
| `model.py`, `model2.py` | Rastgele ama her seferinde aynı modeli kurar ve dosyaya yazar: TMDL, model.bim, PBIT; rapor PBIR ve eski biçim |
| `defter.py` | Hata defterindeki kullanım hatalarının küçük örnekleri |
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
| Liste | Yanlış aday, kaçan aday, listede olmayan öğe, gereksiz "okunamadı" uyarısı |
| Silme betiği | Tabular Editor betiği ve Power Query adımı küçük bir okuyucuyla açılır: kullanılanı siliyor mu, silince formül bozuluyor mu, aday eksik mi, önce kullananı mı siliyor; elle yarım seçimde kalan formülü bozuyor mu |
| Temiz kopya | Kopya, asıl dosya eksi silinenler mi; doğrulama geçiyor mu; bilerek bozulan kopyayı yakalıyor mu |
| MCP | Gerçek sunucu süreci, Türkçe ve İngilizce: aynı liste, aynı betik; okunamayan modelde adıyla istenen öğe için de betik yok |
| Metin | Parola maskeleme, Excel'e yapıştırma |

**Kümeler:** `gundelik` olağan modeller; `zor` seyrek ama geçerli yazımlar; `bozuk` okunamayan yeri olan modeller (hiç aday, betik ve temizlik olmamalı, hasar söylenmeli); `defterden` hata defteri örnekleri.
`bozuk`ta iki istisna (`uret.py` → `YALNIZ_AGIR`): bağlantısı bozuk rapor yüklenen tek modele bağlanıyor; satır sonu hiç kullanmayan modelde tam sözcükte kesilmiş rol ya da ifade sağlamından ayırt edilemiyor. Bunlarda yalnız ağır yanlış aranır.

## Bilinen açıklar ve sorulmayanlar

- **Tabular Editor JSON klasörü** okunmuyor, uygulama söylüyor. **Tek dosyasının sonunda satır sonu olmayan model** gereksiz yere kapalı kalıyor, nedeni yazıyor. İkisi de `bilinen.json`'da.
- **Uygulama hatası (`defterden-015`, `-016`):** elle hem bir ölçü hem de onu formülünde kullanan hesaplanmış tablonun sütunu seçilince betik ölçüyü siler, tabloyu silemez; tablonun formülü bozulur. Kendiliğinden seçilen adaylarda olmaz. Düzeltme PR 63'te; birleşince iki satır silinir.
- **Tam satır sonunda kesilmiş TMDL dosyası** kesildiğini belli etmez; uygulama yanlış aday verebilir. Sorulmuyor, çünkü doğru cevabı dosyadan bulmanın yolu yok.
- **Defterde olup burada sorulmayanlar:** ekrandaki sayı, düğme, metin ve düzen kayıtları (`tests/ekran`, `tests/ekran-ve-belge.test.mjs`); görsel sayımı ve başlıksız görseller (`tests/lineage.test.mjs`); PBIX okuma ve Desktop bağlantısı (`tests/pbix-clean.test.mjs`, `tests/desktop.test.mjs`); MCP'nin klasör sınırı (`tests/mcp.test.mjs`); yayın ve sürüm kayıtları.
- Modeller üretilmiştir, gerçek kurum modeli yoktur. PBIX (ikili) sorulmaz.

## Kırmızı olunca

1. Özetteki soruyu diske yaz: `python3 -B tests/altin/uret.py --yaz zor-012 /tmp/model`; uygulamada aç.
2. Yanlış aday ya da betik varsa kodu düzelt. Bu alanlar için gerekçe kabul edilmez.
3. Başka bir alanda bilerek değişen davranışsa `bilinen.json` → `kabul`'e soru ve neden yazılır (`gundelik`te geçmez). Beklenen yanlışsa `hesap.py` düzeltilir ve `python3 -B tests/altin/uret.py` çalıştırılır; özet bunu büyük yazar.

Haftada bir (pazar 03:47) aynı üreteç yeni modeller kurar ve ana daldaki kod son sürüm etiketiyle yarışır. Yakalanan sorular iş akışının çıktısında durur.

## Ölçüm (27 Aralık 2026)

Soruları yazanın kendi denemesi: geri konan 26 hatanın 24'ü kırmızı; kalan ikisi başka bir koruma yüzünden sonucu değiştirmiyor. 12 zararsız değişikliğin 12'si yeşil. v1.4.4'e karşı yaklaşık 115 model yalnız yeni kodda doğru.
