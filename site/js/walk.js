// Yürüyen hayvan. API iki resim gönderir: düz yeşil zeminde duran hayvan ve geniş bir yer. Burada yeşil
// silinir, hayvan bir kukla gibi eklemlerinden bükülür, yer de arkadan kayar. Hazır video kullanılmaz.
const W = 1024;
const H = 576;
const CELL = 12; // Hayvanın üstüne gerilen ağın bir gözü (piksel).
const CYCLE = 0.95; // Bir adım döngüsü (saniye).
const STANCE = 0.62; // Ayağın döngüde yerde kaldığı pay.
const STRIDE = 128; // Ayağın yerdeyken gövdeye göre aldığı yol.
const SIZE = 0.62; // Hayvan resminin ekrandaki büyüklüğü.
const GROUND = 0.885; // Ayakların bastığı yer (ekranın yüksekliğine göre).

// Örnek duruştaki eklemler (worker/src/pose.js): kalça, diz, bilek, ayak. Yakın bacaklar bize dönük olanlardır.
const RIG = {
  nearHind: [[345, 300], [330, 385], [290, 440], [300, 490]],
  nearFront: [[630, 310], [640, 385], [655, 445], [662, 490]],
  farHind: [[375, 300], [400, 380], [385, 440], [400, 490]],
  farFront: [[600, 310], [575, 380], [560, 445], [555, 490]],
};
const LEGS = Object.keys(RIG);
// Yürürken bacaklar bu sırayla basar: arka, aynı yanın önü, öteki arka, öteki ön.
const PHASE = { nearHind: 0, nearFront: 0.75, farHind: 0.5, farFront: 0.25 };

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mod = (a, b) => ((a % b) + b) % b;
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function smooth(from, to, value) {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

// --- Resmi hazırlama ---

// Yeşil zemini saydam yapar. pixels: 1024×576, piksel başına 4 sayı (kırmızı, yeşil, mavi, saydamlık).
export function cutOut(pixels) {
  const green = ([r, g, b]) => g - Math.max(r, b);
  const at = (x, y) => [...pixels.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
  const corners = [at(20, 20), at(W - 20, 20), at(20, H - 20), at(W - 20, H - 20)];
  const back = corners.sort((a, b) => green(a) - green(b))[1];
  const full = green(back);
  if (full < 40) throw new Error('no green background');
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = 1 - smooth(full * 0.06, full * 0.62, pixels[i + 1] - Math.max(pixels[i], pixels[i + 2]));
    // Kenar pikselinde hayvanla zemin karışıktır; zeminin payı çıkarılır.
    if (alpha > 0.02 && alpha < 1) {
      for (let c = 0; c < 3; c++) pixels[i + c] = (pixels[i + c] - (1 - alpha) * back[c]) / alpha;
    }
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    pixels[i + 1] = Math.min(g, (r + b) / 2 + Math.max(0, (r - b) / 2));
    pixels[i + 3] = 255 * smooth(0.25, 0.95, alpha);
  }
  return pixels;
}

const solid = (pixels, x, y) => pixels[(y * W + x) * 4 + 3] > 128;

// Bir satırda, x'e en yakın bacağın ortası; yoksa null. Gövde gibi geniş parçalar bacak sayılmaz.
function legCentre(pixels, x, y, reach) {
  let best = null;
  for (let start = 0; start < W; start++) {
    if (!solid(pixels, start, y)) continue;
    let end = start;
    while (end + 1 < W && solid(pixels, end + 1, y)) end++;
    const middle = (start + end) / 2;
    const near = Math.abs(middle - x);
    if (end - start < 75 && near < reach && (best === null || near < Math.abs(best - x))) best = middle;
    start = end;
  }
  return best;
}

// Eklemleri çizilen hayvanın bacaklarına oturtur. Ayaklardan biri bulunamazsa hayvan yürütülemez.
export function fitRig(pixels) {
  const rig = {};
  for (const name of LEGS) {
    const [hip, knee, ankle, foot] = RIG[name];
    let floor = 535;
    while (floor > 440 && legCentre(pixels, foot[0] + 12, floor, 45) === null) floor--;
    if (floor === 440) throw new Error('leg not found');
    const ankleY = Math.round(ankle[1] + (floor - 497) * 0.6);
    rig[name] = [
      hip,
      [legCentre(pixels, knee[0], knee[1], 60) ?? knee[0], knee[1]],
      [legCentre(pixels, ankle[0], ankleY, 60) ?? ankle[0], ankleY],
      [legCentre(pixels, foot[0] + 8, floor - 14, 60) ?? foot[0], floor - 6],
    ];
  }
  return rig;
}

function toBone([ax, ay], [bx, by], x, y) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
const toLeg = (leg, x, y) => Math.min(...[0, 1, 2].map((i) => toBone(leg[i], leg[i + 1], x, y)));

// Uzak bacakları ayrı katmana ayırır; onlar gövdenin arkasına çizilir, üst kısımları görünmez.
function splitLayers(pixels, rig) {
  const bottoms = [];
  for (let x = 440; x <= 520; x += 2) {
    let y = 520;
    while (y > 250 && !solid(pixels, x, y)) y--;
    bottoms.push(y);
  }
  const belly = bottoms.sort((a, b) => a - b)[20];
  const near = pixels.slice();
  const far = pixels.slice();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4 + 3;
      if (!pixels[i]) continue;
      // Karnın çok üstü yalnızca gövdedir; uzaklık hesabı boşuna yapılmasın.
      if (y < belly - 50) {
        far[i] = 0;
        continue;
      }
      const toNear = Math.min(toLeg(rig.nearHind, x, y), toLeg(rig.nearFront, x, y));
      const toFar = Math.min(toLeg(rig.farHind, x, y), toLeg(rig.farFront, x, y));
      const isFar = toFar < toNear && toFar < 45;
      if (isFar) near[i] *= 1 - smooth(belly - 14, belly + 4, y);
      far[i] *= toFar < 60 && (isFar || y < belly) ? smooth(belly - 50, belly - 40, y) : 0;
    }
  }
  return { near, far, belly };
}

