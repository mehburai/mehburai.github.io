import { expect, it } from 'vitest';
import { cloudNoise, EDGE, lightPath, lookAt } from '../../site/js/space.js';

it('kenardan içeri bakan ışık kara deliğe düşer, dışarıdaki kaçar', () => {
  expect(lightPath(EDGE * 0.99).end).toBe(0);
  expect(lightPath(EDGE * 1.01).end).toBeGreaterThan(Math.PI);
});

it('uzaktan geçen ışık, Einstein’ın hesapladığı kadar bükülür', () => {
  // Düz gitseydi kamera açısı a olan ışık, deliğin çevresinde π - a dönerdi. Fazlası bükülmedir.
  const bend = (angle) => lightPath(angle).end - (Math.PI - angle);
  // Zayıf bükülme yaklaşık 2/b'dir (b: deliğe en yakın geçiş); burada b 13,7.
  expect(bend(0.9)).toBeGreaterThan(0.1);
  expect(bend(0.9)).toBeLessThan(0.2);
  expect(bend(0.5)).toBeGreaterThan(bend(0.9));
  expect(bend(EDGE * 1.05)).toBeGreaterThan(1);
});

it('kameranın yönleri birbirine diktir ve görüntü aynalanmaz', () => {
  const [rx, ry, rz, ux, uy, uz, ax, ay, az] = lookAt([0, 0, 5]);
  [rx - 1, ry, rz, ux, uy - 1, uz, ax, ay, az + 1].forEach((value) => expect(value).toBeCloseTo(0));
  const tilted = lookAt([3, 2, 4], 0.4);
  const dot = (i, j) => [0, 1, 2].reduce((sum, k) => sum + tilted[i * 3 + k] * tilted[j * 3 + k], 0);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) expect(dot(i, j)).toBeCloseTo(0);
  for (const i of [0, 1, 2]) expect(dot(i, i)).toBeCloseTo(1);
});

it('desenin karşılıklı kenarları birbirine uyar', () => {
  const { data, width } = cloudNoise(128);
  for (let i = 0; i < width; i++) {
    expect(Math.abs(data[i * width] - data[i * width + width - 1])).toBeLessThan(60);
    expect(Math.abs(data[i] - data[(width - 1) * width + i])).toBeLessThan(60);
  }
});
