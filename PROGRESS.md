### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Faz 0 ve Faz 1 bitti. Servisler karşılaştırıldı, Cloudflare Workers AI'da (Gemma 4 26B) kalındı. Sohbet API'si `worker/` klasöründe: mesaj denetimi, günlük sayaç (kişi 20, site 300) ve parça parça gelen sahte cevap. Hesap gerekmeden `pnpm dev:api` ile çalışır. Hiçbir şey Cloudflare'e yüklenmedi. Test eklentisinin adı değiştiği için `@cloudflare/vitest-plugin` kullanıldı.
- **Son Commit:** 3752870 feat: add chat API with streaming
- **Aktif Branch:** feature/chat-api (PR ile main'e girecek)
- **Sıradaki İlk İş (Next Action):** Proje sahibi "başla" derse Faz 2 (Görev 4-5): sohbet geçmişi, cevap okuma ve biçimlendirme.
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** `site/` klasörü henüz yok; `pnpm dev:site` ve `pnpm test:e2e` Faz 3'te kullanılabilecek. API 64 KB'tan büyük isteği reddeder; Faz 2'de site, geçmişi göndermeden önce son 6.000 karaktere kısaltmalı, yoksa çok uzun sohbetler takılabilir. Gerçek model henüz denenmedi (Faz 5); o fazda girişi Cloudflare hesabının sahibi yapar.
