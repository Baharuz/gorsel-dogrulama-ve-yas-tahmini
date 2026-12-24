# SonarQube kalite analizi

Yerel analiz için Docker ve SonarScanner CLI gerekir. SonarQube sunucusunu
başlatın (Community Build):

```bash
docker run -d --name gorsel-sonarqube -p 9000:9000 sonarqube:community
```

http://localhost:9000 adresinde ilk oturumu açın, varsayılan parolayı değiştirin,
gorsel-dogrulama-ve-yas-tahmini anahtarlı yerel proje oluşturun ve analiz
tokenı üretin. Tokenı repoya yazmayın.

Önce proje sanal ortamında bağımlılıkları ve coverage kurup testleri çalıştırın:

```bash
python -m pip install -r requirements.txt coverage
python -m coverage run --branch --source=app,person_detector -m unittest discover -s tests -v
python -m coverage xml
```

SonarScanner CLI kurulu ve PATH üzerinde olmalıdır. PowerShell:

```powershell
$env:SONAR_HOST_URL = "http://localhost:9000"
$env:SONAR_TOKEN = Read-Host "SonarQube token"
sonar-scanner
Remove-Item Env:SONAR_TOKEN
```

## Teslim kanıtı

- Overview / Quality Gate ekranı.
- Issues ekranı (güvenilirlik, bakım yapılabilirlik, güvenlik).
- Measures / Coverage ve Duplications ekranları.
- Bulgu, dosya/satır, önem, düzeltme ve yeniden analiz sonucu tablosu.

## 24 Aralık 2026 ölçümü — `main` (`2743a99`)

SonarScanner CLI 8.1.0.6389 ile SonarQube Community Build 26.12.0.136340
üzerinde yeniden analiz yapıldı. 118 Python testi geçti (1 atlandı); JavaScript
arayüz testleri geçti. Python testleri dal kapsamıyla çalıştırılıp
`coverage.xml` üretildi; JavaScript için `coverage-js.lcov` üretildi.

| Ölçüt | Sonuç |
| --- | ---: |
| Quality Gate | OK |
| SonarQube kapsamı | %79,9 |
| Bugs | 0 |
| Code Smells | 0 |
| Vulnerabilities | 1 |
| Security Hotspots | 0 |
| Duplications | %0,0 |
| `ncloc` | 4319 |

Tek açık bulgu `app/__init__.py:37` üzerinde `python:S4502` (CRITICAL):
CSRF korumasının kapalı olmasının güvenli olup olmadığının incelenmesi istenir.
Uygulama analiz uç noktasında `Origin` ve `Sec-Fetch-Site` başlıklarını kontrol
eder; bulgu henüz yanlış alarm olarak işaretlenmedi. Quality Gate OK sonucu,
bu güvenlik bulgusunun çözüldüğü anlamına gelmez. Bu taramanın kimliği ve
ölçümleri [yerel analiz kanıtında](evidence/sonarqube/main-2743a99.json) kayıtlıdır.

## 24 Aralık 2026 ölçümü — `develop2` (önceki)

SonarQube Community Build `26.12.0.136340` ile `develop2` dalında doğrulanan tarama sonuçları:

- **Quality Gate:** **PASSED (OK)**
- **Kapsam (Coverage):** **%83,8** (Yeni kod / New Code: **%82,9** ≥ %80,0)
- **Otomatik testler:** 112 Python `unittest` testi geçti; 21 JavaScript `node:test` testi geçti (%88,03 JS satır kapsamı)

| Ölçüt | Değer |
| --- | --- |
| Quality Gate | **PASSED (OK)** |
| Kapsam (Coverage) | %83,8 (Yeni kod: %82,9 ≥ %80,0) |
| Bugs | 0 |
| Code Smells | 0 |
| Vulnerabilities | 0 |
| Security Hotspots | 0 |
| Duplications | %0,0 |
| `ncloc` | 4105 |

İlgili bağlantılar: [beyaz kutu kapsamı](WHITE_BOX_TESTS.md), [ister takibi](REQUIREMENTS.md), [şartname ve kabul protokolü](PROJE_II_SARTNAME.md).

## 22 Aralık 2026 ölçümü — önceki tarama (tarihsel)

SonarScanner CLI kurulu olmadığı için tarama, resmî `sonarsource/sonar-scanner-cli`
imajıyla Docker üzerinden yapıldı. Yerel Java veya PATH kurulumu gerekmez:

