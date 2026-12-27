// Tarayıcıdan gelen mesajları denetler ve geçmişi kısaltır.
const MAX_MESSAGE = 1000;
const MAX_HISTORY = 6000;

const isValid = (m) =>
  (m?.role === 'user' || m?.role === 'assistant') &&
  typeof m.content === 'string' &&
  m.content.trim() !== '';

export function parseMessages(body) {
  const input = body?.messages;
  // "system" rolü de burada reddedilir; talimatı yalnızca Worker ekler.
  if (!Array.isArray(input) || !input.every(isValid) || input.at(-1)?.role !== 'user') {
    return { ok: false, error: 'bad_request' };
  }
  if (input.some((m) => m.role === 'user' && m.content.length > MAX_MESSAGE)) {
    return { ok: false, error: 'too_long' };
  }

  // Sondan başa doğru, sınırı aşmayan mesajları tut.
  let start = input.length;
  let total = 0;
  while (start > 0 && total + input[start - 1].content.length <= MAX_HISTORY) {
    start -= 1;
    total += input[start].content.length;
  }
  while (input[start].role === 'assistant') start += 1;

  return { ok: true, messages: input.slice(start).map(({ role, content }) => ({ role, content })) };
}
