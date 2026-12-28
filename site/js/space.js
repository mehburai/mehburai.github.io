// Uzay görüntüleri: kara delik, dönen gezegen ve galaksi.
import { createProgram, createTarget, createTexture } from './gl.js';

// Kara delikte uzunluk birimi olay ufkunun yarıçapıdır: ışık 1'in içine girerse bir daha çıkamaz.
const DISTANCE = 17; // Kameranın kara deliğe uzaklığı.
const TURN = 3 * Math.PI; // Işığın deliğin çevresinde izlendiği en büyük açı.
const WIDEST = 1.1; // Kameranın gördüğü en büyük açı (radyan).
const COLUMNS = 512;
const ROWS = 256;
// Bu açıdan (radyan) daha merkeze bakan ışık deliğe düşer.
export const EDGE = Math.asin((1.5 * Math.sqrt(3) * Math.sqrt(1 - 1 / DISTANCE)) / DISTANCE);

// Kameradan verilen açıyla çıkan ışığın yolu. Genel görelilikte ışığın yolu u'' = 1,5u² - u denklemine uyar;
// u = 1/uzaklık, değişken de deliğin çevresinde dönülen açıdır. { path: her adımda u, end: kaçtığı açı ya da 0 } döner.
export function lightPath(angle, rows = ROWS) {
  const path = new Float32Array(rows);
  const start = 1 / DISTANCE;
  const aim = Math.max(1e-4, angle);
  const b = (DISTANCE * Math.sin(aim)) / Math.sqrt(1 - start);
  let u = start;
  let speed = Math.sqrt(Math.max(0, 1 / b ** 2 - u * u * (1 - u))) * (aim > Math.PI / 2 ? -1 : 1);
  const parts = 8;
  const h = TURN / (rows - 1) / parts;
  const pull = (value) => 1.5 * value * value - value;
  path[0] = u;
  for (let row = 1; row < rows; row++) {
    for (let part = 0; part < parts; part++) {
      const before = u;
      // Runge-Kutta: yolu küçük adımlarla, her adımda dört kez bakarak ilerletir.
      const [a1, b1] = [speed, pull(u)];
      const [a2, b2] = [speed + (h / 2) * b1, pull(u + (h / 2) * a1)];
      const [a3, b3] = [speed + (h / 2) * b2, pull(u + (h / 2) * a2)];
      const [a4, b4] = [speed + h * b3, pull(u + h * a3)];
      u += (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
      speed += (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
      if (u >= 1) return { path: path.fill(1, row), end: 0 };
      if (u <= 0) return { path, end: (row - 1 + (part + before / (before - u)) / parts) * (TURN / (rows - 1)) };
    }
    path[row] = u;
  }
  return { path, end: TURN };
}

// Bütün açıların yolları tek tabloda durur; her karede yeniden hesaplanmaz. Sütunlar kenarın yanında sıklaşır.
function orbitTable() {
  const data = new Float32Array(COLUMNS * ROWS * 2);
  for (let column = 0; column < COLUMNS; column++) {
    const side = ((column + 0.5) / COLUMNS) * 2 - 1;
    const { path, end } = lightPath(EDGE + Math.sign(side) * side * side * (side < 0 ? EDGE : WIDEST - EDGE));
    for (let row = 0; row < ROWS; row++) data.set([path[row], end], (row * COLUMNS + column) * 2);
  }
  return { data, width: COLUMNS, height: ROWS, format: 'orbit' };
}

// Kenarları birbirine uyan bulutumsu desen.
export function cloudNoise(size = 256) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sum = new Float32Array(size * size);
  let share = 0.5;
  for (let cells = 8; cells <= size / 2; cells *= 2, share *= 0.55) {
    const grid = Array.from({ length: cells * cells }, random);
    const soft = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      const [row, ty] = [Math.floor((y / size) * cells), soft(((y / size) * cells) % 1)];
      const below = (row + 1) % cells;
      for (let x = 0; x < size; x++) {
        const [column, tx] = [Math.floor((x / size) * cells), soft(((x / size) * cells) % 1)];
        const next = (column + 1) % cells;
        const top = grid[row * cells + column] * (1 - tx) + grid[row * cells + next] * tx;
        const bottom = grid[below * cells + column] * (1 - tx) + grid[below * cells + next] * tx;
        sum[y * size + x] += share * (top * (1 - ty) + bottom * ty);
      }
    }
  }
  let [low, high] = [Infinity, -Infinity];
  for (const value of sum) [low, high] = [Math.min(low, value), Math.max(high, value)];
  return { data: Uint8Array.from(sum, (value) => (255 * (value - low)) / (high - low)), width: size, height: size, format: 'grey' };
}

