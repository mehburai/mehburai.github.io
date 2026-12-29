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

## Günlük hak

Cloudflare bütün siteye günde 10.000 neuron verir (yapay zeka kullanım birimi); 03.00'te (Türkiye) yenilenir. Hak
bitince para kesilmez, site "bugünlük doldu" der. Bir kişi en çok 8.000 neuron kullanabilir ve onu istediği gibi
harcar: yaklaşık 1000 kısa mesaj, 65 görsel ya da 30 video. Her işin tutarı `worker/src/limiter.js` içindedir.
Site kalan hakkı `/api/quota` adresinden okur; adres cevap vermezse gösterge çıkmaz, sohbet çalışır.

## Türler ve dosya türleri

Görselin ve videonun türü (sinematik, anime, piksel...) `site/js/styles.js` içindedir. Yapay zekanın çizdiği resimlere
türü API söyletir (`worker/src/style.js`, adlar aynı kalmalıdır). Videodaki sinematik, piksel ve eski film görüntüsünü
tarayıcı ekler; kara delik ve yıldızlarda bütün türleri tarayıcı uygular.

"Kaydet" düğmesindeki dosya türlerinin listesi `site/js/save.js` içindedir. Tarayıcının yapamadığı tür gösterilmez:

- Görsel: JPG, PNG, WebP, AVIF, HEIC, GIF, PDF, SVG, BMP, TIFF, ICO, PSD, TGA (`site/js/image-files.js`)
- Şarkı: MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, WEBA, MKA, AIFF, CAF, AU (`site/js/sound-files.js`)
- Video: MP4, WebM, MOV, MKV, AVI, M4V, 3GP, TS, GIF, hareketli WebP ve PNG (`site/js/video-files.js`, `site/js/gif.js`)

MP3'ü [lamejs](https://github.com/shijinyu/lamejs) (LGPL-3.0); M4A, AAC, OGG, OPUS, WEBA, MKA, MOV, MKV, M4V, 3GP ve TS'yi
[Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0) yapar. İkisi de yalnızca o türlerden biri seçilince iner.
Paketler güncellenince kopyaları da yenilenir (yenilenmezse testler uyarır):

```
cp node_modules/@breezystack/lamejs/dist/lamejs.js node_modules/@breezystack/lamejs/LICENSE site/vendor/lamejs/
cp node_modules/mediabunny/dist/bundles/mediabunny.min.mjs node_modules/mediabunny/LICENSE site/vendor/mediabunny/
```

## Müzikli video

"Müzik ekle", yapılan bir şarkının nakaratını (en çok 20 saniye) videoya koyar (`site/js/music.js`). Kayıt canlıdır: 16
saniyelik video 16 saniyede kaydedilir. AVI, GIF, WebP ve APNG sessizdir. iPhone sesi kendiliğinden başlatmazsa video durur,
"Oynat" düğmesiyle başlar.

## Yaptıklarım

Albüm (`site/js/gallery.js`) ayrı bir kopya tutmaz, yapılanları kayıtlı sohbetlerden toplar. Videoların kapağı açılışta
sırayla çizilir; telefon aynı anda çok sayıda WebGL tuvalini kaldıramaz.

## Şarkılar

API yalnızca sözleri ve notaları gönderir (`worker/src/song.js`). Çalgıları tarayıcı üretir (`site/js/song.js`), sözleri
de tarayıcı söyler (`site/js/voice.js`); bu yüzden ücretsizdir. `pnpm dev:api` hep aynı deneme şarkısını verir.

Söyleyen ses, gerçek bir insanın kayıtlarından kesilmiş harf geçişleridir (`site/voice/voice.bin`). Hece hece istenen
notaya getirilir. Ses Türkçe harfleri okur; başka dildeki sözlerin Türkçe harflerle okunuşunu API ayrıca gönderir.

Kayıtlar [DFKI OT](https://github.com/marytts/dfki-ot-data) kayıtlarıdır, lisansı CC BY-NC-SA 4.0: kaynağı yazılmalı
(`site/voice/kaynak.txt`), **para kazanmak için kullanılamaz**. Bankayı yeniden kurmak için kayıtları (200 MB) indir ve
`tools/voice/build.py` dosyasını çalıştır; nasıl çalıştırılacağı dosyanın başında yazar.

## Videolar

Hazır video modeli kullanılmaz (ücretsiz olanı yok); resimler bir kez çizilir, hareketi tarayıcı yapar. API önce isteği
plana çevirir (`worker/src/film.js`): arkada ne var, önde ne var, nasıl hareket ediyor, hangi efekt var. Sonra
`site/js/film.js` planı oynatır:

- **Uzay** (`site/js/space.js`, `site/js/scenes.js`): Kara delik, Güneş Sistemi, süpernova, solucan deliği ve yıldızlar
  formülle çizilir. Yalnızca onlar istenirse (`site/js/ready.js`) API'ye gidilmez: haktan düşmez, site doluyken de çalışır. Işığın kara delik
  yanında nasıl büküldüğü bir kez hesaplanıp tabloda tutulur. Gezegenin haritası küreye sarılır, galaksi döndürülür.
- **Öndeki şey**: Düz yeşil zeminde çizilir (yeşil şeyler mavi zeminde), zemini silinir ve `MOVES` listesindeki
  hareketlerden biriyle oynatılır. Tekerleklerin yerini ve şeyin hangi yöne baktığını yapay zeka resme bakarak söyler.
- **Yerler**: Suyun, lavın ve dumanın yerini de yapay zeka söyler; yalnızca oralar akar.
- **Efektler**: Yağmur, kar, havai fişek gibi efektleri tarayıcı çizer.

Yürüyen dört ayaklı hayvan ayrı çalışır: `site/js/walk.js` hayvanı kukla gibi eklemlerinden büker. Çizim modeli onu
`worker/src/pose.js` içindeki örnek duruşta çizer; eklemlerin yeri bu duruştan bilindiği için ikisi birlikte değişir.

## Ana ekran ve çevrimdışı

`site/manifest.webmanifest` sitenin ana ekrandaki adını ve simgesini söyler. `site/sw.js` internet varken her dosyayı
internetten alır, yokken son saklanan kopyayı açar. `site/` içine yeni bir dosya eklenince `sw.js` listesine de yazılır;
unutulursa test söyler. Bilgisayardaki denemede (`localhost`) kapalıdır.

## Diller

Türkçe yazılar HTML'de ve `site/js/app.js` içinde durur, İngilizceleri `site/js/i18n.js` sözlüğündedir. Yeni bir yazı
eklenince İngilizcesi de eklenir; unutulursa testler hangisinin eksik olduğunu yazar.

## Belgeler

- [ROADMAP.md](ROADMAP.md): fazlar ve durumları
- [Tasarım](docs/superpowers/specs/2026-12-27-mehburai-site-design.md): sitede ne olacağı
- [Yapım planı](docs/superpowers/plans/2026-12-27-mehburai-site.md): adım adım yapılacaklar
