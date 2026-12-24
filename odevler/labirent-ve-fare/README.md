# Labirent ve Fare (RL 2D Oyun)

Python ve Pygame ile geliştirilmiş üç modlu labirent oyunu (**Labirent | Fare ve Peynir**): kullanıcı peyniri bulur, bilgisayar keşif + Q-Learning ile peyniri bulup en kısa rotayı öğrenir veya iki kullanıcı aynı yerel ağda yarışır.

Bu klasör, Proje II **EK4** ([Görev #18](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/18)) kapsamında geliştirilen [Baharuz/labirent](https://github.com/Baharuz/labirent) deposunun kaynak kodunu, birim testlerini, dokümantasyonunu ve deney kanıtlarını eksiksiz olarak içerir.

![Bilgisayar modu](kanit/02-politika.png)

## Kurulum (Windows PowerShell)

Python 3.10 veya üzeri önerilir. Doğrulama ortamı: Python 3.13.7 ve Pygame 2.6.1. Komutları bu klasörde çalıştırın:

```powershell
cd odevler\labirent-ve-fare
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe src\main.py
```

Linux / macOS:

```bash
cd odevler/labirent-ve-fare
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python src/main.py
```

## Kontroller

- **Manuel:** WASD / yön tuşları. `R`: yeni harita, `T`: aynı haritayı tekrar oyna.
- **Bilgisayar:** Keşif bitince `Q`: öğrenilen rotayı (Q-Learning) oyna. `Space`: dur/devam, `+`/`-`: hız, `R`: yeni harita, `T`: aynı haritada yeniden keşif.
- **Çok oyunculu:** WASD / yön tuşları. Kazanan belli olduktan sonra oda sahibi `R` ile yeni yarış başlatır.
- **Her ekranda:** `ESC`: ana menü. Pencereyi kapatmak bağlantıları da kapatır.
- **Ayarlar:** Bilgisayar hızı ve keşif izi; oturum boyunca korunur.

Hamle yalnızca başarılı hücre geçişidir. Duvara çarpınca hamle artmaz; deneme ve çarpışma artar. `deneme = hamle + çarpışma`. Bilgisayarın geri dönüşleri de hamledir. Kazananın belirlenmesinden sonra yarış hareketleri durur. Yarışı az hamle yapan değil, peynire ilk ulaşan kazanır; hamleler karşılaştırma için tutulur.

## Aynı ağda iki kişi

1. İki bilgisayarda oyunu kurun ve aynı Wi-Fi/LAN'a bağlanın.
2. Birinci bilgisayar: **Çok oyunculu > Oda kur**.
3. Oda sahibi PowerShell'de `ipconfig` çalıştırıp kullandığı Wi-Fi/Ethernet bağlantısının IPv4 adresini bulsun.
4. İkinci bilgisayar: **Çok oyunculu** ekranındaki adresi silip bu IPv4 adresini yazsın, **Odaya katıl** desin.
5. Harita aktarımı ve hazır onayından sonra yarış başlar. Gri fare P1, mavi fare P2'dir.
6. Güvenlik duvarı izin isterse Python'a yalnızca **özel ağ** izni verin. Misafir Wi-Fi cihazlar arası erişimi engelleyebilir. İnternete port yönlendirme gerekmez.

`127.0.0.1`, iki pencerenin aynı bilgisayarda denenmesi içindir; başka bilgisayara bağlanmak için oda sahibinin LAN IPv4 adresini kullanın. Bağlantı koparsa `ESC` ile menüye dönüp yeni oda kurun; yarım yarış kaldığı yerden sürdürülmez.

## Bilgisayar nasıl buluyor ve öğreniyor?

Ajan, seçtiği hareketin sonucuna bakarak duvarları ve geçitleri kaydeder. Denenmemiş komşulara ilerler; çıkmazda yol yığını üzerinden geri döner. Yeni harita, birbirine bağlı geçitlerden oluştuğu için hedef bulunabilir. Oyuncu haritayı ve peyniri görür; ajan hedefe uzaklık hesabı yapmaz.

İlk keşfi DFS yönetir. Hedefe ulaştıktan sonra `Q` tuşuyla gözlemlerden çevrimdışı Q-Learning tablosu eğitilir ve ajan öğrenilen politika ile tekrar oynar. 15 × 21 boyutlu 100 farklı labirentte yapılan deneyde öğrenilen politika **100/100 hedefe ulaşmış**, ortalama hamle sayısını **171,20'den 67,32'ye** indirmiş ve **0 çarpışma** ile tamamında BFS en kısa yoluna eşit sonuç vermiştir.

- [EK4 teslim ve deney raporu](TESLIM.md)
- [21 saniyelik oyun kaydı](kanit/demo.mp4) · [Keşfin sonu](kanit/01-kesif.png) · [Öğrenilen rota](kanit/02-politika.png) · [Hedef](kanit/03-hedef.png)
- [100 labirent sonuç tablosu](kanit/sonuclar.csv) · [Örnek harita 0 adım kaydı](kanit/rota-0.csv) · [Test çıktısı](kanit/testler.txt)

### Altı adımda keşif ve geri dönüş

Aşağıdaki görseller, farenin bir kavşağı keşfedip çıkmazdan dönerek alternatif yolu denemesini anlatır. Bunlar örnek keşif adımlarıdır; labirentin toplam altı hamlede çözüldüğü anlamına gelmez.

#### Adım 1 – Kavşağa ulaşma

Fare kavşaktadır. Başlangıç yön önceliğine göre önce sol yolu dener.

<img width="548" height="537" alt="Fare kavşakta" src="https://github.com/user-attachments/assets/d8ea4edc-6a58-4828-abdc-315784861fa9" />

#### Adım 2 – Yeni hücre keşfi

Fare sola ilerler ve daha önce ziyaret edilmemiş bir hücre keşfeder.

<img width="552" height="538" alt="Fare sola ilerliyor" src="https://github.com/user-attachments/assets/bd837c0b-d356-4a51-b604-47d8d68a1bb1" />

#### Adım 3 – Yolun sonuna ulaşma

Fare yolun sonuna ulaşır. Çevresindeki yönleri deneyerek duvarları ve geçilebilir yolları belirler.

<img width="547" height="536" alt="Fare çıkmazı keşfediyor" src="https://github.com/user-attachments/assets/246b89ca-1132-49b6-833e-7faa3926fefb" />

#### Adım 4 – Geri dönüş

Fare keşfedilmemiş başka bir yol kalmadığını öğrendiğinde önceki hücresine geri döner.

<img width="548" height="535" alt="Fare geri dönüyor" src="https://github.com/user-attachments/assets/4519b15d-7f26-4f3c-8101-7430222bb8b4" />

#### Adım 5 – Kavşağa yeniden ulaşma

Fare aynı kavşağa döner. Sol yolun tamamen keşfedildiğini hatırladığı için farklı bir yön seçer.

<img width="547" height="532" alt="Fare yeniden kavşakta" src="https://github.com/user-attachments/assets/a602dd46-235c-4612-9b5a-61450c88ae0a" />

#### Adım 6 – Alternatif yolu keşfetme

Fare yukarıdaki keşfedilmemiş yoldan ilerleyerek araştırmasına devam eder.

<img width="553" height="530" alt="Fare yeni yolu keşfediyor" src="https://github.com/user-attachments/assets/3921afb9-a9eb-4d05-9435-3353fbc3e177" />

## Test ve kanıt üretimi

```powershell
cd odevler\labirent-ve-fare
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe kanit.py
```

Linux / macOS: `.venv/bin/python -m unittest discover -s tests -v`

Testler pencere açmadan SDL dummy sürücüsüyle ve yerel TCP soketleriyle çalışır (19 test: `tests/test_game.py` ve `tests/test_policy.py`). `kanit.py`, 100 labirentlik ölçüm tablosunu ve ekran görüntülerini yeniden üretir; `video.py` ise `opencv-python` kuruluysa `kanit/demo.mp4` kaydını yeniden oluşturur. Ayrı fiziksel bilgisayarlar arasındaki güvenlik duvarı/Wi-Fi davranışı bu testlerin kapsamında değildir.

## Dosyalar ve belgeler

| Dosya / Klasör | Görevi |
|---|---|
| `src/main.py` | Uygulama, menüler, olay döngüsü |
| `src/rendering.py` | Pygame çizimi |
| `src/maze.py` | Bağlı, döngüsüz rastgele labirent |
| `src/player.py` | Hareket, hamle ve çarpışma kuralları |
| `src/rl_agent.py` | DFS keşfi ve çevrimdışı Q-Learning |
| `src/network.py` | Arka planda TCP okuma/yazma, sınırlı kuyruklar |
| `src/multiplayer.py` | Harita/başlama protokolü ve sunucu otoriteli yarış |
| `tests/test_game.py` | Oyun, ağ ve ekran kontrolleri (15 test) |
| `tests/test_policy.py` | Q-Learning eğitim, Bellman hedefi ve politika kontrolleri (4 test) |
| `kanit.py` | 100 labirentlik deney sonuçları ve ekran görüntüsü üretici |
| `video.py` | `kanit/demo.mp4` video kaydı üretici |
| [TESLIM.md](TESLIM.md) | EK4 teslim özeti, canlı gösterim adımları ve 100 labirent deneyi |
| [LABIRENT_VE_FARE_STD.docx](LABIRENT_VE_FARE_STD.docx) | Yazılım Test Dokümantasyonu (STD): oynanış rehberi, 6 test senaryosu, 19/19 test logu ve 100 labirentlik Q-Learning kanıtları |
| [docs/algoritma.md](docs/algoritma.md) | Mimari, labirent üretimi, keşif/Q-Learning ve ağ protokolü |
| [docs/kullanim_kilavuzu.md](docs/kullanim_kilavuzu.md) | Mod bazlı kullanım yönergeleri ve sorun giderme |
| [docs/test_raporu.md](docs/test_raporu.md) | İlk sürüm test senaryoları ve kapsam kaydı |
| [docs/Labirent_Dokumantasyon.pdf](docs/Labirent_Dokumantasyon.pdf) | Teslim dokümantasyonu (PDF) |
| `kanit/` | Demo videosu, ekran görüntüleri, CSV deney kayıtları ve test çıktısı |

## Sınırlar

Yerel ağda iki oyuncu içindir; hesap sistemi, internet eşleştirmesi veya otomatik bağlantı kurtarma yoktur. Sabit ekran 1088 × 634 pikseldir. İki fiziksel cihazla son kabul testi teslimden önce yapılmalıdır. Ağ mesajlarında biçim ve boyut denetimi bulunur, ancak bu bir internete açık oyun sunucusu değildir.
