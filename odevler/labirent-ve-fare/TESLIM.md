# Labirent ve Fare | EK4

15 Aralık 2026 · [Başlangıç sürümü](https://github.com/Baharuz/labirent/tree/cd5808f411c623549a15e2fd92b3df7ae50dc320) · [Görev 18](https://github.com/Baharuz/gorsel-dogrulama-ve-yas-tahmini/issues/18)

Proje II belgesindeki 5 puanlık ek çalışma, RL içeren 2D bir oyun ve ek dosyalar istiyor. Bu paket Pygame oyununu, Q-Learning ile tekrar oynama özelliğini, testleri ve deney kayıtlarını içerir.

## Canlı gösterim

[Kurulum](README.md) sonrası Bilgisayar modunu açın. + ile keşfi hızlandırabilirsiniz. Fare peyniri bulduğunda hamle ve çarpışma sayılarını kaydedin. **Q** tuşuna basın. Aynı haritada sayaçlar sıfırlanır. Sağ panelde Q-Learning, seçilen yön ve Q değeri görünür. Q ile tekrar oynatın. T keşfi sıfırlar, R yeni harita üretir.

[21 saniyelik oyun kaydı](kanit/demo.mp4) · [Keşfin sonu](kanit/01-kesif.png) · [Öğrenilen rota](kanit/02-politika.png) · [Hedef](kanit/03-hedef.png)

## Deney

Python 3.13.7 ve Pygame 2.6.1 ile 15 × 21 hücreli 100 labirent üretildi. Her harita için ayrı bir ajan oluşturuldu. Sabit üretim tohumları 0–99 arasındadır. Hamle bir hücre geçişidir. Deneme sayısı hamle ile çarpışmanın toplamıdır.

| Ölçüm | İlk keşif | Öğrenilen politika |
|---|---:|---:|
| Hedefe varış | 100/100 | 100/100 |
| Ortalama hamle | 171,20 | 67,32 |
| Ortalama çarpışma | 128,04 | 0 |
| Ortalama deneme | 299,24 | 67,32 |
| Örnek harita 0 | 98 hamle, 78 çarpışma | 54 hamle, 0 çarpışma |

**100 tekrarın tamamı en kısa yol uzunluğuna eşitti.** Karşılaştırma için genişlik öncelikli arama (BFS) oyun bittikten sonra çalıştı. Ajan BFS sonucunu almadı. İlk keşif maliyeti tekrar sütununa dahil değildir. İki aşamada da hedefe ulaşma oranı aynı kaldı. Sonuç yalnızca önceden keşfedilen, döngüsüz haritalardaki tekrarları kapsar.

## Ajan nasıl öğreniyor?

1. Derinlik öncelikli arama (DFS) ile ilk turda her durum, eylem ve sonraki durum kaydedilir. Geri dönüşler ve duvar denemeleri de dahildir.
2. Q tuşuyla ayrı bir tablo sıfırdan eğitilir. Gözlenen geçişler tersten işlenir. Öğrenme katsayısı 1, indirim katsayısı 0,98'dir. Hedefe girişte değer 100 olur. Diğer geçişlerde Q(s,a) = ödül + 0,98 × max Q(s',a'). Normal adım −1, duvar −5 puandır. Güncellemeler 10⁻⁹ toleransında durur veya durum sayısının bir fazlası kadar geçiş turu tamamlanır.
3. Tekrar sırasında tablo sabittir. Fare yalnızca gözlediği eylemler arasından en yüksek Q değerini seçer. Örnek 0 için 352 güncelleme yapıldı. [Adım kaydında](kanit/rota-0.csv) boş hücreler denenmemiş yönlerdir.

## Tekrar doğrulama

Kurulumdan sonra paket kökünde Windows PowerShell komutları

~~~powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe kanit.py
~~~

[19 test geçti](kanit/testler.txt). Dört yeni test deney olmadan eğitim başlatmayı, Q hesabını, Q değerleri değiştiğinde yön seçimini ve tekrar sırasında tablonun sabit kalmasını kontrol eder. [100 satırlık sonuçlar](kanit/sonuclar.csv) ve üç ekran görüntüsü kanit.py ile yeniden üretilir. Video kaydını yeniden üretmek için ayrıca opencv-python yükleyip video.py çalıştırın. Testlerde SDL sanal ekran ve yerel TCP kullanıldı. İki fiziksel bilgisayar arasındaki LAN bağlantısı sınanmadı.
