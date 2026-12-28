import { errorResponse, readJson, TOO_LONG, withLimit } from './chat.js';
import { checkDrawing, drawPicture, isSuitable } from './model.js';
import { pictureStyle } from './style.js';
import { parseMessages } from './validate.js';

// 3030: çizim modelinin kendi filtresi isteği uygunsuz buldu.
export const isFlagged = (error) => /\b3030\b|nsfw|flagged/i.test(error?.message);

// Görsel çizer: istek denetlenir, resim çizilir, gösterilmeden önce resme de bakılır.
export async function handleImage(request, env) {
  const body = await readJson(request);
  if (body === TOO_LONG) return errorResponse('too_long');
  // Çizim isteği de bir mesajdır; aynı kurallarla denetlenir.
  const parsed = parseMessages({ messages: [{ role: 'user', content: body?.prompt }] });
  if (!parsed.ok) return errorResponse(parsed.error);

  const style = pictureStyle(body.style);
  return withLimit(request, env, 'image', async (release) => {
    const description = await checkDrawing(env, parsed.messages[0].content, style);
    if (!description) {
      await release('picture');
      return errorResponse('unsafe');
    }

    let image;
    try {
      image = await drawPicture(env, description, style);
    } catch (error) {
      if (!isFlagged(error)) throw error;
      await release('picture');
      return errorResponse('unsafe');
    }

    if (!(await isSuitable(env, image))) return errorResponse('unsafe');
    return Response.json({ image }, { headers: { 'Cache-Control': 'no-store' } });
  });
}
