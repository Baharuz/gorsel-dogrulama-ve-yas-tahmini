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

21 Aralık 2026 tarihli eski bir SonarQube Overview ekran görüntüsü ve sonuç
özeti [QUALITY_REPORT.md](QUALITY_REPORT.md) içinde kayıtlıdır. Bunlar
sonraki kaynak kodu ve coverage ayarı değişikliklerini kapsamaz. Yukarıdaki
adımlarla yeni analiz alınana kadar eski Quality Gate ve kapsam değerlerini
güncel durum olarak sunmayın.
