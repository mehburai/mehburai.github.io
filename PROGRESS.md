### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Tasarım, yapım planı ve yol haritası yazıldı. Faz 0: pnpm, Vite, Vitest, jsdom ve Playwright kuruldu; `.gitignore`, README ve CHANGELOG eklendi; proje `mehburai/mehburai.github.io` reposuna yüklendi, `main` koruması ve Dependabot uyarıları açıldı. Cloudflare hesabı açılamadığı için sohbet servisi yeniden seçilecek. Faz 1 ve sonrası proje sahibinin onayını bekliyor.
- **Son Commit:** 9581e01 chore: set up project tooling
- **Aktif Branch:** main
- **Sıradaki İlk İş (Next Action):** Faz 1'den önce sohbet servisini yeniden seçmek (Cloudflare hesabı açılamadı).
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** `site/` klasörü henüz yok; `pnpm dev:site` ve `pnpm test:e2e` Faz 3'te kullanılabilecek. Henüz test dosyası olmadığı için `vitest.config.js` içinde `passWithNoTests` açık; ilk testler eklenince kaldırılacak. Tasarım ve yapım planı hâlâ Cloudflare'e göre yazılı; servis seçilince güncellenecek.
