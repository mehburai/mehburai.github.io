import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fft, fitNotes, RATE, readVoice, sing, syllables } from '../../site/js/voice.js';

const split = (text) => syllables(text).map(({ onset, vowel, coda }) => onset + vowel + coda).join('-');

it.each([
  ['Kuyruğunu salla göğe', 'kuy-ru-ğu-nu-sal-la-gö-ğe'],
  ['Türkçe, saat!', 'türk-çe-sa-at'],
  ['IŞIK İstanbul’da', 'ı-şık-is-tan-bul-da'],
  ['Tren 3 taxi', 'tren-üç-tak-si'],
  ['hmm evet', 'hmme-vet'],
  ['evet hmm', 'e-vethmm'],
  ['♪ …', ''],
])('hecelere böler: %s', (text, expected) => expect(split(text)).toBe(expected));

it('Fourier dönüşümü tanımına uyar, tersi başa döndürür', () => {
  const re = Float64Array.from({ length: 1024 }, (_, i) => Math.sin(i * i));
  const im = Float64Array.from({ length: 1024 }, (_, i) => Math.cos(3 * i * i));
  const before = [re.slice(), im.slice()];
  fft(re, im);
  for (const k of [0, 1, 5, 256, 511, 700, 1023]) {
    let x = 0;
    let y = 0;
    for (let n = 0; n < 1024; n++) {
      const angle = (-2 * Math.PI * k * n) / 1024;
      x += before[0][n] * Math.cos(angle) - before[1][n] * Math.sin(angle);
      y += before[0][n] * Math.sin(angle) + before[1][n] * Math.cos(angle);
    }
    expect(re[k]).toBeCloseTo(x, 6);
    expect(im[k]).toBeCloseTo(y, 6);
  }
  fft(re, im, true);
  re.forEach((value, i) => expect(value).toBeCloseTo(before[0][i], 9));
  im.forEach((value, i) => expect(value).toBeCloseTo(before[1][i], 9));
});

describe('fitNotes', () => {
  const notes = [
    { midi: 60, at: 0, length: 3 },
    { midi: 62, at: 3, length: 1 },
    { midi: 64, at: 4, length: 2 },
    { midi: 64, at: 6, length: 2 },
    { midi: 60, at: 9, length: 5 },
  ];
  const times = (count) => fitNotes(notes, count).map((list) => list.map((note) => [note.at, note.length]));

  it('sayılar eşitse her heceye bir nota düşer', () => {
    expect(times(5)).toEqual([[[0, 3]], [[3, 1]], [[4, 2]], [[6, 2]], [[9, 5]]]);
  });

  it('hece çoksa uzun nota bölünür, son nota olabildiğince uzun kalır', () => {
    expect(times(6)).toEqual([[[0, 2]], [[2, 1]], [[3, 1]], [[4, 2]], [[6, 2]], [[9, 5]]]);
  });

  it('nota çoksa aynı perdedekiler birleşir, sonra bir hece iki notada söylenir', () => {
    expect(times(4)).toEqual([[[0, 3]], [[3, 1]], [[4, 4]], [[9, 5]]]);
    expect(times(3)).toEqual([[[0, 3], [3, 1]], [[4, 4]], [[9, 5]]]);
  });

  it('kaç hece olursa olsun notalar sıralı kalır, üst üste binmez', () => {
    for (let count = 1; count <= 30; count++) {
      const list = times(count);
      expect(list).toHaveLength(count);
      const flat = list.flat();
      flat.slice(1).forEach(([at], i) => expect(at).toBeGreaterThanOrEqual(flat[i][0] + flat[i][1]));
      expect(flat.every(([, length]) => length > 0)).toBe(true);
    }
    expect(fitNotes(notes, 0)).toEqual([]);
    expect(fitNotes([], 3)).toEqual([]);
  });
});

describe('sing', () => {
  const file = readFileSync('site/voice/voice.bin');
  const voice = readVoice(new Uint8Array(file).buffer);
  const collect = async (line) => {
    const parts = [];
    for await (const part of sing(voice, line)) parts.push(part);
    return parts;
  };
  const line = (text, midi) =>
    syllables(text).map((syllable, i) => ({ ...syllable, notes: [{ midi, at: 1 + i * 0.5, length: 0.5 }] }));
  // Sesin perdesi: dalganın kendini tekrar ettiği ilk gecikme. Katları da benzer çıktığı için en
  // yüksek benzerlik değil, ona yaklaşan ilk tepe alınır; yoksa ses bir oktav pes sanılır.
  const pitch = (data, from) => {
    const likeness = (lag) => {
      let [product, a, b] = [0, 0, 0];
      for (let i = from; i < from + 3200; i++) {
        product += data[i] * data[i + lag];
        a += data[i] ** 2;
        b += data[i + lag] ** 2;
      }
      return product / Math.sqrt(a * b);
    };
    const values = Array.from({ length: 340 }, (_, i) => likeness(60 + i));
    const top = Math.max(...values);
    return RATE / (60 + values.findIndex((value, i) => value > 0.9 * top && value >= values[i + 1]));
  };

  it.each([48, 57, 66])('istenen notada söyler: %i', async (midi) => {
    const [{ start, samples }] = await collect(line('la', midi));
    const expected = 440 * 2 ** ((midi - 69) / 12);
    const found = pitch(samples, Math.round((1.15 - start) * RATE));
    expect(Math.abs(12 * Math.log2(found / expected))).toBeLessThan(0.6);
  });

  it('ünlü tam notada başlar, ünsüz ondan önce söylenir', async () => {
    const [{ start }] = await collect(line('sa', 57));
    expect(start).toBeLessThan(0.97);
    expect(start).toBeGreaterThan(0.6);
  });

  it('araya sus girince iki solukta söyler', async () => {
    const words = line('bir iki', 57);
    words[2].notes[0].at += 0.5;
    expect(await collect(words)).toHaveLength(2);
  });

  it('her harf çiftini söyleyebilir, bozuk örnek üretmez', async () => {
    const letters = [...'abcçdefgğhıijklmnoöprsştuüvyz'];
    for (const a of letters) for (const b of letters) expect(voice.unit(a + b).before.length + voice.unit(a + b).after.length).toBeGreaterThan(0);
    for (const { samples } of await collect(line('jöğ zffş üü jjj ğa', 57))) {
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples.some((value) => Math.abs(value) > 0.001)).toBe(true);
    }
  });
});
