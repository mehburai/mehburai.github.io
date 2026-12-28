import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bytesOf } from '../../site/js/bytes.js';
import { toBmp, toIco, toPdf, toPsd, toSvg, toTga, toTiff } from '../../site/js/image-files.js';
import { toAiff, toAu, toCaf, toFlac } from '../../site/js/sound-files.js';
import { toAvi, toMovingPng, toMovingWebp } from '../../site/js/video-files.js';

// 3×2'lik resim: her pikselin rengi başka.
const picture = { width: 3, height: 2, data: Uint8ClampedArray.from({ length: 24 }, (_, i) => (i % 4 === 3 ? 255 : i * 10)) };
const rgb = [...picture.data].filter((_, i) => i % 4 !== 3);
const bgr = rgb.map((_, i) => rgb[i - (i % 3) + 2 - (i % 3)]);
const open = async (blob) => {
  const bytes = await bytesOf(await blob);
  return { bytes, view: new DataView(bytes.buffer), text: String.fromCharCode(...bytes) };
};

it('sıkıştırılmayan görsellerde her piksel yerindedir', async () => {
  const bmp = await open(toBmp(picture));
  expect([bmp.text.slice(0, 2), bmp.view.getUint32(2, true), bmp.view.getInt32(22, true)]).toEqual(['BM', bmp.bytes.length, -2]);
  // Satırlar 4'ün katına tamamlanır: 9 bayt renk, 3 bayt boş.
  expect([...bmp.bytes.subarray(54)]).toEqual([...bgr.slice(0, 9), 0, 0, 0, ...bgr.slice(9), 0, 0, 0]);

  const tiff = await open(toTiff(picture));
  const tags = Object.fromEntries(Array.from({ length: tiff.view.getUint16(8, true) }, (_, i) => [tiff.view.getUint16(10 + i * 12, true), tiff.view.getUint32(18 + i * 12, true)]));
  expect([tags[256], tags[257], tiff.view.getUint16(tags[258], true), tiff.view.getUint32(tags[282], true)]).toEqual([3, 2, 8, 72]);
  expect([...tiff.bytes.subarray(tags[273])]).toEqual(rgb);

  const tga = await open(toTga(picture));
  expect([tga.bytes[2], tga.view.getUint16(12, true), tga.view.getUint16(14, true)]).toEqual([2, 3, 2]);
  expect([...tga.bytes.subarray(18)]).toEqual(bgr);

  const psd = await open(toPsd(picture));
  expect([psd.text.slice(0, 4), psd.view.getUint32(14), psd.view.getUint32(18)]).toEqual(['8BPS', 2, 3]);
  expect([...psd.bytes.subarray(40)]).toEqual([0, 1, 2].flatMap((c) => rgb.filter((_, i) => i % 3 === c)));
});

it('ICO, SVG ve PDF resmi olduğu gibi içine koyar', async () => {
  const jpg = new Blob([Uint8Array.of(255, 216, 1, 2, 3)]);
  const ico = await open(toIco(jpg, 256));
  expect([ico.bytes[6], ico.view.getUint32(14, true), [...ico.bytes.subarray(ico.view.getUint32(18, true))]]).toEqual([0, 5, [255, 216, 1, 2, 3]]);
  expect((await open(toSvg(jpg, picture))).text).toContain('viewBox="0 0 3 2" width="3" height="2"><image width="3" height="2" href="data:image/jpeg;base64,/9gBAgM="/>');
  const pdf = await open(toPdf(jpg, picture));
  // Dosyanın sonundaki tablo her parçanın gerçek yerini gösterir.
  const starts = [...pdf.text.matchAll(/(\d{10}) 00000 n /g)].map(([, at]) => Number(at));
  expect(starts.map((at) => pdf.text.slice(at, at + 7))).toEqual([1, 2, 3, 4, 5].map((n) => `${n} 0 obj`));
  expect(pdf.text.slice(Number(/startxref\n(\d+)/.exec(pdf.text)[1])).startsWith('xref')).toBe(true);
});

