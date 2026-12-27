import { API_URL } from './config.js';
import * as images from './images.js';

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
  const response = await request('chat', { messages: await withImage(recent(conversation(messages))) }, signal);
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

// Görsel çizdirir; resmi Blob olarak döner.
export async function drawImage({ prompt, signal }) {
  const response = await request('image', { prompt }, signal);
  try {
    const { image } = await response.json();
    const bytes = Uint8Array.from(atob(image), (char) => char.charCodeAt(0));
    return await images.toJpeg(new Blob([bytes], { type: 'image/jpeg' }));
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('interrupted');
  }
}

async function request(path, body, signal) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('network');
  }
  if (response.ok) return response;
  const reply = await response.json().catch(() => null);
  throw new ChatError(reply?.error ?? 'service');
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

// Modele gidecek konuşma: çizim istekleri çıkarılır, yalnızca son görsel eklenir.
// Son görsel çizilmişse ondan sonraki ilk soruya eklenir ki hakkında konuşulabilsin.
function conversation(messages) {
  const last = messages.findLastIndex((m) => m.image);
  const target = messages[last]?.draw ? messages.findIndex((m, i) => i > last && m.role === 'user' && !m.draw) : last;
  return messages
    .map(({ role, content, draw }, i) => ({ role, content, draw, image: i === target ? messages[last].image : undefined }))
    .filter((m) => !m.draw);
}

// Görselin kimliği yerine kendisini koyar. Görsel tarayıcıdan silinmişse mesaj onsuz gider.
function withImage(messages) {
  return Promise.all(
    messages.map(async ({ role, content, image }) => ({
      role,
      content,
      image: image && (await images.dataUrl(image)),
    })),
  );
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
