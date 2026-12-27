import { ChatError, sendChat } from './api.js';
import { API_URL, DOWNLOAD_URL, MAX_MESSAGE } from './config.js';
import { renderMarkdown } from './markdown.js';
import { createStore } from './storage.js';

const COUNTER_FROM = MAX_MESSAGE - 200;
const LIMITS = {
  user_limit: 'Bugünlük 20 mesajın bitti. Yarın gel ya da uygulamayı indir.',
  site_limit: 'Site bugünlük doldu. Yarın gel ya da uygulamayı indir.',
};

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

// --- Gönderme ---

function send(text) {
  const content = text.trim();
  if (!API_URL || active || !content || content.length > MAX_MESSAGE) return false;
  const chat = (currentId && store.get(currentId)) || store.create();
  // Yarım cevabın ardından yeni mesaj yazıldı: gelen kısım konuşmada kalsın.
  const partial = failures.get(chat.id)?.text;
  if (partial?.trim()) store.append(chat.id, { role: 'assistant', content: partial });
  store.append(chat.id, { role: 'user', content });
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
  try {
    await sendChat({
      messages: store.get(chatId).messages,
      signal: run.controller.signal,
      onText(part) {
        run.text += part;
        if (currentId === chatId) scheduleTail();
      },
    });
    // Boş cevap kaydedilirse API sonraki mesajları reddeder; hata sayılır.
    if (!run.text.trim()) code = 'service';
  } catch (error) {
    if (run.controller.signal.aborted) code = run.text.trim() ? null : 'stopped';
    else code = error instanceof ChatError ? error.code : 'service';
  }

  active = null;
  // Birazdan gizlenecek düğmede kalan klavye odağı kaybolmasın.
  if (document.activeElement === $('stop')) focusInput();
  if (code) failures.set(chatId, { code, text: run.text });
  // Sohbet bu arada silindiyse append hiçbir şey yazmaz.
  else store.append(chatId, { role: 'assistant', content: run.text });
  render();
}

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
      remove.setAttribute('aria-label', `“${title}” sohbetini sil`);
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
    messages.append(messageElement(message.role, message.content));
  }
  renderTail(chat);
  if (stick || switched) scrollToEnd();
}

// Son mesajın altı: gelmekte olan cevap ya da hata.
function renderTail(chat) {
  tail.replaceChildren();
  if (!chat) return;
  if (active?.chatId === chat.id) {
    const live = messageElement('assistant', active.text);
    live.classList.add('live');
    if (!active.text) live.append(typingElement());
    tail.append(live);
    return;
  }
  if (chat.messages.at(-1).role !== 'user') return;

  const { code, text } = failures.get(chat.id) ?? {};
  if (text) tail.append(messageElement('assistant', text));
  const box = element('div', 'failure');
  box.setAttribute('role', 'alert');
  box.append(element('p', '', failureText(code)));
  if (!LIMITS[code] && API_URL) {
    const retry = element('button', 'button outline small', 'Tekrar dene');
    retry.type = 'button';
    // Başka sohbete cevap gelirken ikinci istek açılmaz.
    retry.disabled = Boolean(active);
    retry.addEventListener('click', () => answer(chat.id));
    box.append(retry);
  }
  tail.append(box);
}

function failureText(code) {
  if (LIMITS[code]) return LIMITS[code];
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
  $('send').disabled = !API_URL || elsewhere || length === 0 || tooLong;
  examples.forEach((button) => (button.disabled = !API_URL || elsewhere));
  $('counter').hidden = length < COUNTER_FROM;
  $('counter').textContent = `${length}/${MAX_MESSAGE}`;
  $('counter').classList.toggle('over', tooLong);
  input.setAttribute('aria-invalid', String(tooLong));
  if (API_URL) {
    $('note').textContent = elsewhere
      ? 'Diğer sohbette cevap geliyor. Bitince buradan yazabilirsin.'
      : 'Mesajların internetteki bir servise gider, özel bilgi yazma.';
  }
}

function messageElement(role, content) {
  const box = element('div', `message ${role}`);
  if (role === 'user') box.textContent = content;
  else box.append(renderMarkdown(content));
  return box;
}

function typingElement() {
  const box = element('p', 'typing muted', 'Cevap geliyor');
  const dots = element('span', 'dots');
  dots.append(element('i'), element('i'), element('i'));
  box.append(dots);
  return box;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.appendChild(document.createElementNS(ns, 'path')).setAttribute('d', d);
  return svg;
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
  if (!(await confirmDelete(`“${title}” sohbeti silinsin mi?`, 'Sil'))) return;
  if (active?.chatId === id) active.controller.abort();
  failures.delete(id);
  store.remove(id);
  render();
  $('new-chat').focus();
}

async function clearChats() {
  if (!(await confirmDelete('Bütün sohbetler silinsin mi?', 'Hepsini sil'))) return;
  active?.controller.abort();
  failures.clear();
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
  if (!send(input.value)) return;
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
$('stop').addEventListener('click', () => {
  active?.controller.abort();
  focusInput();
});
examples.forEach((button) => button.addEventListener('click', () => send(button.textContent)));

$('new-chat').addEventListener('click', () => show(null));
$('clear-chats').addEventListener('click', clearChats);
$('open-compare').addEventListener('click', () => $('compare').showModal());

menu.addEventListener('click', openMenu);
$('backdrop').addEventListener('click', closeMenu);
document.addEventListener('keydown', (event) => {
  // Açık bir kutu varsa Esc önce onu kapatır.
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeMenu();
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

if (!API_URL) {
  input.disabled = true;
  input.placeholder = '';
  $('note').textContent = 'Sohbet çok yakında açılacak. Uygulamayı şimdi indirebilirsin.';
}
render();
