"""Cut engine banks out of real recordings: stretches with their measured revs and throttle -> game/assets/audio/banks/.

Usage: python tools/make_engine_banks.py <folder with the recordings> [race|sports|sport|jet ...] [--out DIR]
Requires FFmpeg (libopus), NumPy and SciPy; run through the heavy gate. Sources, authors, licences: game/assets/audio/CREDITS.md.
<folder> holds each recording under the file name in RECORDINGS, or already decoded as <key>.f32 (mono, 48 kHz, float32).
audio/soundworklet.js plays a bank. <id>.webm: all stretches end to end, each levelled to RMS 0.1 (the jet keeps its own
levels). <id>.json: hop (samples between pitch values), f0 / f1 (pitch at idle / redline) and per stretch start, len, load
(1 throttle, .3 idle or light, 0 shut) and f (pitch every hop: engine cycles per second = rpm / 120; jet: compressor whine in Hz).
"""
import json, os, subprocess, sys
from pathlib import Path
import numpy as np
from scipy import signal

SR = 48000
RECORDINGS = {
    'f1sil': 'F1CarsatcornerSilverstoneJuly2012.wav',
    'alonso': 'Alonsos_car_tested_in_garage.ogv',
    'hur2': 'Lamborghini_Huracan_Performante_with_modified_exhaust_-_engine_and_exhaust_sound_(YouTube_2kZ3XTsrgbA).opus',
    'zx6r': 'Lextek_XP13C_Exhaust_Sound-_Kawasaki_ZX-6R_2014.ogg',
    'f110': 'General_Electric_F110-GE-100_-_177th_Fighter_Wing_gas_turbine_engine_testing.ogv',
}
# engine orders (per two turns of the crank) that carry the pitch, with weights
V10 = [(5, 1.5), (10, 2), (15, 1.2), (20, .8), (7.5, .7), (12.5, .4), (2.5, .3)]
V6 = [(6, 2), (12, 2), (18, 1.5), (24, 1), (3, .5), (9, .5)]
I4 = [(4, 2), (8, 2), (12, 1.5), (16, .8), (2, .4), (6, .3)]
WHINE = [(1, 2), (2, 1.5)]
# stretches: recording, load, rough (second, rpm) anchors, how far the true pitch may be from them (0: as given)
BANKS = {
    'sports': dict(orders=V10, hp=35, revs=(795, 7500), even=2500, segs=[
        ('hur2', .3, [(.2, 793), (2.4, 793)], 0),
        ('hur2', 1, [(2.64, 900), (2.88, 1359), (3.12, 1841), (3.36, 1919), (3.6, 2176), (3.84, 2841), (4.08, 3708), (4.32, 4360), (4.56, 5291), (4.8, 6254), (5.04, 7053), (5.2, 7100)], .08),
        ('hur2', 1, [(5.36, 5450), (5.52, 5604), (6, 6521), (6.48, 7239), (6.54, 7250)], .08),
        ('hur2', 1, [(6.66, 5850), (6.96, 6061), (7.68, 6764), (8.15, 7089)], .08),
        ('hur2', 1, [(8.3, 5950), (8.64, 5998), (9.1, 6254)], .08),
        ('hur2', 1, [(12.2, 5450), (12.48, 5752), (12.96, 6221)], .08),
        ('hur2', 1, [(18.6, 2990), (19.06, 3358), (19.54, 3928), (20.02, 4691), (20.7, 5545)], .08),
        ('hur2', 1, [(21.05, 4530), (21.46, 4892), (22.1, 5350)], .08),
        ('hur2', 0, [(29.76, 4700), (30.05, 3500), (30.6, 2100)], .16),
        ('hur2', 0, [(35.35, 6200), (36.0, 3900)], .16),
        ('hur2', 0, [(36.6, 6000), (37.2, 3700)], .16),
        ('hur2', 0, [(38.02, 6300), (38.8, 3500), (39.4, 2000)], .16),
        ('hur2', 0, [(16.4, 3689), (16.9, 3375), (17.6, 2962), (18.3, 2950)], .08)]),
    'race': dict(orders=V6, hp=130, revs=(4640, 12700), even=5000, segs=[
        ('alonso', .3, [(11.2, 4640), (29, 4640)], .03),
        ('f1sil', 1, [(10.1, 9950), (10.5, 9906), (11.0, 10697)], .06),
        ('f1sil', 1, [(11.3, 11900), (12.0, 13205)], .07),
        ('f1sil', 1, [(12.2, 12400), (12.6, 12000), (13.1, 11400)], .07),
        ('f1sil', 1, [(15.7, 9900), (16, 11014), (16.5, 11481), (17, 12005), (17.5, 12591), (18.1, 13000)], .06),
        ('f1sil', 1, [(23.2, 7150), (23.5, 7373), (24, 8148), (24.5, 9144), (25, 10550), (25.4, 11300)], .06),
        ('f1sil', 1, [(28.4, 7200), (29, 8237), (29.5, 8963), (29.9, 9500)], .06),
        ('f1sil', 1, [(93.0, 8123), (93.5, 8800), (94, 9845), (94.5, 11254), (94.9, 12500)], .06),
        ('f1sil', 1, [(95.3, 12000), (96, 12304), (96.5, 11913)], .06),
        ('f1sil', 1, [(71, 10846), (71.5, 11552), (72.2, 12266)], .06),
        ('f1sil', 0, [(18.5, 11552), (19, 9430), (19.5, 7999), (20, 6950)], .09),
        ('f1sil', 0, [(89.3, 11700), (89.5, 10913), (90, 8481)], .09),
        ('f1sil', 0, [(13.2, 11200), (13.5, 9785), (14.0, 8287)], .09),
        ('f1sil', 0, [(74, 11931), (74.5, 9785)], .09),
        ('f1sil', .3, [(20.7, 7250), (21.4, 6817)], .06),
        ('f1sil', .3, [(91.6, 8200), (92, 8854), (92.5, 8186), (93, 8123)], .06)]),
    # The Kawasaki alone, as recorded: only the rumble under 40 Hz goes. Idle, the four revs, the slow climb to 4500 rpm.
    'sport': dict(orders=I4, hp=40, revs=(1290, 4800), segs=[
        ('zx6r', .3, [(30.2, 1250), (33, 1290), (35.6, 1290)], .05),
        ('zx6r', .7, [(20.45, 1440), (20.8, 1919), (21, 2199), (21.4, 2325), (21.8, 2622), (22, 2817), (22.4, 2773), (22.8, 2932), (23, 3360), (23.4, 3788), (23.8, 4071), (24.6, 4305), (26, 4271), (26.8, 4445), (27.25, 4481)], .06),
        ('zx6r', 1, [(15.28, 1700), (15.36, 3000), (15.5, 6000)], .2),
        ('zx6r', 1, [(17.30, 1700), (17.38, 3000), (17.5, 5700)], .2),
        ('zx6r', 1, [(18.95, 1700), (19.05, 3000), (19.22, 6100)], .2),
        ('zx6r', 1, [(28.72, 1500), (28.82, 3000), (28.96, 5700)], .2),
        ('zx6r', 0, [(15.6, 6000), (15.9, 3700), (16.15, 2000)], .2),
        ('zx6r', 0, [(17.56, 5700), (17.8, 3900), (18.0, 2500)], .2),
        ('zx6r', 0, [(19.3, 6200), (19.6, 4200), (19.9, 2200)], .2),
        ('zx6r', 0, [(29.04, 5700), (29.3, 4000), (29.55, 2500)], .2),
        ('zx6r', 0, [(27.32, 4400), (27.6, 3004), (27.95, 1700)], .1)]),
    # F-16 engine on the test stand. load 0: idle, spooling up, winding down; load 1: afterburner (its whine is drowned)
    'jet': dict(orders=WHINE, hp=40, revs=(1800, 3950), raw=1.15, hop=2400, segs=[
        ('f110', 0, [(242, 1800), (251.2, 1800)], .02),
        ('f110', 0, [(257.2, 1800), (257.6, 1800), (262, 2350), (266, 2900), (271, 3150), (276, 3580), (283.1, 3950)], .06),
        ('f110', 0, [(319.2, 3850), (321, 3400), (323.3, 2350), (325.6, 1900)], .10),
        ('f110', 1, [(285, 3950), (303.6, 3950)], 0)]),
}


