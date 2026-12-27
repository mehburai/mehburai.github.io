// Sözleri şarkı gibi söyler. Harf geçişleri ("b" ile "a" gibi) gerçek bir insanın kayıtlarından gelir
// (site/voice/voice.bin, bkz. tools/voice/build.py); burada heceye bölünür, notaların yüksekliğinde birleştirilir.
export const RATE = 32000;
const SIZE = 1024;
const HALF = SIZE / 2;
const VOWELS = 'aeıioöuü';
const isVowel = (letter) => VOWELS.includes(letter);

// --- Heceler ---

const FOREIGN = { w: 'v', x: 'ks', q: 'k', â: 'a', î: 'i', û: 'u', é: 'e', ä: 'e', ß: 's', ñ: 'n' };
const DIGITS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];

// Yazıyı ses bankasındaki 29 harfe indirir.
const toWords = (text) =>
  text
    .replaceAll('I', 'ı')
    .replaceAll('İ', 'i')
    .toLowerCase()
    .replace(/\d/g, (digit) => ` ${DIGITS[digit]} `)
    .replace(/['’]/g, '')
    .replace(/[wxqâîûéäßñ]/g, (letter) => FOREIGN[letter])
    .split(/[^abcçdefgğhıijklmnoöprsştuüvyz]+/)
    .filter(Boolean);

// "Turta ye" -> [{ onset: 't', vowel: 'u', coda: 'r' }, …]. Her ünlü bir hecedir; iki ünlü arasındaki
// ünsüzlerin sonuncusu sonraki heceye geçer.
export function syllables(text) {
  const result = [];
  let waiting = ''; // ünlüsü olmayan kelime ("hmm") sonraki heceye eklenir
  for (const word of toWords(text)) {
    const parts = word.match(/[^aeıioöuü]+|[aeıioöuü]/g);
    let onset = waiting;
    waiting = '';
    let last = null;
    parts.forEach((part, i) => {
      if (isVowel(part)) {
        last = { onset, vowel: part, coda: '' };
        result.push(last);
        onset = '';
      } else if (!last) onset += part;
      else if (i === parts.length - 1) last.coda = part;
      else {
        last.coda = part.slice(0, -1);
        onset = part.at(-1);
      }
    });
    if (!last) waiting = onset;
  }
  if (waiting && result.length) result.at(-1).coda += waiting;
  return result;
}

// Notaları hecelere paylaştırır; notes: [{ midi, at, length }], süreler adımdır. Hece çoksa uzun notalar
// bölünür, nota çoksa bir hece birkaç notada söylenir. Her hece için bir nota listesi döner.
export function fitNotes(notes, count) {
  if (!count || !notes.length) return [];
  const list = notes.map((note) => [{ ...note }]);
  while (list.length < count) {
    // Dizenin son notası uzun kalsın diye daha zor bölünür.
    const weight = (i) => list[i][0].length * (i === list.length - 1 ? 0.6 : 1);
    let k = 0;
    for (let i = 1; i < list.length; i++) if (weight(i) > weight(k)) k = i;
    const [note] = list[k];
    const first = note.length > 1 ? Math.ceil(note.length / 2) : note.length / 2;
    list.splice(k, 1, [{ ...note, length: first }], [{ ...note, at: note.at + first, length: note.length - first }]);
  }
  while (list.length > count) {
    const cost = (i) => {
      const [note] = list[i];
      const before = list[i - 1].at(-1);
      const rest = note.at - before.at - before.length;
      return Math.abs(note.midi - before.midi) + (note.at % 4 === 0 ? 2 : 0) + note.length / 2 + 3 * list[i - 1].length + 6 * rest;
    };
    let k = 1;
    for (let i = 2; i < list.length; i++) if (cost(i) < cost(k)) k = i;
    const [removed] = list.splice(k, 1);
    const before = list[k - 1].at(-1);
    before.length = removed[0].at - before.at;
    if (before.midi === removed[0].midi) {
      before.length += removed[0].length;
      removed.shift();
    }
    list[k - 1].push(...removed);
  }
  return list;
}

// Kalın ünlülerin yanındaki l başka bir sestir ("salla", "lale"); bankada L diye durur.
const splitL = (letters) =>
  letters.replace(/l/g, (_, i) => {
    const vowel = isVowel(letters[i + 1] ?? '_') ? letters[i + 1] : [...letters.slice(0, i)].findLast(isVowel);
    return vowel && 'aıou'.includes(vowel) ? 'L' : 'l';
  });

// --- Ses bankası ---

export function readVoice(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const width = header.bands.length + header.noiseEdges.length - 1;
  const bytes = new Uint8Array(buffer, 4 + size);
  const total = bytes.length / width;
  const row = (index) => {
    const values = new Float32Array(width);
    for (let k = 0; k < width; k++) {
      const value = bytes[k * total + index];
      values[k] = k < header.bands.length ? header.floor + header.step * value : value / 255;
    }
    return values;
  };
  const piece = (pair) => {
    const unit = header.units[pair];
    if (!unit) return null;
    const [start, length, border] = unit;
    const rows = Array.from({ length }, (_, i) => row(start + i));
    return { before: rows.slice(0, border), after: rows.slice(border) };
  };
  const cache = new Map();
  // Kayıtlarda hiç geçmeyen bir çift, iki ayrı çiftin yarılarından kurulur.
  const unit = (pair) => {
    if (!cache.has(pair)) {
      const find = (test) => piece(Object.keys(header.units).find(test));
      cache.set(
        pair,
        piece(pair) ?? {
          before: (piece(`${pair[0]}${pair[0]}`) ?? find((name) => name[0] === pair[0] && name[1] !== '_')).before,
          after: (piece(`_${pair[1]}`) ?? find((name) => name[1] === pair[1])).after,
        },
      );
    }
    return cache.get(pair);
  };
  return { unit, bands: header.bands, noiseEdges: header.noiseEdges, hop: header.hop };
}

// --- Söyleme ---

const LAST = 1.7; // Dizenin son ünsüzleri bu kadar uzatılır; yoksa "kuzum", "kuzu" gibi duyulur.
const BREATH = 0.15; // Bundan uzun boşlukta ses kesilir (sn).

// syllables: [{ onset, vowel, coda, notes: [{ midi, at, length }] }], zamanlar saniye.
// { start, samples } parçaları döner; her parça bir solukta söylenen yerdir.
export async function* sing(voice, line, { shift = 1 } = {}) {
  let phrase = [];
  for (const [i, syllable] of line.entries()) {
    phrase.push(syllable);
    const end = syllable.notes.at(-1).at + syllable.notes.at(-1).length;
    if (i === line.length - 1 || line[i + 1].notes[0].at - end > BREATH) {
      yield await synthesize(voice, framesOf(voice, phrase), phrase, shift);
      phrase = [];
    }
  }
}

const mix = (a, b, t) => a.map((value, k) => value + (b[k] - value) * t);

// Kareleri istenen sayıya uzatır ya da kısaltır.
function resample(rows, count) {
  if (!rows.length || count <= 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const x = count > 1 ? (i * (rows.length - 1)) / (count - 1) : (rows.length - 1) / 2;
    const k = Math.min(Math.floor(x), rows.length - 1);
    return mix(rows[k], rows[Math.min(k + 1, rows.length - 1)], x - k);
  });
}

// Harfin iki yarısını istenen uzunlukta birleştirir. Uzayan yer ünlünün ortasıdır.
function join(head, tail, count) {
  const natural = head.length + tail.length;
  if (count > natural && head.length && tail.length) {
    const gap = count - natural;
    const middle = Array.from({ length: gap }, (_, i) => mix(head.at(-1), tail[0], (i + 1) / (gap + 1)));
    return [...head, ...middle, ...tail];
  }
  const first = Math.round((count * head.length) / natural);
  const a = resample(head, first);
  const b = resample(tail, count - first);
  // Ek yerindeki fark iki yana yayılır ki tık sesi çıkmasın.
  if (a.length && b.length) {
    const from = a.at(-1);
    const to = b[0];
    for (let k = 0; k < 3; k++) {
      const share = 0.5 * (1 - k / 3);
      const difference = to.map((value, n) => (value - from[n]) * share);
      if (k < a.length) a[a.length - 1 - k] = a[a.length - 1 - k].map((value, n) => value + difference[n]);
      if (k < b.length) b[k] = b[k].map((value, n) => value - difference[n]);
    }
  }
  return b.length ? [...a, ...b] : a;
}

// Bir solukluk sözün karelerini dizer. Ünlüler tam notanın başında başlar, ünsüzler öncesine sığar.
function framesOf(voice, phrase) {
  const { hop, unit } = voice;
  const letters = splitL(`_${phrase.map(({ onset, vowel, coda }) => onset + vowel + coda).join('')}_`);
  const halves = (i) => ({ head: unit(letters[i - 1] + letters[i]).after, tail: unit(letters[i] + letters[i + 1]).before });
  const natural = (i) => {
    const { head, tail } = halves(i);
    return head.length + tail.length;
  };
  const vowels = [...letters].flatMap((letter, i) => (isVowel(letter) ? [i] : []));
  const starts = phrase.map(({ notes }) => Math.round(notes[0].at / hop));
  const last = phrase.at(-1).notes.at(-1);
  const end = Math.round((last.at + last.length) / hop);

  const lengths = new Array(letters.length).fill(0);
  // Arada kalan ünsüzler, iki ünlü arasındaki sürenin en çok yarısını alır.
  const consonants = (from, to, room, stretch = 1) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += natural(i);
    const scale = Math.min(stretch, room / sum);
    for (let i = from; i < to; i++) lengths[i] = Math.max(2, Math.round(natural(i) * scale));
  };
  consonants(1, vowels[0], Infinity);
  vowels.forEach((v, s) => {
    const next = s + 1 < vowels.length ? starts[s + 1] : end;
    const stop = s + 1 < vowels.length ? vowels[s + 1] : letters.length - 1;
    consonants(v + 1, stop, (next - starts[s]) * 0.5, s + 1 < vowels.length ? 1 : LAST);
    lengths[v] = next - starts[s] - lengths.slice(v + 1, stop).reduce((a, b) => a + b, 0);
  });

  const rows = [...unit(letters[0] + letters[1]).before];
  let first = starts[0] - rows.length;
  for (let i = 1; i < vowels[0]; i++) first -= lengths[i];
  for (let i = 1; i < letters.length - 1; i++) {
    const { head, tail } = halves(i);
    rows.push(...join(head, tail, lengths[i]));
  }
  rows.push(...unit(letters.at(-2) + letters.at(-1)).after);
  return { rows, first };
}

