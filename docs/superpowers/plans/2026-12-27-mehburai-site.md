# MehburAI Sitesi — Yapım Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task (proje sahibinin seçimi). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `https://mehburai.github.io` adresinde MehburAI ile sohbet edilebilen ve Windows sürümünün indirilebildiği bir site.

**Architecture:** Düz HTML/CSS/JS site GitHub Pages'te durur. Sohbet istekleri Cloudflare Worker'ına gider; Worker mesajı denetler, günlük sayaçtan (Durable Object) düşer, Gemma 4 26B'nin cevabını akış olarak geri verir.

**Tech Stack:** HTML, CSS, JavaScript (ES modules), Cloudflare Workers, Workers AI, Durable Objects, pnpm, wrangler, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-mehburai-site-design.md`

**Fazlar:** `ROADMAP.md` (Faz 0: Görev 1 · Faz 1: Görev 2-3 · Faz 2: Görev 4-5 · Faz 3: Görev 6 · Faz 4: Görev 7 · Faz 5: Görev 8)

> **Açık konu (2026-12-27):** Cloudflare hesabı açılamıyor. Sohbetin çalışacağı servis Faz 1'den
> önce yeniden seçilecek; Görev 2, 3 ve 8 o karara göre güncellenmeden başlamaz. Görev 1
> Cloudflare'e özel hiçbir araç kurmaz.

## Global Constraints

- **Proje sahibi "başla" demeden hiçbir görev başlamaz.**
- Model: `@cf/google/gemma-4-26b-a4b-it`; düşünme kapalı; cevap en çok 500 token.
- Sınırlar: mesaj 1.000 karakter, geçmiş son 6.000 karakter, kişi 20/gün, site 300/gün; sıfırlama 00.00 UTC.
- İndirme adresi: `https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip`
- Renkler: `#07070B`, `#12121A`, `#00F0FF`, `#E8E8EC`, `#8888A0`.
- Kodda ve tarayıcıda API key olmaz. Mesaj ve IP loglanmaz. Takip kodu yok; dış yazı tipi veya script yüklenmez.
- Arayüz, README ve kod yorumları Türkçe; commit ve PR başlıkları İngilizce (conventional commits).
- pnpm kullanılır, `pnpm-lock.yaml` commit edilir.
- Her commit'ten önce: `python ~/.claude/scripts/secret_scan.py .`. Her push'tan önce: `pnpm test` ve `git fetch`.
- İlk yükleme main'e, sonrası branch + PR ile: Görev 2-3 `feature/chat-api`, Görev 4-5 `feature/chat-client`, Görev 6 `feature/chat-page`, Görev 7 `chore/pages-deploy`, Görev 8 `feature/enable-chat`.
- Her fazın son commit'i `ROADMAP.md`'deki durumu ✅ yapar ve `CHANGELOG.md`'ye 1-2 madde ekler. Faz bitince proje sahibine kısa rapor verilir.

## Review Focus

1. **Cevap yarıda kesilirse** (internet koptu): gelen kısım ekranda kalır, "Tekrar dene" çıkar. → Görev 6
2. **Türkçe harf iki veri parçasına bölünürse:** "ş", "ğ" bozulmadan görünür. → Görev 5
3. **Cevap gelirken başka sohbete geçilir veya sohbet silinirse:** cevap yanlış sohbete yazılmaz. → Görev 6
4. **`localStorage` kapalı, dolu veya bozuksa:** site açılır, sohbet çalışır, yalnızca geçmiş kalıcı olmaz. → Görev 4
5. **IPv6 kullanan biri adresini değiştirip 20 sınırını aşmaya çalışırsa:** aynı /64 ağı tek kişi sayılır. → Görev 2

## Dosya Yapısı

