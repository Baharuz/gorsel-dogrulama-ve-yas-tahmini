# US3 • Aynı 200 görselde üç model

24 Aralık 2026 tarihli çalışmada üç model aynı 100 gerçek ve 100 yapay görseli değerlendirdi. Pozitif sınıf AI üretimidir. Her model kendi kayıtlı eşiğini kullandı. Test sonuçlarına bakılarak eşik ayarlanmadı.

| Model | Eşik | Doğruluk | Kesinlik | Duyarlılık | F1 | Gerçeği AI saydı | AI görseli kaçırdı |
|---|---:|---:|---:|---:|---:|---:|---:|
| Detectra | 0,65 | %92,50 | %90,48 | %95,00 | %92,68 | 10 | 5 |
| HGB | 0,44 | %50,00 | %50,00 | %100,00 | %66,67 | 100 | 0 |
| RF | 0,53 | %50,00 | %50,00 | %100,00 | %66,67 | 100 | 0 |

## Yorumlama

Detectra 200 görüntünün 185’ini doğru sınıflandırdı. HGB ve RF bütün görüntülere AI dedi. Her iki modelin %100 duyarlılığı bu nedenle tek başına başarı göstergesi değildir.

HGB ve RF, 32×32 CIFAKE ile eğitildi. Bu tablodaki deneysel sonuçlar büyük görüntülerde ana karara katılmaz. Uygulama bu üç skoru ortalamaz. [Önceki JPEG deneyi](US3_SKOR_DENETIMI.md) yüksek HGB skorlarının gerçek fotoğraflarda da görülebildiğini gösteriyor.

Kaynak [eddyfox8812/ai-vs-real-2k-images](https://huggingface.co/datasets/eddyfox8812/ai-vs-real-2k-images/tree/57609fdb2c9d0893f5bdc7181d09fead498e80e5/test) veri kümesinin test bölümüdür. Etiketler veri sağlayıcısından alındı. AI örneklerinin tamamı 1024×1024, gerçek örnekler farklı boyutlardadır. Çözünürlük, sıkıştırma ve kaynak farklılıkları sonuçları etkileyebilir. Eğitim verileriyle örtüşme dışlanamadı. Bu ölçüm genel doğruluk garantisi vermez.

## Tekrar çalıştırma

Kaynakta sıralanmış dosya adlarından Python Random(42) ile önce ai, ardından real klasöründen 105'er aday seçildi. Her sınıfta ada göre ilk 100 farklı RGB görüntüsü kullanıldı. Uygulamanın normal ön işlemesi korundu. Dosyalar repoya eklenmedi.

[Sonuç ve dosya listesi](US3_EVALUATION.json) her dosya için göreli yol ve SHA-256 içerir. Hata matrislerinde satırlar gerçek sınıfı, sütunlar tahmini gösterir. Sıra her iki eksende de gerçek ve yapay şeklindedir.

Veri kümesinin test klasörünü data/eval/test altına indirdikten sonra repo kökünde çalıştırın.

```bash
python -m scripts.evaluate_ai_models data/eval/test --manifest docs/US3_EVALUATION.json
```

Farklı bir küme için ai ve real alt klasörleri bulunan dizini verip --manifest seçeneğini kaldırın. Eksik örnekler, değişen dosyalar ve başarısız model çağrıları ölçümü durdurur.

## ONNX doğrulaması ve ikinci veri kümesi

24 Aralık 2026 tarihinde ilk 200 dosyanın SHA-256 özetleri ve üç modelin hata matrisleri tekrar doğrulandı. İkinci ölçüm için [itsLeen/real_ai_images test bölümü](https://huggingface.co/datasets/itsLeen/real_ai_images/tree/1633a0d73c6e6ab9fe015e486cb65589b050686b/data) kullanıldı. Parquet sınıf adlarına göre 81 AiArtData ve 65 RealArt örneği değerlendirildi. Boyut ve EXIF yönü düzeltilmiş RGB piksellerine göre 346 görsel arasında birebir kopya bulunmadı. Benzer sahneler ve eğitim verisiyle örtüşme ayrıca kontrol edilmedi.

| Sanat kümesi | Doğruluk | Kesinlik | Duyarlılık | F1 | Gerçeği AI saydı | AI görseli kaçırdı |
|---|---:|---:|---:|---:|---:|---:|
| Detectra | %79,45 | %80,72 | %82,72 | %81,71 | 16/65 | 14/81 |
| HGB | %55,48 | %55,48 | %100 | %71,37 | 65/65 | 0/81 |
| RF | %56,16 | %55,86 | %100 | %71,68 | 64/65 | 0/81 |

Detectra ilk kümede 185/200, sanat kümesinde 116/146 doğru karar verdi. Eşik her iki çalışmada da 0,65 olarak korundu. Farklı içerik türlerinde sonuçlar değişiyor. Skor kalibrasyonu ölçülmedi. Bir görsel için gösterilen yüzde, kararın doğru olma garantisini vermez. [Metrikler ve hatalı örnekler](US3_EXTERNAL.json) ilk kümede dosya adlarını, ikinci kümede sıfırdan başlayan Parquet satır numaralarını içerir.

Flask test istemcisiyle ilk kümeden sınıf başına ada göre ilk beş dosya /api/analyze ucuna yüklendi. 10 isteğin tamamında gerçek model raporu, ai_forensics ve ai_forgery alanları eşleşti. Bu dosyalar 200 örneğin parçasıdır. API kontrolü ek bir doğruluk ölçümü sayılmaz.

### Yeniden çalıştırma

API testi için proje bağımlılıkları yeterlidir. İkinci veri kümesini okumak için ayrıca pyarrow gerekir. Test dosyasını yukarıdaki kaynaktan data/eval/test-00000-of-00001.parquet konumuna kaydedin.

```bash
python -m scripts.check_detectra_api data/eval/test
python -m pip install pyarrow
python -m scripts.evaluate_detectra_external data/eval/test data/eval/test-00000-of-00001.parquet
```

MODEL_DIR Flask ayarı hem model keşfi hem de analizde kullanılır. /api/health içindeki models.detectra dosya varlığını, models.onnxruntime ise çalışma zamanının yüklenebilmesini gösterir. Sağlık kontrolü çıkarım yapmaz. Bozuk bir ONNX dosyasında ana sonuç hata olarak döner. Çalışma zamanı yüklenemediğinde ana skor verilmez. Her iki durumda da karşılaştırma modelleri bağımsız çalışabilir.
