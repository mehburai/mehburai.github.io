// Şarkıyı çalınabilir hale getirir. Sözler ve notalar API'den gelir; davul, bas ve öteki
// çalgıların sesini tarayıcı kendisi üretir (Web Audio), hazır ses dosyası kullanılmaz.
const RATE = 32000;
const STEPS = 8; // Bir ölçüde 8 adım (sekizlik nota) var.
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

// Her tarzın bir ölçülük eşliği: x çalar, nokta susar.
const STYLES = {
  pop: { kick: 'x..xx...', snare: '..x...x.', hat: 'xxxxxxxx', bass: 'x..xx.x.', chords: 'x..x..x.', chordVoice: 'keys', pad: true },
  rock: { kick: 'x..xx.x.', snare: '..x...x.', hat: 'x.x.x.x.', bass: 'xxxxxxxx', chords: 'x.xx.xx.', chordVoice: 'guitar' },
  dance: { kick: 'x.x.x.x.', snare: '..x...x.', hat: '.x.x.x.x', bass: '.x.x.x.x', chords: 'x..x..x.', chordVoice: 'pluck', pad: true },
  calm: { kick: '', snare: '', hat: '', bass: 'x.......', chords: 'xxxxxxxx', chordVoice: 'keys', arpeggio: true, pad: true },
  retro: { kick: 'x...x...', snare: '..x...x.', hat: 'x.x.x.x.', bass: 'x.xxx.x.', chords: 'xxxxxxxx', chordVoice: 'chip', arpeggio: true },
};

const mod = (a, b) => ((a % b) + b) % b;

// Gamın kaçıncı sesi olduğunu piyano tuşunun numarasına (MIDI) çevirir.
function pitchOf(song, degree, base) {
  const scale = SCALES[song.minor ? 'minor' : 'major'];
  const key = song.key > 6 ? song.key - 12 : song.key;
  return base + key + 12 * Math.floor((degree - 1) / 7) + scale[mod(degree - 1, 7)];
}

// Ölçü başındaki nota akora uymuyorsa yanındaki uyan sese kayar; yoksa kulağı tırmalar.
function fitChord(degree, chord) {
  const distance = mod(degree - chord, 7);
  if ([0, 2, 4].includes(distance)) return degree;
  return distance === 6 ? degree + 1 : degree - 1;
}

