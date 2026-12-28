// Karelerden hareketli GIF yapar. GIF'te en çok 256 renk olur; renkler bütün karelere bakılarak seçilir.
const CLEAR = 256;
const END = 257;
// Ara tonları komşu piksellere dağıtan desen; gökyüzü gibi yerler çizgi çizgi görünmesin.
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((value) => value - 7.5);
const SPREAD = 0.6;

// frames: her biri genişlik × yükseklik × 4 sayılık RGBA. delay: kareler arası süre, saniyenin yüzde biri.
export async function encodeGif(frames, width, height, delay, rest = () => new Promise((resolve) => setTimeout(resolve))) {
  const palette = pickColors(frames);
  const nearest = createLookup(palette);
  const parts = [header(width, height, palette)];
  const pixels = new Uint8Array(width * height);
  for (const frame of frames) {
    for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
      const shift = DITHER[(i % width & 3) | ((Math.floor(i / width) & 3) << 2)] * SPREAD;
      pixels[i] = nearest(frame[p] + shift, frame[p + 1] + shift, frame[p + 2] + shift);
    }
    parts.push(Uint8Array.of(0x21, 0xf9, 4, 0, delay & 255, delay >> 8, 0, 0, 0x2c, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0, 8));
    parts.push(compress(pixels));
    // Sayfa donmasın diye her kareden sonra tarayıcıya nefes aldırılır.
    await rest();
  }
  parts.push(Uint8Array.of(0x3b));
  return new Blob(parts, { type: 'image/gif' });
}

function header(width, height, palette) {
  const bytes = new Uint8Array(13 + 768 + 19);
  bytes.set([...'GIF89a'].map((char) => char.charCodeAt(0)));
  bytes.set([width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0], 6);
  palette.forEach((color, i) => bytes.set(color, 13 + i * 3));
  // Sonsuz tekrar.
  bytes.set([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((char) => char.charCodeAt(0)), 3, 1, 0, 0, 0], 781);
  return bytes;
}

// Renk küpünü, içinde en çok piksel ve renk farkı olan kutudan başlayarak ikiye böler; her kutu bir renk olur.
export function pickColors(frames, count = 256) {
  const bins = new Map();
  for (const frame of frames) {
    for (let p = 0; p < frame.length; p += 4 * 7) {
      const key = ((frame[p] >> 3) << 10) | ((frame[p + 1] >> 3) << 5) | (frame[p + 2] >> 3);
      const bin = bins.get(key);
      if (!bin) bins.set(key, [frame[p], frame[p + 1], frame[p + 2], 1]);
      else {
        for (let c = 0; c < 3; c++) bin[c] += frame[p + c];
        bin[3]++;
      }
    }
  }
  const boxOf = (colors) => {
    let widest = 0;
    let range = 0;
    for (let c = 0; c < 3; c++) {
      let [low, high] = [255, 0];
      for (const { rgb } of colors) [low, high] = [Math.min(low, rgb[c]), Math.max(high, rgb[c])];
      if (high - low > range) [widest, range] = [c, high - low];
    }
    const total = colors.reduce((sum, { weight }) => sum + weight, 0);
    return { colors, total, widest, score: range * Math.sqrt(total) };
  };
  const boxes = [boxOf([...bins.values()].map(([r, g, b, n]) => ({ rgb: [r / n, g / n, b / n], weight: n })))];
  while (boxes.length < count) {
    const at = boxes.reduce((best, box, i) => (box.score > boxes[best].score ? i : best), 0);
    const { colors, total, widest, score } = boxes[at];
    if (!score) break;
    colors.sort((a, b) => a.rgb[widest] - b.rgb[widest]);
    let half = 0;
    let cut = 0;
    while (cut < colors.length - 1 && (cut === 0 || half < total / 2)) half += colors[cut++].weight;
    boxes.splice(at, 1, boxOf(colors.slice(0, cut)), boxOf(colors.slice(cut)));
  }
  return boxes.map(({ colors, total }) => [0, 1, 2].map((c) => Math.round(colors.reduce((sum, { rgb, weight }) => sum + rgb[c] * weight, 0) / total)));
}

// En yakın rengi bulur; bulunanlar saklanır, aynı renk ikinci kez aranmaz.
function createLookup(palette) {
  const known = new Int16Array(1 << 18).fill(-1);
  const limit = (value) => (value < 0 ? 0 : value > 255 ? 255 : value);
  return (red, green, blue) => {
    const [r, g, b] = [limit(red) >> 2, limit(green) >> 2, limit(blue) >> 2];
    const key = (r << 12) | (g << 6) | b;
    if (known[key] >= 0) return known[key];
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const far = 2 * (pr - r * 4 - 2) ** 2 + 4 * (pg - g * 4 - 2) ** 2 + 3 * (pb - b * 4 - 2) ** 2;
      if (far < least) [best, least] = [i, far];
    }
    return (known[key] = best);
  };
}

// GIF'in sıkıştırması (LZW): daha önce geçen renk dizilerinin yerine numaraları yazılır.
function compress(pixels) {
  const out = [];
  let block = [];
  let bits = 0;
  let filled = 0;
  let size = 9;
  let next = END + 1;
  let table = new Map();
  const flush = () => {
    if (block.length) out.push(block.length, ...block);
    block = [];
  };
  const write = (code) => {
    bits |= code << filled;
    filled += size;
    while (filled >= 8) {
      block.push(bits & 255);
      if (block.length === 255) flush();
      bits >>>= 8;
      filled -= 8;
    }
  };
  write(CLEAR);
  let run = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = (run << 8) | pixels[i];
    const code = table.get(key);
    if (code !== undefined) {
      run = code;
      continue;
    }
    write(run);
    run = pixels[i];
    if (next < 4096) {
      if (next === 1 << size) size++;
      table.set(key, next++);
    } else {
      write(CLEAR);
      table = new Map();
      [size, next] = [9, END + 1];
    }
  }
  write(run);
  if (next === 1 << size && size < 12) size++;
  write(END);
  if (filled) block.push(bits & 255);
  flush();
  out.push(0);
  return Uint8Array.from(out);
}
