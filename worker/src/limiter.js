import { DurableObject } from 'cloudflare:workers';

const USER_LIMIT = 20;
const SITE_LIMIT = 300;
const SITE_KEY = 'site';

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

  async consume(ip, now = Date.now()) {
    // Gece yarısı geç gelen dünkü istek bugüne sayılır; gün geriye dönmez.
    const today = this.#salt()?.day ?? '';
    const day = dayOf(now) > today ? dayOf(now) : today;
    const key = await this.#userKey(ip, day);
    // Buradan sonra await yok: aynı anda gelen istekler sınırı aşamaz.
    if (this.#count(day, SITE_KEY) >= SITE_LIMIT) return { ok: false, error: 'site_limit' };
    if (this.#count(day, key) >= USER_LIMIT) return { ok: false, error: 'user_limit' };
    for (const k of [SITE_KEY, key]) {
      this.sql.exec(
        'INSERT INTO usage VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET count = count + 1',
        day,
        k,
      );
    }
    return { ok: true };
  }

  async release(ip, now = Date.now()) {
    const day = dayOf(now);
    // Gün değiştiyse o günün kaydı zaten silinmiştir.
    if (this.#salt()?.day !== day) return;
    const key = await this.#userKey(ip, day);
    this.sql.exec(
      'UPDATE usage SET count = count - 1 WHERE day = ? AND key IN (?, ?) AND count > 0',
      day,
      SITE_KEY,
      key,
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
