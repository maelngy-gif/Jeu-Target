"""Musique originale de TARGETS, entièrement calculée (aucun extrait, libre de droits).
Boucle de 8 mesures à 96 BPM en ré mineur (20 s), en 7 pistes jouées ensemble par docs/js/musique.js.
Tout est posé sur un tampon circulaire : les résonances de la fin reviennent au début, donc aucune coupure.
Usage : python outils/musique.py DOSSIER   (numpy, scipy, ffmpeg)"""
import subprocess, sys, tempfile, os
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR, MES = 44100, 2.5
N = int(SR * MES * 8)
DC = MES / 16                      # double croche
rng = np.random.default_rng(7)
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def filtre(x, fc, type_='low', ordre=2):
    return sosfilt(butter(ordre, fc, type_, fs=SR, output='sos'), x)
def poser(buf, x, t, g=1.0, pan=0.0):
    i = (int(round(t * SR)) + np.arange(len(x))) % N
    a = (pan + 1) * np.pi / 4
    np.add.at(buf[0], i, x * g * np.cos(a) * 1.414); np.add.at(buf[1], i, x * g * np.sin(a) * 1.414)
def salle(buf, duree=1.8, mix=0.25, sombre=3500):
    n = int(SR * duree * 1.5); t = np.arange(n) / SR; out = []
    for c in buf:
        ri = filtre(rng.standard_normal(n), sombre) * 10 ** (-3 * t / duree); ri[: int(.012 * SR)] = 0
        ri /= np.sqrt((ri ** 2).sum()); h = np.zeros(N); h[:n] = ri[:N]
        out.append(c + mix * np.fft.irfft(np.fft.rfft(c) * np.fft.rfft(h), N))
    return np.array(out)
vide = lambda: np.zeros((2, N))
def env(n, att, rel):
    e = np.ones(n); a, r = int(att * SR), int(rel * SR)
    e[:a] = np.linspace(0, 1, a) ** .7; e[-r:] *= np.linspace(1, 0, r) ** 1.6
    return e
def scie(freq, n, voix=5, det=.006):
    t = np.arange(n) / SR
    return sum(2 * ((freq * (1 + det * d) * t + rng.random()) % 1) - 1 for d in np.linspace(-1, 1, voix)) / voix

# Harmonie : la quinte monte puis redescend par demi-tons, couleur « agent secret »
ACC = [(50, 57, 62, 65), (50, 58, 62, 65), (50, 59, 62, 65), (50, 58, 62, 65), (50, 57, 62, 65), (46, 58, 62, 65), (43, 58, 62, 67), (45, 57, 61, 67)]
BAS = [38, 38, 38, 38, 38, 34, 31, 33]

def nappe():
    b = vide()
    for m, notes in enumerate(ACC):
        n = int(SR * (MES + 1.2))
        for k, note in enumerate(notes):
            x = filtre(filtre(scie(f(note), n), 520 + 90 * k), 900) * env(n, .7, 1.2)
            poser(b, x, m * MES, .3, (-.6, -.2, .25, .6)[k])
    t = np.arange(N) / SR
    return salle(b * (1 + .16 * np.sin(2 * np.pi * t / MES)), 2.8, .55, 2200)

def basse():
    b = vide(); motif = [(0, 0), (3, 0), (6, 3), (7, 2), (8, 0), (11, 7), (14, 3), (15, 2)]
    for m, r in enumerate(BAS):
        for p, iv in motif:
            n = int(SR * .5); t = np.arange(n) / SR; fr = f(r + iv)
            x = (np.sin(2 * np.pi * fr * t) + .55 * np.sin(4 * np.pi * fr * t) * np.exp(-t * 9) + .3 * np.sin(6 * np.pi * fr * t) * np.exp(-t * 16) + .13 * np.sin(8 * np.pi * fr * t) * np.exp(-t * 22))
            x = np.tanh(1.5 * x * np.exp(-t * (5 if p in (0, 8) else 8))) * env(n, .004, .08)
            # harmoniques ajoutées : sans elles la basse serait muette sur un haut-parleur de téléphone
            x = .7 * x + 1.1 * filtre(np.tanh(6 * (x + .25)) - np.tanh(1.5), [230, 1300], 'band')
            poser(b, x, m * MES + p * DC, .55 if p in (0, 8) else .4)
    return salle(b, .5, .08, 2500)

def tic():
    b = vide()
    for q in range(32):
        t0 = q * MES / 4
        if q % 2:                                   # claquement de doigts sur 2 et 4
            for d, g in ((0, .5), (.011, .8), (.019, .45)):
                n = int(SR * .09); t = np.arange(n) / SR
                x = filtre(rng.standard_normal(n), [1300, 3400], 'band') * np.exp(-t * 62)
                poser(b, x, t0 + d, g, .15)
        for s in range(4):                          # charleston feutrée, légèrement balancée
            n = int(SR * .05); t = np.arange(n) / SR
            x = filtre(rng.standard_normal(n), 7500, 'high') * np.exp(-t * (75 if s else 45))
            poser(b, x, t0 + s * DC + (.018 if s % 2 else 0), (.22, .07, .14, .08)[s], -.3)
        n = int(SR * .03); t = np.arange(n) / SR     # horloge
        poser(b, np.sin(2 * np.pi * (2300 if q % 2 else 1800) * t) * np.exp(-t * 190), t0, .16, .4)
    return salle(b, .9, .2)

