# Proje II — İster Takibi

Güncel kaynak “Proje II (1).docx” için [şartname ve kabul ölçütleri](PROJE_II_SARTNAME.md) hazırlandı. Bu dosyadaki önceki sürüm tablosu tarihsel kayıt olarak korunur. Ek oyunlar ve TestBird, yeni belgede yer almıyor.

## Proje ekibi

- Bahar Uz (`242802048`)
- Haktan Tekinel (`242802031`)
- Selen Ülke (`242802027`)
- Sümeyye Karabulut (`2628002009`)

## Güncel US2 kapsamı

Görsel içindeki kopyalanmış bölgeler ORB ile aranır. API, `forgery` ve `copy_move` sonuçlarını döndürür. Önceki sürümdeki ikinci algılayıcı ve `akaze` alanı kaldırıldı.

## Güncel test ve kapsam durumu — 24 Aralık 2026

- **Beyaz kutu:** 7 aile (WB01–WB07), üç dosyada 36 test; 36 geçti, 0 atlandı, 0 hata.
- **Tam paket:** 112 test; 112 geçti, 0 atlandı, 0 hata.
- **Kapsam (Coverage.py 7.18.0, `--branch --source=app,person_detector`, ayrı süreçler):**
  beyaz kutu 1016/1709 satır (%59,45), 187/446 dal (%41,93), birleşik **%55,82**;
  tam paket 1473/1709 satır (%86,19), 321/446 dal (%71,97), birleşik **%83,25**.
- **Payda:** önceki `develop2` 1a9401c ölçümünde 1647 satır / 406 daldı; aradaki tek Python
  kaynak değişiklikleri NaN/±inf koruması ve ham kutu kesişimi/güven aralığı düzeltmesi
  (`app/face_age.py`, `app/ai_forensics.py`) paydayı +62 satır / +40 dal artırdı. Test dosyaları kapsama girmez.
- **Eski "%89" değeri:** 6 Aralık 2026'daki 9 dosyalı ölçümün (43 geçti, 2 atlandı)
  yalnız **satır** oranıdır (484/545 = %88,81); birleşik oran %87,81'dir ve güncel değildir.
- **US3:** iç test sonuçları bağımsız doğruluk ölçümü değildir; skor yorumu
  [US3 skor denetiminde](US3_SKOR_DENETIMI.md) yer alır.
- Ayrıntılar ve gerçek model sınırları [beyaz kutu belgesinde](WHITE_BOX_TESTS.md).
- STD TC08/TC10 ve Edge tarayıcı kabulü bu belgede sonuçlandırılmamıştır.

## 22 Aralık tarihli önceki sürüm

Durum sütunu 22 Aralık 2026'da `main` dalında çalıştırılan testlerle doğrulanmıştır: 45 test çalıştı, 43 geçti, 2 atlandı; o tarihteki kapsam 484/545 satır (%88,81), 114/136 dal (%83,82),
birleşik %87,81'dir. Belgelerde geçen "%89" yalnız satır oranıdır. Dört modül de (iki AI algoritması, kişi sayımı, yaş tahmini) arayüzde çalışır durumda. Ek uygulamalardan Amiral Battı yalnızca `dev` dalında bulunmaktadır. Güncel sayılar yukarıdaki bölümdedir.