// Her karedeki perde (Hz): notalar arasında kayar, uzun notalar titrer (vibrato).
function pitchTrack(phrase, first, count, hop) {
  const notes = phrase.flatMap((syllable) => syllable.notes);
  const sway = Math.random() * 6;
  let k = 0;
  return Float32Array.from({ length: count }, (_, i) => {
    const time = (first + i) * hop;
    while (k + 1 < notes.length && time >= notes[k + 1].at - 0.03) k += 1;
    const { at, midi, length } = notes[k];
    const since = time - at + 0.03;
    const from = k ? notes[k - 1].midi : midi - 1;
    const x = Math.min(1, Math.max(0, since / 0.08));
    let value = from + (midi - from) * x * x * (3 - 2 * x);
    if (length > 0.35) value += 0.35 * Math.min(1, Math.max(0, (since - 0.22) / 0.25)) * Math.sin(2 * Math.PI * 5.4 * since);
    value += 0.06 * Math.sin(time * 7.3 + sway) + 0.05 * Math.sin(time * 17.9 + 2 * sway);
    return 440 * 2 ** ((value - 69) / 12);
  });
}

// Ünlülerde izin verilen en çok hışırtı (bölge bölge); şarkı söyleyen ses konuşandan daha temizdir.
const CLEAN = [0.02, 0.05, 0.12, 0.3, 0.5];

