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
  const response = await request('chat', { messages: await withAttachment(recent(conversation(messages))) }, signal);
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
export async function drawImage({ prompt, style, signal }) {
  const response = await request('image', { prompt, style }, signal);
  try {
    return await images.toJpeg(toBlob((await response.json()).image));
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('interrupted');
  }
}

// Şarkı yazdırır; sözleri ve notaları döner. Sesi tarayıcı üretir (song.js).
export async function writeSong({ prompt, signal }) {
  const response = await request('song', { prompt }, signal);
  try {
    return (await response.json()).song;
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('interrupted');
  }
}

// Videonun planını ve resimlerini ister: { film, pictures }. Hareketi tarayıcı yapar (film.js). Yürüyen
// hayvanda film yoktur, resimler animal ve scene'dir (walk.js).
export async function makeVideo({ prompt, style, signal }) {
  const response = await request('video', { prompt, style }, signal);
  try {
    const { film, ...pictures } = await response.json();
    return { film, pictures: Object.fromEntries(Object.entries(pictures).map(([part, data]) => [part, toBlob(data)])) };
  } catch (error) {
    throw signal?.aborted ? error : new ChatError('interrupted');
  }
}

// Bugün kalan hak: { share: 0-1, left: { chat, image, song, video } }. Öğrenilemezse undefined döner, site onsuz da çalışır.
export async function readQuota() {
  try {
    const response = await fetch(`${API_URL}/api/quota`);
    const quota = await response.json();
    return typeof quota?.share === 'number' && quota.left ? quota : undefined;
  } catch {
    return undefined;
  }
}

function toBlob(base64) {
  return new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: 'image/jpeg' });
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

// Modele gidecek konuşma: çizim ve video istekleri çıkarılır, yalnızca son görsel veya dosya eklenir.
// Son görsel çizilmişse ondan sonraki ilk soruya eklenir ki hakkında konuşulabilsin.
function conversation(messages) {
  const last = messages.findLastIndex((m) => m.image || m.file);
  const target = messages[last]?.draw ? messages.findIndex((m, i) => i > last && m.role === 'user' && !m.draw && !m.video) : last;
  return messages
    .map(({ role, content, draw, video }, i) => {
      const { image, file } = i === target ? messages[last] : {};
      return { role, content, skip: draw || video, image, file };
    })
    .filter((m) => !m.skip);
}

// Görselin veya dosyanın kimliği yerine kendisini koyar. Tarayıcıdan silinmişse mesaj onsuz gider.
function withAttachment(messages) {
  return Promise.all(
    messages.map(async ({ role, content, image, file }) => {
      const text = file && (await images.get(file.id));
      return {
        role,
        content,
        image: image && (await images.dataUrl(image)),
        file: text ? { name: file.name, text } : undefined,
      };
    }),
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
