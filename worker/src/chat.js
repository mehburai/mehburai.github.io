import { runModel } from './model.js';
import { parseMessages } from './validate.js';

const MAX_BODY = 64 * 1024;
const STATUS = {
  bad_request: 400,
  forbidden: 403,
  too_long: 413,
  user_limit: 429,
  site_limit: 429,
  service: 502,
};

export const errorResponse = (error) => Response.json({ error }, { status: STATUS[error] });

export async function handleChat(request, env) {
  const parsed = await readMessages(request);
  if (!parsed.ok) return errorResponse(parsed.error);

  // Geri verme de aynı güne yazılsın diye saat bir kez okunur.
  const usage = [request.headers.get('CF-Connecting-IP') ?? '', Date.now()];
  const limiter = env.LIMITER.getByName('site');
  try {
    const allowed = await limiter.consume(...usage);
    if (!allowed.ok) return errorResponse(allowed.error);
  } catch {
    return errorResponse('service');
  }

  try {
    const stream = await runModel(env, parsed.messages);
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    // Cevap gelmedi: hakkı geri ver. Geri verme başarısız olsa da ziyaretçi düzgün hata görür.
    await limiter.release(...usage).catch(() => {});
    // 4006: Cloudflare'in günlük ücretsiz hakkı bitti.
    const quotaEnded = /\b4006\b|daily free allocation/i.test(error?.message);
    return errorResponse(quotaEnded ? 'site_limit' : 'service');
  }
}

async function readMessages(request) {
  const text = await readBody(request);
  if (text === null) return { ok: false, error: 'too_long' };
  try {
    return parseMessages(JSON.parse(text));
  } catch {
    return { ok: false, error: 'bad_request' };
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
