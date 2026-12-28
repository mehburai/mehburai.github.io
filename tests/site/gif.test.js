import { expect, it } from 'vitest';
import { encodeGif, pickColors } from '../../site/js/gif.js';

const WIDTH = 120;
const HEIGHT = 90;
const picture = (colorAt) => {
  const frame = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) frame.set([...colorAt(i % WIDTH, Math.floor(i / WIDTH)), 255], i * 4);
  return frame;
};

// GIF'i bağımsız bir yolla açar: karelerin RGB renkleri.
function decode(bytes) {
  const palette = bytes.subarray(13, 13 + 768);
  const frames = [];
  let at = 800;
  while (bytes[at] !== 0x3b) {
    expect([bytes[at], bytes[at + 1], bytes[at + 8]]).toEqual([0x21, 0xf9, 0x2c]);
    at += 19;
    const data = [];
    for (; bytes[at]; at += bytes[at] + 1) data.push(...bytes.subarray(at + 1, at + 1 + bytes[at]));
    at += 1;
    let table;
    let [size, bit, before] = [9, 0, null];
    const pixels = [];
    for (;;) {
      let code = 0;
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (code === 257) break;
      if (code === 256) {
        table = Array.from({ length: 258 }, (_, i) => [i]);
        [size, before] = [9, null];
        continue;
      }
      const run = table[code] ?? [...before, before[0]];
      if (before && table.length < 4096) table.push([...before, run[0]]);
      if (table.length === 1 << size && size < 12) size++;
      pixels.push(...run);
      before = run;
    }
    frames.push(pixels.map((i) => [...palette.subarray(i * 3, i * 3 + 3)]));
  }
  return frames;
}

it('kareler GIF olur ve açılınca aynı görünür', async () => {
  const noise = (x, y) => (Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1;
  const frames = [
    picture(() => [10, 20, 30]),
    picture((x, y) => [x * 2, y * 2, 128]),
    // Karışık resim sıkıştırma tablosunu doldurur; tablonun sıfırlanması da denenir.
    picture((x, y) => [128 + 120 * noise(x, y), 128 + 120 * noise(y, x), 90]),
  ];
  const blob = await encodeGif(frames, WIDTH, HEIGHT, 8, async () => {});
  expect(blob.type).toBe('image/gif');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const opened = decode(bytes);
  expect(opened.map((pixels) => pixels.length)).toEqual(Array(3).fill(WIDTH * HEIGHT));
  opened.forEach((pixels, f) => {
    let far = 0;
    pixels.forEach((rgb, i) => rgb.forEach((value, c) => (far += Math.abs(value - frames[f][i * 4 + c]))));
    expect(far / pixels.length / 3).toBeLessThan(12);
  });
});

it('az renkli resimde renkler aynen kalır', () => {
  const colors = pickColors([picture((x) => (x < 60 ? [255, 0, 0] : [0, 0, 255]))]);
  expect(colors.sort()).toEqual([[0, 0, 255], [255, 0, 0]]);
});
