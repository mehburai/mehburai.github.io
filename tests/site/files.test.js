import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { describe as describeFile, MAX_TEXT } from '../../site/js/files.js';
import { makeExe } from './make-exe.js';

const enc = (text) => new TextEncoder().encode(text);
const read = (name, bytes) => describeFile(name, bytes instanceof Uint8Array ? bytes : enc(bytes));

// Testler için küçük bir zip dosyası kurar.
function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc(text);
    const data = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, Buffer.from(name), data);
    directory.push(entry, Buffer.from(name));
    offset += 30 + Buffer.byteLength(name) + data.length;
  }
  const size = Buffer.concat(directory).length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...directory, end]));
}

it('yazı dosyasını olduğu gibi okur', async () =>
  expect(await read('not.txt', 'ağaç\nşeker')).toEqual({ name: 'not.txt', text: 'ağaç\nşeker', cut: false }));

it('eski Türkçe (windows-1254) ve UTF-16 dosyayı okur', async () => {
  expect((await read('a.txt', Uint8Array.of(0xfe, 0x65, 0x6b, 0x65, 0x72))).text).toBe('şeker');
  expect((await read('a.txt', Uint8Array.of(0xff, 0xfe, 0x5f, 0x01, 0x65, 0x00))).text).toBe('şe');
});

it('uzun dosyanın başını alır ve bunu bildirir', async () => {
  const { text, cut } = await read('uzun.txt', 'a'.repeat(MAX_TEXT + 1));
  expect([text.length, cut]).toEqual([MAX_TEXT, true]);
});

it('boş dosyayı söyler', async () => expect((await read('a.txt', '')).text).toContain('boş'));

it('Word belgesinin yazısını okur', async () => {
  const xml =
    '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Merhaba</w:t></w:r><w:r><w:t xml:space="preserve"> dünya</w:t></w:r></w:p><w:p><w:r><w:t>İkinci</w:t></w:r></w:p></w:body></w:document>';
  expect((await read('a.docx', zip({ 'word/document.xml': xml }))).text).toBe('Merhaba dünya\nİkinci');
});

it('Excel tablosunun hücrelerini okur', async () => {
  const text = await read(
    'a.xlsx',
    zip({
      'xl/sharedStrings.xml': '<sst><si><t>Ad</t></si><si><r><t>No</t></r><r><t>t</t></r></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row><c t="inlineStr"><is><t>Ali</t></is></c><c><v>85</v></c></row></sheetData></worksheet>',
    }),
  );
  expect(text.text).toBe('Sayfa 1\nAd\tNot\nAli\t85');
});

it('PowerPoint slaytlarını sırayla okur', async () => {
  const slide = (t) => `<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const files = { 'ppt/slides/slide10.xml': slide('on'), 'ppt/slides/slide2.xml': slide('iki') };
  expect((await read('a.pptx', zip(files))).text).toBe('Slayt 1\niki\nSlayt 2\non');
});

it('açılınca devleşen belgede okumayı keser ve bunu söyler', async () => {
  const sheet = `<worksheet>${' '.repeat(2 * 1024 * 1024)}</worksheet>`;
  const sheets = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet]));
  const { text } = await read('bomba.xlsx', zip(sheets));
  expect(text).toContain('Sayfa 10');
  expect(text).not.toContain('Sayfa 12');
  expect(text).toContain('yalnızca başı okundu');
});

it('aynı uzun yazıyı binlerce kez gösteren tablo belleği doldurmaz', async () => {
  const { text, cut } = await read(
    'bomba.xlsx',
    zip({
      'xl/sharedStrings.xml': `<sst><si><t>${'a'.repeat(1024 * 1024)}</t></si></sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet><row>${'<c t="s"><v>0</v></c>'.repeat(3000)}</row></worksheet>`,
    }),
  );
  expect(text).toMatch(/^Sayfa 1\na+$/);
  expect([text.length, cut]).toEqual([MAX_TEXT, true]);
});

it('zip içindeki dosyaları listeler', async () => {
  const { text } = await read('a.zip', zip({ 'oku.txt': 'x', 'kur.exe': 'yy' }));
  expect(text).toContain('oku.txt');
  expect(text).toContain('kur.exe');
});

it('exe dosyasının kimliğini çalıştırmadan okur', async () => {
  const bytes = makeExe();
  const { text } = await read('oyun.exe', bytes);
  for (const part of [
    'Windows programı',
    '64 bit',
    'Ürün adı: Örnek Oyun',
    'Yapımcı: Mehbur',
    'Sürüm: 1.2.3',
    'Yönetici izni: ister',
    'Dijital imza: dosyanın içinde yok',
    'KERNEL32.dll',
    'https://ornek.example',
    'SHA-256: ',
  ]) {
    expect(text).toContain(part);
  }
});

it.each([1, 64, 70, 200, 500, 700])('yarım kalmış exe hata vermez: %i bayt', async (length) => {
  const { text } = await read('bozuk.exe', makeExe().slice(0, length + 2));
  expect(text).toContain('SHA-256');
});

it('bozuk zip ve bilinmeyen dosyada da bilgi verir', async () => {
  expect((await read('a.zip', Uint8Array.of(0x50, 0x4b, 3, 4, 0, 0, 1, 2))).text).toContain('SHA-256');
  const bytes = new Uint8Array(300).map((_, i) => (i * 7) % 32);
  bytes.set(enc('okunabilir yazi'), 100);
  const { text } = await read('a.bin', bytes);
  expect(text).toContain('okunabilir yazi');
  expect(text).toContain('300 bayt');
});

it('sitedeki pdf.js, kurulu paketle aynıdır', () => {
  for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
    const site = readFileSync(`site/vendor/pdfjs/${file}`, 'utf8');
    expect(site === readFileSync(`node_modules/pdfjs-dist/legacy/build/${file}`, 'utf8')).toBe(true);
  }
});
