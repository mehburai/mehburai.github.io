import { errorResponse, readJson, TOO_LONG, withLimit } from './chat.js';
import { readyPlan } from './film.js';
import { isFlagged } from './image.js';
import { drawAnimal, drawBackdrop, drawSubject, facesLeft, findFlows, findWheels, isSuitable, planVideo } from './model.js';
import { videoStyle } from './style.js';
import { parseMessages } from './validate.js';

// Video: önce ne olacağı planlanır, öndeki şey ve arkadaki yer birer kez çizilir. Hareketi tarayıcı yapar
// (site/js/film.js, yürüyen hayvanda site/js/walk.js).
export async function handleVideo(request, env) {
  const body = await readJson(request);
  if (body === TOO_LONG) return errorResponse('too_long');
  // Video isteği de bir mesajdır; aynı kurallarla denetlenir.
  const parsed = parseMessages({ messages: [{ role: 'user', content: body?.prompt }] });
  if (!parsed.ok) return errorResponse(parsed.error);

  const ready = readyPlan(parsed.messages[0].content);
  if (ready) return send({ film: filmOf(ready) });

  const style = videoStyle(body.style);
  return withLimit(request, env, 'video', async (release) => {
    // Çizim yapılmadıysa video hakkı geri verilir, mesaj hakkı verilmez.
    const refuse = async (error) => {
      await release('clip');
      return errorResponse(error);
    };
    const plan = await planVideo(env, parsed.messages[0].content);
    if (!plan) return refuse('unsafe');
    const { backdrop, subject, move, place } = plan;
    const walks = move === 'walk';

    const drawings = await Promise.allSettled([
      subject && (walks ? drawAnimal(env, subject, style) : drawSubject(env, subject, move, style)),
      place && drawBackdrop(env, plan, style),
    ]);
    const failed = drawings.find(({ status }) => status === 'rejected');
    if (failed) {
      if (!isFlagged(failed.reason)) throw failed.reason;
      // Resimlerden biri çizildiyse kullanım harcanmıştır; hak geri verilmez.
      return drawings.some(({ value }) => value) ? errorResponse('unsafe') : refuse('unsafe');
    }
    const [front, back] = drawings.map(({ value }) => value);
    // Önünde bir şey olmayan kara deliği ve yıldızları tarayıcı kendisi çizer.
    if (!front && !back) await release('clip');

    // Tekerlek, yön ya da akan yer bulunamazsa film onlarsız oynar.
    const quietly = (work, other = []) => work.catch(() => other);
    const [flip, wheels, flows, ...verdicts] = await Promise.all([
      front && !walks && move !== 'dance' ? quietly(facesLeft(env, front), false) : false,
      move === 'drive' ? quietly(findWheels(env, front)) : [],
      backdrop === 'place' && !subject ? quietly(findFlows(env, back)) : [],
      ...[front, back].filter(Boolean).map((picture) => isSuitable(env, picture)),
    ]);
    if (verdicts.includes(false)) return errorResponse('unsafe');

    if (walks) return send({ animal: front, scene: back });
    // Hiçbir şeyin kıpırdamadığı bir yerde ışıkta uçuşan tozlar görünür.
    const still = backdrop === 'place' && !subject && !flows.length && plan.effect === 'none';
    const film = filmOf({ ...plan, effect: still ? 'motes' : plan.effect }, { flip, wheels, flows });
    return send({ film, subject: front ?? undefined, place: back ?? undefined });
  });
}

const send = (body) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });

// Tarayıcının oynattığı plan (site/js/film.js).
const filmOf = ({ backdrop, move, effect, look }, { flip = false, wheels = [], flows = [] } = {}) =>
  ({ backdrop, move, effect, look, flip, wheels, flows });
