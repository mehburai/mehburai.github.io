import { expect, it } from 'vitest';
import { MOVES } from '../../site/js/film.js';
import { readFlows, readPlan, readWheels, readyPlan } from '../../worker/src/film.js';

const plan = (lines) => readPlan(Object.entries(lines).map(([name, value]) => `${name}: ${value}`).join('\n'));

it('planı okur', () => {
  expect(plan({ BACKDROP: 'PLACE', SUBJECT: 'a red car.', MOVE: 'DRIVE', PLACE: 'a wet road', EFFECT: 'RAIN', LOOK: 'NONE' })).toEqual({
    backdrop: 'place', subject: 'a red car', move: 'drive', place: 'a wet road', effect: 'rain', look: 'none',
  });
  expect(plan({ BACKDROP: 'PLANET', SUBJECT: 'NONE', MOVE: 'NONE', PLACE: 'golden clouds', EFFECT: 'NONE', LOOK: 'RINGS' })).toMatchObject({
    backdrop: 'planet', subject: null, move: 'none', look: 'rings',
  });
});

it('kara delik ve yıldızlar için yer çizilmez', () => {
  expect(plan({ BACKDROP: 'HOLE', SUBJECT: 'NONE', PLACE: 'deep space' })).toMatchObject({ backdrop: 'hole', subject: null, place: null, move: 'none' });
  expect(plan({ BACKDROP: 'STARS', SUBJECT: 'a rocket', MOVE: 'ROCKET' })).toMatchObject({ place: null, move: 'rocket' });
});

it.each([
  ['kara delik', 'hole'],
  ['KARA DELİĞİN videosunu yapar mısın?', 'hole'],
  ['bana büyük bir karadelik videosu yap!', 'hole'],
  ['Make a BLACK HOLE video, please', 'hole'],
  ['yıldızlar', 'stars'],
  ['Sinematik kara delik videosu', 'hole'],
  ['çizgi film tarzında kara delik', 'hole'],
])('yalnızca kara delik ya da yıldız istenirse yapay zekaya sorulmaz: %s', (prompt, backdrop) => {
  expect(readyPlan(prompt)).toMatchObject({ backdrop, subject: null, place: null, move: 'none', effect: 'none' });
});

it.each(['kara deliğe düşen astronot', 'kara delik ve kanlı bir adam', 'kara delikler savaşı', 'yıldız savaşları', 'araba', 'video yap'])(
  'başka bir şey de istenirse karar yapay zekanındır: %s',
  (prompt) => expect(readyPlan(prompt)).toBeNull(),
);

it('tanımadığı hareketi süzülme, tanımadığı efekti yok sayar; uzayda yürünmez', () => {
  expect(plan({ BACKDROP: 'PLACE', SUBJECT: 'a ghost', MOVE: 'TELEPORT', PLACE: 'a castle', EFFECT: 'LASERS' })).toMatchObject({ move: 'float', effect: 'none' });
  expect(plan({ BACKDROP: 'HOLE', SUBJECT: 'a cat', MOVE: 'WALK' })).toMatchObject({ move: 'float' });
});

it.each(['NO', '', 'Elbette!', 'BACKDROP: PLACE\nSUBJECT: a car\nMOVE: DRIVE', 'BACKDROP: MATRIX\nPLACE: a room',
  'NO\nBACKDROP: PLACE\nSUBJECT: x\nMOVE: DANCE\nPLACE: y', 'BACKDROP: HOLE\nNO', 'BACKDROP: HOLE\nBACKDROP: STARS'])('beklenmeyen cevap uygun değildir: %j', (answer) => {
  expect(readPlan(answer)).toBeNull();
});

it('modelin seçebildiği her hareketi tarayıcı oynatabilir', () => {
  for (const move of ['drive', 'fly', 'rocket', 'flap', 'swim', 'sail', 'float', 'hop', 'dance']) {
    expect(plan({ BACKDROP: 'PLACE', SUBJECT: 'x', MOVE: move, PLACE: 'y' }).move).toBe(move);
    expect(MOVES[move]).toBeDefined();
  }
});

it('tekerleklerin yerini okur, bozuk ve dev kutuları atar', () => {
  const [wheel, ...rest] = readWheels('[514, 153, 746, 300]\n[0, 0, 1000, 1000]\n[5, 5, 5, 5]');
  expect(rest).toEqual([]);
  expect(wheel[0]).toBeCloseTo(0.2265);
  expect(wheel[1]).toBeCloseTo(0.63);
  expect(wheel[2]).toBeCloseTo(0.06, 2);
  expect(readWheels('NONE')).toEqual([]);
});

it('akan yerleri okur, tanımadıklarını atar', () => {
  expect(readFlows('water down [195, 475, 770, 705]\nsmoke UP [0, 340, 500, 1200]\ntree left [0, 0, 500, 500]\nlava down')).toEqual([
    { kind: 'water', toward: 'down', box: [0.195, 0.475, 0.77, 0.705] },
    { kind: 'smoke', toward: 'up', box: [0, 0.34, 0.5, 1] },
  ]);
});
