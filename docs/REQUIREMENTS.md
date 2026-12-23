# Proje II — İster Takibi

Kaynak: Kullanıcının sağladığı “Proje II.docx”. Puanlar belgedeki halleriyle aktarılmıştır. Belgenin tarihleri 2025 yazdığı için güncel teslim tarihi ayrıca doğrulanmalıdır.

| İster | Puan | Mevcut durum | Sonraki kabul ölçütü |
|---|---:|---|---|
| US1 — GIF, JPEG vb. dosya girişi | 10 | Temel uygulama hazır | JPEG/PNG/GIF kabulü; bozuk ve aşırı büyük dosyalara hata |
| US2 — SIFT/SURF/AKAZE/ORB ile sahtecilik tespiti | 10 | ORB başlangıç sürümü hazır; sentetik testler mevcut, gerçek veri değerlendirmesi bekliyor | Seçilen yöntemle şüpheli eşleşmelerin görselleştirilmesi, gerçek ve değiştirilmiş örneklerle değerlendirme |
| US3 — En az iki AI algoritmasıyla sahtecilik tespiti | 10 | Planlandı | İki ayrı yöntemin sonuçları, veri ayrımı ve ölçülen başarı değerleri |
| US4 — Dosya yapısında AI etiketi incelemesi | 10 | Kısmen hazır | Metin metadata / EXIF taraması hazır; örnek dosya kapsamı genişletilecek. C2PA desteği yok |
| US5 — Kişi sayımı | 10 | YOLOv8m (0.25 güven eşiği) web entegrasyonu hazır; `bus.jpg` gerçek API denemesinde 4 kişi ve görselleştirme döndü. İsteğe bağlı gerçek-model testi bilinen 4 sayısıyla geçti; normal testler modeli taklit eder. | Farklı, kişi sayısı etiketlenmiş izinli örneklerde kaçırma/yanlış pozitifleri değerlendirmek |
| US6 — Kişilerin yaş tahmini | 10 | YuNet + FairFace web akışına bağlı; `bus.jpg` gerçek API denemesinde 2 yüz için yaş aralığı döndü. Gerçek-model duman testi geçti; tahmin doğruluğu ölçülmedi. | İzinli ve gerçek yaş aralığı bilinen birden fazla örnekle tahmin doğruluğunu değerlendirmek; sonuçları kesin yaş olarak sunmamak |
| Yazılım şartnamesi / sözleşme | 3 | Planlandı | Kapsam, taraflar, kabul ölçütleri ve ekler |
| TaskBoard | 2 | Planlandı | GitHub Projects üzerinde görevler ve durumlar |
| UI/UX ve mimari | 2 | Başlangıç hazır | Kullanılabilirlik incelemesi; katmanların geliştirilmesi |
| STD: en az beş test case | 3 | Taslak hazır | Test sonuçları ve kanıtlarıyla tamamlanması |
| En az üç beyaz kutu testi | 5 | Başlangıç testleri hazır | Kapsam ve dal analizleriyle belgelenmesi |
| SonarQube / SourceMonitor | 5 | SonarQube taraması tamamlandı; Quality Gate Passed. 1 yüksek etkili S4502 bulgusu ve %0 coverage (coverage raporu verilmedi) raporlandı. Overview ekran görüntüsü kalite raporuna eklendi. | [Kalite analiz raporu](QUALITY_REPORT.md); açık S4502 bulgusunun bağlama göre incelenmesi ve istenirse coverage aktarımı |
| TestBird | 5 | Bu repoda uygulanmadı | Ekipten bir kişinin kabul e-postası / ekran görüntüsü |
| Snake Game | 5 | [Snake Game STD](SNAKE_GAME_STD.docx) eklendi; altı test case ve önceki sonuç kayıtlarını içeriyor. Sonuçlar bağımsız olarak yeniden çalıştırılmadı; bazı gözlem alanları ayrıntısız. | VB kodunu çalıştırıp eksik gerçek gözlemleri ve kanıtları eklemek; sonuçları yeniden doğrulamak |
| Amiral Battı | 5 | Bu repoda uygulanmadı | Socket tabanlı oyun ve ek dosyalar |
| Labirent ve Fare | 5 | Bu repoda uygulanmadı | RL tabanlı 2D oyun ve ek dosyalar |

Belgede ana özellikler 60, diğer belgeler/kalite 20 ve ek uygulamalar 20 puandır. Kabul testinde hata başına -3, programı çökerten hata için -10 puan belirtilmiştir. Ekip büyüklüğü 2–4 kişidir.

## Geliştirme sırası

1. Dosya yükleme, doğrulama ve metadata incelemesi (bu sürüm).
2. ORB veya AKAZE ile özellik eşleştirme ve manipülasyon incelemesi.
3. Kişi tespiti ve sayımı.
4. Yaş tahmini ve kişiyle eşleştirme.
5. İki AI sahtecilik yöntemi ve karşılaştırmalı değerlendirme.
6. Kalite analizi, şartname, STD ve müşteri kabul testleri.

Her adımın sonuçları gerçek örneklerle ölçülmeli. Başlangıç kapsamı yalnızca görsellerdir; GIF animasyonunun bütün karelerinde model analizi henüz taahhüt edilmemiştir.
