"""Şarkı söyleyen sesin parçalarını (site/voice/voice.bin) kayıtlardan çıkarır.

Kayıtlar: DFKI OT, https://github.com/marytts/dfki-ot-data (CC BY-NC-SA 4.0).
Kullanım (numpy, scipy ve soundfile gerekir):
    python build.py dfki-ot-data-0.2-rc1.flac dfki-ot-data.yaml ../../site/voice/voice.bin

Her parça bir harfin ortasından sonrakinin ortasına kadardır ("b" ile "a" gibi). Ses dalgası değil,
5 ms'de bir sesin rengi (64 bant) ve hışırtı payı (5 bant) saklanır; böylece parça her notada söylenebilir.
"""
import json
import re
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

RATE = 44100
HOP = 0.005
FFT = 2048
BANDS = 64
TOP = 15500
NOISE_EDGES = [0, 1000, 2000, 4000, 8000, 15500]
LETTERS = '_abcçdefgğhıijklLmnoöprsştuüvyz'  # _ sessizliktir, L kalın l'dir ("salla")
VOWELS = set('aeıioöuü')
VOICELESS = set('çfhkpsşt_')
FLOOR, STEP = -110.0, 0.5  # dB: bir bayt = FLOOR + STEP * değer
CANDIDATES = 40


def mel(f):
    return 1127 * np.log(1 + np.asarray(f) / 700)


CENTERS = 700 * (np.exp(np.linspace(mel(40), mel(TOP), BANDS) / 1127) - 1)


def split_l(text):
    """Kalın ünlülerin yanındaki l'leri L yapar; aynı kural site/js/voice.js içinde de vardır."""
    def thick(match):
        i = match.start()
        after, before = text[i + 1 : i + 2], [x for x in text[:i] if x in VOWELS]
        vowel = after if after and after in VOWELS else before[-1] if before else ''
        return 'L' if vowel and vowel in 'aıou' else 'l'
    return re.sub('l', thick, text)


def read_labels(path):
    """Cümleleri, harflerin başlangıç ve bitiş zamanlarıyla okur."""
    result, item = [], None
    for line in open(path, encoding='utf8'):
        if m := re.match(r'- prompt: (\S+)', line):
            item = {'segments': []}
            result.append(item)
        elif m := re.match(r'  text: (.*)', line):
            item['text'] = m[1]
        elif m := re.match(r'  (start|end): ([\d.]+)', line):
            item[m[1]] = float(m[2])
        elif m := re.match(r'  - lab: (.+)', line):
            item['segments'].append([m[1].strip('\'" ')])
        elif m := re.match(r'    dur: ([\d.]+)', line):
            item['segments'][-1].append(float(m[1]))
    usable = []
    for item in result:
        text = item['text'].replace('İ', 'i').replace('I', 'ı').lower()
        text = re.sub(r'[^a-zçğıöşü]', '', text.replace('â', 'a').replace('î', 'i').replace('û', 'u'))
        # Etiketlerde ı ile ö aynıdır; harfler cümlenin yazısından alınır.
        if len(text) != sum(label != '_' for label, _ in item['segments']) or set(text) - set(LETTERS):
            continue
        letters, phones, now = iter(split_l(text)), [], 0.0
        for label, length in item['segments']:
            phones.append((label if label == '_' else next(letters), now, now + length))
            now += length
        usable.append((item['start'], item['end'], phones))
    return usable


