# MehburAI Sitesi — Tasarım

Tarih: 2026-12-27 · Durum: onaylandı (adres `mehburai.github.io` olarak değiştirildi)

## Amaç

İnsanlar MehburAI'yi tarayıcıda, bir şey kurmadan denesin; beğenirse Windows
sürümünü indirsin. Örnek alınan site: https://lopix31.github.io/LoxAI/
(düzeni örnek alınır, tasarımı ve yazıları kopyalanmaz).

**Ziyaretçiler (öneri):** Arkadaşlar ve Mehbur'un diğer sitelerinden gelenler;
telefon ve bilgisayar.
**Başarı (öneri):** Ziyaretçi 1-2 soru sorar, sonra indirme düğmesine basar.

## Kararlar

Proje sahibinin kararları:

- Yapay zeka internetteki bir serviste çalışır, ziyaretçinin cihazında değil.
- Servis: Cloudflare Workers AI. Model: Gemma 4 26B (`@cf/google/gemma-4-26b-a4b-it`).
- Görünüm: MehburAI'nin siyah ve neon cyan renkleri ve kendi logosu.
- İlk sürüm: sohbet, sohbet geçmişi, indirme düğmesi. Giriş ekranı yok.
- Uygulamadaki "küfre misilleme" özelliği sitede yok.
- Sitenin adresi: `https://mehburai.github.io`.

## Yaklaşımlar

| Yaklaşım | Artısı | Eksisi | Sonuç |
|---|---|---|---|
| A: E2B'yi Hugging Face ZeroGPU'da çalıştırmak | İlk istenen model | Sıra beklenebilir, girişsiz ziyaretçiye günde 2 dk | Seçilmedi |
| **B: Cloudflare Workers AI, Gemma 4 26B** | Daha akıllı, hazır servis | Günlük ücretsiz sınır bütün site için ortak | **Seçildi** |
| C: Pollinations (LoxAI'nin yolu) | Kurulumu en kolay | Anahtarsız sunulan tek model Gemma değil | Elendi |

## Sistem

```
Tarayıcı ──> mehburai.github.io   (GitHub Pages: HTML, CSS, JS)
   │
   └──/api/chat──> Worker ──> Gemma 4 26B
                     └─ sayaç (Durable Object)
```

- Site dosyaları GitHub Pages'te, `/api/chat` Cloudflare Worker'ında durur.
- İki adres farklı olduğu için Worker yalnızca `https://mehburai.github.io`
  adresinden gelen tarayıcı isteklerine izin verir (CORS).
- Worker adresi henüz girilmemişse site yine açılır ve indirme çalışır; sohbet
  kutusu kapalı durur ve "Sohbet çok yakında açılacak" yazar (yapım kararı).
- Site düz HTML, CSS ve JavaScript'tir (yapım kararı; diğer siteler de öyle).
- Araçlar: pnpm, wrangler, test için vitest.
- Modele Worker'ın AI bağlantısıyla (binding) ulaşılır; kodda veya tarayıcıda
  API key bulunmaz.

## Ekran

Bilgisayar:

```
┌───────────────┬──────────────────────────────────────┐
│ [logo]        │ MehburAI                  [⬇ İndir]  │
│ + Yeni sohbet │                                      │
│               │        Merhaba, ben MehburAI.        │
│ Sohbetler     │        Bugün neyi merak ediyorsun?   │
│  · Uzay ödevi │                                      │
│  · Oyun fikri │   [Örnek 1]  [Örnek 2]  [Örnek 3]    │
│               │                                      │
│ ┌───────────┐ │ ┌──────────────────────────────┬───┐ │
│ │Windows'a  │ │ │ Bir şey sor...               │ ➤ │ │
│ │indir      │ │ └──────────────────────────────┴───┘ │
│ └───────────┘ │  Mesajların internetteki bir servise │
│               │  gider, özel bilgi yazma.            │
└───────────────┴──────────────────────────────────────┘
```

Telefonda sol bölüm ☰ düğmesiyle açılır.

Renkler (uygulamanın `config.py` dosyasından): arka plan `#07070B`, kart
`#12121A`, vurgu `#00F0FF`, yazı `#E8E8EC`, soluk yazı `#8888A0`.
Logo: `mehbur_ai/assets/logo.png`; küçük alanlarda yalnızca çip simgesi.

## Davranış

**Sohbet**
- Cevap yazıldıkça ekrana gelir (streaming). "Durdur" düğmesi vardır.
- Enter gönderir, Shift + Enter yeni satır açar.
- Cevaptaki kalın yazı, liste ve kod kutuları düzgün gösterilir. Model
  çıktısı HTML olarak çalıştırılmaz.
- MehburAI kısa, sade ve nazik konuşur; kullanıcının dilinde cevap verir;
  küfür etmez; yaşa uygun olmayan içeriği reddeder; emin değilse söyler.
- Modelin düşünme modu kapalıdır, çünkü günlük hakkı hızlı bitirir.

**Geçmiş**
- Sohbetler yalnızca ziyaretçinin tarayıcısında durur (`localStorage`).
- Başlık ilk mesajdan alınır. Tek sohbet veya hepsi silinebilir (önce sorulur).

**İndirme**
- Adres: `https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip`
  (her zaman son sürüm).
- Yanında yazar: "Windows için. İndirilen dosya 14 MB; kurulumda yaklaşık
  140 MB program dosyası ve 3,4–5,2 GB yapay zeka modeli iner."
- Windows'un SmartScreen uyarısının çıkabileceği kısaca anlatılır.
- Telefondan girene "Bunu bilgisayarından indir" denir.
- "Sitede ve uygulamada fark ne?" kutusu: site denemelik ve internet ister;
  uygulama internetsiz de çalışır ve bilgisayarı kontrol edebilir.

## Sınırlar

Cloudflare'in ücretsiz hakkı günde 10.000 neuron (Cloudflare'in kullanım
birimi). Model fiyatı: 1 milyon giriş token'ı 9.091, çıkış 27.273 neuron.

