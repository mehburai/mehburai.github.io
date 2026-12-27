import { exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSong, parseSong } from '../../worker/src/song.js';

const ORIGIN = 'http://localhost:5500';
const TEXT = `TITLE: Turuncu Kuyruk
LANGUAGE: Turkish
TEMPO: 120
KEY: A minor
STYLE: dance
LEAD: flute

VERSE 1:
Yeşil ormanda bir tilki
Koşuyor çok hızlı sanki
Turuncu tüyleri parlıyor
Herkes ona bakıyor

CHORUS:
Zıp zıp zıpla dostum
Yolun neşeli olsun
Kuyruğunu salla göğe
Selam ver her ağaca

VERSE 2:
Çiçeklerin içinden geçer
Kelebekleri hemen seçer
Orman onun oyun alanı
Çok sever bu anı

VERSE MELODY:
3--34-5-|2-2-3--.
5-5-6-53|1---..11
3--34-5-|2-2-3--.
1-1-2-3-|1-------
CHORUS MELODY:
8--7--5-|6-5-3---
6-6-5-3-|4-4-5---
8--7--5-|6-5-3---
5-6-7-8-|8-------`;
const first = () => 0;

describe('parseSong', () => {
  it('modelin yazısını şarkıya çevirir', () => {
    expect(parseSong(TEXT, first)).toEqual({
      title: 'Turuncu Kuyruk',
      language: 'Turkish',
      tempo: 120,
      key: 9,
      minor: true,
      style: 'dance',
      lead: 'flute',
      verseChords: [1, 6, 3, 7],
      chorusChords: [1, 7, 6, 7],
      verse1: ['Yeşil ormanda bir tilki', 'Koşuyor çok hızlı sanki', 'Turuncu tüyleri parlıyor', 'Herkes ona bakıyor'],
      chorus: ['Zıp zıp zıpla dostum', 'Yolun neşeli olsun', 'Kuyruğunu salla göğe', 'Selam ver her ağaca'],
      verse2: ['Çiçeklerin içinden geçer', 'Kelebekleri hemen seçer', 'Orman onun oyun alanı', 'Çok sever bu anı'],
      verseMelody: ['3--34-5-2-2-3--.', '5-5-6-531---..11', '3--34-5-2-2-3--.', '1-1-2-3-1-------'],
      chorusMelody: ['8--7--5-6-5-3---', '6-6-5-3-4-4-5---', '8--7--5-6-5-3---', '5-6-7-8-8-------'],
    });
  });

  it('nakaratın akorları kıtanınkinden farklıdır', () => {
    for (let i = 0; i < 50; i++) {
      const song = parseSong(TEXT);
      expect(song.chorusChords).not.toEqual(song.verseChords);
    }
  });

  it('kalın yazı işaretlerini ve kod çerçevesini atlar', () => {
    const song = parseSong('```\n' + TEXT.replace('TITLE:', '**TITLE:**').replace('CHORUS:', '**CHORUS:**') + '\n```');
    expect(song.title).toBe('Turuncu Kuyruk');
    expect(song.chorus).toHaveLength(4);
  });

  it('uzun ölçü kesilir, kısa ölçü uzar; sonraki ölçü kaymaz', () => {
    const { verseMelody } = parseSong(TEXT.replace('3--34-5-|2-2-3--.', '3-3-3-3-3-3|2-'));
    expect(verseMelody[0]).toBe('3-3-3-3-2-------');
  });

  it("yukarıdaki 1 (1') 8 sayılır", () => {
    expect(parseSong(TEXT.replace('8--7--5-|', "1'--7--5-|")).chorusMelody[0]).toBe('8--7--5-6-5-3---');
  });

  it('dört melodi satırı ikiye sığdırılmışsa okunur, eksik kalan baştan tekrarlanır', () => {
    const short = TEXT.replace(/VERSE MELODY:[\s\S]*CHORUS MELODY/, 'VERSE MELODY:\n1-------|2-------|3-------|4-------\nCHORUS MELODY');
    expect(parseSong(short).verseMelody).toEqual(['1-------2-------', '3-------4-------', '1-------2-------', '3-------4-------']);
  });

  it('dört dizenin melodisi aynıysa üçüncüsünde ölçüler yer değiştirir', () => {
    const same = TEXT.replace(/VERSE MELODY:[\s\S]*CHORUS MELODY/, `VERSE MELODY:\n${'1-------|2-------|\n'.repeat(4)}CHORUS MELODY`);
    expect(parseSong(same).verseMelody).toEqual(['1-------2-------', '1-------2-------', '2-------1-------', '1-------2-------']);
  });

  it('bilinmeyen değerlerin yerine normalleri gelir', () => {
    const song = parseSong(TEXT.replace('120', 'hızlı').replace('dance', 'jazz').replace('flute', 'zurna').replace('A minor', '?'));
    expect(song).toMatchObject({ tempo: 110, style: 'pop', lead: 'piano', key: 0, minor: false });
    expect(parseSong(TEXT.replace('120', '999')).tempo).toBe(150);
  });

  it.each([
    ['boş', ''],
    ['başlıksız', TEXT.replace('TITLE: Turuncu Kuyruk', '')],
    ['sözü eksik', TEXT.replace('Çok sever bu anı', '')],
    ['söz yerine nota', TEXT.replace('Çok sever bu anı', '1-1-3-5-|4-4--3--.')],
    ['harfle nota', TEXT.replace(/VERSE MELODY:[\s\S]*/, 'VERSE MELODY:\nG--GE-G-|B--B-A-\nCHORUS MELODY:\nB-B-D-B-|A--A-G-F')],
  ])('eksik şarkı null döner: %s', (_, text) => {
    expect(parseSong(text)).toBeNull();
  });
});