def pitch(x, times):
    """Temel frekans (Hz, bulunamazsa 0): normalleştirilmiş özilinti."""
    size = int(0.04 * RATE)
    low, high = int(RATE / 260), int(RATE / 65)
    pad = np.pad(sosfiltfilt(butter(4, [60, 900], 'band', fs=RATE, output='sos'), x), (size, size + high))
    starts = (times * RATE).astype(int) + size - (size + high) // 2
    starts = np.clip(starts, 0, len(pad) - size - high)
    whole = pad[starts[:, None] + np.arange(size + high)]
    n = 8192
    cross = np.fft.irfft(np.conj(np.fft.rfft(whole[:, :size], n)) * np.fft.rfft(whole, n), n)[:, : high + 1]
    energy = np.cumsum(np.pad(whole**2, ((0, 0), (1, 0))), axis=1)
    norm = np.sqrt(energy[:, [size]] * (energy[:, size : size + high + 1] - energy[:, : high + 1])) + 1e-9
    score = (cross / norm)[:, low:high]
    # Kısa periyotlar biraz kayırılır, yoksa ses bir oktav pes sanılabilir.
    best = np.argmax(score - 0.05 * np.arange(high - low) / (high - low), axis=1)
    strength = score[np.arange(len(best)), best]
    f0 = np.where(strength > 0.55, RATE / (best + low), 0)
    # Tek başına sıçrayan değerler komşularının ortancasına çekilir.
    around = np.stack([np.roll(f0, k) for k in range(-3, 4)])
    middle = np.median(around, axis=0)
    return np.where((f0 > 0) & (middle > 0) & (np.abs(f0 / np.maximum(middle, 1) - 1) > 0.2), middle, f0)


def spectrum(x, times, f0):
    """Sesin rengi: 64 banttaki güç (dB). Pencere periyoda uyar ki notanın kendisi renge karışmasın."""
    freqs = np.fft.rfftfreq(FFT, 1 / RATE)
    out = np.empty((len(times), BANDS), np.float32)
    pad = np.pad(x, FFT)
    for i, (t, f) in enumerate(zip(times, f0)):
        base = f or 300
        half = int(1.5 * RATE / base)
        window = np.hanning(2 * half + 1)
        center = int(t * RATE) + FFT
        frame = pad[center - half : center + half + 1] * window
        power = np.abs(np.fft.rfft(frame / np.sqrt((window**2).sum()), FFT)) ** 2 + 1e-12
        # Harmoniklerin arası, 2/3 f0 genişliğinde ortalamayla dolar.
        total = np.concatenate([[0], np.cumsum(power)])
        width = np.maximum(base / 3, 0.06 * CENTERS)
        a = np.clip((CENTERS - width) / freqs[1], 0, len(power) - 1)
        b = np.clip((CENTERS + width) / freqs[1] + 1, 1, len(power))
        grid = np.arange(len(total))
        out[i] = 10 * np.log10((np.interp(b, grid, total) - np.interp(a, grid, total)) / (b - a))
    return out


def noisiness(x, times, f0):
    """Her frekans bölgesinde sesin ne kadarının hışırtı olduğu (0-1)."""
    out = np.ones((len(times), len(NOISE_EDGES) - 1), np.float32)
    for k, (low, high) in enumerate(zip(NOISE_EDGES, NOISE_EDGES[1:])):
        band = np.pad(sosfiltfilt(butter(3, [max(low, 60), high], 'band', fs=RATE, output='sos'), x), FFT)
        for i, (t, f) in enumerate(zip(times, f0)):
            if not f:
                continue
            lag = int(RATE / f)
            start = int(t * RATE) + FFT - 3 * lag // 2
            a = band[start : start + 2 * lag]
            best = 0
            for shift in range(lag - 3, lag + 4):
                b = band[start + shift : start + shift + 2 * lag]
                best = max(best, (a @ b) / (np.sqrt((a @ a) * (b @ b)) + 1e-9))
            out[i, k] = 1 - best
    return out


def analyse(job):
    path, start, end, phones = job
    with sf.SoundFile(path) as file:
        file.seek(int(start * RATE))
        x = file.read(int((end - start) * RATE))
    x = sosfiltfilt(butter(2, 50, 'high', fs=RATE, output='sos'), x)
    times = np.arange(0, len(x) / RATE, HOP)
    f0 = pitch(x, times)
    return phones, f0, spectrum(x, times, f0), noisiness(x, times, f0).astype(np.float32)