// Şarkının planı: hangi ses ne zaman çalar, hangi söz ne zaman yanar. Zamanlar saniyedir.
export function arrange(song) {
  const step = 60 / song.tempo / 2;
  const bar = step * STEPS;
  const style = STYLES[song.style];
  const notes = [];
  const lines = [];
  const play = (voice, midi, at, length, gain) => notes.push({ voice, midi, at, length, gain });
  let now = 0;

  const accompany = (chord, at, { loud, pad, fill }) => {
    const root = pitchOf(song, chord, 36);
    const bass = root > 45 ? root - 12 : root;
    // Akorun sesleri orta bölgede toplanır; akorlar arasında büyük sıçrama olmaz.
    const tones = [0, 2, 4].map((n) => 55 + mod(pitchOf(song, chord + n, 60) - 55, 12)).sort((a, b) => a - b);
    const tune = [...tones, tones[0] + 12];
    for (let i = 0; i < STEPS; i++) {
      const time = at + i * step;
      const accent = i % 4 === 0 ? 1 : 0.8;
      for (const drum of ['kick', 'snare', 'hat']) {
        if (style[drum][i] === 'x' || (fill && drum === 'snare' && style.snare && i > 4)) play(drum, 0, time, 0, accent * loud);
      }
      if (style.bass[i] === 'x') play('bass', bass, time, step * (style.bass[i + 1] === '.' ? 1.8 : 0.9), accent * loud);
      if (style.chords[i] !== 'x') continue;
      if (style.arpeggio) play(style.chordVoice, tune[[0, 1, 2, 3, 2, 1, 2, 1][i]], time, step * 1.5, accent * loud);
      else for (const tone of tones) play(style.chordVoice, tone, time, step * 1.5, accent * loud * 0.7);
    }
    if (pad && style.pad) for (const tone of tones) play('pad', tone, at, bar, loud);
  };

  const sing = (melody, chords, harmony) => {
    let previous = 5;
    melody.forEach((tune, i) => {
      for (let k = 0; k < tune.length; k++) {
        if (tune[k] < '1') continue;
        let length = 1;
        while (tune[k + length] === '-') length += 1;
        const chord = chords[(i * 2 + Math.floor(k / STEPS)) % chords.length];
        let degree = Number(tune[k]);
        // "7 8 1" yazılınca kastedilen, bir oktav aşağı düşmek değil yukarıda kalmaktır.
        if (previous - degree >= 5) degree += 7;
        previous = degree;
        if (k % STEPS === 0) degree = fitChord(degree, chord);
        const at = now + (i * 2 * STEPS + k) * step;
        const gain = k % 4 === 0 ? 1 : 0.85;
        play(song.lead, pitchOf(song, degree, 72), at, length * step * 0.95, gain);
        if (harmony) play(song.lead, pitchOf(song, degree - 2, 72), at, length * step * 0.95, gain * 0.4);
      }
    });
  };

  const section = (part, words, melody, chords, { harmony = false } = {}) => {
    const chorus = part === 'chorus';
    if (chorus && style.kick) play('crash', 0, now, 0, 1);
    for (let i = 0; i < 8; i++) {
      accompany(chords[i % chords.length], now + i * bar, { loud: chorus ? 1 : 0.8, pad: chorus || style.arpeggio, fill: i === 7 });
    }
    sing(melody, chords, harmony);
    words.forEach((text, i) => lines.push({ text, part, at: now + i * 2 * bar, end: now + (i + 1) * 2 * bar }));
    now += 8 * bar;
  };

  for (let i = 0; i < 2; i++) accompany(song.verseChords[i], now + i * bar, { loud: 0.7, fill: i === 1 });
  now += 2 * bar;
  section('verse', song.verse1, song.verseMelody, song.verseChords);
  section('chorus', song.chorus, song.chorusMelody, song.chorusChords);
  section('verse', song.verse2, song.verseMelody, song.verseChords);
  section('chorus', song.chorus, song.chorusMelody, song.chorusChords, { harmony: true });
  // Kapanış: ana akor uzar.
  if (style.kick) for (const drum of ['kick', 'crash']) play(drum, 0, now, 0, 1);
  play('bass', pitchOf(song, 1, 36), now, bar, 1);
  for (const degree of [1, 3, 5]) play('keys', pitchOf(song, degree, 60), now, bar, 0.9);
  play(song.lead, pitchOf(song, 8, 72), now, bar, 0.9);
  now += bar;

  return { notes, lines, duration: now + 2 };
}

// Sohbette duran yazı hali; sonraki sorularda yapay zeka sözleri bilir.
export const songText = ({ title, verse1, chorus, verse2 }) =>
  [title, verse1.join('\n'), chorus.join('\n'), verse2.join('\n')].join('\n\n');

// --- Sesler ---

// tones: [frekans katı, ses düzeyi, sönme süresi (sn)]; sönme yoksa nota boyunca sürer.
// wave: harmoniklerin gücü ya da hazır dalga adı. send: yankıya giden pay.
const VOICES = {
  piano: { wave: [1, 0.55, 0.32, 0.18, 0.12, 0.07, 0.04], tones: [[1, 1, 0.55]], attack: 0.004, release: 0.12, cutoff: 5000, level: 0.42, send: 0.2 },
  flute: { wave: [1, 0.22, 0.12, 0.03], tones: [[1, 1]], attack: 0.045, release: 0.09, cutoff: 5000, level: 0.3, send: 0.3, vibrato: true },
  synth: { wave: 'sawtooth', tones: [[1.004, 0.5], [0.996, 0.5]], attack: 0.01, release: 0.08, cutoff: 2600, level: 0.42, send: 0.22 },
  bells: { wave: 'sine', tones: [[1, 1, 0.7], [2.76, 0.28, 0.25], [5.4, 0.1, 0.08]], attack: 0.002, release: 0.4, cutoff: 9000, level: 0.36, send: 0.3 },
  keys: { wave: [1, 0.45, 0.2, 0.1, 0.05], tones: [[1, 1, 0.4]], attack: 0.005, release: 0.1, cutoff: 2600, level: 0.17, send: 0.15 },
  guitar: { wave: 'sawtooth', tones: [[1.005, 0.5, 0.35], [0.995, 0.5, 0.35]], attack: 0.004, release: 0.06, cutoff: 1900, level: 0.32, send: 0.08 },
  pluck: { wave: 'sawtooth', tones: [[1.006, 0.5, 0.14], [0.994, 0.5, 0.14]], attack: 0.003, release: 0.05, cutoff: 3000, level: 0.38, send: 0.22 },
  chip: { wave: 'square', tones: [[1, 1, 0.12]], attack: 0.002, release: 0.02, cutoff: 6000, level: 0.15, send: 0 },
  pad: { wave: 'sawtooth', tones: [[1.005, 0.5], [0.995, 0.5]], attack: 0.3, release: 0.4, cutoff: 900, level: 0.075, send: 0.3 },
  bass: { wave: [1, 0.6, 0.3, 0.15, 0.08], tones: [[1, 1, 0.9]], attack: 0.006, release: 0.05, cutoff: 700, level: 0.36, send: 0 },
};
// Vurmalılar: gürültü (cutoff üstü duyulur) ve tok ses (tone: başlangıç ve bitiş frekansı).
const DRUMS = {
  kick: { tone: [150, 46], length: 0.26, level: 0.75 },
  snare: { tone: [220, 150], toneLevel: 0.35, noise: 1500, length: 0.17, level: 0.34 },
  hat: { noise: 7000, length: 0.045, level: 0.12 },
  crash: { noise: 4500, length: 1.3, level: 0.16 },
};

