// Dosya başlıklarını yazar. Parça ya düz yazıdır ya da [bit sayısı, sayı].
const pack = (little) => (...parts) => {
  const size = parts.reduce((sum, part) => sum + (typeof part === 'string' ? part.length : part[0] / 8), 0);
  const view = new DataView(new ArrayBuffer(size));
  let at = 0;
  for (const part of parts) {
    if (typeof part === 'string') {
      for (const char of part) view.setUint8(at++, char.charCodeAt(0));
      continue;
    }
    const [bits, value] = part;
    // Bazı türler 24 ve 64 bitlik sayı ister; bayt bayt yazılır.
    for (let i = 0; i < bits / 8; i++) view.setUint8(at + (little ? i : bits / 8 - 1 - i), Math.floor(value / 256 ** i) % 256);
    at += bits / 8;
  }
  return new Uint8Array(view.buffer);
};

// Sayının küçük baytı önce (Windows türleri) ya da büyük baytı önce (Apple ve ağ türleri).
export const little = pack(true);
export const big = pack(false);

export const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