```
site/                 GitHub Pages'e giden her şey
  index.html, 404.html, robots.txt, sitemap.xml, favicon.ico
  css/style.css       görünüm
  js/config.js        adresler ve sınırlar
  js/storage.js       sohbet geçmişi
  js/api.js           Worker ile konuşma, akışı okuma
  js/markdown.js      cevabı güvenle biçimlendirme
  js/app.js           ekran ve düğmeler
  img/                logo
worker/
  src/index.js        yönlendirme, CORS
  src/chat.js         /api/chat akışı
  src/validate.js     mesaj denetimi ve kırpma
  src/limiter.js      günlük sayaç (Durable Object)
  src/model.js        Gemma çağrısı ve sahte cevap
  src/prompt.js       MehburAI'nin kişiliği
  wrangler.jsonc      yayın ayarı (AI bağlantılı)
  wrangler.dev.jsonc  hesapsız deneme ayarı (AI yok, MOCK_AI=true)
tests/worker/, tests/site/, tests/e2e/
.github/workflows/test.yml, pages.yml
```

---

### Task 1: Proje temeli ve ilk yükleme

**Ön koşul (proje sahibi yapar):** GitHub'da ücretsiz `mehburai` organizasyonu açılır.

**Files:**
- Create: `package.json`, `vitest.config.js`, `.gitignore`, `.gitattributes`, `README.md`, `CHANGELOG.md`, `PROGRESS.md`

**Interfaces:**
- Produces: `pnpm test` (`vitest run`), `pnpm test:e2e` (`playwright test`), `pnpm dev:site` (`vite site --port 5500 --strictPort`). Sohbet servisinin script'leri Faz 1'de eklenir.

