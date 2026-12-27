import { POSE } from './pose.js';
import { CHECK_PROMPT, LYRICS_REVIEW_PROMPT, REVIEW_PROMPT, songPrompt, SPOKEN_PROMPT, SYSTEM_PROMPT, VIDEO_PROMPT } from './prompt.js';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const DRAW_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const MOCK_REPLY = 'Bu bir **deneme cevabı**. Gerçek yapay zeka henüz bağlı değil ama yazı ağ üzerinden parça parça geliyor.';
// Deneme modunun resmi: koyu zeminde cyan bir daire.
const MOCK_PICTURE =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCABAAEADASIAAhEBAxEB/8QAGQABAQEBAQEAAAAAAAAAAAAAAAUEAgYB/8QALBAAAgEDAwIEBQUAAAAAAAAAAQIAAwURBBJhITEigaHBBhNRkfAjQUJxsf/EABkBAAIDAQAAAAAAAAAAAAAAAAABAgQGA//EAB4RAAIDAAIDAQAAAAAAAAAAAAECAAMREjETMlFB/9oADAMBAAIRAxEAPwDycRElCIia6Ft1moXdToMVwCC3hBz9M94AE9SLMqjWOTJE21bVrqS7m07EZx4cMfSYoEEdxK6v6nYiIhJxETXbKI1FwoU2xtLZIIyDjrj0gBpyRZgqlj+SvZrR8rbqdUv6ndEP8eTz/n99rcRLyqFGCZi21rW5NEl3e1DWKa1EAagDyfg88/gqRGyhhhirsapuSzwbKVYqwIYHBB7ifJSv1EUbkxXGKih8AYx+3tnzk2UWGHJpq38iBvsTbaKgpXPTswJBbb05GPeYoiBw7G681K/Z72JLtF1GsUUaxA1AHk/I54/BUl9WDDRMxZW1TcWiImG53JNBSwMNWYeFPc8QJAGmJEaxuK9yJ8Q1A9y2gHNNApz9/eS51UdqlRqjnLMSSfqTOZRY6dmnqTxoF+RERFOk+qxVgykhgcgjuJRoXzW0V2llqjAA3jqPtj1k2IwxHU5vWlnsNlSrf9a64X5dM57qvX1zJru9Ry9Rmdj3LHJM5iBYnuCVJX6jIiIinSf/2Q==';
// Deneme modunun şarkısı.
const MOCK_SONG = `TITLE: Deneme Şarkısı
LANGUAGE: Turkish
TEMPO: 120
KEY: C major
STYLE: pop
LEAD: piano
VERSE 1:
Bu bir deneme şarkısı
Notalar sırayla gelir
Gerçek yapay zeka uyur
Tarayıcı bunu çalar
CHORUS:
La la la deneme
La la la söyle
La la la bir daha
La la la böyle
VERSE 2:
İkinci kıta da burada
Davullar ona eşlik eder
Bas gitar alttan yürür
Şarkı böylece biter
VERSE MELODY:
3-345-3-|2-232--.
1-123-5-|4-321--.
3-345-3-|2-232--.
1-123-2-|1---1--.
CHORUS MELODY:
6-6-8-6-|5-565--.
5-5-8-5-|6-533--.
6-6-8-6-|5-567--.
8-7-6-5-|8---8--.`;

