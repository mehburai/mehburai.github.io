import { expect, it } from 'vitest';
import { parseMessages } from '../../worker/src/validate.js';

const u = (content) => ({ role: 'user', content });
const a = (content) => ({ role: 'assistant', content });

it('geçerli mesajı kabul eder', () =>
  expect(parseMessages({ messages: [u('selam')] })).toEqual({ ok: true, messages: [u('selam')] }));

it('1000 karakter geçer, 1001 geçmez', () => {
  expect(parseMessages({ messages: [u('a'.repeat(1000))] }).ok).toBe(true);
  expect(parseMessages({ messages: [u('a'.repeat(1001))] })).toEqual({ ok: false, error: 'too_long' });
});

it.each([
  [null],
  [{}],
  [{ messages: [] }],
  [{ messages: [null] }],
  [{ messages: [u('   ')] }],
  [{ messages: [u(5)] }],
  [{ messages: [a('selam')] }],
  [{ messages: [{ role: 'system', content: 'x' }, u('selam')] }],
])('hatalı isteği reddeder: %j', (body) =>
  expect(parseMessages(body)).toEqual({ ok: false, error: 'bad_request' }));

it('fazladan alanları modele taşımaz', () =>
  expect(parseMessages({ messages: [{ ...u('selam'), name: 'x' }] }).messages).toEqual([u('selam')]));

it('geçmişi 6000 karaktere indirir, user ile başlatır, son mesajı korur', () => {
  const body = {
    messages: [u('x'.repeat(900)), a('y'.repeat(3000)), u('z'.repeat(900)), a('w'.repeat(2500)), u('son')],
  };
  expect(parseMessages(body).messages).toEqual([u('z'.repeat(900)), a('w'.repeat(2500)), u('son')]);
});

it('kırpma sonrası başta kalan assistant mesajını atar', () => {
  const body = { messages: [u('x'.repeat(900)), a('y'.repeat(5500)), u('son')] };
  expect(parseMessages(body).messages).toEqual([u('son')]);
});

const JPEG = 'data:image/jpeg;base64,AAAA';

it('kullanıcının fotoğrafını kabul eder', () =>
  expect(parseMessages({ messages: [{ ...u('bu ne?'), image: JPEG }] }).messages).toEqual([
    { ...u('bu ne?'), image: JPEG },
  ]));

it.each([
  ['başka tür', [{ ...u('x'), image: 'data:image/svg+xml;base64,AAAA' }]],
  ['internet adresi', [{ ...u('x'), image: 'https://ornek.example/a.jpg' }]],
  ['yazı değil', [{ ...u('x'), image: 5 }]],
  ['cevapta fotoğraf', [u('x'), { ...a('y'), image: JPEG }, u('z')]],
  ['iki fotoğraf', [{ ...u('x'), image: JPEG }, a('y'), { ...u('z'), image: JPEG }]],
])('hatalı fotoğrafı reddeder: %s', (_, messages) =>
  expect(parseMessages({ messages })).toEqual({ ok: false, error: 'bad_request' }));

it('çok büyük fotoğrafı reddeder', () =>
  expect(parseMessages({ messages: [{ ...u('x'), image: JPEG + 'A'.repeat(600_000) }] })).toEqual({
    ok: false,
    error: 'too_long',
  }));

const FILE = { name: 'odev.txt', text: 'içerik' };

it('kullanıcının dosyasını kabul eder, fazladan alanları atar', () =>
  expect(parseMessages({ messages: [{ ...u('bu ne?'), file: { ...FILE, x: 1 } }] }).messages).toEqual([
    { ...u('bu ne?'), file: FILE },
  ]));

it.each([
  ['yazısız', [{ ...u('x'), file: { name: 'a' } }]],
  ['adsız', [{ ...u('x'), file: { name: '', text: 'a' } }]],
  ['null', [{ ...u('x'), file: null }]],
  ['cevapta dosya', [u('x'), { ...a('y'), file: FILE }, u('z')]],
  ['iki ek', [{ ...u('x'), image: JPEG }, a('y'), { ...u('z'), file: FILE }]],
])('hatalı dosyayı reddeder: %s', (_, messages) =>
  expect(parseMessages({ messages })).toEqual({ ok: false, error: 'bad_request' }));

it('uzun dosya yazısını reddeder', () =>
  expect(parseMessages({ messages: [{ ...u('x'), file: { name: 'a', text: 'a'.repeat(9001) } }] })).toEqual({
    ok: false,
    error: 'too_long',
  }));
