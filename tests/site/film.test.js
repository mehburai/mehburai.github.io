import { describe, expect, it } from 'vitest';
import { boundsOf, cutSubject, flowMap, MOVES } from '../../site/js/film.js';

const W = 1024;
const H = 576;
// Düz zeminde, ortada bir dikdörtgen.
function picture(back, colour, [left, top, right, bottom] = [400, 200, 600, 400]) {
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pixels.set([...(x >= left && x < right && y >= top && y < bottom ? colour : back), 255], (y * W + x) * 4);
  return pixels;
}
const at = (pixels, x, y) => [...pixels.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];

describe('cutSubject', () => {
  it.each([
    ['yeşil zemin', [0, 200, 10], [200, 40, 30]],
    ['koyu yeşil zeminde siyah', [10, 120, 20], [12, 14, 13]],
    ['mavi zeminde yeşil', [70, 175, 255], [60, 130, 70]],
  ])('zemini siler, rengi korur: %s', (_, back, colour) => {
    const pixels = cutSubject(picture(back, colour));
    expect(at(pixels, 50, 50)[3]).toBe(0);
    const [r, g, b, a] = at(pixels, 500, 300);
    expect(a).toBe(255);
    [r, g, b].forEach((value, i) => expect(Math.abs(value - colour[i])).toBeLessThan(6));
  });

  it('metale vuran yeşil yansıma silinmez, yerdeki koyu gölge silinir', () => {
    expect(at(cutSubject(picture([0, 160, 0], [120, 160, 120])), 500, 300)[3]).toBeGreaterThan(200);
    expect(at(cutSubject(picture([0, 200, 0], [0, 90, 0])), 500, 300)[3]).toBe(0);
  });

  it('zemin düz renk değilse hata verir', () => {
    expect(() => cutSubject(picture([120, 125, 122], [200, 0, 0]))).toThrow('no plain background');
  });
});

it('öndeki şeyin sınırlarını bulur, yoksa hata verir', () => {
  const { left, top, right, bottom } = boundsOf(cutSubject(picture([0, 200, 0], [200, 0, 0])));
  expect([left * W, top * H, right * W, bottom * H]).toEqual([400, 200, 600, 400]);
  expect(() => boundsOf(cutSubject(picture([0, 200, 0], [0, 200, 0])))).toThrow('subject not found');
});

describe('hareketler', () => {
  it.each(Object.entries(MOVES))('%s sıçramadan sürer, ekrandan çıkmaz', (_, { place, tilt, bend }) => {
    let last = null;
    for (let t = 0; t < 20; t += 1 / 60) {
      const now = [...place(t), tilt?.(t) ?? 0, ...[[0, 0], [1, 0], [0.5, 0.5], [0, 1], [1, 1]].flatMap(([x, y]) => bend?.(x, y, t) ?? [x, y])];
      for (const value of now) expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(now[0] - 0.5)).toBeLessThan(0.15);
      if (last) now.forEach((value, i) => expect(Math.abs(value - last[i])).toBeLessThan(0.08));
      last = now;
    }
  });
});

describe('flowMap', () => {
  const small = (colour) => Uint8ClampedArray.from({ length: 256 * 144 * 4 }, (_, i) => [...colour, 255][i % 4]);
  const spot = ({ data }, x, y) => [...data.slice((y * 256 + x) * 4, (y * 256 + x) * 4 + 4)];

  it('yalnızca kutunun içi, söylenen yöne akar', () => {
    const map = flowMap(small([220, 230, 240]), [{ kind: 'water', toward: 'down', box: [0.2, 0.4, 0.8, 0.6] }]);
    const [x, y, share] = spot(map, 128, 72);
    expect(x).toBe(128);
    expect(y).toBeGreaterThan(135);
    expect(share).toBe(255);
    expect(spot(map, 20, 72)).toEqual([128, 128, 0, 0]);
  });

  it('kutunun içindeki kaya su gibi akmaz', () => {
    expect(spot(flowMap(small([70, 60, 50]), [{ kind: 'water', toward: 'down', box: [0, 0, 1, 1] }]), 128, 72)[2]).toBe(0);
    expect(spot(flowMap(small([70, 60, 50]), [{ kind: 'lava', toward: 'down', box: [0, 0, 1, 1] }]), 128, 72)[2]).toBe(0);
  });

  it('üst üste binen kutular hızı katlamaz', () => {
    const flow = { kind: 'smoke', toward: 'up', box: [0, 0, 1, 1] };
    const one = flowMap(small([90, 90, 90]), [flow]);
    expect(spot(flowMap(small([90, 90, 90]), [flow, flow]), 128, 72)).toEqual(spot(one, 128, 72));
  });
});
