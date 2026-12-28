import { DurableObject } from 'cloudflare:workers';

const USER_LIMIT = 60;
// Cloudflare'in günlük ücretsiz hakkı 10.000 neuron. Bir pay 16 neuron sayılır; sıradan mesaj 2-11 harcar.
const SITE_LIMIT = 600;
const IMAGE_LIMIT = 5;
// Bir video yaklaşık 235 neuron: en çok iki çizim ve denetimleri. Hiç çizim gerekmezse hak geri verilir.
const VIDEO_LIMIT = 1;
const SITE_VIDEO_LIMIT = 5;
const SITE_KEY = 'site';
const SITE_VIDEO_KEY = 'site-video';
// Her işin haktan ne kadar düştüğü. Görsel çizmek yaklaşık 110 neuron harcar.
const COSTS = {
  chat: { site: 1, user: 1, image: 0 },
  file: { site: 2, user: 1, image: 0 },
  song: { site: 2, user: 1, image: 0 },
  image: { site: 7, user: 1, image: 1 },
  // Çizilmeyen görselin geri verilen kısmı; isteği denetlemek bir mesaj sayılır.
  picture: { site: 6, user: 0, image: 1 },
  video: { site: 15, user: 1, image: 0, video: 1 },
  // Çizilmeyen videonun geri verilen kısmı.
  clip: { site: 14, user: 0, image: 0, video: 1 },
};

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const imageKey = (key) => `image:${key}`;
const videoKey = (key) => `video:${key}`;
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// Bir ev IPv6'da çok sayıda adres kullanabilir; ilk 4 grup (/64) tek kişi sayılır.
export function clientKey(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array(zeros).fill('0'), ...right]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

// Günlük mesaj sayacı. Bütün site tek örneği paylaşır.
export class UsageLimiter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS usage (day TEXT, key TEXT, count INTEGER, PRIMARY KEY (day, key));
      CREATE TABLE IF NOT EXISTS salt (day TEXT PRIMARY KEY, value TEXT);
    `);
  }

  async consume(ip, now = Date.now(), kind = 'chat') {
    // Gece yarısı geç gelen dünkü istek bugüne sayılır; gün geriye dönmez.
    const today = this.#salt()?.day ?? '';
    const day = dayOf(now) > today ? dayOf(now) : today;
    const key = await this.#userKey(ip, day);
    // Buradan sonra await yok: aynı anda gelen istekler sınırı aşamaz.
    const cost = COSTS[kind];
    if (this.#count(day, SITE_KEY) + cost.site > SITE_LIMIT) return { ok: false, error: 'site_limit' };
    if (this.#count(day, key) + cost.user > USER_LIMIT) return { ok: false, error: 'user_limit' };
    if (this.#count(day, imageKey(key)) + cost.image > IMAGE_LIMIT) return { ok: false, error: 'image_limit' };
    if (cost.video) {
      if (this.#count(day, videoKey(key)) >= VIDEO_LIMIT) return { ok: false, error: 'video_limit' };
      if (this.#count(day, SITE_VIDEO_KEY) >= SITE_VIDEO_LIMIT) return { ok: false, error: 'video_site_limit' };
    }
    this.#add(day, key, cost, 1);
    return { ok: true };
  }

  async release(ip, now = Date.now(), kind = 'chat') {
    const day = dayOf(now);
    // Gün değiştiyse o günün kaydı zaten silinmiştir.
    if (this.#salt()?.day !== day) return;
    const key = await this.#userKey(ip, day);
    this.#add(day, key, COSTS[kind], -1);
  }

  #add(day, key, cost, sign) {
    const parts = [
      [SITE_KEY, cost.site],
      [key, cost.user],
      [imageKey(key), cost.image],
      [videoKey(key), cost.video],
      [SITE_VIDEO_KEY, cost.video],
    ];
    for (const [k, amount] of parts) {
      if (!amount) continue;
      this.sql.exec(
        'INSERT INTO usage VALUES (?1, ?2, MAX(0, ?3)) ON CONFLICT (day, key) DO UPDATE SET count = MAX(0, count + ?3)',
        day,
        k,
        amount * sign,
      );
    }
  }

  #count(day, key) {
    return this.sql.exec('SELECT count FROM usage WHERE day = ? AND key = ?', day, key).toArray()[0]?.count ?? 0;
  }

  #salt() {
    return this.sql.exec('SELECT day, value FROM salt').toArray()[0];
  }

  // IP yerine, tuzu her gün değişen karışımı saklanır.
  async #userKey(ip, day) {
    if (this.#salt()?.day !== day) {
      this.sql.exec('DELETE FROM usage');
      this.sql.exec('DELETE FROM salt');
      this.sql.exec('INSERT INTO salt VALUES (?, ?)', day, toHex(crypto.getRandomValues(new Uint8Array(32))));
    }
    const data = new TextEncoder().encode(this.#salt().value + clientKey(ip));
    return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  }
}