// Uzun hesap sayfayı dondurmasın diye arada tarayıcıya sıra verilir.
let busySince = 0;
async function rest() {
  if (performance.now() - busySince < 25) return;
  await new Promise((resolve) => setTimeout(resolve));
  busySince = performance.now();
}

async function synthesize(voice, { rows, first }, phrase, shift) {
  const { bands, noiseEdges, hop } = voice;
  const step = hop * RATE;
  const pitch = pitchTrack(phrase, first, rows.length, hop);
  const samples = new Float32Array(Math.ceil(rows.length * step) + 2 * SIZE);
  const map = binMap(bands, shift);
  const { tones, hisses, voiced } = loudnessOf(rows, bands, noiseEdges);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);

  // Ses tellerinin her açılışı bir vuruştur; vuruşların sıklığı notayı verir.
  const pulses = [];
  for (let time = 0; time < rows.length - 1; ) {
    const i = Math.floor(time);
    if (voiced[i]) pulses.push({ i, part: time - i, at: time * step, gain: Math.sqrt(RATE / pitch[i]) });
    time += RATE / pitch[i] / step;
  }
  // Hesap karmaşık sayılarla yapılır; gerçek kısma bir vuruş, sanal kısma öbürü konur, iş yarıya iner.
  for (let p = 0; p < pulses.length; p += 2) {
    if (p % 16 === 0) await rest();
    const pair = [pulses[p], pulses[p + 1] ?? { ...pulses[p], gain: 0 }];
    fillLevels(re, map, tones[pair[0].i], tones[pair[0].i + 1], pair[0].part);
    fillLevels(im, map, tones[pair[1].i], tones[pair[1].i + 1], pair[1].part);
    pulsePair(re, im, pair.map(({ at }) => at - Math.floor(at)));
    pair.forEach(({ at, gain }, side) => {
      const start = Math.floor(at);
      const data = side ? im : re;
      for (let n = 0; n < SIZE; n++) samples[start + n] += gain * data[n];
    });
  }

  // Hışırtılar: s, ş, f gibi harfler ve sesin nefesi. Bunlar da ikişer ikişer hesaplanır.
  const size = new Float64Array(SIZE);
  const other = new Float64Array(SIZE);
  for (let i = 0; i < rows.length; i += 2) {
    if (i % 16 === 0) await rest();
    const next = Math.min(i + 1, rows.length - 1);
    re.fill(0);
    im.fill(0);
    for (let n = 0; n < 2 * step; n++) {
      const window = Math.sqrt(3) * Math.sin((Math.PI * n) / (2 * step));
      re[n] = (Math.random() * 2 - 1) * window;
      im[n] = (Math.random() * 2 - 1) * window;
    }
    fft(re, im);
    fillLevels(size, map, hisses[i], hisses[i], 0);
    fillLevels(other, map, hisses[next], hisses[next], 0);
    for (let k = 0; k <= HALF; k++) {
      const m = (SIZE - k) % SIZE;
      const a = Math.exp(size[k]);
      const b = Math.exp(other[k]);
      // Toplamı iki gerçek sesin tayfına ayırır, her birini kendi rengine boyar, yeniden toplar.
      const ar = (a * (re[k] + re[m])) / 2;
      const ai = (a * (im[k] - im[m])) / 2;
      const br = (b * (im[k] + im[m])) / 2;
      const bi = (b * (re[m] - re[k])) / 2;
      re[k] = ar - bi;
      im[k] = ai + br;
      re[m] = ar + bi;
      im[m] = br - ai;
    }
    fft(re, im, true);
    const start = i * step;
    for (let n = 0; n < SIZE; n++) {
      samples[start + n] += re[n];
      if (next > i) samples[start + step + n] += im[n];
    }
  }
  return { start: first * hop, samples };
}

