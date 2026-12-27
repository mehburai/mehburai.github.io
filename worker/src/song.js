import { errorResponse, readJson, TOO_LONG, withLimit } from './chat.js';
import { areLyricsSuitable, spellLyrics, writeSong } from './model.js';
import { parseMessages } from './validate.js';

const KEYS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const STYLES = ['pop', 'rock', 'dance', 'calm', 'retro'];
const LEADS = ['piano', 'flute', 'synth', 'bells'];
// Kulağa hoş gelen akor sıraları (gamın kaçıncı sesi). Model bunları kendisi seçince hep aynısını yazıyor.
const CHORDS = {
  major: [[1, 5, 6, 4], [1, 6, 4, 5], [6, 4, 1, 5], [1, 4, 6, 5], [4, 5, 1, 6], [1, 3, 4, 5]],
  minor: [[1, 6, 3, 7], [1, 7, 6, 7], [1, 4, 6, 7], [6, 7, 1, 1], [1, 3, 7, 4]],
};
const SECTION = /^(VERSE 1|CHORUS|VERSE 2|VERSE MELODY|CHORUS MELODY):$/i;
const LINES = 4;
const BAR = 8;
const MAX_LINE = 100;

// Şarkı yazar: sözler ve notalar modelden gelir, sözler gösterilmeden önce denetlenir.
export async function handleSong(request, env) {
  const body = await readJson(request);
  if (body === TOO_LONG) return errorResponse('too_long');
  // Şarkı isteği de bir mesajdır; aynı kurallarla denetlenir.
  const parsed = parseMessages({ messages: [{ role: 'user', content: body?.prompt }] });
  if (!parsed.ok) return errorResponse(parsed.error);

  return withLimit(request, env, 'song', async () => {
    const answer = await writeSong(env, parsed.messages[0].content);
    if (/^\W*NO\b/i.test(answer)) return errorResponse('unsafe');
    const song = parseSong(answer);
    // Hata fırlatılmaz: fırlatılsa hak geri verilir, bilerek bozuk şarkı yazdıran sınırsız kullanırdı.
    if (!song) return errorResponse('service');
    const lyrics = [song.title, ...song.verse1, ...song.chorus, ...song.verse2].join('\n');
    if (!(await areLyricsSuitable(env, lyrics))) return errorResponse('unsafe');
    const { language, ...sheet } = song;
    if (!/^(turkish|türkçe|$)/i.test(language)) sheet.spoken = await spokenLyrics(env, song);
    return Response.json({ song: sheet }, { headers: { 'Cache-Control': 'no-store' } });
  });
}

// Sözlerin okunuşu; alınamazsa undefined döner ve sözler yazıldığı gibi okunur, şarkı yine de gelir.
async function spokenLyrics(env, { verse1, chorus, verse2 }) {
  const answer = await spellLyrics(env, [...verse1, ...chorus, ...verse2].join('\n')).catch(() => '');
  // Çift yazılan ünlü iki hece okunur; "triiz" yerine "triz" gerekir.
  const lines = answer
    .split('\n')
    .map((value) => value.trim().replace(/([aeıioöuü])\1+/gi, '$1').slice(0, MAX_LINE))
    .filter(Boolean);
  if (lines.length !== 3 * LINES) return undefined;
  return { verse1: lines.slice(0, 4), chorus: lines.slice(4, 8), verse2: lines.slice(8) };
}

// Modelin yazdığı şarkıyı denetler ve sayılara çevirir. Küçük hataları düzeltir;
// sözü ya da melodisi eksikse null döner.
export function parseSong(text, random = Math.random) {
  const lines = text.split('\n').map((value) => value.replace(/[*#`]/g, '').trim()).filter(Boolean);
  const field = (name) => lines.find((value) => value.toUpperCase().startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? '';
  const choice = (name, options) => options.find((option) => field(name).toLowerCase().startsWith(option)) ?? options[0];
  const section = (name) => {
    const start = lines.findIndex((value) => value.toUpperCase() === `${name}:`) + 1;
    const end = lines.findIndex((value, i) => i >= start && SECTION.test(value));
    return start ? lines.slice(start, end < 0 ? undefined : end) : [];
  };
  // Sözlerin yerine yanlışlıkla nota yazılmışsa satır sayılmaz.
  const words = (name) =>
    section(name).filter((value) => /\p{L}{2}/u.test(value)).slice(0, LINES).map((value) => value.slice(0, MAX_LINE));

  const lyrics = { verse1: words('VERSE 1'), chorus: words('CHORUS'), verse2: words('VERSE 2') };
  const tunes = { verseMelody: tune(section('VERSE MELODY')), chorusMelody: tune(section('CHORUS MELODY')) };
  const title = field('TITLE').slice(0, MAX_LINE);
  if (!title || Object.values(lyrics).some((list) => list.length < LINES) || !tunes.verseMelody || !tunes.chorusMelody) {
    return null;
  }

  const minor = /minor/i.test(field('KEY'));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const verseChords = pick(CHORDS[minor ? 'minor' : 'major']);
  return {
    title,
    language: field('LANGUAGE'),
    tempo: Math.min(150, Math.max(70, parseInt(field('TEMPO'), 10) || 110)),
    key: KEYS[field('KEY')[0]?.toUpperCase()] ?? 0,
    minor,
    style: choice('STYLE', STYLES),
    lead: choice('LEAD', LEADS),
    verseChords,
    chorusChords: pick(CHORDS[minor ? 'minor' : 'major'].filter((chords) => chords !== verseChords)),
    ...lyrics,
    ...tunes,
  };
}

// "3-34-5--|2---..1-" satırlarını dört dizenin melodisine çevirir: her dize 2 ölçü, 16 adım.
// Ölçüler ayrı ayrı tamamlanır ki eksik yazılan biri sonrakini kaydırmasın.
function tune(lines) {
  const bars = lines
    .flatMap((value) => value.replaceAll("1'", '8').split('|'))
    .map((value) => value.replace(/[^1-8.-]/g, ''))
    .filter((value) => /[1-8]/.test(value))
    .map((value) => value.slice(0, BAR).padEnd(BAR, '-'));
  if (bars.length < LINES) return null;
  // Az ölçü yazılmışsa baştan tekrarlanır.
  const pairs = Array.from({ length: LINES }, (_, i) => [bars[(i * 2) % bars.length], bars[(i * 2 + 1) % bars.length]]);
  // Model bazen aynı melodiyi dört kez yazar; üçüncü dizede iki ölçü yer değiştirir, şarkı tekdüze kalmaz.
  if (new Set(pairs.map(String)).size === 1) pairs[2].reverse();
  return pairs.map((pair) => pair.join(''));
}
