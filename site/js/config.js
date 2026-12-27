// Sohbet API'sinin adresi. Yayındaki adres Faz 5'te yazılacak; boşken sohbet kutusu kapalı durur.
export const API_URL = location.hostname === 'localhost' ? 'http://localhost:8787' : '';

// Her zaman uygulamanın son sürümünü indirir.
export const DOWNLOAD_URL = 'https://github.com/Mehbur07/MehburAI/releases/latest/download/MehburAI.zip';

// Bir mesajın en çok karakter sayısı (Worker'daki sınırla aynı).
export const MAX_MESSAGE = 1000;
