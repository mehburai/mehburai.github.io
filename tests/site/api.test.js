import { afterEach, expect, it, vi } from 'vitest';
import { ChatError, sendChat } from '../../site/js/api.js';

const u = (content) => ({ role: 'user', content });
const a = (content) => ({ role: 'assistant', content });
const enc = (text) => new TextEncoder().encode(text);
const line = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const messages = [u('selam')];

const mockFetch = (fn) => vi.stubGlobal('fetch', vi.fn(fn));
const mockFetchChunks = (chunks) => mockFetch(async () => new Response(ReadableStream.from(chunks)));
const sentMessages = () => JSON.parse(fetch.mock.calls[0][1].body).messages;

afterEach(() => vi.unstubAllGlobals());

it('mesajları API adresine gönderir', async () => {
  mockFetchChunks([enc('data: [DONE]\n\n')]);
  await sendChat({ messages, onText() {} });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('http://localhost:8787/api/chat');
  expect(init.method).toBe('POST');
  expect(sentMessages()).toEqual(messages);
});

it('Türkçe harf iki parçaya bölünse de bozulmaz', async () => {
  const bytes = enc(line('ağaç ') + line('şeker') + 'data: [DONE]\n\n');
  mockFetchChunks([...bytes].map((b) => Uint8Array.of(b))); // bayt bayt
  let out = '';
  await sendChat({ messages, onText: (t) => (out += t) });
  expect(out).toBe('ağaç şeker');
});

it('metin taşımayan satırları atlar', async () => {
  const extra = ': yorum\n\ndata: {"choices":[],"usage":{}}\n\ndata: {"choices":[{"delta":{"content":null}}]}\r\n\r\n';
  mockFetchChunks([enc(extra + line('selam') + 'data: [DONE]\n\n')]);
  const onText = vi.fn();
  await sendChat({ messages, onText });
  expect(onText.mock.calls).toEqual([['selam']]);
});

it('[DONE] gelmeden biterse interrupted, gelen kısım kaybolmaz', async () => {
  mockFetchChunks([enc(line('yarım'))]);
  let out = '';
  const promise = sendChat({ messages, onText: (t) => (out += t) });
  await expect(promise).rejects.toBeInstanceOf(ChatError);
  await expect(promise).rejects.toMatchObject({ code: 'interrupted' });
  expect(out).toBe('yarım');
});

it('akış ortasında bağlantı koparsa interrupted', async () => {
  mockFetchChunks(
    (async function* () {
      yield enc(line('yarım'));
      throw new TypeError('koptu');
    })(),
  );
  await expect(sendChat({ messages, onText() {} })).rejects.toMatchObject({ code: 'interrupted' });
});

it('API hata kodunu iletir', async () => {
  mockFetch(async () => Response.json({ error: 'user_limit' }, { status: 429 }));
  await expect(sendChat({ messages, onText() {} })).rejects.toMatchObject({ code: 'user_limit' });
});

it('hata gövdesi okunamazsa service', async () => {
  mockFetch(async () => new Response('<html>', { status: 500 }));
  await expect(sendChat({ messages, onText() {} })).rejects.toMatchObject({ code: 'service' });
});

it('internet yoksa network', async () => {
  mockFetch(async () => {
    throw new TypeError('Failed to fetch');
  });
  await expect(sendChat({ messages, onText() {} })).rejects.toMatchObject({ code: 'network' });
});

it('cevap başlamadan durdurulursa AbortError aynen iletilir', async () => {
  const controller = new AbortController();
  mockFetch(async (_, { signal }) => signal.throwIfAborted());
  controller.abort();
  await expect(sendChat({ messages, signal: controller.signal, onText() {} })).rejects.toMatchObject({
    name: 'AbortError',
  });
});

it('cevap gelirken durdurulursa AbortError aynen iletilir', async () => {
  const controller = new AbortController();
  mockFetchChunks(
    (async function* () {
      yield enc(line('yarım'));
      controller.signal.throwIfAborted();
    })(),
  );
  const promise = sendChat({ messages, signal: controller.signal, onText: () => controller.abort() });
  await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
});

it('en çok son 20 mesajı gönderir', async () => {
  mockFetchChunks([enc('data: [DONE]\n\n')]);
  const long = Array.from({ length: 25 }, (_, i) => (i % 2 ? a(`${i}`) : u(`${i}`)));
  await sendChat({ messages: long, onText() {} });
  expect(sentMessages()).toEqual(long.slice(-20));
});

it('geçmişi son 6000 karaktere indirir, son mesaj hep gider', async () => {
  mockFetchChunks([enc('data: [DONE]\n\n')]);
  await sendChat({ messages: [u('x'), a('y'.repeat(5000)), u('z'.repeat(900)), a('w'.repeat(200)), u('son')], onText() {} });
  expect(sentMessages()).toEqual([u('z'.repeat(900)), a('w'.repeat(200)), u('son')]);
});
