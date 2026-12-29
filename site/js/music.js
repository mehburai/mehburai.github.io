// Videonun müziği: şarkının nakaratından kesilen, başı ve sonu yumuşatılmış parça.
import { readWav } from './save.js';
import { arrange, songUrl, toWav } from './song.js';

// Kayıt canlı yapılır, 20 saniyelik video 20 saniyede kaydedilir; daha uzunu sıkıcı olur.
const LONGEST = 20;
const FADE_IN = 0.03;
const FADE_OUT = 0.7;

// Nakaratın süreye sığan tam satırları: { from, to } (saniye). lines: arrange() ile gelen satırlar.
export function pickClip(lines) {
  const first = lines.findIndex(({ part }) => part === 'chorus');
  const { at: from } = lines[first];
  let to = lines[first].end;
  for (const line of lines.slice(first + 1)) {
    if (line.part !== 'chorus' || line.end - from > LONGEST) break;
    to = line.end;
  }
  return { from, to };
}

// { url: çalınacak dosya, buffer: kayda karışacak ses, seconds } döner.
export async function clipOf(song) {
  const { file } = await songUrl(song);
  const { samples, channels, rate } = readWav(await file.arrayBuffer());
  const { from, to } = pickClip(arrange(song).lines);
  const [start, length] = [Math.round(from * rate), Math.round((to - from) * rate)];
  const buffer = new AudioBuffer({ numberOfChannels: channels, length, sampleRate: rate });
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const gain = Math.min(1, i / (FADE_IN * rate), (length - i) / (FADE_OUT * rate));
      data[i] = ((samples[(start + i) * channels + c] ?? 0) / 32768) * gain;
    }
  }
  return { url: URL.createObjectURL(toWav(buffer)), buffer, seconds: length / rate };
}
