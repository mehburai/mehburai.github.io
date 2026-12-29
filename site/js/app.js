import { ChatError, drawImage, makeVideo, readQuota, sendChat, writeSong } from './api.js';
import { API_URL, DOWNLOAD_URL, MAX_MESSAGE } from './config.js';
import { element, icon } from './dom.js';
import { MAX_FILE, readFile } from './files.js';
import { collect, createGallery } from './gallery.js';
import { lang, setLang, t } from './i18n.js';
import * as images from './images.js';
import { renderMarkdown } from './markdown.js';
import { clipOf } from './music.js';
import { readyFilm } from './ready.js';
import { imageFormats, songFormats, videoFormats } from './save.js';
import { arrange, forgetSongs, songText, songUrl } from './song.js';
import { createStore } from './storage.js';
import { styleIn, STYLES } from './styles.js';
import { loadVideo, picturesOf } from './video.js';

const COUNTER_FROM = MAX_MESSAGE - 200;
// Tekrar denemenin işe yaramayacağı durumlar.
const FINAL = {
  user_limit: 'Bugünlük hakkın bitti. Saat {0} olunca yenilenir. Kara delik gibi uzay videolarını yine de yapabilirsin.',
  site_limit: 'Site bugünlük doldu. Saat {0} olunca yenilenir. Kara delik gibi uzay videolarını yine de yapabilirsin.',
  unsafe: 'Bunu çizemem. Başka bir şey dene.',
  unsafe_song: 'Bunun şarkısını yapamam. Başka bir şey dene.',
  unsafe_video: 'Bunun videosunu yapamam. Başka bir şey dene.',
};

// Fotoğraf olarak açılan türler; ötekiler dosya olarak okunur.
const PHOTO = /^image\/(jpeg|png|webp|gif|bmp|avif|heic|heif)$/;

const $ = (id) => document.getElementById(id);
const sidebar = $('sidebar');
const page = $('page');
const menu = $('menu');
const scroller = $('scroller');
const messages = $('messages');
const tail = $('tail');
const input = $('input');
const examples = document.querySelectorAll('.examples button');

// Dokunmatik cihaz: uygulama kurulamaz, yazı kutusuna geçmek ekran klavyesini açar.
const touch = matchMedia('(hover: none) and (pointer: coarse)');
// CSS'teki dar ekran sınırıyla aynı; bu genişlikte sol bölüm menüye dönüşür.
const narrow = matchMedia('(max-width: 800px)');

const store = createStore();
// Ekrandaki sohbet; null ise henüz mesajı olmayan yeni sohbet.
let currentId = null;
// Gelmekte olan cevap: { chatId, text, controller }. Aynı anda yalnızca bir tane olur.
let active = null;
// Cevabı alınamayan sohbetler: id -> { code, text (gelen kısım) }.
const failures = new Map();
// + düğmesiyle seçilen: fotoğraf { blob, url }, dosya { name, text, cut }, görsel oluşturma, şarkı veya video yapma.
let photo = null;
let file = null;
let drawing = false;
let singing = false;
let filming = false;
// Görselin ya da videonun seçilen türü (styles.js).
let style = 'auto';
// Okunmakta olan dosya; bu sırada başka seçim yapılırsa sonucu yok sayılır.
let reading = null;
let attachError = '';
// Bugün kalan hak (api.js, readQuota); bilinmiyorsa gösterilmez.
let quota;

// --- Gönderme ---

// draw: çizim isteği, sing: şarkı isteği, film: video isteği, style: çizimin ya da videonun türü, image: eklenen fotoğraf (Blob), file: eklenen dosya { name, text }.
function send(text, { draw, sing, film, style, image, file } = {}) {
  const content = text.trim();
  if (!API_URL || active || !content || content.length > MAX_MESSAGE) return false;
  const chat = (currentId && store.get(currentId)) || store.create();
  // Yarım cevabın ardından yeni mesaj yazıldı: gelen kısım konuşmada kalsın.
  const partial = failures.get(chat.id)?.text;
  if (partial?.trim()) store.append(chat.id, { role: 'assistant', content: partial });
  const message = { role: 'user', content };
  if (draw) message.draw = true;
  if (sing) message.sing = true;
  if (film) message.video = true;
  // Düğmeyle seçilmediyse tür yazıdan anlaşılır: "anime ejderha".
  const kind = style === 'auto' ? styleIn(content) : style;
  if ((draw || film) && kind !== 'auto') message.style = kind;
  if (image) images.put((message.image = crypto.randomUUID()), image);
  if (file) {
    message.file = { id: crypto.randomUUID(), name: file.name };
    images.put(message.file.id, file.text);
  }
  store.append(chat.id, message);
  currentId = chat.id;
  answer(chat.id);
  return true;
}

