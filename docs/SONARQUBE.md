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

## 6 Aralık 2026 ölçümü ve tarama durumu

Tam test keşfinde 45 test çalıştı; 43 geçti, iki gerçek AI model ağırlığı
gerektirdiği için atlandı. `app` ve `person_detector.py` için satır kapsamı
**%88,81 (484/545)**, dal kapsamı **%83,82 (114/136)** ölçüldü.
`coverage.xml` üretildi. Ayrıntılar [beyaz kutu belgesinde](WHITE_BOX_TESTS.md).

SonarQube taraması **çalıştırılamadı**: `docker info` Docker Desktop Linux
Engine pipe'ına bağlanamadı; `localhost:9000` kapalıydı ve
`sonar-scanner` PATH üzerinde bulunamadı. Docker Desktop başlatma denemesi
bu oturumda çalışan bir daemon oluşturmadı. Dolayısıyla Quality Gate,
Issues ve Duplications için gerçek sonuç yoktur; başarı iddiasında
bulunulmuyor. Sunucu ve tarayıcı erişilebilir olduğunda yukarıdaki
`sonar-scanner` komutu, üretilen `coverage.xml` ile çalıştırılmalı;
Overview, Issues ve Measures ekranları kaydedilmelidir.
