// Tarayıcıdan gelen mesajları denetler ve geçmişi kısaltır.
const MAX_MESSAGE = 1000;
const MAX_HISTORY = 6000;
// Fotoğrafı site küçültür; bu, yazıya çevrilmiş (base64) halinin sınırıdır.
const MAX_IMAGE = 600_000;
// Dosyayı site okur; buraya yalnızca içindeki yazı gelir.
const MAX_FILE = 9000;
const MAX_NAME = 200;
const IMAGE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

const isValid = (m) =>
  (m?.role === 'user' || m?.role === 'assistant') &&
  typeof m.content === 'string' &&
  m.content.trim() !== '' &&
  (m.image === undefined || (m.role === 'user' && typeof m.image === 'string')) &&
  (m.file === undefined || (m.role === 'user' && isFile(m.file)));
const isFile = (f) =>
  typeof f?.name === 'string' && f.name.trim() !== '' && f.name.length <= MAX_NAME && typeof f.text === 'string';

const pick = ({ role, content, image, file }) => ({
  role,
  content,
  ...(image && { image }),
  ...(file && { file: { name: file.name, text: file.text } }),
});

export function parseMessages(body) {
  const input = body?.messages;
  // "system" rolü de burada reddedilir; talimatı yalnızca Worker ekler.
  if (!Array.isArray(input) || !input.every(isValid) || input.at(-1)?.role !== 'user') {
    return { ok: false, error: 'bad_request' };
  }
  if (input.some((m) => m.role === 'user' && m.content.length > MAX_MESSAGE)) {
    return { ok: false, error: 'too_long' };
  }
  // Tek fotoğraf veya dosya yeter; daha çoğu günlük hakkı hızlı bitirir.
  const images = input.flatMap((m) => m.image ?? []);
  const files = input.flatMap((m) => m.file ?? []);
  if (images.some((image) => image.length > MAX_IMAGE) || files.some((file) => file.text.length > MAX_FILE)) {
    return { ok: false, error: 'too_long' };
  }
  if (images.length + files.length > 1 || !images.every((image) => IMAGE.test(image))) {
    return { ok: false, error: 'bad_request' };
  }

  // Sondan başa doğru, sınırı aşmayan mesajları tut.
  let start = input.length;
  let total = 0;
  while (start > 0 && total + input[start - 1].content.length <= MAX_HISTORY) {
    start -= 1;
    total += input[start].content.length;
  }
  while (input[start].role === 'assistant') start += 1;

  return { ok: true, messages: input.slice(start).map(pick) };
}
