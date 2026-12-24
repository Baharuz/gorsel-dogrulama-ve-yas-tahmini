# Beyaz kutu testleri — Proje II

## Karar yolları ve sonuçlar

[Ana testler](../tests/test_white_box.py), [ORB sınır testleri](../tests/test_white_box_orb.py) ve
[model testleri](../tests/test_white_box_models.py) WB01–WB07 kimliklerini kullanır. Bir kimlik
birden fazla test yöntemini kapsayabilir; kimlik ile test yöntemi bire bir değildir.

24 Aralık 2026'da Python 3.14.4 ile üç dosyadaki **36 testin 36'sı geçti**, atlanan test olmadı.
Proje II'nin en az üç beyaz kutu testi şartı karşılanır. Bu koşuda gerçek YuNet/FairFace yüz
modelleri ile eğitilmiş HGB, RF ve Detectra ağırlıkları yerel olarak çalıştırıldı; WB01–WB05 karar
yolları sahte nesnelerle sınanır.

| ID | Fonksiyon / karar | Girdi ve yol | Beklenen sonuç | Gerçek sonuç |
|---|---|---|---|---|
| WB01 | metadata.text_value | ASCII, BOM'lu UTF-16, BOM'suz BE/LE, JIS, sekiz sıfır baytıyla başlayan UTF-8, sıradan baytlar ve tam sayı | Her değer beklenen metne dönüşür | Sekiz alt durum geçti |
| WB02 | metadata.inspect_metadata | Software=COMFYUI, açıklamada notcomfyui, ICC içinde Midjourney ve ardından boş alanlar | Yalnız Software kanıt üretir, boş girdide eşleşme kalmaz | Alan, comfyui işareti ve COMFYUI alıntısı doğrulandı |
| WB03 | forgery.analyze_copy_move | Beyaz görüntü ve tanımlayıcısı bulunan 15/16/17 nokta | 15 ve 16 noktada erken dönüş, 17 noktada eşleştirici çalışır | Üç sınırda da beklenen karar |
| WB04 | forgery.analyze_copy_move, _find_remote_pairs, _find_consistent_regions | Tohum 42 ile doku, kopya bölge ve sınır çiftleri | Kopyasız girdide görselleştirme yok, kopyada en az 8 tutarlı eşleşme ve JPEG | Karar dalları geçti, JPEG çözüldü ve 700 × 500 boyutu doğrulandı |
| WB05 | analysis.match_faces_to_people → business.face_linker.FacePersonLinker | Tek, örtüşen ve dışarıda kalan yüzler, aynı kişiye iki aday, marj üstü/altı yarışan yüzler | matched / ambiguous / unmatched ve sıra bağımsız tekil atama | Kimlikler 1 / boş / boş; marj altı belirsiz, marj üstü tek eşleşme; iki sırada da aynı sonuç |
| WB06 | face_age.analyze_faces ve face_age.estimate_age | Gerçek YuNet/FairFace ile zidane.jpg ve bus.jpg; sahte dedektör/model ile geçersiz kutu, NaN/±inf güven, NaN piksel/logit, yapay çıktılar | Geçersiz yüzler atlanır; hata unavailable, başarı estimated; tüm çıktılar sonlu ve JSON güvenli | Geçti: gerçek yüzlerde en az 1 yüz, yaş çıkarımı ve kimlik/sıra denetimleri |
| WB07 | ai_forensics.analyze_ai_forgery ve alt fonksiyonları | Gerçek HGB + RF + Detectra ONNX ağırlıkları; sahte olasılık modelleri; NaN logit; bozuk/eksik model yolları | ok+consensus, ok+disagreement, error; eşik 0,65 ve etiket tutarlılığı; 32×32 dışı girdi ana karara katılmaz | Geçti: gerçek skorlar sonlu, eşik sınırları ve hata izolasyonu doğrulandı |

