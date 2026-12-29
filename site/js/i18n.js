// Sitenin dili. Türkçe yazılar HTML'de ve kodda durur, İngilizceleri bu sözlüktedir.
// Çevirisi unutulan yazıyı testler yakalar (tests/site/i18n.test.js).
const KEY = 'mehburai.lang';

export const EN = {
  // Sayfa
  'Sohbetler ve indirme': 'Chats and download',
  'Yeni sohbet': 'New chat',
  Sohbetler: 'Chats',
  'Hepsini sil': 'Delete all',
  'Sohbetlerin burada görünecek. Yalnızca bu tarayıcıda dururlar.':
    'Your chats will appear here. They stay in this browser only.',
  'Uygulamayı indir': 'Download the app',
  'Bunu bilgisayarından indir.': 'Download this on your computer.',
  'Uygulama telefonda çalışmaz.': 'The app does not run on phones.',
  "Windows'a indir": 'Download for Windows',
  // Uygulamanın kendisi yalnızca Türkçe; indirmeden önce bilinsin.
  'Windows için. İndirilen dosya 14 MB; kurulumda yaklaşık 140 MB program dosyası ve 3,4–5,2 GB yapay zeka modeli iner.':
    'For Windows. The app is in Turkish only. The download is 14 MB; setup then downloads about 140 MB of program files and a 3.4–5.2 GB AI model.',
  'Windows uyarı verirse': 'If Windows shows a warning',
  'Uygulama yeni olduğu için Windows “kişisel bilgisayarınızı korudu” diyebilir. Dosyayı buradan indirdiysen “Ek bilgi”ye, sonra “Yine de çalıştır”a bas.':
    'The app is new, so Windows may say it “protected your PC”. If you downloaded the file from here, choose “More info”, then “Run anyway”.',
  'Sitede ve uygulamada fark ne?': 'How do the site and the app differ?',
  'Menüyü aç': 'Open menu',
  İndir: 'Download',
  'Merhaba, ben MehburAI.': 'Hi, I’m MehburAI.',
  'Bugün neyi merak ediyorsun?': 'What are you curious about today?',
  'Kara delikler nasıl oluşur?': 'How do black holes form?',
  'Kısa ve komik bir hikâye yaz': 'Write a short, funny story',
  'Kesirleri pizzayla anlat': 'Explain fractions with pizza',
  Kaldır: 'Remove',
  'Dosya ekle, görsel, şarkı veya video oluştur': 'Add a file, create an image, a song or a video',
  'Fotoğraf ekle': 'Add photo',
  'Dosya ekle': 'Add file',
  'Görsel oluştur': 'Create image',
  'Şarkı yap': 'Make a song',
  'Video yap': 'Make a video',
  Mesajın: 'Your message',
  'Bir şey sor': 'Ask anything',
  Gönder: 'Send',
  Durdur: 'Stop',
  'Mesajların internetteki bir servise gider, özel bilgi yazma.':
    'Your messages go to an online service, so don’t share private information.',

  // Fark kutusu
  'Bu site': 'This site',
  Uygulama: 'App',
  'Ne için?': 'What for?',
  'Denemek için': 'Trying it out',
  'Her gün kullanmak için': 'Everyday use',
  İnternet: 'Internet',
  Gerekir: 'Needed',
  'İnternetsiz de çalışır': 'Works offline too',
  'Mesaj sınırı': 'Message limit',
  'Günde yaklaşık 1000 kısa mesaj, 65 görsel ya da 30 video; hakkı bütün site paylaşır':
    'About 1000 short messages, 65 images or 30 videos a day, shared by the whole site',
  'Sınır yok': 'No limit',
  'Bilgisayarı kontrol': 'Computer control',
  Yapamaz: 'No',
  'Program açar, sesi ayarlar': 'Opens programs, sets the volume',
  Kurulum: 'Setup',
  Gerekmez: 'Not needed',
  'Yaklaşık 7 GB boş yer ister': 'Needs about 7 GB of free space',
  Kapat: 'Close',
  Vazgeç: 'Cancel',

  // Sohbet
  'Bugünlük hakkın bitti. Saat {0} olunca yenilenir. Kara delik gibi uzay videolarını yine de yapabilirsin.':
    'You’ve used up your share for today. It renews at {0}. You can still make space videos like a black hole.',
  'Site bugünlük doldu. Saat {0} olunca yenilenir. Kara delik gibi uzay videolarını yine de yapabilirsin.':
    'The site is full for today. It renews at {0}. You can still make space videos like a black hole.',
  'Kara delik videosu yap': 'Make a black hole video',
  'Kara delik': 'Black hole',
  'Kalan: {0} mesaj': 'Left: {0} messages',
  'Kalan: {0} görsel': 'Left: {0} images',
  'Kalan: {0} şarkı': 'Left: {0} songs',
  'Kalan: {0} video': 'Left: {0} videos',
  'Yenilenme: {0}': 'Renews at {0}',
  'Bunu çizemem. Başka bir şey dene.': 'I can’t draw that. Try something else.',
  'Bunun videosunu yapamam. Başka bir şey dene.': 'I can’t make a video of that. Try something else.',
  'Bunun şarkısını yapamam. Başka bir şey dene.': 'I can’t make a song about that. Try something else.',
  '“{0}” sohbetini sil': 'Delete chat “{0}”',
  '“{0}” sohbeti silinsin mi?': 'Delete the chat “{0}”?',
  Sil: 'Delete',
  'Bütün sohbetler silinsin mi?': 'Delete all chats?',
  Çiziyorum: 'Drawing',
  Besteliyorum: 'Composing',
  'Video hazırlıyorum': 'Making the video',
  'Cevap geliyor': 'Answering',
  'Tekrar dene': 'Try again',
  'Cevabı durdurdun.': 'You stopped the answer.',
  'Cevap yarıda kesildi.': 'The answer was cut off.',
  'Bu mesaj cevapsız kaldı.': 'This message wasn’t answered.',
  'Cevap alınamadı.': 'Couldn’t get an answer.',
  'Diğer sohbette cevap geliyor. Bitince buradan yazabilirsin.':
    'An answer is arriving in another chat. You can write here when it’s done.',
  'Sohbet çok yakında açılacak. Uygulamayı şimdi indirebilirsin.':
    'Chat is opening very soon. You can download the app now.',

  // Fotoğraf, dosya, çizim ve şarkı
  Tür: 'Style',
  Otomatik: 'Automatic',
  Sinematik: 'Cinematic',
  Anime: 'Anime',
  'Çizgi film': 'Cartoon',
  '3D animasyon': '3D animation',
  Suluboya: 'Watercolor',
  Piksel: 'Pixel',
  'Eski film': 'Old film',
  'Dosya türü': 'File type',
  'Okunuyor…': 'Reading…',
  'Fotoğraf eklendi': 'Photo added',
  'Ne çizeyim?': 'What should I draw?',
  'Ne hakkında şarkı yapayım?': 'What should the song be about?',
  'Ne videosu yapayım?': 'What should the video be about?',
  'Fotoğraf hakkında bir şey sor': 'Ask about the photo',
  'Dosya hakkında bir şey sor': 'Ask about the file',
  'Fotoğraf internetteki bir servise gider. Yüzün, adın ya da özel bilgiler görünmesin.':
    'The photo goes to an online service. Make sure it doesn’t show your face, name or private details.',
  'Dosya uzun, yalnızca başı okundu.': 'The file is long, so only the beginning was read.',
  'İçindeki yazı internetteki bir servise gider, özel bilgi olmasın.':
    'Its text goes to an online service, so it shouldn’t contain private information.',
  'Yapay zeka bazen yanlış çizer. Bir görsel yaklaşık 14 mesajlık hak kullanır.':
    'AI sometimes draws things wrong. An image uses about as much as 14 messages.',
  'Sözleri ve melodiyi yapay zeka yazar, çalgıları tarayıcın çalar. Yaklaşık 4 mesajlık hak kullanır.':
    'AI writes the lyrics and the tune, your browser plays the instruments. It uses about as much as 4 messages.',
  'Bir video yaklaşık 30 mesajlık hak kullanır. Kara delik, solucan deliği, süpernova ve Güneş Sistemi sınırsızdır.':
    'A video uses about as much as 30 messages. Black holes, wormholes, supernovas and the Solar System are unlimited.',
  'Video hazırlanıyor…': 'Preparing the video…',
  'Bu video açılamadı.': 'This video couldn’t be opened.',
  Müzik: 'Music',
  'Müzik ekle': 'Add music',
  'Müziği kaldır': 'Remove music',
  sessiz: 'silent',
  'Önce + düğmesiyle bir şarkı yap, sonra buradan ekle.': 'First make a song with the + button, then add it here.',
  Duraklat: 'Pause',
  Oynat: 'Play',
  'Kaydediliyor…': 'Saving…',
  'Bu tarayıcı kaydedemedi.': 'This browser couldn’t save it.',
  'Şarkı hazırlanıyor…': 'Getting the song ready…',
  'Sesin kaynağı': 'Voice credits',
  'Ses indirilemedi, yalnızca çalgılar çalıyor.': 'The voice couldn’t be downloaded, so only the instruments play.',
  'Bu tarayıcı şarkıyı çalamadı. Sözleri aşağıda.': 'This browser couldn’t play the song. The lyrics are below.',
  'Eklediğin fotoğraf': 'Photo you added',
  'Bu görsel artık tarayıcında yok.': 'This image is no longer in your browser.',
  Kaydet: 'Save',
  Paylaş: 'Share',
  Tamam: 'OK',
  'Siteyi ana ekrana ekle': 'Add the site to the home screen',
  "Siteyi Safari'de aç.": 'Open the site in Safari.',
  "Safari'nin Paylaş düğmesine bas (kutudan çıkan yukarı ok).": 'Tap the Share button in Safari (an arrow coming up out of a box).',
  '“Ana Ekrana Ekle”yi seç.': 'Choose “Add to Home Screen”.',
  'Simgeden açılan MehburAI boş başlar: buradaki sohbetlerin orada görünmez, silinmez de.':
    'MehburAI opened from the icon starts empty: your chats here won’t show there, and they won’t be deleted either.',
  'Hazırlanıyor…': 'Getting ready…',
  'Hazır, paylaş': 'Ready, share',
  'Bu tarayıcı paylaşamadı.': 'This browser couldn’t share it.',
  'Bu dosya çok büyük. En çok 100 MB olabilir.': 'This file is too large. The limit is 100 MB.',
  'Bu dosya açılamadı. JPG ya da PNG dene.': 'Couldn’t open this file. Try a JPG or PNG.',
  'Bu dosya açılamadı. Bozuk ya da şifreli olabilir.':
    'Couldn’t open this file. It may be damaged or password-protected.',
  'Bu fotoğrafta ne var?': 'What’s in this photo?',
  'Bu dosya ne? Kısaca anlat.': 'What is this file? Explain briefly.',

  // Yaptıklarım
  Yaptıklarım: 'My creations',
  Göster: 'Show',
  Tümü: 'All',
  Görsel: 'Image',
  Şarkı: 'Song',
  Video: 'Video',
  'Burada henüz bir şey yok. Yazı kutusundaki + düğmesiyle görsel, şarkı ya da video yap.':
    'Nothing here yet. Use the + button in the message box to make an image, a song or a video.',
  'Yalnızca bu tarayıcıda dururlar. Bir sohbeti silersen içindekiler buradan da silinir.':
    'They stay in this browser only. Deleting a chat also removes its creations from here.',
  Geri: 'Back',
  'Sohbete git': 'Go to chat',

  // 404 sayfası
  'Bu sayfa yok | MehburAI': 'Page not found | MehburAI',
  'Bu sayfa yok': 'Page not found',
  'Adres yanlış yazılmış ya da sayfa kaldırılmış olabilir.':
    'The address may be mistyped, or the page may have been removed.',
  'Sohbete dön': 'Back to chat',
};