// Hayvanın üstüne gerilen ağ. Her nokta, yakınındaki kemiklerden payı kadar etkilenir.
function buildMesh(rig, legs, belly) {
  const columns = Math.ceil(W / CELL);
  const rows = Math.ceil(H / CELL);
  const points = [];
  const triangles = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [x, y] = [column * CELL, row * CELL];
      const pulls = [];
      for (const name of legs) {
        const leg = rig[name];
        const share = smooth(leg[0][1] - 15, belly + 18, y) * (1 - smooth(38, 72, toLeg(leg, x, y)));
        if (!share) continue;
        const near = [0, 1, 2].map((bone) => (toBone(leg[bone], leg[bone + 1], x, y) ** 2 + 30) ** -2);
        const total = near[0] + near[1] + near[2];
        near.forEach((value, bone) => pulls.push({ name, bone, weight: (share * value) / total }));
      }
      points.push({ x, y, pulls });
      if (row === rows || column === columns) continue;
      const i = row * (columns + 1) + column;
      triangles.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
    }
  }
  return { points, triangles };
}

// --- Yürüyüş ---

// Bir bacağın eklemleri. phase 0-1: ayak önce basar ve geriye gider, sonra havadan öne gelir.
// sink: gövdenin o anda ne kadar alçaldığı.
export function poseLeg(leg, phase, { front = false, sink = 0 } = {}) {
  const p = mod(phase, 1);
  const centre = leg[0][0] + (front ? 22 : -8);
  let x = centre + STRIDE * (0.5 - p / STANCE);
  let swing = 0;
  let lift = 0;
  if (p >= STANCE) {
    const t = (p - STANCE) / (1 - STANCE);
    x = centre + STRIDE * (smooth(0, 1, t) - 0.5);
    swing = Math.sin(Math.PI * t);
    lift = (front ? 28 : 24) * swing * (1 - 0.35 * t);
  }
  const foot = [x, leg[3][1] - lift];
  const lengths = [0, 1, 2].map((i) => distance(leg[i], leg[i + 1]));

  // Ayak geride kalınca topuk kalkar; havadayken ayak geriye katlanır.
  const rest = Math.atan2(leg[2][1] - leg[3][1], leg[2][0] - leg[3][0]);
  const tilt = rest + ((front ? 0.45 : 0.55) * (centre - x)) / STRIDE + (front ? 0.6 : 0.4) * swing;
  const ankle = [foot[0] + lengths[2] * Math.cos(tilt), foot[1] + lengths[2] * Math.sin(tilt)];

  // Kalça ve bilek belli; dizin yeri üçgenden bulunur. Ön ve arka diz ters yöne bükülür.
  // Omuz ve kalça da ayakla biraz ileri geri gider; yoksa bacak yetişmez, basan ayak yerde kayar.
  const hip = [leg[0][0] + 0.3 * (x - centre), leg[0][1] + sink];
  const reach = Math.min(distance(hip, ankle), (lengths[0] + lengths[1]) * 0.995);
  const angle = Math.atan2(ankle[1] - hip[1], ankle[0] - hip[0]);
  const cosine = (lengths[0] ** 2 + reach ** 2 - lengths[1] ** 2) / (2 * lengths[0] * reach);
  const bend = Math.acos(clamp(cosine, -1, 1)) * (front ? 1 : -1);
  const along = (length, direction) => [hip[0] + length * Math.cos(direction), hip[1] + length * Math.sin(direction)];
  const end = along(reach, angle);
  return [hip, along(lengths[0], angle + bend), end, [foot[0] + end[0] - ankle[0], foot[1] + end[1] - ankle[1]]];
}