// Sohbetin son mesajına cevap ister. Cevap, ekranda hangi sohbet olursa olsun chatId'ye yazılır.
async function answer(chatId) {
  if (active) return;
  const run = { chatId, text: '', controller: new AbortController() };
  active = run;
  failures.delete(chatId);
  render();
  scrollToEnd();
  focusInput();

  let code = null;
  const reply = { role: 'assistant' };
  const { messages: history } = store.get(chatId);
  const { draw, sing, video, style, content: prompt } = history.at(-1);
  try {
    if (draw) {
      const picture = await drawImage({ prompt, style, signal: run.controller.signal });
      Object.assign(reply, { content: prompt, draw: true, image: crypto.randomUUID() });
      if (store.get(chatId)) images.put(reply.image, picture);
    } else if (sing) {
      const song = await writeSong({ prompt, signal: run.controller.signal });
      Object.assign(reply, { content: songText(song), song: { id: crypto.randomUUID(), ...song } });
    } else if (video) {
      const ready = readyFilm(prompt);
      const { film, pictures } = ready ? { film: ready, pictures: {} } : await makeVideo({ prompt, style, signal: run.controller.signal });
      Object.assign(reply, { content: prompt, video: { id: crypto.randomUUID(), film, style } });
      for (const [part, picture] of Object.entries(pictures)) {
        reply.video[part] = crypto.randomUUID();
        if (store.get(chatId)) images.put(reply.video[part], picture);
      }
    } else {
      await sendChat({
        messages: history,
        signal: run.controller.signal,
        onText(part) {
          run.text += part;
          if (currentId === chatId) scheduleTail();
        },
      });
    }
    // Boş cevap kaydedilirse API sonraki mesajları reddeder; hata sayılır.
    if (!draw && !sing && !video && !run.text.trim()) code = 'service';
  } catch (error) {
    if (run.controller.signal.aborted) code = run.text.trim() ? null : 'stopped';
    else code = error instanceof ChatError ? error.code : 'service';
    if (sing && code === 'unsafe') code = 'unsafe_song';
    if (video && code === 'unsafe') code = 'unsafe_video';
  }

  active = null;
  // Birazdan gizlenecek düğmede kalan klavye odağı kaybolmasın.
  if (document.activeElement === $('stop')) focusInput();
  if (code) failures.set(chatId, { code, text: run.text });
  // Sohbet bu arada silindiyse append hiçbir şey yazmaz.
  else store.append(chatId, { content: run.text, ...reply });
  render();
  refreshQuota();
}

async function refreshQuota() {
  if (API_URL) quota = await readQuota();
  renderQuota();
}

// Cloudflare hakkı gece yarısı (UTC) yeniler; saat ziyaretçinin saatine çevrilir.
const resetTime = () => new Date(new Date().setUTCHours(24, 0, 0, 0)).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

// --- Ekran ---

function render() {
  const chat = currentId ? store.get(currentId) : undefined;
  if (!chat) currentId = null;
  renderList();
  renderThread(chat);
  renderComposer();
}

function renderList() {
  const chats = store.list();
  const list = $('chat-list');
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  list.replaceChildren(
    ...chats.map(({ id, title }) => {
      const open = element('button', 'chat', title);
      open.type = 'button';
      open.dataset.key = `open ${id}`;
      if (id === currentId) open.setAttribute('aria-current', 'true');
      open.addEventListener('click', () => show(id));

      const remove = element('button', 'icon-button remove');
      remove.type = 'button';
      remove.dataset.key = `remove ${id}`;
      remove.setAttribute('aria-label', t('“{0}” sohbetini sil', title));
      remove.append(icon('M7 7l10 10M17 7 7 17'));
      remove.addEventListener('click', () => removeChat(id, title));

      const item = element('li', active?.chatId === id ? 'busy' : '');
      item.append(open, remove);
      return item;
    }),
  );
  // Liste yeniden çizildi; klavye odağı aynı düğmeye geri verilir.
  if (focused) [...list.querySelectorAll('button')].find((b) => b.dataset.key === focused)?.focus();
  $('no-chats').hidden = chats.length > 0;
  $('clear-chats').hidden = chats.length === 0;
}

let shownId = null;

function renderThread(chat) {
  $('welcome').hidden = Boolean(chat);
  $('thread').hidden = !chat;
  // Başka sohbete geçince bütün geçmiş sesli okunmasın; yalnızca yeni gelen cevap okunsun.
  const switched = shownId !== currentId;
  messages.setAttribute('aria-live', switched ? 'off' : 'polite');
  if (switched) messages.replaceChildren();
  shownId = currentId;

  const stick = nearEnd();
  for (const message of chat?.messages.slice(messages.childElementCount) ?? []) {
    messages.append(messageElement(message));
  }
  renderTail(chat);
  if (stick || switched) scrollToEnd();
}

