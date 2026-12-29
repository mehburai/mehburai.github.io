import { readFileSync, statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { POSE } from '../../worker/src/pose.js';
import { makeExe } from '../site/make-exe.js';

const DOWNLOAD_URL = 'https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip';
const API = 'http://localhost:8787/api/chat';

const line = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const full = (text) => ({ body: line(text) + 'data: [DONE]\n\n' });
const cut = (text) => ({ body: line(text) }); // [DONE] yok: cevap yarıda kesildi
const fail = (error, status) => ({ status, body: JSON.stringify({ error }) });

// Sahte API: her istek sıradaki cevabı alır, son cevap tekrarlanır. Gelen istekleri döndürür.
async function mockApi(page, ...replies) {
  const requests = [];
  await page.route(API, async (route) => {
    const reply = replies[Math.min(requests.length, replies.length - 1)];
    requests.push(route.request().postDataJSON().messages);
    if (reply === 'offline') return route.abort();
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, ...reply });
  });
  return requests;
}

// Parçaları testin elle gönderdiği API: cevabın ortasında olanları denemek için.
async function liveApi(page) {
  await page.addInitScript((url) => {
    const realFetch = window.fetch;
    window.live = { count: 0, aborted: false };
    window.fetch = async (input, init) => {
      if (input !== url) return realFetch(input, init);
      window.live.count += 1;
      const body = new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder();
          window.live.send = (text) => controller.enqueue(encoder.encode(text));
          init.signal.addEventListener('abort', () => {
            window.live.aborted = true;
            controller.error(init.signal.reason);
          });
        },
      });
      return new Response(body);
    };
  }, API);
  return {
    send: (text) => page.evaluate((t) => window.live.send(t), line(text)),
    finish: () => page.evaluate(() => window.live.send('data: [DONE]\n\n')),
    aborted: () => page.evaluate(() => window.live.aborted),
    count: () => page.evaluate(() => window.live.count),
  };
}