const post = (body, headers = {}) =>
  new Request('https://api.test/api/song', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers },
  });
const say = (content) => ({ choices: [{ message: { content } }] });

describe('handleSong', () => {
  let limiter;
  let env;
  let replies;
  const write = async (prompt = 'neşeli tilki') => {
    const res = await handleSong(post({ prompt }), env);
    return [res.status, await res.json()];
  };

  beforeEach(() => {
    limiter = { consume: vi.fn().mockResolvedValue({ ok: true }), release: vi.fn().mockResolvedValue() };
    // Sırayla: şarkının yazılması, sözlerin denetimi.
    replies = [say(TEXT), say('YES')];
    env = {
      AI: {
        run: vi.fn(async () => {
          const reply = replies.shift();
          if (reply instanceof Error) throw reply;
          return reply;
        }),
      },
      LIMITER: { getByName: () => limiter },
    };
  });

  it('şarkıyı yazar, bütün sözleri denetler ve gönderir', async () => {
    const [status, { song }] = await write();
    expect(status).toBe(200);
    expect(song.title).toBe('Turuncu Kuyruk');
    expect(limiter.consume.mock.calls[0][2]).toBe('song');
    expect(limiter.release).not.toHaveBeenCalled();
    const [writing, review] = env.AI.run.mock.calls.map(([, input]) => input.messages);
    expect(writing.at(-1)).toEqual({ role: 'user', content: 'neşeli tilki' });
    expect(review.at(-1).content.split('\n')).toEqual([song.title, ...song.verse1, ...song.chorus, ...song.verse2]);
  });

  it('Türkçe sözler için okunuş istenmez, dil bilgisi siteye gitmez', async () => {
    const [, { song }] = await write();
    expect(env.AI.run).toHaveBeenCalledTimes(2);
    expect(song).not.toHaveProperty('spoken');
    expect(song).not.toHaveProperty('language');
  });

  it('başka dildeki sözlerin okunuşu da gelir', async () => {
    const spoken = Array.from({ length: 12 }, (_, i) => `tri ${i}`);
    // Çift ünlü teke iner: "trii" iki hece okunurdu.
    replies = [say(TEXT.replace('LANGUAGE: Turkish', 'LANGUAGE: English')), say('YES'), say(spoken.join('\n').replaceAll('tri', 'trii'))];
    const [, { song }] = await write();
    expect(song.spoken).toEqual({ verse1: spoken.slice(0, 4), chorus: spoken.slice(4, 8), verse2: spoken.slice(8) });
    expect(song.verse1[0]).toBe('Yeşil ormanda bir tilki');
  });

  it.each([
    ['eksik satır', () => say('tek satır')],
    ['hata', () => new Error('x')],
  ])('okunuş alınamazsa şarkı yine gelir: %s', async (_, make) => {
    replies = [say(TEXT.replace('LANGUAGE: Turkish', 'LANGUAGE: English')), say('YES'), make()];
    const [status, { song }] = await write();
    expect(status).toBe(200);
    expect(song).not.toHaveProperty('spoken');
  });

  it.each(['NO', 'no.', '**NO**'])('uygunsuz istek yazılmaz: %j', async (text) => {
    replies = [say(text)];
    expect(await write()).toEqual([422, { error: 'unsafe' }]);
    expect(env.AI.run).toHaveBeenCalledTimes(1);
  });

  it.each(['NO', '', 'belki'])('sözler uygun değilse gösterilmez: %j', async (text) => {
    replies[1] = say(text);
    expect(await write()).toEqual([422, { error: 'unsafe' }]);
  });

  it.each([
    ['yazma hatası', () => [new Error('x')]],
    ['denetim hatası', () => [say(TEXT), new Error('x')]],
  ])('%s: servis hatası döner, hak geri verilir', async (_, make) => {
    replies = make();
    expect(await write()).toEqual([502, { error: 'service' }]);
    expect(limiter.release.mock.calls).toEqual([limiter.consume.mock.calls[0]]);
  });

  // Geri verilseydi, bilerek bozuk şarkı yazdıran biri yapay zekayı sınırsız kullanabilirdi.
  it('bozuk şarkı: servis hatası döner, hak geri verilmez', async () => {
    replies = [say('Tabii, işte şarkın!')];
    expect(await write()).toEqual([502, { error: 'service' }]);
    expect(limiter.release).not.toHaveBeenCalled();
  });

  it.each([
    ['', 400, 'bad_request'],
    ['a'.repeat(1001), 413, 'too_long'],
  ])('hatalı istek haktan düşmez: %j', async (prompt, status, error) => {
    expect(await write(prompt)).toEqual([status, { error }]);
    expect(limiter.consume).not.toHaveBeenCalled();
  });
});

it('deneme modunda hazır şarkı döner, başka site kullanamaz', async () => {
  const res = await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: ORIGIN }));
  expect(res.status).toBe(200);
  expect((await res.json()).song.title).toBe('Deneme Şarkısı');
  expect((await exports.default.fetch(post({ prompt: 'kedi' }, { Origin: 'https://baska.example' }))).status).toBe(403);
});