// Son mesajın altı: gelmekte olan cevap ya da hata.
function renderTail(chat) {
  tail.replaceChildren();
  if (!chat) return;
  if (active?.chatId === chat.id) {
    const live = messageElement({ role: 'assistant', content: active.text });
    live.classList.add('live');
    if (!active.text) live.append(typingElement(waitingText(chat.messages.at(-1))));
    tail.append(live);
    return;
  }
  if (chat.messages.at(-1).role !== 'user') return;

  const { code, text } = failures.get(chat.id) ?? {};
  if (text) tail.append(messageElement({ role: 'assistant', content: text }));
  const box = element('div', 'failure');
  box.setAttribute('role', 'alert');
  box.append(element('p', '', t(failureText(code), resetTime())));
  if (!FINAL[code] && API_URL) {
    const retry = element('button', 'button outline small', t('Tekrar dene'));
    retry.type = 'button';
    // Başka sohbete cevap gelirken ikinci istek açılmaz.
    retry.disabled = Boolean(active);
    retry.addEventListener('click', () => answer(chat.id));
    box.append(retry);
  }
  // Kara deliği tarayıcı çizer; hak bitince de yapılır.
  if (code === 'user_limit' || code === 'site_limit') {
    const hole = element('button', 'button outline small', t('Kara delik videosu yap'));
    hole.type = 'button';
    hole.disabled = Boolean(active);
    hole.addEventListener('click', () => send(t('Kara delik'), { film: true }));
    box.append(hole);
  }
  tail.append(box);
}

function waitingText({ draw, sing, video }) {
  if (draw) return t('Çiziyorum');
  if (video) return t('Video hazırlıyorum');
  return sing ? t('Besteliyorum') : t('Cevap geliyor');
}

function failureText(code) {
  if (FINAL[code]) return FINAL[code];
  if (code === 'stopped') return 'Cevabı durdurdun.';
  if (code === 'interrupted') return 'Cevap yarıda kesildi.';
  if (code === undefined) return 'Bu mesaj cevapsız kaldı.';
  return 'Cevap alınamadı.';
}

// Parçalar çok hızlı gelebilir; ekran en çok her karede bir kez çizilir.
let frame = 0;
function scheduleTail() {
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (!active || active.chatId !== currentId) return;
    const stick = nearEnd();
    tail.querySelector('.live')?.replaceChildren(renderMarkdown(active.text));
    if (stick) scrollToEnd();
  });
}

function renderComposer() {
  const here = active !== null && active.chatId === currentId;
  const elsewhere = active !== null && !here;
  const length = input.value.trim().length;
  const tooLong = length > MAX_MESSAGE;
  $('send').hidden = here;
  $('stop').hidden = !here;
  $('send').disabled = !API_URL || elsewhere || Boolean(reading) || (length === 0 && !photo && !file) || tooLong;
  $('plus').disabled = !API_URL;
  $('attached').hidden = !photo && !file && !drawing && !singing && !filming && !reading;
  $('attached-text').textContent = attachedText();
  $('photo-preview').hidden = !photo;
  renderStyles();
  if (photo) $('photo-preview').src = photo.url;
  examples.forEach((button) => (button.disabled = !API_URL || elsewhere));
  $('counter').hidden = length < COUNTER_FROM;
  $('counter').textContent = `${length}/${MAX_MESSAGE}`;
  $('counter').classList.toggle('over', tooLong);
  input.setAttribute('aria-invalid', String(tooLong));
  const hint = API_URL ? t(placeholder()) : '';
  if (input.placeholder !== hint) {
    input.placeholder = hint;
    // Uzun ipucu dar telefonda iki satır olur; kutu ona göre büyür, sonra küçülür.
    fitInput();
  }
  renderQuota();
  const note = noteText(elsewhere).map((text) => t(text)).join(' ');
  // Aynı yazı yeniden yazılırsa ekran okuyucu her tuşta tekrar okur.
  if ($('note').textContent !== note) $('note').textContent = note;
}

// Oyundaki can barı gibi: kalan hak ve seçili işten yaklaşık kaç tane daha yapılabileceği.
function renderQuota() {
  $('quota').hidden = !quota || !$('counter').hidden;
  if (!quota) return;
  const [kind, text] = drawing
    ? ['image', 'Kalan: {0} görsel']
    : singing
      ? ['song', 'Kalan: {0} şarkı']
      : filming
        ? ['video', 'Kalan: {0} video']
        : ['chat', 'Kalan: {0} mesaj'];
  const left = quota.left[kind];
  // Görsele yetmeyen hak birkaç mesaja yetebilir; saat ancak hiçbir şey kalmayınca yazılır.
  $('quota-text').textContent = quota.left.chat ? t(text, left ? `~${left}` : 0) : t('Yenilenme: {0}', resetTime());
  $('quota-bar').style.width = `${Math.round(quota.share * 100)}%`;
  $('quota').classList.toggle('low', quota.share < 0.2);
}

