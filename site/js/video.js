// Kayıtlı videoyu yeniden kurar: resimlerini tarayıcı deposundan alır, hareketi hazırlar.
import { createFilm } from './film.js';
import * as images from './images.js';
import { withStyle } from './styles.js';
import { createWalk } from './walk.js';

// Videonun tarayıcıda saklanan resimlerinin kimlikleri. Yazılı istekte video yalnızca true'dur.
export const picturesOf = (video) => ['animal', 'scene', 'subject', 'place'].map((part) => video?.[part]).filter(Boolean);

// make(tuval, steady) döner; o da videoyu tuvalde kurar: { draw(saniye), dispose }. Resimleri silinmişse undefined döner.
export async function loadVideo(video) {
  const blobs = await Promise.all(picturesOf(video).map((id) => images.get(id)));
  if (blobs.includes(undefined)) return undefined;
  const pictures = await Promise.all(blobs.map((blob) => createImageBitmap(blob)));
  const [subject, place] = [video.subject && pictures[0], video.place && pictures.at(-1)];
  return (target, steady) =>
    withStyle(target, video.style, pictures.length > 0, (inner) =>
      video.film ? createFilm(inner, video.film, { subject, place, steady }) : createWalk(inner, ...pictures),
    );
}
