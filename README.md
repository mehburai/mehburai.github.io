# MehburAI: Web Sitesi

[MehburAI](https://github.com/Mehbur07/MehburAI)'nin sitesi. Ziyaretçiler Windows sürümünü
indirebilir; yakında yapay zekayı tarayıcıda da deneyebilecek.

**Site adresi:** <https://mehburai.github.io>

> **Durum:** Site yayında, indirme çalışıyor. Sohbet Faz 5'te açılacak. Fazlar için [ROADMAP.md](ROADMAP.md),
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
| `pnpm deploy:api` | Sohbet API'sini Cloudflare'e yükler | Faz 5'te, hesap sahibi giriş yapınca |

## Yayın

- Her Pull Request'te testler GitHub'da kendiliğinden çalışır ([test.yml](.github/workflows/test.yml)).
- `main`'e merge olunca yalnızca `site/` klasörü yayınlanır ([pages.yml](.github/workflows/pages.yml)).

## Belgeler

- [ROADMAP.md](ROADMAP.md): fazlar ve durumları
- [Tasarım](docs/superpowers/specs/2026-12-27-mehburai-site-design.md): sitede ne olacağı
- [Yapım planı](docs/superpowers/plans/2026-12-27-mehburai-site.md): adım adım yapılacaklar
