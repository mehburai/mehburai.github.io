// Ayrı ayrı resimlerden video dosyası yapar. frames: resim dosyalarının baytları, delay: kareler arası süre (saniyenin yüzde biri).
import { big, little } from './bytes.js';

const joined = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

// AVI ve WebP'nin kutusu: ad, boy, içerik; boy tek sayıysa sona bir boş bayt gelir.
const box = (name, ...parts) => {
  const body = joined(parts);
  return joined([little(name, [32, body.length]), body, new Uint8Array(body.length % 2)]);
};

// Kareleri JPG olan AVI.
export function toAvi(frames, { width, height, delay }) {
  const largest = Math.max(...frames.map((frame) => frame.length));
  const size = width * height * 3;
  const main = little([32, delay * 10_000], [32, Math.ceil((largest * 100) / delay)], [32, 0], [32, 0x10], [32, frames.length], [32, 0], [32, 1], [32, largest], [32, width], [32, height], [128, 0]);
  const stream = little('vidsMJPG', [32, 0], [32, 0], [32, 0], [32, delay], [32, 100], [32, 0], [32, frames.length], [32, largest], [32, 2 ** 32 - 1], [32, 0], [32, 0], [16, width], [16, height]);
  const picture = little([32, 40], [32, width], [32, height], [16, 1], [16, 24], 'MJPG', [32, size], [128, 0]);
  const header = box('LIST', little('hdrl'), box('avih', main), box('LIST', little('strl'), box('strh', stream), box('strf', picture)));
  let at = 4;
  const index = frames.map((frame) => {
    const row = little('00dc', [32, 0x10], [32, at], [32, frame.length]);
    at += 8 + frame.length + (frame.length % 2);
    return row;
  });
  const movie = box('LIST', little('movi'), ...frames.map((frame) => box('00dc', frame)));
  return new Blob([box('RIFF', little('AVI '), header, movie, box('idx1', ...index))], { type: 'video/x-msvideo' });
}

// Hareketli WebP: her karenin görüntü kutuları alınıp tek dosyada sıralanır.
export function toMovingWebp(frames, { width, height, delay }) {
  const shots = frames.map((frame) => {
    const view = new DataView(frame.buffer, frame.byteOffset, frame.length);
    const parts = [];
    for (let at = 12; at + 8 <= frame.length; ) {
      const next = at + 8 + Math.ceil(view.getUint32(at + 4, true) / 2) * 2;
      if (['VP8 ', 'VP8L', 'ALPH'].includes(String.fromCharCode(...frame.subarray(at, at + 4)))) parts.push(frame.subarray(at, next));
      at = next;
    }
    return box('ANMF', little([48, 0], [24, width - 1], [24, height - 1], [24, delay * 10], [8, 2]), ...parts);
  });
  const head = box('VP8X', little([32, 2], [24, width - 1], [24, height - 1]));
  return new Blob([box('RIFF', little('WEBP'), head, box('ANIM', little([32, 0], [16, 0])), ...shots)], { type: 'image/webp' });
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function pngChunk(name, ...parts) {
  const body = joined([big(name), ...parts]);
  let sum = 0xffffffff;
  for (const byte of body) sum = CRC[(sum ^ byte) & 255] ^ (sum >>> 8);
  return joined([big([32, body.length - 4]), body, big([32, (sum ^ 0xffffffff) >>> 0])]);
}

// Hareketli PNG: ilk kare sıradan PNG gibi durur, sonrakiler sıra numarasıyla eklenir.
export function toMovingPng(frames, { width, height, delay }) {
  const parts = [];
  let order = 0;
  frames.forEach((frame, f) => {
    const view = new DataView(frame.buffer, frame.byteOffset, frame.length);
    const turn = () => pngChunk('fcTL', big([32, order++], [32, width], [32, height], [32, 0], [32, 0], [16, delay], [16, 100], [8, 0], [8, 0]));
    if (!f) parts.push(frame.subarray(0, 33), pngChunk('acTL', big([32, frames.length], [32, 0])));
    parts.push(turn());
    for (let at = 33; at < frame.length; at += 12 + view.getUint32(at)) {
      if (String.fromCharCode(...frame.subarray(at + 4, at + 8)) !== 'IDAT') continue;
      const end = at + 12 + view.getUint32(at);
      parts.push(f ? pngChunk('fdAT', big([32, order++]), frame.subarray(at + 8, end - 4)) : frame.subarray(at, end));
    }
  });
  return new Blob([...parts, pngChunk('IEND')], { type: 'image/apng' });
}
