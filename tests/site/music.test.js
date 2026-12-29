import { expect, it } from 'vitest';
import { pickClip } from '../../site/js/music.js';
import { createStore } from '../../site/js/storage.js';

const lines = (length) => ['verse', 'chorus', 'verse', 'chorus'].flatMap((part, p) => Array.from({ length: 4 }, (_, i) => ({ part, at: (p * 4 + i) * length, end: (p * 4 + i + 1) * length })));

it('nakaratın süreye sığan tam satırlarını seçer', () => {
  expect(pickClip(lines(4))).toEqual({ from: 16, to: 32 });
  expect(pickClip(lines(6))).toEqual({ from: 24, to: 42 });
  expect(pickClip(lines(25))).toEqual({ from: 100, to: 125 });
});

it('videonun müziği kaydedilir ve kaldırılır', () => {
  const data = {};
  const storage = { getItem: (key) => data[key] ?? null, setItem: (key, value) => (data[key] = value) };
  const store = createStore(storage);
  const chat = store.create();
  const film = { backdrop: 'hole' };
  store.append(chat.id, { role: 'user', content: 'x', video: true });
  for (const video of [{ film }, { id: 'a', film }, { id: 'b', film }]) store.append(chat.id, { role: 'assistant', content: 'x', video });
  const song = { id: 's', title: 'Tilki' };
  const music = () => createStore(storage).get(chat.id).messages.map((m) => m.video?.music?.title);
  store.setMusic({ id: 'a', film }, song);
  store.setMusic({ film }, song);
  expect(music()).toEqual([undefined, 'Tilki', 'Tilki', undefined]);
  store.setMusic({ id: 'a', film, music: song }, undefined);
  expect(music()).toEqual([undefined, 'Tilki', undefined, undefined]);
  expect(() => store.setMusic({ id: 'yok', film }, song)).not.toThrow();
});
