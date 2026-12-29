// Videolar: arkada bir yer ya da uzay, önünde hareket eden bir şey, en üstte yağmur gibi efektler. Nelerin
// olacağını API söyler (worker/src/film.js), resimleri de o çizer; hareketi burası yapar. Hazır video kullanılmaz.
import { closeCanvas, createProgram, createTexture, openCanvas } from './gl.js';
import { cloudNoise, createSpace } from './space.js';
import { pixelsOf } from './walk.js';

const W = 1024;
const H = 576;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const wave = (seconds, period, shift = 0) => Math.sin((seconds / period + shift) * 2 * Math.PI);

// --- Akan yerler ---

const FLOW_W = 256;
const FLOW_H = 144;
const DIRECTIONS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
// speed: saniyede resmin genişliğine göre yol. boil: ne kadar kıvrılarak aktığı.
const FLOWS = {
  water: { speed: 0.05, boil: 0.15 },
  waves: { speed: 0.022, boil: 0.7 },
  lava: { speed: 0.018, boil: 0.1 },
  fire: { speed: 0.05, boil: 0.7 },
  smoke: { speed: 0.02, boil: 0.8 },
  cloud: { speed: 0.008, boil: 0.25 },
  aurora: { speed: 0.012, boil: 1 },
};

function blur(values, width, height, radius) {
  const out = new Float32Array(values.length);
  const run = (from, to, count, length, step, jump) => {
    for (let line = 0; line < count; line++) {
      let sum = 0;
      const at = (i) => from[line * jump + clamp(i, 0, length - 1) * step];
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        to[line * jump + i * step] = sum / (2 * radius + 1);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
  };
  run(values, out, height, width, 1, width);
  run(out, values, width, height, width, 1);
  return values;
}

// Her noktanın ne yöne aktığını bulur. pixels: 256×144 resim. flows: [{ kind, toward, box: [üst, sol, alt, sağ] (0-1) }].
// Kırmızı ve yeşil: yön ve hız (128 = duruyor), mavi: akan yer mi, saydamlık: kıvrılma payı.
export function flowMap(pixels, flows) {
  const size = FLOW_W * FLOW_H;
  const grey = new Float32Array(size);
  for (let i = 0; i < size; i++) grey[i] = 0.3 * pixels[i * 4] + 0.59 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2];
  // Çizgilerin yönü: su ve lav, resimdeki izleri boyunca akar.
  const [xx, xy, yy] = [new Float32Array(size), new Float32Array(size), new Float32Array(size)];
  for (let y = 1; y < FLOW_H - 1; y++) {
    for (let x = 1; x < FLOW_W - 1; x++) {
      const i = y * FLOW_W + x;
      const [dx, dy] = [grey[i + 1] - grey[i - 1], grey[i + FLOW_W] - grey[i - FLOW_W]];
      [xx[i], xy[i], yy[i]] = [dx * dx, dx * dy, dy * dy];
    }
  }
  for (const part of [xx, xy, yy]) blur(blur(part, FLOW_W, FLOW_H, 3), FLOW_W, FLOW_H, 3);

  const sums = [0, 1, 2, 3].map(() => new Float32Array(size));
  for (const { kind, toward, box: [top, left, bottom, right] } of flows) {
    const [ax, ay] = DIRECTIONS[toward];
    const { speed, boil } = FLOWS[kind];
    const soft = ['smoke', 'cloud', 'aurora'].includes(kind) ? 0.09 : 0.035;
    for (let y = 0; y < FLOW_H; y++) {
      for (let x = 0; x < FLOW_W; x++) {
        const [px, py] = [(x + 0.5) / FLOW_W, (y + 0.5) / FLOW_H];
        // Resmin kenarına dayanan kutu orada yumuşatılmaz.
        const rim = (value, edge) => (edge < 0.02 || edge > 0.98 ? 1 : smooth(-0.01, soft, value));
        let share = rim(px - left, left) * rim(right - px, right) * rim(py - top, top) * rim(bottom - py, bottom);
        if (!share) continue;
        const i = y * FLOW_W + x;
        const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
        // Kutunun içindeki taş ve ağaç kıpırdamasın: suyun, ateşin ve gökyüzünün rengine bakılır.
        if (kind === 'lava' || kind === 'fire') share *= smooth(50, 120, r - b);
        else if (kind === 'water') share *= smooth(-14, 14, Math.max(Math.min(r, g, b) - 105, b - r));
        else if (kind === 'cloud') share *= smooth(-25, 5, b - Math.max(r * 0.8, g * 0.9));
        else if (kind === 'aurora') share *= smooth(8, 45, Math.max(r, g, b) - Math.min(r, g, b));
        const turn = 0.5 * Math.atan2(2 * xy[i], xx[i] - yy[i]) + Math.PI / 2;
        let [vx, vy] = [Math.cos(turn), Math.sin(turn)];
        if (vx * ax + vy * ay < 0) [vx, vy] = [-vx, -vy];
        const clear = Math.hypot(xx[i] - yy[i], 2 * xy[i]) / (xx[i] + yy[i] + 1);
        const follow = kind === 'water' || kind === 'lava' ? smooth(0.15, 0.6, clear) * smooth(0, 0.35, vx * ax + vy * ay) : 0;
        [vx, vy] = [ax + (vx - ax) * follow, ay + (vy - ay) * follow];
        const length = Math.hypot(vx, vy) || 1;
        // İzi belli olmayan su (durgun göl, köpük) yavaş akar; hızlı kaydırılırsa bozulur.
        const pace = kind === 'water' ? speed * (0.3 + 0.7 * follow) : speed;
        const values = [(vx / length) * pace, (vy / length) * pace, 1, boil];
        values.forEach((value, k) => (sums[k][i] += value * share));
      }
    }
  }
  const total = sums[2].slice();
  for (let i = 0; i < size; i++) {
    const over = Math.max(1, total[i]);
    for (const part of sums) part[i] /= over;
  }
  for (const part of sums) blur(part, FLOW_W, FLOW_H, 1);
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    data[i * 4] = 128 + Math.round((sums[0][i] / 0.1) * 127);
    data[i * 4 + 1] = 128 + Math.round((sums[1][i] / 0.1) * 127);
    data[i * 4 + 2] = Math.round(sums[2][i] * 255);
    data[i * 4 + 3] = Math.round(sums[3][i] * 255);
  }
  return { data, width: FLOW_W, height: FLOW_H, format: 'colour' };
}

