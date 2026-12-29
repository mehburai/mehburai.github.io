import { exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleImage } from '../../worker/src/image.js';

const ORIGIN = 'http://localhost:5500';
const GEMMA = '@cf/google/gemma-4-26b-a4b-it';
const FLUX = '@cf/black-forest-labs/flux-2-klein-4b';
const post = (body, headers = {}) =>
  new Request('https://api.test/api/image', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers },
  });
const say = (content) => ({ choices: [{ message: { content } }] });

describe('handleImage', () => {
  let limiter;
  let env;
  let replies;
  const models = () => env.AI.run.mock.calls.map(([model]) => model);
  const draw = async (prompt = 'uzayda kedi') => {
    const res = await handleImage(post({ prompt }), env);
    return [res.status, await res.json()];
  };

  beforeEach(() => {
    limiter = { consume: vi.fn().mockResolvedValue({ ok: true }), release: vi.fn().mockResolvedValue(), close: vi.fn().mockResolvedValue() };
    // Sırayla: istek kontrolü, çizim, resim kontrolü.
    replies = { check: say('OK: a cat in space'), picture: { image: '/9j/AAAA' }, review: say('YES') };
    env = {
      AI: {
        run: vi.fn(async (model, input) => {
          const reply = model === FLUX ? replies.picture : replies[Array.isArray(input.messages.at(-1).content) ? 'review' : 'check'];
          if (reply instanceof Error) throw reply;
          return reply;
        }),
      },
      LIMITER: { getByName: () => limiter },
    };
  });

  const drawnForm = () => {
    const { multipart } = env.AI.run.mock.calls[1][1];
    return new Response(multipart.body, { headers: { 'Content-Type': multipart.contentType } }).formData();
  };

  it('isteği denetler, çizer, resme bakar ve gönderir', async () => {
    expect(await draw()).toEqual([200, { image: '/9j/AAAA' }]);
    expect(models()).toEqual([GEMMA, FLUX, GEMMA]);
    expect(limiter.consume.mock.calls[0][2]).toBe('image');
    expect(limiter.release).not.toHaveBeenCalled();
    const form = await drawnForm();
    expect(form.get('prompt')).toBe('a cat in space. Safe for work.');
    expect(form.get('width')).toBe('1024');
  });

  it('seçilen tür hem denetleyene hem çizene söylenir; bilinmeyen tür yok sayılır', async () => {
    await handleImage(post({ prompt: 'kedi', style: 'anime' }), env);
    expect(env.AI.run.mock.calls[0][1].messages[0].content).toContain('already chosen: anime illustration');
    expect((await drawnForm()).get('prompt')).toMatch(/^anime illustration .*: a cat in space\. Safe for work\.$/);
    for (const style of ['constructor', 'gore', 5, { a: 1 }, null]) {
      env.AI.run.mockClear();
      await handleImage(post({ prompt: 'kedi', style }), env);
      expect((await drawnForm()).get('prompt')).toBe('a cat in space. Safe for work.');
    }
  });

  it('tarif noktayla bitiyorsa ikinci nokta eklenmez', async () => {
    replies.check = say('OK: a cat in space.');
    await draw();
    expect((await drawnForm()).get('prompt')).toBe('a cat in space. Safe for work.');
  });

  it.each(['NO', 'no', 'Sorry, I cannot', '', 'OK:', 'YES'])('uygunsuz ya da belirsiz istek çizilmez: %j', async (text) => {
    replies.check = say(text);
    expect(await draw()).toEqual([422, { error: 'unsafe' }]);
    expect(models()).toEqual([GEMMA]);
    expect(limiter.release.mock.calls[0]).toEqual([...limiter.consume.mock.calls[0].slice(0, 2), 'picture']);
  });

  it.each(['NO', '', 'belki'])('çizilen resim uygun değilse gösterilmez: %j', async (text) => {
    replies.review = say(text);
    expect(await draw()).toEqual([422, { error: 'unsafe' }]);
    expect(limiter.release).not.toHaveBeenCalled();
  });

  it('çizim modeli isteği uygunsuz bulursa unsafe döner', async () => {
    replies.picture = new Error('3030: Input prompt contains NSFW content.');
    expect(await draw()).toEqual([422, { error: 'unsafe' }]);
    expect(limiter.release.mock.calls[0][2]).toBe('picture');
  });

  it.each(['check', 'picture', 'review'])('servis hatasında bütün hak geri verilir: %s', async (step) => {
    replies[step] = new Error('x');
    expect(await draw()).toEqual([502, { error: 'service' }]);
    expect(limiter.release.mock.calls).toEqual([limiter.consume.mock.calls[0]]);
  });

  it('resim boş gelirse servis hatası sayılır', async () => {
    replies.picture = {};
    expect(await draw()).toEqual([502, { error: 'service' }]);
  });

  it('Cloudflare günlük hakkı bittiyse site_limit döner', async () => {
    replies.picture = new Error('4006: you have used up your daily free allocation');
    expect(await draw()).toEqual([429, { error: 'site_limit' }]);
  });

  it('hak bittiyse model çağrılmaz', async () => {
    limiter.consume.mockResolvedValue({ ok: false, error: 'user_limit' });
    expect(await draw()).toEqual([429, { error: 'user_limit' }]);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it.each([
    ['', 400, 'bad_request'],
    [5, 400, 'bad_request'],
    ['a'.repeat(1001), 413, 'too_long'],
  ])('hatalı istek haktan düşmez: %j', async (prompt, status, error) => {
    expect(await draw(prompt)).toEqual([status, { error }]);
    expect(limiter.consume).not.toHaveBeenCalled();
  });
});

it('deneme modunda hazır bir resim döner, başka site kullanamaz', async () => {
  const res = await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: ORIGIN }));
  expect(res.status).toBe(200);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  expect((await res.json()).image).toMatch(/^\/9j\//);
  expect((await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: 'https://baska.example' }))).status).toBe(403);
});
