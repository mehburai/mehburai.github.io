// Sohbet API'sinin adresi. Boş bırakılırsa sohbet kutusu kapalı durur.
export const API_URL =
  location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://mehburai-api.mehburai.workers.dev';

// Her zaman uygulamanın son sürümünü indirir.
export const DOWNLOAD_URL = 'https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip';

// Bir mesajın en çok karakter sayısı (Worker'daki sınırla aynı).
export const MAX_MESSAGE = 1000;
