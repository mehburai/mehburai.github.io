import { CHECK_PROMPT, REVIEW_PROMPT, SYSTEM_PROMPT } from './prompt.js';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const DRAW_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const MOCK_REPLY = 'Bu bir **deneme cevabı**. Gerçek yapay zeka henüz bağlı değil ama yazı ağ üzerinden parça parça geliyor.';
// Deneme modunun resmi: koyu zeminde cyan bir daire.
const MOCK_PICTURE =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCABAAEADASIAAhEBAxEB/8QAGQABAQEBAQEAAAAAAAAAAAAAAAUEAgYB/8QALBAAAgEDAwIEBQUAAAAAAAAAAQIAAwURBBJhITEigaHBBhNRkfAjQUJxsf/EABkBAAIDAQAAAAAAAAAAAAAAAAABAgQGA//EAB4RAAIDAAIDAQAAAAAAAAAAAAECAAMREjETMlFB/9oADAMBAAIRAxEAPwDycRElCIia6Ft1moXdToMVwCC3hBz9M94AE9SLMqjWOTJE21bVrqS7m07EZx4cMfSYoEEdxK6v6nYiIhJxETXbKI1FwoU2xtLZIIyDjrj0gBpyRZgqlj+SvZrR8rbqdUv6ndEP8eTz/n99rcRLyqFGCZi21rW5NEl3e1DWKa1EAagDyfg88/gqRGyhhhirsapuSzwbKVYqwIYHBB7ifJSv1EUbkxXGKih8AYx+3tnzk2UWGHJpq38iBvsTbaKgpXPTswJBbb05GPeYoiBw7G681K/Z72JLtF1GsUUaxA1AHk/I54/BUl9WDDRMxZW1TcWiImG53JNBSwMNWYeFPc8QJAGmJEaxuK9yJ8Q1A9y2gHNNApz9/eS51UdqlRqjnLMSSfqTOZRY6dmnqTxoF+RERFOk+qxVgykhgcgjuJRoXzW0V2llqjAA3jqPtj1k2IwxHU5vWlnsNlSrf9a64X5dM57qvX1zJru9Ry9Rmdj3LHJM5iBYnuCVJX6jIiIinSf/2Q==';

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
  const form = new FormData();
  form.append('prompt', `${description.replace(/\.$/, '')}. Safe for work.`);
  form.append('width', '1024');
  form.append('height', '1024');
  const packed = new Response(form);
  const { image } = await env.AI.run(DRAW_MODEL, {
    multipart: { body: packed.body, contentType: packed.headers.get('Content-Type') },
  });
  if (!image) throw new Error('empty image');
  return image;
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

async function ask(env, max_completion_tokens, messages) {
  const result = await env.AI.run(MODEL, { messages, max_completion_tokens, temperature: 0, ...FAST });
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
