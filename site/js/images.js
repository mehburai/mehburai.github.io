// Eklenen ve çizilen görseller ile eklenen dosyaların yazıları. Yalnızca ziyaretçinin
// tarayıcısında (IndexedDB) durur; localStorage küçük olduğu için sohbetlerde kimlikleri yazar.
const MAX_SIDE = 1024;
// base64'e çevrilince Worker'daki sınıra sığan boyut.
const MAX_BYTES = 440_000;
const STORE = 'images';

// Tarayıcı kaydetmeye izin vermese de görseller sayfa açıkken burada durur.
const cache = new Map();
const urls = new Map();

// Görseli küçültüp JPEG yapar. Yeniden çizildiği için konum gibi gizli bilgiler de silinir.
export async function toJpeg(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  // JPEG saydamlık bilmez; saydam yerler siyah değil beyaz olsun.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.88, 0.7, 0.5, 0.3]) {
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
  }
  throw new Error('too large');
}

// value: görselse Blob, dosyaysa içindeki yazı.
export function put(id, value) {
  cache.set(id, value);
  return run('readwrite', (store) => store.put(value, id));
}

export async function get(id) {
  return cache.get(id) ?? run('readonly', (store) => store.get(id));
}

// Görselin sayfada gösterilecek adresi; görsel bulunamazsa undefined.
export async function urlOf(id) {
  if (!urls.has(id)) {
    const blob = await get(id);
    if (!blob) return undefined;
    if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
  }
  return urls.get(id);
}

export async function dataUrl(id) {
  const blob = await get(id);
  if (!blob) return undefined;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function remove(ids) {
  ids.forEach(forget);
  return run('readwrite', (store) => ids.forEach((id) => store.delete(id)));
}

export function clear() {
  [...cache.keys(), ...urls.keys()].forEach(forget);
  return run('readwrite', (store) => store.clear());
}

function forget(id) {
  cache.delete(id);
  if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
  urls.delete(id);
}

let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('mehburai', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

// Kayıt kapalı veya doluysa hata vermez; görsel yalnızca bellekte kalır.
async function run(mode, work) {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } catch {
    return undefined;
  }
}