// Şarkının ilk ölçüleri rastgele verilir; yoksa model hep benzer melodiler yazıyor.
const VERSE_STARTS = ['3--34-5-', '5-5-3-21', '1-3-5---', '5-653-2-', '3-2-1-23', '.1123-5-', '5--4--3-', '2-3-5-3-', '1-1-5-5-', '3---2-1-'];
const CHORUS_STARTS = ['8--7--5-', '6-6-5-3-', '5-5-6-8-', '5-8---7-', '8-8-7-65', '.5568-6-', '6---5-6-', '4-5-6-8-', '8-5-6-5-', '5--6--8-'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Düşünme modu günlük hakkı hızlı bitirir.
const FAST = { chat_template_kwargs: { enable_thinking: false } };

const imagePart = (url) => ({ type: 'image_url', image_url: { url } });
function withAttachment({ role, content, image, file }) {
  if (image) return { role, content: [{ type: 'text', text: content }, imagePart(image)] };
  if (!file) return { role, content };
  // Bölümün adı her istekte değişir: dosyayı yazan kişi onu bilemez, bu yüzden bölümü içeriden
  // kapatıp yazısını kullanıcı mesajı gibi gösteremez.
  const tag = `dosya-${crypto.randomUUID()}`;
  const name = file.name.replace(/["<>\s]+/g, ' ').trim();
  return { role, content: `${content}\n\n<${tag} ad="${name}">\n${file.text}\n</${tag}>` };
}

export async function runModel(env, messages) {
  if (env.MOCK_AI === 'true') return mockStream();
  return env.AI.run(MODEL, {
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages.map(withAttachment)],
    stream: true,
    max_completion_tokens: 500,
    ...FAST,
  });
}

// İstek uygunsa İngilizce tarifini, değilse null döner. Beklenmeyen cevap da "uygun değil" sayılır.
export async function checkDrawing(env, prompt) {
  if (env.MOCK_AI === 'true') return prompt;
  const answer = await ask(env, 150, [
    { role: 'system', content: CHECK_PROMPT },
    { role: 'user', content: prompt },
  ]);
  return /^OK:\s*(\S[\s\S]*)$/.exec(answer)?.[1] ?? null;
}

// Resmi çizer; JPEG'i base64 yazı olarak döner.
export async function drawPicture(env, description) {
  if (env.MOCK_AI === 'true') return MOCK_PICTURE;
  // "Çocuklara uygun" yazılırsa model her şeyi pastel çocuk kitabı gibi çizer. Uygunluğu
  // istek denetimi ve bitmiş resmin denetimi sağlar.
  return paint(env, `${description.replace(/\.$/, '')}. Safe for work.`, 1024, 1024);
}

// reference: örnek alınacak resim (JPEG, base64).
async function paint(env, prompt, width, height, reference) {
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('width', String(width));
  form.append('height', String(height));
  if (reference) {
    const bytes = Uint8Array.from(atob(reference), (char) => char.charCodeAt(0));
    form.append('input_image_0', new Blob([bytes], { type: 'image/jpeg' }), 'pose.jpg');
  }
  const packed = new Response(form);
  const { image } = await env.AI.run(DRAW_MODEL, {
    multipart: { body: packed.body, contentType: packed.headers.get('Content-Type') },
  });
  if (!image) throw new Error('empty image');
  return image;
}

// Video isteğini denetler; { animal, place } ya da { error } döner. Beklenmeyen cevap da "uygun değil" sayılır.
export async function planVideo(env, prompt) {
  if (env.MOCK_AI === 'true') return { animal: prompt, place: prompt };
  const answer = await ask(env, 150, [
    { role: 'system', content: VIDEO_PROMPT },
    { role: 'user', content: prompt },
  ]);
  if (/^OTHER\b/i.test(answer)) return { error: 'not_walker' };
  const [, animal, place] = /^ANIMAL:[ \t]*(\S.*)\n+PLACE:[ \t]*(\S.*)$/i.exec(answer) ?? [];
  return place ? { animal, place } : { error: 'unsafe' };
}

// Hayvanı düz yeşil zeminde, bacakları ayrı duracak biçimde çizer.
export async function drawAnimal(env, animal) {
  if (env.MOCK_AI === 'true') return POSE;
  const prompt = [
    `Turn the roughly painted animal into ${animal.replace(/\.$/, '')}, sharp realistic wildlife photo,`,
    'exact side view facing right, soft even light, clean smooth belly.',
    'Keep exactly the same pose, size, place and the same four separate leg positions.',
    'Keep the background one flat pure green color with no shadow and no ground. Safe for work.',
  ].join(' ');
  return paint(env, prompt, 1024, 576, POSE);
}

// Hayvanın önünden yürüyeceği geniş yeri çizer.
export async function drawScene(env, place) {
  if (env.MOCK_AI === 'true') return MOCK_PICTURE;
  const prompt = [
    `Realistic wide panorama photo of ${place.replace(/\.$/, '')}, photographed straight from the side, like the backdrop of a side-scrolling game.`,
    'The bottom quarter of the picture is one flat, level, straight strip of open ground, running horizontally from the left edge to the right edge.',
    'No road or path leading into the distance, no curves, nothing standing on the strip.',
    'No animals, no people. Natural light. Safe for work.',
  ].join(' ');
  return paint(env, prompt, 1792, 448);
}

export async function isSuitable(env, image) {
  if (env.MOCK_AI === 'true') return true;
  const answer = await ask(env, 5, [
    {
      role: 'user',
      content: [{ type: 'text', text: REVIEW_PROMPT }, imagePart(`data:image/jpeg;base64,${image}`)],
    },
  ]);
  return /^YES\b/i.test(answer);
}

// Şarkıyı yazdırır; modelin cevabını olduğu gibi döner (bkz. song.js).
export async function writeSong(env, prompt) {
  if (env.MOCK_AI === 'true') return MOCK_SONG;
  const messages = [
    { role: 'system', content: songPrompt({ verse: pick(VERSE_STARTS), chorus: pick(CHORUS_STARTS) }) },
    { role: 'user', content: prompt },
  ];
  // Biraz rastgelelik: aynı istek her seferinde aynı şarkıyı vermesin.
  return ask(env, 900, messages, 0.8);
}

export async function areLyricsSuitable(env, lyrics) {
  if (env.MOCK_AI === 'true') return true;
  const answer = await ask(env, 5, [
    { role: 'system', content: LYRICS_REVIEW_PROMPT },
    { role: 'user', content: lyrics },
  ]);
  return /^YES\b/i.test(answer);
}

// Türkçe olmayan sözlerin Türkçe harflerle okunuşu.
export const spellLyrics = (env, lyrics) =>
  ask(env, 400, [
    { role: 'system', content: SPOKEN_PROMPT },
    { role: 'user', content: lyrics },
  ]);

async function ask(env, max_completion_tokens, messages, temperature = 0) {
  const result = await env.AI.run(MODEL, { messages, max_completion_tokens, temperature, ...FAST });
  return result.choices?.[0]?.message?.content?.trim() ?? '';
}

// Gerçek modelle aynı biçimde, kelime kelime sahte cevap gönderir.
function mockStream() {
  const encoder = new TextEncoder();
  const words = MOCK_REPLY.match(/\S+\s*/g);
  return new ReadableStream({
    async pull(controller) {
      const content = words.shift();
      if (content === undefined) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`));
    },
  });
}
