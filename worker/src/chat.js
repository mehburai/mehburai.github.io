import { runModel } from './model.js';
import { parseMessages } from './validate.js';

// Küçültülmüş bir fotoğraf ve konuşma geçmişi sığar.
const MAX_BODY = 700 * 1024;
const STATUS = {
  bad_request: 400,
  forbidden: 403,
  too_long: 413,
  user_limit: 429,
  site_limit: 429,
  image_limit: 429,
  video_limit: 429,
  video_site_limit: 429,
  unsafe: 422,
  not_walker: 422,
  service: 502,
};

export const errorResponse = (error) => Response.json({ error }, { status: STATUS[error] });

export async function handleChat(request, env) {
  const body = await readJson(request);
  if (body === TOO_LONG) return errorResponse('too_long');
  const parsed = parseMessages(body);
  if (!parsed.ok) return errorResponse(parsed.error);

  // Dosyanın yazısı uzundur, modele daha pahalıya gelir.
  const kind = parsed.messages.some((m) => m.file) ? 'file' : 'chat';
  return withLimit(request, env, kind, async () => {
    const stream = await runModel(env, parsed.messages);
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  });
}

// Haktan düşer ve işi yapar; servis hatasında hakkı geri verir. İş, hakkın bir kısmını
// geri vermek için kendisine verilen release fonksiyonunu kullanabilir.
export async function withLimit(request, env, kind, work) {
  // Geri verme de aynı güne yazılsın diye saat bir kez okunur.
  const usage = [request.headers.get('CF-Connecting-IP') ?? '', Date.now()];
  const limiter = env.LIMITER.getByName('site');
  // Geri verme başarısız olsa da ziyaretçi düzgün cevap görür.
  const release = (part) => limiter.release(...usage, part).catch(() => {});
  try {
    const allowed = await limiter.consume(...usage, kind);
    if (!allowed.ok) return errorResponse(allowed.error);
  } catch {
    return errorResponse('service');
  }

  try {
    return await work(release);
  } catch (error) {
    await release(kind);
    // 4006: Cloudflare'in günlük ücretsiz hakkı bitti.
    const quotaEnded = /\b4006\b|daily free allocation/i.test(error?.message);
    return errorResponse(quotaEnded ? 'site_limit' : 'service');
  }
}

// JSON gövdeyi okur. Çok büyükse TOO_LONG, bozuksa undefined döner.
export const TOO_LONG = Symbol('too_long');
export async function readJson(request) {
  const text = await readBody(request);
  if (text === null) return TOO_LONG;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Gövdeyi okur; sınır aşılınca gerisini okumadan null döner.
async function readBody(request) {
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
