// Yaptıklarım: çizilen görsellerin, şarkıların ve videoların albümü. Ayrı bir kopya tutulmaz, sohbetlerden toplanır.
import { element, icon } from './dom.js';
import { t } from './i18n.js';
import * as images from './images.js';
import { loadVideo } from './video.js';

const ICONS = {
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  song: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  video: 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5',
};
const NAMES = { image: 'Görsel', song: 'Şarkı', video: 'Video' };
// Süpernovada patlamanın, ötekilerde hareketin göründüğü an.
const STILL_AT = 3.5;

// En yeni sohbetten eskiye: { chatId, kind, title, message }.
export function collect(chats) {
  return chats.flatMap(({ id, messages }) =>
    messages
      .filter(({ role, draw, song, video }) => role === 'assistant' && (draw || song || video))
      .map((message) => {
        const kind = message.song ? 'song' : message.video ? 'video' : 'image';
        return { chatId: id, kind, title: message.song?.title ?? message.content, message };
      })
      .reverse(),
  );
}

// Videoların kapak resimleri; sayfa açıkken bir kez çizilir. Anahtar, saklanan plandır.
const covers = new Map();
async function coverOf(video) {
  // Müzik kapağı değiştirmez.
  const key = JSON.stringify({ ...video, music: undefined });
  if (!covers.has(key)) {
    const make = await loadVideo(video);
    if (!make) return undefined;
    const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
    const show = make(canvas, true);
    try {
      show.draw(STILL_AT);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
      if (!blob) return undefined;
      covers.set(key, URL.createObjectURL(blob));
    } finally {
      show.dispose();
    }
  }
  return covers.get(key);
}

// dialog: albümün kutusu, chats(): sohbetler, view(mesaj): büyük hali, goTo(sohbet): o sohbeti açar. Albümü açan fonksiyonu döner.
export function createGallery({ dialog, chats, view, goTo }) {
  const $ = (name) => dialog.querySelector(`[data-part="${name}"]`);
  let items = [];
  let shown = [];
  // Açık olan kutunun sırası; kapanıp yeniden açılırsa eski kapak çizimi durur.
  let turn = 0;
  let current = null;

  function showList() {
    current = null;
    $('item').replaceChildren();
    $('one').hidden = true;
    $('list').hidden = false;
    const kind = dialog.querySelector('input:checked').value;
    shown = items.filter((item) => kind === 'all' || item.kind === kind);
    $('empty').hidden = shown.length > 0;
    $('hint').hidden = shown.length === 0;
    $('cards').replaceChildren(...shown.map(card));
    drawCovers();
  }

  function card(item) {
    const button = element('button', 'card');
    button.type = 'button';
    button.dataset.kind = item.kind;
    button.setAttribute('aria-label', `${t(NAMES[item.kind])}: ${item.title}`);
    const cover = element('span', 'cover');
    cover.append(icon(ICONS[item.kind]));
    button.append(cover, element('span', 'name', item.title));
    button.addEventListener('click', () => showItem(item));
    const row = element('li');
    row.append(button);
    return row;
  }

  // Kapaklar sırayla gelir: telefon aynı anda çok sayıda ekran kartı çizimini kaldıramaz.
  async function drawCovers() {
    const mine = ++turn;
    const boxes = [...$('cards').querySelectorAll('.cover')];
    for (const [i, { kind, message }] of shown.entries()) {
      if (kind === 'song') continue;
      const url = await (kind === 'image' ? images.urlOf(message.image) : coverOf(message.video)).catch(() => undefined);
      if (mine !== turn) return;
      if (url) boxes[i].prepend(Object.assign(element('img'), { src: url, alt: '' }));
      if (kind === 'video') await new Promise((resolve) => setTimeout(resolve));
    }
  }

  function showItem(item) {
    turn += 1;
    current = item;
    $('list').hidden = true;
    $('one').hidden = false;
    $('item').replaceChildren(view(item.message));
    dialog.scrollTop = 0;
    $('back').focus();
  }

  $('back').addEventListener('click', () => {
    // Klavye odağı bakılan karta döner.
    const at = shown.indexOf(current);
    showList();
    $('cards').children[at]?.firstChild.focus();
  });
  $('chat').addEventListener('click', () => {
    const { chatId } = current;
    dialog.close();
    goTo(chatId);
  });
  $('close').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('input').forEach((input) => input.addEventListener('change', showList));
  // Kapanınca video ve şarkı da durur.
  dialog.addEventListener('close', () => {
    turn += 1;
    $('item').replaceChildren();
    $('cards').replaceChildren();
  });

  return () => {
    items = collect(chats());
    dialog.querySelector('input').checked = true;
    dialog.showModal();
    showList();
  };
}
