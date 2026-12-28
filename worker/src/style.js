// Ziyaretçinin seçtiği türün çizim modeline söylenişi. Adlar sitedekilerle aynıdır (site/js/styles.js).
const STYLES = {
  cinematic: 'cinematic movie still with dramatic lighting and rich film colors',
  anime: 'anime illustration with clean line art and vivid colors',
  cartoon: 'colorful cartoon drawing with bold outlines and flat colors',
  '3d': 'polished 3D animated movie render with soft lighting',
  watercolor: 'watercolor painting with visible brush strokes',
  pixel: '16-bit pixel art with big visible pixels',
  retro: 'black and white photo from the 1920s with film grain',
};

// Tür seçilmediyse ya da bilinmiyorsa null: resim gerçekçi çizilir.
export const pictureStyle = (name) => (typeof name === 'string' && Object.hasOwn(STYLES, name) ? STYLES[name] : null);

// Sinematik ve eski film görüntüsünü videoda tarayıcı ekler; resim gerçekçi çizilir ki zemini temiz silinsin.
export const videoStyle = (name) => (['cinematic', 'retro'].includes(name) ? null : pictureStyle(name));
