# Değişiklik Günlüğü

Bu dosya [Keep a Changelog](https://keepachangelog.com/tr-TR/1.1.0/) biçimini,
sürümler [Semantic Versioning](https://semver.org/lang/tr/) kuralını izler.

## [Unreleased]

## [1.2.0] - 2026-12-30

### Eklendi
- Yazı kutusunun altında kalan hak görünür: bugün yaklaşık kaç mesaj, görsel, şarkı ya da video daha yapılabileceği. Hak bitince yenilenme saati ve hak harcamayan kara delik videosu önerilir.
- Hak harcamayan yeni videolar geldi: Güneş Sistemi, patlayan yıldız (süpernova) ve solucan deliği. Kara delik ve yıldızlarla birlikte internete sorulmadan, tarayıcıda çizilirler.
- Sol bölüme “Yaptıklarım” geldi: bütün görseller, şarkılar ve videolar tek albümde durur, dokununca açılır.
- Videoya müzik eklenebilir: yapılan bir şarkının nakaratı videoyla birlikte çalar ve sesli kaydedilir.
- "Paylaş" düğmesi: görsel, şarkı ve video telefondaki paylaşma ekranıyla doğrudan bir uygulamaya gönderilir.
- Site telefonun ana ekranına eklenebilir; internet yokken de açılır, eski sohbetler okunur ve uzay videoları yapılır.

## [1.1.0] - 2026-12-29

### Eklendi
- Yazı kutusuna `+` düğmesi geldi: fotoğraf ekleyip hakkında soru sorulabilir, yazıyla görsel oluşturulabilir.
- Çizim istekleri ve çizilen resimler çocuklara uygunluk için denetlenir; fotoğraflar küçültülür ve konum bilgisi silinir.
- Çizimler artık pastel ve gökkuşağı renkli değil, gerçekçi ışık ve doğal renklerle çıkıyor. Tarz yazılırsa (çizgi film, suluboya gibi) o tarz kullanılır.
- `+` düğmesine “Şarkı yap” geldi: yapay zeka sözleri ve melodiyi yazar, çalgıları tarayıcı çalar. Söylenen satır parlar, şarkı kaydedilebilir.
- Şarkıların sözleri artık söyleniyor: gerçek bir insan sesinden kesilen harfler, tarayıcıda notalara oturtulur. İngilizce sözler de okunuşuyla söylenir.
- Şarkı istekleri ve yazılan sözler çocuklara uygunluk için denetlenir.
- `+` düğmesine “Video yap” geldi: yazılan dört ayaklı hayvan, istenen yerde gerçekten yürür ve video olarak kaydedilebilir.
- Videolar artık yalnızca hayvan değil: kara delik, gezegen, galaksi, araba, roket, kuş, balık, gemi, dans eden robot, şelale, yanardağ, yağmur, havai fişek ve daha fazlası yapılabilir. Kara delik videosu haktan düşmez, site doluyken de yapılır.
- Görselin ve videonun türü seçilebilir: sinematik, anime, çizgi film, 3D animasyon, suluboya, piksel, eski film.
- Kaydederken 30'dan fazla dosya türünden biri seçilebilir: görselde JPG, PNG, PDF, SVG, PSD gibi; şarkıda MP3, WAV, M4A, FLAC, OGG gibi; videoda MP4, WebM, MOV, MKV, AVI, GIF gibi. Tarayıcının yapamadığı tür gösterilmez.
- Site İngilizce de kullanılabilir: üstteki EN düğmesi dili değiştirir, seçim hatırlanır.
- Dosya eklenip incelenebilir: yazı, kod, PDF, Word, Excel, PowerPoint, zip ve `.exe`. Dosya tarayıcının içinde okunur, programlar çalıştırılmaz.
- Açılınca devleşen belgeler (zip bombası) sayfayı dondurmaz; dosyanın içine gizlenen talimatlar kullanıcı mesajı gibi görünemez.
- Sitenin bağlantısı paylaşılınca başlık ve görsel çıkar.

### Değişti
- Günlük sınırlar ücretsiz hakkın izin verdiği en yükseğe çıktı. Görsel ve video için ayrı sınır kalktı; bir kişi günde yaklaşık 1000 kısa mesaj, 65 görsel ya da 30 video yapabilir.

## [1.0.0] - 2026-12-27

### Eklendi
- Projenin tasarımı, yapım planı, yol haritası ve README dosyası hazırlandı.
- Geliştirme araçları ve test düzeni kuruldu.
- Sohbet API'si yazıldı: mesajları denetler, günlük hakları sayar ve şimdilik sahte cevap gönderir.
- Sohbet geçmişi, cevabı geldikçe okuma ve güvenli biçimlendirme parçaları yazıldı.
- Sohbet sayfası, indirme bölümü, telefon görünümü ve 404 sayfası yapıldı.
- Siteyi tarayıcıda baştan sona deneyen testler eklendi.
- Site `mehburai.github.io` adresinde yayına alındı; `main`'e giren her değişiklik kendiliğinden yayınlanır.
- Testler her Pull Request'te kendiliğinden çalışır; arama motorları için `robots.txt` ve `sitemap.xml` eklendi.
- Sohbet açıldı: sorulara artık gerçek yapay zeka (Gemma 4 26B) cevap verir, matematiği düz yazıyla anlatır.
- Yayının ara sıra yarıda kalmasına yol açan sıralama sorununa karşı paketleme ve yayın ayrıldı.
