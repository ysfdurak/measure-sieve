# Measure Sieve MCP sunucusu

Claude Desktop'a (ya da MCP destekleyen başka bir istemciye) eklendiğinde Claude, bilgisayarındaki Power BI dosyalarını okuyup soruları yanıtlayabilir, temizlenmiş kopya üretebilir ve rakamların değişmediğini açık Power BI Desktop'ta doğrulayabilir.

- **Yerel.** stdio ile çalışır, ağ portu açmaz, internete çıkmaz. VPS gerekmez.
- **Sınırlı erişim.** Yalnızca başlatırken verdiğin klasörlerin altını okur ve oraya yazar.
- **Aslına dokunmaz.** Tek yazan araç `temiz_kopya_olustur`'dur; o da yalnızca yeni bir kopya yazar, var olan dosyanın üzerine asla yazmaz.
- **Web ile aynı sonuç.** `web/js/` altındaki çekirdeği doğrudan kullanır.

## Kurulum

Gerekenler: [Node.js](https://nodejs.org) 20 veya üstü. Sayısal doğrulama için ayrıca Windows ve Power BI Desktop.

```bash
git clone https://github.com/ysfdurak/measure-sieve
cd measure-sieve/mcp
npm install
npm test        # isteğe bağlı
```

Claude Desktop'ta **Ayarlar › Geliştirici › Yapılandırmayı düzenle** ile `claude_desktop_config.json` dosyasını aç ve ekle (yolları kendine göre değiştir):

```json
{
  "mcpServers": {
    "measure-sieve": {
      "command": "node",
      "args": [
        "C:\\Kullanicilar\\yusuf\\measure-sieve\\mcp\\server.mjs",
        "C:\\Kullanicilar\\yusuf\\Belgeler\\Power BI"
      ]
    }
  }
}
```

İlk argümandan sonrakiler **izinli klasörlerdir**. Birden çok klasör verebilirsin. Hiç vermezsen dosya erişimi kapalıdır: dosya okuyan ve yazan araçlar "Dosya erişimi kapalı" hatası verir (19 Aralık 2026; önceden ev klasörünün tamamı izinliydi). Claude Desktop'ı yeniden başlat.

## Araçlar

| Araç | Ne yapar | Yazar mı? |
|---|---|---|
| `modeli_tara` | Özet ve adaylar: kullanılmayan measure, sütun, tablolar; aynı formüller; kırık formüller; raporda olup modelde olmayan alanlar | Hayır |
| `oge_detayi` | Bir öğenin formülü, kullanıldığı yerler, onu kullananlar ve onun kullandıkları | Hayır |
| `soyagaci` | Veri soyağacı: bir measure, sütun, tablo, kaynak ya da görsel için kaynak → sorgu → tablo → measure → görsel zinciri | Hayır |
| `devir_belgesi` | Markdown devir belgesi (web'deki "Markdown indir" ile aynı); `kaydet` verilirse izinli klasöre yeni `.md` yazar | Yalnızca yeni `.md` |
| `silme_plani` | Silme sırası, etkiler, Tabular Editor betiği ve Power Query adımı | Hayır |
| `temiz_kopya_olustur` | Temizlenmiş kopyayı yazar (`X.temiz.pbit` ya da `klasör-temiz/`, veri önbelleği dahil) ve yapısal doğrulamayı çalıştırır. `raporlar`: aynı modele bağlı ayrı PBIX raporları; kullandıkları öğeler aday olmaz | Yalnızca yeni kopya |
| `olcu_adini_degistir` | Ölçünün adını model ve raporda birlikte değiştiren kopya yazar (`X.yeni-ad.pbit` ya da `klasör-yeni-ad/`): formüller, görseller, filtreler, yer imleri, roller, çeviriler. Kopya baştan okunur; fark varsa yazılmaz. Aynı modele bağlı başka raporlar eski adı arar | Yalnızca yeni kopya |
| `olcu_adimlari` | Ölçüyü adım adım sınar: değişken, pay, payda, süzgeçsiz sonuç. `suzgec` ile tek hücre, `derin` ile çağrılan ölçüler, `sure` ile adım süresi, `rol` ve `kullanici` ile başkasının göreceği değer; `yeni_formul` verilirse eski ile karşılaştırır. Desktop kapalıysa sorguyu verir | Hayır |
| `olcu_testleri` | `measure-sieve.json` içindeki beklenen değerleri açık Desktop'ta sınar | Hayır |
| `gorsel_sureleri` | Bütün görsellerin sorgu süresi, en yavaşı başta | Hayır |
| `desktop_listele` | Açık Power BI Desktop pencerelerinin motor portları | Hayır |
| `degerleri_olc` | Açık Desktop'ta görsellerin ve measure'ların değerlerini hesaplatıp kaydeder | Hayır |
| `degerleri_karsilastir` | Aynı sorguları yeniden çalıştırıp kayıtla satır satır karşılaştırır | Hayır |

Çoğu araç `yollar` (dosya/klasör listesi), isteğe bağlı `model` (klasörde birden çok model varsa) ve `dil` (`tr`/`en`) alır. Kapsam seçenekleri: `measure`, `sutun`, `tablo`.

## Sayısal doğrulama nasıl çalışır?

1. Raporu Power BI Desktop'ta aç. Claude'a: *"Satış.pbix için değerleri ölç."* → `degerleri_olc` açık Desktop'ı model tablolarına bakarak bulur, her görsel için bir DAX sorgusu kurar ve sonuçları kaydeder.
2. Temizliği uygula: Tabular Editor betiğini açık dosyada çalıştır, ya da temizlenmiş PBIP kopyasını Desktop'ta açıp yenile.
3. Claude'a: *"Değerleri karşılaştır."* → `degerleri_karsilastir` aynı sorguları tekrar çalıştırır ve farkları listeler.

Ayrıntılar:
- Sorgular yalnızca `EVALUATE` ile başlar (önünde yalnız o sorguya özgü `DEFINE MEASURE` olabilir); modele hiçbir değişiklik gönderilmez.
- Bağlantı, Power BI Desktop ile gelen ADOMD istemcisiyle PowerShell üzerinden kurulur (`mcp/desktop.ps1`). DLL bulunamazsa `MEASURE_SIEVE_ADOMD` ortam değişkeniyle yolunu verebilirsin.
- Her görsel için sütunlar + measure'lar `SUMMARIZECOLUMNS` ile en fazla 500 satır olarak hesaplanır; ayrıca her kullanılan measure'ın toplamı alınır. Görsel ve sayfa filtreleri uygulanmaz: amaç raporu birebir kopyalamak değil, önceki ve sonraki hâli karşılaştırmaktır.
- Önceden de hata veren sorgular (ör. çok karmaşık görseller) karşılaştırmaya alınmaz ve ayrıca listelenir.
- Ölçümler geçici klasörde (`%TEMP%\measure-sieve`) saklanır.
- Sorgular ve sonuçlar Türkçe karakterler bozulmasın diye UTF-8 geçici dosyalarla taşınır.
- Kurumsal bilgisayarlarda PowerShell kısıtlı dil kipindeyse (Constrained Language Mode) köprü DLL yükleyemez; bu durumda BT'den izin gerekir.

## Komut satırı ve GitHub eylemi

Aynı çekirdek komut satırından da çalışır. Ağa çıkmaz, modele yazmaz.

```bash
cd mcp && npm install
node cli.mjs "../Raporlar/Satış" --esik orta --json sonuc.json --md rapor.md
```

| Seçenek | Ne yapar |
|---|---|
| `--esik yuksek\|orta\|bilgi\|yok` (`--fail-on`) | Bu önemde ya da üstünde bulgu varsa çıkış kodu 1. Varsayılan `yuksek` |
| `--temel onceki.json` (`--baseline`) | Eski bulgular durdurmaz, yalnız yeniler durdurur |
| `--json`, `--sarif`, `--md` | Makine çıktısı, GitHub "Code scanning" biçimi, Markdown rapor |
| `--kapali kural1,kural2` (`--off`) | Bu kuralları söylemez |
| `--ayar ekip.json` (`--config`) | Ekip ayarları dosyası. Yazılmazsa `measure-sieve.json` projenin içinde, yanında ya da deponun kökünde aranır ([biçimi](EKIP_AYARLARI.md)) |
| `--bpa BPARules.json` | Tabular Editor biçiminde hazır kural dosyası; virgülle birden çok |
| `--dil tr\|en` (`--lang`) | Dil |

Önem: **yüksek** modelde olmayan alan ve kırık formül; **orta** yanlış sayı riski, veri kaynağı, formül; **bilgi** kullanılmayan öğe, boyut, rapor, düzen. Çıkış kodları: 0 geçti, 1 sınır aşıldı, 2 yanlış kullanım ya da okunamayan dosya.

**GitHub'da:** PBIP klasörü depodaysa bulgu, PR'da ilgili `.tmdl` satırının yanında çıkar.

```yaml
name: Power BI
on: [pull_request]
permissions:
  contents: read
jobs:
  denetle:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: ysfdurak/measure-sieve@v1.11.0
        with: { path: ., fail-on: medium, lang: tr }
```

**Yapay zekâ ajanıyla düzeltme:** JSON'daki her bulguda dosya ve satır, dört kuralda `fix` alanında eski ve yeni değer bulunur. Ajan `.tmdl` dosyasını düzeltir, komut yeniden çalışır; `--temel` ile yeni bulgu çıkmadığı görülür. Sayıların değişmediğini `degerleri_olc` ve `degerleri_karsilastir` gösterir.

## Örnek sorular

- "C:\Raporlar\Satış klasöründeki PBIP projesinde kullanılmayan measure'ları listele."
- "Brüt Kâr measure'ını silersem ne bozulur?"
- "Genel Bakış sayfasındaki Ciro kartının sayısı hangi dosyadan geliyor?"
- "Ürün Listesi.xlsx değişirse hangi görseller etkilenir?"
- "Bu modelin devir belgesini çıkar; hazırlayan Yusuf."
- "Satış.pbit için kullanılmayan measure ve hesaplanmış tablolardan temizlenmiş bir kopya oluştur."
- "Açık Power BI Desktop'taki raporun değerlerini ölç; temizlikten sonra karşılaştıracağız."

## Sınırlar

- PBIX'e yazılmaz. Kopya için PBIP olarak kaydet ya da betiği Tabular Editor'da çalıştır.
- Yüklemediğin raporlar, Excel pivotları ve dışarıdan yazılan sorgular görülemez. Aynı modeli kullanan raporları da `yollar` içine ekle.
- Sayısal doğrulama yalnızca Windows'ta, Power BI Desktop açıkken çalışır.

---

## English (short)

A local stdio MCP server built on the same core as the web app. Install with `cd mcp && npm install`, then add `node <repo>/mcp/server.mjs <allowed folder> [...]` to `claude_desktop_config.json`. Tools: `modeli_tara` (scan), `oge_detayi` (item detail), `soyagaci` (data lineage in both directions), `devir_belgesi` (handover document in Markdown), `silme_plani` (removal plan and Tabular Editor script), `temiz_kopya_olustur` (writes a new cleaned copy and verifies it; never overwrites), `desktop_listele`, `degerleri_olc` and `degerleri_karsilastir` (numeric before/after check against an open Power BI Desktop on Windows, EVALUATE queries only). Pass `dil: "en"` for English output.
