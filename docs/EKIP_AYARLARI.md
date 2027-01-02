# Ekip ayarları: `measure-sieve.json`

[English below](#team-settings-measure-sievejson)

Bir denetim aracı "bunu bilerek yaptık" demene izin vermezse aynı uyarıyı her gün gösterir ve bir süre sonra kimse bakmaz. Bu dosya ekibin kararlarını tutar. Ekran, komut satırı, GitHub eylemi ve MCP aynı dosyayı okur.

## Nereye konur?

| Nasıl kullanıyorsun | Dosyanın yeri |
|---|---|
| PBIP klasörü, GitHub eylemi | `.pbip` dosyasının yanı ya da deponun kökü |
| PBIX, PBIT | Dosyanın yanı |
| Tarayıcı | Klasörle birlikte kendiliğinden okunur; tek dosya açtıysan **Belgele → Sağlık → Ayar dosyası yükle** |
| Power BI Desktop düğmesi | Raporun yanından kendiliğinden okunur; **Raporun yanına kaydet** düğmesi yazar |

Tarayıcı sürümü bilgisayarına dosya yazamaz: kararların indirdiğin dosyada durur, sayfada saklanmaz. Komut satırında başka bir dosya göstermek için `--ayar yol/ekip.json`, GitHub eyleminde `config:` kullan. Alt klasörlerde birden çok dosya varsa hepsi birlikte geçerlidir.

## Bilerek kabul etmek

Ekranda bulgunun yanındaki **Bilerek böyle** düğmesine bas, nedenini yaz. Elle yazmak istersen:

```json
{
  "version": 1,
  "accepted": [
    { "rule": "divide", "item": "Sepet Ortalaması", "reason": "Sipariş sayısı hiç sıfır olmaz" },
    { "rule": "localPath", "item": "*", "reason": "Kaynak Mart'ta SharePoint'e taşınacak", "until": "2027-03-31" },
    { "rule": "unused", "item": "Satış[Eski Kod]", "reason": "Excel'den bağlananlar kullanıyor" }
  ]
}
```

- `rule`: kuralın kodu. `item`: öğenin adı. İkisi de komut satırının `--json` çıktısında `rule` ve `id` olarak yazar. `*` birden çok öğeyi tutar.
- `until`: kabulün son günü. Ertesi gün bulgu geri gelir ve süresinin dolduğu yazılır.
- `model`: yalnız o modelde geçerli olsun diye. Ekrandan kabul edince kendiliğinden yazılır.
- Kabul edilen bulgu sayımdan çıkar ama kaybolmaz: ekranda ve raporda nedeniyle listelenir. Karşılığı kalmayan kabul de söylenir, dosya zamanla çöplüğe dönmez.
- `unused` ile tuttuğun öğe silme adayı olarak seçilmez.

## Kuralı kapatmak ya da önemini değiştirmek

```json
{ "version": 1, "off": ["noAlt", "plusZero"], "severity": { "noDesc": "high", "divide": "info" } }
```

Önem yalnız komut satırı ve GitHub kapısında işe yarar: `high` varsayılan olarak durdurur.

## Kuruma özel kural yazmak

Kod yazılmaz; "hangi öğelerde" (`when`) ve "ne olmalı" (`must`) yazılır. `when` tutan öğede `must` tutmuyorsa bulgudur. `must` yazmazsan `when` bulgunun kendisidir.

```json
{
  "version": 1,
  "rules": [
    { "id": "olcu-tablosu", "title": "Ölçüler _Ölçüler tablosunda durur", "why": "Arayan herkes aynı yere baksın.", "on": "measure",
      "must": [{ "field": "table", "equals": "_Ölçüler" }] },
    { "id": "aciklama-sart", "title": "Kullanılan her ölçünün açıklaması olur", "on": "measure", "severity": "high",
      "when": [{ "field": "uses", "min": 1 }], "must": [{ "field": "description", "empty": false }] },
    { "id": "oran-bicimi", "title": "Oran ölçüsü yüzde biçimindedir", "on": "measure",
      "when": [{ "field": "name", "matches": "oran|%|pay" }], "must": [{ "field": "format", "matches": "%" }] },
    { "id": "anahtar-gizli", "title": "ID ile biten sütun gizlidir", "on": "column",
      "when": [{ "field": "name", "matches": "ID$" }], "must": [{ "field": "hidden", "equals": "true" }] },
    { "id": "kalabalik-sayfa", "title": "Sayfada en çok 12 görsel", "on": "page", "severity": "info",
      "must": [{ "field": "visuals", "max": 12 }] }
  ]
}
```

| `on` | `field` |
|---|---|
| `measure` | `name`, `table`, `folder`, `format`, `description`, `expression`, `hidden`, `uses` |
| `column` | `name`, `table`, `type`, `format`, `description`, `expression`, `hidden`, `calculated`, `summarizeBy`, `uses` |
| `table` | `name`, `description`, `hidden`, `calculated`, `columns`, `measures` |
| `page` | `name`, `report`, `visuals` |
| `report` | `name`, `pages`, `visuals` |

Karşılaştırma: `matches` (düzenli ifade, büyük küçük harf ayırmaz), `equals`, `in` (liste), `empty` (true/false), `min`, `max`. Tersi için `"not": true` ekle. `uses`, öğenin görsellerde ve formüllerde geçtiği yer sayısıdır.

## Hazır kural dosyası: `BPARules.json`

Ekibinde Tabular Editor için yazılmış bir Best Practice Analyzer dosyası varsa kuralları yeniden yazman gerekmez.

```json
{ "version": 1, "bpaFiles": ["BPARules.json"], "off": [] }
```

- Dosyayı `measure-sieve.json` ile aynı klasöre ya da altına koy. Üst klasörden ve internetten okunmaz.
- Tarayıcıda **Ayar dosyası yükle** düğmesi bu dosyayı da tanır. Komut satırında `--bpa BPARules.json`, GitHub eyleminde `bpa:` yazabilirsin.
- Önem: dosyadaki 3 yüksek, 2 orta, 1 bilgi olur. Komut satırı yüksekte durur; istemiyorsan `severity` ile düşür ya da `--esik yok` kullan.
- Tabular Editor'de yok saydığın bulgular (`BestPracticeAnalyzer_IgnoreRules`) burada da sayılmaz, kabul listesinde görünür.
- İfade kod olarak çalıştırılmaz, bizim ayrıştırıcımızla okunur. Tanımadığı bir özelliğe rastlayan kural "temiz" sayılmaz; **Çalıştırılamayan hazır kurallar** listesinde nedeniyle yazar.
- Okunmayanlar: perspektif içeriği, dolu çeviriler, bağlantı metni, `FixExpression`. Microsoft'un dosyası bizim kurallarımızla kısmen örtüşür; iki kez görmek istemediğini `off` ile kapat.

**Microsoft'un kuralları için dosya gerekmez:** `"bpaFiles": ["microsoft"]` yaz ya da Sağlık sekmesindeki kutuyu işaretle. Komut satırında `--bpa microsoft`. Bizim kuralımızın aynı öğede zaten söylediği iki kez yazılmaz.

## Ölçü sınamaları: beklenen değer

Bildiğin bir sonucu yaz; model değişince hâlâ doğru mu, tek sorguyla görürsün.

```json
{
  "version": 1,
  "tests": [
    { "name": "2025 cirosu", "measure": "Ciro", "filters": { "Tarih[Yıl]": 2025, "Satış[Kanal]": ["Mağaza", "İnternet"] }, "expect": 1250000, "tolerance": 1 },
    { "measure": "İade Oranı", "filters": { "Tarih[Yıl]": 2019 }, "expect": null }
  ]
}
```

- `expect` bir sayı ya da boş değer için `null` olur. `tolerance` yazılmazsa yalnız yuvarlama kadar fark kabul edilir (milyarda bir). Tarih süzgeci `"2025-01-31"` biçiminde yazılır.
- Tarayıcıda Belgele › Ölçüler'de **Sınama sorgusunu kopyala** düğmesi çıkar; sorgu Power BI Desktop'ın DAX sorgu görünümünde çalışır ve her satıra "geçti" ya da "KALDI" yazar. Claude ile `olcu_testleri` aracı açık Desktop'ta kendisi çalıştırır.
- Modelde olmayan ölçü ya da sütun sorguya girmez, adıyla söylenir.

Yanlış yazılan satır uygulanmaz ve nedeniyle söylenir. Dosyanın tamamı okunamıyorsa komut satırı 2 koduyla durur; bozuk ayar "geçti" sayılmaz.

---

# Team settings: `measure-sieve.json`

If a checker does not let you say "we did this on purpose", it shows the same warning every day and people stop looking. This file keeps your team's decisions. The page, the command line, the GitHub Action and the MCP server all read the same file.

**Where it goes:** next to the `.pbip`, `.pbix` or `.pbit` file, or in the root of the repository. In the browser it is read together with the folder; for a single file use **Document → Health → Load a settings file**. The Power BI Desktop button reads it from next to the report and writes it with **Save next to the report**. The browser version cannot write to your disk and does not store your decisions; they live in the file you download. Use `--config path/team.json` on the command line or `config:` in the action to point to another file.

**Accepting a finding:** press **On purpose** next to it and write why, or add a line to `accepted` with `rule`, `item` and, if you like, `reason`, `until` (last day, year-month-day) and `model`. The `--json` output shows the values to use as `rule` and `id`. `*` matches several items. Accepted findings are not counted, but they stay listed with the reason. Lines that have expired or no longer match anything are reported.

**Turning rules off or changing severity:** `"off": ["noAlt"]`, `"severity": { "noDesc": "high" }`.

**Your own rules:** no code. `when` says which items, `must` says what has to be true; an item that fits `when` but not `must` is a finding. Without `must`, `when` itself is the finding.

```json
{
  "version": 1,
  "rules": [
    { "id": "measure-home", "title": "Measures live in the _Measures table", "on": "measure",
      "must": [{ "field": "table", "equals": "_Measures" }] },
    { "id": "no-prefix", "title": "No tbl or vw prefix in table names", "on": "table", "severity": "info",
      "must": [{ "field": "name", "matches": "^(tbl|vw)", "not": true }] }
  ]
}
```

**Rule files you already have:** `"bpaFiles": ["BPARules.json"]` runs a Best Practice Analyzer file in Tabular Editor format. Keep it in the same folder as `measure-sieve.json` or below it. In the browser **Load a settings file** also accepts it; on the command line use `--bpa`, in the action `bpa:`. Severity 3 becomes high, 2 medium, 1 info. Findings ignored in Tabular Editor stay ignored. Expressions are not executed as code; our own parser reads them, and a rule that needs something it does not know is listed as "could not run", never as clean. Perspective contents, filled translations, connection strings and `FixExpression` are not read.

**Microsoft's rules need no file:** write `"bpaFiles": ["microsoft"]`, tick the box on the Health tab, or use `--bpa microsoft`. What our own rules already say about the same item is not repeated.

**Measure tests:** `"tests": [{ "measure": "Revenue", "filters": { "Date[Year]": 2025 }, "expect": 1250000, "tolerance": 1 }]`. `expect` is a number, or `null` for blank. **Copy the test query** under Document › Measures gives one DAX query that marks each line passed or FAILED; with Claude, the `olcu_testleri` tool runs it in the open Desktop.

The tables above list the fields. Comparisons are `matches` (regular expression, case-insensitive), `equals`, `in`, `empty`, `min` and `max`; add `"not": true` to reverse one. A line with a mistake is skipped and explained. If the whole file cannot be read, the command line stops with exit code 2.
