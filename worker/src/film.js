// Modelin video planını ve resimde bulduğu yerleri okur. Tarayıcı bu planı oynatır (site/js/film.js);
// buradaki adlar oradakilerle aynıdır.
const BACKDROPS = ['hole', 'planet', 'galaxy', 'stars', 'place'];
const MOVES = ['walk', 'drive', 'fly', 'rocket', 'flap', 'swim', 'sail', 'float', 'hop', 'dance'];
const EFFECTS = ['rain', 'storm', 'snow', 'leaves', 'bubbles', 'embers', 'fireworks', 'meteors', 'motes'];
const LOOKS = ['rings', 'glow'];
const KINDS = ['water', 'waves', 'lava', 'fire', 'smoke', 'cloud', 'aurora'];

const known = (list, value, other = 'none') => (list.includes(value?.toLowerCase()) ? value.toLowerCase() : other);

// { backdrop, subject, move, place, effect, look } ya da cevap beklenen biçimde değilse null döner.
export function readPlan(answer) {
  // Her satır beklenen alanlardan biri olmalı ve bir kez geçmeli. Yoksa "NO" deyip altına plan da yazan
  // bir cevap uygun sayılırdı.
  const fields = {};
  for (const row of answer.trim().split(/\s*\n\s*/)) {
    const [, name, value] = /^(BACKDROP|SUBJECT|MOVE|PLACE|EFFECT|LOOK):[ \t]*(.*)$/i.exec(row) ?? [];
    if (!name || name.toUpperCase() in fields) return null;
    fields[name.toUpperCase()] = value.trim().replace(/\.$/, '');
  }
  const line = (name) => (!fields[name] || /^none$/i.test(fields[name]) ? null : fields[name]);
  const backdrop = known(BACKDROPS, line('BACKDROP'), null);
  if (!backdrop) return null;
  const subject = line('SUBJECT');
  const plan = {
    backdrop,
    subject,
    move: subject ? known(MOVES, line('MOVE'), 'float') : 'none',
    place: ['hole', 'stars'].includes(backdrop) ? null : line('PLACE'),
    effect: known(EFFECTS, line('EFFECT')),
    look: known(LOOKS, line('LOOK')),
  };
  // Hayvan yalnızca bir yerin önünde yürür; uzayda süzülür.
  if (plan.move === 'walk' && backdrop !== 'place') plan.move = 'float';
  if (!plan.place && !['hole', 'stars'].includes(backdrop)) return null;
  return plan;
}

// Tarayıcının tek başına çizdiği videolar. İstek yalnızca konunun adından ve bu sözcüklerden oluşuyorsa yapay zekaya
// sorulmaz: haktan düşmez, sitenin günlük hakkı bitmişken de çalışır.
const READY = [
  ['hole', /\b(kara ?deli(k|gi|gin)|black ?hole)\b/],
  ['stars', /\b(yildiz(lar|lari|larin)?|stars)\b/],
];
const FILLER = new Set(
  ('bana bir lutfen video videosu videosunu yap yapar yapsana misin olustur goster istiyorum buyuk dev guzel gercekci ' +
    'please make create show me a an the of big giant beautiful realistic ' +
    // Türün adı; onu tarayıcı uygular (site/js/styles.js).
    'sinematik cinematic anime cizgi film filmi cartoon 3d animasyon animation sulu boya suluboya watercolor piksel pixel eski old movie tarzi tarzinda stilinde style').split(' '),
);
export function readyPlan(prompt) {
  // Büyük harf ve Türkçe harf farkı kalkar: "KARA DELİĞİN" → "kara deligin".
  const text = prompt.replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const [backdrop, topic] of READY) {
    const rest = text.replace(topic, ' ');
    if (rest === text) continue;
    if (rest.split(/[^\p{L}\p{N}]+/u).every((word) => !word || FILLER.has(word))) return readPlan(`BACKDROP: ${backdrop}`);
  }
  return null;
}

const box = (text) => {
  const [top, left, bottom, right] = text.split(',').map((value) => Math.min(1, Number(value) / 1000));
  return bottom - top > 0.01 && right - left > 0.01 ? [top, left, bottom, right] : null;
};
const BOX = String.raw`\[\s*(\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+)\s*\]`;

// Tekerlekler: [ortası x, ortası y, yarıçap], resmin genişliğine ve yüksekliğine göre 0-1.
export function readWheels(answer) {
  return [...answer.matchAll(new RegExp(BOX, 'g'))]
    .map(([, text]) => box(text))
    .filter(Boolean)
    .map(([top, left, bottom, right]) => {
      // Resim 1024×576'dır. Çamurluk dönmesin diye kutudan biraz küçük tutulur.
      const radius = Math.min(right - left, (bottom - top) * (576 / 1024)) / 2;
      return [(left + right) / 2, (top + bottom) / 2, radius * 0.92];
    })
    .filter(([, , radius]) => radius < 0.25)
    .slice(0, 8);
}

// Resmin kendiliğinden hareket eden yerleri.
export function readFlows(answer) {
  return [...answer.matchAll(new RegExp(`(\\w+)\\s+(up|down|left|right)\\s+${BOX}`, 'gi'))]
    .map(([, kind, toward, text]) => ({ kind: known(KINDS, kind, null), toward: toward.toLowerCase(), box: box(text) }))
    .filter((flow) => flow.kind && flow.box)
    .slice(0, 6);
}