Ayrıntılı karar yolu ve sınır değerleri aşağıdaki bölümlerde, gerçek model sınırları
[WB06 ve WB07 kapsamı](#wb06-ve-wb07-kapsamı) bölümündedir.

### Sınır değerleri ve tamamlayıcı testler

- **WB03** için dedektörün döndürdüğü nokta ve tanımlayıcılar denetlenir.
  Eşleştirici çağrısı 15 noktada engellenmeli, 16 noktada 24 piksel alt sınırıyla yapılmaktadır;
  17 noktada da eşleştirici çağrılır.
- **WB04** gerçek OpenCV Hamming eşleştiricisine bilinen bit farkları verir.
  23 piksel elenir, 24 kabul edilir. Hamming uzaklığı 55 kabul edilir, 56 elenir.
  En yakın iki komşunun uzaklık oranı 54/72 olduğunda eşitlik nedeniyle çift elenir,
  53/72 olduğunda kabul edilir. Yedi çift ya da 14 piksel yayılım yetersizdir.
  Sekiz çift ve 15 piksel yayılımda medyandan 6 piksel sapma kabul edilir.
  İki eksende beşer piksel sapma son çifti eler ve yediye düşen grup reddedilir.
  Kabul edilen grubun kaynak ve hedef kutuları da karşılaştırılır.
- **WB05** tam kapsanan iki yüzün dikey uzaklığını 200 piksel yüksekliğindeki
  kişi kutusunda 39 ve 41 piksel seçer. Skor farkı 0,15 altında kaldığında iki
  yüz de belirsizdir. Fark eşiği aşınca yalnız üstteki yüz eşleşir. Girdi sırasının
  ters çevrilmesi sonucu değiştirmez. Eşit puan ve yedi kişi/dokuz yüz örneği
  [bağımsız sayım testlerinde](../tests/test_face_counts.py) yer alır.
- [US4 testleri](../tests/test_us4_metadata.py) gerçek görüntü kapsayıcılarındaki
  metin alanlarını, [ORB testleri](../tests/test_forgery.py) ise HTTP yanıtını
  ve önizleme boyut sınırını ayrıca kontrol eder.

## Çalıştırma

Depo kökünde, PowerShell ile yalnızca beyaz kutu dosyalarını çalıştırmak için

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p 'test_white_box*.py' -v
```

## Python kapsamı — 24 Aralık 2026

Ölçüm Coverage.py **7.18.0** ile `--branch --source=app,person_detector` kullanılarak yapıldı.
Beyaz kutu ve tam paket koşuları **ayrı süreçlerde** çalıştırıldı; `COVERAGE_FILE` geçici dizine
yönlendirildiği için proje deposunda `.coverage` dosyası oluşmadı (`data_file=None` davranışı).
Python 3.14.4.

```powershell
$env:COVERAGE_FILE = Join-Path $env:TEMP 'wb.coverage'
.\.venv\Scripts\python.exe -B -m coverage run --branch --source=app,person_detector -m unittest discover -s tests -p 'test_white_box*.py'
.\.venv\Scripts\python.exe -m coverage report -m

$env:COVERAGE_FILE = Join-Path $env:TEMP 'full.coverage'
.\.venv\Scripts\python.exe -B -m coverage run --branch --source=app,person_detector -m unittest discover -s tests
.\.venv\Scripts\python.exe -m coverage report -m
```

| Koşu | Test | Geçen / atlanan | Satır | Dal | Birleşik |
|---|---|---:|---:|---:|---:|
| Beyaz kutu (`-p 'test_white_box*.py'`) | 36 | 36 / 0 | 1016/1709 = %59,45 | 187/446 = %41,93 | 1203/2155 = **%55,82** |
| Tam paket (`discover -s tests`) | 112 | 112 / 0 | 1473/1709 = %86,19 | 321/446 = %71,97 | 1794/2155 = **%83,25** |

Birleşik oran Coverage.py'nin rapor değeridir: `(kapsanan satır + kapsanan dal) /
(tüm satır + tüm dal)`.

| Modül | WB06/WB07 beyaz kutu | Tam paket |
|---|---|---|
| `app/face_age.py` (WB06) | 117/131 satır, 36/46 dal | 117/131 satır, 36/46 dal |
| `app/ai_forensics.py` (WB07) | 192/207 satır, 31/36 dal | 196/207 satır, 33/36 dal |

### Payda neden değişti

24 Aralık 2026'daki `develop2` **1a9401c** ölçümünde payda 1647 satır / 406 daldı
(WB7: 871/1647 satır, 130/406 dal, birleşik %48,76; tam paket 81 test,
1411/1647 satır, 284/406 dal, birleşik %82,56). Güncel ağaçta payda **1709 satır /
446 daldır (+62 satır, +40 dal)**. Fark, ölçülen Python kaynaklarında (test dosyaları
kapsama girmez) o tarihten sonra yapılan iki değişiklikten gelir: NaN/±inf koruması
(`app/face_age.py` +63/−8, `app/ai_forensics.py` +30/−3) ve `_validate_face_box` /
`_describe_face` ham kutu kesişimi ile güven aralığı düzeltmesi. Yeni doğrulama
fonksiyonları ve karar kontrolleri ölçülen ifade/dal sayısını artırdı; beyaz kutu testleri
bu satırların çoğunu kapsadığı için WB birleşik oranı %48,76'dan %55,82'ye yükseldi. `person_detector.py`
ve diğer `app` modülleri bu arada değişmedi; JS/HTML kapsama dahil değildir.

### Önceki ölçümler (tarihsel, güncel değildir)

- **1a9401c (develop2):** WB (7 aile) 871/1647 satır, 130/406 dal, birleşik %48,76; tam paket
  81 test, 1411/1647 satır, 284/406 dal, birleşik %82,56.
- **6 Aralık 2026 (9 test dosyası, Python 3.13.7):** 43 test geçti, 2 atlandı, 0 hata.
  Coverage.py 7.18.0 ile 484/545 = %88,81 satır, 114/136 = %83,82 dal, birleşik %87,81.
  Belgelerde geçen "%89" yalnız **satır** oranının yuvarlanmış hâlidir; birleşik oran
  değildir ve güncel paketi temsil etmez.

| Dosya (6 Aralık 2026) | Satır | Dal |
|---|---:|---:|
| `app/__init__.py` | 27/27 | 3/4 |
| `app/ai_forensics.py` | 108/110 | 10/10 |
| `app/analysis.py` | 73/73 | 18/18 |
| `app/copy_move.py` | 49/50 | 21/22 |
| `app/face_age.py` | 52/89 | 9/18 |
| `app/forgery.py` | 67/69 | 27/30 |
| `app/metadata.py` | 26/28 | 16/20 |
| `app/people.py` | 23/25 | 1/2 |
| `person_detector.py` | 59/74 | 9/12 |

## 7 WB ailesi ve test yöntemleri

| Aile | Test dosyası ve yöntem sayısı | Kapsam |
|---|---|---|
| WB01 | `test_white_box.py` — 1 | `metadata.text_value` kodlamaları |
| WB02 | `test_white_box.py` — 1 | `metadata.inspect_metadata` işaret/bağlam ayrımı |
| WB03 | `test_white_box.py` 1 + `test_white_box_orb.py` 1 | Özellik/nokta eşikleri ve erken dönüş |
| WB04 | `test_white_box.py` 1 + `test_white_box_orb.py` 2 | Hamming, oran, yayılım ve bölge birleştirme sınırları |
| WB05 | `test_white_box.py` — 2 | Yüz-kişi eşleştirme ve rakip aday marjı |
| WB06 | `test_white_box.py` 1 + `test_white_box_models.py` 13 | Yüz tespiti/yaş çıkarımı, NaN/±inf ve JSON güvenliği |
| WB07 | `test_white_box.py` 1 + `test_white_box_models.py` 12 | AI sahtecilik modelleri, eşik/etiket, 32×32 sınırı ve izolasyon |

**1a9401c sonrası yeni test yöntemleri**

- `test_white_box_orb.py`: `test_wb03_feature_threshold_counts_points_and_descriptors`,
  `test_wb04_*` (2 yöntem) — yeni dosya.
- `test_white_box_models.py`: WB06 için 13 yöntem (gerçek YuNet/FairFace, sahte dedektör,
  NaN/±inf kutu-güven-piksel-logit, `allow_nan=False`), WB07 için 12 yöntem (gerçek HGB/RF,
  gerçek Detectra ONNX, eşik/etiket, NaN logit, eksik/bozuk model) — yeni dosya.
- `test_white_box.py`: `test_wb05_competing_faces_above_and_below_margin_in_both_orders`
  yeni; WB01/02/04/06 yöntemleri ek alt senaryolarla güçlendirildi (BOM'suz BE/LE, JIS,
  sekiz sıfır baytlı UTF-8; alan/işaret/alıntı; JPEG 700 × 500; `analysis_size`).

## WB06 ve WB07 kapsamı

- **WB06 (`app/face_age.py`)** gerçek YuNet ve FairFace ağırlıklarıyla `zidane.jpg` ve
  `bus.jpg` üzerinde en az bir yüz bulmayı, gerçek yaş tahminini, yüz sırasını ve kimlik
  eşleşmesini doğrular; ayrıca sahte dedektör/model ile geçersiz kutu, pozitif olmayan
  genişlik/yükseklik, NaN/±inf güven, NaN piksel/logit ve sonlu olmayan olasılık
  durumlarında yüzün atlanmasını ve yaşın `unavailable`/`null` kalmasını sınar.
  Çıktıların `json.dumps(..., allow_nan=False)` ile serileşmesi denetlenir.
- **WB07 (`app/ai_forensics.py`)** gerçek HGB ve RF ağırlıklarını 32×32 yapay
  gradyan/gürültü görsellerinde, gerçek Detectra ONNX modelini yapay gradyan
  görselinde ve `tests/fixtures` fotoğrafında çalıştırır; eşik 0,65 sınırında etiket
  tutarlılığını, iki modelin ayrışma durumunu, NaN logitin hata olarak yalıtılmasını,
  bozuk/eksik model dosyasında `status: error` dönmesini ve 32×32 dışı girdinin yalnız
  `experimental` skor üretip ana karara katılmamasını doğrular.
- **Gerçek model sınırları:** bu testler modelin sözleşmesini, sonluluğunu ve karar
  sınırlarını denetler; model başarımını veya gerçek veri doğruluğunu ölçmez. Yaş ve
  sahtecilik skorları model çıktısıdır, yaş aralıkları için gerçek etiket yoktur.
  HGB/RF yalnız 32×32 kaynaklı CIFAKE görsellerinde sınanmıştır; 32×32 dışı girdilerde
  `validated_input=false` ve `contributes_to_decision=false` kalır. Detectra eşiği ve
  etiketi model kartındaki 0,65 değerine bağlıdır.
- **US3 notu:** US3 kapsamındaki iç testler bağımsız doğruluk ölçümü değildir; skor
  yorumu ve gerçek örnek denetimi [US3 skor denetimi](US3_SKOR_DENETIMI.md) belgesindedir.

Bu belge tarayıcı (Edge) kabul testlerini kapsamaz; STD TC08/TC10 ve Edge senaryoları
için burada sonuç iddiası yoktur. İlgili belgeler: [STD test senaryoları](TEST_CASES.md), [SonarQube kalite analizi](SONARQUBE.md).
