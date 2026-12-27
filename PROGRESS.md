### [2026-12-27 - Mehbur07]
- **Yapılanlar & Kararlar:** Faz 0, 1, 2 ve 3 bitti. Faz 3'te sohbet sayfası, indirme bölümü, telefon görünümü ve 404 sayfası yapıldı; proje sahibi görüntüleri beğendi. Başlık yazı tipi Josefin Sans, `site/fonts/` içinden yüklenir. Telefonda üstteki "İndir" dosyayı indirmez, indirme bölümünü açar. Yarım kalan cevap yalnızca ekranda durur; yeni mesaj yazılırsa geçmişe eklenir.
- **Son Commit:** 4ae2c6c feat: add chat and download page
- **Aktif Branch:** feature/chat-page (PR ile main'e girecek)
- **Sıradaki İlk İş (Next Action):** Proje sahibi "başla" derse Faz 4 (Görev 7): siteyi GitHub Pages'te yayınlamak.
- **Bilinen Sorunlar / Dikkat Edilmesi Gerekenler:** Site henüz yayında değil. Yayında `API_URL` boş olduğu için sohbet Faz 5'e kadar kapalı durur, indirme çalışır. Yerel API'nin günlük sayacı `worker/.wrangler/` içinde kalıcıdır; denerken 20 hak biterse `--persist-to` ile boş bir klasör verilebilir. Gerçek model henüz denenmedi (Faz 5); cevapsız kalan mesajdan sonra yeni mesaj yazılınca art arda iki kullanıcı mesajı gider, gerçek modelin bunu kabul ettiği Faz 5'te denenmeli.
