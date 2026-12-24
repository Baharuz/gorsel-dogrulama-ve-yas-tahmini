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
