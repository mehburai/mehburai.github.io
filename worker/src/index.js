import { errorResponse, handleChat } from './chat.js';
import { handleImage } from './image.js';
import { handleQuota } from './quota.js';
import { handleSong } from './song.js';
import { handleVideo } from './video.js';

export { UsageLimiter } from './limiter.js';

const ROUTES = {
  '/api/chat': handleChat,
  '/api/image': handleImage,
  '/api/song': handleSong,
  '/api/video': handleVideo,
};
// Yalnızca okunan adres.
const QUOTA = '/api/quota';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== QUOTA && !Object.hasOwn(ROUTES, pathname)) return new Response(null, { status: 404 });
    // Yalnızca kendi sitemizin tarayıcıdan gelen istekleri kabul edilir (CORS).
    if (request.headers.get('Origin') !== env.ALLOWED_ORIGIN) return errorResponse('forbidden');

    const response = new Response(...(await (pathname === QUOTA ? respond(request, env, handleQuota, 'GET') : respond(request, env, ROUTES[pathname], 'POST'))));
    response.headers.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN);
    response.headers.set('Vary', 'Origin');
    return response;
  },
};

async function respond(request, env, handle, method) {
  if (request.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': `${method}, OPTIONS`,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };
    return [null, { status: 204, headers }];
  }
  if (request.method !== method) return [null, { status: 405, headers: { Allow: `${method}, OPTIONS` } }];
  const response = await handle(request, env);
  return [response.body, response];
}