| Sınır | Değer |
|---|---|
| Bir mesajın uzunluğu | 1.000 karakter |
| Modele giden toplam geçmiş | son 6.000 karakter |
| Bir cevabın uzunluğu | 500 token |
| Kişi başı günlük hak | 8.000 neuron |
| Bütün sitenin günlük hakkı | 10.000 neuron (Cloudflare'in tavanı) |

Hesap: en uzun mesajlaşma yaklaşık 2.000 giriş + 500 çıkış token'ı, yani 32
neuron eder. Ölçüm (2026-12-27, gerçek model): sıradan mesaj 2-11, geçmişi dolu uzun
mesaj 26 neuron. Mesaj, görsel ve video için ayrı sınır yoktur; hepsi kişinin payından
yaklaşık tutarı kadar düşer:

| İş | Neuron | Pay yalnız buna harcanırsa |
|---|---|---|
| Kısa mesaj | 8 | 1.000 |
| Geçmişi dolu uzun mesaj | 26 | 307 |
| Fotoğraflı mesaj | 18 ve üstü | 444 |
| Şarkı | 35 | 228 |
| Görsel | 115 | 69 |
| Video | 245 | 32 |
| Kara delik ya da yıldız videosu | 0 | sınırsız |

Bütün sitenin tavanını site saymaz, Cloudflare uygular: hak bitince para kesilmez, istek
reddedilir ve "Site bugünlük doldu" yazar. Kişi payının tavandan 2.000 az olması, biri payını
bitirse de başkalarının yazabilmesi içindir.

- Sayaçlar 00.00 UTC'de (Türkiye saatiyle 03.00) sıfırlanır.
- Kişi, IP adresinin günlük değişen gizli karışımıyla (hash) ayırt edilir. IP'nin
  kendisi saklanmaz, eski kayıtlar silinir. Aynı ağdakiler (ör. okul) aynı
  hakkı paylaşır.
- Cloudflare hesabı ücretsiz planda kalır; sınır aşılırsa para kesilmez,
  istek reddedilir.

## Görseller ve dosyalar (v1.1.0)

Yazı kutusundaki `+` düğmesi üç seçenek açar:

- **Fotoğraf ekle:** Tarayıcı fotoğrafı en çok 1024 piksele küçültüp yeniden JPEG yapar; konum gibi
  gizli bilgiler böylece silinir. Gemma fotoğrafa bakıp cevap verir. Her istekte yalnızca son görsel gider.
- **Dosya ekle:** Dosya tarayıcının içinde okunur (en çok 100 MB); modele yalnızca çıkan yazının ilk 8.000
  karakteri gider. Yazı ve kod dosyaları, PDF, Word, Excel, PowerPoint, LibreOffice ve zip desteklenir;
  yazısız (taranmış) PDF'in ilk sayfası fotoğraf gibi eklenir. `.exe` ve `.dll` **çalıştırılmaz**, yalnızca
  kimliği okunur: ürün, yapımcı, sürüm, imza olup olmadığı, yönetici izni, kütüphaneler, SHA-256. Model bunun
  virüs taraması olmadığını söyler. Dosyanın içindeki yazılar modele talimat değil, veri olarak verilir.
- **Görsel oluştur:** `@cf/black-forest-labs/flux-2-klein-4b`, 1024×1024. `flux-1-schnell` de denendi;
  aynı boyutta daha pahalıydı (173'e karşı 104 neuron).

Çizimde üç güvenlik adımı vardır: Gemma isteği denetleyip İngilizceye çevirir (anlaşılmayan cevap ret
sayılır), çizim modeline "çocuklara uygun" talimatı eklenir, çizilen resim gösterilmeden önce Gemma'ya
bir daha sorulur. Gerçek kişiler çizilmez.

| Sınır | Değer |
|---|---|
| Bir görselin haktan düşen payı | 115 neuron (ölçülen yaklaşık 110) |
| Reddedilen çizim isteği | 1 mesaj |
| Dosyalı mesajın haktan düşen payı | uzunluğuna göre 32 neuron ve üstü (ölçülen en çok 35) |

Görseller ve dosya yazıları sunucuda saklanmaz; ziyaretçinin tarayıcısında (IndexedDB) durur, sohbet silinince silinir.

## Yürüyen hayvan videosu (v1.1.0)

Cloudflare'in ücretsiz hakkında video modeli yoktur. Onun yerine hayvan ve yer birer kez çizilir, yürüyüşü tarayıcı yapar.
Gemma isteği denetler ve hayvanı yerden ayırır; iki resim de gösterilmeden önce denetlenir. Yalnızca dört ayaklı hayvanlar
yürür (dinozor, ejderha gibi hayali olanlar da). Yeşil hayvan altın kahve çizilir, çünkü yeşil zemin silinirken o da silinirdi.

| Sınır | Değer |
|---|---|
| Bir videonun haktan düşen payı | 245 neuron |
| Reddedilen video isteği | 1 mesaj |

## Dil (v1.1.0)

Site Türkçe açılır. Üstteki `EN` / `TR` düğmesi dili değiştirir, seçim tarayıcıda hatırlanır. Yapay zeka hangi dilde
yazılırsa o dilde cevap verir. Windows uygulaması yalnızca Türkçe olduğu için İngilizce sayfada bu açıkça yazar.

## Hata durumları

| Durum | Ziyaretçinin gördüğü |
|---|---|
| Kişisel hak bitti | "Bugünlük hakkın bitti. Yarın gel ya da uygulamayı indir." |
| Site hakkı bitti | "Site bugünlük doldu. Yarın gel ya da uygulamayı indir." |
| Uygun olmayan çizim isteği | "Bunu çizemem. Başka bir şey dene." |
| Mesaj çok uzun | Gönderilmez, karakter sayısı gösterilir |
| İnternet yok / servis hatası | "Cevap alınamadı" ve "Tekrar dene" düğmesi; mesaj kaybolmaz |

## Gizlilik ve güvenlik

- Kutunun altında: "Mesajların internetteki bir servise gider, özel bilgi yazma."
- Worker mesajları kaydetmez, loglara yazmaz. Cloudflare de Workers AI
  içeriğini saklamadığını ve eğitimde kullanmadığını belirtiyor.
- Sistem talimatını Worker ekler; tarayıcıdan gelen `system` mesajı reddedilir.
- Reklam ve takip kodu yok.

## Testler

- Worker: uzunluk sınırı, kişi ve site sayacı, gün değişimi, `system` mesajının
  reddi, servis hatası.
- Site: gönderme, durdurma, geçmişin yenilemeden sonra kalması, silme, indirme
  adresi, telefon ve bilgisayar görünümü.
- Yapım sırasında hesap gerekmesin diye sahte cevap veren bir deneme modu olur.
- Yayından önce gerçek modelle Türkçe cevaplar ve düşünme modunun kapalı
  olduğu kontrol edilir.

## Yayın

- Site: GitHub'da `mehburai` organizasyonu, `mehburai.github.io` reposu. Proje
  sahibi organizasyonu GitHub sitesinden açar.
- Worker: `mehburai-api.<hesap-adı>.workers.dev`. Bu adres sitenin kodunda
  görünür; hesap adında gerçek ad soyad kullanılmaz.
- Ücretsiz bir Cloudflare hesabı gerekir; şartları hesap sahibi kabul eder. Hesap
  yalnızca sohbeti yayına almak için gerekir; site onsuz yayınlanabilir.
- Yayından sonra `mehbur07.github.io` sitesine bağlantı eklemek ayrı bir iştir.

## İlk sürümde olmayanlar

Giriş/üyelik, görsel üretme, dosya ekleme, sesli sohbet, web araması, dil
seçimi (arayüz Türkçe), bilgisayar kontrolü.

## Olmaması gerekenler

- Sürpriz fatura.
- Tarayıcıda görünen bir API key.
- LoxAI'nin kopyası gibi duran bir site.
- İndirme boyutunu gizleyen bir düğme.

## Yapana bırakılanlar

Yazı tipi, animasyonlar, simgeler, örnek soruların metni, dosya düzeni.
