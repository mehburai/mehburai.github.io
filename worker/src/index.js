import { errorResponse, handleChat } from './chat.js';
import { handleImage } from './image.js';
import { handleSong } from './song.js';
import { handleVideo } from './video.js';

export { UsageLimiter } from './limiter.js';

const ROUTES = {
  '/api/chat': handleChat,
  '/api/image': handleImage,
  '/api/song': handleSong,
  '/api/video': handleVideo,
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!Object.hasOwn(ROUTES, pathname)) return new Response(null, { status: 404 });
    // Yalnızca kendi sitemizin tarayıcıdan gelen istekleri kabul edilir (CORS).
    if (request.headers.get('Origin') !== env.ALLOWED_ORIGIN) return errorResponse('forbidden');

    const response = new Response(...(await respond(request, env, ROUTES[pathname])));
    response.headers.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN);
    response.headers.set('Vary', 'Origin');
    return response;
  },
};

async function respond(request, env, handle) {
  if (request.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };
    return [null, { status: 204, headers }];
  }
  if (request.method !== 'POST') return [null, { status: 405, headers: { Allow: 'POST, OPTIONS' } }];
  const response = await handle(request, env);
  return [response.body, response];
}
