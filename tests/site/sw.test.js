import { existsSync, globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const shell = [...readFileSync('site/sw.js', 'utf8').matchAll(/^ {2}'(\/.*)',$/gm)].map((m) => m[1]);

it('sayfanın her dosyası çevrimdışı listesinde', () => {
  const page = globSync('site/{js,css}/*').map((path) => path.replaceAll('\\', '/').replace('site', ''));
  expect(page.length).toBeGreaterThan(25);
  // missing.js yalnızca 404 sayfasındadır.
  expect(page.filter((path) => !shell.includes(path))).toEqual(['/js/missing.js']);
});

it('listedeki ve manifest içindeki dosyalar gerçekten var', () => {
  const { icons } = JSON.parse(readFileSync('site/manifest.webmanifest', 'utf8'));
  const files = [...shell.filter((path) => path !== '/'), ...icons.map(({ src }) => src)];
  expect(files.filter((path) => !existsSync(`site${path}`))).toEqual([]);
});