// Tür düğmeleri bir kez kurulur; sonra yalnızca yazıları ve seçimi değişir.
function renderStyles() {
  const box = $('styles');
  box.hidden = !drawing && !filming;
  if (!box.childElementCount) {
    for (const { id } of STYLES) {
      const choice = Object.assign(element('input'), { type: 'radio', name: 'style', value: id });
      choice.addEventListener('change', () => (style = id));
      const label = element('label');
      label.append(choice, element('span'));
      box.append(label);
    }
  }
  STYLES.forEach(({ id, name }, i) => {
    const [choice, text] = box.children[i].children;
    choice.checked = id === style;
    text.textContent = t(name);
  });
}

function attachedText() {
  if (reading) return t('Okunuyor…');
  if (drawing) return t('Görsel oluştur');
  if (singing) return t('Şarkı yap');
  if (filming) return t('Video yap');
  return file ? file.name : t('Fotoğraf eklendi');
}

function placeholder() {
  if (drawing) return 'Ne çizeyim?';
  if (singing) return 'Ne hakkında şarkı yapayım?';
  if (filming) return 'Ne videosu yapayım?';
  if (photo) return 'Fotoğraf hakkında bir şey sor';
  return file ? 'Dosya hakkında bir şey sor' : 'Bir şey sor';
}

// Alttaki notun cümleleri.
function noteText(elsewhere) {
  if (!API_URL) return ['Sohbet çok yakında açılacak. Uygulamayı şimdi indirebilirsin.'];
  if (attachError) return [attachError];
  if (elsewhere) return ['Diğer sohbette cevap geliyor. Bitince buradan yazabilirsin.'];
  if (photo) return ['Fotoğraf internetteki bir servise gider. Yüzün, adın ya da özel bilgiler görünmesin.'];
  if (file) {
    const privacy = 'İçindeki yazı internetteki bir servise gider, özel bilgi olmasın.';
    return file.cut ? ['Dosya uzun, yalnızca başı okundu.', privacy] : [privacy];
  }
  if (drawing) return ['Yapay zeka bazen yanlış çizer. Bir görsel yaklaşık 14 mesajlık hak kullanır.'];
  if (singing) return ['Sözleri ve melodiyi yapay zeka yazar, çalgıları tarayıcın çalar. Yaklaşık 4 mesajlık hak kullanır.'];
  if (filming) return ['Bir video yaklaşık 30 mesajlık hak kullanır. Kara delik, solucan deliği, süpernova ve Güneş Sistemi sınırsızdır.'];
  return ['Mesajların internetteki bir servise gider, özel bilgi yazma.'];
}

function messageElement({ role, content, image, file, draw, song, video }) {
  const box = element('div', `message ${role}`);
  if (role === 'user') {
    if (image) box.append(imageElement(image, 'photo', t('Eklediğin fotoğraf')));
    if (file) {
      const chip = element('div', 'file');
      chip.append(icon('M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6'), element('span', '', file.name));
      box.append(chip);
    }
    box.append(content);
  } else if (draw) box.append(imageElement(image, 'picture', content));
  else if (song) box.append(songElement(song));
  else if (video) box.append(videoElement(video, content));
  else box.append(renderMarkdown(content));
  return box;
}

// Görsel tarayıcı deposundan sonradan gelir; yeri CSS'te ayrıldığı için sayfa kaymaz.
function imageElement(id, className, alt) {
  const figure = element('div', className);
  const img = element('img');
  img.alt = alt;
  figure.append(img);
  images.urlOf(id).then((url) => {
    if (!url) return figure.replaceChildren(element('p', 'muted', t('Bu görsel artık tarayıcında yok.')));
    img.src = url;
    if (className !== 'picture') return;
    images.get(id).then((blob) => figure.append(saveElement(imageFormats(blob))));
  });
  return figure;
}

