# Power BI Desktop düğmesi

Power BI Desktop'ın **Dış Araçlar (External Tools)** sekmesine bir düğme ekler. Rapor açıkken basınca Measure Sieve kendi penceresinde açılır (tarayıcı değil); dosya seçmen gerekmez. Pencere Desktop'ın yanında açık kalır, **Yenile** ile güncellenir.

## Kur
1. [Son sürümden](https://github.com/ysfdurak/measure-sieve/releases/latest) `measure-sieve-<sürüm>-desktop.zip` dosyasını indirip bir klasöre çıkar.
2. `Kur.cmd` dosyasına çift tıkla. Windows bir kez yönetici onayı ister: Desktop, düğmeleri yalnız Program Files altındaki bir klasörden okur.
   PowerShell'den kurmak istersen:
   ```powershell
   powershell -ExecutionPolicy Bypass -File kur.ps1
   ```
3. Power BI Desktop'ı kapatıp aç.

Kaldırmak için: `powershell -ExecutionPolicy Bypass -File kur.ps1 -Kaldir`

## Bilmen gerekenler
- **Ölçü silme:** kullanılmayan ölçüleri pencereden, onaylayarak açık modelden silebilirsin; **Geri al** aynı penceredeki son silmeyi geri getirir. Silmeden önce modelin tanımı `%LOCALAPPDATA%\MeasureSieve\yedek` klasörüne yazılır (son 20). Model son okumadan sonra değiştiyse silinmez. Rapor dosyan, sen Desktop'ta kaydedene kadar değişmez. Sütunlar buradan silinmez; onlar için betik ve Power Query adımı verilir.
- **Düzeltme:** Belgele → Sağlık'ta dört bulgunun altında "Modelde düzelt" düğmesi vardır. Yapılacak değişiklikler önce listelenir; onaydan sonra açık modele yazılır, **Geri al** ile döner. Yeni formülü Power BI kabul etmezse eski hâline döner.
- **Düzenleme:** Belgele → Düzenle'de ölçü adı kullanan formüllerle birlikte değişir, birebir aynı ölçüler birleşir, seçilen ölçülere klasör, biçim, açıklama ve görünürlük verilir. Önce liste, onay, **Geri al**. Görselde kullanılan ölçünün adı buradan değişmez: Power BI yeni adı görsele taşımaz.
- Pencere Microsoft'un WebView2 bileşenini kullanır (paketteki `webview2` klasörü, Microsoft imzalı). Bilgisayarda WebView2 yoksa sonuç Edge'in uygulama penceresinde açılır; orada silme düğmesi yoktur.
- **Model** açık Desktop'tan okunur: kaydetmediğin ölçüler de görünür. Yalnız tanım okunur (tablo, sütun, ölçü, ilişki), veri satırı okunmaz.
- **Sayfalar** raporun son kaydından okunur. Görsellerde değişiklik yaptıysan önce kaydet: yoksa yeni görselin ölçüsü kullanılmıyor görünür. Pencerede son kayıt saati yazar.
- Desktop dış araca dosyanın yolunu vermez. Yol, pencere başlığı ile Windows'un ve Power BI Desktop'ın son dosyalar listelerinden bulunur. Emin olunamazsa (aynı adda iki dosya, taşınmış dosya) bir kez sorulur.
- Sayfanın ağa çıkması tarayıcı kuralıyla kapalıdır. Yalnız yedek yolda (WebView2 yoksa) sayfa `%LOCALAPPDATA%\MeasureSieve\acik` klasörüne yazılır; bir günden eskiler silinir.
- İlk basışta açılış yavaş bilgisayarda yarım dakikayı bulabilir; bu sırada küçük bir bekleme penceresi görünür. Adımların süresi `%LOCALAPPDATA%\MeasureSieve\son-acilis.txt` dosyasına yazılır.
- Kurumunuz PowerShell'i kısıtlı kipte çalıştırıyorsa düğme çalışmaz; siteyi kullan.

## English
Adds a **Measure Sieve** button to the External Tools tab. It opens in its own window (not the browser) and can delete unused measures from the open model and fix four kinds of health findings after you confirm, with undo and a backup. Unzip, double-click `Kur.cmd`, restart Power BI Desktop. The model comes from the open Desktop (including unsaved changes), report pages from the last saved file, so save before pressing the button. Remove with `-Kaldir`.

## Nasıl sınanıyor
`.github/workflows/desktop-dugmesi.yml` her değişiklikte temiz bir Windows'a Power BI Desktop kurar, Microsoft'un Store Sales raporunu açar, düğmeye gerçekten basar ve sonucu dosyadan okunan sonuçla karşılaştırır.
