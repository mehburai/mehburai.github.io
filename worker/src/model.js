import { SYSTEM_PROMPT } from './prompt.js';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const MOCK_REPLY = 'Bu bir **deneme cevabı**. Gerçek yapay zeka henüz bağlı değil ama yazı ağ üzerinden parça parça geliyor.';

export async function runModel(env, messages) {
  if (env.MOCK_AI === 'true') return mockStream();
  return env.AI.run(MODEL, {
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
    stream: true,
    max_completion_tokens: 500,
    // Düşünme modu günlük hakkı hızlı bitirir.
    chat_template_kwargs: { enable_thinking: false },
  });
}

// Gerçek modelle aynı biçimde, kelime kelime sahte cevap gönderir.
function mockStream() {
  const encoder = new TextEncoder();
  const words = MOCK_REPLY.match(/\S+\s*/g);
  return new ReadableStream({
    async pull(controller) {
      const content = words.shift();
      if (content === undefined) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`));
    },
  });
}
