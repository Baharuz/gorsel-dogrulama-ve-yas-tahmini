# US3 model skorlarının tekrarlanması

İlgili belgeler: [AI model değerlendirmesi](AI_FORENSICS.md), [WB07 beyaz kutu testleri](WHITE_BOX_TESTS.md) ve [STD test senaryoları](TEST_CASES.md).

## 24 Aralık 2026 · Yerel denetim

HistGradientBoosting (HGB) ve Random Forest (RF) için aynı 200 görüntünün üç sürümü karşılaştırıldı. Sınıf başına 100 örnek kullanıldı. HGB eşiği 0,44 ve RF eşiği 0,53 olarak model paketlerinden okundu. Aşağıdaki eşik sonuçları, deneysel skorların ana karara katılması durumundaki hatayı göstermek için hesaplandı. Uygulama bu büyük görüntülerde karşılaştırma skorlarını Detectra kararına katmıyor.

| Girdi | Model | Gerçeklerin medyanı | Yapayların medyanı | Yanlış AI / 100 gerçek | Doğru AI / 100 yapay | Doğruluk | ROC-AUC | Farklı skor / 200 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Özgün 32×32 | HGB | 0,0697 | 0,8925 | 28 | 74 | %73 | 0,837 | 189 |
| Özgün 32×32 | RF | 0,1616 | 0,7598 | 17 | 75 | %79 | 0,878 | 197 |
| 256×256 JPEG kalite 85 | HGB | 0,9998 | 0,9999 | 100 | 100 | %50 | 0,644 | 23 |
| 256×256 JPEG kalite 85 | RF | 0,4629 | 0,6172 | 31 | 61 | %65 | 0,699 | 196 |
| 256×256 JPEG kalite 95 | HGB | 0,9990 | 0,9998 | 100 | 100 | %50 | 0,728 | 67 |
| 256×256 JPEG kalite 95 | RF | 0,3950 | 0,5407 | 17 | 53 | %68 | 0,744 | 197 |

HGB, iki yeniden kodlama koşulunda da tüm örnekleri aynı eşik tarafına taşıdı. Özellikle 0,9998 değeri gerçek fotoğraflarda da görüldü. Bu değer, bir fotoğrafın yapay olduğuna dair doğrulanmış bir olasılık olarak yorumlanamaz. RF daha çeşitli değerler üretse de ayırt etme başarısı düştü.

## Ekrandaki skorun yeniden üretilmesi

Yerel Flask istemcisinde dört dosya sırayla yüklendi ve ilk dosya tekrar gönderildi. Kişi ve yaş çağrıları testte devre dışı bırakıldı. Üç AI modeli gerçek ağırlıklarını kullandı. Beş istek de 200 döndürdü.

| Dosya | Detectra | HGB | RF |
| --- | ---: | ---: | ---: |
| 01-ComfyUI.png | 0,9999 | 0,9997 | 0,8938 |
| 02-Canon.jpg | 0,0003 | 0,9998 | 0,9114 |
| 03-Nikon.jpg | 0,0000 | 0,9998 | 0,9162 |
| 04-Etiketsiz.jpg | 0,0643 | 0,9999 | 0,8753 |
| 01-ComfyUI.png tekrar | 0,9999 | 0,9997 | 0,8938 |

Canon örneği ekran görüntüsündeki iki sayıyı aynen üretti. HGB ve RF bütün örneklerde deneysel olarak işaretlendi. API farklı dosyalar için farklı sonuç verdi. Bu dört örnekten Detectra doğruluğu çıkarılamaz.

## Kayıtlı sonuçların bağımsız kontrolü

Mevcut ağırlıklarla 4.000 örnek yeniden değerlendirildi. [Kayıtlı ölçümler](../models/evaluation_summary.json) ve hata matrisleri iki modelde de yeniden üretildi. Eşikler yalnızca 600 örneklik doğrulama kümesinde F1 ölçütüyle seçildi.

| Model | Eğitim doğruluğu (2.800) | İç test doğruluğu (600) | Eşik | İç testte farklı skor (4 ondalık) |
| --- | ---: | ---: | ---: | ---: |
| HGB | %100 | %81,33 | 0,44 | 497 |
| RF | %98,82 | %82,50 | 0,53 | 574 |

İç testte HGB yalnızca 7 görüntüye 0,9998 verdi. RF hiçbirine 0,9114 vermedi. Dört büyük meyve JPEG'inde HGB'nin 0,99979054 ve 0,99981775 değerleri dört basamakta aynı 0,9998 değerine yuvarlandı. Bu örneklerde 39 frekans özelliğinin 33'ü uç dilimlere düştü. Bu bulgu, farklı girişlerin modelden neredeyse aynı yüksek skoru almasıyla uyumlu. Ondalık basamak sayısını artırmak sınıflandırma hatasını gidermez.

Mevcut otomatik testler API sözleşmesini, hata durumlarını ve örnek çıkarımları kapsıyor. Bağımsız bir yüksek çözünürlüklü fotoğraf kümesinde model başarısı için kabul testi bulunmuyor.

## Test kümesinin bağımsızlığı

Eğitim betiği `data/cifake` kökünü taradığı için özgün eğitim ve test klasörlerini aynı havuzda topluyor. Mevcut dosya sırası ve tohum 42 ile yapılan yeniden oluşturmada özgün test klasöründen 480 dosya eğitime, 95 dosya eşik seçimine, 82 dosya iç teste girdi. Dosya sırası sabitlenmediği ve özgün bölme listesi kaydedilmediği için bu sayılar yeniden oluşturulan bölmeye aittir.

