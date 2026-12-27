// Windows programlarının (.exe, .dll) kimliğini okur. Dosya hiçbir zaman çalıştırılmaz;
// yalnızca başındaki tanıtım bilgilerine bakılır. Bu bir virüs taraması değildir.
const MACHINES = { 0x14c: '32 bit', 0x8664: '64 bit', 0xaa64: '64 bit (ARM)' };
const LABELS = {
  ProductName: 'Ürün adı',
  FileDescription: 'Açıklama',
  CompanyName: 'Yapımcı',
  FileVersion: 'Sürüm',
  OriginalFilename: 'Asıl dosya adı',
  LegalCopyright: 'Telif',
};
// Programın hangi araçla paketlendiğini gösteren izler.
const MAKERS = [
  ['Inno Setup', 'Inno Setup kurulum programı'],
  ['Nullsoft', 'NSIS kurulum programı'],
  ['_MEIPASS', 'Python programı (PyInstaller)'],
  ['pyi-runtime', 'Python programı (PyInstaller)'],
  ['Electron', 'Electron uygulaması'],
  ['UnityPlayer', 'Unity oyunu'],
];
const VERSION = 16;
const MANIFEST = 24;
const SCAN = 16 * 1024 * 1024;

export const isExe = (bytes) => bytes[0] === 0x4d && bytes[1] === 0x5a; // "MZ"

