# Yol Haritası

MehburAI'yi tarayıcıda denemek ve Windows sürümünü indirmek için site.

- **Adres:** `mehburai.github.io`
- **Yapay zeka:** Gemma; çalışacağı servis Faz 1'den önce yeniden seçilecek (Cloudflare hesabı
  açılamadı)
- **Tasarım:** siyah + neon cyan, MehburAI logosu
- **Dil:** Türkçe
- **Uygulama reposu:** [Mehbur07/MehburAI](https://github.com/Mehbur07/MehburAI)
- **Ayrıntılar:** [tasarım](docs/superpowers/specs/2026-12-27-mehburai-site-design.md),
  [yapım planı](docs/superpowers/plans/2026-12-27-mehburai-site.md)

Her faz ayrı bir branch'te yapılır ve Pull Request ile `main`'e girer (Faz 0 hariç: ilk
yükleme doğrudan `main`'e yapılır). Biten fazın yanına ✅ konur.

| Faz | Sonunda elimizde ne olur? | Plandaki görev | Durum |
|---|---|---|---|
| 0 | GitHub'da kurulu, korumalı proje | 1 | Bekliyor |
| 1 | Bilgisayarda çalışan sohbet API'si (sahte cevapla) | 2, 3 | Bekliyor |
| 2 | Geçmiş, cevap okuma ve biçimlendirme parçaları | 4, 5 | Bekliyor |
| 3 | Bilgisayarda açılıp denenebilen tam site | 6 | Bekliyor |
| 4 | Herkese açık site, çalışan indirme düğmesi | 7 | Bekliyor |
| 5 | Gerçek yapay zekayla sohbet, `v1.0.0` | 8 | Bekliyor |

## Faz 0: Hazırlık (`main`)
- **Önce gereken:** GitHub'da `mehburai` organizasyonu
- Klasör yapısı, `.gitignore`, `.gitattributes`, README, CHANGELOG, PROGRESS
- Geliştirme araçları ve test düzeni
- `mehburai/mehburai.github.io` reposu, `main` koruması, Dependabot uyarıları

## Faz 1: Sohbet API'si (`feature/chat-api`)
- **Önce gereken:** sohbet servisinin yeniden seçilmesi; bu ve Faz 5'in ayrıntıları ona göre
  güncellenir
- Mesaj kontrolü: en çok 1.000 karakter, geçmişin son 6.000 karakteri
- Günlük sayaç: kişi başı 20, tüm site 300 mesaj
- MehburAI'nin kişiliği ve cevabın parça parça gelmesi
- Hesap gerektirmeyen deneme modu (sahte cevap)

## Faz 2: Sohbetin parçaları (`feature/chat-client`)
- Sohbet geçmişi (yalnızca ziyaretçinin tarayıcısında)
- Cevabı geldikçe okuma; Türkçe harfler ve yarıda kesilen cevaplar için testler
- Kalın yazı, liste ve kod kutularını güvenle gösterme

## Faz 3: Ekran (`feature/chat-page`)
- Sohbet sayfası, sol bölüm, telefon görünümü, 404 sayfası
- İndirme düğmeleri, dosya boyutları, "Sitede ve uygulamada fark ne?" kutusu
- Hata ve "bugünlük doldu" mesajları
- **Onay noktası:** ekran görüntüleri proje sahibine gösterilir, beğenilmeden merge edilmez

## Faz 4: Yayın (`chore/pages-deploy`)
- Her PR'da otomatik test, `main`'e merge olunca otomatik yayın
- `robots.txt` ve `sitemap.xml`
- Site açılır: indirme çalışır, sohbet kutusunda "çok yakında açılacak" yazar

## Faz 5: Gerçek sohbet (`feature/enable-chat`)
- **Önce gereken:** ücretsiz Cloudflare hesabı ve bu bilgisayarda giriş
- Worker'ın yayını, gerçek modelle 5 deneme sorusu
- Mesaj başına kullanım ölçülür, gerekirse günlük sınır düşürülür
- Telefonda ve bilgisayarda son kontrol, `v1.0.0` tag'i

## Sonrası için fikirler
Bunlar planda yok, `v1.0.0`'dan sonra karar verilecek:
- İngilizce arayüz
- Paylaşım önizleme görseli
- `mehbur07.github.io` sitesinden bağlantı
- Fotoğrafa soru sorma
