# Yazılım Kalite Analiz Raporu

## 1. Proje ve teslim ölçütü

- **Proje:** Görsel Doğrulama ve Yaş Tahmini
- **İster:** Yazılım Kalite Kısmı — SonarQube ana sayfa analiz çıktısı veya
  SourceMonitor Kiviat Grafiği ve Block Histogram (**5 puan**)
- **Seçilen araç:** SonarQube Community Build
- **Analiz tarihi:** 21 Aralık 2026
- **Proje anahtarı:** `gorsel-dogrulama-ve-yas-tahmini`

Bu rapor SonarQube taramasının kapsamını, ölçülen sonuçları ve teslim
gereksinimi açısından kalan işleri bir araya getirir. SourceMonitor alternatif
bir araç olduğu için ayrıca çalıştırılmamıştır.

## 2. SonarQube projeye erişebiliyor mu?

SonarQube Scanner tarama sırasında bu bilgisayardaki depo dosyalarını okudu ve
analiz sonuçlarını yerel SonarQube sunucusuna gönderdi. Bu işlem sürekli/canlı
bir bağlantı değildir: Sunucu kaynak depoyu izlemeye devam etmez; yeni kod
değişiklikleri için Scanner'ı yeniden çalıştırmak gerekir.

Bilgisayar kapatıldıktan sonra yerel sunucuya ulaşılamamıştı. Bu rapor
hazırlanırken sunucu yeniden başlatıldı ve Overview ekran görüntüsü alındı.
Aşağıdaki analiz metrikleri 21 Aralık 2026 tarihindeki taramaya aittir;
sunucunun yeniden başlatılması yeni bir analiz çalıştırmaz. Analiz geçmişinin
erişilebilirliği, yerel SonarQube veri dizininin korunmasına bağlıdır.

Bu sonuçlar tarihsel bir anlık görüntüdür. Tarama sonrasında uygulama ve test
kodu değişti; `sonar-project.properties` da coverage raporunu içerecek şekilde
güncellendi. Bu nedenle aşağıdaki eski ölçümler güncel kaynak kodun veya yeni
tarama yapılandırmasının sonucu olarak yorumlanmamalıdır. Yeni yapılandırma ile
tarama henüz doğrulanmadı.

### Analiz kapsamı

`sonar-project.properties` dosyasına göre SonarScanner kaynak olarak
`app/`, `scripts/`, `run.py` ve `person_detector.py` yollarını; test olarak
`tests/` dizinini tarar.

| Kapsam | Durum |
|---|---|
| `app/` uygulama kaynakları | Dahil |
| `scripts/` | Dahil |
| `run.py`, `person_detector.py` | Dahil |
| `tests/` | Test kodu olarak dahil |
| `.venv/`, `models/`, önbellekler, YOLO `.pt` ağırlıkları | Hariç |
| README ve Markdown dokümanları | Kod analizi kapsamı dışında |

Kaydedilen tarama notunda **19 dosyanın indekslendiği**, dil sayılarının ise
16 Python ve 2 JavaScript olduğu yazıyor. Bu dil sayıları 18 dosya eder; fark
bu rapor hazırlanırken bağımsız olarak açıklığa kavuşturulamadı. Dosya
sayılarını yeniden tarama çıktısı görülene kadar doğrulanmamış kabul edin.
“Tüm proje” ifadesi de tüm depo dosyalarının analiz edildiği anlamına gelmez.
Uygulama kaynakları ve testler tarandı; model ağırlıkları ve dokümanlar
kod analizi kapsamı dışındaydı.

SonarQube yapılandırılmış uygulama ve test kodunu analiz edebilir; tüm depo
dosyalarını veya model ağırlıklarını analiz etmez ve depoyu sürekli izlemez.
Yeni değişikliklerin sonuçlara yansıması için Scanner yeniden çalıştırılmalıdır.

## 3. Araç ve yöntem

- **Sunucu:** SonarQube Community Build 26.12.0.136340
- **Tarayıcı:** SonarScanner CLI 8.5.0.16571
- **Yapılandırma:** Depo kökündeki `sonar-project.properties`
- **Quality Gate:** Varsayılan Sonar Quality Gate
- **Sonuç:** Analiz sunucuya başarıyla yüklendi ve tamamlandı.

## 4. Sonuç özeti

| Ölçüt | Sonuç |
|---|---:|
| Quality Gate | **Passed** |
| Kod satırı | 1.2k |
| Açık Security etkili issue | **1 — High** |
| Security rating | **D** |
| Reliability issues / rating | 0 / A |
| Maintainability issues / rating | 0 / A |
| Coverage | **%0.0** |
| Lines to cover | 708 |
| Duplications | %0.0 |
| Security hotspots | 0 |

### SonarQube ana sayfa kanıtı

![SonarQube proje Overview ekran görüntüsü](sonarqube-dashboard.png)

