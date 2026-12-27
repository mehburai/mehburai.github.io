// Zip dosyalarını okur. Word, Excel ve PowerPoint belgeleri de aslında birer zip'tir.
const MAX_ENTRIES = 5000;
// Küçük görünüp açılınca devleşen dosyalar (zip bombası) sayfayı dondurmasın:
// bir zip'in içinden toplam en çok bu kadar bayt açılır.
export const MAX_OUTPUT = 20 * 1024 * 1024;

// Zip'in içindekileri { name, size, ... } listesi olarak döner; zip bozuksa hata verir.
export function listZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Bitiş kaydı dosyanın sonundadır, arkasında en çok 64 KB not olabilir.
  let end = bytes.length - 22;
  const stop = Math.max(0, end - 65535);
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < stop) throw new Error('zip değil');

  const entries = [];
  const count = Math.min(view.getUint16(end + 10, true), MAX_ENTRIES);
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('bozuk zip');
    const nameLength = view.getUint16(at + 28, true);
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

// Zip'in içindeki bir dosyanın yazısını açar. budget.left: bu zip için kalan bayt hakkı;
// açıldıkça azalır, bitince yazının gerisi okunmaz.
export async function readEntry(bytes, { offset, method, packed }, budget) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  const data = bytes.subarray(start, start + packed);
  if (method === 0) {
    const part = data.subarray(0, Math.max(0, budget.left));
    budget.left -= data.length;
    return new TextDecoder().decode(part);
  }
  if (method !== 8) throw new Error('bilinmeyen sıkıştırma');

  const unpacker = new DecompressionStream('deflate-raw');
  const writer = unpacker.writable.getWriter();
  // Bozuk veride hata, okuma tarafında yakalanır.
  writer.write(data).catch(() => {});
  writer.close().catch(() => {});
  const decoder = new TextDecoder();
  const reader = unpacker.readable.getReader();
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    budget.left -= value.length;
    text += decoder.decode(value, { stream: true });
    if (budget.left <= 0) {
      reader.cancel().catch(() => {});
      return text;
    }
  }
}
