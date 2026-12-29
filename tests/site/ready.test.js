import { expect, it } from 'vitest';
import { readyFilm } from '../../site/js/ready.js';
import { NOVA_SECONDS } from '../../site/js/scenes.js';
import { VIDEO_SECONDS } from '../../site/js/save.js';

it.each([
  ['kara delik', 'hole'],
  ['KARA DELİĞİN videosunu yapar mısın?', 'hole'],
  ['bana büyük bir karadelik videosu yap!', 'hole'],
  ['Make a BLACK HOLE video, please', 'hole'],
  ['Sinematik kara delik videosu', 'hole'],
  ['çizgi film tarzında kara delik', 'hole'],
  ['Güneş Sistemi', 'solar'],
  ['anime tarzında güneş sistemimizi göster', 'solar'],
  ['the Solar System', 'solar'],
  ['süpernova', 'nova'],
  ['Süpernova patlaması videosu', 'nova'],
  ['patlayan bir yıldız', 'nova'],
  ['yıldız patlaması', 'nova'],
  ['solucan deliği', 'wormhole'],
  ['solucan deliğinin içinden geçiş', 'wormhole'],
  ['inside a wormhole', 'wormhole'],
  ['yıldızlar', 'stars'],
])('yapay zekaya sorulmaz: %s', (prompt, backdrop) => {
  expect(readyFilm(prompt)).toEqual({ backdrop, move: 'none', effect: 'none', look: 'none', flip: false, wheels: [], flows: [] });
});

it.each(['kara deliğe düşen astronot', 'kara delik ve kanlı bir adam', 'kara delikler savaşı', 'yıldız savaşları', 'kara delik patlaması', 'güneş', 'solucan', 'araba', 'video yap'])(
  'başka bir şey de istenirse karar yapay zekanındır: %s',
  (prompt) => expect(readyFilm(prompt)).toBeUndefined(),
);

it('kaydedilen video süpernovanın bir turunu tam içine alır', () => expect(NOVA_SECONDS).toBe(VIDEO_SECONDS));
