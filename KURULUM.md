# Ölçü Eleği (Measure Sieve): kurumda kurulum

Ölçü Eleği (Measure Sieve) tarayıcıda çalışan bir uygulamadır: sunucu programı, veritabanı ya da Docker gerekmez. Kurum ağındaki
herhangi bir web sunucusuna (IIS, nginx, Apache) kopyalanan dosyalar yeter. Power BI dosyası tarayıcıda okunur ve hiçbir yere yüklenmez.

> **Kısaca:** [Sürümler](https://github.com/ysfdurak/measure-sieve/releases) sayfasından `measure-sieve-<sürüm>-web.zip`
> dosyasını indirin, özetini doğrulayın, açın, klasörü web sunucusuna kopyalayın, HTTPS ile açın.

## 1. Paketi indirip doğrulayın

```powershell
# Windows (PowerShell): özeti SHA256SUMS.txt'deki satırla karşılaştırın
Get-FileHash .\measure-sieve-<sürüm>-web.zip -Algorithm SHA256
```
```bash
# Linux / macOS
sha256sum -c SHA256SUMS.txt --ignore-missing
```

## 2. Web sunucusuna kopyalayın

| Sunucu | Adım |
|---|---|
| **IIS** (Windows Server) | Zip'i açın, klasörü `C:\inetpub\wwwroot\measure-sieve` altına kopyalayın. Pakette gelen `web.config` güvenlik başlıklarını ve dosya türlerini (`.webmanifest`, `.wasm`, `.mjs`) ekler. IIS Yöneticisi → Siteler → Uygulama ekle. |
| **nginx** | Klasörü `/var/www/measure-sieve` altına kopyalayın; `nginx-ornek.conf` içindeki `server` bloğunu kendi alan adınızla uyarlayın. |
| **Apache** | Klasörü `DocumentRoot` altına kopyalayın; güvenlik başlıklarını `nginx-ornek.conf`'taki `add_header` satırlarından `Header always set` biçimine çevirin. |
| **Yalnız deneme** | Klasörde `python -m http.server 8000` → `http://localhost:8000` (kalıcı kullanım için değil). |

**HTTPS gerekir:** uygulama tarayıcıdan "Yükle" ile kurulabilir (PWA) ve ilk açılıştan sonra çevrimdışı çalışır; bu yalnız
HTTPS'te açılır. Kurumun iç sertifikası yeterlidir; alt klasöre kurulum da desteklenir. Düz http'de uygulama aynen çalışır,
yalnız yükleme ve çevrimdışı açılış olmaz. IIS'te `.webmanifest` için MIME türü `application/manifest+json` ekleyin.

## 3. BT için: veri nerede, dışarıya ne gider?

| Soru | Cevap |
|---|---|
| Veri nerede tutulur? | Kullanıcının bilgisayarında: Power BI dosyası yalnız tarayıcı belleğinde okunur. |
| Sunucuya veri yazılır mı? | Hayır. Web sunucusu yalnız dosyaları verir. |
| Dışarıya ne gider? | Kurum paketinde **ortak kullanım ölçümü, sayaç ve yorum betikleri çıkarılmıştır**. Sayfaların bağlandığı dış adresler pakette `DIS-BAGLANTILAR.md` dosyasında listelenir; liste boşsa uygulama tamamen kurum ağında çalışır. |
| Güncelleme nasıl gelir? | Kendiliğinden gelmez. Yeni sürüm [Sürümler](https://github.com/ysfdurak/measure-sieve/releases) sayfasından indirilip klasörün üzerine kopyalanır. |
| Kullanıcı hesabı? | Yok; uygulamayı açan herkes kullanır. Erişimi web sunucusunda (Windows kimlik doğrulaması, iç ağ kısıtı) sınırlayın. |

## 4. Kullanıyorsanız haber verin (isteğe bağlı)

Kurumunuzda kullanıyorsanız bir e-postayla haber vermeniz bizi sevindirir ve güvenlik güncellemelerinden haberdar
olmanızı sağlar: [Kullanıyoruz (e-posta)](mailto:iletisim@ysfdurak.com?subject=Ölçü Eleği (Measure Sieve)%20kurumda%20kullan%C4%B1l%C4%B1yor).
Uygulama kendiliğinden hiçbir bildirim göndermez.

## 5. Lisans

Apache-2.0 (açık kaynak): herkes ücretsiz kullanabilir, değiştirebilir ve dağıtabilir; dağıtılan kopyada `LICENSE` ve
`NOTICE` korunur. Ayrıntı: `LICENSE`.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| Sayfa boş, konsolda "MIME type" hatası | Sunucu `.mjs`/`.webmanifest`/`.wasm` türünü tanımıyor: IIS'te `web.config`'in kopyalandığından, nginx'te `types` bloğundan emin olun. |
| Telefona kurma seçeneği çıkmıyor | Site HTTPS değil ya da sertifika güvenilmiyor. |
| Eski sürüm görünüyor | Tarayıcı önbelleği ve hizmet çalışanı: sayfayı Ctrl+F5 ile yenileyin. |

---

## English summary

Ölçü Eleği (Measure Sieve) runs entirely in the browser: no server program, database or Docker. Download `measure-sieve-<version>-web.zip` from
[Releases](https://github.com/ysfdurak/measure-sieve/releases), verify it with `SHA256SUMS.txt`, unzip and copy the folder to
any web server (IIS: the bundled `web.config` sets security headers and MIME types; nginx: see `nginx-ornek.conf`).
Serve it over HTTPS (needed for install-to-phone and offline use). Data stays in the user's browser; the organisation
package has the shared usage analytics, counters and comment scripts removed, and `DIS-BAGLANTILAR.md` lists any
external addresses the pages still load (empty list = works fully offline). Licence: Apache-2.0 (open source; keep LICENSE
and NOTICE in copies). If you use it, a short [e-mail](mailto:iletisim@ysfdurak.com) is appreciated.
