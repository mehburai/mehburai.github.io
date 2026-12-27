import { expect, test } from '@playwright/test';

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
    ['user_limit', 'Bugünlük 20 mesajın bitti. Yarın gel ya da uygulamayı indir.'],
    ['site_limit', 'Site bugünlük doldu. Yarın gel ya da uygulamayı indir.'],
  ]) {
    test(`${code}: hakkın bittiği yazar`, async ({ page }) => {
      await mockApi(page, fail(code, 429));
      await page.goto('/');
      await ask(page, 'selam');
      await expect(page.getByText(text)).toBeVisible();
      await expect(retryButton(page)).toBeHidden();
    });
  }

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

  test('404 sayfası ana sayfaya götürür', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.getByRole('heading', { name: 'Bu sayfa yok' })).toBeVisible();
    await page.getByRole('link', { name: 'Sohbete dön' }).click();
    await expect(page.getByRole('heading', { name: /Merhaba, ben MehburAI/ })).toBeVisible();
  });

  test('arama motorları site haritasını bulur', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Sitemap: https://mehburai.github.io/sitemap.xml');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://mehburai.github.io/</loc>');
  });
});