// Karelerin sesli ve hışırtılı paylarının her banttaki gücü, ln(genlik) olarak.
function loudnessOf(rows, bands, noiseEdges) {
  const middles = noiseEdges.slice(1).map((edge, i) => (edge + noiseEdges[i]) / 2);
  const zones = bands.map((f) => between(middles, f));
  const tones = [];
  const hisses = [];
  const voiced = [];
  for (const row of rows) {
    const noise = row.slice(bands.length);
    const clear = noise[0] <= 0.6;
    if (clear) CLEAN.forEach((most, z) => (noise[z] = Math.min(noise[z], most)));
    voiced.push(noise[0] < 0.9);
    const tone = new Float64Array(bands.length);
    const hiss = new Float64Array(bands.length);
    zones.forEach(([z, part], k) => {
      const share = Math.min(1, noise[z] * (1 - part) + noise[z + 1] * part);
      const level = (Math.LN10 / 20) * row[k];
      tone[k] = level + 0.5 * Math.log(Math.max(1e-7, 1 - share));
      hiss[k] = level + 0.5 * Math.log(Math.max(1e-7, share));
    });
    tones.push(tone);
    hisses.push(hiss);
  }
  return { tones, hisses, voiced };
}

// İki karenin arasındaki rengi bantlardan bütün frekanslara yayar.
function fillLevels(out, { band, part }, from, to, t) {
  for (let k = 0; k <= HALF; k++) {
    const b = band[k];
    const low = from[b] + (to[b] - from[b]) * t;
    const high = from[b + 1] + (to[b + 1] - from[b + 1]) * t;
    out[k] = low + (high - low) * part[k];
    if (k && k < HALF) out[SIZE - k] = out[k];
  }
}

const between = (list, f) => {
  let i = 0;
  while (i < list.length - 2 && list[i + 1] < f) i += 1;
  return [i, Math.min(1, Math.max(0, (f - list[i]) / (list[i + 1] - list[i])))];
};

