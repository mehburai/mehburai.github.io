import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { styleIn, STYLES } from '../../site/js/styles.js';
import { pictureStyle } from '../../worker/src/style.js';

it.each([
  ['SİNEMATİK kara delik', 'cinematic'],
  ['anime ejderha', 'anime'],
  ['çizgi film kedisi', 'cartoon'],
  ['3D animasyon robot', '3d'],
  ['sulu boya deniz', 'watercolor'],
  ['piksel araba', 'pixel'],
  ['eski film gibi tren', 'retro'],
  ['siyah beyaz kedi', 'auto'],
  ['3d yazıcı', 'auto'],
  ['kara delik', 'auto'],
])('tür yazıdan anlaşılır: %s', (text, style) => expect(styleIn(text)).toBe(style));

it('sitedeki her türü API de bilir', () => {
  expect(STYLES.filter(({ id }) => !pictureStyle(id)).map(({ id }) => id)).toEqual(['auto']);
});

it('MP3 kütüphanesinin kopyası paketle aynıdır', () => {
  const read = (path) => readFileSync(path, 'utf8');
  expect(read('site/vendor/lamejs/lamejs.js') === read('node_modules/@breezystack/lamejs/dist/lamejs.js')).toBe(true);
});
