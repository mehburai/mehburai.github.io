// Yapay zekasız uzay sahneleri: Güneş Sistemi, patlayan yıldız ve solucan deliğinin içi. Hepsi formülle çizilir.
import { around, HEAD } from './sky.js';

// Güneş ve sekiz gezegen. Boylar ve uzaklıklar gerçek değildir: gerçek olsa gezegenler görünmezdi. Sıra ve
// yakındakinin hızlı dönmesi gerçektir.
const SOLAR = `${HEAD}
// Yörünge, boy, hız, başlangıç açısı: Merkür, Venüs, Dünya, Mars, Jüpiter, Satürn, Uranüs, Neptün.
const vec4 PATHS[8] = vec4[8](
  vec4(1.7, .15, .62, .4), vec4(2.35, .24, .45, 2.6), vec4(3.15, .27, .36, 4.4), vec4(3.95, .2, .28, 1.2),
  vec4(5.4, .66, .17, 5.6), vec4(7.1, .52, .12, 3.4), vec4(8.5, .38, .085, .9), vec4(9.8, .36, .065, 2.2));
const vec3 LIGHT[8] = vec3[8](vec3(.62, .56, .5), vec3(.95, .78, .48), vec3(.16, .38, .85), vec3(.85, .36, .16),
  vec3(.88, .72, .54), vec3(.92, .79, .52), vec3(.56, .85, .9), vec3(.22, .4, .95));
const vec3 DARK[8] = vec3[8](vec3(.3, .27, .25), vec3(.7, .48, .22), vec3(.16, .42, .14), vec3(.45, .16, .08),
  vec3(.55, .32, .2), vec3(.68, .52, .32), vec3(.42, .7, .8), vec3(.12, .22, .7));
vec3 skin(int i, vec3 n) {
  float spin = time * .5 + float(i);
  vec3 p = vec3(cos(spin) * n.x - sin(spin) * n.z, n.y, sin(spin) * n.x + cos(spin) * n.z);
  // Dev gezegenler kuşaklı, kayalık gezegenler lekelidir.
  float spots = i >= 4 ? textureLod(noise, vec2(.3 + float(i) * .13, p.y * .8 + cloud(p * .25) * .12), 0.).r : cloud(p * .45 + float(i));
  vec3 c = mix(DARK[i], LIGHT[i], smoothstep(.35, .62, spots));
  if (i == 2) c = mix(c, vec3(1.), smoothstep(.52, .7, cloud(p * .6 + time * .01 + 9.)) * .85 + smoothstep(.86, .93, abs(p.y)) * .8);
  return c * c;
}
void main() {
  vec3 ray = look();
  float pixel = length(fwidth(ray));
  vec3 light = stars(ray, pixel);
  float near = 1e5;
  // Yörünge çizgileri düz bir tepsinin üstündedir.
  float floor_ = -eye.y / ray.y;
  float r = length((eye + ray * floor_).xz);
  if (floor_ > 0. && r < 12.) {
    float width = max(fwidth(r), 1e-4);
    for (int i = 0; i < 8; i++) light += vec3(.05, .09, .17) * (1. - smoothstep(.6, 1.6, abs(r - PATHS[i].x) / width)) * .7;
    // Mars ile Jüpiter arasındaki asteroit kuşağı.
    float belt = exp(-pow((r - 4.55) / .16, 2.));
    vec3 rock = eye + ray * floor_;
    float slide = time * -.22;
    rock.xz = mat2(cos(slide), sin(slide), -sin(slide), cos(slide)) * rock.xz;
    light += belt * step(.86, hash(floor(rock * 26.) + .5)) * vec3(.32, .27, .22) * .6;
  }
  // Güneş: kaynayan yüzey ve çevresindeki ışıma.
  float along = -dot(eye, ray), gap = length(eye + ray * along) / .85;
  float edge = max(fwidth(gap), 1e-4), sun = 1. - smoothstep(1. - edge, 1. + edge, gap);
  if (sun > 0.) {
    float hit = along - sqrt(max(0., 1. - gap * gap)) * .85;
    vec3 n = normalize(eye + ray * hit);
    float boil = cloud(n * .7 + time * .03) * .6 + cloud(n * 1.9 - time * .04) * .4;
    light = mix(light, mix(vec3(1.4, .3, .03), vec3(3.2, 1.9, .7), smoothstep(.3, .7, boil)) * (.6 + .7 * dot(n, -ray)), sun);
    near = hit;
  }
  light += (1. - sun) * vec3(1., .5, .16) * (exp(-max(0., gap - 1.) * 4.) * .9 + .03 / (gap * gap));
  for (int i = 0; i < 8; i++) {
    vec4 path = PATHS[i];
    float turn = path.w - time * path.z;
    vec3 centre = path.x * vec3(cos(turn), 0., sin(turn)), from = eye - centre;
    float way = -dot(from, ray), off = length(from + ray * way), soft = max(pixel * way, 1e-4);
    if (way < 0.) continue;
    vec3 day = normalize(-centre);
    float hit = way - sqrt(max(0., path.y * path.y - off * off));
    float disc = (1. - smoothstep(path.y - soft, path.y + soft, off)) * step(hit, near);
    if (disc > 0.) {
      vec3 n = normalize(from + ray * hit);
      vec3 c = skin(i, n) * (smoothstep(-.1, .8, dot(n, day)) * 1.7 + .03);
      if (i == 2) c += pow(1. - max(0., dot(n, -ray)), 3.) * vec3(.2, .45, .9) * smoothstep(-.2, .6, dot(n, day));
      light = mix(light, c, disc);
    }
    if (i == 5) {
      // Satürn'ün halkası.
      vec3 axis = normalize(vec3(.35, 1., .15));
      float far = -dot(from, axis) / dot(ray, axis);
      vec3 p = from + ray * far;
      float r = length(p) / path.y;
      if (far > 0. && far < near && r > 1.3 && r < 2.35 && !(disc > .5 && far > hit)) {
        float bands = textureLod(noise, vec2(r * .9, .3), 0.).r;
        float dense = smoothstep(1.3, 1.4, r) * (1. - smoothstep(2.2, 2.35, r)) * (.45 + .55 * bands) * (1. - .8 * (1. - smoothstep(.02, .06, abs(r - 1.95))));
        light = mix(light, vec3(.85, .7, .46) * (.45 + .6 * bands), dense * .9);
      }
    }
    if (disc > .5) near = min(near, hit);
  }
  color = pack(light);
}`;

