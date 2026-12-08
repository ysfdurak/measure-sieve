# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 1.3.2 |
| **Son doğrulama** | 2026-12-08 · Türkçe arayüzde 'measure' yerine Power BI'ın Türkçe terimi 'ölçü' (Sorgu Haritası ve Kesit Power BI ile aynı sözlük); 'Kaynak kod' ortak adı; 43 test geçti, tarayıcıda Türkçe ekran okundu · önceki: 2026-12-02 · Sorgu Haritası ile aynı gerçek dosyalarda (PBIP, PBIR, .pbit, 7 Microsoft .pbix) karşılaştırma: ölçü listeleri birebir aynı; alt klasördeki PBIR sayfa adı ve MCP klasöründeki .pbit/.pbix düzeltildi; CI yeşil |
| **Test** | `npm test` (bağımlılık zinciri ve güvenliği) |
| **Demo** | https://measure-sieve.ysfdurak.com/ |
| **Yayın** | Cloudflare Workers (statik varlık, `cf-derleme.yml`) |
| **Bilinen sınır** | Silme kararı yedeklenmiş modelde test edilerek verilmeli. |
| **Sonraki adım** | Belirli bir iş yok; haftalık güncellik taramasında gözden geçirilir. |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