const HEAD = `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
uniform float time, wide; uniform vec3 eye; uniform mat3 view; uniform sampler2D noise, picture;
const float PI = 3.14159265;
vec3 look() { return normalize(view * vec3((at.x * 2. - 1.) * wide, (at.y * 2. - 1.) * wide * .5625, 1.)); }
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloud(vec3 p) { return (textureLod(noise, p.xy, 0.).r + textureLod(noise, p.yz + .37, 0.).r + textureLod(noise, p.zx + .71, 0.).r) / 3.; }
// Yıldızlar: uzay küplere bölünür, her küpte en çok bir yıldız vardır. blur: bir pikselin kapladığı açı.
vec3 stars(vec3 dir, float blur) {
  vec3 sum = vec3(0.);
  for (int layer = 0; layer < 3; layer++) {
    float size = 24. + 26. * float(layer);
    vec3 p = dir * size, cell = floor(p);
    float luck = hash(cell + float(layer) * 57.);
    if (luck < .8) continue;
    vec3 centre = cell + .3 + .4 * vec3(hash(cell + 11.), hash(cell + 23.), hash(cell + 37.));
    float width = max(.035, blur * size * .9);
    float glow = exp(-dot(p - centre, p - centre) / (width * width)) * min(1., .0025 / (width * width));
    float power = pow((luck - .8) * 5., 5.) * 5. + .25;
    sum += glow * power * mix(vec3(1., .72, .48), vec3(.62, .78, 1.), hash(cell + 5.));
  }
  float band = exp(-pow(dot(dir, normalize(vec3(.35, .9, .25))) * 3.2, 2.));
  float dust = cloud(dir * .55);
  sum += band * pow(dust, 3.) * vec3(.13, .11, .17) + pow(cloud(dir * .3 + 3.), 5.) * vec3(.05, .09, .2);
  return sum;
}
// Parlaklık 0-1 arasına sıkıştırılıp saklanır, son adımda geri açılır.
vec4 pack(vec3 light) { return vec4(sqrt(light / (1. + light)), 1.); }
`;

