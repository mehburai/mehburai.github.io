// Görseli, şarkıyı ve videoyu seçilen dosya türüne çevirir. Tarayıcının yapamadığı tür hiç sunulmaz.
import { encodeGif } from './gif.js';

const LAMEJS = '/vendor/lamejs/lamejs.js';
// Yürüyen hayvanın 7 adımı; dosya başa dönünce adım yarıda kesilmez.
const VIDEO_SECONDS = 6.65;
const GIF = { width: 480, height: 270, delay: 8 };

// Her tür: { type: dosya uzantısı, make: dosyayı Blob olarak hazırlar }.
export function imageFormats(blob) {
  const as = (type, mime) => ({ type, make: () => redraw(blob, mime) });
  const small = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const webp = small.toDataURL('image/webp').startsWith('data:image/webp');
  return [{ type: 'jpg', make: async () => blob }, as('png', 'image/png'), ...(webp ? [as('webp', 'image/webp')] : [])];
}

async function redraw(blob, mime) {
  const bitmap = await createImageBitmap(blob);
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const file = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.92));
  if (!file) throw new Error('no image');
  return file;
}

export const songFormats = (wav) => [
  { type: 'mp3', make: () => toMp3(wav) },
  { type: 'wav', make: async () => wav },
];

// wav: song.js'in yazdığı dosya; 44 baytlık başlığın ardından sol ve sağ kanal sırayla gelir.
async function toMp3(wav) {
  const { Mp3Encoder } = await import(/* @vite-ignore */ LAMEJS);
  const buffer = await wav.arrayBuffer();
  const [channels, rate] = [new DataView(buffer).getUint16(22, true), new DataView(buffer).getUint32(24, true)];
  const samples = new Int16Array(buffer, 44);
  const encoder = new Mp3Encoder(channels, rate, 192);
  const parts = [];
  const step = 1152 * 40;
  for (let start = 0; start < samples.length / channels; start += step) {
    const length = Math.min(step, samples.length / channels - start);
    const sides = Array.from({ length: channels }, (_, c) => Int16Array.from({ length }, (_, i) => samples[(start + i) * channels + c]));
    parts.push(new Uint8Array(encoder.encodeBuffer(...sides)));
    // Sayfa donmasın diye arada tarayıcıya nefes aldırılır.
    await new Promise((resolve) => setTimeout(resolve));
  }
  parts.push(new Uint8Array(encoder.flush()));
  return new Blob(parts, { type: 'audio/mpeg' });
}

const VIDEO_TYPES = {
  mp4: ['video/mp4;codecs=avc1.42E01F', 'video/mp4'],
  webm: ['video/webm;codecs=vp9', 'video/webm'],
};

// play: videoyu oynatır ya da durdurur. make(tuval, steady): aynı videoyu başka bir tuvalde kurar, { draw(saniye), dispose }
// döner; steady ise kalitesi sabit kalır.
export function videoFormats(canvas, { play, make }) {
  const recorded = Object.entries(VIDEO_TYPES).flatMap(([type, mimes]) => {
    const mimeType = mimes.find((mime) => globalThis.MediaRecorder?.isTypeSupported(mime));
    if (!mimeType) return [];
    return { type, make: () => (play(true), record(canvas, mimeType)) };
  });
  return [...recorded, { type: 'gif', make: () => (play(false), toGif(make).finally(() => play(true))) }];
}

// Oynayan tuvali kaydeder.
async function record(canvas, mimeType) {
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const parts = [];
  recorder.addEventListener('dataavailable', ({ data }) => parts.push(data));
  const stopped = new Promise((resolve, reject) => {
    recorder.addEventListener('stop', resolve);
    recorder.addEventListener('error', reject);
  });
  recorder.start();
  setTimeout(() => recorder.stop(), VIDEO_SECONDS * 1000);
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(parts, { type: mimeType.split(';')[0] });
}

// Kareler ekranda görünmeyen küçük bir tuvale çizilir: yavaş telefonda da çabuk biter, izlenen video zıplamaz.
async function toGif(make) {
  const { width, height, delay } = GIF;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const copy = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  const show = make(canvas, true);
  const frames = [];
  try {
    for (let i = 0; i < (VIDEO_SECONDS * 100) / delay; i++) {
      show.draw((i * delay) / 100);
      copy.drawImage(canvas, 0, 0);
      frames.push(copy.getImageData(0, 0, width, height).data);
      await new Promise((resolve) => setTimeout(resolve));
    }
  } finally {
    show.dispose();
  }
  return encodeGif(frames, width, height, delay);
}
