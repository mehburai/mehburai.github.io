import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { chatCost, clientKey } from '../../worker/src/limiter.js';

const DAY1 = Date.UTC(2026, 11, 27, 12);
const DAY2 = Date.UTC(2026, 11, 28, 0, 0, 1);

// Payı bitirir: 8.000 neuron, 1.000 mesaj eder.
const spend = (ip, day) => Promise.all(Array.from({ length: 1000 }, () => s.consume(ip, day)));
const spent = () =>
  runInDurableObject(s, (_, state) => state.storage.sql.exec('SELECT count FROM usage').toArray().map((row) => row.count));

let s;
beforeEach(() => {
  s = env.LIMITER.getByName(crypto.randomUUID());
});

it('aynı anda gelen istekler bir kişinin payını aşamaz, ertesi gün yeniden açılır', async () => {
  const results = await Promise.all(Array.from({ length: 1010 }, () => s.consume('1.2.3.4', DAY1)));
  expect(results.filter((r) => r.ok)).toHaveLength(1000);
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: false, error: 'user_limit' });
  expect(await spent()).toEqual([8000]);
  expect(await s.consume('5.6.7.8', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: true });
});

it('release hakkı geri verir', async () => {
  await spend('1.2.3.4', DAY1);
  await s.release('1.2.3.4', DAY1);
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
});

it('dünden kalan release bugünün sayacına dokunmaz', async () => {
  await spend('1.2.3.4', DAY2);
  await s.release('1.2.3.4', DAY1);
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: false, error: 'user_limit' });
});

it('gece yarısı geç gelen dünkü istek bugünün sayacını sıfırlamaz', async () => {
  await spend('1.2.3.4', DAY2);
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

it.each([
  ['image', 69],
  ['video', 32],
  ['song', 228],
])('%s için ayrı sınır yoktur, pay bitene kadar %i kez yapılır', async (kind, times) => {
  for (let i = 0; i < times; i++) expect(await s.consume('1.2.3.4', DAY1, kind)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1, kind)).toEqual({ ok: false, error: 'user_limit' });
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
});

it.each([
  ['image', 'picture'],
  ['video', 'clip'],
])('çizilmeyen %s bir mesaj kadar sayılır', async (kind, part) => {
  await s.consume('1.2.3.4', DAY1, kind);
  await s.release('1.2.3.4', DAY1, part);
  expect(await spent()).toEqual([8]);
});

it('uzun, dosyalı ve fotoğraflı mesaj haktan daha çok düşer', async () => {
  const says = (length, extra) => ({ role: 'user', content: 'a'.repeat(length), ...extra });
  expect(chatCost([says(20)])).toBe(8);
  expect(chatCost([says(5000), says(1000)])).toBe(26);
  expect(chatCost([says(20, { image: 'data:image/jpeg;base64,/9j/' })])).toBe(18);
  expect(chatCost([says(20, { file: { name: 'a.txt', text: 'a'.repeat(8000) } })])).toBe(32);
  // Çok sayıda minik mesaj ve emoji az gösterilemez.
  expect(chatCost(Array.from({ length: 330 }, () => says(1)))).toBe(29);
  expect(chatCost([{ role: 'user', content: '😀'.repeat(500) }])).toBe(14);
  await s.consume('1.2.3.4', DAY1, 26);
  expect(await spent()).toEqual([26]);
  await s.release('1.2.3.4', DAY1, 26);
  expect(await spent()).toEqual([0]);
});

it('kalan hak her işe göre söylenir, sormak haktan düşmez', async () => {
  const full = { share: 1, left: { chat: 1000, image: 69, song: 228, video: 32 } };
  expect(await s.quota('1.2.3.4', DAY1)).toEqual(full);
  await s.consume('1.2.3.4', DAY1, 'video');
  await s.consume('1.2.3.4', DAY1, 155);
  expect(await s.quota('1.2.3.4', DAY1)).toEqual({ share: 0.95, left: { chat: 950, image: 66, song: 217, video: 31 } });
  expect(await s.quota('5.6.7.8', DAY1)).toEqual(full);
  await spend('5.6.7.8', DAY1);
  expect((await s.quota('5.6.7.8', DAY1)).share).toBe(0);
  expect(await s.quota('5.6.7.8', DAY2)).toEqual(full);
});

it('site dolunca herkesin kalanı ertesi güne kadar sıfırdır', async () => {
  await s.consume('1.2.3.4', DAY1);
  await s.close(DAY1);
  expect(await s.quota('5.6.7.8', DAY1)).toEqual({ share: 0, left: { chat: 0, image: 0, song: 0, video: 0 } });
  // Dünden kalan haber bugünü kapatmaz.
  expect((await s.quota('5.6.7.8', DAY2)).share).toBe(1);
  await s.close(DAY1);
  expect((await s.quota('5.6.7.8', DAY2)).share).toBe(1);
});