// Çalar ve sözler. Ses birkaç saniyede hazırlanır; çalarken söylenen satır parlar.
function songElement(song) {
  const figure = element('div', 'song');
  const status = element('p', 'muted', t('Şarkı hazırlanıyor…'));
  const lyrics = element('div', 'lyrics');
  const { lines } = arrange(song);
  const rows = lines.map(({ text, part }, i) => {
    if (part !== lines[i - 1]?.part) lyrics.append(element('p', part));
    const row = element('span', '', text);
    lyrics.lastChild.append(row);
    return row;
  });
  figure.append(element('p', 'song-title', song.title), status, lyrics);

  songUrl(song).then(
    async ({ url, file, sung }) => {
      const formats = await songFormats(file);
      const audio = element('audio');
      audio.controls = true;
      audio.src = url;
      audio.setAttribute('aria-label', song.title);
      const mark = () => {
        const now = audio.currentTime;
        const on = !audio.ended && now > 0;
        rows.forEach((row, i) => row.classList.toggle('now', on && now >= lines[i].at && now < lines[i].end));
      };
      for (const name of ['timeupdate', 'seeked', 'ended']) audio.addEventListener(name, mark);
      status.replaceWith(audio);
      if (!sung) audio.after(element('p', 'muted', t('Ses indirilemedi, yalnızca çalgılar çalıyor.')));
      figure.append(saveElement(formats));
      if (sung) {
        // Ses kayıtlarının lisansı, kaynağın yazılmasını ister.
        const source = element('a', 'link', t('Sesin kaynağı'));
        source.href = 'voice/kaynak.txt';
        source.target = '_blank';
        figure.append(source);
      }
    },
    () => (status.textContent = t('Bu tarayıcı şarkıyı çalamadı. Sözleri aşağıda.')),
  );
  return figure;
}