// Şarkıyı hesaplar ve WAV dosyası olarak döner. Tarayıcı, sırası gelmemiş notalarla da uğraştığı
// için bütün şarkı tek seferde çok yavaş hesaplanır; kısa parçalar hesaplanıp üst üste eklenir.
export async function renderSong(song) {
  const { notes, duration } = arrange(song);
  const pieceLength = (60 / song.tempo) * 8; // 2 ölçü
  const pieces = Array.from({ length: Math.ceil(duration / pieceLength) }, (_, i) =>
    notes.filter(({ at }) => Math.floor(at / pieceLength + 1e-6) === i),
  );
  const mix = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(duration * RATE), sampleRate: RATE });
  const parts = 4;
  for (let i = 0; i < pieces.length; i += parts) {
    const rendered = await Promise.all(pieces.slice(i, i + parts).map((piece, k) => renderPiece(piece, (i + k) * pieceLength)));
    rendered.forEach((buffer, k) => buffer && addTo(mix, buffer, Math.round((i + k) * pieceLength * RATE)));
  }

  // Son adım bütün şarkıya birden uygulanır: yüksek yerler bastırılır, sesler birbirine kaynaşır.
  const ctx = new OfflineAudioContext(2, mix.length, RATE);
  const source = new AudioBufferSourceNode(ctx, { buffer: mix });
  source.connect(new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 4, attack: 0.004, release: 0.18 })).connect(ctx.destination);
  source.start();
  return toWav(await ctx.startRendering());
}

function addTo(mix, buffer, offset) {
  for (let c = 0; c < 2; c++) {
    const out = mix.getChannelData(c);
    const data = buffer.getChannelData(c);
    const end = Math.min(data.length, out.length - offset);
    for (let i = 0; i < end; i++) out[offset + i] += data[i];
  }
}

// start: parçanın şarkıdaki yeri. Son notanın yankısı bitene kadar hesaplanır.
async function renderPiece(notes, start) {
  if (!notes.length) return null;
  const length = Math.max(...notes.map((note) => note.at + note.length)) - start + 2.2;
  const ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
  const noise = noiseBuffer(ctx, 2, () => 1);
  const echo = new ConvolverNode(ctx, { buffer: noiseBuffer(ctx, 1.8, (t) => Math.exp(-t * 3.6)) });
  echo.connect(ctx.destination);

  const buses = {};
  const busOf = (name, { wave, cutoff, level, send }) => {
    if (buses[name]) return buses[name];
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff, Q: 0.5 });
    const bus = new GainNode(ctx, { gain: level });
    filter.connect(bus).connect(ctx.destination);
    if (send) bus.connect(new GainNode(ctx, { gain: send })).connect(echo);
    const periodic = Array.isArray(wave) && ctx.createPeriodicWave(new Float32Array(wave.length + 1), Float32Array.of(0, ...wave));
    return (buses[name] = { input: filter, wave: periodic });
  };

  for (const note of notes) {
    const local = { ...note, at: Math.max(0, note.at - start) };
    if (DRUMS[note.voice]) drum(ctx, ctx.destination, noise, local);
    else tone(ctx, busOf(note.voice, VOICES[note.voice]), local);
  }
  return ctx.startRendering();
}

