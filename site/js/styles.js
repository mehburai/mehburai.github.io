// Görsel ve video türleri. Çoğunu yapay zeka çizerken uygular (worker/src/style.js, adlar aynıdır). Videolarda
// buradaki süzgeçler de çalışır: yapay zekanın çizmediği kara delik ve yıldızlar da böylece tür değiştirir.
import { closeCanvas, createProgram, createTexture, openCanvas } from './gl.js';

// words: tür yazıyla da istenebilir ("anime ejderha"). Türkçe harfler sadeleştirilmiş aranır.
export const STYLES = [
  { id: 'auto', name: 'Otomatik' },
  { id: 'cinematic', name: 'Sinematik', words: /\b(sinematik|cinematic)\b/ },
  { id: 'anime', name: 'Anime', words: /\banime\b/ },
  { id: 'cartoon', name: 'Çizgi film', words: /\b(cizgi film|cartoon)/ },
  { id: '3d', name: '3D animasyon', words: /\b3d (animasyon|animation|film|movie|video)/ },
  { id: 'watercolor', name: 'Suluboya', words: /\b(sulu ?boya|watercolou?r)/ },
  { id: 'pixel', name: 'Piksel', words: /\b(piksel|pixel)/ },
  { id: 'retro', name: 'Eski film', words: /\b(eski film|old (film|movie))/ },
];

export function styleIn(text) {
  const plain = text.replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return STYLES.find(({ words }) => words?.test(plain))?.id ?? 'auto';
}

const HEAD = `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
uniform sampler2D picture; uniform float time;
const vec2 SIZE = vec2(1280., 720.);
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float light(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
vec3 look(vec2 p) { return texture(picture, vec2(p.x, 1. - p.y)).rgb; }
vec3 vivid(vec3 c, float amount) { return clamp(mix(vec3(light(c)), c, amount), 0., 1.); }
// Resmi boya lekelerine çevirir: dört komşu alandan en düz olanının ortalaması alınır (Kuwahara).
vec3 brush(vec2 p, float size) {
  vec3 best = vec3(0.); float calm = 1e9;
  for (int k = 0; k < 4; k++) {
    vec2 side = vec2(k % 2 == 0 ? -1. : 1., k < 2 ? -1. : 1.);
    vec3 sum = vec3(0.), squares = vec3(0.);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec3 c = look(p + side * vec2(x, y) * size / SIZE);
      sum += c; squares += c * c;
    }
    sum /= 16.;
    float spread = dot(squares / 16. - sum * sum, vec3(1.));
    if (spread < calm) { calm = spread; best = sum; }
  }
  return best;
}
// Kenarlarda 1'e yaklaşır; çizgi film çizgileri için.
float edge(vec2 p, float size) {
  vec2 d = size / SIZE;
  float x = light(look(p + vec2(d.x, 0.))) - light(look(p - vec2(d.x, 0.)));
  float y = light(look(p + vec2(0., d.y))) - light(look(p - vec2(0., d.y)));
  return smoothstep(.12, .35, length(vec2(x, y)));
}
vec3 steps(vec3 c, float count) {
  float bright = max(c.r, max(c.g, c.b)) + 1e-4;
  float level = bright * count;
  return c / bright * (floor(level) + smoothstep(.4, .6, fract(level))) / count;
}
`;

