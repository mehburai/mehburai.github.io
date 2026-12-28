// Tarayıcının kendi yazamadığı görsel türleri. picture: { data: RGBA, width, height }.
import { big, bytesOf, little } from './bytes.js';

// Saydamlığı atar; order: renklerin dosyadaki sırası, row: satırın bayt sayısı.
function pixels({ data, width, height }, order = [0, 1, 2], row = width * 3) {
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) out[y * row + x * 3 + c] = data[(y * width + x) * 4 + order[c]];
    }
  }
  return out;
}

export function toBmp(picture) {
  const { width, height } = picture;
  // BMP'de satır uzunluğu 4'ün katıdır. Eksi yükseklik, resmin yukarıdan aşağıya yazıldığını söyler.
  const body = pixels(picture, [2, 1, 0], Math.ceil((width * 3) / 4) * 4);
  const head = little('BM', [32, 54 + body.length], [32, 0], [32, 54], [32, 40], [32, width], [32, 2 ** 32 - height], [16, 1], [16, 24], [32, 0], [32, body.length], [32, 2835], [32, 2835], [32, 0], [32, 0]);
  return new Blob([head, body], { type: 'image/bmp' });
}

export function toTiff(picture) {
  const { width, height } = picture;
  const body = pixels(picture);
  const [SHORT, LONG, RATIO] = [3, 4, 5];
  const tags = 12;
  // Başlık ve etiketlerden sonra: renk başına bit sayısı (6 bayt), çözünürlük (8 bayt), resim.
  const extra = 8 + 2 + tags * 12 + 4;
  const tag = (id, type, count, value) => [[16, id], [16, type], [32, count], [32, value]];
  const head = little(
    'II', [16, 42], [32, 8], [16, tags],
    ...tag(256, LONG, 1, width), ...tag(257, LONG, 1, height), ...tag(258, SHORT, 3, extra), ...tag(259, SHORT, 1, 1),
    ...tag(262, SHORT, 1, 2), ...tag(273, LONG, 1, extra + 14), ...tag(277, SHORT, 1, 3), ...tag(278, LONG, 1, height),
    ...tag(279, LONG, 1, body.length), ...tag(282, RATIO, 1, extra + 6), ...tag(283, RATIO, 1, extra + 6), ...tag(296, SHORT, 1, 2),
    [32, 0], [16, 8], [16, 8], [16, 8], [32, 72], [32, 1],
  );
  return new Blob([head, body], { type: 'image/tiff' });
}

export function toTga(picture) {
  const { width, height } = picture;
  const head = little([24, 2 << 16], [40, 0], [32, 0], [16, width], [16, height], [8, 24], [8, 0x20]);
  return new Blob([head, pixels(picture, [2, 1, 0])], { type: 'image/x-tga' });
}

// Photoshop dosyası: tek katman; önce bütün kırmızılar, sonra yeşiller, sonra maviler.
export function toPsd({ data, width, height }) {
  const size = width * height;
  const body = new Uint8Array(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) body[c * size + i] = data[i * 4 + c];
  const head = big('8BPS', [16, 1], [48, 0], [16, 3], [32, height], [32, width], [16, 8], [16, 3], [32, 0], [32, 0], [32, 0], [16, 0]);
  return new Blob([head, body], { type: 'image/vnd.adobe.photoshop' });
}

// png: en çok 256 piksellik kare simge. Dosyada 256, 0 diye yazılır.
export async function toIco(png, side) {
  const body = await bytesOf(png);
  const head = little([16, 0], [16, 1], [16, 1], [8, side % 256], [8, side % 256], [16, 0], [16, 1], [16, 32], [32, body.length], [32, 22]);
  return new Blob([head, body], { type: 'image/x-icon' });
}

export async function toSvg(jpg, { width, height }) {
  let text = '';
  for (const byte of await bytesOf(jpg)) text += String.fromCharCode(byte);
  const image = `<image width="${width}" height="${height}" href="data:image/jpeg;base64,${btoa(text)}"/>`;
  return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${image}</svg>`], { type: 'image/svg+xml' });
}

// Tek sayfa; sayfa resmin boyundadır.
export async function toPdf(jpg, { width, height }) {
  const body = await bytesOf(jpg);
  const draw = `q ${width} 0 0 ${height} 0 0 cm /I Do Q`;
  const parts = [little('%PDF-1.4\n')];
  const starts = [];
  let at = parts[0].length;
  const add = (...more) => {
    for (const part of more.map((one) => (typeof one === 'string' ? little(one) : one))) {
      parts.push(part);
      at += part.length;
    }
  };
  [
    ['<</Type/Catalog/Pages 2 0 R>>'],
    ['<</Type/Pages/Kids[3 0 R]/Count 1>>'],
    [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>`],
    [`<</Length ${draw.length}>>stream\n${draw}\nendstream`],
    [`<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${body.length}>>stream\n`, body, '\nendstream'],
  ].forEach((content, i) => {
    starts.push(at);
    add(`${i + 1} 0 obj\n`, ...content, '\nendobj\n');
  });
  const table = at;
  const rows = starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('');
  add(`xref\n0 6\n0000000000 65535 f \n${rows}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
