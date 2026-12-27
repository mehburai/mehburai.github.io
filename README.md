# MehburAI: Web Sitesi

[MehburAI](https://github.com/Mehbur07/MehburAI)'nin sitesi. Ziyaretçiler yapay zekayı tarayıcıda
deneyebilir ve Windows sürümünü indirebilir.

**Site adresi:** <https://mehburai.github.io>

> **Durum:** Site yayında; sohbet ve indirme çalışıyor. Fazlar için [ROADMAP.md](ROADMAP.md),
> değişiklikler için [CHANGELOG.md](CHANGELOG.md) dosyasına bak.

## Komutlar

Node.js 24.15 veya üstü ve pnpm ile çalışılır.

| Komut | Ne yapar? | Ne zaman kullanılabilir? |
|---|---|---|
| `pnpm install` | Gerekli paketleri kurar | Şimdi |
| `pnpm test` | Testleri çalıştırır | Şimdi |
| `pnpm dev:api` | Sohbet API'sini sahte cevapla bilgisayarda açar (port 8787), hesap gerekmez | Şimdi |
| `pnpm dev:site` | Siteyi bilgisayarda açar (port 5500). Sohbet için `pnpm dev:api` de açık olmalı | Şimdi |
| `pnpm test:e2e` | Siteyi tarayıcıda uçtan uca test eder. İlk seferden önce: `pnpm exec playwright install --only-shell chromium` | Şimdi |
| `pnpm deploy:api` | Sohbet API'sini Cloudflare'e yükler | Hesap sahibi `pnpm exec wrangler login` ile giriş yapınca |

## Yayın

- Her Pull Request'te testler GitHub'da kendiliğinden çalışır ([test.yml](.github/workflows/test.yml)).
- `main`'e merge olunca yalnızca `site/` klasörü yayınlanır ([pages.yml](.github/workflows/pages.yml)).
- `worker/` değişirse sohbet API'si ayrıca elle yüklenir: `pnpm deploy:api`.

## PDF okuyucu

`site/vendor/pdfjs/`, `pdfjs-dist` paketinin kopyasıdır ve yalnızca PDF eklenince iner. Paket güncellenince
kopyası da yenilenir (yenilenmezse testler uyarır):

```
cp node_modules/pdfjs-dist/legacy/build/pdf.min.mjs node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs site/vendor/pdfjs/
```

## Şarkılar

API yalnızca sözleri ve notaları gönderir (`worker/src/song.js`). Sesi tarayıcı üretir (`site/js/song.js`), hazır ses
dosyası yoktur; bu yüzden ücretsizdir. `pnpm dev:api` hep aynı deneme şarkısını verir.

## Videolar

API iki resim gönderir (`worker/src/video.js`): düz yeşil zeminde duran hayvan ve yürüyeceği yer. `site/js/walk.js` yeşili
siler, hayvanı kukla gibi eklemlerinden büker, yeri de arkadan kaydırır; bu yüzden ücretsizdir. Çizim modeli hayvanı
`worker/src/pose.js` içindeki örnek duruşta çizer. Eklemlerin yeri bu duruştan bilindiği için ikisi birlikte değişir.

## Diller

Türkçe yazılar HTML'de ve `site/js/app.js` içinde durur, İngilizceleri `site/js/i18n.js` sözlüğündedir. Yeni bir yazı
eklenince İngilizcesi de eklenir; unutulursa testler hangisinin eksik olduğunu yazar.

## Belgeler

- [ROADMAP.md](ROADMAP.md): fazlar ve durumları
- [Tasarım](docs/superpowers/specs/2026-12-27-mehburai-site-design.md): sitede ne olacağı
- [Yapım planı](docs/superpowers/plans/2026-12-27-mehburai-site.md): adım adım yapılacaklar
