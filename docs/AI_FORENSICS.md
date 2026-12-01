# AI Tabanlı Görsel Sahtecilik Tespiti — US3 Raporu

## 1. Veri Seti ve Veri Ayrımı

- **Veri Seti:** CIFAKE: Real and AI-Generated Synthetic Images (Bird & Lotfi, IEEE Access / Kaggle — MIT Lisansı)
- **Sınıflar:** Doğal görseller (`REAL` = 0, CIFAR-10 kaynaklı) ve Stable Diffusion v1.4 ile üretilmiş sentetik görseller (`FAKE` = 1)
- **Örnekleme ve Ayrım (`random_state=42`, katmanlı/stratified ayrım):**
  - Toplam: 4.000 dengeli görsel (2.000 `REAL`, 2.000 `FAKE`)
  - **Eğitim (%70):** 2.800 görsel
  - **Validasyon (%15):** 600 görsel (F1 skorunu maksimize eden karar eşiği seçimi için)
  - **Test (%15):** 600 görsel (her iki algoritmanın hiç görmediği ortak kıyaslama kümesi)

## 2. Kullanılan İki Bağımsız Algoritma

1. **Algoritma 1 — 2D-FFT Frekans Spektrumu + HistGradientBoosting (`spectral_2dfft_hgb.joblib`):**
   - Görsel 256×256 boyutuna getirilir, 2D Hann penceresi uygulanarak 2D Hızlı Fourier Dönüşümü (FFT) hesaplanır.
   - 32 radyal frekans halkası (Azimuthal Power Spectrum), düşük/orta/yüksek frekans enerji oranları, spektral eğim ve yüksek frekans tepe oranlarından oluşan 39 öznitelik çıkarılarak `HistGradientBoostingClassifier` ile sınıflandırılır.
2. **Algoritma 2 — Çok Ölçekli Gürültü Artığı + Random Forest (`spatial_residual_rf.joblib`):**
   - Medyan (`size=3`) ve Gaussian (`radius=1.2`) yüksek geçiren süzgeçler ile sahne içeriği bastırılarak yüksek frekanslı gürültü artığı (noise residual) izole edilir.
   - Kanal bazlı ortalama mutlak sapma, standart sapma, kurtosis, skewness, RGB kanal korelasyonları ve 16×16 yerel blok gürültü homojenliğinden oluşan 27 öznitelik `RandomForestClassifier` ile sınıflandırılır.

## 3. Aynı Test Kümesi Üzerinde Başarı Karşılaştırması

| Algoritma                                 | Accuracy | Precision | Recall | F1-Score | ROC-AUC | Eşik |
| ----------------------------------------- | -------: | --------: | -----: | -------: | ------: | ---: |
| 1. 2D-FFT Spectral (HistGradientBoosting) |   0.8133 |    0.8092 | 0.8200 |   0.8146 |  0.8889 | 0.44 |
| 2. Noise Residual (Random Forest)         |   0.8250 |    0.8421 | 0.8000 |   0.8205 |  0.9072 | 0.53 |

**Karşılaştırma Değerlendirmesi:**

- **Noise Residual (RF)** algoritması genel doğruluk (%82,50), Precision (%84,21), F1-Score (0,8205) ve ROC-AUC (0,9072) değerlerinde daha yüksek performans göstermiş; gerçek görsellere yanlış alarm verme oranını daha düşük tutmuştur.
- **2D-FFT Spectral (HGB)** algoritması daha yüksek Recall (%82,00) elde ederek yapay zekâ üretimi görselleri yakalamada daha hassas davranmıştır.
- İki yöntem farklı matematiksel uzaylarda (frekans vs. uzamsal gürültü) çalıştığı için `app/ai_forensics.py` her iki tahmini ayrı ayrı raporlar ve ortak uzlaşı (`consensus`) bilgisini üretir.

## 4. Kurulum ve Çalıştırma Yönergesi

```bash
pip install -r requirements.txt
python scripts/train_ai_forensics.py --data-dir data/cifake --max-per-class 2000
python -m unittest discover -s tests -v
```
