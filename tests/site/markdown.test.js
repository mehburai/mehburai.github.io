import { expect, it } from 'vitest';
import { renderMarkdown } from '../../site/js/markdown.js';

function render(text) {
  const div = document.createElement('div');
  div.append(renderMarkdown(text));
  return div;
}

it('HTML çalıştırılmaz, yazı olarak görünür', () => {
  const div = render('<img src=x onerror=alert(1)> **kalın**');
  expect(div.querySelector('img')).toBeNull();
  expect(div.textContent).toContain('<img src=x onerror=alert(1)>');
  expect(div.querySelector('strong').textContent).toBe('kalın');
});

it.each([
  ['paragraflar ve satır sonu', 'bir\niki\n\nüç', '<p>bir<br>iki</p><p>üç</p>'],
  ['madde listesi', '- bir\n* **iki**', '<ul><li>bir</li><li><strong>iki</strong></li></ul>'],
  ['yazıdan sonra liste', 'Liste:\n- bir\nson', '<p>Liste:</p><ul><li>bir</li></ul><p>son</p>'],
  ['numaralı liste', '1. bir\n2. iki', '<ol><li>bir</li><li>iki</li></ol>'],
  ['bölünen numaralı liste kaldığı yerden sürer', '1. bir\n\n2. iki', '<ol><li>bir</li></ol><ol start="2"><li>iki</li></ol>'],
  ['başlık', '### Uzay\nyazı', '<h3>Uzay</h3><p>yazı</p>'],
  ['satır içi kod', '`a < b` ve `**x**`', '<p><code>a &lt; b</code> ve <code>**x**</code></p>'],
  ['kod kutusu', '```js\nlet a = "<b>";\n\n- x\n```\nson', '<pre><code>let a = "&lt;b&gt;";\n\n- x</code></pre><p>son</p>'],
  ['kapanmamış kod kutusu', '```\nyarım', '<pre><code>yarım</code></pre>'],
  ['bağlantı düz yazı kalır', '[a](javascript:alert(1)) https://x.example', '<p>[a](javascript:alert(1)) https://x.example</p>'],
  ['kapanmamış yıldız düz yazı kalır', '2 ** 3 ve **yarım', '<p>2 ** 3 ve **yarım</p>'],
  ['boşluklu yıldız düz yazı kalır', '** a **', '<p>** a **</p>'],
  ['boş metin', '', ''],
])('%s', (_, text, html) => expect(render(text).innerHTML).toBe(html));