| İster | Puan | Mevcut durum | Sonraki kabul ölçütü |
|---|---:|---|---|
| US1 — GIF, JPEG vb. dosya girişi | 10 | **Tamamlandı.** JPEG/PNG/GIF kabulü, EXIF yönü düzeltme, 10 MB / 20 MP sınırı, bozuk ve desteklenmeyen dosya hataları. 11 otomatik test geçiyor | Doğrulandı |
| US2 — SIFT/SURF/AKAZE/ORB ile sahtecilik tespiti | 10 | **Tamamlandı.** Yalnız ORB çalışıyor; ikinci algılayıcı ve AKAZE kaldırıldı (22 Aralık 2026 durumu). Şüpheli eşleşmeler görselleştiriliyor. Gerçek ve değiştirilmiş fotoğraflarla dört kanıt testi geçiyor ([kanıtlar](evidence/)) | Doğrulandı |
| US3 — En az iki AI algoritmasıyla sahtecilik tespiti | 10 | **Tamamlandı.** 2D FFT + renk histogramı ile %81,33, gürültü kalıntısı + RF ile %82,50 doğruluk (600 görsel, ROC-AUC 0,89–0,91). İki model web API ve arayüzüne entegre ([ayrıntı](AI_FORENSICS.md)); skor yorumu [US3 denetiminde](US3_SKOR_DENETIMI.md) | Doğrulandı |
| US4 — Dosya yapısında AI etiketi incelemesi | 10 | **Tamamlandı (C2PA hariç).** EXIF/XMP metin taraması, altı otomatik test | C2PA imza doğrulaması kapsam dışı |
| US5 — Kişi sayımı | 10 | **Tamamlandı.** YOLOv8n entegrasyonu, kişi–yüz ayrımı, kişisiz görselde sıfır sayımı; yedi otomatik test geçiyor | Doğrulandı |
| US6 — Kişilerin yaş tahmini | 10 | **Tamamlandı.** YuNet + FairFace; yüz bulunamayan, model hatası ve NaN/±inf durumları test edildi. Gerçek modellerle zidane.jpg ve bus.jpg üzerinde beyaz kutu testi var (WB06); yaş doğruluğu ölçülmedi | Gerçek fotoğrafla uçtan uca test eklenmeli |
| Yazılım şartnamesi / sözleşme | 3 | **Yok** — panoda Todo (#4) | Kapsam, taraflar, kabul ölçütleri ve ekler |
| TaskBoard | 2 | [GitHub Projects](https://github.com/users/Baharuz/projects/4) üzerinde 19 kart | [Görev dağılımı](#görev-dağılımı) ve teslim için güncel pano ekran görüntüsü |
| UI/UX ve mimari | 2 | **Tamamlandı.** Masaüstü ve mobil kabul görüntüleri ([kabul](UI_ACCEPTANCE.md)) | Doğrulandı |
| STD: en az beş test case | 3 | **Tamamlandı.** 17 test case ve sonuçları ([STD](TEST_CASES.md)) | Doğrulandı |
| En az üç beyaz kutu testi | 5 | **Tamamlandı.** 7 aile (WB01–WB07), 36 beyaz kutu testi; tam paket 112 test. Beyaz kutu birleşik kapsam %55,82 (1016/1709 satır, 187/446 dal), tam paket %83,25 (1473/1709, 321/446); 24 Aralık 2026 ölçümü ([ayrıntı](WHITE_BOX_TESTS.md)) | Doğrulandı |
| SonarQube / SourceMonitor | 5 | **Tamamlandı.** `develop2` üzerinde 24 Aralık 2026 taraması (SonarQube Community Build `26.12.0.136340`): 4105 `ncloc`, **Quality Gate PASSED (OK)**, %83,8 kapsam (yeni kod %82,9 ≥ %80,0), 0 hata, 0 kod kokusu, 0 açık, 0 güvenlik inceleme noktası, %0,0 kopyalama; 112 Python `unittest` ve 21 JS `node:test` (%88,03 JS satır kapsamı) geçti ([ayrıntı ve komutlar](SONARQUBE.md)) | Doğrulandı |
| TestBird | 5 | Bu repoda uygulanmadı | Ekipten bir kişinin kabul e-postası / ekran görüntüsü |
| Snake Game | 5 | Bu repoda uygulanmadı | Verilen VB kodu ve altı test case |
| Amiral Battı | 5 | **`dev` dalında hazır** — socket tabanlı oyun ve test case ekleri; `main` dalına alınmadı | `dev` ile `main` birleştirilmeli |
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
2. ORB ile özellik eşleştirme ve manipülasyon incelemesi (AKAZE kaldırıldı).
3. Kişi tespiti ve sayımı.
4. Yaş tahmini ve kişiyle eşleştirme.
5. İki AI sahtecilik yöntemi ve karşılaştırmalı değerlendirme.
6. Kalite analizi, şartname, STD ve müşteri kabul testleri.

Her adımın sonuçları gerçek örneklerle ölçülmeli. Başlangıç kapsamı yalnızca görsellerdir; GIF animasyonunun bütün karelerinde model analizi henüz taahhüt edilmemiştir.