// Her frekansın hangi iki bant arasında kaldığı. shift > 1 sesi incelterek gençleştirir.
function binMap(bands, shift) {
  const places = Array.from({ length: HALF + 1 }, (_, k) => between(bands, (k * RATE) / SIZE / shift));
  return { band: Uint8Array.from(places, ([i]) => i), part: Float64Array.from(places, ([, part]) => part) };
}

// re ve im'deki iki rengi (ln genlik), enerjisi başta toplanan iki doğal vuruşa çevirir (minimum faz).
// Vuruş iki örneğin arasına denk gelebilir; late kadar geciktirilerek tam yerine konur.
function pulsePair(re, im, late) {
  fft(re, im, true);
  for (let n = 1; n < HALF; n++) {
    re[n] *= 2;
    im[n] *= 2;
    re[HALF + n] = 0;
    im[HALF + n] = 0;
  }
  fft(re, im);
  const turn = late.map((value) => (-2 * Math.PI * value) / SIZE);
  for (let k = 0; k <= HALF; k++) {
    const m = (SIZE - k) % SIZE;
    const a = Math.exp((re[k] + re[m]) / 2);
    const b = Math.exp((im[k] + im[m]) / 2);
    const x = (im[k] - im[m]) / 2 + turn[0] * k;
    const y = (re[m] - re[k]) / 2 + turn[1] * k;
    const edge = k === 0 || k === HALF ? 0 : 1;
    const ar = a * Math.cos(x);
    const ai = a * Math.sin(x) * edge;
    const br = b * Math.cos(y);
    const bi = b * Math.sin(y) * edge;
    re[k] = ar - bi;
    im[k] = ai + br;
    re[m] = ar + bi;
    im[m] = br - ai;
  }
  fft(re, im, true);
}

const COS = Float64Array.from({ length: HALF }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = Float64Array.from({ length: HALF }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
const REVERSED = Uint16Array.from({ length: SIZE }, (_, i) => {
  let value = 0;
  for (let bit = 1; bit < SIZE; bit *= 2) value = value * 2 + (i & bit ? 1 : 0);
  return value;
});

// Hızlı Fourier dönüşümü (1024 nokta), yerinde. Ters dönüşüm, iki kısmın yeri değiştirilerek yapılır.
export function fft(re, im, inverse = false) {
  if (inverse) {
    fft(im, re);
    for (let i = 0; i < SIZE; i++) {
      re[i] /= SIZE;
      im[i] /= SIZE;
    }
    return;
  }
  for (let i = 0; i < SIZE; i++) {
    const j = REVERSED[i];
    if (j <= i) continue;
    const x = re[i];
    const y = im[i];
    re[i] = re[j];
    im[i] = im[j];
    re[j] = x;
    im[j] = y;
  }
  // İkişer adım birleştirilir (radix-4); şarkının hazırlanma süresinin çoğu burada geçer.
  for (let quarter = 1; quarter < SIZE; quarter *= 4) {
    const stride = SIZE / (4 * quarter);
    for (let k = 0; k < quarter; k++) {
      const c1 = COS[k * stride];
      const s1 = -SIN[k * stride];
      const c2 = COS[2 * k * stride];
      const s2 = -SIN[2 * k * stride];
      const c3 = c1 * c2 - s1 * s2;
      const s3 = c1 * s2 + s1 * c2;
      for (let a = k; a < SIZE; a += 4 * quarter) {
        const b = a + quarter;
        const c = b + quarter;
        const d = c + quarter;
        // Bit sırası ters olduğu için ikinci dörtlükte 2k, üçüncüde k açısı vardır.
        const bx = re[b] * c2 - im[b] * s2;
        const by = re[b] * s2 + im[b] * c2;
        const cx = re[c] * c1 - im[c] * s1;
        const cy = re[c] * s1 + im[c] * c1;
        const dx = re[d] * c3 - im[d] * s3;
        const dy = re[d] * s3 + im[d] * c3;
        const px = re[a] + bx;
        const py = im[a] + by;
        const qx = re[a] - bx;
        const qy = im[a] - by;
        const rx = cx + dx;
        const ry = cy + dy;
        const tx = cx - dx;
        const ty = cy - dy;
        re[a] = px + rx;
        im[a] = py + ry;
        re[b] = qx + ty;
        im[b] = qy - tx;
        re[c] = px - rx;
        im[c] = py - ry;
        re[d] = qx - ty;
        im[d] = qy + tx;
      }
    }
  }
}
