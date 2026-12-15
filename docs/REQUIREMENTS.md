# Proje II — İster Takibi

Kaynak: Kullanıcının sağladığı “Proje II.docx”. Puanlar belgedeki halleriyle aktarılmıştır. Belgenin tarihleri 2025 yazdığı için güncel teslim tarihi ayrıca doğrulanmalıdır.

| İster | Puan | Mevcut durum | Sonraki kabul ölçütü |
|---|---:|---|---|
| US1 — GIF, JPEG vb. dosya girişi | 10 | Temel uygulama hazır | JPEG/PNG/GIF kabulü; bozuk ve aşırı büyük dosyalara hata |
| US2 — SIFT/SURF/AKAZE/ORB ile sahtecilik tespiti | 10 | ORB başlangıç sürümü hazır; sentetik testler mevcut, gerçek veri değerlendirmesi bekliyor | Seçilen yöntemle şüpheli eşleşmelerin görselleştirilmesi, gerçek ve değiştirilmiş örneklerle değerlendirme |
| US3 — En az iki AI algoritmasıyla sahtecilik tespiti | 10 | İki eğitilmiş model web API ve arayüzüne entegre; kabul testi bekliyor | İki ayrı yöntemin sonuçları, veri ayrımı ve ölçülen başarı değerleri |
| US4 — Dosya yapısında AI etiketi incelemesi | 10 | Kısmen hazır | Metin metadata / EXIF taraması hazır; örnek dosya kapsamı genişletilecek. C2PA desteği yok |
| US5 — Kişi sayımı | 10 | YOLOv8n web entegrasyonu ve otomatik testler hazır | Çok kişili ve kişisiz örneklerde kişi tespiti ve sayımı; yüz sayısı ile karıştırılmayacak |
| US6 — Kişilerin yaş tahmini | 10 | YuNet/FairFace entegre; kabul testi bekliyor | Uygun yüzlerde kişiyle ilişkilendirilmiş yaklaşık yaş; tespit edilemeyen yüz için açıklayıcı durum |
| Yazılım şartnamesi / sözleşme | 3 | Planlandı | Kapsam, taraflar, kabul ölçütleri ve ekler |
| TaskBoard | 2 | [GitHub Projects](https://github.com/users/Baharuz/projects/4) üzerinde 19 kart | [Görev dağılımı](#görev-dağılımı) ve teslim için güncel pano ekran görüntüsü |
| UI/UX ve mimari | 2 | Başlangıç hazır | Kullanılabilirlik incelemesi; katmanların geliştirilmesi |
| STD: en az beş test case | 3 | Taslak hazır | Test sonuçları ve kanıtlarıyla tamamlanması |
| En az üç beyaz kutu testi | 5 | Başlangıç testleri hazır | Kapsam ve dal analizleriyle belgelenmesi |
| SonarQube / SourceMonitor | 5 | Planlandı | Analiz ekranı ve bulguların değerlendirilmesi |
| TestBird | 5 | Bu repoda uygulanmadı | Ekipten bir kişinin kabul e-postası / ekran görüntüsü |
| Snake Game | 5 | Bu repoda uygulanmadı | Verilen VB kodu ve altı test case |
| Amiral Battı | 5 | Bu repoda uygulanmadı | Socket tabanlı oyun ve ek dosyalar |
| Labirent ve Fare | 5 | Bu repoda uygulanmadı | RL tabanlı 2D oyun ve ek dosyalar |

Belgede ana özellikler 60, diğer belgeler/kalite 20 ve ek uygulamalar 20 puandır. Kabul testinde hata başına -3, programı çökerten hata için -10 puan belirtilmiştir. Ekip büyüklüğü 2–4 kişidir.

## Görev dağılımı

15 Aralık 2026 tarihinde [canlı panoda](https://github.com/users/Baharuz/projects/4) 5 kart Todo, 4 kart In Progress ve 10 kart Done sütunundaydı.

| Sütun | Görevler | Sonraki adım |
|---|---|---|
| In Progress | [#6](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/6) Kişi sayımı | Tek kişili, çok kişili, kişisiz ve kısmen kapalı örneklerde beklenen ve bulunan kişi sayılarını karşılaştırın. |
| In Progress | [#8](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/8) Yöntem ve veri seçimi | [CIFAKE veri ayrımını](AI_FORENSICS.md) ve veri sızıntısı kontrollerini doğrulayın. |
| In Progress | [#9](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/9) İlk model ve [#10](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/10) ikinci model | [600 görsellik karşılaştırma](AI_FORENSICS.md) için yanlış pozitif ve negatif sayılarını, model sürümlerini ve çalışma sürelerini doğrulayın. |
| Todo | [#4](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/4) Şartname ve [#13](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/13) kalite analizi | Sözleşme eklerini, analiz bulgularını ve ekran görüntülerini hazırlayın. |
| Todo | [#15](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/15) TestBird ve [#18](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/18) Labirent ve Fare | TestBird onayını ve RL ajanının çalıştığını gösteren kanıtları ekleyin. |
| Todo | [#14](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/14) Müşteri kabulü ve teslim | Gerçek modellerle uçtan uca testi ve temiz kurulumu tamamlayın. STD sonuçlarını, pano görüntüsünü ve ek uygulamaları pakete ekleyin. |

**Done** sütunundaki kartlar [#1](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/1), [#2](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/2), [#3](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/3), [#5](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/5), [#7](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/7), [#11](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/11), [#12](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/12), [#16](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/16), [#17](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/17), [#19](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/19). [Arayüz kontrolleri](UI_ACCEPTANCE.md) ve [beyaz kutu testleri](WHITE_BOX_TESTS.md) tamamlandı. Gerçek modellerle müşteri kabulü ayrı izleniyor.

## Geliştirme sırası

1. Dosya yükleme, doğrulama ve metadata incelemesi (bu sürüm).
2. ORB veya AKAZE ile özellik eşleştirme ve manipülasyon incelemesi.
3. Kişi tespiti ve sayımı.
4. Yaş tahmini ve kişiyle eşleştirme.
5. İki AI sahtecilik yöntemi ve karşılaştırmalı değerlendirme.
6. Kalite analizi, şartname, STD ve müşteri kabul testleri.

Her adımın sonuçları gerçek örneklerle ölçülmeli. Başlangıç kapsamı yalnızca görsellerdir; GIF animasyonunun bütün karelerinde model analizi henüz taahhüt edilmemiştir.