Görüntüde proje Overview sayfası ve Quality Gate, issue, duplication ve
coverage özetleri yer alır. Son analiz ekran görüntüsü alındığında yaklaşık
bir gün önce yapılmıştı.

**Yorum:** Quality Gate'in Passed olması tüm kalite ölçütlerinin sorunsuz
olduğu anlamına gelmez. Panoda ayrıca yüksek etkili bir açık güvenlik bulgusu
ve sıfır olarak raporlanan test coverage bulunuyor.

### Güvenlik bulgusu

- **Kural:** `python:S4502`
- **Dosya/satır:** `app/__init__.py:7`
- **Mesaj:** “Make sure disabling CSRF protection is safe here.”
- **Etki:** High; Security rating D

İşaretlenen satır Flask uygulamasının oluşturulduğu satırdır. Kodda
Flask-WTF/CSRF yapılandırması görünmüyor; bulgunun uygulamanın oturum,
kimlik doğrulama ve dağıtım biçimiyle birlikte incelenmesi gerekir. Bu rapor
bulgunun güvenli veya sömürülebilir olduğuna dair kesin hüküm vermez. Kod
değiştirilmedi ve bulgu SonarQube'da kapatılmadı.

SonarQube Community Build, kritik enjeksiyon açıklarının (ör. SQL injection
ve XSS) taranmadığına dair uyarı gösterdi. Bu analiz kapsamlı bir güvenlik
denetimi yerine geçmez. Panodaki 0 Security Hotspots, yukarıdaki açık
Security issue ile aynı metrik değildir.

### Coverage ve test sonucu

Coverage XML raporu taramaya verilmediği için SonarQube coverage'ı `%0.0`
gösterdi. Bu değer testlerin başarısız olduğu anlamına gelmez; test kapsamının
ölçülüp SonarQube'a aktarılmadığını gösterir.

İlişkili test kayıtları:

- Tam test paketi: **38 geçti, 1 atlandı** (`AGE_TEST_IMAGE` verilmediğinden
  isteğe bağlı gerçek-model testi atlandı).
- Yerel `bus.jpg` örneğiyle yaş testleri: **7 geçti**.

Bunlar ayrı test çalıştırmalarının sonuçlarıdır; SonarQube coverage metriği
değildir. Coverage ölçütünü raporlamak için testleri coverage aracıyla
çalıştırıp üretilen raporu Scanner analizine eklemek gerekir.

## 5. Proje isterine göre durum

| Teslim ölçütü | Durum | Kanıt / kalan iş |
|---|---|---|
| SonarQube ana sayfa analiz çıktısı veya SourceMonitor çıktıları | **Tamamlandı** | [Overview ekran görüntüsü](sonarqube-dashboard.png) bu rapora eklendi. SourceMonitor alternatifi ayrıca gerekli değil. |
| Analizde problem olup olmadığının değerlendirilmesi | **Kısmen tamamlandı** | 1 yüksek etkili `python:S4502` issue açık; bağlam incelemesi ve uygun SonarQube durumuna getirme bekliyor. |
| Test quality/coverage kanıtı | **Eksik** | Coverage raporu aktarılmadı; pano `%0.0` gösteriyor. |

### Teslim için önerilen son adımlar

1. Açık `python:S4502` issue'yu uygulamanın gerçek oturum/kimlik doğrulama
   tasarımına göre inceleyin; karar verilmeden issue'yu kapatmayın.
2. Coverage isteniyorsa coverage raporu üretip SonarScanner'a ekleyin ve
   analizi yenileyin.

## 6. Tarama uyarıları ve tekrar üretilebilirlik

- SonarScanner, `app/face_age.py`, `tests/test_face_age.py` ve
  `person_detector.py` için git blame bilgisinin bulunmadığı uyarısını verdi.
  İlgili düzenlemeler tarama sırasında commit edilmemişti.
- Bu rapordaki metrikler 21 Aralık 2026 tarihli taramadan alınmıştır. Daha
  sonraki API/arayüz entegrasyonu, testler ve SonarQube yapılandırması bu
  sonuçlara dahil değildir.
- Tarama için üretilen analiz token'ı tarama sonrası iptal edildi.
- Yerel SonarQube Community Build embedded H2 veritabanı kullanır; sunucu
  değerlendirme amaçlıdır. Tarama geçmişinin korunması yerel veri dizinine
  bağlıdır.
- Sonraki tarama ayarları `sonar-project.properties` dosyasındadır; bu dosyanın
  güncel sürümüyle yeni analiz alınmadı.

**Sonuç:** SonarQube kalite analizi çalıştırılmış ve ana pano çıktısı
alınmıştır. Ancak güvenlik bulgusu henüz incelenmediği ve coverage raporu
aktarılmadığı için kalite değerlendirmesi tamamen kapatılmış sayılmaz.
