// Modelin cevabını biçimlendirir. Güvenlik için yalnızca createElement ve textContent
// kullanılır; cevaptaki HTML hiçbir zaman çalışmaz, bağlantılar düz yazı kalır.
const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+(.+)$/;
const BULLET = /^\s*[-*•]\s+(.+)$/;
const NUMBER = /^\s*(\d+)[.)]\s+(.+)$/;
const INLINE = /(`[^`]+`|\*\*(?=\S).+?\*\*)/;

export function renderMarkdown(text) {
  const root = document.createDocumentFragment();
  const lines = text.split(/\r?\n/);
  // Üst üste gelen satırların eklendiği açık paragraf veya liste.
  let block = null;

  const open = (tag) => {
    if (block?.localName !== tag) block = root.appendChild(document.createElement(tag));
    return block;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let match;
    if (FENCE.test(line)) {
      const code = [];
      // Cevap hâlâ geliyorsa kutu kapanmamış olabilir; sona kadar kod sayılır.
      while (++i < lines.length && !FENCE.test(lines[i])) code.push(lines[i]);
      const pre = root.appendChild(document.createElement('pre'));
      pre.appendChild(document.createElement('code')).textContent = code.join('\n');
      block = null;
    } else if (line.trim() === '') {
      block = null;
    } else if ((match = HEADING.exec(line))) {
      appendInline(root.appendChild(document.createElement('h3')), match[1]);
      block = null;
    } else if ((match = BULLET.exec(line))) {
      appendInline(open('ul').appendChild(document.createElement('li')), match[1]);
    } else if ((match = NUMBER.exec(line))) {
      const list = open('ol');
      if (!list.firstChild && match[1] !== '1') list.setAttribute('start', match[1]);
      appendInline(list.appendChild(document.createElement('li')), match[2]);
    } else {
      const paragraph = open('p');
      if (paragraph.firstChild) paragraph.append(document.createElement('br'));
      appendInline(paragraph, line);
    }
  }
  return root;
}

function appendInline(parent, text) {
  // split, eşleşen parçaları (kod veya kalın yazı) hep tek sıra numarasına koyar.
  text.split(INLINE).forEach((part, i) => {
    if (i % 2 === 0) {
      if (part) parent.append(part);
    } else if (part.startsWith('`')) {
      parent.appendChild(document.createElement('code')).textContent = part.slice(1, -1);
    } else {
      appendInline(parent.appendChild(document.createElement('strong')), part.slice(2, -2));
    }
  });
}