// Okunabilen satırları döner. Dosya bozuk veya yarımsa bulunabilenlerle yetinir.
export function describeExe(bytes) {
  const lines = ['Tür: Windows programı'];
  const attempt = (work) => {
    try {
      work();
    } catch {
      // Eksik bölüm atlanır.
    }
  };

  let pe;
  attempt(() => (pe = parseHeaders(bytes)));
  if (!pe) lines.push('Program başlığı okunamadı; dosya bozuk, yarım inmiş ya da çok eski olabilir.');
  else {
    const kind = pe.library ? 'yardımcı kütüphane (DLL)' : pe.subsystem === 3 ? 'komut satırı programı' : 'pencereli program';
    lines.push(`Yapı: ${MACHINES[pe.machine] ?? 'bilinmiyor'}, ${kind}${pe.dotnet ? ', .NET' : ''}`);
    attempt(() => {
      const info = readVersion(findResource(bytes, pe, VERSION));
      for (const [key, label] of Object.entries(LABELS)) if (info[key]) lines.push(`${label}: ${info[key]}`);
    });
    attempt(() => {
      const manifest = new TextDecoder().decode(findResource(bytes, pe, MANIFEST));
      const level = /requestedExecutionLevel[^>]*level\s*=\s*["'](\w+)/.exec(manifest)?.[1];
      if (level) lines.push(`Yönetici izni: ${level === 'asInvoker' ? 'istemez' : 'ister'}`);
    });
    // Windows'un kendi programlarında imza ayrı bir dosyada durabilir.
    lines.push(`Dijital imza: ${pe.signed ? 'var (geçerli olup olmadığına bakılmadı)' : 'dosyanın içinde yok'}`);
    attempt(() => {
      const names = readImports(bytes, pe);
      if (names.length) lines.push(`Kullandığı kütüphaneler: ${names.join(', ')}`);
    });
  }

  const text = new TextDecoder('latin1').decode(bytes.subarray(0, SCAN));
  const makers = new Set(MAKERS.filter(([mark]) => text.includes(mark)).map(([, name]) => name));
  if (makers.size) lines.push(`Paketleme izi: ${[...makers].join(', ')}`);
  const sites = new Set(text.match(/https?:\/\/[\w.-]+\.[a-z]{2,}/gi));
  if (sites.size) lines.push(`İçinde geçen adresler: ${[...sites].slice(0, 25).join(', ')}`);
  return lines;
}

function parseHeaders(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = view.getUint32(0x3c, true);
  if (view.getUint32(start, true) !== 0x4550) return undefined; // "PE"
  const optional = start + 24;
  // 64 bit programlarda dizin tablosu 16 bayt daha ileridedir.
  const table = optional + (view.getUint16(optional, true) === 0x20b ? 112 : 96);
  const directory = (index) => ({
    at: view.getUint32(table + index * 8, true),
    size: view.getUint32(table + index * 8 + 4, true),
  });
  const first = optional + view.getUint16(start + 20, true);
  const sections = Array.from({ length: Math.min(view.getUint16(start + 6, true), 96) }, (_, i) => ({
    address: view.getUint32(first + i * 40 + 12, true),
    size: Math.max(view.getUint32(first + i * 40 + 8, true), view.getUint32(first + i * 40 + 16, true)),
    raw: view.getUint32(first + i * 40 + 20, true),
  }));
  return {
    view,
    machine: view.getUint16(start + 4, true),
    library: Boolean(view.getUint16(start + 22, true) & 0x2000),
    subsystem: view.getUint16(optional + 68, true),
    imports: directory(1),
    resources: directory(2),
    signed: directory(4).size > 0,
    dotnet: directory(14).size > 0,
    // Bellekteki adresi dosyadaki yere çevirir.
    place(address) {
      const section = sections.find((s) => address >= s.address && address < s.address + s.size);
      if (!section) throw new Error('adres yok');
      return address - section.address + section.raw;
    },
  };
}

// Kaynak ağacı üç katlıdır: tür, ad, dil. Türün ilk kaynağını döner.
function findResource(bytes, { view, resources, place }, type) {
  if (!resources.size) throw new Error('kaynak yok');
  const root = place(resources.at);
  const entries = (at) => {
    const count = Math.min(view.getUint16(at + 12, true) + view.getUint16(at + 14, true), 4096);
    return Array.from({ length: count }, (_, i) => ({
      id: view.getUint32(at + 16 + i * 8, true),
      target: view.getUint32(at + 20 + i * 8, true),
    }));
  };
  let { target } = entries(root).find((entry) => entry.id === type);
  for (let depth = 0; target & 0x80000000 && depth < 4; depth++) {
    [{ target }] = entries(root + (target & 0x7fffffff));
  }
  const start = place(view.getUint32(root + target, true));
  return bytes.subarray(start, start + view.getUint32(root + target + 4, true));
}

// Sürüm bilgisi iç içe kutulardır: uzunluk, değer uzunluğu, tür, ad, değer, içindekiler.
function readVersion(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const utf16 = new TextDecoder('utf-16le');
  const align = (n) => (n + 3) & ~3;
  const found = {};
  const walk = (start, end, depth) => {
    let at = start;
    while (at + 6 < end) {
      const length = view.getUint16(at, true);
      if (length < 6) return;
      const stop = Math.min(at + length, end);
      let nameEnd = at + 6;
      while (nameEnd < stop && view.getUint16(nameEnd, true) !== 0) nameEnd += 2;
      const name = utf16.decode(data.subarray(at + 6, nameEnd));
      const value = align(nameEnd + 2);
      if (depth === 3) {
        const text = utf16.decode(data.subarray(value, value + ((stop - value) & ~1)));
        found[name] ??= text.split('\0')[0].trim().slice(0, 200);
      } else if (name !== 'VarFileInfo') {
        walk(align(value + (depth === 0 ? view.getUint16(at + 2, true) : 0)), stop, depth + 1);
      }
      at = align(at + length);
    }
  };
  walk(0, data.length, 0);
  return found;
}

function readImports(bytes, { view, imports, place }) {
  const names = [];
  if (!imports.size) return names;
  for (let at = place(imports.at); names.length < 40; at += 20) {
    const address = view.getUint32(at + 12, true);
    if (!address) break;
    const start = place(address);
    const end = bytes.indexOf(0, start);
    names.push(new TextDecoder('latin1').decode(bytes.subarray(start, Math.min(end, start + 100))));
  }
  return names;
}