const HOLE = `${HEAD}
uniform sampler2D orbit; uniform float edge, widest, distance;
const float INNER = 2.6, OUTER = 11.5;
vec2 path(float angle, float turn) {
  float side = angle < edge ? -sqrt((edge - angle) / edge) : sqrt((angle - edge) / (widest - edge));
  return texture(orbit, vec2(side * .5 + .5, turn / (3. * PI) * (255. / 256.) + .5 / 256.)).rg;
}
// Sıcak halkanın bir noktası. İçteki gaz dıştakinden hızlı döner; desen bu yüzden iki kopya olarak
// sürekli tazelenir, yoksa zamanla sarmal bir çizgiye dönüşürdü. spin: ışığın dönüş yönüyle ilgili pay.
vec4 disc(vec3 p, float r, float spin) {
  float angle = atan(p.z, p.x) / (2. * PI), rate = sqrt(.5 / (r * r * r));
  float gas = 0.;
  for (int i = 0; i < 2; i++) {
    float turn = time / 9. + float(i) * .5, age = fract(turn);
    float shift = angle + rate * (age - .5) * 9. * 7. / (2. * PI), seed = floor(turn) * .37 + float(i) * .19;
    float streak = textureLod(noise, vec2(shift * 2. + seed, r * .55 + seed), 0.).r * .55
                 + textureLod(noise, vec2(shift * 5. - seed, r * 1.7), 0.).r * .45;
    gas += (1. - abs(age * 2. - 1.)) * streak;
  }
  float body = smoothstep(INNER, INNER + .5, r) * (1. - smoothstep(OUTER * .45, OUTER, r));
  float dense = body * smoothstep(.22, .75, gas);
  // Bize doğru gelen gaz parlak, uzaklaşan sönük görünür (Doppler etkisi); delikten çıkan ışık da zayıflar.
  float shift = sqrt(1. - 1.5 / r) / (1. + rate * spin);
  float heat = pow(INNER / r, .75) * mix(1., shift, .85) * 1.35;
  vec3 tint = mix(vec3(1., .2, .03), vec3(1., .55, .2), smoothstep(.2, .6, heat));
  tint = mix(tint, vec3(1., .88, .72), smoothstep(.55, 1.25, heat));
  return vec4(tint * heat * heat * heat * (1. + 5.5 * gas * gas) * dense, clamp(body * .5 + dense * .9, 0., .985));
}
void main() {
  vec3 ray = look(), out_ = normalize(eye);
  float angle = acos(clamp(dot(ray, -out_), -1., 1.));
  vec3 side = normalize(ray - out_ * dot(ray, out_));
  float b = distance * sin(angle) / sqrt(1. - 1. / distance);
  float spin = b * dot(cross(out_, side), vec3(0., 1., 0.));
  float end = path(angle, 0.).g;
  if (angle < edge) end = 100.;
  // Işık halkanın düzlemini yarım turda bir keser: önden, arkadan ve alttan görünen parçalar buradan gelir.
  float first = atan(-out_.y, side.y);
  if (first < 0.) first += PI;
  vec3 light = vec3(0.); float open = 1.;
  for (int i = 0; i < 3; i++) {
    float turn = first + float(i) * PI;
    if (turn > min(end, 3. * PI)) break;
    float r = 1. / max(path(angle, turn).r, 1e-3);
    if (r < INNER || r > OUTER) continue;
    vec4 gas = disc((cos(turn) * out_ + sin(turn) * side) * r, r, spin);
    light += gas.rgb * open; open *= 1. - gas.a;
  }
  if (angle >= edge) {
    vec3 far = cos(end) * out_ + sin(end) * side;
    // Deliğin kenarında gökyüzü çok sıkışır; oradaki yıldızlar titremesin diye soluklaştırılır.
    float blur = length(fwidth(ray)) * max(1., .02 / max(1e-4, angle - edge));
    light += stars(far, blur) * open;
  }
  color = pack(light);
}`;