İç testteki 600 örneğin ikisi eğitimdeki görüntülerle piksel düzeyinde birebir aynı çıktı. İkisi de FAKE sınıfındaydı. Bu iki kaydın doğruluk hesabındaki toplam ağırlığı 2/600, yani 0,33 yüzde puanıdır. Tek başına bu tekrarlar JPEG deneyindeki düşüşü açıklamıyor.

Arayüz kontrolünde dört farklı yanıt işlendi. İkinci yükleme ve sıfırlama sonrası önceki sonuçlar kalmadı. AI sekmesi ile ek ayrıntılar aynı skoru gösteriyor. Dört basamağa yuvarlama birbirine çok yakın değerleri aynı gösterebiliyor.

## Tekrarlar çıkarılınca

200 görüntünün 8'i yeniden oluşturulan eğitim kümesiyle aynı RGB piksellerine sahipti. Doğrulama kümesiyle örtüşme bulunmadı. Bu sekizini çıkardıktan sonra 93 gerçek ve 99 yapay örnek kaldı.

| Koşul | HGB doğruluğu | HGB yanlış AI | RF doğruluğu | RF yanlış AI |
| --- | ---: | ---: | ---: | ---: |
| Özgün | %71,88 | 28/93 | %78,13 | 17/93 |
| JPEG kalite 85 | %51,56 | 93/93 | %64,58 | 29/93 |
| JPEG kalite 95 | %51,56 | 93/93 | %67,19 | 16/93 |

HGB, kalite 85 koşulunda 93 gerçek örnek için yine 0,9998 medyan skor verdi. Aynı meyve fotoğraflarının farklı çözünürlüklerle sınandığı ayrı deneyde 32 pikselde 0,193–0,268 olan HGB skorları 48 pikselde 0,9978–0,9992 aralığına çıktı. Zaten yüksek skor veren büyük fotoğraflarda JPEG kalitesini değiştirmek çok az fark yarattı. Sonuçlar giriş çözünürlüğüne ve yeniden kodlama geçmişine duyarlılık gösteriyor. Bunlardan tek bir evrensel neden çıkarılamaz.

## Önerilen kabul testi

Özgün test dizinini eğitim ve eşik seçiminden önce ayırın. Aynı sahnenin kopyalarını ve dönüştürülmüş sürümlerini tek grupta tutun. Dosya listelerini ve özetlerini modelle birlikte kaydedin. Kamera fotoğrafları ve farklı üreticilerden yüksek çözünürlüklü yapay görsellerle bağımsız bir değerlendirme yapın. Her çözünürlük ve sıkıştırma grubunda yanlış pozitif oranını ve kaçırılan yapay görselleri ayrı raporlayın. Yeni ölçümler gelene kadar CIFAKE dışındaki skorları ana karardan ayrı tutun.

## Yöntem ve sınırlar

Yerel CIFAKE test klasöründeki dosyalar ada göre sıralandı. Tek bir Python rastgele sayı üreteciyle önce REAL, sonra FAKE klasöründen örnekleme yapıldı. Her görüntü uygulamanın hazırlama işlevinden geçirildi. Kontrolde bu pikseller doğrudan kullanıldı. Diğer iki koşulda aynı pikseller bellekte JPEG olarak kodlanıp yeniden açıldı. Böylece modelin gördüğü boyut her koşulda 256×256 kaldı. Farkı doğuran işlem yeniden JPEG kodlama ve çözmeydi. Dosyaların üzerine yazılmadı.

Eğitim betiği kök dizinden özyinelemeli örnek alabildiği ve kayıtlı bir dosya listesi bulunmadığı için eğitimle örtüşme dışlanamıyor. Bu deney bir dayanıklılık kontrolüdür. Yeni fotoğraflarda genel doğruluğu, Detectra başarısını veya kullanıcının özgün dosyasındaki kesin nedeni ölçmez.

## Yeniden çalıştırma

Proje kökünde etkin Python ortamında aşağıdaki kod kullanılabilir. Farklı skor sayısında dört ondalık basamak kullanılır.

```python
import numpy as np, random, joblib, io
from pathlib import Path
from app.ai_forensics import _prepare_first_frame, extract_spectral_features, extract_spatial_residual_features, DEFAULT_MODEL_DIR, SPECTRAL_MODEL_FILENAME, SPATIAL_MODEL_FILENAME
from sklearn.metrics import roc_auc_score
sets=[sorted(Path('data/cifake/test',label).glob('*.jpg')) for label in ['REAL','FAKE']]
print('sizes',list(map(len,sets)),flush=True)
rng=random.Random(2026)
n=min(100,*map(len,sets))
files=sum([rng.sample(s,n) for s in sets],[])
y=np.repeat([0,1],n)
models=[joblib.load(DEFAULT_MODEL_DIR/f) for f in (SPECTRAL_MODEL_FILENAME,SPATIAL_MODEL_FILENAME)]
for transform in ['native','jpeg85','jpeg95']:
 rows=[[],[]]
 for file in files:
  im=_prepare_first_frame(file.read_bytes())
  if transform!='native':
   buf=io.BytesIO();im.save(buf,format='JPEG',quality=int(transform[-2:]));im=_prepare_first_frame(buf.getvalue())
  for r,fn in zip(rows,[extract_spectral_features,extract_spatial_residual_features]):r.append(fn(im))
 for r,m in zip(rows,models):
  p=m['model'].predict_proba(np.array(r))[:,1]; pred=p>=m['threshold']
  print(transform,type(m['model']).__name__,m['threshold'],'accuracy',np.mean(pred==y),'auc',round(roc_auc_score(y,p),3),'FP',sum(pred[:n]),'TP',sum(pred[n:]),'unique4',len(set(p.round(4))),'median',np.round([np.median(p[:n]),np.median(p[n:])],4),flush=True)
```
