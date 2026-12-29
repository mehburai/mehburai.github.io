// Görseli, şarkıyı ve videoyu seçilen dosya türüne çevirir. Tarayıcının yapamadığı tür hiç sunulmaz.
import { bytesOf } from './bytes.js';
import { encodeGif } from './gif.js';
import { toBmp, toIco, toPdf, toPsd, toSvg, toTga, toTiff } from './image-files.js';
import { toAiff, toAu, toCaf, toFlac } from './sound-files.js';
import { toAvi, toMovingPng, toMovingWebp } from './video-files.js';

const LAMEJS = '/vendor/lamejs/lamejs.js';
const MEDIABUNNY = '/vendor/mediabunny/mediabunny.min.mjs';
// Yürüyen hayvanın 7 adımı; dosya başa dönünce adım yarıda kesilmez.
export const VIDEO_SECONDS = 6.65;
// delay: kareler arası süre, saniyenin yüzde biri.
const SMALL = { width: 480, height: 270, delay: 8 };
const MEDIUM = { width: 640, height: 360, delay: 5 };
const ICON = 256;

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

async function fileOf(canvas, mime) {
  const file = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.92));
  if (file?.type !== mime) throw new Error('no image');
  return file;
}

const canWrite = (mime) => newCanvas(1, 1).toDataURL(mime).startsWith(`data:${mime}`);

// Her tür: { type: düğmedeki ad, ext: dosya uzantısı (yazılmazsa type), make: dosyayı Blob olarak hazırlar }.
export function imageFormats(blob) {
  const as = (mime) => async () => fileOf(await opened(blob), mime);
  const from = (write) => async () => {
    const canvas = await opened(blob);
    const { width, height } = canvas;
    return write(canvas.getContext('2d').getImageData(0, 0, width, height));
  };
  const around = (write) => async () => {
    const canvas = await opened(blob);
    return write(await fileOf(canvas, 'image/jpeg'), canvas);
  };
  return [
    { type: 'jpg', make: async () => blob },
    { type: 'png', make: as('image/png') },
    // Bu üçünü yalnızca bazı tarayıcılar yazabilir.
    ...['webp', 'avif', 'heic'].filter((type) => canWrite(`image/${type}`)).map((type) => ({ type, make: as(`image/${type}`) })),
    { type: 'gif', make: from(({ data, width, height }) => encodeGif([data], width, height, 0)) },
    { type: 'pdf', make: around(toPdf) },
    { type: 'svg', make: around(toSvg) },
    { type: 'bmp', make: from(toBmp) },
    { type: 'tiff', make: from(toTiff) },
    { type: 'ico', make: async () => toIco(await fileOf(await opened(blob, ICON), 'image/png'), ICON) },
    { type: 'psd', make: from(toPsd) },
    { type: 'tga', make: from(toTga) },
  ];
}

// Görseli tuvale çizer. side verilirse o boyda bir karenin ortasına sığdırır.
async function opened(blob, side) {
  const bitmap = await createImageBitmap(blob);
  const scale = side ? side / Math.max(bitmap.width, bitmap.height) : 1;
  const [width, height] = [bitmap.width * scale, bitmap.height * scale];
  const canvas = newCanvas(side ?? width, side ?? height);
  canvas.getContext('2d').drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  bitmap.close();
  return canvas;
}

// Türü değiştirir. Video yeniden sıkıştırılmaz, görüntü aynen yeni dosyaya taşınır.
async function convert(blob, format, type, options) {
  const bunny = await import(/* @vite-ignore */ MEDIABUNNY);
  const input = new bunny.Input({ source: new bunny.BlobSource(blob), formats: bunny.ALL_FORMATS });
  const output = new bunny.Output({ format: new bunny[`${format}OutputFormat`](), target: new bunny.BufferTarget() });
  const conversion = await bunny.Conversion.init({ input, output, ...options });
  // Ses ya da görüntü yeni dosyaya sığmıyorsa eksik dosya verilmez.
  if (!conversion.isValid || conversion.discardedTracks.length) throw new Error('no conversion');
  await conversion.execute();
  return new Blob([output.target.buffer], { type });
}

export async function songFormats(wav) {
  const can = async (codec) => {
    const config = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192_000 };
    return Boolean(await globalThis.AudioEncoder?.isConfigSupported(config).then(({ supported }) => supported, () => false));
  };
  const [aac, opus] = await Promise.all([can('mp4a.40.2'), can('opus')]);
  const coded = (codec, format, type) => () => convert(wav, format, type, { audio: { codec, sampleRate: 48000, bitrate: 192_000 } });
  const from = (write) => async () => write(readWav(await wav.arrayBuffer()));
  return [
    { type: 'mp3', make: () => toMp3(wav) },
    { type: 'wav', make: async () => wav },
    ...(aac ? [{ type: 'm4a', make: coded('aac', 'Mp4', 'audio/mp4') }, { type: 'aac', make: coded('aac', 'Adts', 'audio/aac') }] : []),
    { type: 'flac', make: from(toFlac) },
    ...(opus
      ? [
          { type: 'ogg', make: coded('opus', 'Ogg', 'audio/ogg') },
          { type: 'opus', make: coded('opus', 'Ogg', 'audio/ogg') },
          { type: 'weba', make: coded('opus', 'WebM', 'audio/webm') },
          { type: 'mka', make: coded('opus', 'Mkv', 'audio/x-matroska') },
        ]
      : []),
    { type: 'aiff', make: from(toAiff) },
    { type: 'caf', make: from(toCaf) },
    { type: 'au', make: from(toAu) },
  ];
}

