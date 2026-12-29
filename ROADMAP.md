# Yol Haritası

MehburAI'yi tarayıcıda denemek ve Windows sürümünü indirmek için site.

- **Adres:** `mehburai.github.io`
- **Yapay zeka:** Gemma 4 26B, Cloudflare Workers AI üzerinde
- **Tasarım:** siyah + neon cyan, MehburAI logosu
- **Dil:** Türkçe
- **Uygulama reposu:** [Mehbur07/MehburAI](https://github.com/Mehbur07/MehburAI)
- **Ayrıntılar:** [tasarım](docs/superpowers/specs/2026-12-27-mehburai-site-design.md),
  [yapım planı](docs/superpowers/plans/2026-12-27-mehburai-site.md)

Her faz ayrı bir branch'te yapılır ve Pull Request ile `main`'e girer (Faz 0 hariç: ilk
yükleme doğrudan `main`'e yapılır). Biten fazın yanına ✅ konur.

| Faz | Sonunda elimizde ne olur? | Plandaki görev | Durum |
|---|---|---|---|
| 0 | GitHub'da kurulu, korumalı proje | 1 | ✅ |
| 1 | Bilgisayarda çalışan sohbet API'si (sahte cevapla) | 2, 3 | ✅ |
| 2 | Geçmiş, cevap okuma ve biçimlendirme parçaları | 4, 5 | ✅ |
| 3 | Bilgisayarda açılıp denenebilen tam site | 6 | ✅ |
| 4 | Herkese açık site, çalışan indirme düğmesi | 7 | ✅ |
| 5 | Gerçek yapay zekayla sohbet, `v1.0.0` | 8 | ✅ |

## Faz 0: Hazırlık (`main`) ✅
- **Önce gereken:** GitHub'da `mehburai` organizasyonu
- Klasör yapısı, `.gitignore`, `.gitattributes`, README, CHANGELOG, PROGRESS
- Geliştirme araçları ve test düzeni
- `mehburai/mehburai.github.io` reposu, `main` koruması, Dependabot uyarıları

## Faz 1: Sohbet API'si (`feature/chat-api`) ✅
- Mesaj kontrolü: en çok 1.000 karakter, geçmişin son 6.000 karakteri
- Günlük sayaç: kişi başı 20, tüm site 300 mesaj
- MehburAI'nin kişiliği ve cevabın parça parça gelmesi
- Hesap gerektirmeyen deneme modu (sahte cevap)

## Faz 2: Sohbetin parçaları (`feature/chat-client`) ✅
- Sohbet geçmişi (yalnızca ziyaretçinin tarayıcısında)
- Cevabı geldikçe okuma; Türkçe harfler ve yarıda kesilen cevaplar için testler
- Kalın yazı, liste ve kod kutularını güvenle gösterme

## Faz 3: Ekran (`feature/chat-page`) ✅
- Sohbet sayfası, sol bölüm, telefon görünümü, 404 sayfası
- İndirme düğmeleri, dosya boyutları, "Sitede ve uygulamada fark ne?" kutusu
- Hata ve "bugünlük doldu" mesajları
- **Onay noktası:** ekran görüntüleri proje sahibine gösterilir, beğenilmeden merge edilmez

## Faz 4: Yayın (`chore/pages-deploy`) ✅
- Her PR'da otomatik test, `main`'e merge olunca otomatik yayın
- `robots.txt` ve `sitemap.xml`
- Site açılır: indirme çalışır, sohbet kutusunda "çok yakında açılacak" yazar

## Faz 5: Gerçek sohbet (`feature/enable-chat`) ✅
- **Önce gereken:** hesap sahibinin bu bilgisayarda Cloudflare'e giriş yapması
- Worker'ın yayını, gerçek modelle 5 deneme sorusu
- Mesaj başına kullanım ölçülür, gerekirse günlük sınır düşürülür
- Telefonda ve bilgisayarda son kontrol, `v1.0.0` tag'i

## v1.1.0: Görseller, İngilizce, şarkı ve video ✅
- ✅ `+` düğmesi: fotoğrafa soru sorma ve görsel oluşturma (`feature/images`)
- ✅ Paylaşım önizleme görseli (`feature/share-preview`)
- ✅ `mehbur07.github.io` sitesinden bağlantı
- ✅ Dosya inceleme: belge, kod ve `.exe` (`feature/files`)
- ✅ İngilizce arayüz (`feature/english-ui`)
- ✅ Gerçekçi çizimler (`feature/natural-drawings`)
- ✅ Şarkı yapma: söz ve melodi yapay zekadan, çalgılar tarayıcıdan (`feature/songs`)
- ✅ Daha yüksek günlük mesaj hakkı (`feature/higher-limits`)
- ✅ Video: dört ayaklı hayvan gerçekten yürür (`feature/walking-video`)
- ✅ Şarkının sözlerini söyleyen ses (`feature/singing-voice`)
- ✅ Her konuda video: uzay, araçlar, doğa (`feature/any-video`)
- ✅ Ücretsiz hakkın tamamını kullanan günlük sınırlar (`feature/full-allowance`)
- ✅ Görsel ve video türleri, dosya türü seçimi (`feature/styles-and-formats`)

## v1.2.0: Ara fazlar ✅
- ✅ Kalan hak göstergesi (`feature/quota-meter`)
- ✅ Yapay zekasız uzay sahneleri: Güneş Sistemi, patlayan yıldız, solucan deliği (`feature/space-scenes`)
- ✅ Yaptıklarım: görsel, şarkı ve videoların albümü (`feature/gallery`)
- ✅ Müzikli video (`feature/music-video`)
- ✅ Paylaş düğmesi (`feature/share`)
- ✅ Ana ekrana ekleme ve çevrimdışı açılış (`feature/pwa`)