```powershell
docker pull sonarqube:lts-community
docker run -d --name sonarqube -p 9000:9000 sonarqube:lts-community
# http://localhost:9000 hazır olana kadar bekle, sonra token üret:
#   POST /api/user_tokens/generate  (admin kullanıcısı ile)
docker run --rm -e SONAR_HOST_URL="http://host.docker.internal:9000" `
  -e SONAR_TOKEN=$tok -v "${PWD}:/usr/src" sonarsource/sonar-scanner-cli
```

Analiz **EXECUTION SUCCESS** ile bitti (7 dk 03 sn) ve proje 1366 satır
kod üzerinde tarandı.

### Kalite kapısı: **OK (geçti)**

| Ölçüt | Değer |
|---|---|
| Dosya / kod satırı | 13 / 1366 |
| Kalite kapısı | **OK** |
| Güvenilirlik derecesi | A (0 hata) |
| Güvenlik derecesi | A (0 açık, 1 inceleme noktası) |
| Bakım yapılabilirlik | A (70 dk teknik borç) |
| Kod kokusu | 11 |
| Karmaşıklık / bilişsel | 207 / 234 |
| Kopyalanan satır | %0,0 |
| Kapsam (Sonar ölçümü) | %63,3 |

Kod kokularının dağılımı: `S117` adlandırma kuralı (3), `S3776` bilişsel
karmaşıklık (Python 3, JavaScript 2), `S5713` gereksiz regex (2),
`S3358` iç içe koşullu ifade (1).

Kapsamın Sonar'da %63,3 görünmesi beklenen bir durumdur: `sonar.sources`
içinde test edilmeyen `scripts/` ve `run.py` de vardır. `app` ve
`person_detector.py` için ölçülen kapsam satır **%89**, dal **%83,82**'dir
(ayrıntı: [beyaz kutu belgesi](WHITE_BOX_TESTS.md)).

Tam test keşfinde 45 testin tamamı geçti; modeller depoda bulunduğu için
atlanan test yoktur.

### Teslim kanıtı

Ekran görüntüleri `docs/evidence/sonarqube/` altına konmalıdır:
Overview / Quality Gate, Issues, Measures → Coverage, Duplications.


## Kalite iyileştirmeleri ve yeni test kapsamı

İlk SonarQube taramasında görülen 11 kod kokusu için gereksiz istisna sınıfları kaldırıldı, karmaşık görüntü analizleri ve arayüz işlemleri daha küçük işlevlere ayrıldı, iç içe koşullu ifade düzeltildi ve eğitim betiğindeki değişken adları standartlaştırıldı.

S4502 güvenlik noktası kapsamında analiz uç noktası çapraz kaynaklı tarayıcı isteklerini reddeder. Uygulama oturum çerezi veya kalıcı kullanıcı verisi kullanmaz. Aynı kaynaklı ve tarayıcı dışı API istekleri çalışmaya devam eder. Çapraz kaynak kontrolü otomatik test ile doğrulandı.

Python testleri ve JavaScript arayüz testleri, kalite taramasının kapsamını değiştirmeden genişletildi. Eğitim betiğinin küçük sentetik veri kümesinde çalışması, yaş modelinin giriş hazırlama ve sınıf seçimi, hatalı girişler ile arayüz başarı/hata akışları sınandı. Sentetik eğitim testi gerçek CIFAKE model başarısını ölçmez.

```powershell
python -m coverage run --branch --source=app,person_detector,run,scripts -m unittest discover -s tests -v
python -m coverage report -m
python -m coverage xml
node --test --experimental-test-coverage --test-coverage-include=app/static/app.js --test-reporter=spec --test-reporter=lcov --test-reporter-destination=stdout --test-reporter-destination=coverage-js.lcov tests/test_ui.js
```

| Test ölçümü | Sonuç |
| --- | --- |
| Python testi | 51 geçti, 0 başarısız, 0 atlandı |
| Python satır kapsamı | %95,27 (665/698) |
| Python dal kapsamı | %86,59 (142/164) |
| JavaScript arayüz testi (DOM taklidi) | 4 geçti |
| JavaScript V8 satır / dal kapsamı | %100 / %94,44 |

`sonar-project.properties` hem Python XML hem JavaScript LCOV raporunu içeri alır. SonarQube kapsamı birleşik analiz sonucu üzerinden ayrıca değerlendirilir.
