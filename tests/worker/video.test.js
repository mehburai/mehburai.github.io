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
const plan = (lines) => say(Object.entries({ EFFECT: 'NONE', LOOK: 'NONE', ...lines }).map(([name, value]) => `${name}: ${value}`).join('\n'));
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
    replies = { plan: plan({ BACKDROP: 'PLACE', SUBJECT: 'a real red fox.', MOVE: 'WALK', PLACE: 'a sunlit forest' }), animal: { image: '/9j/AAAA' }, scene: { image: '/9j/BBBB' }, '/9j/AAAA': say('YES'), '/9j/BBBB': say('YES') };
    forms = [];
    env = {
      AI: {
        run: vi.fn(async (model, input) => {
          let key = 'plan';
          if (model === FLUX) {
            const { body, contentType } = input.multipart;
            const form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
            forms.push(form);
            key = form.get('input_image_0') || /flat pure/.test(form.get('prompt')) ? 'animal' : 'scene';
          } else if (Array.isArray(input.messages.at(-1).content)) {
            const [{ text }, picture] = input.messages.at(-1).content;
            const asked = [['Give the box', 'wheels'], ['This picture', 'flows'], ['Toward which', 'facing']].find(([start]) => text.startsWith(start));
            key = asked?.[1] ?? picture.image_url.url.split(',')[1];
          }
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
    ['BACKDROP: PLACE\nSUBJECT: a real fox\nMOVE: WALK', 'unsafe'],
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

  it.each(['kara delik videosu yap', 'yıldızlar'])('hazır videoda yapay zekaya ve hakka dokunulmaz: %s', async (prompt) => {
    limiter.consume.mockResolvedValue({ ok: false, error: 'user_limit' });
    const [status, { film }] = await make(prompt);
    expect([status, film.move, film.flip, film.wheels, film.flows]).toEqual([200, 'none', false, [], []]);
    expect(env.AI.run).not.toHaveBeenCalled();
    expect(limiter.consume).not.toHaveBeenCalled();
  });

  it('başka sözlerle istenen kara delik de çizim istemez: video hakkı geri verilir', async () => {
    replies.plan = plan({ BACKDROP: 'HOLE', SUBJECT: 'NONE', MOVE: 'NONE', PLACE: 'NONE' });
    const film = { backdrop: 'hole', move: 'none', effect: 'none', look: 'none', flip: false, wheels: [], flows: [] };
    expect(await make('yıldız yutan kara delik')).toEqual([200, { film }]);
    expect(env.AI.run).toHaveBeenCalledTimes(1);
    expect(limiter.release.mock.calls).toEqual([[...limiter.consume.mock.calls[0].slice(0, 2), 'clip']]);
  });

  it('arabanın tekerleklerini ve baktığı yönü bulur', async () => {
    replies.plan = plan({ BACKDROP: 'PLACE', SUBJECT: 'a red car', MOVE: 'DRIVE', PLACE: 'a wet road', EFFECT: 'RAIN' });
    replies.wheels = say('[500, 200, 700, 300]');
    replies.facing = say('LEFT');
    const [status, { film, subject, place }] = await make('yağmurda araba');
    expect([status, subject, place]).toEqual([200, '/9j/AAAA', '/9j/BBBB']);
    expect(film).toMatchObject({ backdrop: 'place', move: 'drive', effect: 'rain', flip: true, flows: [] });
    expect(film.wheels).toHaveLength(1);
    expect(forms.find((form) => form.get('height') === '576').get('prompt')).toContain('pure green');
    expect(limiter.release).not.toHaveBeenCalled();
  });

  it('manzaranın akan yerlerini bulur; hiçbiri yoksa havada tozlar uçuşur', async () => {
    replies.plan = plan({ BACKDROP: 'PLACE', SUBJECT: 'NONE', MOVE: 'NONE', PLACE: 'a huge waterfall' });
    replies.flows = say('water down [100, 100, 900, 500]');
    expect((await make('şelale'))[1]).toEqual({
      film: { backdrop: 'place', move: 'none', effect: 'none', look: 'none', flip: false, wheels: [], flows: [{ kind: 'water', toward: 'down', box: [0.1, 0.1, 0.9, 0.5] }] },
      place: '/9j/BBBB',
    });
    replies.flows = say('NONE');
    expect((await make('oda'))[1].film).toMatchObject({ effect: 'motes', flows: [] });
  });

  it('tekerlek ya da yön bulunamazsa film yine gönderilir', async () => {
    replies.plan = plan({ BACKDROP: 'PLACE', SUBJECT: 'a red car', MOVE: 'DRIVE', PLACE: 'a road' });
    replies.wheels = replies.facing = new Error('x');
    expect(await make('araba')).toMatchObject([200, { film: { wheels: [], flip: false } }]);
  });

  it('yeşil şey mavi zeminde çizilir, yürüyen hayvan yeşil çizilmez', async () => {
    replies.plan = plan({ BACKDROP: 'STARS', SUBJECT: 'a green alien', MOVE: 'FLOAT', PLACE: 'NONE' });
    await make('yeşil uzaylı');
    expect(forms[0].get('prompt')).toContain('pure deep blue');
    replies.plan = plan({ BACKDROP: 'PLACE', SUBJECT: 'a green dinosaur', MOVE: 'WALK', PLACE: 'a jungle' });
    await make('dinozor');
    expect(forms.find((form) => form.get('input_image_0')).get('prompt')).toContain('golden brown dinosaur');
  });

  it('seçilen tür iki resme de söylenir; sinematiği tarayıcı ekler', async () => {
    replies.plan = plan({ BACKDROP: 'PLACE', SUBJECT: 'a red car', MOVE: 'DRIVE', PLACE: 'a road' });
    await handleVideo(post({ prompt: 'araba', style: 'pixel' }), env);
    for (const form of forms) expect(form.get('prompt')).toContain('16-bit pixel art');
    forms = [];
    await handleVideo(post({ prompt: 'araba', style: 'cinematic' }), env);
    for (const form of forms) expect(form.get('prompt')).toContain('realistic photo');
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

  it('hak bittiyse model çağrılmaz', async () => {
    limiter.consume.mockResolvedValue({ ok: false, error: 'user_limit' });
    expect(await make()).toEqual([429, { error: 'user_limit' }]);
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
  const hole = await exports.default.fetch(post({ prompt: 'kara delik' }, { Origin: ORIGIN, 'CF-Connecting-IP': '5.6.7.8' }));
  expect((await hole.json()).film.backdrop).toBe('hole');
  expect((await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: 'https://baska.example' }))).status).toBe(403);
});