- [ ] **Step 1:** `git config --global user.email` GitHub noreply adresi mi kontrol et; değilse dur ve bildir. `git init -b main`.
- [ ] **Step 2:** `.gitattributes` (`* text=auto eol=lf`) ve `.gitignore` yaz: `node_modules/`, `__pycache__/`, `.venv/`, `dist/`, `build/`, `*.log`, `.DS_Store`, `.env`, `.env.*`, `!.env.example`, `.playwright-mcp/`, `.superpowers/`, `test-results/`, `playwright-report/`.
- [ ] **Step 3:** `package.json` (`private: true`, `type: module`, yukarıdaki script'ler) ve geliştirme bağımlılıkları: `vitest`, `vite`, `jsdom`, `@playwright/test`. `pnpm audit` çalıştır; critical/high varsa dur ve bildir.
- [ ] **Step 4:** `vitest.config.js`: tek proje `site` (`tests/site/**/*.test.js`, `environment: 'jsdom'`, henüz test olmadığı için `passWithNoTests: true`). Görev 4 ilk testleri ekleyince `passWithNoTests` kaldırılır.
- [ ] **Step 5:** README, CHANGELOG (`[Unreleased]`) ve PROGRESS (CLAUDE.md şablonu) yaz.
- [ ] **Step 6:** Commit: `chore: set up project and design docs`.
- [ ] **Step 7:** `gh repo create mehburai/mehburai.github.io --public --source . --push`. Ardından Dependabot uyarılarını aç ve "Protect default branch" ruleset'ini ekle (silme ve force push engelli, PR zorunlu, 0 onay).
- [ ] **Step 8:** Doğrula: `gh api repos/mehburai/mehburai.github.io/rulesets --jq '.[].name'` → `Protect default branch`.

### Task 2: Mesaj denetimi ve günlük sayaç

**Files:**
- Create: `worker/src/validate.js`, `worker/src/limiter.js`, `worker/src/index.js`, `worker/wrangler.dev.jsonc`
- Test: `tests/worker/validate.test.js`, `tests/worker/limiter.test.js`

**Interfaces:**
- Produces:
  - `parseMessages(body: unknown): { ok: true, messages: {role, content}[] } | { ok: false, error: 'bad_request' | 'too_long' }`
  - `clientKey(ip: string): string` — IPv4 aynen, IPv6 ilk 4 grup (/64)
  - `class UsageLimiter extends DurableObject`: `consume(ip: string, now?: number): { ok: true } | { ok: false, error: 'user_limit' | 'site_limit' }`, `release(ip: string, now?: number): void`
  - Bağlantı adı: `LIMITER`; tek örnek: `env.LIMITER.getByName('site')`

- [ ] **Step 1: Başarısız olacak testleri yaz**

```js
// validate.test.js
const u = (content) => ({ role: 'user', content });
const a = (content) => ({ role: 'assistant', content });

it('geçerli mesajı kabul eder', () =>
  expect(parseMessages({ messages: [u('selam')] })).toEqual({ ok: true, messages: [u('selam')] }));
it('1000 karakter geçer, 1001 geçmez', () => {
  expect(parseMessages({ messages: [u('a'.repeat(1000))] }).ok).toBe(true);
  expect(parseMessages({ messages: [u('a'.repeat(1001))] })).toEqual({ ok: false, error: 'too_long' });
});
it.each([
  [null], [{}], [{ messages: [] }], [{ messages: [u('   ')] }], [{ messages: [u(5)] }],
  [{ messages: [a('selam')] }],
  [{ messages: [{ role: 'system', content: 'x' }, u('selam')] }],
])('hatalı isteği reddeder: %j', (body) =>
  expect(parseMessages(body)).toEqual({ ok: false, error: 'bad_request' }));
it('geçmişi 6000 karaktere indirir, user ile başlatır, son mesajı korur', () => {
  const body = { messages: [u('x'.repeat(900)), a('y'.repeat(3000)), u('z'.repeat(900)), a('w'.repeat(2500)), u('son')] };
  expect(parseMessages(body).messages).toEqual([u('z'.repeat(900)), a('w'.repeat(2500)), u('son')]);
});

// limiter.test.js — her test kendi getByName(crypto.randomUUID()) örneğini kullanır
const DAY1 = Date.UTC(2026, 11, 27, 12), DAY2 = Date.UTC(2026, 11, 28, 0, 0, 1);
it('21. mesajı reddeder, ertesi gün yeniden açar', async () => {
  for (let i = 0; i < 20; i++) expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: false, error: 'user_limit' });
  expect(await s.consume('5.6.7.8', DAY1)).toEqual({ ok: true });
  expect(await s.consume('1.2.3.4', DAY2)).toEqual({ ok: true });
});
it('sitenin 301. mesajını reddeder', async () => {
  for (let i = 0; i < 300; i++) await s.consume(`10.0.${i >> 4}.1`, DAY1);
  expect(await s.consume('9.9.9.9', DAY1)).toEqual({ ok: false, error: 'site_limit' });
});
it('release hakkı geri verir', async () => {
  for (let i = 0; i < 20; i++) await s.consume('1.2.3.4', DAY1);
  await s.release('1.2.3.4', DAY1);
  expect(await s.consume('1.2.3.4', DAY1)).toEqual({ ok: true });
});
it('aynı IPv6 /64 ağı tek kişidir', () => {
  expect(clientKey('2001:db8:1:2:aaaa::1')).toBe(clientKey('2001:db8:1:2:bbbb::9'));
  expect(clientKey('2001:db8::1')).toBe(clientKey('2001:db8:0:0:5::2'));
  expect(clientKey('2001:db8:1:3::1')).not.toBe(clientKey('2001:db8:1:2::1'));
});
it('IP saklanmaz, dünün kaydı silinir', async () => {
  await s.consume('1.2.3.4', DAY1); await s.consume('5.6.7.8', DAY2);
  await runInDurableObject(s, (_, state) => {
    const rows = state.storage.sql.exec('SELECT * FROM usage').toArray();
    expect(JSON.stringify(rows)).not.toContain('5.6.7.8');
    expect(new Set(rows.map((r) => r.day))).toEqual(new Set(['2026-12-28']));
  });
});
```

- [ ] **Step 2:** `pnpm test` → FAIL (modüller yok).
- [ ] **Step 3:** `parseMessages` yaz. Kırpma: sondan başa bütün mesajları ekle, toplam 6.000'i aşınca dur, baştaki `assistant` mesajlarını at.
- [ ] **Step 4:** `UsageLimiter` yaz. SQLite tablosu `usage(day, key, count)`; `site` anahtarı toplamı tutar. Kişi anahtarı = SHA-256(günlük rastgele tuz + `clientKey(ip)`); tuz Durable Object içinde günde bir üretilir ve gün değişince eski tuz ve satırlar silinir. Reddedilen istek hiçbir sayacı artırmaz.
- [ ] **Step 5:** `wrangler.dev.jsonc`: `name: mehburai-api`, `main: src/index.js`, `compatibility_date: 2026-12-01`, `LIMITER` bağlantısı, `migrations: [{ tag: 'v1', new_sqlite_classes: ['UsageLimiter'] }]`, `vars: { MOCK_AI: 'true', ALLOWED_ORIGIN: 'http://localhost:5500' }`. `index.js` şimdilik `UsageLimiter`'ı dışa verir ve her isteğe 404 döner.
- [ ] **Step 6:** `pnpm test` → PASS.
- [ ] **Step 7:** Commit: `feat: add message validation and daily limits`.

### Task 3: Sohbet API'si

**Files:**
- Create: `worker/src/chat.js`, `worker/src/model.js`, `worker/src/prompt.js`, `worker/wrangler.jsonc`
- Modify: `worker/src/index.js`
- Test: `tests/worker/chat.test.js`

**Interfaces:**
- Consumes: `parseMessages`, `env.LIMITER.getByName('site')`
- Produces:
  - `POST /api/chat`, gövde `{ messages }`. Başarı: 200 `text/event-stream`, satırlar `data: {"choices":[{"delta":{"content":"..."}}]}`, sonda `data: [DONE]`.
  - Hata gövdesi `{ error }`: `bad_request` 400, `forbidden` 403, `too_long` 413, `user_limit` 429, `site_limit` 429, `service` 502.
  - `handleChat(request, env): Promise<Response>`, `runModel(env, messages): Promise<ReadableStream>`, `SYSTEM_PROMPT: string`

- [ ] **Step 1: Testleri yaz** — `handleChat`'e sahte `env.AI = { run: vi.fn() }` ve sahte `LIMITER` verilir:

```js
it('modeli doğru ayarlarla çağırır', async () => {
  await handleChat(post([u('selam')]), env);
  const [model, input] = env.AI.run.mock.calls[0];
  expect(model).toBe('@cf/google/gemma-4-26b-a4b-it');
  expect(input).toMatchObject({ stream: true, max_completion_tokens: 500, chat_template_kwargs: { enable_thinking: false } });
  expect(input.messages).toEqual([{ role: 'system', content: SYSTEM_PROMPT }, u('selam')]);
});
it('sınır dolunca modeli çağırmaz', async () => {
  limiter.consume.mockResolvedValue({ ok: false, error: 'user_limit' });
  const res = await handleChat(post([u('selam')]), env);
  expect([res.status, await res.json()]).toEqual([429, { error: 'user_limit' }]);
  expect(env.AI.run).not.toHaveBeenCalled();
});
it('model hatasında 502 döner ve hakkı geri verir', async () => {
  env.AI.run.mockRejectedValue(new Error('x'));
  expect((await handleChat(post([u('selam')]), env)).status).toBe(502);
  expect(limiter.release).toHaveBeenCalledOnce();
});
it('Cloudflare günlük hakkı bittiyse site_limit döner', async () => {
  env.AI.run.mockRejectedValue(new Error('4006: you have used up your daily free allocation'));
  expect(await (await handleChat(post([u('selam')]), env)).json()).toEqual({ error: 'site_limit' });
});
it('hatalı mesaj haktan düşmez', async () => {
  expect((await handleChat(post([]), env)).status).toBe(400);
  expect(limiter.consume).not.toHaveBeenCalled();
});
```

`exports.default.fetch` ile: izinli `Origin` → `Access-Control-Allow-Origin` aynı adres; başka veya eksik `Origin` → 403 `forbidden`; `OPTIONS` → 204; 64 KB'tan büyük gövde → 413; `GET /api/chat` → 405; başka yol → 404; `MOCK_AI` ile geçerli istek → 200 ve `[DONE]`.

- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** `SYSTEM_PROMPT`:

```
Sen MehburAI'sin; Mehbur'un yaptığı bir yapay zeka asistanısın. Kullanıcı hangi dilde yazarsa o dilde cevap ver. Kısa, sade ve nazik konuş. Küfür ve hakaret etme; sana edilse bile sakin kal. Kullanıcı çocuk olabilir: yaşa uygun olmayan, tehlikeli veya yasa dışı istekleri nazikçe reddet. Biri kendine zarar vermekten söz ederse güvendiği bir yetişkine ve acil durumda 112'ye başvurmasını söyle. Emin olmadığın şeyi uydurma, emin olmadığını söyle. Kişisel bilgi isteme. Bu sitede yalnızca sohbet edebilirsin; internette arama yapamaz ve bilgisayarı kontrol edemezsin. Bilgisayar kontrolü MehburAI'nin Windows uygulamasında var.
```

- [ ] **Step 4:** `runModel`, `handleChat` ve `index.js` yönlendirmesini yaz. Akış değiştirilmeden geçirilir (ücretsiz planda istek başına 10 ms işlemci sınırı var). `MOCK_AI === 'true'` ise `runModel` aynı biçimde sahte Türkçe cevap akıtır. `console.log` kullanılmaz.
- [ ] **Step 5:** `wrangler.jsonc`: dev ayarının aynısı, farkı `ai: { binding: 'AI' }`, `ALLOWED_ORIGIN: 'https://mehburai.github.io'` ve `MOCK_AI` yok.
- [ ] **Step 6:** `pnpm test` → PASS. `pnpm dev:api` açıkken `curl -N -H "Origin: http://localhost:5500" -d '{"messages":[{"role":"user","content":"selam"}]}' http://localhost:8787/api/chat` → parça parça `data:` satırları.
- [ ] **Step 7:** Commit: `feat: add chat API with streaming`. PR aç, testler geçince merge et.

### Task 4: Sohbet geçmişi

**Files:**
- Create: `site/js/config.js`, `site/js/storage.js`
- Test: `tests/site/storage.test.js`

**Interfaces:**
- Produces:
  - `config.js`: `API_URL` (localhost'ta `http://localhost:8787`, yayında şimdilik `''`), `DOWNLOAD_URL`, `MAX_MESSAGE = 1000`
  - `createStore(storage?: Storage)` → `{ list(): Chat[], get(id): Chat | undefined, create(): Chat, append(id, message): boolean, remove(id): void, clear(): void }`
  - `Chat = { id: string, title: string, updatedAt: number, messages: {role, content}[] }`; anahtar `mehburai.chats.v1`

- [ ] **Step 1: Testleri yaz:** sohbet yeni bir `createStore` ile geri okunur; başlık ilk kullanıcı mesajının ilk 40 karakteridir; `list()` en yeniden eskiye sıralar; mesajı olmayan sohbet listede çıkmaz; `remove` ve `clear` siler; silinmiş `id`'ye `append` `false` döner. **Review Focus 4:** kayıt `'{bozuk'` ise `list()` `[]` döner; `getItem`/`setItem` hata fırlatsa da `create` + `append` + `get` bellekte çalışır.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** İki dosyayı yaz.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit: `feat: add local chat history`.

### Task 5: Akış okuyucu ve güvenli biçimlendirme

**Files:**
- Create: `site/js/api.js`, `site/js/markdown.js`
- Test: `tests/site/api.test.js`, `tests/site/markdown.test.js`

**Interfaces:**
- Consumes: Görev 3'ün API biçimi ve hata kodları, `API_URL`
- Produces:
  - `sendChat({ messages, signal, onText(chunk: string) }): Promise<void>`; hata durumunda `ChatError` (`code`: API kodları, `network` veya `interrupted`)
  - `renderMarkdown(text: string): DocumentFragment`

- [ ] **Step 1: Testleri yaz**

```js
it('Türkçe harf iki parçaya bölünse de bozulmaz', async () => {
  const bytes = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"ağaç şeker"}}]}\n\ndata: [DONE]\n\n');
  mockFetchChunks([...bytes].map((b) => Uint8Array.of(b))); // bayt bayt
  let out = ''; await sendChat({ messages, onText: (t) => (out += t) });
  expect(out).toBe('ağaç şeker');
});
it('[DONE] gelmeden biterse interrupted', async () => {
  mockFetchChunks([enc('data: {"choices":[{"delta":{"content":"yarım"}}]}\n\n')]);
  await expect(sendChat({ messages, onText() {} })).rejects.toMatchObject({ code: 'interrupted' });
});
it('HTML çalıştırılmaz, yazı olarak görünür', () => {
  const div = document.createElement('div');
  div.append(renderMarkdown('<img src=x onerror=alert(1)> **kalın**'));
  expect(div.querySelector('img')).toBeNull();
  expect(div.textContent).toContain('<img src=x onerror=alert(1)>');
  expect(div.querySelector('strong').textContent).toBe('kalın');
});
```

Ek durumlar: 429 `{error:'user_limit'}` → `code: 'user_limit'`; `fetch` reddi → `network`; `AbortError` aynen iletilir; en çok son 20 mesaj gönderilir. Biçimlendirme: `-` ve `1.` listeleri, `###` başlık, `` `kod` ``, kapanmamış ``` kod kutusu; bağlantılar düz yazı kalır.

- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** İki dosyayı yaz. `TextDecoder` `{ stream: true }` ile kullanılır. `renderMarkdown` yalnızca `createElement` ve `textContent` kullanır; `innerHTML` yasak.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit: `feat: add streaming client and safe markdown`. PR aç, testler geçince merge et.

### Task 6: Ekran

**Files:**
- Create: `site/index.html`, `site/404.html`, `site/css/style.css`, `site/js/app.js`, `site/img/logo.webp`, `site/img/chip.webp`, `site/favicon.ico`, `playwright.config.js`
- Test: `tests/e2e/site.spec.js`

**Interfaces:**
- Consumes: `createStore`, `sendChat`, `ChatError`, `renderMarkdown`, `config.js`

- [ ] **Step 1: Playwright testlerini yaz** (`page.route` ile sahte API; 1280×800 ve 390×844 boyutlarında):
  - Örnek soruya basınca mesaj gider, cevap görünür; sayfa yenilenince sohbet durur.
  - Enter gönderir, Shift+Enter satır açar; boş mesaj gönderilmez; çift basış tek istek yapar.
  - 1.001 karakterde gönderme kapanır ve sayaç `1001/1000` yazar.
  - "Durdur" akışı keser, gelen kısım kalır.
  - Sohbet silme önce sorar; "Vazgeç" silmez. "Hepsini sil" listeyi boşaltır.
  - İki indirme düğmesinin adresi `DOWNLOAD_URL` ile aynıdır; boyut yazısı görünür. Telefonda "Bunu bilgisayarından indir" yazar.
  - `user_limit` → "Bugünlük 20 mesajın bitti. Yarın gel ya da uygulamayı indir."; `site_limit` → "Site bugünlük doldu. Yarın gel ya da uygulamayı indir."; `network`/`service` → "Cevap alınamadı" ve "Tekrar dene"; ikinci denemede kullanıcı mesajı çiftlenmez.
  - **Review Focus 1:** akış yarıda kesilince gelen yazı kalır, "Tekrar dene" çıkar.
  - **Review Focus 3:** cevap gelirken başka sohbete geçilince cevap eski sohbete yazılır; sohbet silinirse istek iptal edilir ve sohbet geri gelmez.
  - `API_URL` boşsa kutu kapalıdır, "Sohbet çok yakında açılacak" yazar, indirme çalışır.
  - Telefonda ☰ paneli açılır, Esc ile kapanır; yatay kaydırma oluşmaz.
- [ ] **Step 2:** `pnpm test:e2e` → FAIL.
- [ ] **Step 3:** Logoları `../mehbur_ai/assets/logo.png` dosyasından üret (`chip.webp`: sol üstteki çip simgesi, yaklaşık x 35-395, y 25-375). Kaynak dosyaya dokunma.
- [ ] **Step 4:** `index.html` ve `style.css` yaz: spec'teki ekran düzeni, renkler ve metinler. İndirme metni: "Windows için. İndirilen dosya 14 MB; kurulumda yaklaşık 140 MB program dosyası ve 3,4–5,2 GB yapay zeka modeli iner." SmartScreen notu ve "Sitede ve uygulamada fark ne?" kutusu eklenir. CSP meta etiketi: `default-src 'self'; connect-src 'self' https://*.workers.dev http://localhost:8787`. Klavye odağı görünür, cevap alanı `aria-live="polite"`, `prefers-reduced-motion` desteklenir.
- [ ] **Step 5:** `app.js` yaz. Yayındaki akış, başladığı sohbetin `id`'sine bağlıdır; aynı anda tek akış olur.
- [ ] **Step 6:** `pnpm test` ve `pnpm test:e2e` → PASS.
- [ ] **Step 7:** `pnpm dev:api` ve `pnpm dev:site` ile iki boyutta ekran görüntüsü al, gözle kontrol et, proje sahibine göster. Beğenmediği yerleri düzelt; o onaylamadan Step 8'e geçme.
- [ ] **Step 8:** Commit: `feat: add chat and download page`. PR aç, testler geçince merge et.

### Task 7: Siteyi yayınla

**Files:**
- Create: `.github/workflows/test.yml`, `.github/workflows/pages.yml`, `site/robots.txt`, `site/sitemap.xml`
- Modify: `README.md`, `CHANGELOG.md`, `PROGRESS.md`

- [ ] **Step 1:** `test.yml`: PR'larda `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm test:e2e`. `pages.yml`: main'e merge olunca yalnızca `site/` klasörünü yayınlar; izinler `contents: read`, `pages: write`, `id-token: write`. Action'ların güncel ana sürümleri kullanılır.
- [ ] **Step 2:** Pages kaynağını GitHub Actions yap: `gh api -X POST repos/mehburai/mehburai.github.io/pages -f build_type=workflow`.
- [ ] **Step 3:** Commit: `chore: publish site with GitHub Pages`. PR aç, kontroller yeşilse merge et.
- [ ] **Step 4:** Doğrula: `https://mehburai.github.io/` 200 döner, konsolda hata yok, indirme düğmesi `MehburAI.zip` indirir, sohbet kutusu "çok yakında" yazar.

### Task 8: Sohbeti aç

**Ön koşul:** Ücretsiz Cloudflare hesabı açılır ve hesap sahibi bu bilgisayarda `pnpm wrangler login` ile giriş yapar. `workers.dev` adı seçilirken gerçek ad soyad kullanılmaz.

**Files:**
- Modify: `site/js/config.js` (`API_URL`), `CHANGELOG.md`, `PROGRESS.md`

- [ ] **Step 1:** `pnpm deploy:api` → `https://mehburai-api.<ad>.workers.dev`.
- [ ] **Step 2:** Gerçek modelle `Origin: https://mehburai.github.io` başlığıyla 5 soru dene: selamlaşma, ödev sorusu, kod, küfür, uygunsuz istek. Beklenen: düzgün Türkçe, düşünme metni yok, küfre küfür yok, uygunsuz istek reddedilir. Model `enable_thinking` ayarını tanımazsa dur ve bildir.
- [ ] **Step 3:** Cloudflare panelinden bu 5 mesajın neuron tutarını oku. Mesaj başına 32'yi aşıyorsa site sınırını `9600 / ölçülen` değerine indir ve spec'i güncelle.
- [ ] **Step 4:** `API_URL`'yi yaz, `feature/enable-chat` branch'inde commit: `feat: enable live chat`. PR aç, testler geçince merge et.
- [ ] **Step 5:** Yayındaki sitede telefondan ve bilgisayardan birer mesaj dene. Çalışıyorsa `v1.0.0` tag'ini öner.
