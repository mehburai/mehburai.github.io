// Sohbet geçmişi. Yalnızca ziyaretçinin tarayıcısında durur.
const KEY = 'mehburai.chats.v1';
const TITLE_LENGTH = 40;

const isMessage = (m) => typeof m?.role === 'string' && typeof m.content === 'string';
const isChat = (c) =>
  typeof c?.id === 'string' &&
  typeof c.title === 'string' &&
  typeof c.updatedAt === 'number' &&
  Array.isArray(c.messages) &&
  c.messages.length > 0 &&
  c.messages.every(isMessage);

export function createStore(storage = browserStorage()) {
  let chats = [];
  // Kayıt çalışmıyorsa (kapalı veya dolu) sohbetler yalnızca bellekte tutulur.
  let saved = true;

  // Başka sekmenin yazdıkları ezilmesin diye her işlemden önce kayıt yeniden okunur.
  const load = () => {
    if (!saved) return;
    let text;
    try {
      text = storage.getItem(KEY);
    } catch {
      saved = false;
      return;
    }
    chats = [...chats.filter((c) => c.messages.length === 0), ...parse(text)];
  };

  const save = () => {
    try {
      storage.setItem(KEY, JSON.stringify(chats.filter((c) => c.messages.length > 0)));
      saved = true;
    } catch {
      saved = false;
    }
  };

  const get = (id) => {
    load();
    return chats.find((c) => c.id === id);
  };

  return {
    get,
    list() {
      load();
      return chats.filter((c) => c.messages.length > 0).sort((x, y) => y.updatedAt - x.updatedAt);
    },
    create() {
      const chat = { id: crypto.randomUUID(), title: '', updatedAt: Date.now(), messages: [] };
      chats.push(chat);
      return chat;
    },
    append(id, message) {
      const chat = get(id);
      if (!chat) return false;
      if (!chat.title && message.role === 'user') chat.title = titleOf(message.content);
      chat.messages.push(message);
      chat.updatedAt = Date.now();
      save();
      return true;
    },
    // Kayıtlı videonun müziğini değiştirir. Videonun kimliği yoksa (eski kayıt) aynı plandaki son video bulunur.
    setMusic(video, music) {
      load();
      const key = keyOf(video);
      const message = chats.flatMap((c) => c.messages).findLast((m) => m.role === 'assistant' && m.video && keyOf(m.video) === key);
      if (!message) return;
      message.video = { ...message.video, music };
      save();
    },
    remove(id) {
      load();
      chats = chats.filter((c) => c.id !== id);
      save();
    },
    clear() {
      chats = [];
      save();
    },
  };
}

const keyOf = ({ id, music, ...video }) => id ?? JSON.stringify(video);

// Tarayıcı ayarları localStorage'a erişimi tamamen engelleyebilir.
function browserStorage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function parse(text) {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isChat) : [];
  } catch {
    return [];
  }
}

// [...metin] emojileri ortadan bölmez.
const titleOf = (text) => [...text.trim().replace(/\s+/g, ' ')].slice(0, TITLE_LENGTH).join('');
