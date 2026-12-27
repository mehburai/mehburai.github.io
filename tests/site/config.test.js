import { afterEach, expect, it, vi } from 'vitest';

const load = () => {
  vi.resetModules();
  return import('../../site/js/config.js');
};
afterEach(() => vi.unstubAllGlobals());

it('ayarlar plana uyar', async () => {
  const { DOWNLOAD_URL, MAX_MESSAGE } = await load();
  expect(DOWNLOAD_URL).toBe('https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip');
  expect(MAX_MESSAGE).toBe(1000);
});

it('bilgisayarda deneme sunucusunu, yayında gerçek API adresini kullanır', async () => {
  vi.stubGlobal('location', { hostname: 'localhost' });
  expect((await load()).API_URL).toBe('http://localhost:8787');
  vi.stubGlobal('location', { hostname: 'mehburai.github.io' });
  expect((await load()).API_URL).toBe('https://mehburai-api.mehburai.workers.dev');
});
