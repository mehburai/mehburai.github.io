import { errorResponse, handleChat } from './chat.js';

export { UsageLimiter } from './limiter.js';

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/chat') return new Response(null, { status: 404 });
    // Yalnızca kendi sitemizin tarayıcıdan gelen istekleri kabul edilir (CORS).
    if (request.headers.get('Origin') !== env.ALLOWED_ORIGIN) return errorResponse('forbidden');

    const response = new Response(...(await respond(request, env)));
    response.headers.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN);
    response.headers.set('Vary', 'Origin');
    return response;
  },
};

async function respond(request, env) {
  if (request.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };
    return [null, { status: 204, headers }];
  }
  if (request.method !== 'POST') return [null, { status: 405, headers: { Allow: 'POST, OPTIONS' } }];
  const response = await handleChat(request, env);
  return [response.body, response];
}