it('AIFF, AU ve CAF sesi değiştirmez, FLAC küçültür', async () => {
  const samples = Int16Array.from({ length: 20_000 }, (_, i) => 9000 * Math.sin(i / 30) + (i % 2) * 50);
  const sound = { samples, channels: 2, rate: 32000 };
  const [aiff, au, caf] = await Promise.all([toAiff(sound), toAu(sound), toCaf(sound)].map(open));
  const read = (view, from, little) => Int16Array.from(samples, (_, i) => view.getInt16(from + i * 2, little));
  expect(read(aiff.view, 54)).toEqual(samples);
  expect([aiff.view.getUint32(4) + 8, aiff.view.getUint16(28), aiff.view.getUint32(30)]).toEqual([aiff.bytes.length, 0x400d, 32000 * 2 ** 17]);
  expect(read(au.view, 24)).toEqual(samples);
  expect([caf.view.getFloat64(20), caf.text.slice(28, 32)]).toEqual([32000, 'lpcm']);
  expect(read(caf.view, 68, true)).toEqual(samples);
  // FLAC'ın geri açılınca aynı çıktığını tarayıcı testi denetler.
  const flac = await open(toFlac(sound, async () => {}));
  expect(flac.text.slice(0, 4)).toBe('fLaC');
  expect(flac.bytes.length).toBeLessThan(samples.length * 2 * 0.8);
});

it('AVI dizini her karenin yerini gösterir', async () => {
  const frames = [Uint8Array.of(1, 2, 3), Uint8Array.of(4, 5, 6, 7), Uint8Array.of(8)];
  const { bytes, view, text } = await open(toAvi(frames, { width: 640, height: 360, delay: 5 }));
  expect(view.getUint32(4, true) + 8).toBe(bytes.length);
  const [movie, index] = [text.indexOf('movi'), text.indexOf('idx1') + 8];
  frames.forEach((frame, i) => {
    const [at, size] = [view.getUint32(index + i * 16 + 8, true), view.getUint32(index + i * 16 + 12, true)];
    expect(text.slice(movie + at, movie + at + 4)).toBe('00dc');
    expect([...bytes.subarray(movie + at + 8, movie + at + 8 + size)]).toEqual([...frame]);
  });
});

it('hareketli WebP ve PNG bütün kareleri taşır', async () => {
  const size = { width: 480, height: 270, delay: 8 };
  const webp = Uint8Array.from([...'RIFF\x12\0\0\0WEBPVP8 \x05\0\0\0abcde\0'].map((char) => char.charCodeAt(0)));
  const moving = await open(toMovingWebp([webp, webp], size));
  expect(moving.view.getUint32(4, true) + 8).toBe(moving.bytes.length);
  expect(moving.text.match(/ANMF[^]{20}.{0,4}VP8 \x05\0\0\0abcde\0/g)).toHaveLength(2);

  // 1×1 piksellik gerçek PNG.
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const { bytes, view, text } = await open(toMovingPng([png, png, png], size));
  const names = [];
  for (let at = 8; at < bytes.length; at += 12 + view.getUint32(at)) names.push(text.slice(at + 4, at + 8));
  expect(names).toEqual(['IHDR', 'acTL', 'fcTL', 'IDAT', 'fcTL', 'fdAT', 'fcTL', 'fdAT', 'IEND']);
  // Sonuç, PNG'nin kendi bitiş kutusuyla aynıdır: denetim sayısı doğru.
  expect([...bytes.subarray(-12)]).toEqual([...png.subarray(-12)]);
});

it('dönüştürme kütüphanesinin kopyası paketle aynıdır', () => {
  const read = (path) => readFileSync(path, 'utf8');
  expect(read('site/vendor/mediabunny/mediabunny.min.mjs') === read('node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')).toBe(true);
});
