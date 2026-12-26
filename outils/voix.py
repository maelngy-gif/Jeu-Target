"""Découpe un enregistrement de l'opératrice en petits fichiers, d'après les silences.
Usage : python outils/voix.py AUDIO.mp3 TEXTES.json   (TEXTES : liste de [fichier, texte] dans l'ordre prononcé)
Le nombre de morceaux doit correspondre exactement, sinon rien n'est écrit."""
import json, os, subprocess, sys
import numpy as np
SR = 44100
def lire(p): return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32)
def niveaux(x, pas=441): n = len(x) // pas; return 20 * np.log10(np.sqrt((x[:n * pas].reshape(n, pas) ** 2).mean(1)) + 1e-6)
def morceaux(x, n, marge=(.04, .12)):
    """Garde les n-1 silences les plus longs ; renvoie aussi le plus court gardé et le plus long ignoré (à comparer)."""
    v = niveaux(x); parle = v > np.percentile(v, 98) - 38; i = np.flatnonzero(parle); trous = []
    for a, b in zip(i[:-1], i[1:]):
        if b - a > 6: trous.append((b - a, a, b))
    trous.sort(reverse=True)
    if len(trous) < n - 1: raise SystemExit(f'{len(trous)} silences pour {n} morceaux')
    gardes = sorted(t[1:] for t in trous[:n - 1]); bornes = [i[0]] + [k for g in gardes for k in g] + [i[-1]]
    ecart = (trous[n - 2][0] / 100 if n > 1 else None, trous[n - 1][0] / 100 if len(trous) >= n else 0)
    return [(max(0, a / 100 - marge[0]), b / 100 + marge[1]) for a, b in zip(bornes[::2], bornes[1::2])], ecart
def ecrire(x, a, b, nom, dossier):
    y = x[int(a * SR):int(b * SR)].copy(); f = int(.015 * SR); y[:f] *= np.linspace(0, 1, f); y[-3 * f:] *= np.linspace(1, 0, 3 * f)
    fort = niveaux(y); y *= 10 ** ((-19 - 10 * np.log10(np.mean(10 ** (fort[fort > fort.max() - 25] / 10)))) / 20); c = np.abs(y).max()
    if c > .9: y *= .9 / c
    os.makedirs(dossier, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', '-', '-b:a', '56k', f'{dossier}/{nom}.mp3'], input=y.astype(np.float32).tobytes(), check=True)
if __name__ == '__main__':
    x, t = lire(sys.argv[1]), json.load(open(sys.argv[2])); d = sys.argv[3] if len(sys.argv) > 3 else 'docs/voix'
    m, ecart = morceaux(x, len(t)); print('silence gardé le plus court', ecart[0], '/ ignoré le plus long', ecart[1])
    for (a, b), (nom, texte) in zip(m, t): ecrire(x, a, b, nom, d); print(f'{a:6.2f} {b:6.2f}  {nom:14} {texte}')