// Bir kemiği eski yerinden yenisine taşıyan hareket.
function boneMove(a, b, p, q) {
  const turn = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return (x, y) => [p[0] + (x - a[0]) * cos - (y - a[1]) * sin, p[1] + (x - a[0]) * sin + (y - a[1]) * cos];
}

// Gövdenin, başın ve kuyruğun hafif sallanması.
function bodyMove(x, y, turns, sink) {
  let [bx, by] = [x, y + sink];
  const head = smooth(640, 720, x) * (1 - smooth(300, 340, y));
  if (head) {
    const nod = 0.012 * Math.sin(4 * Math.PI * turns);
    bx -= head * nod * (y - 260);
    by += head * (nod * (x - 640) + 2 * Math.sin(4 * Math.PI * turns + 1));
  }
  const tail = (1 - smooth(170, 300, x)) * smooth(200, 260, y);
  if (tail) {
    const wag = 0.05 * Math.sin(2 * Math.PI * turns);
    bx += tail * wag * (y - 260) * 0.4;
    by += tail * wag * (300 - x) * 0.6;
  }
  return [bx, by];
}

// --- Çizim ---

const VERTEX = `#version 300 es
in vec2 place; in vec2 spot; out vec2 at;
void main() { at = spot; gl_Position = vec4(place.x * 2. - 1., 1. - place.y * 2., 0., 1.); }`;
// shadow 0'dan büyükse resim yerine yumuşak kenarlı bir gölge çizilir.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; out vec4 color; uniform sampler2D picture; uniform float light; uniform float shadow;
void main() {
  if (shadow > 0.) { color = vec4(0., 0., 0., shadow * pow(max(0., 1. - length(at * 2. - 1.)), 1.5)); return; }
  color = texture(picture, at) * vec4(light, light, light, 1.);
}`;
const QUAD = [0, 1, 2, 1, 3, 2];
const quad = (x, y, width, height, from = 0, to = 1) =>
  [x, y, from, 0, x + width, y, to, 0, x, y + height, from, 1, x + width, y + height, to, 1];

function createPainter(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false });
  if (!gl) throw new Error('no webgl2');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('shader failed');
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  ['place', 'spot'].forEach((name, i) => {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 16, i * 8);
  });
  const light = gl.getUniformLocation(program, 'light');
  const shadow = gl.getUniformLocation(program, 'shadow');

  return {
    // source: resim ya da { pixels } (1024×576).
    texture(source, repeat = false) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (source.pixels) {
        const bytes = new Uint8Array(source.pixels.buffer);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      // Yer bitince aynadaki gibi ters dönüp sürer; ek yeri görünmez, yürüyüş hiç bitmez.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    },
    draw(texture, corners, triangles, options = {}) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1f(light, options.light ?? 1);
      gl.uniform1f(shadow, options.shadow ?? 0);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

// flip: resim aynadaki gibi ters çevrilir.
export function pixelsOf(image, flip = false) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (flip) context.setTransform(-1, 0, 0, 1, W, 0);
  context.drawImage(image, 0, 0, W, H);
  return context.getImageData(0, 0, W, H).data;
}

// canvas'a yürüyüşü çizen { draw(saniye), dispose() } döner. animal ve scene: ImageBitmap.
// Hayvan ayırt edilemezse ya da tarayıcı çizemezse hata verir.
export function createWalk(canvas, animal, scene) {
  const pixels = cutOut(pixelsOf(animal));
  const rig = fitRig(pixels);
  const { near, far, belly } = splitLayers(pixels, rig);
  const painter = createPainter(canvas);
  const ground = painter.texture(scene, true);
  const layers = [
    { texture: painter.texture({ pixels: far }), ...buildMesh(rig, ['farHind', 'farFront'], belly), light: 0.72 },
    { texture: painter.texture({ pixels: near }), ...buildMesh(rig, ['nearHind', 'nearFront'], belly), light: 1 },
  ];
  const floor = Math.max(...LEGS.map((name) => rig[name][3][1])) + 5;
  const place = ([x, y]) => [0.5 + ((x - 470) / W) * SIZE, GROUND + ((y - floor) / H) * SIZE];
  // Ekrana sığan yer payı; yer, basan ayakla aynı hızda kayar ki ayak yerde kaymasın.
  const view = canvas.width / canvas.height / (scene.width / scene.height);
  const speed = (STRIDE / STANCE / W) * SIZE * view;
  const shade = (x, width, height, shadow) => {
    const [cx, cy] = place([x, floor]);
    painter.draw(ground, quad(cx - width / 2, cy - height / 2, width, height), QUAD, { shadow });
  };

  return {
    draw(seconds) {
      const turns = seconds / CYCLE;
      const travel = speed * turns;
      painter.draw(ground, quad(0, 0, 1, 1, travel, travel + view), QUAD);

      const sink = 14 + 3.5 * Math.cos(4 * Math.PI * (turns + 0.06));
      const moves = {};
      shade(490, 0.42, 0.055, 0.55);
      for (const name of LEGS) {
        const leg = rig[name];
        const pose = poseLeg(leg, turns + PHASE[name], { front: name.endsWith('Front'), sink });
        moves[name] = [0, 1, 2].map((i) => boneMove(leg[i], leg[i + 1], pose[i], pose[i + 1]));
        const height = clamp((leg[3][1] - pose[3][1]) / 34);
        shade(pose[3][0] + 6, 0.07, 0.028, 0.75 * (1 - 0.7 * height));
      }

      for (const { texture, points, triangles, light } of layers) {
        const corners = [];
        for (const { x, y, pulls } of points) {
          let [px, py] = bodyMove(x, y, turns, sink);
          const rest = 1 - pulls.reduce((sum, { weight }) => sum + weight, 0);
          px *= rest;
          py *= rest;
          for (const { name, bone, weight } of pulls) {
            const [mx, my] = moves[name][bone](x, y);
            px += mx * weight;
            py += my * weight;
          }
          corners.push(...place([px, py]), x / W, y / H);
        }
        painter.draw(texture, corners, triangles, { light });
      }
    },
    dispose: painter.dispose,
  };
}

// Tuvali birkaç adım boyunca kaydeder; video dosyasını Blob olarak döner. Yürüyüş bu sırada oynamalıdır.
export async function recordWalk(canvas, seconds = 7 * CYCLE) {
  const types = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type));
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const parts = [];
  recorder.addEventListener('dataavailable', ({ data }) => parts.push(data));
  const stopped = new Promise((resolve, reject) => {
    recorder.addEventListener('stop', resolve);
    recorder.addEventListener('error', reject);
  });
  recorder.start();
  setTimeout(() => recorder.stop(), seconds * 1000);
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(parts, { type: recorder.mimeType.split(';')[0] });
}
