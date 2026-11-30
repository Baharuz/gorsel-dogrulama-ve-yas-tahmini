# STD — Başlangıç Test Senaryoları

Durum: Taslak. Otomatik testler `tests/test_app.py` içindedir; manuel arayüz kabulü ayrıca yapılmalıdır.

| Kimlik | Girdi / işlem | Beklenen sonuç |
|---|---|---|
| TC01 | Geçerli JPEG, PNG ve GIF yükle | 200; doğru format ve boyutlar; JPEG önizleme |
| TC02 | Dosya seçmeden API isteği | 400; görsel seçme mesajı |
| TC03 | Metin dosyasını `.png` adıyla yükle | 400; dosya içeriği reddedilir |
| TC04 | 10 MB üzeri dosya | Dosya 400 veya toplam istek sınırında 413 ile reddedilir |
| TC05 | AI işareti içermeyen metadata | İşaret bulunamadı; gerçeklik kararı verilmez |
| TC06 | Software=ComfyUI içeren PNG | ComfyUI metadata işareti gösterilir |
| TC07 | Geçerli BMP | Desteklenmeyen format için 400 |
| TC08 | Başarılı analizden sonra başka dosya seç | Eski sonuçlar ve önizleme temizlenir |
| TC09 | 20 milyon piksel üstü görsel | Açıklayıcı 400 hatası |
| TC10 | Ağ bağlantısı kesikken analiz | Hata mesajı; buton tekrar kullanılabilir |
