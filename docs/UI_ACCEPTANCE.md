# İlk sürüm arayüz kabulü — 6 Aralık 2026

Yerel Flask uygulaması ve Selenium ile headless Microsoft Edge üzerinde
`work/accept_ui.py` çalıştırıldı. 1280 × 900 masaüstü ve 390 × 844 mobil
ekran kullanıldı. Bu koşuda kişi, yaş ve AI model çağrıları stub ile
devre dışıydı; kabul sonucu dosya yükleme ve ilk sürüm ekran akışı içindir.

| Senaryo | Gerçek sonuç |
|---|---|
| JPEG, PNG, GIF yükle | Üçü HTTP 200; format, boyut ve JPEG önizleme ekranda gösterildi |
| Yeni dosya seç | Önceki sonuç ve önizleme her üç format sonrasında gizlendi |
| Bozuk ve boş dosya | HTTP 400; hata mesajı gösterildi |
| 10 MB üstü dosya | İstemci sınırda reddetti; hata mesajı gösterildi |
| 20 MP üstü görsel | HTTP 400; hata mesajı gösterildi |
| Ağ hatası | Hata mesajı gösterildi; analiz düğmesi yeniden etkinleşti |
| 390 px mobil görünüm | Yatay taşma yok (`scrollWidth <= innerWidth`) |

Sonuç: **12 kontrol geçti, engelleyici hata yok.** Tarayıcı çıktısında
`/favicon.ico` için 404 görüldü; temel akışı engellemedi.

Masaüstü sonuç ekranı: ![PNG sonuç görünümü](evidence/ui_acceptance_desktop.png)

Mobil ekran: ![390 piksel mobil görünüm](evidence/ui_acceptance_mobile.png)

Bu doğrulama, gerçek kişi/yaş/AI modelinin görsel kabulünü kapsamaz. Güncel STD senaryoları ve tarayıcı kabul durumu için [STD test senaryoları](TEST_CASES.md) ile [şartname ve kabul protokolüne](PROJE_II_SARTNAME.md) bakınız.