def corde(freq, duree):
    P = int(SR / freq); n = int(SR * duree); y = np.zeros(n)
    ligne = filtre(rng.uniform(-1, 1, P), 3200); frac = SR / freq - P
    for i in range(n):                              # corde pincée (Karplus-Strong)
        j = i % P; v = ligne[j]; y[i] = v
        ligne[j] = .9965 * ((.5 + frac / 4) * ligne[(j + 1) % P] + (.5 - frac / 4) * v)
    return y / (np.abs(y).max() + 1e-9)

def guitare():
    b = vide()
    phrases = [(0, 0, 50, 1.4), (0, 6, 53, .6), (0, 8, 57, 1.2), (0, 14, 56, .4), (1, 0, 58, 2.2), (2, 4, 59, .6), (2, 6, 58, .6), (2, 8, 53, 1.6), (3, 4, 52, 1.6),
               (4, 0, 50, 1.4), (4, 6, 57, .6), (4, 8, 62, 1.4), (4, 14, 61, .4), (5, 0, 58, 2), (6, 0, 55, .8), (6, 6, 58, .8), (6, 12, 55, .6), (7, 0, 57, 1), (7, 8, 49, 2)]
    for m, p, note, d in phrases:
        d += .9; x = corde(f(note), d); t = np.arange(len(x)) / SR
        x = x * (1 - .38 * (.5 + .5 * np.sin(2 * np.pi * 6.4 * t))) * env(len(x), .002, .5)
        poser(b, x, m * MES + p * DC, .5, .3)
    return salle(b, 2.4, .6, 3000)

def pulsation():
    b = vide(); arp = [0, 0, 12, 0, 3, 0, 12, 7, 0, 0, 12, 0, 3, 2, 12, 7]
    for m, r in enumerate(BAS):
        for p, iv in enumerate(arp):
            n = int(SR * .19); t = np.arange(n) / SR
            ouvre = 500 + 1100 * (.5 - .5 * np.cos(2 * np.pi * (m * 16 + p) / 128))
            x = filtre(scie(f(r + 12 + (iv if r in (38, 31, 33) or iv != 3 else 4)), n, 3, .004), ouvre, ordre=4) * np.exp(-t * 13) * env(n, .003, .04)
            poser(b, x, (m * 16 + p) * DC, .62 if p % 4 == 0 else .42, .45 if p % 2 else -.45)
    return salle(b, 1.1, .22)

def tambour(fr, duree, claque=.3):
    n = int(SR * duree); t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(fr * (1 + .9 * np.exp(-t * 32))) / SR
    return np.tanh(1.6 * np.sin(ph) * np.exp(-t * 5.5 / duree)) + claque * filtre(rng.standard_normal(n), [250, 2600], 'band') * np.exp(-t * 30) + .45 * np.sin(3.1 * ph) * np.exp(-t * 15)

def tambours():
    b = vide(); motif = [(0, 1, 52), (3, .55, 70), (6, .7, 52), (8, .9, 62), (11, .5, 82), (12, .65, 70), (14, .6, 62)]
    for m in range(8):
        for p, g, fr in motif: poser(b, tambour(fr, .75), (m * 16 + p) * DC, .55 * g, (fr - 62) / 60)
        if m % 4 == 3:
            for k in range(8): poser(b, tambour(60 + 5 * k, .4, .5), (m * 16 + 12 + k / 2) * DC, .18 + .045 * k, -.4 + .1 * k)
    return salle(b, 1.9, .4, 2500)

def cuivres():
    b = vide()
    for m, r in enumerate(BAS):
        for p, d, g in [(0, 1.3, 1), (6, .22, .7), (7, .22, .75), (14, .28, .8)]:
            n = int(SR * (d + .25)); t = np.arange(n) / SR
            for iv, pan in ((0, -.4), (7, .4), (12, 0), (15 if r in (38, 31) else 16, .2)):
                note = r + 12 + iv; x = scie(f(note), n, 5, .005)
                clair, sombre = filtre(x, 2300), filtre(x, 600)
                e = np.clip(t / .09, 0, 1) * np.exp(-t * 2.2)
                poser(b, np.tanh(1.3 * (clair * e + sombre * (1 - e))) * env(n, .02, .22), (m * 16 + p) * DC, .24 * g, pan)
    return salle(b, 2.4, .5, 2800)

# niveau efficace visé de chaque piste, en dBFS : la nappe porte, le reste se glisse autour
PISTES = {'nappe': (nappe, -25), 'basse': (basse, -23), 'tic': (tic, -33), 'guitare': (guitare, -27), 'pulsation': (pulsation, -27), 'tambours': (tambours, -22), 'cuivres': (cuivres, -25)}
STEREO = ('nappe', 'pulsation', 'cuivres')   # le reste en mono : moins de mémoire sur téléphone
if __name__ == '__main__':
    dossier = sys.argv[1]; os.makedirs(dossier, exist_ok=True); marge = SR // 4
    for nom, (fab, cible) in PISTES.items():
        x = np.array([filtre(c, 55, 'high') for c in np.tile(fab(), 2)])[:, N:]
        x -= x.mean(axis=1, keepdims=True)
        x *= 10 ** (cible / 20) / np.sqrt((x ** 2).mean()); c = np.abs(x).max()
        if c > .85: x = np.tanh(x / .85) * .85
        # marge circulaire avant et après : la boucle reste exacte malgré le mp3
        y = np.concatenate([x[:, -marge:], x, x[:, :marge]], axis=1)
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            wavfile.write(w.name, SR, (y.T * 32767).astype(np.int16))
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w.name, '-b:a', '80k' if nom in STEREO else '56k', '-ac', '2' if nom in STEREO else '1', f'{dossier}/{nom}.mp3'], check=True)
        print(f'{nom:10} crête {c:.2f}')