// Kaydedilen video bir turu tam içine alsın diye patlama save.js'teki video süresinde bir yinelenir.
export const NOVA_SECONDS = 6.65;
const NOVA = `${HEAD}
void main() {
  vec3 ray = look();
  float t = mod(time, ${NOVA_SECONDS.toFixed(2)}), blast = 1.25, age = max(0., t - blast);
  float end = smoothstep(${(NOVA_SECONDS - 0.9).toFixed(2)}, ${NOVA_SECONDS.toFixed(2)}, t);
  vec3 light = stars(ray, length(fwidth(ray)));
  float along = -dot(eye, ray), gap = length(eye + ray * along);
  // Patlamadan önce yıldız şişer ve bir anda içine çöker.
  float size = t < blast ? .34 + .1 * smoothstep(0., .9, t) - .4 * smoothstep(.95, blast, t) : .03 + .31 * end;
  float body = 1. - smoothstep(size * .96, size * 1.04, gap);
  if (body > 0.) {
    vec3 n = normalize(eye + ray * (along - sqrt(max(0., size * size - gap * gap))));
    float boil = cloud(n * .8 + time * .05) * .6 + cloud(n * 2. - time * .06) * .4;
    vec3 hot = mix(vec3(1.2, .22, .03), vec3(3., 1.5, .5), smoothstep(.32, .68, boil));
    light = mix(light, t < blast || end > 0. ? hot : vec3(3., 3.6, 5.), body * (t < blast ? 1. : max(end, .9)));
  }
  light += vec3(1., .45, .14) * exp(-max(0., gap - size) * 7.) * .6 * (t < blast ? 1. : end);
  if (age > 0.) {
    // Dışa savrulan gaz: önce hızlı, sonra yavaşlayan bir kabuk. İçinden adım adım geçilip ışığı toplanır.
    float radius = 1.32 * (1. - exp(-age * .8)) + .05, fade = (1. - end) * exp(-age * .16);
    float inside = radius * radius * 1.8 - gap * gap;
    if (inside > 0.) {
      float half_ = sqrt(inside), step_ = half_ * 2. / 22.;
      float far = along - half_ + step_ * hash(vec3(gl_FragCoord.xy, 1.));
      vec3 gas = vec3(0.); float open = 1.;
      for (int i = 0; i < 22; i++) {
        vec3 p = eye + ray * (far + step_ * float(i));
        float r = length(p) / radius;
        // Desen gazla birlikte genişler.
        vec3 q = p / radius * .42;
        // Lifler: desenin orta değerde olduğu ince yerler parlar.
        float puff = cloud(q + 2.), thread = 1. - abs(cloud(q * 1.9 + puff * .5 + age * .01) - .5) * 9.;
        float shell = exp(-pow((r - .78 - (puff - .5) * .55) / .17, 2.));
        float dense = shell * (max(0., thread) * 2.4 + .1) + exp(-r * r * 7.) * .12;
        vec3 tint = mix(vec3(.25, .75, 1.), vec3(1., .3, .1), smoothstep(.5, .98, r + (puff - .5) * .5));
        tint = mix(tint, vec3(1., .25, .55), smoothstep(.55, .7, puff) * .5);
        gas += open * dense * tint * step_ / radius;
        open *= exp(-dense * step_ / radius * 1.4);
      }
      light = light * mix(1., open, fade) + gas * fade * (.85 + 4. * exp(-age * 2.2));
    }
    // Patlama ışığı yumuşakça söner; yanıp sönmez.
    light += vec3(.8, .9, 1.) * (exp(-gap * (3.2 + age * 3.)) * 3.5 * smoothstep(0., .12, age) * exp(-age * 2.) + .012 / (gap * gap + .01) * (1. - end));
    float ring = exp(-pow((gap - age * 1.15) / (.015 + age * .03), 2.));
    light += vec3(.35, .6, 1.) * ring * .25 * exp(-age * 1.1);
  }
  color = pack(light);
}`;