// Resmin akan yerleri. Desen iki kopya halinde sürekli tazelenir: biri uzayıp bozulmadan öteki görünür.
const PLACE = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform sampler2D picture, flow, noise; uniform float time, share, start;
void main() {
  vec2 p = vec2(at.x * share + start, 1. - at.y);
  vec4 f = texture(flow, p);
  vec2 v = (f.xy * 255. - 128.) / 127. * .1 * vec2(1., 1.7778);
  float still = 1. - smoothstep(.02, .25, f.z);
  vec3 sum = vec3(0.);
  // Tazelenme her yerde aynı anda olursa görüntü nefes alıyormuş gibi olur; gürültü bunu dağıtır.
  float turn = time / 1.6 + textureLod(noise, p * .5, 3.).r * .8;
  for (int i = 0; i < 2; i++) {
    float age = fract(turn + float(i) * .5);
    vec2 curl = vec2(texture(noise, p * 2.2 + vec2(.1, time * .05)).r, texture(noise, p * 2.2 + vec2(.6 - time * .04, .3)).r) - .5;
    vec2 q = p - v * (age - .5) * 1.6 + curl * f.w * .02 * vec2(1., 1.7778);
    sum += texture(picture, q).rgb * (1. - abs(age * 2. - 1.));
  }
  color = vec4(mix(sum, texture(picture, p).rgb, still), 1.);
}`;

// --- Öndeki şey ---

const COLUMNS = 48;
const ROWS = 27;
const SPRITE_VERTEX = `#version 300 es
layout(location=0) in vec2 place; layout(location=1) in vec2 spot; out vec2 at;
void main() { at = spot; gl_Position = vec4(place.x * 2. - 1., 1. - place.y * 2., 0., 1.); }`;
const SPRITE = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform sampler2D picture; uniform vec3 wheels[8]; uniform float roll, water, time;
const float TALL = .5625;
void main() {
  color = texture(picture, at);
  for (int i = 0; i < 8; i++) {
    vec2 d = (at - wheels[i].xy) * vec2(1., TALL);
    float r = wheels[i].z;
    if (r <= 0. || length(d) > r) continue;
    // Dönen tekerlek: jantlar hız yüzünden bulanık görünür.
    vec4 sum = vec4(0.);
    for (int k = 0; k < 10; k++) {
      float a = -roll - float(k) * .07;
      sum += texture(picture, wheels[i].xy + mat2(cos(a), sin(a), -sin(a), cos(a)) * d / vec2(1., TALL)) / 10.;
    }
    color = mix(color, sum, smoothstep(r, r * .93, length(d)));
  }
  // Geminin suyun altında kalan kısmı görünmez.
  if (water > 0.) {
    float line = water + .006 * sin(at.x * 40. + time * 3.) + .004 * sin(at.x * 73. - time * 4.);
    float under = smoothstep(line - .012, line + .008, at.y);
    float foam = smoothstep(.022, 0., abs(at.y - line)) * color.a * (.15 + .3 * sin(at.x * 31. + time * 2.) * sin(at.x * 57. - time * 3.));
    color = mix(color * (1. - under), vec4(.8, .88, .92, 1.) * color.a, max(0., foam));
  }
}`;
const GLOW = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform float time, flame, dark; uniform sampler2D noise;
void main() {
  if (flame < .5) { color = vec4(0., 0., 0., dark * pow(max(0., 1. - length(at * 2. - 1.)), 1.4)); return; }
  // Roketin alevi: sağdan (motordan) sola doğru incelir.
  float x = 1. - at.x, y = abs(at.y - .5) * 2.;
  float n = texture(noise, vec2(x * .5 - time * 1.9, at.y * .35)).r * .6 + texture(noise, vec2(x * 1.4 - time * 3.1, at.y * .8)).r * .4;
  float width = mix(.42, .85, smoothstep(0., .5, x)) * (1. - x * .75);
  float body = smoothstep(width, width * .15, y + (n - .5) * .55 * x) * smoothstep(1., .25, x + (n - .5) * .7) * smoothstep(0., .02, x);
  vec3 hot = mix(vec3(1., .3, .05), vec3(1., .75, .35), body);
  hot = mix(hot, vec3(.9, .95, 1.), smoothstep(.45, 0., x + y * .6));
  color = vec4(hot * body * 1.35, body * .4);
}`;

// Öndekinin resimdeki sınırları (0-1).
export function boundsOf(pixels) {
  let [left, top, right, bottom] = [W, H, 0, 0];
  let count = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (pixels[(y * W + x) * 4 + 3] < 140) continue;
      count++;
      [left, right] = [Math.min(left, x), Math.max(right, x)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
    }
  }
  if (count < 1500) throw new Error('subject not found');
  return { left: left / W, top: top / H, right: (right + 1) / W, bottom: (bottom + 1) / H };
}

// Her hareketin ayarı ve biçimi. size: ekranın ne kadarını kaplar (en, boy). at: ortasının yeri; ground varsa altı oraya
// basar. scroll: yerin saniyede kayması (ekran genişliği). bend(x, y, t): resimdeki noktanın yeni yeri; x 0 arka 1 ön, y 0 üst 1 alt.
export const MOVES = {
  drive: { size: [0.52, 0.5], ground: 0.885, scroll: 0.5, place: (t) => [0.5 + 0.03 * wave(t, 7), 0.0025 * wave(t, 0.23) + 0.0015 * wave(t, 0.37)] },
  fly: { size: [0.55, 0.42], at: 0.45, scroll: 0.22, place: (t) => [0.5 + 0.05 * wave(t, 9), 0.03 * wave(t, 4.3)], tilt: (t) => 0.05 * wave(t, 4.3, 0.25) },
  rocket: { size: [0.48, 0.34], at: 0.46, scroll: 0.5, flame: true, place: (t) => [0.56 + 0.04 * wave(t, 8), 0.025 * wave(t, 3.7) + 0.002 * wave(t, 0.09)], tilt: (t) => -0.1 + 0.04 * wave(t, 5) },
  flap: {
    size: [0.42, 0.62], at: 0.46, scroll: 0.2,
    place: (t) => [0.5 + 0.03 * wave(t, 8), 0.022 * wave(t, 0.8, 0.3) + 0.03 * wave(t, 5)],
    // Kanat yukarıda çizilir; omuz çizgisinin üstünde kalanlar aşağı katlanıp geri açılır.
    bend(x, y, t) {
      // Baş (önde) kanatla birlikte bükülmez.
      const up = Math.max(0, 0.6 - y) * (1 - smooth(0.6, 0.8, x));
      const fold = 0.6 + 0.4 * wave(t, 0.8);
      return [x + up * 0.12 * (1 - fold), y + up * (1 - fold)];
    },
  },
  swim: {
    size: [0.42, 0.5], at: 0.5, scroll: 0.12, place: (t) => [0.5 + 0.05 * wave(t, 8), 0.04 * wave(t, 5.5)], tilt: (t) => 0.06 * wave(t, 5.5, 0.25),
    // Kuyruk bize doğru gelip gider: yakınken büyür, dönünce kısalır.
    bend(x, y, t) {
      const back = 1 - x;
      const swing = back ** 1.6 * wave(t, 0.75, -back * 0.55);
      const turn = 0.75 * back * wave(t, 0.75, 0.25 - back * 0.55);
      return [x + 0.4 * back * (1 - Math.cos(turn)), 0.5 + (y - 0.5) * (1 + 0.22 * swing)];
    },
  },
  sail: { size: [0.5, 0.62], ground: 0.86, scroll: 0.07, water: true, place: (t) => [0.5 + 0.03 * wave(t, 11), 0.012 * wave(t, 3.4)], tilt: (t) => 0.035 * wave(t, 4.1) },
  float: { size: [0.4, 0.55], at: 0.48, scroll: 0.03, place: (t) => [0.5 + 0.08 * wave(t, 13), 0.06 * wave(t, 8.5)], tilt: (t) => 0.22 * wave(t, 12), bend: (x, y, t) => [x + 0.02 * y * wave(t, 3, y * 0.4), y] },
  hop: {
    size: [0.45, 0.62], ground: 0.89, scroll: 0.2,
    place: (t) => [0.5, -0.12 * Math.abs(wave(t, 1.1))],
    bend: (x, y, t) => squash(x, y, 0.13 * (Math.abs(wave(t, 1.1)) - 0.45), 0.05 * wave(t, 1.1, 0.12)),
  },
  dance: {
    size: [0.45, 0.68], ground: 0.9, scroll: 0,
    place: (t) => [0.5 + 0.05 * wave(t, 2), -0.03 * Math.abs(wave(t, 1))],
    // Kollar sırayla yukarı aşağı sallanır, dizler sırayla kalkar.
    bend(x, y, t) {
      const side = Math.sign(x - 0.5);
      const arm = smooth(0.22, 0.5, Math.abs(x - 0.5)) * smooth(0.12, 0.3, y) * (1 - smooth(0.6, 0.75, y));
      const leg = smooth(0.55, 0.95, y) * Math.max(0, side * wave(t, 2)) * smooth(0, 0.08, Math.abs(x - 0.5));
      const beat = 0.5 + 0.5 * wave(t, 1, side * 0.25);
      const lift = 0.26 * arm * beat * smooth(0.15, 0.6, y) + 0.09 * leg;
      return squash(x + side * 0.05 * arm * beat, y - lift, 0.08 * (Math.abs(wave(t, 1)) - 0.5), 0.1 * wave(t, 2, (1 - y) * -0.18));
    },
  },
};
// Ayaklar yerde kalır; gövde uzar ya da basıklaşır, yana eğilir.
const squash = (x, y, stretch, lean) => [0.5 + (x - 0.5) * (1 - stretch * 0.7) + lean * (1 - y), 1 - (1 - y) * (1 + stretch)];

// Düz renkli zemini saydam yapar. Zemin yeşildir; yeşil şeyler mavi zeminde çizilir, o zaman iki rengin yeri
// değiştirilip aynı iş yapılır. Koyu ya da parlak olmasına değil, rengin ne kadar saf olduğuna bakılır: yerdeki
// gölge silinir, parlak metale vuran yeşil yansıma silinmez.
export function cutSubject(pixels) {
  const corner = (30 * W + 30) * 4;
  const [key, other] = pixels[corner + 2] > pixels[corner + 1] ? [2, 1] : [1, 2];
  const purity = (i) => (pixels[i + key] - Math.max(pixels[i], pixels[i + other])) / Math.max(pixels[i + key], 45);
  const full = purity(corner);
  if (full < 0.2) throw new Error('no plain background');
  const back = [...pixels.slice(corner, corner + 3)];
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = 1 - smooth(full * 0.35, full * 0.85, purity(i));
    // Kenar pikselinde iki renk karışıktır; zeminin payı çıkarılır.
    if (alpha > 0.05 && alpha < 1) for (let c = 0; c < 3; c++) pixels[i + c] = (pixels[i + c] - (1 - alpha) * back[c]) / alpha;
    pixels[i + key] = Math.min(pixels[i + key], Math.max(pixels[i], pixels[i + other]) * 1.04);
    pixels[i + 3] = 255 * smooth(0.1, 0.9, alpha);
  }
  return pixels;
}

function createSubject(gl, image, { backdrop, move, wheels = [], flip }, noise) {
  const pixels = cutSubject(pixelsOf(image, flip));
  const { left, top, right, bottom } = boundsOf(pixels);
  const tail = [];
  for (let y = 0; y < H; y++) for (let x = Math.floor(left * W); x < left * W + 14; x++) if (pixels[(y * W + x) * 4 + 3] > 140) tail.push(y / H);
  const nozzle = tail.reduce((sum, y) => sum + y, 0) / (tail.length || 1);
  // Saydam kenarlarda yeşil iz kalmasın diye renk saydamlıkla çarpılır.
  for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) pixels[i + c] = (pixels[i + c] * pixels[i + 3]) / 255;
  const picture = createTexture(gl, { data: new Uint8Array(pixels.buffer), width: W, height: H, format: 'colour' });
  const paint = createProgram(gl, SPRITE, SPRITE_VERTEX);
  const glow = createProgram(gl, GLOW, SPRITE_VERTEX);

  // Kara deliğin ve gezegenin önünde her şey küçük kalır, köşede durur ki arkası görünsün.
  const small = ['hole', 'planet', 'galaxy'].includes(backdrop);
  const action = small ? { ...MOVES[MOVES[move].ground ? 'float' : move] } : MOVES[move];
  const [wide, tall] = [right - left, bottom - top];
  const scale = Math.min(action.size[0] / wide, action.size[1] / tall) * (small ? 0.45 : 1);
  const [width, height] = [wide * scale, tall * scale];
  const middle = action.ground ? action.ground - height / 2 + (action.water ? height * 0.12 : 0) : action.at;
  const discs = new Array(24).fill(0);
  wheels.slice(0, 8).forEach((wheel, i) => wheel.forEach((value, k) => (discs[i * 3 + k] = flip && k === 0 ? 1 - value : value)));
  const radius = Math.max(0.02, (wheels[0]?.[2] ?? 0.05) * scale);

  const mesh = createMesh(gl);
  const box = createMesh(gl);
  const triangles = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const i = row * (COLUMNS + 1) + column;
      triangles.push(i, i + 1, i + COLUMNS + 1, i + 1, i + COLUMNS + 2, i + COLUMNS + 1);
    }
  }
  const quad = (points) => box.fill([points[0], 0, 0, points[1], 1, 0, points[2], 0, 1, points[3], 1, 1].flat(), [0, 1, 2, 1, 3, 2]);
  // Biraz pay: uçları yumuşak kenarlar kesilmesin.
  const [padX, padY] = [Math.min(0.03, left, 1 - right) / wide, Math.min(0.04, top, 1 - bottom) / tall];

  return (t) => {
    const [across, shift] = action.place(t);
    const cx = across - (small ? 0.25 : 0);
    const cy = middle + shift + (small ? 0.28 : 0);
    const angle = action.tilt?.(t) ?? 0;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // Resmin içindeki noktayı (0-1) ekrana taşır; en ile boy farklı ölçektedir.
    const toScreen = (x, y) => {
      const [dx, dy] = [(x - 0.5) * width, (y - 0.5) * height * (9 / 16)];
      return [cx + dx * cos - dy * sin, cy + (dx * sin + dy * cos) * (16 / 9)];
    };
    if (action.ground && !action.water) {
      const lifted = clamp(-shift / 0.12);
      const half = [width * (0.56 - 0.12 * lifted), 0.045];
      quad([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [cx + x * half[0], action.ground + 0.002 + y * half[1]]));
      glow({ flame: 0, dark: 0.75 - 0.4 * lifted, time: t, noise }, { mesh: box });
    }
    if (action.flame) {
      const y = (nozzle - top) / tall;
      // Alev roketin yaklaşık üçte ikisi uzunluğunda, gövdenin biraz içinden başlar.
      const half = ((0.62 * width) / height) * 0.42;
      quad([[-0.64, y - half], [0.03, y - half], [-0.64, y + half], [0.03, y + half]].map(([x, v]) => toScreen(x, v)));
      glow({ flame: 1, dark: 0, time: t, noise }, { mesh: box });
    }
    const points = [];
    for (let row = 0; row <= ROWS; row++) {
      for (let column = 0; column <= COLUMNS; column++) {
        const x = -padX + (column / COLUMNS) * (1 + 2 * padX);
        const y = -padY + (row / ROWS) * (1 + 2 * padY);
        points.push(...toScreen(...(action.bend?.(x, y, t) ?? [x, y])), left + x * wide, top + y * tall);
      }
    }
    mesh.fill(points, triangles);
    paint({ picture, wheels: { list: discs }, roll: (action.scroll * t) / radius, water: action.water ? top + tall * 0.86 : 0, time: t }, { mesh });
  };
}

function createMesh(gl) {
  const array = gl.createVertexArray();
  const [corners, order] = [gl.createBuffer(), gl.createBuffer()];
  let count = 0;
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 16, i * 8);
  }
  return {
    array,
    // Her köşe: ekrandaki yeri (x, y) ve resimdeki yeri (x, y).
    fill(points, triangles) {
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.DYNAMIC_DRAW);
      count = triangles.length;
    },
    draw: () => gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0),
  };
}

// --- Efektler ---

const EFFECT_HEAD = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform float time, wind;
vec2 p() { return vec2(at.x * 1.7778, 1. - at.y); }
vec3 dice(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// Kayan ızgara: her gözde bir tane. speed: ekran boyu/saniye. d: tanenin ortasına uzaklık (gözün boyuna göre).
vec3 cell(float size, vec2 speed, float seed, out vec2 d) {
  vec2 q = p() * size - speed * time * size; vec2 c = floor(q); vec3 r = dice(c + seed);
  d = q - c - .5 - (r.xy - .5) * .55; return r;
}`;
const EFFECTS = {
  rain: `void main() { float sum = 0.; for (int i = 0; i < 4; i++) { float z = float(i), size = 5. + z * 3.; vec2 q = p(); q.x += q.y * (.1 + wind); q *= vec2(size * 5., size * .55);
    q.x += dice(vec2(z, 3.)).x * 9.; float column = floor(q.x); q.y += dice(vec2(column, z)).y * 20. - time * (9. + z * 1.5) * .55 * (1. + .2 * dice(vec2(column, z)).x) * 2.2;
    vec3 r = dice(vec2(column, floor(q.y)) + z * 17.); vec2 f = fract(q) - .5; sum += step(.45, r.z) * (1. - smoothstep(0., .09, abs(f.x + (r.x - .5) * .7))) * (1. - smoothstep(0., .5, abs(f.y))) * (.5 - z * .09); }
    float a = min(.7, sum); color = vec4(vec3(.78, .86, .95) * a, a * .8); }`,
  snow: `void main() { float sum = 0.; for (int i = 0; i < 6; i++) { float z = float(i); vec2 d; vec3 r = cell(4. + z * 3., vec2(.03 * sin(time * .3 + z) + wind, .2 - z * .018), z * 31., d);
    d.x += .18 * sin(time * (1. + r.x) + r.y * 6.3); sum += smoothstep(.13 + .07 * r.z, .02, length(d)) * (.95 - z * .1); } float a = min(1., sum); color = vec4(vec3(a), a); }`,
  embers: `void main() { vec3 sum = vec3(0.); for (int i = 0; i < 4; i++) { float z = float(i); vec2 d; vec3 r = cell(4. + z * 3., vec2(.04 * sin(time * .4 + z), -.16 - .04 * z), z * 47., d);
    d.x += .22 * sin(time * (1.3 + r.x) + r.y * 6.3); float g = exp(-dot(d, d) * 520.) + .15 * exp(-dot(d, d) * 60.); sum += step(.62, r.z) * g * (.6 + .4 * sin(time * 7. * r.x + r.y * 6.)) * mix(vec3(1., .3, .05), vec3(1., .7, .25), r.x); }
    color = vec4(sum * 1.2 * smoothstep(.05, .75, 1. - at.y), 0.); }`,
  bubbles: `void main() { vec4 sum = vec4(0.); for (int i = 0; i < 4; i++) { float z = float(i); vec2 d; vec3 r = cell(3.5 + z * 2.5, vec2(0., -.12 - .03 * z), z * 13., d);
    d.x += .12 * sin(time * 1.6 + r.y * 6.3); float w = .09 + .1 * r.z, l = length(d); if (r.x < .45) continue; float ring = smoothstep(w, w * .85, l) * (.12 + .75 * smoothstep(w * .55, w, l)); ring += exp(-dot(d + w * .4, d + w * .4) * 900. / (w * 12.)) * .8;
    sum += vec4(vec3(.8, .95, 1.), .5) * ring * (.8 - z * .12); } color = sum; }`,
  leaves: `void main() { vec4 sum = vec4(0.); for (int i = 0; i < 4; i++) { float z = float(i); vec2 d; vec3 r = cell(3.2 + z * 1.8, vec2(-.08 - wind, .13 + .02 * z), z * 23., d); if (r.z < .4) continue;
    d.x += .2 * sin(time * 1.1 + r.y * 6.3); float a = time * (1. + r.x) + r.y * 6.3; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; d.y /= .35 + .65 * abs(cos(a * .7)); d.x *= .55;
    float leaf = smoothstep(.075, .06, length(d) + .5 * abs(d.y) * step(0., d.x)); vec3 c = mix(vec3(.85, .3, .08), vec3(.95, .7, .15), r.x) * (.7 + .3 * cos(a)); sum = mix(sum, vec4(c, 1.), leaf * .95); } color = sum; }`,
  motes: `void main() { vec3 sum = vec3(0.); for (int i = 0; i < 4; i++) { float z = float(i); vec2 d; vec3 r = cell(4. + z * 3., vec2(.02, -.015), z * 71., d); d += .2 * vec2(sin(time * .5 + r.x * 6.3), cos(time * .4 + r.y * 6.3));
    sum += exp(-dot(d, d) * 180.) * (.35 + .35 * sin(time * (.6 + r.z) + r.x * 6.3)) * vec3(1., .92, .7); } color = vec4(sum * .7, 0.); }`,
  meteors: `void main() { vec3 sum = vec3(0.); for (int i = 0; i < 5; i++) { float z = float(i), t = time / (2.6 + z * .7) + z * .37, age = fract(t); vec3 r = dice(vec2(floor(t), z * 7.));
    vec2 way = normalize(vec2(-.86, .42 + .2 * r.z)), head = vec2(.5 + r.x * 1.5, -.15 + r.y * .45) + way * age * 1.9, q = p() - head; float along = dot(q, -way), side = abs(dot(q, vec2(way.y, -way.x)));
    float tail = smoothstep(.42, 0., along) * step(0., along); sum += (tail * exp(-side * side * 90000. / (1. + along * 6.)) + exp(-dot(q, q) * 9000.) * 1.6) * vec3(.85, .93, 1.) * smoothstep(1., .7, age); } color = vec4(sum, 0.); }`,
  fireworks: `void main() { vec3 sum = vec3(0.); for (int i = 0; i < 5; i++) { float z = float(i), t = time / 2.6 + z * .2, age = fract(t) * 2.6; vec3 r = dice(vec2(floor(t), z * 9. + 1.));
    vec2 centre = vec2(.25 + r.x * 1.3, .16 + r.y * .26); vec3 tint = .5 + .5 * cos(6.283 * (r.z + vec3(0., .33, .67)));
    if (age < .7) { float up = age / .7; vec2 q = p() - vec2(centre.x, mix(1.05, centre.y, 1. - (1. - up) * (1. - up))); sum += exp(-q.x * q.x * 90000.) * smoothstep(.12, 0., q.y) * step(0., q.y) * vec3(1., .8, .5) * (1.2 - up); continue; }
    // Kıvılcımlar iki halka halinde açılır, yavaşlar, aşağı süzülür; her biri arkasında iz bırakır.
    float life = age - .7, open = 1. - exp(-life * 2.6), fade = smoothstep(1.9, .5, life); vec2 q = p() - centre - vec2(0., life * life * .035); float l = length(q), a = atan(q.y, q.x) / 6.28318;
    for (int k = 0; k < 4; k++) { float n = 22. + float(k) * 9., s = a * n + float(k) * .37, id = floor(s); vec3 g = dice(vec2(mod(id, n), z * 5. + float(k) + floor(t) * 3.));
      float reach = open * (.13 + .062 * float(k)) * (.85 + .3 * g.x), side = (fract(s) - .5 + (g.y - .5) * .5) / n * 6.28318 * l, back = reach - l;
      float streak = exp(-side * side * 260000.) * smoothstep(reach * .75 * exp(-life * .9) + .004, 0., back) * step(0., back); float head = exp(-(side * side + back * back) * 60000.) * 1.5;
      sum += (streak * .75 + head) * mix(tint, vec3(1., .95, .85), .25 + .5 * head) * fade * (.6 + .4 * sin(time * 26. * g.z + g.x * 6.) * smoothstep(.5, 1.2, life)); }
    sum += tint * exp(-l * l * 22.) * .4 * exp(-life * 5.); } color = vec4(sum, 0.); }`,
  lightning: `void main() { vec3 sum = vec3(0.); float t = time / 3.1, age = fract(t) * 3.1; vec3 r = dice(vec2(floor(t), 5.)); float flash = age < .55 ? exp(-age * 7.) * (.55 + .45 * step(.5, fract(age * 9.))) : 0.;
    if (flash > 0.) { vec2 q = p(); float x = .4 + r.x, step_ = 0., width = .5; for (int i = 0; i < 6; i++) { float f = exp2(float(i)); float a = q.y * 3. * f; float n = mix(dice(vec2(floor(a), f + floor(t))).x, dice(vec2(floor(a) + 1., f + floor(t))).x, fract(a)) - .5; step_ += n * .28 / f; }
      float d = abs(q.x - x - step_); float end = smoothstep(.75, .6, q.y); sum = vec3(.75, .82, 1.) * flash * ((exp(-d * 420.) * 1.6 + exp(-d * 34.) * .5) * end + .28); } color = vec4(sum, 0.); }`,
};
// Şimşek çakan havada yağmur da yağar.
const LAYERS = { storm: ['lightning', 'rain'] };
// Uzaktakiler öndeki şeyin arkasında kalır.
const FAR = ['meteors', 'fireworks', 'lightning'];

