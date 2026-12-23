# Proje II — İster Takibi

Kaynak: Kullanıcının sağladığı “Proje II.docx”. Puanlar belgedeki halleriyle aktarılmıştır. Belgenin tarihleri 2025 yazdığı için güncel teslim tarihi ayrıca doğrulanmalıdır.

| İster | Puan | Mevcut durum | Sonraki kabul ölçütü |
|---|---:|---|---|
| US1 — GIF, JPEG vb. dosya girişi | 10 | Temel uygulama hazır | JPEG/PNG/GIF kabulü; bozuk ve aşırı büyük dosyalara hata |
| US2 — SIFT/SURF/AKAZE/ORB ile sahtecilik tespiti | 10 | ORB başlangıç sürümü hazır; sentetik testler mevcut, gerçek veri değerlendirmesi bekliyor | Seçilen yöntemle şüpheli eşleşmelerin görselleştirilmesi, gerçek ve değiştirilmiş örneklerle değerlendirme |
| US3 — En az iki AI algoritmasıyla sahtecilik tespiti | 10 | 2D-FFT/HGB ve Noise Residual/RF API ve arayüze entegre; `bus.jpg` ile gerçek API duman testinde iki algoritma da `ok` döndü. CIFAKE ölçümleri [AI raporunda](AI_FORENSICS.md). | Etiketli, farklı gerçek/AI örnekleriyle hatalı pozitif/negatif değerlendirmesini tekrarlamak |
| US4 — Dosya yapısında AI etiketi incelemesi | 10 | Kısmen hazır | Metin metadata / EXIF taraması hazır; örnek dosya kapsamı genişletilecek. C2PA desteği yok |
| US5 — Kişi sayımı | 10 | YOLOv8m (0.25 güven eşiği) web entegrasyonu hazır; `bus.jpg` gerçek API denemesinde 4 kişi ve görselleştirme döndü. İsteğe bağlı gerçek-model testi bilinen 4 sayısıyla geçti; normal testler modeli taklit eder. | Farklı, kişi sayısı etiketlenmiş izinli örneklerde kaçırma/yanlış pozitifleri değerlendirmek |
| US6 — Kişilerin yaş tahmini | 10 | YuNet + FairFace web akışına bağlı; `bus.jpg` gerçek API denemesinde 2 yüz için yaş aralığı döndü. Gerçek-model duman testi geçti; tahmin doğruluğu ölçülmedi. | İzinli ve gerçek yaş aralığı bilinen birden fazla örnekle tahmin doğruluğunu değerlendirmek; sonuçları kesin yaş olarak sunmamak |
| Yazılım şartnamesi / sözleşme | 3 | Planlandı | Kapsam, taraflar, kabul ölçütleri ve ekler |
| TaskBoard | 2 | Planlandı | GitHub Projects üzerinde görevler ve durumlar |
| UI/UX ve mimari | 2 | Türkçe responsive arayüz ve modüler analiz yapısı mevcut; tarayıcı testleri eklendi. | Görsel kabul/kullanılabilirlik kanıtını teslim etmek; katmanları ve tasarım kararlarını açıklamak |
| STD: en az beş test case | 3 | Taslak hazır | Test sonuçları ve kanıtlarıyla tamamlanması |
| En az üç beyaz kutu testi | 5 | Beş kod-dalı testi ve açıklama belgesi mevcut. | Testleri ve branch coverage ölçümünü çalıştırıp gerçek sonuçları [beyaz kutu belgesine](WHITE_BOX_TESTS.md) eklemek |
| SonarQube / SourceMonitor | 5 | 21.12.2026 tarihli eski tarama ve Overview görüntüsü mevcut; Quality Gate Passed, bir High security issue ve %0 coverage raporlanmıştı. Tarama yeni analiz/white-box değişikliklerinden önce yapıldı. | Güncel yapılandırmayla yeniden taramak; [kalite raporunu](QUALITY_REPORT.md) ve ekran kanıtını güncellemek |
| TestBird | 5 | Bu repoda uygulanmadı | Ekipten bir kişinin kabul e-postası / ekran görüntüsü |
| Snake Game | 5 | [Snake Game STD](SNAKE_GAME_STD.docx) eklendi; altı test case ve önceki sonuç kayıtlarını içeriyor. Sonuçlar bağımsız olarak yeniden çalıştırılmadı; bazı gözlem alanları ayrıntısız. | VB kodunu çalıştırıp eksik gerçek gözlemleri ve kanıtları eklemek; sonuçları yeniden doğrulamak |
| Amiral Battı | 5 | Socket tabanlı oyun ve test dokümanı repoda mevcut. | Oyunu çalıştırıp testleri/teslim kanıtını doğrulamak |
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