export let lang = saved();

// Yazının seçili dildeki hali. {0} yerine value gelir.
export function t(text, value) {
  const result = (lang === 'en' && EN[text]) || text;
  return value === undefined ? result : result.replace('{0}', () => value);
}

// HTML'deki yazıların yerleri; Türkçeleri saklanır ki geri dönülebilsin.
const places = pageTexts(document);

export function pageTexts(root) {
  const found = [];
  const add = (text, set) => {
    const [, before, middle, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    // HTML'de uzun yazılar birkaç satıra bölünür.
    if (middle) found.push({ text: middle.replace(/\s+/g, ' '), set: (value) => set(before + value + after) });
  };
  for (const node of root.querySelectorAll('title, body *')) {
    for (const name of ['aria-label', 'placeholder', 'alt']) {
      if (node.hasAttribute(name)) add(node.getAttribute(name), (value) => node.setAttribute(name, value));
    }
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) add(child.data, (value) => (child.data = value));
    }
  }
  return found;
}

export function translatePage() {
  document.documentElement.lang = lang;
  for (const { text, set } of places) set(t(text));
}

export function setLang(value) {
  lang = value;
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Kayıt kapalıysa seçim bu sayfada geçerli olur.
  }
  translatePage();
}

// Site Türkçe açılır; İngilizce yalnızca seçilince gelir.
function saved() {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

translatePage();
