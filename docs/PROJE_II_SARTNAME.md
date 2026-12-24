# Görsel İz yazılım şartnamesi ve kabul protokolü

**Taslak · 24 Aralık 2026 · develop2**

Bu metin, “Proje II (1).docx” kapsamındaki teknik teslimi tanımlar. Teslim eden proje ekibi aşağıda listelenmiştir; kabul eden ders sorumlusu adı ile onay tarihleri henüz kaydedilmedi. Metin imzalanmış bir sözleşme değildir.

## Proje ekibi

- Bahar Uz (`242802048`)
- Haktan Tekinel (`242802031`)
- Selen Ülke (`242802027`)
- Sümeyye Karabulut (`2628002009`)

## Teslim ve sorumluluklar

Proje ekibi yerel Flask uygulamasını, çalıştırma yönergelerini, kullanılan modellerin kaynak bilgilerini, test kodlarını ve sonuç kanıtlarını teslim eder. Değerlendirici, aşağıdaki senaryoları aynı sürüm üzerinde çalıştırır. Karşılanmayan her ölçüt için girdi, beklenen sonuç, gerçekleşen sonuç ve sürüm kaydedilir. Düzeltme sonrasında ilgili senaryo ve regresyon paketi yeniden çalıştırılır.

## İşlevsel kabul ölçütleri

| İster | Deneme | Kabul koşulu |
| --- | --- | --- |
| US1 | JPEG, PNG, GIF, bozuk dosya ve sınırı aşan görsel yükle | İçeriği geçerli dosyalar açılır. 10 MiB veya 20 milyon piksel sınırını aşan dosyalar reddedilir. |
| US2 | Özgün ve kopyalanmış meyve görsellerini karşılaştır | ORB kopyalanmış bölge çiftini işaretler. Şüpheli bölgeler görüntünün sınırları içinde çizilir. |
| US3 | Modeller kurulu iken durağan bir JPEG incele | En az iki farklı algoritmanın sonuçları, yöntemleri ve sınırlamaları ayırt edilebilir. Desteklenmeyen girdide güvenilirlik iddiası bulunmaz. |
| US4 | AI araç adı içeren EXIF ile etiketsiz dosyayı karşılaştır | Eşleşme ve kaynak alan gösterilir. Etiket yokluğu özgünlük kanıtı sayılmaz. |
| US5 | Kişili ve kişisiz örnekleri incele | Kişi sayısı ve kutular gösterilir. Algılayıcı başarısız olursa kullanıcıya bilgi verilir. |
| US6 | Yüzlü ve yüzsüz örnekleri incele | Algılanan yüzler için yaş aralığı gösterilir. Belirsiz kişi eşleşmesi ve tahmin yapılamayan durumlar belirtilir. |

## İşletim ve veri işleme

Görseller yalnızca yerel analiz sunucusuna gönderilir. Uygulama kalıcı görsel arşivi oluşturmaz. Kabul kanıtlarında yalnızca proje test görselleri kullanılır. Yaş tahminleri ve sahtecilik işaretleri hatalı olabilir. Sistem kimlik veya özgünlük belgesi üretmez.

## Ekler ve teslim kanıtları

1. [Kurulum](../README.md), [mimari ve API](MIMARI.md), [AI model değerlendirmesi](AI_FORENSICS.md)
2. [Görev panosu](https://github.com/users/Baharuz/projects/4) ve [ister takibi](REQUIREMENTS.md)
3. [STD test senaryoları](TEST_CASES.md), [beyaz kutu testleri](WHITE_BOX_TESTS.md) ve [otomatik testler](../tests/)
4. [Referans ekranları](evidence/gorsel-iz/reference/), [uygulama ekranları ve ölçümler](evidence/gorsel-iz/application/)
5. [SonarQube kayıtları](SONARQUBE.md): `develop2` dalında 24 Aralık 2026 tarihli tarama doğrulandı (Quality Gate **PASSED / OK**, %83,8 kapsam, 0 hata, 0 kod kokusu, 0 açık, 0 güvenlik inceleme noktası, %0,0 kopyalama, 4105 `ncloc`).

| Onay | Ad ve tarih | Karar ve varsa açık maddeler |
| --- | --- | --- |
| Teslim eden | Bahar Uz, Haktan Tekinel, Selen Ülke, Sümeyye Karabulut — Tarih bekleniyor | Teknik teslim ve doğrulama kanıtları hazır |
| Kabul eden | Bekleniyor | Bekleniyor |
