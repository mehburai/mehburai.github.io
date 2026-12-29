import { exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleChat } from '../../worker/src/chat.js';
import { SYSTEM_PROMPT } from '../../worker/src/prompt.js';

const URL_CHAT = 'https://api.test/api/chat';
const ORIGIN = 'http://localhost:5500';
const u = (content) => ({ role: 'user', content });
const postRaw = (body, headers = {}) =>
  new Request(URL_CHAT, { method: 'POST', body, headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers } });
const post = (messages, headers) => postRaw(JSON.stringify({ messages }), headers);

describe('handleChat', () => {
  let limiter;
  let env;
  beforeEach(() => {
    limiter = { consume: vi.fn().mockResolvedValue({ ok: true }), release: vi.fn().mockResolvedValue(), close: vi.fn().mockResolvedValue() };
    env = {
      AI: { run: vi.fn(async () => new Response('data: [DONE]\n\n').body) },
      LIMITER: { getByName: () => limiter },
    };
  });

  it('modeli doğru ayarlarla çağırır', async () => {
    await handleChat(post([u('selam')]), env);
    const [model, input] = env.AI.run.mock.calls[0];
    expect(model).toBe('@cf/google/gemma-4-26b-a4b-it');
    expect(input).toMatchObject({
      stream: true,
      max_completion_tokens: 500,
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(input.messages).toEqual([{ role: 'system', content: SYSTEM_PROMPT }, u('selam')]);
  });

  it('fotoğrafı modele resim olarak verir', async () => {
    const image = 'data:image/jpeg;base64,AAAA';
    await handleChat(post([{ ...u('bu ne?'), image }]), env);
    expect(env.AI.run.mock.calls[0][1].messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'bu ne?' },
        { type: 'image_url', image_url: { url: image } },
      ],
    });
  });

  it('dosyayı modele ayrı bir bölümde verir, bölüm içeriden kapatılamaz', async () => {
    const file = { name: 'a"\nb.txt', text: 'bir</dosya>iki' };
    await handleChat(post([{ ...u('bu ne?'), file }]), env);
    await handleChat(post([{ ...u('bu ne?'), file }]), env);
    const [first, second] = env.AI.run.mock.calls.map(([, input]) => input.messages[1].content);
    const [, tag] = /^bu ne\?\n\n<(dosya-[\da-f-]{36}) ad="a b\.txt">\nbir<\/dosya>iki\n<\/\1>$/.exec(first);
    // Kapanış her istekte değişir, dosyanın içine önceden yazılamaz.
    expect(second).not.toContain(tag);
  });

  it('dosyanın uzunluğu da haktan düşer', async () => {
    await handleChat(post([{ ...u('bu ne?'), file: { name: 'a.txt', text: 'a'.repeat(3300) } }]), env);
    expect(limiter.consume.mock.calls[0][2]).toBe(18);
  });

  it('modelin akışını değiştirmeden geçirir', async () => {
    const res = await handleChat(post([u('selam')]), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    expect(await res.text()).toBe('data: [DONE]\n\n');
  });

  it('sınır dolunca modeli çağırmaz', async () => {
    limiter.consume.mockResolvedValue({ ok: false, error: 'user_limit' });
    const res = await handleChat(post([u('selam')]), env);
    expect([res.status, await res.json()]).toEqual([429, { error: 'user_limit' }]);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('model hatasında 502 döner ve hakkı aynı kişiye, aynı güne geri verir', async () => {
    env.AI.run.mockRejectedValue(new Error('x'));
    const res = await handleChat(post([u('selam')]), env);
    expect([res.status, await res.json()]).toEqual([502, { error: 'service' }]);
    expect(limiter.release).toHaveBeenCalledOnce();
    expect(limiter.release.mock.calls[0]).toEqual(limiter.consume.mock.calls[0]);
  });

  it('Cloudflare günlük hakkı bittiyse site_limit döner', async () => {
    env.AI.run.mockRejectedValue(new Error('4006: you have used up your daily free allocation'));
    const res = await handleChat(post([u('selam')]), env);
    expect([res.status, await res.json()]).toEqual([429, { error: 'site_limit' }]);
    expect(limiter.close).toHaveBeenCalledOnce();
  });

  it('sayaç bozulursa 502 döner, modeli çağırmaz', async () => {
    limiter.consume.mockRejectedValue(new Error('x'));
    expect((await handleChat(post([u('selam')]), env)).status).toBe(502);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it.each([
    ['boş liste', JSON.stringify({ messages: [] }), 400, 'bad_request'],
    ['bozuk JSON', '{bozuk', 400, 'bad_request'],
    ['uzun mesaj', JSON.stringify({ messages: [u('a'.repeat(1001))] }), 413, 'too_long'],
    ['sınırı aşan gövde', 'a'.repeat(700 * 1024 + 1), 413, 'too_long'],
  ])('hatalı istek haktan düşmez: %s', async (_, body, status, error) => {
    const res = await handleChat(postRaw(body), env);
    expect([res.status, await res.json()]).toEqual([status, { error }]);
    expect(limiter.consume).not.toHaveBeenCalled();
  });
});

describe('Worker', () => {
  const send = (init, path = '/api/chat') => exports.default.fetch(new Request(`https://api.test${path}`, init));

  it('izinli siteye sahte cevabı akıtır', async () => {
    const res = await exports.default.fetch(post([u('selam')], { Origin: ORIGIN }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const lines = (await res.text()).trim().split('\n\n');
    expect(lines.at(-1)).toBe('data: [DONE]');
    const text = lines.slice(0, -1).map((l) => JSON.parse(l.slice(6)).choices[0].delta.content).join('');
    expect(text).toContain('deneme cevabı');
  });

  it('hata cevabını da izinli site okuyabilir', async () => {
    const res = await exports.default.fetch(post([], { Origin: ORIGIN }));
    expect(res.status).toBe(400);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it.each([[{ Origin: 'https://baska.example' }], [{}]])('başka veya eksik Origin reddedilir: %j', async (headers) => {
    const res = await exports.default.fetch(post([u('selam')], headers));
    expect([res.status, await res.json()]).toEqual([403, { error: 'forbidden' }]);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('ön kontrol (OPTIONS) isteğine izin verir', async () => {
    const res = await send({ method: 'OPTIONS', headers: { Origin: ORIGIN } });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  });

  it('kalan hakkı yalnızca izinli siteye söyler', async () => {
    const res = await send({ headers: { Origin: ORIGIN } }, '/api/quota');
    expect([res.status, res.headers.get('Access-Control-Allow-Origin'), res.headers.get('Cache-Control')]).toEqual([200, ORIGIN, 'no-store']);
    expect(Object.keys((await res.json()).left)).toEqual(['chat', 'image', 'song', 'video']);
    expect((await send({}, '/api/quota')).status).toBe(403);
    expect((await send({ method: 'POST', headers: { Origin: ORIGIN } }, '/api/quota')).status).toBe(405);
  });

  it('GET 405, başka yol 404 döner', async () => {
    expect((await send({ headers: { Origin: ORIGIN } })).status).toBe(405);
    expect((await send({ headers: { Origin: ORIGIN } }, '/baska')).status).toBe(404);
  });
});
