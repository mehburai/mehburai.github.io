import { expect, it } from 'vitest';
import { collect } from '../../site/js/gallery.js';

it('yapılan şeyleri en yeniden eskiye toplar, yazıları ve istekleri almaz', () => {
  const says = (content, more) => ({ role: 'assistant', content, ...more });
  const chats = [
    {
      id: 'yeni',
      messages: [
        { role: 'user', content: 'kedi', draw: true, image: 'ek' },
        says('kedi', { draw: true, image: 'a' }),
        says('Merhaba'),
        { role: 'user', content: 'tilki', sing: true },
        says('sözler', { song: { id: 's', title: 'Tilki Şarkısı' } }),
      ],
    },
    { id: 'eski', messages: [{ role: 'user', content: 'x', video: true }, says('kara delik', { video: { film: { backdrop: 'hole' } } })] },
  ];
  expect(collect(chats).map(({ chatId, kind, title }) => [chatId, kind, title])).toEqual([
    ['yeni', 'song', 'Tilki Şarkısı'],
    ['yeni', 'image', 'kedi'],
    ['eski', 'video', 'kara delik'],
  ]);
});