// Tek sayfalık küçük bir PDF kurar.
function makePdf(content) {
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let text = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const at = text.length;
    text += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const start = text.length;
  return `${text}xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
}

const input = (page) => page.getByRole('textbox', { name: 'Mesajın' });
const sendButton = (page) => page.getByRole('button', { name: 'Gönder' });
const stopButton = (page) => page.getByRole('button', { name: 'Durdur' });
const retryButton = (page) => page.getByRole('button', { name: 'Tekrar dene' });
const chat = (page) => page.locator('#thread');
const sidebar = (page) => page.getByRole('complementary');
const chatItem = (page, title) => sidebar(page).getByRole('button', { name: title, exact: true });

// Telefonda sol bölüm kapalı başlar.
async function openSidebar(page) {
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  await expect(sidebar(page)).toBeVisible();
}

async function newChat(page) {
  await openSidebar(page);
  await sidebar(page).getByRole('button', { name: 'Yeni sohbet' }).click();
}

async function ask(page, text) {
  await input(page).fill(text);
  await input(page).press('Enter');
}

// Kalan hak her sayfa açılışında sorulur; testler gerçek API'ye gitmesin.
const QUOTA = { share: 0.9, left: { chat: 900, image: 62, song: 205, video: 29 } };
const mockQuota = (page, quota = QUOTA) =>
  page.route('http://localhost:8787/api/quota', (route) =>
    route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(typeof quota === 'function' ? quota() : quota) }),
  );
test.beforeEach(({ page }) => mockQuota(page));

test.describe('sohbet', () => {
  test('örnek soru gönderilir, cevap gelir ve yenileyince sohbet durur', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const requests = await mockApi(page, full('Çok **büyük** bir yıldız çöker.'));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Merhaba, ben MehburAI/ })).toBeVisible();

    await page.getByRole('button', { name: 'Kara delikler nasıl oluşur?' }).click();
    await expect(chat(page).getByText('Kara delikler nasıl oluşur?')).toBeVisible();
    await expect(chat(page).locator('strong', { hasText: 'büyük' })).toBeVisible();
    expect(requests).toEqual([[{ role: 'user', content: 'Kara delikler nasıl oluşur?' }]]);

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Kara delikler nasıl oluşur?').click();
    await expect(chat(page).getByText('bir yıldız çöker.')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('sonraki mesajla birlikte önceki konuşma da gider', async ({ page }) => {
    const requests = await mockApi(page, full('Merhaba!'), full('İyiyim.'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(chat(page).getByText('Merhaba!')).toBeVisible();
    await ask(page, 'nasılsın');
    await expect(chat(page).getByText('İyiyim.')).toBeVisible();
    expect(requests[1].map((m) => m.content)).toEqual(['selam', 'Merhaba!', 'nasılsın']);
  });

  test('Shift+Enter satır açar, Enter gönderir', async ({ page }) => {
    const requests = await mockApi(page, full('tamam'));
    await page.goto('/');
    await input(page).fill('bir');
    await input(page).press('Shift+Enter');
    await input(page).pressSequentially('iki');
    await expect(input(page)).toHaveValue('bir\niki');
    expect(requests).toHaveLength(0);
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('');
    await expect(chat(page).getByText('tamam')).toBeVisible();
    expect(requests[0][0].content).toBe('bir\niki');
  });

  test('bilgisayarda örnek soruya basınca hemen yazmaya devam edilebilir', async ({ page, isMobile }) => {
    // Telefonda ekran klavyesi cevabı kapatmasın diye yazı kutusuna geçilmez.
    test.skip(isMobile, 'yalnızca bilgisayar');
    await mockApi(page, full('tamam'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Kesirleri pizzayla anlat' }).click();
    await expect(input(page)).toBeFocused();
  });

  test('boş mesaj gönderilmez', async ({ page }) => {
    const requests = await mockApi(page, full('tamam'));
    await page.goto('/');
    await expect(sendButton(page)).toBeDisabled();
    await ask(page, '   ');
    await expect(sendButton(page)).toBeDisabled();
    expect(requests).toHaveLength(0);
  });

  test('çift basış tek istek yapar', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await input(page).fill('selam');
    await sendButton(page).evaluate((button) => {
      button.click();
      button.click();
    });
    await live.send('merhaba');
    await expect(chat(page).getByText('merhaba')).toBeVisible();
    expect(await live.count()).toBe(1);
  });

  test('1000 karakter gider, 1001 karakter gitmez ve sayaç gösterilir', async ({ page }) => {
    const requests = await mockApi(page, full('tamam'));
    await page.goto('/');
    await input(page).fill('a'.repeat(1001));
    await expect(page.getByText('1001/1000')).toBeVisible();
    await expect(sendButton(page)).toBeDisabled();
    await input(page).press('Enter');
    expect(requests).toHaveLength(0);
    await input(page).fill('a'.repeat(1000));
    await expect(sendButton(page)).toBeEnabled();
  });

  test('cevaptaki HTML çalışmaz, yazı olarak görünür', async ({ page }) => {
    await mockApi(page, full('<img src=x onerror="window.hacked=1">'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(chat(page).getByText('<img src=x')).toBeVisible();
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  });

  test('ilk parça gelene kadar beklendiği yazar', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'selam');
    await expect(chat(page).getByText('Cevap geliyor')).toBeVisible();
    await live.send('merhaba');
    await expect(chat(page).getByText('merhaba')).toBeVisible();
    await expect(chat(page).getByText('Cevap geliyor')).toBeHidden();
  });

  test('Durdur cevabı keser, gelen kısım kalır', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'masal anlat');
    await live.send('Bir varmış');
    await expect(chat(page).getByText('Bir varmış')).toBeVisible();
    await stopButton(page).click();
    await expect(sendButton(page)).toBeVisible();
    expect(await live.aborted()).toBe(true);
    await expect(chat(page).getByText('Bir varmış')).toBeVisible();
    await expect(retryButton(page)).toBeHidden();
    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'masal anlat').click();
    await expect(chat(page).getByText('Bir varmış')).toBeVisible();
  });

  test('hiç yazı gelmeden durdurulursa tekrar denenebilir, boş cevap kaydedilmez', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'selam');
    await stopButton(page).click();
    await retryButton(page).click();
    await live.send('merhaba');
    await live.finish();
    await expect(sendButton(page)).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mehburai.chats.v1')));
    expect(saved[0].messages.map((m) => m.content)).toEqual(['selam', 'merhaba']);
  });
});

test.describe('hatalar', () => {
  for (const [code, text] of [
    ['user_limit', 'Bugünlük hakkın bitti. Saat '],
    ['site_limit', 'Site bugünlük doldu. Saat '],
  ]) {
    test(`${code}: hakkın bittiği yazar`, async ({ page }) => {
      await mockApi(page, fail(code, 429));
      await page.goto('/');
      await ask(page, 'selam');
      await expect(page.getByText(text)).toBeVisible();
      await expect(retryButton(page)).toBeHidden();
    });
  }

  test('kalan hak seçili işe göre yazar, her cevaptan sonra yenilenir, bitince saat ve kara delik çıkar', async ({ page }) => {
    let share = 0.9;
    await mockQuota(page, () => ({ share, left: { chat: share * 1000, image: Math.floor(share * 69), song: 5, video: 4 } }));
    await mockApi(page, full('Merhaba!'), fail('site_limit', 429));
    // Kara delik için API'ye gidilmez.
    let videos = 0;
    await page.route('http://localhost:8787/api/video', (route) => {
      videos += 1;
      return route.abort();
    });
    await page.goto('/');
    const quota = page.locator('#quota');
    await expect(quota).toHaveText('Kalan: ~900 mesaj');
    await page.getByRole('button', { name: /^Dosya ekle, görsel/ }).click();
    await page.getByRole('button', { name: 'Görsel oluştur', exact: true }).click();
    await expect(quota).toHaveText('Kalan: ~62 görsel');
    await page.getByRole('button', { name: 'Kaldır' }).click();
    share = 0.1;
    await ask(page, 'selam');
    await expect(quota).toHaveText('Kalan: ~100 mesaj');
    await expect(quota).toHaveClass(/low/);
    share = 0.005;
    await page.reload();
    await expect(quota).toHaveText('Kalan: ~5 mesaj');
    await page.getByRole('button', { name: /^Dosya ekle, görsel/ }).click();
    await page.getByRole('button', { name: 'Görsel oluştur', exact: true }).click();
    await expect(quota).toHaveText('Kalan: 0 görsel');
    await page.getByRole('button', { name: 'Kaldır' }).click();
    share = 0;
    await ask(page, 'yine selam');
    await expect(quota).toHaveText(/^Yenilenme: \d\d:\d\d$/);
    await expect(page.getByText(/^Site bugünlük doldu\. Saat \d\d:\d\d olunca/)).toBeVisible();
    await page.getByRole('button', { name: 'Kara delik videosu yap' }).click();
    await expect(chat(page).getByRole('img', { name: 'Kara delik' })).toBeVisible();
    expect(videos).toBe(0);
  });

  test('kalan hak öğrenilemezse gösterge çıkmaz, sohbet çalışır', async ({ page }) => {
    await page.route('http://localhost:8787/api/quota', (route) => route.fulfill({ status: 404 }));
    await mockApi(page, full('Merhaba!'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(chat(page).getByText('Merhaba!')).toBeVisible();
    await expect(page.locator('#quota')).toBeHidden();
  });

  for (const [name, reply] of [
    ['internet yoksa', 'offline'],
    ['servis hata verirse', fail('service', 502)],
    ['cevap boş gelirse', full('')],
  ]) {
    test(`${name} tekrar denenir ve mesaj çiftlenmez`, async ({ page }) => {
      const requests = await mockApi(page, reply, full('Merhaba!'));
      await page.goto('/');
      await ask(page, 'selam');
      await expect(page.getByText('Cevap alınamadı')).toBeVisible();
      await retryButton(page).click();
      await expect(chat(page).getByText('Merhaba!')).toBeVisible();
      await expect(page.getByText('Cevap alınamadı')).toBeHidden();
      await expect(chat(page).getByText('selam', { exact: true })).toHaveCount(1);
      expect(requests[1]).toEqual([{ role: 'user', content: 'selam' }]);
    });
  }

  test('cevap yarıda kesilirse gelen yazı kalır ve tekrar denenir', async ({ page }) => {
    const requests = await mockApi(page, cut('Yarım kalan'), full('Tam cevap'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(retryButton(page)).toBeVisible();
    await expect(chat(page).getByText('Yarım kalan')).toBeVisible();
    await retryButton(page).click();
    await expect(chat(page).getByText('Tam cevap')).toBeVisible();
    await expect(chat(page).getByText('Yarım kalan')).toBeHidden();
    expect(requests[1]).toEqual([{ role: 'user', content: 'selam' }]);
  });

  test('yarım cevaptan sonra yeni mesaj yazılırsa yarım cevap konuşmada kalır', async ({ page }) => {
    const requests = await mockApi(page, cut('Yarım kalan'), full('Tam cevap'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(retryButton(page)).toBeVisible();
    await ask(page, 'devam et');
    await expect(chat(page).getByText('Tam cevap')).toBeVisible();
    expect(requests[1].map((m) => m.content)).toEqual(['selam', 'Yarım kalan', 'devam et']);
  });

  test('cevapsız kalan mesaj sayfa yenilenince de tekrar denenebilir', async ({ page }) => {
    await mockApi(page, 'offline', full('Merhaba!'));
    await page.goto('/');
    await ask(page, 'selam');
    await expect(retryButton(page)).toBeVisible();
    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'selam').click();
    await retryButton(page).click();
    await expect(chat(page).getByText('Merhaba!')).toBeVisible();
  });
});

test.describe('sohbet listesi', () => {
  test('cevap gelirken başka sohbete geçilirse cevap eski sohbete yazılır', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'birinci');
    await live.send('ilk ');
    await expect(chat(page).getByText('ilk')).toBeVisible();

    await newChat(page);
    await expect(chat(page).getByText('ilk')).toBeHidden();
    // Aynı anda tek cevap gelir; diğer sohbette gönderme beklemede kalır.
    await ask(page, 'ikinci');
    expect(await live.count()).toBe(1);
    await live.send('cevap');
    await live.finish();
    await expect(sendButton(page)).toBeEnabled();
    await expect(chat(page).getByText('ilk cevap')).toBeHidden();

    await openSidebar(page);
    await chatItem(page, 'birinci').click();
    await expect(chat(page).getByText('ilk cevap')).toBeVisible();
  });

  test('cevap gelirken sohbet silinirse istek iptal olur ve sohbet geri gelmez', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'selam');
    await live.send('merhaba');
    await expect(chat(page).getByText('merhaba')).toBeVisible();
    await openSidebar(page);
    await sidebar(page).getByRole('button', { name: '“selam” sohbetini sil' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sil', exact: true }).click();
    await expect.poll(live.aborted).toBe(true);
    await expect(chatItem(page, 'selam')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Merhaba, ben MehburAI/ })).toBeVisible();
    await page.reload();
    await openSidebar(page);
    await expect(chatItem(page, 'selam')).toHaveCount(0);
  });

  test('cevap bitince klavyenin listedeki yeri kaybolmaz', async ({ page }) => {
    const live = await liveApi(page);
    await page.goto('/');
    await ask(page, 'selam');
    await openSidebar(page);
    await chatItem(page, 'selam').focus();
    await live.send('merhaba');
    await live.finish();
    await expect(page.locator('.live')).toHaveCount(0);
    await expect(chatItem(page, 'selam')).toBeFocused();
  });

  test('silmeden önce sorar, Vazgeç silmez, Hepsini sil listeyi boşaltır', async ({ page }) => {
    await mockApi(page, full('tamam'));
    await page.goto('/');
    await ask(page, 'birinci');
    await expect(chat(page).getByText('tamam')).toBeVisible();
    await newChat(page);
    await ask(page, 'ikinci');
    await expect(chat(page).getByText('tamam')).toBeVisible();

    await openSidebar(page);
    const dialog = page.getByRole('dialog');
    await sidebar(page).getByRole('button', { name: '“birinci” sohbetini sil' }).click();
    await dialog.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(chatItem(page, 'birinci')).toBeVisible();

    await sidebar(page).getByRole('button', { name: '“birinci” sohbetini sil' }).click();
    await dialog.getByRole('button', { name: 'Sil', exact: true }).click();
    await expect(chatItem(page, 'birinci')).toHaveCount(0);
    await expect(chatItem(page, 'ikinci')).toBeVisible();

    await sidebar(page).getByRole('button', { name: 'Hepsini sil' }).click();
    await dialog.getByRole('button', { name: 'Hepsini sil' }).click();
    await expect(chatItem(page, 'ikinci')).toHaveCount(0);
    await expect(sidebar(page).getByRole('button', { name: 'Hepsini sil' })).toBeHidden();
  });
});

test.describe('artı düğmesi', () => {
  const IMAGE_API = 'http://localhost:8787/api/image';
  const PHOTO = 'site/img/logo.webp';
  const plus = (page) => page.getByRole('button', { name: 'Dosya ekle, görsel, şarkı veya video oluştur' });
  const choose = async (page, name) => {
    await plus(page).click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  const attach = async (page, file = PHOTO, button = 'Fotoğraf ekle') => {
    const chooser = page.waitForEvent('filechooser');
    await choose(page, button);
    await (await chooser).setFiles(file);
  };

  // Sahte çizim: gerçek bir JPEG döner, gelen istekleri biriktirir.
  async function mockImage(page, reply) {
    const prompts = [];
    await page.route(IMAGE_API, async (route) => {
      prompts.push(route.request().postDataJSON().prompt);
      const image = await page.evaluate(() => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
        canvas.getContext('2d').fillRect(0, 0, 64, 64);
        return canvas.toDataURL('image/jpeg').split(',')[1];
      });
      const headers = { 'Access-Control-Allow-Origin': '*' };
      await route.fulfill({ headers, ...(reply ?? { body: JSON.stringify({ image }) }) });
    });
    return prompts;
  }
  // Görsel tarayıcı deposundan biraz sonra gelir.
  const width = (img) => expect.poll(() => img.evaluate((node) => node.naturalWidth));

  test('fotoğraf küçültülüp soruyla gider, sonraki soruda da hatırlanır, yenileyince durur', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const requests = await mockApi(page, full('Bir logo.'), full('Mavi.'));
    await page.goto('/');
    await attach(page);
    await expect(page.getByText('Fotoğraf eklendi')).toBeVisible();
    await expect(page.getByText(/Yüzün, adın ya da özel bilgiler görünmesin/)).toBeVisible();
    await ask(page, 'Bu ne?');
    await expect(chat(page).getByText('Bir logo.')).toBeVisible();
    await expect(page.getByText('Fotoğraf eklendi')).toBeHidden();
    expect(requests[0]).toEqual([{ role: 'user', content: 'Bu ne?', image: expect.stringMatching(/^data:image\/jpeg;base64,/) }]);
    expect(requests[0][0].image.length).toBeLessThan(600_000);

    await ask(page, 'Rengi ne?');
    await expect(chat(page).getByText('Mavi.')).toBeVisible();
    expect(requests[1].map((m) => Boolean(m.image))).toEqual([true, false, false]);

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Bu ne?').click();
    await width(chat(page).getByRole('img', { name: 'Eklediğin fotoğraf' })).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('yazı yazmadan da fotoğraf gönderilir, eklenen fotoğraf kaldırılabilir', async ({ page }) => {
    const requests = await mockApi(page, full('Bir logo.'));
    await page.goto('/');
    await attach(page);
    await page.getByRole('button', { name: 'Kaldır' }).click();
    await expect(sendButton(page)).toBeDisabled();
    await attach(page);
    await sendButton(page).click();
    await expect(chat(page).getByText('Bir logo.')).toBeVisible();
    expect(requests[0][0].content).toBe('Bu fotoğrafta ne var?');
  });

  test('resim olmayan dosya eklenmez', async ({ page }) => {
    await mockApi(page, full('x'));
    await page.goto('/');
    await attach(page, { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('resim değil') });
    await expect(page.getByText('Bu dosya açılamadı. JPG ya da PNG dene.')).toBeVisible();
    await expect(sendButton(page)).toBeDisabled();
  });

  const attachFile = (page, name, buffer) =>
    attach(page, { name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) }, 'Dosya ekle');

  test('dosyanın yazısı soruyla gider, sonraki soruda hatırlanır, yenileyince adı durur', async ({ page }) => {
    const requests = await mockApi(page, full('Bir not.'), full('Evet.'));
    await page.goto('/');
    await attachFile(page, 'not.txt', 'süt al');
    await expect(page.getByText('not.txt')).toBeVisible();
    await expect(page.getByText(/İçindeki yazı internetteki bir servise gider/)).toBeVisible();
    await sendButton(page).click();
    await expect(chat(page).getByText('Bir not.')).toBeVisible();
    const file = { name: 'not.txt', text: 'süt al' };
    expect(requests[0]).toEqual([{ role: 'user', content: 'Bu dosya ne? Kısaca anlat.', file }]);

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Bu dosya ne? Kısaca anlat.').click();
    await expect(chat(page).getByText('not.txt')).toBeVisible();
    await ask(page, 'Süt var mı?');
    await expect(chat(page).getByText('Evet.')).toBeVisible();
    expect(requests[1].map((m) => m.file)).toEqual([file, undefined, undefined]);
  });

  test('exe çalıştırılmadan okunur, uzun yazının başı alınır', async ({ page }) => {
    const requests = await mockApi(page, full('Bir oyun.'));
    await page.goto('/');
    await attachFile(page, 'oyun.exe', makeExe());
    await expect(page.getByText('oyun.exe')).toBeVisible();
    await ask(page, 'Güvenli mi?');
    await expect(chat(page).getByText('Bir oyun.')).toBeVisible();
    expect(requests[0][0].file.text).toContain('Ürün adı: Örnek Oyun');
    await attachFile(page, 'uzun.txt', 'a'.repeat(20_000));
    await expect(page.getByText(/Dosya uzun, yalnızca başı okundu/)).toBeVisible();
  });

  test('PDF yazısı okunur, yazısız PDF resim olarak eklenir, bozuk PDF söylenir', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const requests = await mockApi(page, full('Bir ödev.'));
    await page.goto('/');
    await attachFile(page, 'odev.pdf', makePdf('BT /F1 24 Tf 20 100 Td (Merhaba odev) Tj ET'));
    await expect(page.getByText('odev.pdf')).toBeVisible();
    await ask(page, 'Bu ne?');
    await expect(chat(page).getByText('Bir ödev.')).toBeVisible();
    expect(requests[0][0].file).toEqual({ name: 'odev.pdf', text: 'Merhaba odev' });
    await attachFile(page, 'tarama.pdf', makePdf('0 1 1 rg 20 20 100 100 re f'));
    await expect(page.getByText('Fotoğraf eklendi')).toBeVisible();
    await attachFile(page, 'bozuk.pdf', '%PDF-1.4 bozuk');
    await expect(page.getByText('Bu dosya açılamadı. Bozuk ya da şifreli olabilir.')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('görsel çizilir, kaydedilir, yenileyince durur ve hakkında soru sorulur', async ({ page }) => {
    const prompts = await mockImage(page);
    const requests = await mockApi(page, full('Siyah bir kare.'));
    await page.goto('/');
    await choose(page, 'Görsel oluştur');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ne çizeyim?');
    await ask(page, 'Uzayda kedi');
    const picture = chat(page).getByRole('img', { name: 'Uzayda kedi' });
    await expect(picture).toBeVisible();
    await width(picture).toBe(64);
    expect(prompts).toEqual(['Uzayda kedi']);
    const [jpg, png] = [await save(page, 'JPG'), await save(page, 'PNG')];
    expect([jpg.suggestedFilename(), png.suggestedFilename()]).toEqual(['mehburai.jpg', 'mehburai.png']);
    expect(readFileSync(await png.path()).subarray(1, 4).toString()).toBe('PNG');
    for (const [type, start] of [['PDF', '%PDF'], ['SVG', '<svg'], ['TIFF', 'II*'], ['ICO', '\0\0\x01'], ['GIF', 'GIF89a'], ['PSD', '8BPS']]) {
      const file = await save(page, type);
      expect(readFileSync(await file.path()).subarray(0, start.length).toString()).toBe(start);
    }
    // Çizimden sonra yazı kutusu normal sohbete döner.
    await expect(input(page)).toHaveAttribute('placeholder', 'Bir şey sor');

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Uzayda kedi').click();
    await width(picture).toBe(64);
    await ask(page, 'Bu görselde ne var?');
    await expect(chat(page).getByText('Siyah bir kare.')).toBeVisible();
    expect(requests[0]).toEqual([
      { role: 'user', content: 'Bu görselde ne var?', image: expect.stringMatching(/^data:image\/jpeg/) },
    ]);
  });

  for (const [error, status, text] of [
    ['unsafe', 422, 'Bunu çizemem. Başka bir şey dene.'],
    ['user_limit', 429, 'Bugünlük hakkın bitti. Saat '],
  ]) {
    test(`${error}: neden çizilmediği yazar, tekrar denenmez`, async ({ page }) => {
      await mockImage(page, fail(error, status));
      await page.goto('/');
      await choose(page, 'Görsel oluştur');
      await ask(page, 'bir şey');
      await expect(chat(page).getByText(text)).toBeVisible();
      await expect(retryButton(page)).toBeHidden();
    });
  }

  test('çizim durdurulup tekrar denenebilir', async ({ page }) => {
    let calls = 0;
    await page.route(IMAGE_API, () => (calls += 1)); // cevap vermez
    await page.goto('/');
    await choose(page, 'Görsel oluştur');
    await ask(page, 'kedi');
    await expect(page.getByText('Çiziyorum')).toBeVisible();
    await stopButton(page).click();
    await retryButton(page).click();
    await expect.poll(() => calls).toBe(2);
  });

  test('sohbet silinince görseli de silinir', async ({ page }) => {
    await mockImage(page);
    await page.goto('/');
    await choose(page, 'Görsel oluştur');
    await ask(page, 'kedi');
    await expect(chat(page).getByRole('img', { name: 'kedi' })).toBeVisible();
    const saved = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const open = indexedDB.open('mehburai');
            open.onsuccess = () => {
              const count = open.result.transaction('images').objectStore('images').count();
              count.onsuccess = () => resolve(count.result);
            };
          }),
      );
    await expect.poll(saved).toBe(1);
    await openSidebar(page);
    await sidebar(page).getByRole('button', { name: '“kedi” sohbetini sil' }).click();
    await page.getByRole('button', { name: 'Sil', exact: true }).click();
    await expect.poll(saved).toBe(0);
  });

  const SONG_API = 'http://localhost:8787/api/song';
  const four = (text) => [1, 2, 3, 4].map((n) => `${text} ${n}`);
  const song = {
    title: 'Tilki Şarkısı', tempo: 150, key: 0, minor: false, style: 'pop', lead: 'piano',
    verse1: four('birinci'), chorus: four('nakarat'), verse2: four('ikinci'),
    verseChords: [1, 5, 6, 4], chorusChords: [4, 5, 1, 6],
    verseMelody: Array(4).fill('3--34-5-2-2-3--.'), chorusMelody: Array(4).fill('8--7--5-6-5-3---'),
  };
  async function mockSong(page, reply = { body: JSON.stringify({ song }) }) {
    const prompts = [];
    await page.route(SONG_API, (route) => {
      prompts.push(route.request().postDataJSON().prompt);
      return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, ...reply });
    });
    return prompts;
  }

  test('şarkı yapılır, çalar, sözü parlar, kaydedilir, yenileyince durur ve sorusu sorulur', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const prompts = await mockSong(page);
    const requests = await mockApi(page, full('Tilkiyi anlatıyor.'));
    await page.goto('/');
    await choose(page, 'Şarkı yap');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ne hakkında şarkı yapayım?');
    await ask(page, 'Neşeli tilki');
    const audio = chat(page).locator('audio');
    await expect(audio).toBeVisible({ timeout: 20_000 });
    expect(prompts).toEqual(['Neşeli tilki']);
    await expect(chat(page).getByText('Tilki Şarkısı')).toBeVisible();
    await expect(chat(page).getByRole('link', { name: 'Sesin kaynağı' })).toBeVisible();
    // 2 ölçü giriş + 32 ölçü şarkı + 1 ölçü kapanış, ölçüsü 1,6 sn; sonunda 2 sn yankı.
    await expect.poll(() => audio.evaluate((node) => Math.round(node.duration))).toBe(58);

    await audio.evaluate((node) => {
      node.muted = true;
      node.currentTime = 4;
      return node.play();
    });
    await expect(chat(page).locator('.now')).toHaveText('birinci 1');
    await expect.poll(() => audio.evaluate((node) => node.currentTime)).toBeGreaterThan(4);
    await audio.evaluate((node) => node.pause());

    const [wav, mp3] = [await save(page, 'WAV'), await save(page, 'MP3')];
    expect([wav.suggestedFilename(), mp3.suggestedFilename()]).toEqual(['mehburai.wav', 'mehburai.mp3']);
    const sizes = [wav, mp3].map(async (file) => statSync(await file.path()).size);
    expect(await sizes[1]).toBeGreaterThan(500_000);
    expect(await sizes[1]).toBeLessThan((await sizes[0]) / 4);
    // FLAC geri açılınca WAV ile aynı sesi verir.
    const flac = await save(page, 'FLAC');
    const [same, small] = await page.evaluate(
      async (files) => {
        const context = new OfflineAudioContext(2, 1, 32000);
        const bytes = files.map((file) => Uint8Array.from(atob(file), (char) => char.charCodeAt(0)).buffer);
        const [a, b] = await Promise.all(bytes.map((buffer) => context.decodeAudioData(buffer.slice(0))));
        const equal = [0, 1].every((c) => {
          const other = b.getChannelData(c);
          return a.getChannelData(c).every((value, i) => Math.abs(value - other[i]) < 1e-4);
        });
        return [equal && a.length === b.length, bytes[1].byteLength < bytes[0].byteLength * 0.8];
      },
      await Promise.all([wav, flac].map(async (file) => readFileSync(await file.path()).toString('base64'))),
    );
    expect([same, small]).toEqual([true, true]);
    const ogg = await save(page, 'OGG');
    expect(readFileSync(await ogg.path()).subarray(0, 4).toString()).toBe('OggS');
    await expect(input(page)).toHaveAttribute('placeholder', 'Bir şey sor');

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Neşeli tilki').click();
    await expect(audio).toBeVisible({ timeout: 20_000 });
    await ask(page, 'Bu şarkı neyi anlatıyor?');
    await expect(chat(page).getByText('Tilkiyi anlatıyor.')).toBeVisible();
    // Yapay zekaya notalar değil, yalnızca sözler gider.
    expect(requests[0]).toEqual([
      { role: 'user', content: 'Neşeli tilki' },
      { role: 'assistant', content: expect.stringMatching(/^Tilki Şarkısı\n\nbirinci 1\n/) },
      { role: 'user', content: 'Bu şarkı neyi anlatıyor?' },
    ]);
    expect(errors).toEqual([]);
  });

  test('uygunsuz şarkı isteğinde nedeni yazar, tekrar denenmez', async ({ page }) => {
    await mockSong(page, fail('unsafe', 422));
    await page.goto('/');
    await choose(page, 'Şarkı yap');
    await ask(page, 'bir şey');
    await expect(chat(page).getByText('Bunun şarkısını yapamam. Başka bir şey dene.')).toBeVisible();
    await expect(retryButton(page)).toBeHidden();
  });

  test('tarayıcı sesi üretemezse sözler yine görünür', async ({ page }) => {
    await page.addInitScript(() => delete window.OfflineAudioContext);
    await mockSong(page);
    await page.goto('/');
    await choose(page, 'Şarkı yap');
    await ask(page, 'tilki');
    await expect(chat(page).getByText('Bu tarayıcı şarkıyı çalamadı.')).toBeVisible();
    await expect(chat(page).getByText('birinci 1')).toBeVisible();
  });

  test('ses bankası inmezse çalgılar yine çalar ve bu yazılır', async ({ page }) => {
    await page.route('**/voice/voice.bin', (route) => route.abort());
    await mockSong(page);
    await page.goto('/');
    await choose(page, 'Şarkı yap');
    await ask(page, 'tilki');
    await expect(chat(page).locator('audio')).toBeVisible({ timeout: 20_000 });
    await expect(chat(page).getByText('Ses indirilemedi, yalnızca çalgılar çalıyor.')).toBeVisible();
    await expect(chat(page).getByRole('link', { name: 'Sesin kaynağı' })).toBeHidden();
  });

  const VIDEO_API = 'http://localhost:8787/api/video';
  // Kaydet'e basar, dosya türünü seçer ve inen dosyayı döner.
  async function save(page, type) {
    await chat(page).getByRole('button', { name: 'Kaydet' }).click();
    const download = page.waitForEvent('download');
    await chat(page).getByRole('button', { name: type, exact: true }).click();
    return download;
  }
  // Sahte video: hayvan yerine API'nin örnek duruşu, yer yerine renkli çizgiler.
  async function mockVideo(page, animal = POSE) {
    await page.route(VIDEO_API, async (route) => {
      const scene = await page.evaluate(() => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 1792, height: 448 });
        const context = canvas.getContext('2d');
        for (let x = 0; x < 1792; x += 64) {
          context.fillStyle = `hsl(${x} 60% 50%)`;
          context.fillRect(x, 0, 64, 448);
        }
        return canvas.toDataURL('image/jpeg').split(',')[1];
      });
      await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ animal, scene }) });
    });
  }
  // Tuvalin küçük bir kopyası; iki kopya aynıysa görüntü durmuştur.
  const snapshot = (canvas) =>
    canvas.evaluate(
      (node) =>
        new Promise((resolve) => {
          requestAnimationFrame(() => {
            const copy = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
            copy.getContext('2d').drawImage(node, 0, 0, 64, 36);
            resolve(copy.toDataURL());
          });
        }),
    );

  test('hayvan yürür, duraklar, kaydedilir, yenileyince durur, silinince resimleri de silinir', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await mockVideo(page);
    const requests = await mockApi(page, full('Merhaba.'));
    await page.goto('/');
    await choose(page, 'Video yap');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ne videosu yapayım?');
    await ask(page, 'Ormanda tilki');
    const canvas = chat(page).getByRole('img', { name: 'Ormanda tilki' });
    await expect(canvas).toBeVisible();
    const first = await snapshot(canvas);
    await expect.poll(() => snapshot(canvas)).not.toBe(first);

    const file = await save(page, 'WEBM');
    expect(file.suggestedFilename()).toBe('mehburai.webm');
    expect(statSync(await file.path()).size).toBeGreaterThan(20_000);
    await chat(page).getByRole('button', { name: 'Duraklat' }).click();
    await expect(chat(page).getByRole('button', { name: 'Oynat' })).toBeVisible();

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'Ormanda tilki').click();
    await expect(canvas).toBeVisible();
    // Video isteği yapay zekayla sohbete karışmaz.
    await ask(page, 'Selam');
    await expect(chat(page).getByText('Merhaba.')).toBeVisible();
    expect(requests[0]).toEqual([{ role: 'user', content: 'Selam' }]);

    const saved = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const open = indexedDB.open('mehburai');
            open.onsuccess = () => {
              const count = open.result.transaction('images').objectStore('images').count();
              count.onsuccess = () => resolve(count.result);
            };
          }),
      );
    expect(await saved()).toBe(2);
    await openSidebar(page);
    await sidebar(page).getByRole('button', { name: '“Ormanda tilki” sohbetini sil' }).click();
    await page.getByRole('button', { name: 'Sil', exact: true }).click();
    await expect.poll(saved).toBe(0);
    expect(errors).toEqual([]);
  });

  // Sahte film: öndeki şey yeşil zeminde kırmızı bir kutu, yer renkli bir resim.
  async function mockFilm(page, film, parts = []) {
    const plan = { move: 'none', effect: 'none', look: 'none', flip: false, wheels: [], flows: [], ...film };
    await page.route(VIDEO_API, async (route) => {
      const pictures = await page.evaluate((names) => {
        const paint = (back, box) => {
          const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 576 });
          const context = canvas.getContext('2d');
          context.fillStyle = back;
          context.fillRect(0, 0, 1024, 576);
          for (let x = 0; x < 1024 && !box; x += 32) {
            context.fillStyle = `hsl(${x} 60% 50%)`;
            context.fillRect(x, x / 2, 32, 300);
          }
          context.fillStyle = '#c02020';
          if (box) context.fillRect(300, 200, 400, 180);
          return canvas.toDataURL('image/jpeg').split(',')[1];
        };
        return Object.fromEntries(names.map((name) => [name, name === 'subject' ? paint('#00c800', true) : paint('#80a0c0')]));
      }, parts);
      await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ film: plan, ...pictures }) });
    });
  }

  for (const [prompt, film, parts] of [
    ['kara delik', { backdrop: 'hole' }],
    ['güneş sistemi', { backdrop: 'solar' }],
    ['süpernova', { backdrop: 'nova' }],
    ['solucan deliği', { backdrop: 'wormhole' }],
    ['uzayda roket', { backdrop: 'stars', move: 'rocket', effect: 'meteors' }, ['subject']],
    ['halkalı gezegen', { backdrop: 'planet', look: 'rings' }, ['place']],
    ['güneş', { backdrop: 'planet', look: 'glow' }, ['place']],
    ['galaksi', { backdrop: 'galaxy' }, ['place']],
    ['yağmurda araba', { backdrop: 'place', move: 'drive', effect: 'storm', flip: true, wheels: [[0.35, 0.6, 0.05]] }, ['subject', 'place']],
    ['denizde gemi', { backdrop: 'place', move: 'sail', effect: 'snow' }, ['subject', 'place']],
    ['şelale', { backdrop: 'place', effect: 'leaves', flows: [{ kind: 'water', toward: 'down', box: [0, 0, 1, 1] }] }, ['place']],
    ['yanardağ', { backdrop: 'place', effect: 'embers', flows: [{ kind: 'lava', toward: 'down', box: [0, 0, 1, 1] }] }, ['place']],
    ['havai fişek', { backdrop: 'place', effect: 'fireworks' }, ['place']],
    ['toz', { backdrop: 'place', effect: 'motes' }, ['place']],
    ['balık', { backdrop: 'place', move: 'swim', effect: 'bubbles' }, ['subject', 'place']],
  ]) {
    test(`video oynar: ${prompt}`, async ({ page }) => {
      const errors = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(e.message));
      await mockFilm(page, film, parts);
      await page.goto('/');
      await choose(page, 'Video yap');
      await ask(page, prompt);
      const canvas = chat(page).getByRole('img', { name: prompt });
      await expect(canvas).toBeVisible();
      const first = await snapshot(canvas);
      await expect.poll(() => snapshot(canvas)).not.toBe(first);
      expect(errors).toEqual([]);
    });
  }

  test('video başka türe çevrilir', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await mockVideo(page);
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'Ormanda tilki');
    const mkv = await save(page, 'MKV');
    expect(mkv.suggestedFilename()).toBe('mehburai.mkv');
    const bytes = readFileSync(await mkv.path());
    expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    expect(bytes.subarray(0, 64).toString('latin1')).toContain('matroska');
    expect(bytes.length).toBeGreaterThan(20_000);
    expect(errors).toEqual([]);
  });

  test('kara delik kaydedilir, yenileyince durur', async ({ page }) => {
    await mockFilm(page, { backdrop: 'hole' });
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'kara delik');
    const canvas = chat(page).getByRole('img', { name: 'kara delik' });
    await expect(canvas).toBeVisible();
    const gif = readFileSync(await (await save(page, 'GIF')).path());
    expect(gif.subarray(0, 6).toString()).toBe('GIF89a');
    expect(gif.length).toBeGreaterThan(20_000);
    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'kara delik').click();
    await expect(canvas).toBeVisible();
  });

  test('tür düğmeyle ya da yazıyla seçilir, API\'ye gider, düğmeler sayfayı taşırmaz', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const bodies = [];
    page.on('request', (request) => request.url() === VIDEO_API && request.method() === 'POST' && bodies.push(request.postDataJSON()));
    await mockFilm(page, { backdrop: 'hole' });
    await page.goto('/');
    await expect(page.getByRole('radio', { name: 'Sinematik' })).toBeHidden();
    await choose(page, 'Video yap');
    const right = await page.locator('.topbar').evaluate((node) => node.getBoundingClientRect().right);
    expect(right).toBeLessThanOrEqual(page.viewportSize().width);
    await page.getByRole('radio', { name: 'Eski film' }).check();
    await ask(page, 'ışığı yutan delik');
    const canvas = chat(page).getByRole('img', { name: 'ışığı yutan delik', exact: true });
    await expect(canvas).toBeVisible();
    const first = await snapshot(canvas);
    await expect.poll(() => snapshot(canvas)).not.toBe(first);
    await chat(page).getByRole('button', { name: 'Duraklat' }).click();

    await choose(page, 'Video yap');
    await expect(page.getByRole('radio', { name: 'Otomatik' })).toBeChecked();
    await ask(page, 'Sinematik delik');
    await expect(chat(page).getByRole('img', { name: 'Sinematik delik' })).toBeVisible();
    expect(bodies).toEqual([
      { prompt: 'ışığı yutan delik', style: 'retro' },
      { prompt: 'Sinematik delik', style: 'cinematic' },
    ]);
    expect(errors).toEqual([]);
  });

  test('Yaptıklarım albümü: süzer, büyütür, oynatır, sohbete götürür, silinen sohbetinki gider', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await mockImage(page);
    await mockSong(page);
    await page.goto('/');
    const openGallery = async () => {
      await openSidebar(page);
      await page.getByRole('button', { name: 'Yaptıklarım' }).click();
    };
    const gallery = page.getByRole('dialog', { name: 'Yaptıklarım' });
    const cards = gallery.getByRole('listitem');
    await openGallery();
    await expect(gallery.getByText('Burada henüz bir şey yok.')).toBeVisible();
    await gallery.getByRole('button', { name: 'Kapat' }).click();
    await page.keyboard.press('Escape');

    await choose(page, 'Görsel oluştur');
    await ask(page, 'mavi ejderha');
    await expect(chat(page).getByRole('img', { name: 'mavi ejderha' })).toBeVisible();
    await choose(page, 'Şarkı yap');
    await ask(page, 'tilki');
    await expect(chat(page).locator('audio')).toBeVisible({ timeout: 20_000 });
    await openSidebar(page);
    await page.getByRole('button', { name: 'Yeni sohbet' }).click();
    await choose(page, 'Video yap');
    await ask(page, 'kara delik');
    await expect(chat(page).getByRole('img', { name: 'kara delik' })).toBeVisible();

    await openGallery();
    await expect(cards.getByRole('button')).toHaveCount(3);
    await expect(gallery.locator('[data-kind=video] img')).toBeVisible({ timeout: 15_000 });
    await expect(gallery.locator('[data-kind=image] img')).toBeVisible();
    const overflow = await gallery.evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await gallery.getByRole('radio', { name: 'Şarkı' }).check();
    await expect(cards).toHaveCount(1);
    await gallery.getByRole('button', { name: 'Şarkı: Tilki Şarkısı' }).click();
    await expect(gallery.locator('audio')).toBeVisible({ timeout: 20_000 });
    await gallery.getByRole('button', { name: 'Geri' }).click();
    await expect(gallery.getByRole('button', { name: 'Şarkı: Tilki Şarkısı' })).toBeFocused();
    await gallery.getByRole('radio', { name: 'Tümü' }).check();
    await gallery.getByRole('button', { name: 'Video: kara delik' }).click();
    const canvas = gallery.getByRole('img', { name: 'kara delik' });
    const first = await snapshot(canvas);
    await expect.poll(() => snapshot(canvas)).not.toBe(first);
    await gallery.getByRole('button', { name: 'Geri' }).click();
    await gallery.getByRole('button', { name: 'Görsel: mavi ejderha' }).click();
    await gallery.getByRole('button', { name: 'Sohbete git' }).click();
    await expect(gallery).toBeHidden();
    await expect(chat(page).getByRole('img', { name: 'mavi ejderha' })).toBeVisible();

    await openSidebar(page);
    await page.getByRole('button', { name: '“kara delik” sohbetini sil' }).click();
    await page.getByRole('button', { name: 'Sil', exact: true }).click();
    await expect(chatItem(page, 'kara delik')).toBeHidden();
    await page.getByRole('button', { name: 'Yaptıklarım' }).click();
    await expect(cards).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  // answers: paylaşma ekranının sırayla vereceği hatalar; boşsa paylaşılır.
  const mockShare = (page, ...answers) =>
    page.addInitScript((list) => {
      window.shared = [];
      navigator.canShare = ({ files }) => files.length > 0;
      navigator.share = async ({ files: [file] }) => {
        const name = list.shift();
        if (name) throw new DOMException('', name);
        window.shared.push([file.name, file.type, file.size > 1000]);
      };
    }, answers);

  test('video hazırlanır, ikinci basışta paylaşılır', async ({ page }) => {
    test.setTimeout(60_000);
    await mockShare(page, 'NotAllowedError', 'AbortError');
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'kara delik');
    const button = (name) => chat(page).getByRole('button', { name, exact: true });
    await button('Paylaş').click();
    await expect(button('Hazırlanıyor…')).toBeDisabled();
    await expect(button('Kaydet')).toBeDisabled();
    await button('Hazır, paylaş').click({ timeout: 40_000 });
    // Vazgeçilirse hata yazmaz; hazır dosya yeniden kaydedilmeden paylaşılır.
    await button('Paylaş').click();
    await expect.poll(() => page.evaluate(() => window.shared)).toEqual([[expect.stringMatching(/^mehburai\.(mp4|webm)$/), expect.stringMatching(/^video\//), true]]);
    await expect(button('Paylaş')).toBeEnabled();
  });

  test('dosya paylaşamayan tarayıcıda Paylaş düğmesi çıkmaz, bozulursa söylenir', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => (navigator.canShare = () => false));
    await mockSong(page);
    await page.goto('/');
    await choose(page, 'Şarkı yap');
    await ask(page, 'tilki');
    await expect(chat(page).getByRole('button', { name: 'Kaydet' })).toBeVisible({ timeout: 20_000 });
    await expect(chat(page).getByRole('button', { name: 'Paylaş' })).toHaveCount(0);

    await mockShare(page, 'DataError');
    await page.reload();
    await openSidebar(page);
    await page.locator('.chat').click();
    await chat(page).getByRole('button', { name: 'Paylaş' }).click({ timeout: 20_000 });
    await expect(chat(page).getByRole('button', { name: 'Bu tarayıcı paylaşamadı.' })).toBeVisible({ timeout: 20_000 });
  });

  test('videoya müzik eklenir, birlikte çalar ve durur, sesli kaydedilir, hatırlanır, kaldırılır', async ({ page }) => {
    test.setTimeout(90_000);
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await mockSong(page);
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'kara delik');
    const button = (name) => chat(page).getByRole('button', { name, exact: true });
    await button('Müzik ekle').click();
    await expect(chat(page).getByText('Önce + düğmesiyle bir şarkı yap')).toBeVisible();
    await choose(page, 'Şarkı yap');
    await ask(page, 'tilki');
    await expect(chat(page).locator('.song audio')).toBeVisible({ timeout: 20_000 });

    await button('Müzik ekle').click();
    await button('Müzik ekle').click();
    await button('Tilki Şarkısı').click();
    const audio = chat(page).locator('.video audio');
    const paused = () => audio.evaluate((node) => node.paused);
    await expect(button('♪ Tilki Şarkısı')).toBeVisible({ timeout: 20_000 });
    await expect.poll(paused).toBe(false);
    // 4 satırlık nakarat: 8 ölçü, ölçüsü 1,6 sn.
    expect(await audio.evaluate((node) => node.duration)).toBeCloseTo(12.8, 1);
    await button('Duraklat').click();
    expect(await paused()).toBe(true);
    await button('Oynat').click();
    await expect.poll(paused).toBe(false);

    const video = chat(page).locator('.video');
    await video.getByRole('button', { name: 'Kaydet' }).click();
    await expect(video.getByRole('button', { name: 'GIF (sessiz)' })).toBeVisible();
    const download = page.waitForEvent('download');
    await video.getByRole('button', { name: 'WEBM', exact: true }).click();
    const bytes = readFileSync(await (await download).path()).toString('base64');
    const [seconds, loudest] = await page.evaluate(async (file) => {
      const data = Uint8Array.from(atob(file), (char) => char.charCodeAt(0)).buffer;
      const sound = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(data);
      return [sound.duration, sound.getChannelData(0).reduce((max, value) => Math.max(max, Math.abs(value)), 0)];
    }, bytes);
    expect(seconds).toBeGreaterThan(11);
    expect(loudest).toBeGreaterThan(0.2);

    await page.reload();
    await openSidebar(page);
    await chatItem(page, 'kara delik').click();
    await expect(button('♪ Tilki Şarkısı')).toBeVisible({ timeout: 20_000 });
    expect(await paused()).toBe(true);
    await button('♪ Tilki Şarkısı').click();
    await button('Müziği kaldır').click();
    await expect(button('Müzik ekle')).toBeVisible();
    await expect(button('Duraklat')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('uzun ipucu yazı kutusuna sığar, gönderince kutu eski boyuna döner', async ({ page }) => {
    await mockVideo(page);
    await page.goto('/');
    const height = () => input(page).evaluate((node) => node.clientHeight);
    const usual = await height();
    await choose(page, 'Video yap');
    expect(await input(page).evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0);
    await ask(page, 'tilki');
    await expect(chat(page).getByRole('img', { name: 'tilki' })).toBeVisible();
    expect(await height()).toBe(usual);
  });

  test('hareket istemeyen ziyaretçide yürüyüş kendiliğinden başlamaz', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockVideo(page);
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'tilki');
    await expect(chat(page).getByRole('button', { name: 'Oynat' })).toBeVisible();
  });

  test('hayvan ayırt edilemezse bunu yazar', async ({ page }) => {
    await mockVideo(page, readFileSync('site/img/og.jpg').toString('base64'));
    await page.goto('/');
    await choose(page, 'Video yap');
    await ask(page, 'tilki');
    await expect(chat(page).getByText('Bu video açılamadı.')).toBeVisible();
  });

  for (const [error, status, text] of [
    ['unsafe', 422, 'Bunun videosunu yapamam. Başka bir şey dene.'],
    ['user_limit', 429, 'Bugünlük hakkın bitti. Saat '],
  ]) {
    test(`video ${error}: nedeni yazar, tekrar denenmez`, async ({ page }) => {
      await page.route(VIDEO_API, (route) =>
        route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, ...fail(error, status) }),
      );
      await page.goto('/');
      await choose(page, 'Video yap');
      await ask(page, 'bir şey');
      await expect(chat(page).getByText(text)).toBeVisible();
      await expect(retryButton(page)).toBeHidden();
    });
  }

  test('menü Esc ile ve dışarı basınca kapanır', async ({ page }) => {
    await page.goto('/');
    const draw = page.getByRole('button', { name: 'Görsel oluştur', exact: true });
    await plus(page).click();
    await expect(draw).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(draw).toBeHidden();
    await expect(plus(page)).toBeFocused();
    await plus(page).click();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(draw).toBeHidden();
  });
});

test.describe('indirme ve sayfa', () => {
  test('iki indirme düğmesi de son sürümü indirir, boyutlar yazar', async ({ page, isMobile }) => {
    await page.goto('/');
    await expect(page.getByRole('banner').getByRole('link', { name: 'İndir' })).toHaveAttribute('href', DOWNLOAD_URL);
    await openSidebar(page);
    await expect(sidebar(page).getByRole('link', { name: "Windows'a indir" })).toHaveAttribute('href', DOWNLOAD_URL);
    await expect(
      page.getByText(
        'Windows için. İndirilen dosya 14 MB; kurulumda yaklaşık 140 MB program dosyası ve 3,4–5,2 GB yapay zeka modeli iner.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Bunu bilgisayarından indir')).toBeVisible({ visible: isMobile });
  });

  test('telefonda üstteki İndir önce bilgisayar notunu gösterir', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'yalnızca telefon');
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'İndir' }).click();
    await expect(page.getByText('Bunu bilgisayarından indir')).toBeInViewport();
  });

  test('tablette üstteki İndir sayfayı kilitlemez', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'yalnızca dokunmatik ekran');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'İndir' }).click();
    await expect(page.getByText('Bunu bilgisayarından indir')).toBeInViewport();
    await input(page).click({ timeout: 2000 });
    await expect(input(page)).toBeFocused();
  });

  test('fark kutusu ve Windows uyarısı açılır', async ({ page }) => {
    await page.goto('/');
    await openSidebar(page);
    await page.getByText('Windows uyarı verirse').click();
    await expect(page.getByText('Yine de çalıştır')).toBeVisible();
    await page.getByRole('button', { name: 'Sitede ve uygulamada fark ne?' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sitede ve uygulamada fark ne?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Kapat' }).click();
    await expect(dialog).toBeHidden();
  });

  test('API adresi boşsa sohbet kapalıdır, indirme çalışır', async ({ page }) => {
    await page.route('**/js/config.js*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/API_URL =[^;]*;/, "API_URL = '';");
      await route.fulfill({ response, body });
    });
    await page.goto('/');
    await expect(page.getByText('Sohbet çok yakında açılacak')).toBeVisible();
    await expect(input(page)).toBeDisabled();
    await expect(sendButton(page)).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Kara delikler nasıl oluşur?' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Dosya ekle, görsel, şarkı veya video oluştur' })).toBeDisabled();
    await expect(page.getByRole('banner').getByRole('link', { name: 'İndir' })).toHaveAttribute('href', DOWNLOAD_URL);
  });

  test('gizlilik uyarısı görünür, sayfa yana kaymaz', async ({ page }) => {
    await mockApi(page, full('```\n' + 'uzun_kod_'.repeat(60) + '\n```\n' + 'a'.repeat(400)));
    await page.goto('/');
    await expect(page.getByText('Mesajların internetteki bir servise gider, özel bilgi yazma.')).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await ask(page, 'b'.repeat(300));
    await expect(chat(page).locator('pre')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });

  test('en dar telefonda iki dilde de sayfa yana kaymaz', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'yalnızca telefon');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    // Harf genişliği cihazdan cihaza değişir; geniş bir yazı tipiyle de sığmalı.
    await page.evaluate(() => (document.body.style.fontFamily = 'Verdana, "DejaVu Sans", sans-serif'));
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await width()).toBe(320);
    await page.getByRole('button', { name: 'EN: Switch to English' }).click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Download' })).toBeVisible();
    expect(await width()).toBe(320);
  });

  test('telefonda menü açılır, Esc ile kapanır', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'yalnızca telefon');
    await page.goto('/');
    await expect(sidebar(page)).toBeHidden();
    const menu = page.getByRole('button', { name: 'Menüyü aç' });
    await menu.click();
    await expect(sidebar(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sidebar(page)).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test('İngilizceye geçince her yazı değişir, seçim hatırlanır, geri dönülür', async ({ page }) => {
    const turkish = async () => {
      const text = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('[aria-label], [placeholder], [alt]')].flatMap((node) =>
          ['aria-label', 'placeholder', 'alt'].map((name) => node.getAttribute(name) ?? ''),
        );
        return [document.body.textContent, ...labels].join('\n');
      });
      return text.replace('TR: Türkçeye geç', '').match(/.*[çğıöşüÇĞİÖŞÜ].*/g);
    };
    const requests = await mockApi(page, fail('user_limit', 429), full('A star collapses.'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await ask(page, 'hi');
    await expect(chat(page).getByText('Bugünlük hakkın bitti.')).toBeVisible();
    await page.getByRole('button', { name: 'EN: Switch to English' }).click();
    await expect(chat(page).getByText('You’ve used up your share for today.')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await turkish()).toBeNull();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hi, I’m MehburAI. What are you curious about today?' })).toBeVisible();
    expect(await turkish()).toBeNull();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'How do black holes form?' }).click();
    await expect(chat(page).getByText('A star collapses.')).toBeVisible();
    expect(requests[1][0].content).toBe('How do black holes form?');
    expect(await turkish()).toBeNull();

    await page.goto('/404.html');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page).toHaveTitle('Page not found | MehburAI');
    await page.getByRole('link', { name: 'Back to chat' }).click();
    await page.getByRole('button', { name: 'TR: Türkçeye geç' }).click();
    await expect(page.getByRole('heading', { name: /Merhaba, ben MehburAI/ })).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', 'Bir şey sor');
  });

  test('404 sayfası ana sayfaya götürür', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.getByRole('heading', { name: 'Bu sayfa yok' })).toBeVisible();
    await page.getByRole('link', { name: 'Sohbete dön' }).click();
    await expect(page.getByRole('heading', { name: /Merhaba, ben MehburAI/ })).toBeVisible();
  });

  test('bağlantı paylaşılınca başlık ve görsel çıkar', async ({ page, request }) => {
    await page.goto('/');
    const meta = (name) => page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute('content');
    expect(await meta('og:title')).toBe('MehburAI');
    expect(await meta('og:url')).toBe('https://mehburai.github.io/');
    expect(await meta('twitter:card')).toBe('summary_large_image');
    const image = await request.get(new URL(await meta('og:image')).pathname);
    expect(image.headers()['content-type']).toBe('image/jpeg');
    // WhatsApp büyük görselleri göstermeyebilir.
    expect((await image.body()).length).toBeLessThan(300_000);
  });

  test('arama motorları site haritasını bulur', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Sitemap: https://mehburai.github.io/sitemap.xml');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://mehburai.github.io/</loc>');
  });
});

test.describe('ana ekran ve çevrimdışı', () => {
  test('iPhone’da nasıl ekleneceği yazar, ana ekrandan açılınca düğme çıkmaz', async ({ browser }) => {
    const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1';
    const page = await browser.newPage({ userAgent, viewport: { width: 390, height: 844 }, locale: 'tr-TR', serviceWorkers: 'block' });
    await page.goto('http://localhost:5500/');
    await openSidebar(page);
    await page.getByRole('button', { name: 'Siteyi ana ekrana ekle' }).click();
    await expect(page.getByRole('dialog').getByText('“Ana Ekrana Ekle”yi seç.')).toBeVisible();
    await page.getByRole('button', { name: 'Tamam' }).click();
    await page.addInitScript(() => (navigator.standalone = true));
    await page.reload();
    await expect(page.locator('#install')).toBeHidden();
    await page.close();
  });

  test('internet yokken site açılır, eski sohbet okunur, uzay videosu yapılır', async ({ browser }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'tr-TR', serviceWorkers: 'allow' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const messages = [{ role: 'user', content: 'merhaba' }, { role: 'assistant', content: 'Eski cevap' }];
      if (!localStorage['mehburai.chats.v1']) localStorage['mehburai.chats.v1'] = JSON.stringify([{ id: '1', title: 'Eski', updatedAt: 1, messages }]);
    });
    await page.goto('http://localhost:5500/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((resolve) => setTimeout(resolve, 50));
    });
    // Deneme sunucusu (Vite) sayfaya kendi dosyasını ekler; o listede olmadığı için ilk kullanımda saklanır.
    await page.reload();
    await expect(page.locator('.chat')).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await page.locator('.chat').click({ timeout: 10_000 });
    await expect(page.getByText('Eski cevap')).toBeVisible();
    await page.locator('#plus').click();
    await page.getByRole('button', { name: 'Video yap', exact: true }).click();
    await ask(page, 'kara delik');
    await expect(chat(page).locator('.video canvas')).toBeVisible({ timeout: 20_000 });
    expect(errors).toEqual([]);
    await context.close();
  });
});
