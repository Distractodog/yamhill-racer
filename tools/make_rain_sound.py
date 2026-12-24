"""Build the rain loop from the original recording (PCM WAV).

Usage: python tools/make_rain_sound.py <incoming-directory>
Requires numpy/scipy. Run through the heavy gate. The original is not shipped. See audio/CREDITS.md for provenance.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import wave

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfiltfilt

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'game/assets/audio/recordings'
RATE = 44100
# source filename, start/end seconds, highpass Hz
RAIN = ('Rain_against_the_window.wav', 20, 21.7, 180)


def loop_source(path, start, end, highpass):
    rate, original = wavfile.read(path)
    data = original[int(start * rate):int(end * rate)].astype(float) / np.iinfo(original.dtype).max
    if np.any(np.abs(data) >= .999):
        raise ValueError(f'Clipped selected segment: {path.name}')
    if data.ndim == 2:
        data = data.mean(axis=1)
    divisor = math.gcd(rate, RATE)
    data = resample_poly(data, RATE // divisor, rate // divisor)
    data = sosfiltfilt(butter(2, highpass, 'highpass', fs=RATE, output='sos'), data)
    overlap = min(len(data) // 3, round(.15 * RATE))
    fade = np.linspace(0, 1, overlap)
    loop = data[overlap:].copy()
    loop[-overlap:] = data[-overlap:] * (1 - fade) + data[:overlap] * fade
    return loop


def save(name, data, target_rms=.16):
    data = data - data.mean()
    data *= min(.8 / np.max(np.abs(data)), target_rms / np.sqrt(np.mean(data * data)))
    pcm = np.round(data * 32767).astype('<i2')
    path = OUT / name
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(pcm.tobytes())
    assert path.stat().st_size <= 150000, name
    print(f'{name}: {len(pcm) / RATE:.3f} s, {path.stat().st_size} bytes')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('incoming', type=Path)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    file, start, end, highpass = RAIN
    path = args.incoming / file
    save('rain.wav', loop_source(path, start, end, highpass), .20)
    provenance = dict(rain=dict(source=file, sha256=hashlib.sha256(path.read_bytes()).hexdigest(), start=start, end=end, highpassHz=highpass))
    (OUT / 'processing.json').write_text(json.dumps(provenance, indent=2) + '\n')


if __name__ == '__main__':
    main()
