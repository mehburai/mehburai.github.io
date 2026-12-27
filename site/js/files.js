// Eklenen dosyayı tarayıcının içinde okur. Dosyanın kendisi hiçbir yere gönderilmez;
// yapay zekaya yalnızca buradan çıkan yazı gider.
import { describeExe, isExe } from './exe.js';
import { listZip, MAX_OUTPUT, readEntry } from './zip.js';

export const MAX_FILE = 100 * 1024 * 1024;
// Worker'daki sınır 9000; uzun dosyada yazının başı alınır.
export const MAX_TEXT = 8000;
const MAX_PAGES = 30;
// Mozilla'nın PDF okuyucusu; pdfjs-dist paketinden kopyalandı (bkz. README).
const PDFJS = '/vendor/pdfjs/';

// Dosyayı { name, text, cut } olarak okur. cut: yazının yalnızca başı alındı.
// Taranmış PDF'te yazı yoktur; ilk sayfanın resmi { image } olarak döner.
export async function readFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (startsWith(bytes, '%PDF')) {
    const { text, image } = await readPdf(bytes);
    return image ? { image } : result(file.name, text);
  }
  return describe(file.name, bytes);
}

export async function describe(name, bytes) {
  return result(name, await textOf(name, bytes));
}

function result(name, text) {
  // Emoji gibi iki parçalı harfler ortadan bölünmesin.
  const short = text.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/, '');
  return { name: name.slice(-200) || 'dosya', text: short, cut: short.length < text.length };
}

async function textOf(name, bytes) {
  if (bytes.length === 0) return 'Bu dosya boş.';
  if (isExe(bytes)) return report(bytes, describeExe(bytes));
  if (startsWith(bytes, 'PK')) {
    try {
      return await readZip(name, bytes);
    } catch {
      return report(bytes, ['Tür: zip dosyası, ama okunamadı; bozuk ya da yarım inmiş olabilir.']);
    }
  }
  return decode(bytes) ?? report(bytes, ['Tür: yazı olmayan dosya', `İçinde okunabilen yazılar:\n${readable(bytes)}`]);
}

async function report(bytes, lines) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  const [first, ...rest] = lines;
  return [first, `Boyut: ${bytes.length} bayt`, `SHA-256: ${hex}`, ...rest].join('\n');
}

const startsWith = (bytes, text) => [...text].every((char, i) => bytes[i] === char.charCodeAt(0));

// Yazı dosyasıysa yazısını, değilse null döner.
function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  // Yazı dosyalarında sekme ve satır sonu dışında kontrol karakteri bulunmaz.
  const sample = bytes.subarray(0, 64 * 1024);
  if (sample.some((b) => b < 9 || (b > 13 && b < 32 && b !== 27))) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1254').decode(bytes);
  }
}

// Yazı olmayan dosyanın içindeki en az 6 harflik okunabilir parçalar.
function readable(bytes) {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, 4 * 1024 * 1024));
  return (text.match(/[\x20-\x7e]{6,}/g) ?? []).slice(0, 150).join('\n') || '(yok)';
}

// --- Word, Excel, PowerPoint ve zip ---

async function readZip(name, bytes) {
  const entries = listZip(bytes);
  const named = (pattern) =>
    entries
      .filter((entry) => pattern.test(entry.name))
      // slide10, slide2'den sonra gelsin.
      .sort((x, y) => x.name.localeCompare(y.name, 'en', { numeric: true }));
  const budget = { left: MAX_OUTPUT };
  const xml = async (entry) => new DOMParser().parseFromString(await readEntry(bytes, entry, budget), 'application/xml');
  const text = await readDocument(named, xml, budget);
  if (text !== null) return budget.left > 0 ? text : `(Belge çok büyük, yalnızca başı okundu.)\n${text}`;

  const files = entries.filter((entry) => !entry.name.endsWith('/'));
  const lines = files.slice(0, 200).map((entry) => `${entry.name} (${entry.size} bayt)`);
  const kind = /\.(jar|apk|zip)$/i.exec(name)?.[1].toLowerCase() ?? 'zip';
  return report(bytes, [`Tür: ${kind} dosyası`, `İçinde ${files.length} dosya var:`, ...lines]);
}

// Belgenin yazısını, zip bir belge değilse null döner.
async function readDocument(named, xml, budget) {

  const [word] = named(/^word\/document\.xml$/);
  if (word) return paragraphs(await xml(word)) || 'Bu belgede yazı yok.';

  const sheets = named(/^xl\/worksheets\/sheet\d+\.xml$/);
  if (sheets.length) {
    const [strings] = named(/^xl\/sharedStrings\.xml$/);
    const shared = strings ? all(await xml(strings), 'si').map((si) => clip(textIn(si))) : [];
    return collect(sheets, async (entry) => table(await xml(entry), shared), 'Sayfa', budget);
  }

  const slides = named(/^ppt\/slides\/slide\d+\.xml$/);
  if (slides.length) return collect(slides, async (entry) => paragraphs(await xml(entry)), 'Slayt', budget);

  const [open] = named(/^content\.xml$/); // LibreOffice belgeleri
  if (open) return join(all(await xml(open), 'p'), (p) => p.textContent, '\n').trim() || 'Bu belgede yazı yok.';
  return null;
}

// Yeterince yazı birikince gerisi okunmaz.
async function collect(entries, read, label, budget) {
  let text = '';
  for (const [i, entry] of entries.entries()) {
    text += `${text && '\n'}${label} ${i + 1}\n${await read(entry)}`;
    if (text.length > MAX_TEXT || budget.left <= 0) break;
  }
  return text;
}

// Sınırı aşan yazının gerisi atılır; 1 fazlası, yazının kesildiğini belli eder.
const clip = (text) => text.slice(0, MAX_TEXT + 1);

// Parçaları birleştirir; yeterince yazı birikince durur. Baştaki boş parçalar atlanır.
function join(items, read, separator) {
  let text = '';
  for (const item of items) {
    const part = clip(read(item));
    if (text || part.trim()) text += (text && separator) + part;
    if (text.length > MAX_TEXT) break;
  }
  return text;
}

const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const textIn = (node) => all(node, 't').map((t) => t.textContent).join('');
const paragraphs = (doc) => join(all(doc, 'p'), textIn, '\n').trim();

function table(doc, shared) {
  const cell = (c) => {
    const type = c.getAttribute('t');
    if (type === 'inlineStr') return textIn(c);
    const value = all(c, 'v')[0]?.textContent ?? '';
    return type === 's' ? (shared[Number(value)] ?? '') : value;
  };
  const cells = (row) => {
    let line = '';
    for (const [i, c] of all(row, 'c').entries()) {
      line += (i ? '\t' : '') + cell(c);
      if (line.length > MAX_TEXT) break;
    }
    return line;
  };
  return join(all(doc, 'row').slice(0, 2000), cells, '\n');
}

// --- PDF ---

async function readPdf(bytes) {
  // Büyük kütüphane yalnızca PDF eklenince iner.
  const pdfjs = await import(/* @vite-ignore */ `${PDFJS}pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    let text = '';
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES) && text.length <= MAX_TEXT; i++) {
      const { items } = await (await pdf.getPage(i)).getTextContent();
      text += items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join('') + '\n';
    }
    if (text.trim()) return { text: text.trim() };
    return { image: await firstPage(pdf) };
  } finally {
    await task.destroy();
  }
}

async function firstPage(pdf) {
  const page = await pdf.getPage(1);
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 1024 / Math.max(size.width, size.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