def main(audio, labels, target):
    jobs = [(audio, *item) for item in read_labels(labels)]
    with ProcessPoolExecutor() as pool:
        done = list(pool.map(analyse, jobs, chunksize=8))

    tokens = defaultdict(list)  # harf çifti -> (cümle, ilk harfin sırası)
    middles = defaultdict(list)  # harf -> ortasındaki renk
    for u, (phones, f0, bands, _) in enumerate(done):
        for i, (letter, a, b) in enumerate(phones):
            m = min(int((a + b) / 2 / HOP), len(bands) - 1)
            if letter != '_' and (letter in VOICELESS or f0[m]):
                middles[letter].append((b - a, bands[m]))
            if i + 1 < len(phones):
                tokens[letter + phones[i + 1][0]].append((u, i))
    # Örnek renk, uzun söylenenlerden alınır: kısa söylenen ünlüler ağızda yuvarlanıyor.
    typical, usual = {}, {}
    for letter, found in middles.items():
        lengths = np.array([d for d, _ in found])
        usual[letter] = np.median(lengths)
        keep = lengths >= np.quantile(lengths, 0.6)
        typical[letter] = np.median(np.array([s for _, s in found])[keep], axis=0)

    units = {}
    for pair, found in tokens.items():
        if pair == '__':
            continue
        best = None
        for u, i in found:
            phones, f0, bands, noise = done[u]
            cost = 0
            edges = []
            for letter, a, b in phones[i : i + 2]:
                m = min(int((a + b) / 2 / HOP), len(bands) - 1)
                edges.append(m)
                if letter == '_':
                    continue
                difference = bands[m] - typical[letter]
                cost += np.sqrt(np.mean((difference - 0.7 * difference.mean())[:52] ** 2))
                wanted = usual[letter] * (1.35 if letter in VOWELS else 1.0)
                cost += 5 * abs(np.log((b - a) / wanted))
                voiced = np.mean(f0[int(a / HOP) : int(b / HOP) + 1] > 0)
                if letter in VOWELS:
                    cost += 25 * (1 - voiced)
                elif letter not in VOICELESS:
                    cost += 8 * (1 - voiced)
            if best is None or cost < best[0]:
                best = (cost, u, edges, phones[i][2])
        _, u, (a, b), border = best
        phones, f0, bands, noise = done[u]
        border = int(border / HOP)
        first, second = pair
        # Sessizlikten yalnızca harfe bitişik kısım alınır.
        if first == '_':
            a = max(a, border - 6)
        if second == '_':
            b = min(b, border + 12)
        border = min(max(border, a + 1), b)
        piece = bands[a : b + 1].copy()
        hiss = np.where(f0[a : b + 1, None] > 0, noise[a : b + 1], 1)
        # Ses düzeyleri eşitlenir: her uç, harfin olağan düzeyine çekilir.
        def off(letter, m):
            if letter == '_':
                return None
            return float(np.clip(np.mean((typical[letter] - bands[m])[:40]), -12, 12))
        left, right = off(first, a), off(second, b)
        left = right if left is None else left
        right = left if right is None else right
        piece += np.linspace(left, right, len(piece))[:, None]
        units[pair] = (border - a, piece, hiss)

    header = {'letters': LETTERS, 'bands': [round(float(c), 1) for c in CENTERS], 'floor': FLOOR, 'step': STEP,
              'noiseEdges': NOISE_EDGES, 'hop': HOP, 'units': {}}
    chunks, offset = [], 0
    for pair, (border, piece, hiss) in sorted(units.items()):
        rows = np.concatenate([np.clip(np.round((piece - FLOOR) / STEP), 0, 255), np.round(np.clip(hiss, 0, 1) * 255)], axis=1)
        header['units'][pair] = [offset, len(rows), border]
        offset += len(rows)
        chunks.append(rows.astype(np.uint8))
    # Bantlar arka arkaya dizilir; dosya böyle çok daha iyi sıkışır.
    text = json.dumps(header, ensure_ascii=False, separators=(',', ':')).encode()
    data = np.concatenate(chunks)
    with open(target, 'wb') as out:
        out.write(len(text).to_bytes(4, 'little') + text + data.T.tobytes())
    voiced = np.concatenate([f0[f0 > 0] for _, f0, _, _ in done])
    print(len(jobs), 'cümle,', len(units), 'parça,', offset, 'kare; ortanca perde', round(float(np.median(voiced))), 'Hz')
    print('ünlü düzeyi', {v: round(float(typical[v][:40].mean())) for v in sorted(VOWELS)})


if __name__ == '__main__':
    main(*sys.argv[1:])
