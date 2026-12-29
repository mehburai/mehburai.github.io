// Yapay zekasız videolar. İstek yalnızca konunun adından ve aşağıdaki sözcüklerden oluşuyorsa hiçbir yere sorulmaz:
// haktan düşmez, site doluyken de çalışır. Fazladan bir şey istenirse ("kara delik ve kedi") istek API'ye gider.
const READY = [
  ['hole', /\b(kara ?deli(k|gi|gin|kler)|black ?holes?)\b/],
  ['solar', /\b(gunes sistemi(ni|nin|miz|mizi)?|(the )?solar system)\b/],
  ['nova', /\b(super ?nova(yi|si|nin)?( patlama(si|sini)?)?|(patlayan|patlayan bir) yildiz(i|in)?|yildiz(in)? patlama(si|sini)?|explod(ing|es) star|star explosion)\b/],
  ['wormhole', /\b(solucan ?deli(k|gi|gin|ginin|ginden|kleri)|worm ?holes?)\b/],
  ['stars', /\b(yildiz(lar|lari|larin)?|stars)\b/],
];
const FILLER = new Set(
  ('bana bir lutfen video videosu videosunu yap yapar yapsana misin olustur goster istiyorum buyuk dev guzel gercekci ' +
    'icinden icinde icine gecen gecis yolculuk uzayda uzay ' +
    'please make create show me a an the of big giant beautiful realistic through inside in space ' +
    // Türün adı; onu tarayıcı uygular (styles.js).
    'sinematik cinematic anime cizgi film filmi cartoon 3d animasyon animation sulu boya suluboya watercolor piksel pixel eski old movie tarzi tarzinda stilinde style').split(' '),
);

// Videonun planı (film.js) ya da yapay zeka gerekiyorsa undefined.
export function readyFilm(prompt) {
  // Büyük harf ve Türkçe harf farkı kalkar: "KARA DELİĞİN" → "kara deligin".
  const text = prompt.replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const [backdrop, topic] of READY) {
    const rest = text.replace(topic, ' ');
    if (rest === text) continue;
    if (rest.split(/[^\p{L}\p{N}]+/u).every((word) => !word || FILLER.has(word))) {
      return { backdrop, move: 'none', effect: 'none', look: 'none', flip: false, wheels: [], flows: [] };
    }
  }
  return undefined;
}