// Gezegen: çizilen harita bir küreye sarılır. ring: halkası var mı, glow: Güneş gibi kendisi mi parlıyor.
const PLANET = `${HEAD}
uniform float ring, glow;
const vec3 SUN = vec3(-.62, .38, .69);
vec3 map(vec2 p) {
  // Haritanın sağ ve sol kenarı birbirine karıştırılır ki küre dönünce ek yeri görünmesin.
  vec2 dx = dFdx(p), dy = dFdy(p); if (abs(dx.x) > .5) dx.x = 0.; if (abs(dy.x) > .5) dy.x = 0.;
  float x = fract(p.x) * .92;
  vec3 c = textureGrad(picture, vec2(x + .08, p.y), dx, dy).rgb;
  vec3 start = textureGrad(picture, vec2(max(0., x - .84), p.y), dx, dy).rgb;
  c = mix(c, start, smoothstep(.84, .92, x));
  return c * c;
}
void main() {
  vec3 ray = look(), sun = normalize(view * vec3(SUN.x, SUN.y, -SUN.z));
  float near = -dot(eye, ray), gap = length(eye + ray * near), edge = fwidth(gap);
  vec3 light = stars(ray, length(fwidth(ray))) * smoothstep(1., 1.03, gap);
  float hit = near - sqrt(max(0., 1. - gap * gap));
  float disc = 1. - smoothstep(1. - edge, 1. + edge, gap);
  if (disc > 0.) {
    vec3 n = normalize(eye + ray * hit);
    vec2 place = vec2(atan(n.x, n.z) / (2. * PI) + time * -.022, .5 - asin(clamp(n.y, -1., 1.)) / PI);
    if (glow > .5) {
      // Yüzey yerinde durmaz, kaynar.
      vec2 boil = vec2(cloud(n * .8 + time * .02), cloud(n * .8 + 5. - time * .02)) - .5;
      vec3 c = map(place + boil * .05);
      light = mix(light, (c * 2.6 + vec3(.5, .16, .03)) * (.55 + .75 * cloud(n * 1.7 + time * .03)) * (.5 + .8 * dot(n, -ray)), disc);
    } else {
      float day = smoothstep(-.12, .9, dot(n, sun)) * 1.5;
      vec3 c = map(place) * (day + .012);
      float air = pow(1. - max(0., dot(n, -ray)), 3.);
      light = mix(light, c + air * day * vec3(.16, .3, .55) * .8, disc);
    }
  }
  float halo = exp(-max(0., gap - 1.) * (glow > .5 ? 5. : 26.)) * (1. - disc) * step(0., near);
  if (glow > .5) {
    float flame = cloud(normalize(eye + ray * near) * .9 + vec3(0., 0., time * .02));
    light += halo * vec3(1., .42, .1) * (.35 + 2.2 * flame * flame);
  } else light += halo * vec3(.2, .4, .8) * .5 * smoothstep(-.4, .8, dot(normalize(eye + ray * near), sun));
  if (ring > .5) {
    vec3 axis = normalize(vec3(.1, 1., .16));
    float far = -dot(eye, axis) / dot(ray, axis);
    vec3 p = eye + ray * far;
    float r = length(p);
    if (far > 0. && r > 1.25 && r < 2.3 && (far < hit || gap > 1.)) {
      float bands = textureLod(noise, vec2(r * 1.3, .3), 0.).r * .7 + textureLod(noise, vec2(r * 5., .6), 0.).r * .3;
      float dense = smoothstep(1.25, 1.35, r) * (1. - smoothstep(2.15, 2.3, r)) * smoothstep(.2, .6, bands) * (1. - .85 * smoothstep(.03, .0, abs(r - 1.95)));
      // Gezegenin gölgesi halkanın arkasına düşer.
      float shade = dot(p, sun) < 0. ? smoothstep(.95, 1.08, length(p - sun * dot(p, sun))) : 1.;
      float grain = .8 + .4 * textureLod(noise, vec2(atan(p.x, p.z) * 1.2 + time * .05, r * 3.), 0.).r;
      light = mix(light, vec3(.8, .66, .46) * (.35 + .7 * bands) * grain * (.04 + shade), dense * .9);
    }
  }
  color = pack(light);
}`;

// Galaksi: tam üstten çizilmiş resim uzayda eğik duran bir düzleme serilir ve döner.
const GALAXY = `${HEAD}
void main() {
  vec3 ray = look();
  vec3 light = stars(ray, length(fwidth(ray)));
  // Üst üste birkaç ince kat, ortası şişkin bir hacim izlenimi verir.
  for (int i = -2; i <= 2; i++) {
    float height = float(i) * .022, far = (height - eye.y) / ray.y;
    if (far < 0.) continue;
    vec3 p = eye + ray * far;
    float r = length(p.xz), turn = time * -.09;
    if (r > 1.) continue;
    vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz;
    // Ortadaki kat keskin, ötekiler bulanıktır; yoksa her yıldız beş kez görünür.
    vec3 c = i == 0 ? texture(picture, q * .5 + .5).rgb : textureLod(picture, q * .5 + .5, 3.5).rgb;
    c = pow(c, vec3(2.4));
    light += c * (i == 0 ? .75 : .05 + .1 * exp(-r * r * 14.)) * (1. - smoothstep(.72, 1., r)) * (1. - .45 * exp(-r * r * 12.));
  }
  color = pack(light);
}`;

// Yalnızca yıldızlar: önünden roket ya da astronot geçer.
const STARS = `${HEAD}
void main() { vec3 ray = look(); color = pack(stars(ray, length(fwidth(ray))) * 1.6); }`;

