import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { clientKey } from '../../worker/src/limiter.js';

const DAY1 = Date.UTC(2026, 11, 27, 12);
const DAY2 = Date.UTC(2026, 11, 28, 0, 0, 1);

let s;
beforeEach(() => {
  s = env.LIMITER.getByName(crypto.randomUUID());
});

it('61. mesajı reddeder, ertesi gün yeniden açar', async () => {
  for (let i = 0; i < 60; i++) expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: false, error: 'user_limit' });
  expect(await s.consume('5.6.7.8', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: true });
});

it('sitenin 601. mesajını reddeder', async () => {
  for (let i = 0; i < 600; i++) expect(await s.consume(`10.0.${i >> 4}.1`, DAY1)).toEqual({ ok: true });
  expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: false, error: 'site_limit' });
});

it('reddedilen istek site sayacını artırmaz', async () => {
  for (let i = 0; i < 65; i++) await s.consume('1.2.3.4', DAY1);
  await runInDurableObject(s, (_, state) => {
    const { count } = state.storage.sql.exec("SELECT count FROM usage WHERE key = 'site'").one();
    expect(count).toBe(60);
  });
});

it('aynı anda gelen istekler sınırı aşamaz', async () => {
  const results = await Promise.all(Array.from({ length: 70 }, () => s.consume('1.2.3.4', DAY1)));
  expect(results.filter((r) => r.ok)).toHaveLength(60);
});

it('release hakkı geri verir', async () => {
  for (let i = 0; i < 60; i++) await s.consume('1.2.3.4', DAY1);
  await s.release('1.2.3.4', DAY1);
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
});

it('dünden kalan release bugünün sayacına dokunmaz', async () => {
  for (let i = 0; i < 60; i++) await s.consume('1.2.3.4', DAY2);
  await s.release('1.2.3.4', DAY1);
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: false, error: 'user_limit' });
});

it('gece yarısı geç gelen dünkü istek bugünün sayacını sıfırlamaz', async () => {
  for (let i = 0; i < 60; i++) await s.consume('1.2.3.4', DAY2);
  expect(await s.consume('5.6.7.8', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: false, error: 'user_limit' });
});

it('aynı IPv6 /64 ağı tek kişidir', () => {
  expect(clientKey('1.2.3.4')).toBe('1.2.3.4');
  expect(clientKey('2001:db8:1:2:aaaa::1')).toBe(clientKey('2001:db8:1:2:bbbb::9'));
  expect(clientKey('2001:db8::1')).toBe(clientKey('2001:db8:0:0:5::2'));
  expect(clientKey('2001:0DB8:1:2::1')).toBe(clientKey('2001:db8:1:2::1'));
  expect(clientKey('2001:db8:1:3::1')).not.toBe(clientKey('2001:db8:1:2::1'));
});

it('IP saklanmaz, dünün kaydı silinir', async () => {
  await s.consume('1.2.3.4', DAY1);
  await s.consume('5.6.7.8', DAY2);
  await runInDurableObject(s, (_, state) => {
    const rows = state.storage.sql.exec('SELECT * FROM usage').toArray();
    expect(JSON.stringify(rows)).not.toContain('5.6.7.8');
    expect(new Set(rows.map((r) => r.day))).toEqual(new Set(['2026-12-28']));
    expect(state.storage.sql.exec('SELECT day FROM salt').toArray()).toEqual([{ day: '2026-12-28' }]);
  });
});

it('günde 5 görsel çizilir, sonra sohbet sürer', async () => {
  for (let i = 0; i < 5; i++) expect(await s.consume('1.2.3.4', DAY1, 'image')).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1, 'image')).toEqual({ ok: false, error: 'image_limit' });
  expect(await s.consume('5.6.7.8', DAY1, 'image')).toEqual({ ok: true });
  // 5 görsel 60 mesajın 5'ini kullandı.
  for (let i = 0; i < 55; i++) expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: false, error: 'user_limit' });
  expect(await s.consume('1.2.3.4', DAY2, 'image')).toEqual({ ok: true });
});

it('bir görsel sitenin hakkından 7 mesajlık yer tutar', async () => {
  for (let i = 0; i < 85; i++) expect(await s.consume(`10.0.${i}.1`, DAY1, 'image')).toEqual({ ok: true });
  for (let i = 0; i < 5; i++) expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: true });
  expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: false, error: 'site_limit' });
});

it('sitede 7 mesajlık yer kalmadıysa görsel çizilmez, mesaj gider', async () => {
  for (let i = 0; i < 594; i++) await s.consume(`10.0.${i >> 4}.1`, DAY1);
  expect(await s.consume('9.9.9.9', DAY1, 'image')).toEqual({ ok: false, error: 'site_limit' });
  expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: true });
});

it('reddedilen istekte görsel hakkı döner, mesaj hakkı dönmez', async () => {
  for (let i = 0; i < 60; i++) {
    expect(await s.consume('1.2.3.4', DAY1, 'image')).toEqual({ ok: true });
    await s.release('1.2.3.4', DAY1, 'picture');
  }
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: false, error: 'user_limit' });
  await runInDurableObject(s, (_, state) => {
    const { count } = state.storage.sql.exec("SELECT count FROM usage WHERE key = 'site'").one();
    expect(count).toBe(60);
  });
});

it('kişi başı günde 1, sitede 5 video yapılır; sohbet sürer', async () => {
  expect(await s.consume('1.2.3.4', DAY1, 'video')).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1, 'video')).toEqual({ ok: false, error: 'video_limit' });
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
  for (let i = 0; i < 4; i++) expect(await s.consume(`10.0.${i}.1`, DAY1, 'video')).toEqual({ ok: true });
  expect(await s.consume('9.9.9.9', DAY1, 'video')).toEqual({ ok: false, error: 'video_site_limit' });
  expect(await s.consume('1.2.3.4', DAY2, 'video')).toEqual({ ok: true });
});

it('reddedilen istekte video hakkı döner, mesaj hakkı dönmez', async () => {
  for (let i = 0; i < 60; i++) {
    expect(await s.consume('1.2.3.4', DAY1, 'video')).toEqual({ ok: true });
    await s.release('1.2.3.4', DAY1, 'clip');
  }
  expect(await s.consume('1.2.3.4', DAY1, 'video')).toEqual({ ok: false, error: 'user_limit' });
  expect(await s.consume('5.6.7.8', DAY1, 'video')).toEqual({ ok: true });
  await runInDurableObject(s, (_, state) => {
    const { count } = state.storage.sql.exec("SELECT count FROM usage WHERE key = 'site'").one();
    expect(count).toBe(60 + 15);
  });
});

it.each(['file', 'song'])('%s sitenin hakkından 2 mesajlık yer tutar', async (kind) => {
  for (let i = 0; i < 300; i++) expect(await s.consume(`10.0.${i >> 3}.1`, DAY1, kind)).toEqual({ ok: true });
  expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: false, error: 'site_limit' });
});
