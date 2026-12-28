// Tarayıcının kendi yazamadığı ses türleri. sound: { samples: sırayla sol ve sağ kanalın 16 bitlik sayıları, channels, rate }.
import { big } from './bytes.js';

// Sayıların baytlarını ters çevirir: Apple ve Sun türleri büyük baytı önce ister.
function swapped(samples) {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((value, i) => view.setInt16(i * 2, value));
  return view;
}

export function toAiff({ samples, channels, rate }) {
  const size = samples.length * 2;
  // Hız 80 bitlik ondalık sayı olarak yazılır: üs, sonra kesir.
  const power = Math.floor(Math.log2(rate));
  const speed = [[16, 16383 + power], [32, rate * 2 ** (31 - power)], [32, 0]];
  const head = big('FORM', [32, 46 + size], 'AIFFCOMM', [32, 18], [16, channels], [32, samples.length / channels], [16, 16], ...speed, 'SSND', [32, size + 8], [32, 0], [32, 0]);
  return new Blob([head, swapped(samples)], { type: 'audio/aiff' });
}

export function toAu({ samples, channels, rate }) {
  return new Blob([big('.snd', [32, 24], [32, samples.length * 2], [32, 3], [32, rate], [32, channels]), swapped(samples)], { type: 'audio/basic' });
}

export function toCaf({ samples, channels, rate }) {
  const speed = new DataView(new ArrayBuffer(8));
  speed.setFloat64(0, rate);
  const format = big('lpcm', [32, 2], [32, channels * 2], [32, 1], [32, channels], [32, 16]);
  const data = big('data', [64, samples.length * 2 + 4], [32, 0]);
  return new Blob([big('caff', [16, 1], [16, 0], 'desc', [64, 32]), speed, format, data, samples], { type: 'audio/x-caf' });
}

const BLOCK = 4096;
const wait = () => new Promise((resolve) => setTimeout(resolve));

// FLAC sesi hiç bozmadan küçültür: her sayı öncekilerden tahmin edilir, yalnızca tahminin hatası yazılır.
export async function toFlac({ samples, channels, rate }, rest = wait) {
  const length = samples.length / channels;
  const info = new BitWriter();
  for (const [value, bits] of [[0x664c, 16], [0x6143, 16], [0x80, 8], [34, 24], [BLOCK, 16], [BLOCK, 16], [0, 24], [0, 24], [rate, 20], [channels - 1, 3], [15, 5], [Math.floor(length / 2 ** 32), 4], [length >>> 16, 16], [length & 0xffff, 16]]) info.write(value, bits);
  // Sesin özeti (MD5) yazılmaz; sıfır, "hesaplanmadı" demektir.
  const parts = [info.bytes(), new Uint8Array(16)];
  for (let start = 0, number = 0; start < length; start += BLOCK, number++) {
    const size = Math.min(BLOCK, length - start);
    const sides = Array.from({ length: channels }, (_, c) => Int32Array.from({ length: size }, (_, i) => samples[(start + i) * channels + c]));
    parts.push(flacBlock(sides, size, number));
    if (number % 40 === 39) await rest();
  }
  return new Blob(parts, { type: 'audio/flac' });
}

function flacBlock(sides, size, number) {
  let plans = sides.map((side) => bestGuess(side, 16));
  let layout = sides.length - 1;
  if (sides.length === 2) {
    // İki kanal birbirine benziyorsa ortalaması ve farkı daha az yer tutar.
    const [left, right] = sides;
    const middle = bestGuess(left.map((value, i) => (value + right[i]) >> 1), 16);
    const apart = bestGuess(left.map((value, i) => value - right[i]), 17);
    if (middle.cost + apart.cost < plans[0].cost + plans[1].cost) [plans, layout] = [[middle, apart], 10];
  }
  const out = new BitWriter();
  out.write(0xfff8, 16);
  out.write(7, 4);
  out.write(0, 4);
  out.write(layout, 4);
  out.write(8, 4);
  for (const byte of utf8(number)) out.write(byte, 8);
  out.write(size - 1, 16);
  out.write(checksum(out.bytes(), 8, 0x07), 8);
  for (const { order, side, errors, bits } of plans) {
    out.write((8 + order) << 1, 8);
    for (let i = 0; i < order; i++) out.write(side[i], bits);
    // Hatalar 256'lık öbeklere bölünür; her öbek kendine uygun bit sayısını kullanır.
    const split = size === BLOCK ? 4 : 0;
    out.write(split, 6);
    const step = size >> split;
    for (let from = 0; from < size; from += step) {
      const group = errors.subarray(Math.max(from, order), from + step);
      const mean = group.reduce((sum, value) => sum + Math.abs(value), 0) / (group.length || 1);
      const low = Math.min(14, Math.max(0, Math.ceil(Math.log2(mean + 0.01))));
      out.write(low, 4);
      for (const value of group) {
        const code = value < 0 ? -2 * value - 1 : 2 * value;
        for (let zeros = code >>> low; zeros > 0; zeros -= 16) out.write(0, Math.min(16, zeros));
        out.write(1, 1);
        out.write(code, low);
      }
    }
  }
  out.align();
  out.write(checksum(out.bytes(), 16, 0x8005), 16);
  return out.bytes();
}

// Beş hazır tahminden hatası en küçük olanı seçer: order, bakılan önceki sayı adedidir.
function bestGuess(side, bits) {
  let best;
  let errors = side;
  for (let order = 0; order <= Math.min(4, side.length - 1); order++) {
    if (order) {
      const before = errors;
      errors = before.map((value, i) => (i < order ? 0 : value - before[i - 1]));
    }
    let cost = 0;
    for (let i = order; i < errors.length; i++) cost += Math.abs(errors[i]);
    if (!best || cost < best.cost) best = { order, side, errors, cost, bits };
  }
  return best;
}

function utf8(number) {
  if (number < 0x80) return [number];
  if (number < 0x800) return [0xc0 | (number >> 6), 0x80 | (number & 63)];
  return [0xe0 | (number >> 12), 0x80 | ((number >> 6) & 63), 0x80 | (number & 63)];
}

// Dosyanın bozulup bozulmadığını oynatıcıya gösteren sayı (CRC).
function checksum(bytes, bits, poly) {
  const top = 1 << (bits - 1);
  let sum = 0;
  for (const byte of bytes) {
    sum ^= byte << (bits - 8);
    for (let i = 0; i < 8; i++) sum = sum & top ? (sum << 1) ^ poly : sum << 1;
    sum &= (1 << bits) - 1;
  }
  return sum;
}

class BitWriter {
  #out = new Uint8Array(1 << 15);
  #size = 0;
  #held = 0;
  #count = 0;

  // En çok 24 bit yazar.
  write(value, bits) {
    this.#held = (this.#held << bits) | (value & ((1 << bits) - 1));
    this.#count += bits;
    while (this.#count >= 8) {
      this.#count -= 8;
      if (this.#size === this.#out.length) {
        const wider = new Uint8Array(this.#size * 2);
        wider.set(this.#out);
        this.#out = wider;
      }
      this.#out[this.#size++] = this.#held >>> this.#count;
    }
    this.#held &= (1 << this.#count) - 1;
  }

  align() {
    if (this.#count) this.write(0, 8 - this.#count);
  }

  bytes() {
    return this.#out.slice(0, this.#size);
  }
}
