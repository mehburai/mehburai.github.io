import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createStore } from '../../site/js/storage.js';

const KEY = 'mehburai.chats.v1';
const u = (content) => ({ role: 'user', content });
const a = (content) => ({ role: 'assistant', content });

function newChat(store, ...messages) {
  const { id } = store.create();
  for (const m of messages) store.append(id, m);
  return id;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: 1000 });
});
afterEach(() => {
  vi.useRealTimers();
});

it('sohbet sayfa yenilenince geri okunur', () => {
  const id = newChat(createStore(), u('selam'), a('merhaba'));
  expect(createStore().get(id)).toEqual({
    id,
    title: 'selam',
    updatedAt: 1000,
    messages: [u('selam'), a('merhaba')],
  });
});

it('başlık ilk kullanıcı mesajının ilk 40 karakteridir', () => {
  const store = createStore();
  const id = newChat(store, u('ş'.repeat(50)), a('cevap'), u('ikinci'));
  expect(store.get(id).title).toBe('ş'.repeat(40));
});

it('başlıkta emoji ortadan bölünmez, satır sonu boşluk olur', () => {
  const store = createStore();
  expect(store.get(newChat(store, u('a'.repeat(39) + '🚀🚀'))).title).toBe('a'.repeat(39) + '🚀');
  expect(store.get(newChat(store, u('  uzay\nödevi'))).title).toBe('uzay ödevi');
});

it('listeyi en yeniden eskiye sıralar', () => {
  const store = createStore();
  const first = newChat(store, u('bir'));
  vi.setSystemTime(2000);
  const second = newChat(store, u('iki'));
  expect(store.list().map((c) => c.id)).toEqual([second, first]);
  vi.setSystemTime(3000);
  store.append(first, a('cevap'));
  expect(store.list().map((c) => c.id)).toEqual([first, second]);
});

it('mesajı olmayan sohbet listede çıkmaz ama bulunur', () => {
  const store = createStore();
  const { id } = store.create();
  expect(store.list()).toEqual([]);
  expect(store.get(id).messages).toEqual([]);
});

it('remove tek sohbeti, clear hepsini kalıcı siler', () => {
  const store = createStore();
  const first = newChat(store, u('bir'));
  const second = newChat(store, u('iki'));
  store.remove(first);
  expect(createStore().list().map((c) => c.id)).toEqual([second]);
  store.clear();
  expect(store.list()).toEqual([]);
  expect(createStore().list()).toEqual([]);
});

it('silinmiş sohbete mesaj eklenmez', () => {
  const store = createStore();
  const id = newChat(store, u('bir'));
  expect(store.append(id, a('cevap'))).toBe(true);
  store.remove(id);
  expect(store.append(id, a('geç kalan'))).toBe(false);
  expect(store.list()).toEqual([]);
});

it('iki sekme birbirinin sohbetini silmez', () => {
  const tab1 = createStore();
  const tab2 = createStore();
  newChat(tab1, u('bir'));
  newChat(tab2, u('iki'));
  expect(createStore().list().map((c) => c.title).sort()).toEqual(['bir', 'iki']);
});

it.each(['{bozuk', '{}', 'null', '[null, {"id": 5}]', '[{"id":"x","title":"t","updatedAt":1,"messages":[null]}]'])(
  'bozuk kayıtla açılır: %s',
  (saved) => {
    localStorage.setItem(KEY, saved);
    const store = createStore();
    expect(store.list()).toEqual([]);
    newChat(store, u('selam'));
    expect(createStore().list()).toHaveLength(1);
  },
);

it('depolama kapalıysa bellekte çalışır', () => {
  const fail = () => {
    throw new Error('kapalı');
  };
  const store = createStore({ getItem: fail, setItem: fail });
  const id = newChat(store, u('selam'), a('merhaba'));
  expect(store.get(id).messages).toEqual([u('selam'), a('merhaba')]);
  store.remove(id);
  expect(store.get(id)).toBeUndefined();
});

it('tarayıcı localStorage erişimini engellese de açılır', () => {
  const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('engelli', 'SecurityError');
  });
  const store = createStore();
  expect(store.get(newChat(store, u('selam'))).title).toBe('selam');
  spy.mockRestore();
});

it('depolama doluyken mesaj kaybolmaz, silme yine kalıcı olur', () => {
  const data = new Map();
  let full = false;
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (full && v.length > data.get(k).length) throw new DOMException('dolu', 'QuotaExceededError');
      data.set(k, v);
    },
  };
  const store = createStore(storage);
  const old = newChat(store, u('eski'));
  full = true;
  const id = newChat(store, u('yeni'));
  expect(store.get(id).messages).toEqual([u('yeni')]);
  store.remove(id);
  store.remove(old);
  expect(createStore(storage).list()).toEqual([]);
});