// --- Film ---

// Tuvale filmi çizen { draw(saniye), dispose() } döner. film: API'nin planı (worker/src/film.js). pictures: { subject, place }
// (ImageBitmap). Tarayıcı çizemezse ya da öndeki şey ayırt edilemezse hata verir.
// steady: dosya hazırlanıyor; yavaş cihazda da kalite düşürülmez.
export function createFilm(canvas, film, { subject, place, steady = false }) {
  const gl = openCanvas(canvas);
  const noise = createTexture(gl, cloudNoise(), { wrapX: 'REPEAT', wrapY: 'REPEAT' });
  const back = film.backdrop === 'place' ? createPlace(gl, film, place, noise) : createSpace(gl, { kind: film.backdrop, look: film.look, picture: place });
  const front = subject && createSubject(gl, subject, film, noise);
  const effects = (LAYERS[film.effect] ?? [film.effect]).filter((name) => EFFECTS[name]).map((name) => ({ far: FAR.includes(name), paint: createProgram(gl, `${EFFECT_HEAD}\n${EFFECTS[name]}`) }));
  const wind = film.effect !== 'none' && subject ? MOVES[film.move].scroll * 0.35 : 0;

  // Yavaş ekran kartında uzay daha az noktayla çizilir; hareket akıcı kalsın.
  let quality = 1;
  let last = 0;
  let slow = 0;
  return {
    draw(seconds) {
      const now = performance.now();
      const gap = now - last;
      last = now;
      // Çok yavaş cihazda birkaç kare yeter; uzun ara, durdurulmuş videodur.
      const weight = gap > 150 ? 0.3 : 0.1;
      if (gap < 3000) slow = slow * (1 - weight) + (gap > 45 ? weight : 0);
      if (!steady && slow > 0.6 && quality > 0.3) [quality, slow] = [quality * 0.7, 0];
      gl.disable(gl.BLEND);
      back(seconds, quality);
      gl.enable(gl.BLEND);
      for (const { far, paint } of effects) if (far) paint({ time: seconds, wind });
      front?.(seconds);
      for (const { far, paint } of effects) if (!far) paint({ time: seconds, wind });
    },
    dispose: () => closeCanvas(gl),
  };
}

function createPlace(gl, { move, flows = [] }, image, noise) {
  const picture = createTexture(gl, image, { wrapX: 'MIRRORED_REPEAT' });
  const paint = createProgram(gl, PLACE);
  const small = Object.assign(document.createElement('canvas'), { width: FLOW_W, height: FLOW_H });
  const context = small.getContext('2d');
  context.drawImage(image, 0, 0, FLOW_W, FLOW_H);
  const { data } = context.getImageData(0, 0, FLOW_W, FLOW_H);
  const flow = createTexture(gl, flowMap(data, flows));
  // Geniş resmin ekrana sığan payı; yer kaydıkça aynadaki gibi ters dönüp sürer.
  const share = Math.min(1, 16 / 9 / (image.width / image.height));
  const scroll = (MOVES[move]?.scroll ?? 0) * share;
  return (time) => paint({ picture, flow, noise, time, share, start: (1 - share) / 2 + scroll * time });
}
