### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Faz 0, 1, 2, 3 ve 4 bitti. Site `https://mehburai.github.io` adresinde. Her PR'da testler, `main`'e merge olunca yayın kendiliğinden çalışır (`.github/workflows/`). GitHub Pages bu repoda kendiliğinden açılmıştı ve README'yi gösteriyordu; kaynağı "GitHub Actions" yapıldı, artık yalnızca `site/` yayınlanır.
- **Son Commit:** 97a67ce chore: publish site with GitHub Pages
- **Aktif Branch:** chore/pages-deploy (PR ile main'e girecek)
- **Sıradaki İlk İş (Next Action):** Proje sahibi "başla" derse Faz 5 (Görev 8): gerçek sohbeti açmak. Önce hesap sahibinin bu bilgisayarda Cloudflare'e giriş yapması gerekir.
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** Yayında `API_URL` boş olduğu için sohbet Faz 5'e kadar kapalı durur, indirme çalışır. Yerel API'nin günlük sayacı `worker/.wrangler/` içinde kalıcıdır; denerken 20 hak biterse `--persist-to` ile boş bir klasör verilebilir. Gerçek model henüz denenmedi (Faz 5); cevapsız kalan mesajdan sonra yeni mesaj yazılınca art arda iki kullanıcı mesajı gider, gerçek modelin bunu kabul ettiği Faz 5'te denenmeli.