// Solucan deliğinin içi: kıvrılan bir tünelde ileri uçulur.
const WORMHOLE = `${HEAD}
vec2 bend(float z) { return vec2(sin(z * .11) * 1.5 + sin(z * .047) * 1.1, cos(z * .083) * 1.2); }
void main() {
  float start = time * 5.;
  vec3 ahead = normalize(vec3(bend(start + 3.) - bend(start), 3.)), right = normalize(cross(vec3(0., 1., 0.), ahead));
  vec2 screen = vec2((at.x * 2. - 1.) * wide, (at.y * 2. - 1.) * wide * .5625);
  float roll = sin(time * .21) * .35;
  screen = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * screen;
  vec3 ray = normalize(right * screen.x + cross(ahead, right) * screen.y + ahead), p = vec3(bend(start), start);
  float far = 0.;
  // Duvara kadar küçük adımlarla ilerlenir; yaklaştıkça adım kısalır.
  for (int i = 0; i < 48; i++) {
    float gap = 1.6 - length(p.xy - bend(p.z));
    if (gap < .004 || far > 46.) break;
    far += gap * .8; p += ray * gap * .8;
  }
  vec2 side = p.xy - bend(p.z);
  float angle = atan(side.y, side.x) / (2. * PI) + p.z * .012, deep = 1. - exp(-far * .075);
  // Işık çizgileri tünel boyunca uzanır. Uzakta sıkışıp titremesinler diye desenin bulanık katları kullanılır.
  float level = clamp(log2(1. + far * .5), 0., 5.);
  float wide_ = textureLod(noise, vec2(angle * 2., p.z * .018 - time * .05), level * .5).r;
  float thin = textureLod(noise, vec2(angle * 7. + wide_ * .3, p.z * .03 - time * .16), level).r;
  float web = 1. - abs(textureLod(noise, vec2(angle * 3. + .3, p.z * .06), level).r * 2. - 1.) * 2.2;
  vec3 tint = mix(vec3(.04, .14, .95), vec3(.42, .08, .9), smoothstep(.4, .75, wide_));
  tint = mix(tint, vec3(.05, .85, 1.), smoothstep(.55, .8, thin));
  vec3 light = tint * (pow(thin, 4.) * 1.5 + pow(max(0., web), 2.) * .28 + .015);
  // Hızla geçen kıvılcımlar.
  vec2 cell = vec2(angle * 90., p.z * .7);
  // Açı başa dönünce aynı kıvılcım bulunur, ek yeri görünmez.
  float luck = hash(vec3(mod(floor(cell.x), 90.), floor(cell.y), 3.));
  light += step(.972, luck) * (1. - smoothstep(.1, .5, abs(fract(cell.x) - .5))) * (1. - smoothstep(0., .5, abs(fract(cell.y) - .5))) * vec3(1.6, 2., 2.6) * (1. - deep);
  vec3 exit_ = mix(vec3(.35, .55, 1.4), vec3(1.6, 1.9, 2.4), smoothstep(.75, 1., deep));
  color = pack(mix(light, exit_, deep * deep * deep));
}`;

export const SCENES = {
  solar: { shader: SOLAR, wide: 0.78, eye: (t) => around(12.6, 0.4 + t * 0.03, 0.42 + 0.1 * Math.sin(t * 0.13)), roll: () => 0.08 },
  nova: { shader: NOVA, wide: 0.72, eye: (t) => around(3.4, t * 0.06, 0.2), roll: () => 0.15 },
  wormhole: { shader: WORMHOLE, wide: 0.95, eye: () => around(1, 0, 0.1), roll: () => 0 },
};
