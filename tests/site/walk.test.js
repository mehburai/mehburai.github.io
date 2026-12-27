import { expect, it } from 'vitest';
import { cutOut, fitRig, poseLeg } from '../../site/js/walk.js';

const W = 1024;
const H = 576;
const FRONT = [[630, 310], [640, 385], [655, 445], [662, 490]];
const HIND = [[345, 300], [330, 385], [290, 440], [300, 490]];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const LEGS = [
  ['ön', FRONT, { front: true, sink: 14 }],
  ['arka', HIND, { sink: 14 }],
];

it.each(LEGS)('%s ayak yerdeyken kalkmaz ve hep aynı hızla geri gider', (_, leg, options) => {
  const feet = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((phase) => poseLeg(leg, phase, options)[3]);
  const steps = feet.slice(1).map((foot, i) => foot[0] - feet[i][0]);
  for (const step of steps) expect(step).toBeCloseTo(-128 * (0.1 / 0.62), 1);
  for (const [, y] of feet) expect(y).toBeCloseTo(490, 1);
});

it.each(LEGS)('%s ayak öne gelirken havadadır', (_, leg, options) => {
  const [, y] = poseLeg(leg, 0.8, options)[3];
  expect(y).toBeLessThan(490 - 12);
});

it.each(LEGS)('%s bacak uzayıp kısalmaz, hareket sıçramaz', (_, leg, options) => {
  let previous = poseLeg(leg, -0.01, options);
  for (let phase = 0; phase <= 1; phase += 0.01) {
    const pose = poseLeg(leg, phase, options);
    for (let i = 0; i < 3; i++) expect(distance(pose[i], pose[i + 1])).toBeCloseTo(distance(leg[i], leg[i + 1]), 5);
    pose.forEach((joint, i) => expect(distance(joint, previous[i])).toBeLessThan(9));
    previous = pose;
  }
});

function picture(legs) {
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([30, 160, 80, 255], i);
  for (const [x, bottom] of legs) {
    for (let y = 330; y <= bottom; y++) for (let k = -10; k <= 10; k++) pixels.set([150, 100, 70, 255], (y * W + x + k) * 4);
  }
  return pixels;
}

it('yeşil zemin saydam olur, hayvanın rengi kalır', () => {
  const pixels = cutOut(picture([[300, 500]]));
  expect(pixels[3]).toBe(0);
  expect([...pixels.slice((400 * W + 300) * 4, (400 * W + 300) * 4 + 4)]).toEqual([150, 100, 70, 255]);
});

it('zemin yeşil değilse hata verir', () => {
  expect(() => cutOut(new Uint8ClampedArray(W * H * 4).fill(90))).toThrow();
});

it('eklemler çizilen bacaklara oturur, bacak eksikse hata verir', () => {
  const legs = [[310, 512], [400, 508], [560, 508], [665, 512]];
  const rig = fitRig(cutOut(picture(legs)));
  expect(rig.nearFront[3]).toEqual([665, 506]);
  expect(rig.farHind[3]).toEqual([400, 502]);
  expect(rig.nearHind[1][0]).toBe(310);
  expect(() => fitRig(cutOut(picture(legs.slice(0, 3))))).toThrow('leg not found');
});
