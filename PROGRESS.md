### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Faz 0, 1 ve 2 bitti. Faz 2'de `site/js/` klasörüne sohbet geçmişi (`storage.js`), cevap okuyucu (`api.js`), güvenli biçimlendirme (`markdown.js`) ve ayarlar (`config.js`) eklendi. Geçmiş, iki sekme açıkken veya tarayıcı kaydı kapalı ya da doluyken de çalışır. Okuyucu, Faz 1'in yerel API'siyle birlikte denendi.
- **Son Commit:** 9f6e052 feat: add streaming client and safe markdown
- **Aktif Branch:** feature/chat-client (PR ile main'e girecek)
- **Sıradaki İlk İş (Next Action):** Proje sahibi "başla" derse Faz 3 (Görev 6): sohbet sayfası. Ekran görüntüleri proje sahibine gösterilir, beğenilmeden merge edilmez.
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** Henüz sayfa (`index.html`) yok; `pnpm dev:site` ve `pnpm test:e2e` Faz 3'te kullanılabilecek. Faz 3'te boş assistant mesajı geçmişe yazılmamalı: API boş mesajı reddeder ve sohbet takılır. Yerel API'nin günlük sayacı `worker/.wrangler/` içinde kalıcıdır; denerken 20 hak biterse `--persist-to` ile boş bir klasör verilebilir. Gerçek model henüz denenmedi (Faz 5); o fazda girişi Cloudflare hesabının sahibi yapar.
