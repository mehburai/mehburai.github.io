// Bütün uzay görüntülerinin ortak başı: kamera, yıldızlı gök ve bulutumsu desen.
export const HEAD = `#version 300 es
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

// Kameranın yeri: ortadan uzaklığı, çevresindeki açısı ve yüksekliği (radyan).
export const around = (distance, turn, height) => [distance * Math.cos(height) * Math.sin(turn), distance * Math.sin(height), distance * Math.cos(height) * Math.cos(turn)];
