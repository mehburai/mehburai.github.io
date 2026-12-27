import { expect, it } from 'vitest';
import { arrange, songText, toWav } from '../../site/js/song.js';

const four = (text) => [1, 2, 3, 4].map((n) => `${text}${n}`);
const make = (changes) => ({
  title: 'Ad',
  tempo: 120,
  key: 0,
  minor: false,
  style: 'pop',
  lead: 'piano',
  verse1: four('a'),
  chorus: four('n'),
  verse2: four('b'),
  verseChords: [1, 5, 6, 4],
  chorusChords: [4, 5, 1, 6],
  verseMelody: Array(4).fill('1-------5-------'),
  chorusMelody: Array(4).fill('8-------5-------'),
  ...changes,
});
const lead = (song) => arrange(song).notes.filter((n) => n.voice === song.lead);

it('sözler sırayla, boşluksuz ve nakaratı iki kez söylenir', () => {
  const { lines, duration } = arrange(make());
  expect(lines.map((l) => l.text)).toEqual([...four('a'), ...four('n'), ...four('b'), ...four('n')]);
  // 120 tempoda bir ölçü 2 saniye; 2 ölçü giriş var.
  expect(lines[0]).toMatchObject({ at: 4, end: 8 });
  lines.slice(1).forEach((l, i) => expect(l.at).toBe(lines[i].end));
  expect(duration).toBe(4 + 64 + 2 + 2);
});

it('tire notayı uzatır, nokta susturur', () => {
  const [a, b, c] = lead(make({ verseMelody: Array(4).fill('1---3.5-5-------') }));
  expect([a, b, c].map((n) => [n.midi, n.at])).toEqual([[72, 4], [76, 5], [79, 5.5]]);
  expect(a.length).toBeCloseTo(0.95);
  expect(b.length).toBeCloseTo(0.2375);
});

it('ölçü başındaki uyumsuz nota akora kayar, içerdeki kalır', () => {
  // 1. akor do-mi-sol: fa (4) mi olur; ölçünün içindeki fa durur.
  const [a, b] = lead(make({ verseMelody: Array(4).fill('4---4---5-------') }));
  expect([a.midi, b.midi]).toEqual([76, 77]);
});

it('8den sonra yazılan 1 aşağı düşmez', () => {
  const [a, b] = lead(make({ verseMelody: Array(4).fill('8---1---5-------') }));
  expect([a.midi, b.midi]).toEqual([84, 84]);
});

it('her tarz, ton ve çalgı çalınabilir notalar verir', () => {
  for (const style of ['pop', 'rock', 'dance', 'calm', 'retro']) {
    for (const minor of [true, false]) {
      for (let key = 0; key < 12; key++) {
        const { notes, duration } = arrange(make({ style, minor, key, verseChords: [1, 6, 3, 7] }));
        for (const { voice, midi, at, length, gain } of notes) {
          expect(at >= 0 && at + length < duration && gain > 0).toBe(true);
          if (midi) expect(midi).toBeGreaterThanOrEqual(voice === 'bass' ? 28 : 50);
          expect(midi).toBeLessThanOrEqual(98);
        }
      }
    }
  }
});

it('sözler melodiyle aynı anda, insan sesinin çıkabildiği yerden söylenir', () => {
  const { vocals, lines } = arrange(make({ verse1: ['la la', 'Bir tilki', 'a', '…'] }));
  // Sözsüz dize söylenmez: 16 dizeden 15'i kalır.
  expect(vocals).toHaveLength(15);
  const [first, second, third] = vocals.map((line) => line.syllables);
  expect(first.map(({ onset, vowel, notes }) => [onset + vowel, notes[0].at])).toEqual([['la', 4], ['la', 6]]);
  // Üç hece iki notaya sığar: uzun nota bölünür. Tek hece iki notayı birden söyler.
  expect(second.map(({ notes }) => notes[0].at - lines[1].at)).toEqual([0, 1, 2]);
  expect(third.map(({ notes }) => notes.length)).toEqual([2]);
  for (const { midi } of vocals.flatMap((line) => line.syllables).flatMap((s) => s.notes)) {
    expect(midi).toBeGreaterThan(44);
    expect(midi).toBeLessThan(70);
  }
  expect(vocals.map((line) => line.harmony)).toEqual([...Array(11).fill(false), ...Array(4).fill(true)]);
});

it('çok tiz kalan dize bir oktav aşağıdan söylenir', () => {
  // "8-…-2" yukarı sayılır; üstüne gelen 5 ve 7 iyice tizleşir.
  const melody = ['8-------2-------', '3---5---7---7---', '1-------1-------', '1-------1-------'];
  const { vocals } = arrange(make({ key: 6, chorusMelody: melody }));
  const top = Math.max(...vocals.flatMap((line) => line.syllables).flatMap((s) => s.notes).map((n) => n.midi));
  expect(top).toBeLessThanOrEqual(70);
});

it('başka dilde okunuş söylenir, ekranda asıl söz kalır', () => {
  const spoken = { verse1: four('şayn'), chorus: four('layt'), verse2: four('mun') };
  const { vocals, lines } = arrange(make({ spoken }));
  expect(vocals[0].syllables[0]).toMatchObject({ onset: 'ş', vowel: 'a', coda: 'yn' });
  expect(lines[0].text).toBe('a1');
});

it('yazı hali başlık ve üç bölümdür', () => {
  expect(songText(make()).split('\n\n')).toEqual(['Ad', 'a1\na2\na3\na4', 'n1\nn2\nn3\nn4', 'b1\nb2\nb3\nb4']);
});

it('WAV başlığı doğru, ses en yüksek düzeye getirilir', async () => {
  const data = [Float32Array.of(0, 0.5), Float32Array.of(-0.25, 0)];
  const blob = toWav({ numberOfChannels: 2, length: 2, sampleRate: 32000, getChannelData: (i) => data[i] });
  const bytes = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new DataView(reader.result));
    reader.readAsArrayBuffer(blob);
  });
  expect(bytes.byteLength).toBe(44 + 8);
  expect(String.fromCharCode(...new Uint8Array(bytes.buffer, 0, 4))).toBe('RIFF');
  expect(bytes.getUint32(24, true)).toBe(32000);
  expect([0, 1, 2, 3].map((i) => bytes.getInt16(44 + i * 2, true))).toEqual([0, -14581, 29162, 0]);
});
