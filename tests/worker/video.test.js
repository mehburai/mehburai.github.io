import { exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleVideo } from '../../worker/src/video.js';

const ORIGIN = 'http://localhost:5500';
const FLUX = '@cf/black-forest-labs/flux-2-klein-4b';
const post = (body, headers = {}) =>
  new Request('https://api.test/api/video', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers },
  });
const say = (content) => ({ choices: [{ message: { content } }] });

describe('handleVideo', () => {
  let limiter;
  let env;
  let replies;
  let forms;
  const make = async (prompt = 'ormanda yürüyen tilki') => {
    const res = await handleVideo(post({ prompt }), env);
    return [res.status, await res.json()];
  };
  const drawn = () => env.AI.run.mock.calls.filter(([model]) => model === FLUX).length;

  beforeEach(() => {
    limiter = { consume: vi.fn().mockResolvedValue({ ok: true }), release: vi.fn().mockResolvedValue() };
    replies = { plan: say('ANIMAL: a real red fox.\nPLACE: a sunlit forest'), animal: { image: '/9j/AAAA' }, scene: { image: '/9j/BBBB' }, '/9j/AAAA': say('YES'), '/9j/BBBB': say('YES') };
    forms = [];
    env = {
      AI: {
        run: vi.fn(async (model, input) => {
          let key = 'plan';
          if (model === FLUX) {
            const { body, contentType } = input.multipart;
            const form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
            forms.push(form);
            key = form.get('input_image_0') ? 'animal' : 'scene';
          } else if (Array.isArray(input.messages.at(-1).content)) key = input.messages.at(-1).content[1].image_url.url.split(',')[1];
          if (replies[key] instanceof Error) throw replies[key];
          return replies[key];
        }),
      },
      LIMITER: { getByName: () => limiter },
    };
  });

  it('hayvanı duruş örneğiyle, yeri geniş çizer, ikisini de denetler ve gönderir', async () => {
    expect(await make()).toEqual([200, { animal: '/9j/AAAA', scene: '/9j/BBBB' }]);
    expect(limiter.consume.mock.calls[0][2]).toBe('video');
    expect(limiter.release).not.toHaveBeenCalled();
    const [animal, scene] = forms.sort((a) => (a.get('input_image_0') ? -1 : 1));
    expect(animal.get('prompt')).toContain('into a real red fox, sharp');
    expect([animal.get('width'), animal.get('height')]).toEqual(['1024', '576']);
    expect(animal.get('input_image_0').size).toBeGreaterThan(10_000);
    expect(scene.get('prompt')).toContain('a sunlit forest');
    expect(env.AI.run).toHaveBeenCalledTimes(5);
  });

  it.each([
    ['NO', 'unsafe'],
    ['', 'unsafe'],
    ['Elbette!', 'unsafe'],
    ['ANIMAL: a real fox', 'unsafe'],
    ['OTHER', 'not_walker'],
  ])('uygun olmayan istek çizilmez, video hakkı döner: %j', async (text, error) => {
    replies.plan = say(text);
    expect(await make()).toEqual([422, { error }]);
    expect(drawn()).toBe(0);
    expect(limiter.release.mock.calls[0]).toEqual([...limiter.consume.mock.calls[0].slice(0, 2), 'clip']);
  });

  it.each(['/9j/AAAA', '/9j/BBBB'])('resimlerden biri uygun değilse hiçbiri gösterilmez: %s', async (picture) => {
    replies[picture] = say('NO');
    expect(await make()).toEqual([422, { error: 'unsafe' }]);
    expect(limiter.release).not.toHaveBeenCalled();
  });

  const flagged = () => new Error('3030: Input prompt contains NSFW content.');
  it('çizim modeli iki resmi de uygunsuz bulursa video hakkı döner', async () => {
    replies.animal = replies.scene = flagged();
    expect(await make()).toEqual([422, { error: 'unsafe' }]);
    expect(limiter.release.mock.calls[0][2]).toBe('clip');
  });

  // Dönseydi, yalnızca birini reddettiren isteklerle günlük sınır aşılabilirdi.
  it.each(['animal', 'scene'])('yalnızca biri uygunsuz bulunursa öteki çizildiği için hak dönmez: %s', async (part) => {
    replies[part] = flagged();
    expect(await make()).toEqual([422, { error: 'unsafe' }]);
    expect(limiter.release).not.toHaveBeenCalled();
  });

  it.each(['plan', 'animal', 'scene', '/9j/AAAA'])('servis hatasında bütün hak geri verilir: %s', async (step) => {
    replies[step] = new Error('x');
    expect(await make()).toEqual([502, { error: 'service' }]);
    expect(limiter.release.mock.calls).toEqual([limiter.consume.mock.calls[0]]);
  });

  it('video hakkı bittiyse model çağrılmaz', async () => {
    limiter.consume.mockResolvedValue({ ok: false, error: 'video_limit' });
    expect(await make()).toEqual([429, { error: 'video_limit' }]);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it.each([
    ['', 400, 'bad_request'],
    ['a'.repeat(1001), 413, 'too_long'],
  ])('hatalı istek haktan düşmez: %j', async (prompt, status, error) => {
    expect(await make(prompt)).toEqual([status, { error }]);
    expect(limiter.consume).not.toHaveBeenCalled();
  });
});

it('deneme modunda hazır resimler döner, başka site kullanamaz', async () => {
  const res = await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: ORIGIN }));
  expect(res.status).toBe(200);
  const { animal, scene } = await res.json();
  expect(animal).toMatch(/^\/9j\//);
  expect(scene).toMatch(/^\/9j\//);
  expect((await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: 'https://baska.example' }))).status).toBe(403);
});