// Yapay zekanın bu türde çizdiği resme uygulanmayan süzgeçler; yalnızca hazır çizilen uzayda gerekir.
const DRAWN = ['anime', 'cartoon', '3d', 'watercolor'];
const LOOKS = {
  // Turuncu ışık, mavi gölge, koyu kenarlar ve sinema şeritleri.
  cinematic: `void main() {
    vec3 c = look(at);
    c = mix(c, c * c * (3. - 2. * c), .55);
    float bright = light(c);
    c += mix(vec3(-.035, .012, .05), vec3(.05, .012, -.045), smoothstep(.1, .75, bright));
    c *= 1. - .55 * smoothstep(.35, .95, length((at - .5) * vec2(1.25, 1.)));
    c += (hash(at * SIZE + fract(time) * 91.) - .5) * .045;
    c *= step(.0555, at.y) * step(at.y, .9445);
    color = vec4(c, 1.);
  }`,
  anime: `void main() {
    vec3 c = steps(vivid(brush(at, 1.6), 1.5), 5.);
    vec3 glow = vec3(0.);
    for (int i = 0; i < 12; i++) { float a = float(i) * .5236; glow += look(at + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 9. : 18.) / SIZE); }
    c += max(glow / 12. - .35, 0.) * .5;
    c = mix(c, vec3(.42, .3, .85) * (.25 + light(c)), .3 * (1. - smoothstep(0., .5, light(c))));
    color = vec4(c, 1.);
  }`,
  cartoon: `void main() {
    vec3 c = steps(vivid(brush(at, 2.2), 1.7), 4.);
    c = mix(pow(c, vec3(.85)), vec3(.03, .02, .08), edge(at, 1.8) * .9);
    color = vec4(c, 1.);
  }`,
  '3d': `void main() {
    vec3 c = vivid(brush(at, 1.2), 1.35);
    vec3 soft = vec3(0.);
    for (int i = 0; i < 8; i++) { float a = float(i) * .7854; soft += look(at + vec2(cos(a), sin(a)) * 14. / SIZE); }
    c = 1. - (1. - pow(c, vec3(.88))) * (1. - soft / 8. * .3);
    color = vec4(c, 1.);
  }`,
  watercolor: `void main() {
    vec2 wet = vec2(sin(at.y * 41. + at.x * 13.), cos(at.x * 37. - at.y * 17.)) * 2.4 / SIZE;
    vec3 c = brush(at + wet, 3.2);
    // Koyu uzay, kağıda sürülmüş açık bir boya gibi görünsün.
    c = mix(vec3(.13, .16, .36), vec3(1., .985, .95), pow(vivid(c, 2.1), vec3(.75)));
    float paper = hash(floor(at * SIZE / 2.)) * .5 + hash(floor(at * SIZE / 5.)) * .5;
    c *= .94 + .08 * paper;
    c -= edge(at + wet, 3.) * .1;
    vec2 rim = min(at, 1. - at) * vec2(16., 9.) / 9.;
    float border = smoothstep(.012, .05, min(rim.x, rim.y) + sin(at.x * 60.) * .003 + sin(at.y * 47.) * .004);
    color = vec4(mix(vec3(.97, .955, .92), c, border), 1.);
  }`,
  pixel: `void main() {
    vec2 grid = vec2(160., 90.);
    vec2 cell = floor(at * grid);
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) c += look((cell + vec2(i % 2 == 0 ? .3 : .7, i < 2 ? .3 : .7)) / grid) / 4.;
    // Az renk: aradaki tonlar dama desenine çevrilir.
    float dots = mod(cell.x + cell.y, 2.) - .5;
    c = floor(vivid(c, 1.3) * 6. + .5 + dots * .16) / 6.;
    color = vec4(c, 1.);
  }`,
  // Siyah beyaza yakın, titreyen, çizik ve tozlu.
  retro: `void main() {
    float tick = floor(time * 14.);
    vec2 p = at + vec2(hash(vec2(tick, 1.)) - .5, hash(vec2(tick, 2.)) - .5) * vec2(.0025, .005);
    float bright = light(look(p));
    bright = smoothstep(-.05, .95, bright) * (.92 + .13 * hash(vec2(tick, 3.)));
    bright += (hash(floor(at * SIZE / 1.5) + tick * 7.) - .5) * .13;
    for (int i = 0; i < 2; i++) {
      float x = hash(vec2(floor(tick / 5.), float(i) + 4.));
      float shown = step(.55, hash(vec2(floor(tick / 5.), float(i) + 9.)));
      bright += shown * .22 * smoothstep(.0012, 0., abs(at.x - x)) * hash(vec2(floor(at.y * 40.), tick));
    }
    vec2 speck = vec2(hash(vec2(tick, 11.)), hash(vec2(tick, 12.)));
    bright -= .5 * smoothstep(.007, .003, length((at - speck) * vec2(1.78, 1.))) * step(.6, hash(vec2(tick, 13.)));
    bright *= 1. - .75 * smoothstep(.3, .85, length((at - .5) * vec2(1.15, 1.)));
    color = vec4(clamp(bright, 0., 1.) * vec3(1.06, .95, .76), 1.);
  }`,
};

// Videoyu seçilen türde gösterir. make(tuval), videoyu verilen tuvale çizen { draw, dispose } döner.
// drawn: resimleri yapay zeka zaten bu türde çizdi.
export function withStyle(canvas, style, drawn, make) {
  if (!LOOKS[style] || (drawn && DRAWN.includes(style))) return make(canvas);
  const inner = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  const show = make(inner);
  const gl = openCanvas(canvas);
  const paint = createProgram(gl, HEAD + LOOKS[style]);
  const picture = createTexture(gl, inner, { mipmap: false });
  return {
    draw(seconds) {
      show.draw(seconds);
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, inner);
      paint({ picture, time: seconds });
    },
    dispose() {
      show.dispose();
      closeCanvas(gl);
    },
  };
}
