import { errorResponse, readJson, TOO_LONG, withLimit } from './chat.js';
import { isFlagged } from './image.js';
import { drawAnimal, drawScene, isSuitable, planVideo } from './model.js';
import { parseMessages } from './validate.js';

// Yürüyen hayvan videosu: hayvan ve yer birer kez çizilir, yürüyüşü tarayıcı yapar (site/js/walk.js).
export async function handleVideo(request, env) {
  const body = await readJson(request);
  if (body === TOO_LONG) return errorResponse('too_long');
  // Video isteği de bir mesajdır; aynı kurallarla denetlenir.
  const parsed = parseMessages({ messages: [{ role: 'user', content: body?.prompt }] });
  if (!parsed.ok) return errorResponse(parsed.error);

  return withLimit(request, env, 'video', async (release) => {
    // Çizim yapılmadıysa video hakkı geri verilir, mesaj hakkı verilmez.
    const refuse = async (error) => {
      await release('clip');
      return errorResponse(error);
    };
    const plan = await planVideo(env, parsed.messages[0].content);
    if (plan.error) return refuse(plan.error);

    let pictures;
    try {
      pictures = await Promise.all([drawAnimal(env, plan.animal), drawScene(env, plan.place)]);
    } catch (error) {
      if (!isFlagged(error)) throw error;
      return refuse('unsafe');
    }

    const verdicts = await Promise.all(pictures.map((picture) => isSuitable(env, picture)));
    if (verdicts.includes(false)) return errorResponse('unsafe');
    const [animal, scene] = pictures;
    return Response.json({ animal, scene }, { headers: { 'Cache-Control': 'no-store' } });
  });
}