// song.js'in yazdığı dosya: 44 baytlık başlığın ardından sol ve sağ kanal sırayla gelir.
export function readWav(buffer) {
  const head = new DataView(buffer);
  return { channels: head.getUint16(22, true), rate: head.getUint32(24, true), samples: new Int16Array(buffer, 44) };
}

async function toMp3(wav) {
  const { Mp3Encoder } = await import(/* @vite-ignore */ LAMEJS);
  const { channels, rate, samples } = readWav(await wav.arrayBuffer());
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

// Tercih sırasıyla. İlk MP4 (H.264 görüntü, AAC ses) her yerde açılır.
const VIDEO_TYPES = {
  mp4: ['video/mp4;codecs=avc1.42E01F', 'video/mp4'],
  webm: ['video/webm;codecs=vp9', 'video/webm'],
};
const SOUND_TYPES = {
  mp4: ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4'],
  webm: ['video/webm;codecs=vp9,opus', 'video/webm'],
};

// play: videoyu oynatır ya da durdurur. make(tuval, steady): aynı videoyu başka bir tuvalde kurar, { draw(saniye), dispose }
// döner; steady ise kalitesi sabit kalır. music: videonun müziği (music.js), yoksa undefined.
export function videoFormats(canvas, { play, make, music }) {
  const types = music ? SOUND_TYPES : VIDEO_TYPES;
  const [mp4, webm] = Object.values(types).map((mimes) => mimes.find((mime) => globalThis.MediaRecorder?.isTypeSupported(mime)));
  const recorded = (mimeType) => () => (play(true), record(canvas, mimeType, music));
  // Önce kaydedilir, sonra dosyanın türü değişir.
  const moved = (mimeType, format, type, brand) => async () => {
    const file = await convert(await recorded(mimeType)(), format, type);
    // MP4 ailesinde dosyanın türü 8. baytta yazar.
    return brand ? new Blob([file.slice(0, 8), brand, file.slice(12)], { type }) : file;
  };
  const drawn = (size, take, write) => () => (play(false), drawFrames(make, size, take).then((frames) => write(frames, size)).finally(() => play(true)));
  const pictures = (mime) => async (context) => bytesOf(await fileOf(context.canvas, mime));
  // MOV dışındaki bu türler yalnızca H.264 görüntüyle her yerde açılır.
  const h264 = mp4 === types.mp4[0];
  // Resimlerden yapılan türlerde ses olmaz.
  const silent = Boolean(music);
  return [
    ...(mp4 ? [{ type: 'mp4', make: recorded(mp4) }] : []),
    ...(webm ? [{ type: 'webm', make: recorded(webm) }] : []),
    ...(mp4 ? [{ type: 'mov', make: moved(mp4, 'Mov', 'video/quicktime') }] : []),
    ...(mp4 || webm ? [{ type: 'mkv', make: moved(h264 || !webm ? mp4 : webm, 'Mkv', 'video/x-matroska') }] : []),
    { type: 'avi', silent, make: drawn(MEDIUM, pictures('image/jpeg'), toAvi) },
    ...(h264
      ? [
          { type: 'm4v', make: moved(mp4, 'Mp4', 'video/x-m4v', 'M4V ') },
          { type: '3gp', make: moved(mp4, 'Mp4', 'video/3gpp', '3gp6') },
          { type: 'ts', make: moved(mp4, 'MpegTs', 'video/mp2t') },
        ]
      : []),
    { type: 'gif', silent, make: drawn(SMALL, pixelsOf, (frames, { width, height, delay }) => encodeGif(frames, width, height, delay)) },
    ...(canWrite('image/webp') ? [{ type: 'webp', silent, make: drawn(SMALL, pictures('image/webp'), toMovingWebp) }] : []),
    // Hareketli PNG'nin uzantısı da .png'dir; .apng dosyasını çoğu program tanımaz.
    { type: 'apng', ext: 'png', silent, make: drawn(SMALL, pictures('image/png'), toMovingPng) },
  ];
}

const pixelsOf = (context) => context.getImageData(0, 0, context.canvas.width, context.canvas.height).data;

// Oynayan tuvali, varsa müziğiyle kaydeder. Safari sesi ancak düğmeye basıldığı anda açar; önünde bekleme olmamalı.
async function record(canvas, mimeType, music) {
  const stream = canvas.captureStream(30);
  const sound = music && new AudioContext();
  const source = sound && new AudioBufferSourceNode(sound, { buffer: music.buffer });
  if (sound) {
    const out = sound.createMediaStreamDestination();
    source.connect(out);
    source.connect(sound.destination);
    stream.addTrack(out.stream.getAudioTracks()[0]);
    await sound.resume();
  }
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const parts = [];
  recorder.addEventListener('dataavailable', ({ data }) => parts.push(data));
  const stopped = new Promise((resolve, reject) => {
    recorder.addEventListener('stop', resolve);
    recorder.addEventListener('error', reject);
  });
  try {
    recorder.start();
    source?.start();
    setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), (music?.seconds ?? VIDEO_SECONDS) * 1000);
    await stopped;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    sound?.close();
  }
  return new Blob(parts, { type: mimeType.split(';')[0] });
}

// Kareler ekranda görünmeyen küçük bir tuvale çizilir: yavaş telefonda da çabuk biter, izlenen video zıplamaz.
// take: çizilen kareyi saklanacak hale getirir.
async function drawFrames(make, { width, height, delay }, take) {
  const canvas = newCanvas(width, height);
  const copy = newCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true });
  const show = make(canvas, true);
  const frames = [];
  try {
    for (let i = 0; i < (VIDEO_SECONDS * 100) / delay; i++) {
      show.draw((i * delay) / 100);
      copy.drawImage(canvas, 0, 0);
      frames.push(await take(copy));
      await new Promise((resolve) => setTimeout(resolve));
    }
  } finally {
    show.dispose();
  }
  return frames;
}