def load(folder, key):
    raw = folder / f'{key}.f32'
    if raw.exists():
        return np.fromfile(raw, '<f4')
    data = subprocess.run(['ffmpeg', '-v', 'error', '-i', folder / RECORDINGS[key], '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(data, '<f4')


def track(x, anchors, orders, tol, unit, hop=.01, nfft=4096, pen=.02, M=161):
    """Pitch near rough anchors: harmonic comb score of each frame, then the smoothest path through them."""
    t = np.arange(anchors[0][0], anchors[-1][0], hop)
    c = np.exp(np.interp(t, [a[0] for a in anchors], [np.log(a[1] / unit) for a in anchors]))
    g = np.linspace(-tol, tol, M); r = np.exp(g); Z = nfft * 4
    fr = np.fft.rfftfreq(Z, 1 / SR); win = np.hanning(nfft); E = np.zeros((len(t), M)); top = 6000 if unit > 1 else 9000
    for i, ti in enumerate(t):
        k = int(ti * SR) - nfft // 2; s = x[max(0, k):k + nfft].astype('f8'); s = np.pad(s, (0, nfft - len(s)))
        l = np.log(np.abs(np.fft.rfft(s * win, Z)) ** 2 + 1e-10); hi = int(top / fr[1]); l = l[:hi]
        l = np.clip(l - np.convolve(l, np.ones(161) / 161, 'same'), -2, 4)
        for o, w in orders:
            E[i] += w * np.interp(c[i] * r * o, fr[:hi], l)
    E /= sum(w for _, w in orders); D = E[0].copy(); back = []
    for i in range(1, len(t)):
        best = np.full(M, -1e9); arg = np.zeros(M, int)
        for o in range(-10, 11):
            j = np.arange(M) + o; v = np.where((j >= 0) & (j < M), D[np.clip(j, 0, M - 1)] - pen * o * o, -1e9)
            m = v > best; best = np.where(m, v, best); arg = np.where(m, j, arg)
        back.append(arg); D = E[i] + best
    p = [int(D.argmax())]
    for a in back[::-1]:
        p.append(a[p[-1]])
    p = np.array(p[::-1]); f = np.exp(signal.savgol_filter(np.log(c * r[p]), 9, 2))
    return t, f, float(np.median(E[np.arange(len(t)), p]))


def envelope(x):
    return np.sqrt(np.convolve(np.pad(x ** 2, (2400, 2400), 'edge'), np.ones(4800) / 4800, 'same')[2400:-2400] + 1e-12)


def build(name, folder, out):
    b = BANKS[name]; unit = 1 if b['orders'] is WHINE else 120; hop = b.get('hop', 480); meta = []; pcm = []
    for key, ld, anchors, tol in b['segs']:
        x = load(folder, key)
        if tol:
            t, f, score = track(x, anchors, b['orders'], tol, unit, nfft=2048 if anchors[-1][0] - anchors[0][0] < .3 else 4096)
        else:
            t = np.arange(anchors[0][0], anchors[-1][0], .01); f = np.full(len(t), anchors[0][1] / unit); score = 0
        s0 = int(t[0] * SR); seg = x[s0:int(t[-1] * SR)]
        hp = 90 if key == 'alonso' else 240 if key == 'f1sil' and ld == 1 else b['hp']
        pre = x[max(0, s0 - 4800):s0 + len(seg)]
        seg = signal.sosfilt(signal.butter(4, hp, 'hp', fs=SR, output='sos'), pre)[-len(seg):].astype('f4')
        meta.append(dict(load=ld, f=f)); pcm.append(seg)
        db = 20 * np.log10(np.sqrt(np.mean(seg ** 2)))
        print(f'{name} {key} {t[0]:.2f}-{t[-1]:.2f} load {ld}: {f[0] * unit:.0f} -> {f[-1] * unit:.0f}, pitch score {score:.2f}, {db:.1f} dB')
    if b.get('even'):                                    # even out the tone between stretches with the same throttle (half-way, at most 8 dB)
        ed = np.geomspace(90, 14000, 16); mid = np.sqrt(ed[1:] * ed[:-1]); tone = []
        for s in pcm:
            f, p = signal.welch(s, SR, nperseg=min(4096, len(s)))
            o = np.array([p[(f >= a) & (f < c)].mean() if ((f >= a) & (f < c)).any() else np.interp((a * c) ** .5, f, p) for a, c in zip(ed[:-1], ed[1:])])
            o = 10 * np.log10(o + 1e-12); tone.append(o - 10 * np.log10(np.mean(10 ** (o / 10))))
        for i, m in enumerate(meta):
            if m['f'][0] * 120 < b['even']:
                continue
            ref = np.median([tone[j] for j, q in enumerate(meta) if q['load'] == m['load'] and q['f'][-1] * 120 > 2500], 0)
            g = np.clip(.65 * (ref - tone[i]), -8, 8); F = np.fft.rfftfreq(1024, 1 / SR)
            h = np.roll(np.fft.irfft(10 ** (np.interp(np.log(F + 1), np.log(mid), g) / 20)), 512) * np.hanning(1024)
            pcm[i] = signal.fftconvolve(pcm[i], h, 'same').astype('f4')
    n = 0
    for i, m in enumerate(meta):
        if b.get('raw'):
            pcm[i] = pcm[i] * b['raw']
        else:                                            # level at the pitch values' times, straight lines between them
            e = envelope(pcm[i])[::480][:len(m['f'])]; pcm[i] = pcm[i] / np.interp(np.arange(len(pcm[i])) / 480, np.arange(len(e)), e) * .1
        m.update(start=n, len=len(pcm[i])); n += len(pcm[i])
        m['f'] = [float(f'{v:.5g}') for v in m['f'][::hop // 480]]
    x = np.concatenate(pcm).astype('<f4'); print(f'{name}: {n / SR:.1f} s, peak {np.abs(x).max():.2f}, over 1: {(np.abs(x) > 1).sum()}')
    x = np.clip(x, -1, 1); out.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libopus', '-b:a', '128k', '-application', 'audio', out / f'{name}.webm'], input=x.tobytes(), check=True)
    (out / f'{name}.json').write_text(json.dumps(dict(hop=hop, f0=round(b['revs'][0] / unit, 4), f1=round(b['revs'][1] / unit, 4), samples=n, segs=[dict(load=m['load'], start=m['start'], len=m['len'], f=m['f']) for m in meta]), separators=(',', ':')) + '\n')
    if os.environ.get('YR_KEEP_PCM'):
        x.tofile(Path(os.environ['YR_KEEP_PCM']) / f'{name}.f32')
    print(f'{name}: {(out / f"{name}.webm").stat().st_size + (out / f"{name}.json").stat().st_size} bytes')


if __name__ == '__main__':
    args = sys.argv[1:]; out = Path(__file__).resolve().parent.parent / 'game/assets/audio/banks'
    if '--out' in args:
        i = args.index('--out'); out = Path(args[i + 1]); del args[i:i + 2]
    for name in args[1:] or BANKS:
        build(name, Path(args[0]), out)
