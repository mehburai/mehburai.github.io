import { DurableObject } from 'cloudflare:workers';

// Cloudflare bütün siteye günde 10.000 neuron verir ve bitince isteği kendisi reddeder (chat.js, 4006); burada
// yalnızca bir kişinin payı sayılır. Kalan 2.000, biri payını bitirse de başkaları yazabilsin diyedir.
const USER_LIMIT = 8000;
// Her işin yaklaşık neuron tutarı. Mesajınki uzunluğuna göre değişir (chatCost).
const COSTS = {
  chat: 8,
  song: 35,
  image: 115,
  // Çizilmeyen görselin geri verilen kısmı; isteği denetlemek bir mesaj sayılır.
  picture: 107,
  video: 245,
  // Çizilmeyen videonun geri verilen kısmı.
  clip: 237,
};

// Model her mesajda geçmişi ve dosyayı baştan okur; uzun sohbet bu yüzden daha çok harcar. Ölçülen: kısa mesaj 2-11,
// geçmişi dolu mesaj 26, dosyalı mesaj en çok 35.
export function chatCost(messages) {
  // Emoji gibi harfler ve her mesajın başındaki işaretler de modele yük olur: bayt sayılır, mesaj başına 20 eklenir.
  const bytes = (text) => new TextEncoder().encode(text).length;
  const length = messages.reduce((sum, { content, file }) => sum + 20 + bytes(content) + bytes(file?.text ?? ''), 0);
  const photo = messages.some(({ image }) => image) ? 10 : 0;
  return COSTS.chat + Math.floor(length / 330) + photo;
}

// Sitenin dolduğunu yazan kayıt. Kişilerin anahtarı 64 harftir, karışmaz.
const FULL = 'full';

// İş adıyla ya da doğrudan tutarıyla verilir.
const costOf = (kind) => COSTS[kind] ?? kind;

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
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

// Günlük hak sayacı. Bütün site tek örneği paylaşır.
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
    if (this.#count(day, key) + costOf(kind) > USER_LIMIT) return { ok: false, error: 'user_limit' };
    this.#add(day, key, costOf(kind));
    return { ok: true };
  }

  async release(ip, now = Date.now(), kind = 'chat') {
    const day = dayOf(now);
    // Gün değiştiyse o günün kaydı zaten silinmiştir.
    if (this.#salt()?.day !== day) return;
    const key = await this.#userKey(ip, day);
    this.#add(day, key, -costOf(kind));
  }

  // { share: kalan pay (0-1), left: her işten yaklaşık kaç tane daha yapılabileceği }.
  async quota(ip, now = Date.now()) {
    const today = this.#salt()?.day ?? '';
    const day = dayOf(now) > today ? dayOf(now) : today;
    const key = await this.#userKey(ip, day);
    const rest = this.#count(day, FULL) ? 0 : Math.max(0, USER_LIMIT - this.#count(day, key));
    const left = Object.fromEntries(['chat', 'image', 'song', 'video'].map((kind) => [kind, Math.floor(rest / COSTS[kind])]));
    return { share: rest / USER_LIMIT, left };
  }

  // Bütün sitenin hakkı bitti; yarına kadar herkesin kalanı sıfır görünür.
  async close(now = Date.now()) {
    if (this.#salt()?.day === dayOf(now)) this.#add(dayOf(now), FULL, 1);
  }

  #add(day, key, amount) {
    this.sql.exec(
      'INSERT INTO usage VALUES (?1, ?2, MAX(0, ?3)) ON CONFLICT (day, key) DO UPDATE SET count = MAX(0, count + ?3)',
      day,
      key,
      amount,
    );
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
