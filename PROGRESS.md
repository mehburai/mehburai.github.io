### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Faz 0-5 bitti. Sohbet API'si `https://mehburai-api.mehburai.workers.dev` adresinde, site ona bağlandı. Gerçek modelle denendi: Türkçe düzgün, düşünme metni yok, küfre sakin cevap, tehlikeli istek reddediliyor, art arda iki kullanıcı mesajı sorun çıkarmıyor. Mesaj başına en çok 26 neuron ölçüldü (sınır 32), günlük sınırlar değişmedi. Model matematikte LaTeX kullandığı için talimata düz yazı kuralı eklendi.
- **Son Commit:** eeffa47 feat: enable live chat
- **Aktif Branch:** feature/enable-chat (PR ile main'e girecek)
- **Sıradaki İlk İş (Next Action):** Proje sahibi yayındaki sohbeti kendi telefonunda dener; sorun yoksa ve onaylarsa `v1.0.0` tag'i atılır.
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** `worker/` değişirse API kendiliğinden yayınlanmaz, `pnpm deploy:api` gerekir; yeni sürümün her yere yayılması birkaç saniye sürebilir. Günlük haklar 03.00'te (Türkiye) sıfırlanır; aynı evdeki cihazlar 20 hakkı paylaşır. Yerel API'nin günlük sayacı `worker/.wrangler/` içinde kalıcıdır; denerken 20 hak biterse `--persist-to` ile boş bir klasör verilebilir.
