import { API_URL } from './config.js';

const MAX_COUNT = 20;
const MAX_HISTORY = 6000;

// code: API'nin hata kodları, "network" (bağlantı yok) veya "interrupted" (cevap yarıda kesildi).
export class ChatError extends Error {
  constructor(code) {
    super(code);
    this.name = 'ChatError';
    this.code = code;
  }
}

// Mesajları gönderir; cevabın her parçası geldikçe onText çağrılır.
// Kullanıcı durdurursa AbortError aynen iletilir.
export async function sendChat({ messages, signal, onText }) {
  const response = await request(messages, signal);
  const reader = response.body.getReader();
  // stream: true, iki parçaya bölünen Türkçe harfleri birleştirir.
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await read(reader, signal);
      if (done) throw new ChatError('interrupted');
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        const text = textOf(data);
        if (text) onText(text);
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

async function request(messages, signal) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: recent(messages) }),
      signal,
    });
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('network');
  }
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  throw new ChatError(body?.error ?? 'service');
}

async function read(reader, signal) {
  try {
    return await reader.read();
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('interrupted');
  }
}

function textOf(data) {
  try {
    return JSON.parse(data).choices?.[0]?.delta?.content;
  } catch {
    // Bozuk satır atlanır; cevap eksik biterse zaten "interrupted" olur.
    return undefined;
  }
}

// Worker da geçmişi kısaltır; burada kısaltmak uzun sohbetlerin gövde sınırına takılmasını önler.
function recent(messages) {
  const last = messages.slice(-MAX_COUNT);
  let start = last.length - 1;
  let total = last[start].content.length;
  while (start > 0 && total + last[start - 1].content.length <= MAX_HISTORY) {
    start -= 1;
    total += last[start].content.length;
  }
  return last.slice(start);
}
