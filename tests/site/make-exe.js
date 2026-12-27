// Testler için en küçük haliyle bir Windows programı (PE) kurar. Çalıştırılamaz.
const BASE = 0x1000; // bölümün bellekteki yeri
const RAW = 0x200; // bölümün dosyadaki yeri

export function makeExe() {
  const file = Buffer.alloc(RAW + 0x800);
  const at = (rva) => rva - BASE + RAW;
  file.write('MZ', 0);
  file.writeUInt32LE(0x40, 0x3c);
  file.write('PE\0\0', 0x40);
  file.writeUInt16LE(0x8664, 0x44); // 64 bit
  file.writeUInt16LE(1, 0x46); // tek bölüm
  file.writeUInt16LE(240, 0x54); // ek başlığın boyu
  const optional = 0x58;
  file.writeUInt16LE(0x20b, optional);
  file.writeUInt16LE(2, optional + 68); // pencereli program
  file.writeUInt32LE(16, optional + 108);
  const directory = (index, rva, size) => {
    file.writeUInt32LE(rva, optional + 112 + index * 8);
    file.writeUInt32LE(size, optional + 116 + index * 8);
  };
  const section = optional + 240;
  file.write('.data', section);
  file.writeUInt32LE(0x800, section + 8);
  file.writeUInt32LE(BASE, section + 12);
  file.writeUInt32LE(0x800, section + 16);
  file.writeUInt32LE(RAW, section + 20);

  // Kullandığı kütüphaneler
  directory(1, BASE, 40);
  file.writeUInt32LE(BASE + 0x40, at(BASE + 12));
  file.write('KERNEL32.dll\0', at(BASE + 0x40));
  file.write('https://ornek.example/indir\0', at(BASE + 0x60));

  // Kaynaklar: sürüm bilgisi (16) ve bildirim (24)
  const root = BASE + 0x100;
  directory(2, root, 0x700);
  const folder = (offset, entries) => {
    file.writeUInt16LE(entries.length, at(root) + offset + 14);
    entries.forEach(([id, target], i) => {
      file.writeUInt32LE(id, at(root) + offset + 16 + i * 8);
      file.writeUInt32LE(target, at(root) + offset + 20 + i * 8);
    });
  };
  const SUB = 0x80000000;
  folder(0, [[16, SUB + 0x30], [24, SUB + 0x60]]);
  folder(0x30, [[1, SUB + 0x48]]);
  folder(0x48, [[1055, 0x90]]);
  folder(0x60, [[1, SUB + 0x78]]);
  folder(0x78, [[1055, 0xa0]]);
  const leaf = (offset, data, place) => {
    file.writeUInt32LE(root + place, at(root) + offset);
    file.writeUInt32LE(data.length, at(root) + offset + 4);
    data.copy(file, at(root) + place);
  };
  leaf(0x90, versionInfo({ ProductName: 'Örnek Oyun', CompanyName: 'Mehbur', FileVersion: '1.2.3' }), 0xc0);
  leaf(0xa0, Buffer.from('<requestedExecutionLevel level="requireAdministrator"/>'), 0x500);
  return new Uint8Array(file);
}

function versionInfo(strings) {
  const children = Object.entries(strings).map(([key, value]) => node(key, Buffer.from(`${value}\0`, 'utf16le'), [], value.length + 1));
  return node('VS_VERSION_INFO', Buffer.alloc(52), [node('StringFileInfo', Buffer.alloc(0), [node('041f04b0', Buffer.alloc(0), children)])]);
}

// Uzunluk, değer uzunluğu, tür, ad, değer, çocuklar; hepsi 4 bayta hizalı.
function node(key, value, children, valueLength = value.length) {
  const pad = (buffer) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);
  const head = Buffer.alloc(6);
  const body = Buffer.concat([pad(Buffer.concat([head, Buffer.from(`${key}\0`, 'utf16le')])), pad(value), ...children.map(pad)]);
  body.writeUInt16LE(body.length, 0);
  body.writeUInt16LE(valueLength, 2);
  return body;
}