// Paylaşılacak dosya. Yalnızca her uygulamanın açtığı türler; formats listelerinin ilki bunlardan biridir.
const SHARED = { jpg: 'image/jpeg', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm' };
const sharedFile = (type, parts = []) => new File(parts, `mehburai.${type}`, { type: SHARED[type] });
const canShare = (type) => Boolean(SHARED[type] && navigator.canShare?.({ files: [sharedFile(type)] }));

// Kaydet ve (cihaz yapabiliyorsa) Paylaş düğmeleri. Kaydet'e basınca dosya türleri açılır. first: aynı sıradaki öteki düğmeler, onBusy: dosya hazırlanırken ne olacağı.
function saveElement(formats, { first = [], onBusy = () => {} } = {}) {
  const box = element('div', 'save');
  const button = element('button', 'button outline small', t('Kaydet'));
  button.type = 'button';
  const options = element('div', 'formats');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', t('Dosya türü'));
  const open = (on) => {
    options.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
  };
  open(false);
  const share = element('button', 'button outline small', t('Paylaş'));
  share.type = 'button';
  const working = (on) => {
    if (on) open(false);
    button.disabled = share.disabled = on;
    onBusy(on);
  };
  let ready;
  share.addEventListener('click', async () => {
    const [{ type, make }] = formats;
    const fresh = !ready;
    if (fresh) {
      working(true);
      share.textContent = t('Hazırlanıyor…');
      ready = await make().then((blob) => sharedFile(type, [blob]), () => undefined);
      working(false);
      if (!ready) return void (share.textContent = t('Bu tarayıcı paylaşamadı.'));
      // Bu sırada başka sohbete geçildiyse paylaşma ekranı aniden açılmasın.
      if (!share.isConnected) return;
    }
    try {
      share.textContent = t('Paylaş');
      await navigator.share({ files: [ready] });
    } catch ({ name }) {
      // Paylaşma ekranı yalnızca yeni basılan düğmeyle açılır. Hazırlık uzun sürdüyse bir kez daha basmak gerekir.
      if (fresh && name === 'NotAllowedError') share.textContent = t('Hazır, paylaş');
      else if (!['AbortError', 'InvalidStateError'].includes(name)) share.textContent = t('Bu tarayıcı paylaşamadı.');
    }
  });
  button.addEventListener('click', () => {
    open(options.hidden);
    // Mesajın altında açılan türler ekranın dışında kalmasın.
    if (!options.hidden) options.scrollIntoView({ block: 'nearest' });
  });
  for (const { type, ext = type, silent, make } of formats) {
    const option = element('button', 'button outline small', silent ? `${type.toUpperCase()} (${t('sessiz')})` : type.toUpperCase());
    option.type = 'button';
    option.addEventListener('click', async () => {
      working(true);
      button.textContent = t('Kaydediliyor…');
      try {
        const link = element('a');
        link.href = URL.createObjectURL(await make());
        link.download = `mehburai.${ext}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
        button.textContent = t('Kaydet');
      } catch {
        button.textContent = t('Bu tarayıcı kaydedemedi.');
      }
      working(false);
    });
    options.append(option);
  }
  const row = element('div', 'actions');
  row.append(...first, button, ...(canShare(formats[0].type) ? [share] : []));
  box.append(row, options);
  return box;
}

// Video tuvale canlı çizilir; Kaydet, birkaç saniyesini video dosyası yapar.
function videoElement(video, alt) {
  const figure = element('div', 'video');
  const status = element('p', 'muted', t('Video hazırlanıyor…'));
  figure.append(status);
  startVideo().catch(() => (status.textContent = t('Bu video açılamadı.')));
  return figure;

  async function startVideo() {
    const make = await loadVideo(video);
    if (!make) return void (status.textContent = t('Bu görsel artık tarayıcında yok.'));
    const canvas = Object.assign(element('canvas'), { width: 1280, height: 720 });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', alt);
    const show = make(canvas);

    let playing = false;
    let saving = false;
    let seconds = 0;
    let last = 0;
    const step = (now) => {
      // Başka sohbete geçilince tuval sayfadan çıkar; ekran kartı boşuna çalışmasın.
      if (!canvas.isConnected) return show.dispose();
      if (!playing) return;
      // Sekme arkada kaldıysa aradaki süre atlanır, görüntü sıçramaz.
      seconds += Math.min(0.1, (now - last) / 1000);
      last = now;
      // Ekranda görünmüyorsa ya da önünde kutu açıksa çizilmez; kaydedilirken çizilir.
      const { top, bottom } = canvas.getBoundingClientRect();
      const covered = document.querySelector('dialog[open]') && !canvas.closest('dialog');
      if (saving || (!covered && bottom > 0 && top < innerHeight)) show.draw(seconds);
      requestAnimationFrame(step);
    };
    const toggle = element('button', 'button outline small');
    toggle.type = 'button';
    // Müzik: { song, clip } (music.js). Ses bu gizli çalardan gelir, videoyla birlikte durur.
    let music;
    const audio = element('audio');
    audio.loop = true;
    const play = (on) => {
      if (on === playing) return;
      playing = on;
      toggle.textContent = on ? t('Duraklat') : t('Oynat');
      last = performance.now();
      if (on) requestAnimationFrame(step);
      if (!music || saving) return;
      if (on) audio.play().catch(() => play(false));
      else audio.pause();
    };
    toggle.addEventListener('click', () => play(!playing));
    // Başka bir şarkı açılırsa ya da telefon kilitlenirse video da durur.
    audio.addEventListener('pause', () => music && audio.paused && !saving && play(false));
    const onHide = () => {
      if (!canvas.isConnected) document.removeEventListener('visibilitychange', onHide);
      else if (document.hidden && music && !saving) play(false);
    };
    document.addEventListener('visibilitychange', onHide);

    const controls = element('div', 'save');
    const tune = element('button', 'button outline small');
    tune.type = 'button';
    const songs = element('div', 'formats');
    songs.setAttribute('role', 'group');
    songs.setAttribute('aria-label', t('Müzik'));
    const openSongs = (on) => {
      songs.hidden = !on;
      tune.setAttribute('aria-expanded', String(on));
    };
    const onBusy = (busy) => {
      saving = toggle.disabled = tune.disabled = busy;
      // Kaydın kendi sesi duyulur; ikisi birden çalmasın.
      if (busy) audio.pause();
      else if (music) play(false);
    };
    const renderControls = () => {
      openSongs(false);
      tune.textContent = music ? `♪ ${music.song.title}` : t('Müzik ekle');
      toggle.textContent = playing ? t('Duraklat') : t('Oynat');
      controls.replaceChildren(saveElement(videoFormats(canvas, { play, make, music: music?.clip }), { first: [toggle, tune], onBusy }), songs);
    };
    const choose = (text, song) => {
      const choice = element('button', 'button outline small', text);
      choice.type = 'button';
      choice.addEventListener('click', async () => {
        await setSong(song);
        store.setMusic(video, song);
        // Albümden değiştirildiyse arkadaki sohbette de değişsin.
        if (canvas.closest('dialog')) {
          shownId = undefined;
          render();
        }
        tune.focus();
        play(true);
      });
      return choice;
    };
    tune.addEventListener('click', () => {
      const known = collect(store.list()).filter(({ kind }) => kind === 'song');
      songs.replaceChildren(...known.map(({ title, message }) => choose(title, message.song)));
      if (music) songs.prepend(choose(t('Müziği kaldır')));
      if (!songs.childElementCount) songs.append(element('p', 'muted', t('Önce + düğmesiyle bir şarkı yap, sonra buradan ekle.')));
      openSongs(songs.hidden);
      if (!songs.hidden) songs.scrollIntoView({ block: 'nearest' });
    });
    async function setSong(song) {
      play(false);
      openSongs(false);
      if (music) URL.revokeObjectURL(music.clip.url);
      music = undefined;
      if (song) {
        toggle.disabled = tune.disabled = true;
        tune.textContent = t('Şarkı hazırlanıyor…');
        try {
          music = { song, clip: await clipOf(song) };
          audio.src = music.clip.url;
        } catch {
          // Şarkı hazırlanamazsa video sessiz oynar.
        }
        toggle.disabled = tune.disabled = false;
      }
      renderControls();
    }

    status.replaceWith(canvas, controls, audio);
    show.draw(0);
    renderControls();
    if (video.music) return setSong(video.music);
    // Hareket istemeyen ziyaretçide kendiliğinden başlamaz.
    play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
}

function typingElement(text) {
  const box = element('p', 'typing muted', text);
  const dots = element('span', 'dots');
  dots.append(element('i'), element('i'), element('i'));
  box.append(dots);
  return box;
}

const nearEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
const scrollToEnd = () => (scroller.scrollTop = scroller.scrollHeight);

function focusInput() {
  if (!touch.matches) input.focus({ preventScroll: true });
}

// Yazı kutusu yazdıkça uzar; en büyük boyu CSS belirler.
function fitInput() {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
}

// --- Sohbet listesi ---

function show(id) {
  currentId = id;
  render();
  if (!closeMenu()) focusInput();
}

async function removeChat(id, title) {
  if (!(await confirmDelete(t('“{0}” sohbeti silinsin mi?', title), t('Sil')))) return;
  if (active?.chatId === id) active.controller.abort();
  failures.delete(id);
  images.remove((store.get(id)?.messages ?? []).flatMap((m) => m.image ?? m.file?.id ?? picturesOf(m.video)));
  forgetSongs((store.get(id)?.messages ?? []).flatMap((m) => m.song?.id ?? []));
  store.remove(id);
  render();
  $('new-chat').focus();
}

async function clearChats() {
  if (!(await confirmDelete(t('Bütün sohbetler silinsin mi?'), t('Hepsini sil')))) return;
  active?.controller.abort();
  failures.clear();
  images.clear();
  forgetSongs();
  store.clear();
  render();
  $('new-chat').focus();
}

function confirmDelete(text, action) {
  const dialog = $('confirm');
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = action;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

// --- + düğmesi ---

function togglePlus(open) {
  $('plus-menu').hidden = !open;
  $('plus').setAttribute('aria-expanded', String(open));
}

// Eklenmiş fotoğrafı, dosyayı, çizim, şarkı ve video seçimini kaldırır.
function detach() {
  if (photo) URL.revokeObjectURL(photo.url);
  photo = null;
  file = null;
  drawing = false;
  singing = false;
  filming = false;
  style = 'auto';
  reading = null;
  attachError = '';
}

// Seçilen dosyayı okur ve yazı kutusunun üstüne ekler.
async function attach(chosen, photoOnly) {
  detach();
  if (chosen.size > MAX_FILE) {
    attachError = 'Bu dosya çok büyük. En çok 100 MB olabilir.';
    return renderComposer();
  }
  const mine = {};
  reading = mine;
  renderComposer();
  let result;
  try {
    result = photoOnly || PHOTO.test(chosen.type) ? { image: chosen } : await readFile(chosen);
    if (result.image) result.image = await images.toJpeg(result.image);
  } catch {
    result = { error: photoOnly ? 'Bu dosya açılamadı. JPG ya da PNG dene.' : 'Bu dosya açılamadı. Bozuk ya da şifreli olabilir.' };
  }
  // Okuma sürerken vazgeçildi ya da başka bir şey seçildi.
  if (reading !== mine) return;
  detach();
  if (result.error) attachError = result.error;
  else if (result.image) photo = { blob: result.image, url: URL.createObjectURL(result.image) };
  else file = result;
  renderComposer();
  focusInput();
}

// --- Telefondaki menü ---

function openMenu() {
  sidebar.classList.add('open');
  $('backdrop').hidden = false;
  page.inert = true;
  menu.setAttribute('aria-expanded', 'true');
  $('new-chat').focus();
}

// Menü açıktıysa kapatır ve true döner.
function closeMenu() {
  if (!sidebar.classList.contains('open')) return false;
  sidebar.classList.remove('open');
  $('backdrop').hidden = true;
  page.inert = false;
  menu.setAttribute('aria-expanded', 'false');
  menu.focus();
  return true;
}

// --- Olaylar ---

function submit() {
  const text = input.value.trim() || (photo ? t('Bu fotoğrafta ne var?') : file ? t('Bu dosya ne? Kısaca anlat.') : '');
  if (reading || !send(text, { draw: drawing, sing: singing, film: filming, style, image: photo?.blob, file })) return;
  detach();
  input.value = '';
  fitInput();
  renderComposer();
}

$('composer').addEventListener('submit', (event) => {
  event.preventDefault();
  submit();
});
input.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  submit();
});
input.addEventListener('input', () => {
  fitInput();
  renderComposer();
});
$('plus').addEventListener('click', () => togglePlus($('plus-menu').hidden));
$('add-photo').addEventListener('click', () => {
  togglePlus(false);
  $('photo-file').click();
});
$('add-file').addEventListener('click', () => {
  togglePlus(false);
  $('any-file').click();
});
for (const picker of [$('photo-file'), $('any-file')]) {
  picker.addEventListener('change', () => {
    const [chosen] = picker.files;
    if (chosen) attach(chosen, picker === $('photo-file'));
    // Aynı dosya kaldırılıp yeniden seçilebilsin.
    picker.value = '';
  });
}
$('draw').addEventListener('click', () => {
  togglePlus(false);
  detach();
  drawing = true;
  renderComposer();
  input.focus();
});
$('sing').addEventListener('click', () => {
  togglePlus(false);
  detach();
  singing = true;
  renderComposer();
  input.focus();
});
$('film').addEventListener('click', () => {
  togglePlus(false);
  detach();
  filming = true;
  renderComposer();
  input.focus();
});
// Aynı anda tek şarkı çalar.
document.addEventListener(
  'play',
  (event) => document.querySelectorAll('audio').forEach((audio) => audio !== event.target && audio.pause()),
  true,
);
$('detach').addEventListener('click', () => {
  detach();
  renderComposer();
  $('plus').focus();
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('#plus, #plus-menu')) togglePlus(false);
});
$('stop').addEventListener('click', () => {
  active?.controller.abort();
  focusInput();
});
examples.forEach((button) => button.addEventListener('click', () => send(button.textContent)));

$('new-chat').addEventListener('click', () => show(null));
const openGallery = createGallery({
  dialog: $('gallery'),
  chats: () => store.list(),
  // Yapılan şeyin kendisi sohbettekiyle aynıdır: oynar, kaydedilir.
  view: (message) => messageElement(message),
  goTo: show,
});
$('open-gallery').addEventListener('click', openGallery);
$('clear-chats').addEventListener('click', clearChats);
// Siteyi telefona ekleme. Android'de tarayıcının kendi kutusu açılır; iPhone'da site bunu yapamaz, nasıl yapılacağı yazar.
const install = $('install');
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
let installer;
install.hidden = !apple || navigator.standalone || matchMedia('(display-mode: standalone)').matches;
window.addEventListener('beforeinstallprompt', (event) => {
  if (!touch.matches) return;
  event.preventDefault();
  installer = event;
  install.hidden = false;
});
window.addEventListener('appinstalled', () => (install.hidden = true));
install.addEventListener('click', () => {
  if (!installer) return $('install-help').showModal();
  installer.prompt();
  // Bu kutu yalnızca bir kez açılabilir.
  installer = undefined;
  install.hidden = true;
});
// İnternet yokken de açılsın (sw.js). Bilgisayardaki denemede kapalıdır.
if (location.hostname !== 'localhost') navigator.serviceWorker?.register('/sw.js').catch(() => {});

$('open-compare').addEventListener('click', () => $('compare').showModal());

menu.addEventListener('click', openMenu);
$('backdrop').addEventListener('click', closeMenu);
document.addEventListener('keydown', (event) => {
  // Açık bir kutu varsa Esc önce onu kapatır.
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (!$('plus-menu').hidden) {
    togglePlus(false);
    $('plus').focus();
  } else closeMenu();
});
narrow.addEventListener('change', closeMenu);

document.querySelectorAll('[data-download]').forEach((link) => (link.href = DOWNLOAD_URL));
$('top-download').addEventListener('click', (event) => {
  // Uygulama telefonda çalışmaz; dosyayı indirmek yerine notun olduğu bölüm açılır.
  if (!touch.matches) return;
  event.preventDefault();
  if (narrow.matches) openMenu();
  $('download').scrollIntoView({ block: 'end' });
});

// --- Dil ---

// Düğme, geçilecek dili kendi dilinde yazar.
function renderLang() {
  const [code, label] = lang === 'en' ? ['tr', 'TR: Türkçeye geç'] : ['en', 'EN: Switch to English'];
  $('lang').textContent = code.toUpperCase();
  $('lang').lang = code;
  $('lang').setAttribute('aria-label', label);
}
$('lang').addEventListener('click', () => {
  setLang(lang === 'en' ? 'tr' : 'en');
  renderLang();
  // Mesajlardaki yazılar da değişsin; okunan yer kaybolmasın.
  const { scrollTop } = scroller;
  shownId = undefined;
  render();
  scroller.scrollTop = scrollTop;
});

input.disabled = !API_URL;
renderLang();
render();
refreshQuota();
