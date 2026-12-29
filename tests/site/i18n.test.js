import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EN, pageTexts } from '../../site/js/i18n.js';
import { STYLES } from '../../site/js/styles.js';

const file = (name) => readFileSync(`site/${name}`, 'utf8');
const html = ['index.html', '404.html'].flatMap((name) =>
  pageTexts(new DOMParser().parseFromString(file(name), 'text/html')).map(({ text }) => text),
);
// Koddaki yazılar: t('...') içindekiler ve büyük harfle başlayan cümleler (çizim yolları "M7 7..." hariç).
const js = ['js/app.js', 'js/gallery.js'].map(file).join('\n').replace(/^\s*\/\/.*$/gm, '');
const code = [...js.matchAll(/\bt\('([^'\n]+)'|'((?!M\d)[“A-ZÇĞİÖŞÜ][^'\n]* [^'\n]*)'/g)].map((m) => m[1] ?? m[2]).concat(STYLES.map(({ name }) => name));
// İki dilde de aynı olanlar.
const SAME = ['MehburAI', 'Mehbur', 'AI', 'EN', 'EN: Switch to English', 'TR: Türkçeye geç'];

it('her yazının İngilizcesi var', () => {
  expect(html.length).toBeGreaterThan(50);
  expect(code.length).toBeGreaterThan(25);
  expect([...html, ...code].filter((text) => !EN[text] && !SAME.includes(text))).toEqual([]);
});

it('sözlükte kullanılmayan yazı yok', () => {
  const used = new Set([...html, ...code]);
  expect(Object.keys(EN).filter((text) => !used.has(text))).toEqual([]);
});

it('İngilizce yazılarda Türkçe harf kalmamış, {0} yerleri korunmuş', () => {
  for (const [tr, en] of Object.entries(EN)) {
    expect(en).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);
    expect(en.includes('{0}')).toBe(tr.includes('{0}'));
  }
});