function tone(ctx, bus, { voice, midi, at, length, gain }) {
  const { wave, tones, attack, release, vibrato } = VOICES[voice];
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const end = at + Math.max(length, attack * 1.5);
  for (const [ratio, level, fade] of tones) {
    const envelope = new GainNode(ctx, { gain: 0 });
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain * level, at + attack);
    if (fade) envelope.gain.setTargetAtTime(0, at + attack, fade);
    envelope.gain.setTargetAtTime(0, end, release / 3);
    const osc = new OscillatorNode(ctx, { frequency: frequency * ratio, ...(!bus.wave && { type: wave }) });
    if (bus.wave) osc.setPeriodicWave(bus.wave);
    if (vibrato && length > 0.3) {
      const sway = new OscillatorNode(ctx, { frequency: 5.2 });
      const depth = new GainNode(ctx, { gain: 0 });
      depth.gain.setValueAtTime(0, at + 0.15);
      depth.gain.linearRampToValueAtTime(12, at + 0.4);
      sway.connect(depth).connect(osc.detune);
      sway.start(at);
      sway.stop(end + release * 2);
    }
    osc.connect(envelope).connect(bus.input);
    osc.start(at);
    osc.stop(end + release * 2);
  }
}

function drum(ctx, out, noise, { voice, at, gain }) {
  const { tone: sweep, toneLevel = 1, noise: cutoff, length, level } = DRUMS[voice];
  const hit = (source, amount) => {
    const envelope = new GainNode(ctx, { gain: 0 });
    envelope.gain.setValueAtTime(gain * level * amount, at);
    envelope.gain.setTargetAtTime(0, at, length / 4);
    source.connect(envelope).connect(out);
  };
  if (sweep) {
    const osc = new OscillatorNode(ctx);
    osc.frequency.setValueAtTime(sweep[0], at);
    osc.frequency.exponentialRampToValueAtTime(sweep[1], at + length / 3);
    osc.start(at);
    osc.stop(at + length * 1.5);
    hit(osc, toneLevel);
  }
  if (cutoff) {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise });
    const filter = new BiquadFilterNode(ctx, { type: 'highpass', frequency: cutoff });
    source.connect(filter);
    source.start(at, 0, Math.min(length * 1.5, noise.duration));
    hit(filter, 1);
  }
}

function noiseBuffer(ctx, seconds, loudness) {
  const buffer = ctx.createBuffer(2, seconds * RATE, RATE);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * loudness(i / RATE);
  }
  return buffer;
}

// Sesi 16 bitlik WAV yapar; en yüksek yeri hep aynı düzeye getirir.
export function toWav(buffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  let peak = 0;
  for (const data of channels) for (const value of data) peak = Math.max(peak, Math.abs(value));
  const scale = peak ? (0.89 * 32767) / peak : 0;
  const samples = new Int16Array(buffer.length * channels.length);
  channels.forEach((data, c) => {
    for (let i = 0; i < data.length; i++) samples[i * channels.length + c] = data[i] * scale;
  });
  const header = new DataView(new ArrayBuffer(44));
  const text = (at, value) => [...value].forEach((char, i) => header.setUint8(at + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  header.setUint32(4, 36 + samples.byteLength, true);
  text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels.length, true);
  header.setUint32(24, buffer.sampleRate, true);
  header.setUint32(28, buffer.sampleRate * channels.length * 2, true);
  header.setUint16(32, channels.length * 2, true);
  header.setUint16(34, 16, true);
  text(36, 'data');
  header.setUint32(40, samples.byteLength, true);
  return new Blob([header, samples], { type: 'audio/wav' });
}

// Hazırlanan şarkıların adresleri. Kaydedilmezler: notalardan yeniden üretmek kolay, dosyaları büyük.
const urls = new Map();
let queue = Promise.resolve();

export function songUrl(song) {
  if (!urls.has(song.id)) {
    // Birden çok şarkı varsa sırayla hazırlanır, telefonun belleği dolmasın.
    const url = queue.then(() => renderSong(song)).then((blob) => URL.createObjectURL(blob));
    urls.set(song.id, url);
    queue = url.catch(() => urls.delete(song.id));
  }
  return urls.get(song.id);
}

export function forgetSongs(ids = [...urls.keys()]) {
  for (const id of ids) {
    urls.get(id)?.then(URL.revokeObjectURL, () => {});
    urls.delete(id);
  }
}
