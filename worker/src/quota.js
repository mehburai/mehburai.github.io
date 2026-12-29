import { errorResponse } from './chat.js';

// Ziyaretçinin bugün kalan hakkı. Haktan düşmez, yapay zekaya gitmez.
export async function handleQuota(request, env) {
  try {
    const quota = await env.LIMITER.getByName('site').quota(request.headers.get('CF-Connecting-IP') ?? '');
    return Response.json(quota, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return errorResponse('service');
  }
}
