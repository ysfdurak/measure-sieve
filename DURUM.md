# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 1.4.4 |
| **Son doğrulama** | 2026-12-27 · Zor veri turu: tablonun ayrıntı satırları ifadesi, bölümün veri kapsamı ifadesi, `relationships.tmdl` dışındaki ilişki ve "nesne başına dosya" TMDL düzeni okunuyor; tanınmayan model parçası varken hiçbir öğe aday olmuyor ve temiz kopya silmiyor (`tests/okunmayan-model-parcasi.test.mjs`, 12 test; 78 TMDL ve 15 model.bim modelinde yanlış alarm yok); 142 testin 141'i geçti (PowerShell köprüsü yalnız CI'da) · önceki: 2026-12-24 · Tek rapor yüklüyken adaylar kendiliğinden seçilmez, önce başka rapor var mı diye sorulur; aynı formül gruplarının ilk 5'i yazılır (`tests/ekran/temizlik_testi.py`, CI'da; 4.000 ölçülü dosyayla) · önceki: 2026-12-19 · Tur 2: MCP temiz_kopya_olustur ve devir belgesi kaydı, hedef dışarıyı gösteren kırık bağlantıysa (symlink) izinli klasörün dışına yazmaz (`tests/tur2.test.mjs`); yanlış "kullanılmıyor"/"aynı" denemeleri (hesaplama öğesi, dinamik biçim, KPI, ayrıntı satırı, alan parametresi, görsel hesap, büyük/küçük harf, öz-birleşim takma adı) doğru · önceki: 2026-12-18 · Ön test: raporun okunamayan parçası (birleştirme çakışması kalmış visual.json, bozuk görsel ayarı) varken hiçbir öğe "kullanılmıyor" sayılmıyor ve uyarı çıkıyor; ekran testi (`tests/ekran/`) CI'da; 122 test geçti · önceki: 2026-12-16 · Çok gözlü denetim düzeltmeleri: güvenli silme (bütün tablo, ara tablo, Türkçe İ/ı, takvim, Power Query, OLS), kopya doğrulaması, parola maskeleme (DAX, rol filtresi, açıklama ve webhook dahil), devir belgesi ve ekran davranışı; 120 testin 119'u geçti (PowerShell köprüsü yalnız CI'da), düzeltilen bulgular kendi dosyalarıyla tarayıcıda yeniden denendi · önceki: 2026-12-08 · Türkçe arayüzde 'ölçü' terimi, 'Kaynak kod' ortak adı |
| **Test** | `npm test` (bağımlılık zinciri ve güvenliği) |
| **Demo** | https://measure-sieve.ysfdurak.com/ |
| **Yayın** | Cloudflare Workers (statik varlık, `cf-derleme.yml`) |
| **Bilinen sınır** | Silme kararı yedeklenmiş modelde test edilerek verilmeli. Nesneleri olağan dosyaların dışına dağılmış TMDL modelinde (Tabular Editor "nesne başına dosya" düzeni, model.tmdl içinde ilişki) analiz yapılır ama temizlenmiş kopya üretilmez. "Nesne başına dosya" düzeni belgeye göre kurulan örnekle sınandı, gerçek Tabular Editor çıktısıyla değil. |
| **Sonraki adım** | Belirli bir iş yok; haftalık güncellik taramasında gözden geçirilir. |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