// Ortak son adım: parlak yerlerin çevresine ışıma ekler ve renkleri ekrana hazırlar.
const FINISH = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform sampler2D picture; uniform float bloom, time;
vec3 light(float level) { vec3 c = textureLod(picture, at, level).rgb; c *= c; return c / max(1. - c, .004); }
void main() {
  vec3 sum = light(0.) + bloom * (light(3.) * .1 + light(4.) * .1 + light(5.) * .09 + light(6.) * .07);
  sum = sum * (2.51 * sum + .03) / (sum * (2.43 * sum + .59) + .14);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(pow(clamp(sum, 0., 1.), vec3(1. / 2.2)) + grain / 255., 1.);
}`;

// Noktaya bakan kamera: sağ, yukarı ve ileri yönleri.
export function lookAt([x, y, z], roll = 0) {
  const size = Math.hypot(x, y, z);
  const ahead = [-x / size, -y / size, -z / size];
  const flat = Math.hypot(ahead[0], ahead[2]);
  const right = [-ahead[2] / flat, 0, ahead[0] / flat];
  const up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  return [...right.map((value, i) => cos * value + sin * up[i]), ...up.map((value, i) => cos * value - sin * right[i]), ...ahead];
}
const around = (distance, turn, height) => [distance * Math.cos(height) * Math.sin(turn), distance * Math.sin(height), distance * Math.cos(height) * Math.cos(turn)];

const KINDS = {
  hole: { shader: HOLE, wide: 0.82, eye: (t) => around(DISTANCE, t * 0.05, 0.13 + 0.09 * Math.sin(t * 0.17)), roll: (t) => 0.16 + 0.04 * Math.sin(t * 0.11) },
  planet: { shader: PLANET, wide: 0.62, eye: (t) => around(3.6, 0.5 + t * 0.012, 0.16 + 0.05 * Math.sin(t * 0.13)), roll: () => 0.1 },
  ringed: { shader: PLANET, wide: 0.62, eye: (t) => around(5.4, 0.5 + t * 0.012, 0.24 + 0.08 * Math.sin(t * 0.13)), roll: () => 0.2 },
  galaxy: { shader: GALAXY, wide: 0.62, eye: (t) => around(1.9, t * 0.02, 0.62 + 0.14 * Math.sin(t * 0.12)), roll: () => -0.25 },
  stars: { shader: STARS, wide: 0.7, eye: (t) => around(1, t * -0.05, 0.1), roll: () => 0.12 },
};

// Uzay görüntüsünü çizen fonksiyonu döner: draw(saniye, kalite). kalite 1'den küçükse daha az noktayla çizilir.
// kind: hole, planet, galaxy ya da stars. picture: gezegenin haritası ya da galaksinin resmi.
export function createSpace(gl, { kind, look = 'none', picture }) {
  const { shader, wide, eye, roll } = KINDS[look === 'rings' && kind === 'planet' ? 'ringed' : kind];
  const paint = createProgram(gl, shader);
  const finish = createProgram(gl, FINISH);
  const values = {
    wide,
    noise: createTexture(gl, cloudNoise(), { wrapX: 'REPEAT', wrapY: 'REPEAT', mipmap: false }),
  };
  if (picture) values.picture = createTexture(gl, picture);
  if (kind === 'planet') Object.assign(values, { ring: Number(look === 'rings'), glow: Number(look === 'glow') });
  if (kind === 'hole') {
    const orbit = createTexture(gl, orbitTable(), { mipmap: false });
    Object.assign(values, { orbit, edge: EDGE, widest: WIDEST, distance: DISTANCE });
  }
  const bloom = kind === 'planet' && look !== 'glow' ? 0.35 : 1;

  let layer = null;
  return (time, quality = 1) => {
    const width = Math.round(gl.drawingBufferWidth * quality);
    const height = Math.round(gl.drawingBufferHeight * quality);
    if (layer?.width !== width) {
      layer?.dispose();
      layer = createTarget(gl, width, height);
    }
    const place = eye(time);
    paint({ ...values, time, eye: place, view: lookAt(place, roll(time)) }, layer);
    layer.shrink();
    finish({ picture: layer, bloom });
  };
}
