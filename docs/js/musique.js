// Musique de fond : 7 pistes jouées ensemble en boucle, dont on règle le volume selon le moment de la partie.
// Elle ne dépend que de la phase et du temps : elle ne trahit jamais une action secrète.
const PISTES = ['nappe', 'basse', 'tic', 'guitare', 'pulsation', 'tambours', 'cuivres'];
const VOLUME = 0.55;                       // réglage général
const DEBUT = 0.25, DUREE = 20;            // la boucle exacte, entre deux petites marges
export const AMBIANCES = {
  repos: { nappe: 0.7, basse: 1, tic: 1, guitare: 1 },                                        // accueil, inscription : agent secret
  discret: { nappe: 1, basse: 0.6, tic: 0.7 },                                                // manche 1 : infiltration
  mefiance: { nappe: 0.9, basse: 0.9, tic: 0.9, pulsation: 0.6, guitare: 0.55 },              // manche 2
  presse: { nappe: 1, basse: 0.9, tic: 1, pulsation: 0.9, tambours: 0.4 },                    // fin des manches 1 et 2
  tension: { nappe: 0.9, basse: 1, tic: 1, pulsation: 0.9, tambours: 0.65 },                  // manche 3
  final: { nappe: 1, basse: 1, tic: 1, pulsation: 1, tambours: 1, cuivres: 1 },               // fin de la manche 3
  attente: { nappe: 1, tic: 0.8 },                                                            // choix du chef, échange
  paranoia: { nappe: 1, tic: 1, pulsation: 0.7, tambours: 0.45 },                             // égalité : le Tueur à gages cherche
  silence: {},
};
/** Ambiance voulue. `avance` va de 0 (début de la manche) à 1 (fin). */
export function ambiancePour(phase, manche, avance) {
  if (phase === 'manche') {
    if (manche >= 3) return avance >= 0.6 ? 'final' : 'tension';
    return avance >= 0.75 ? 'presse' : manche === 2 ? 'mefiance' : 'discret';
  }
  return { echange: 'attente', deplacement: 'attente', designation: 'paranoia', verdict: 'silence' }[phase] || 'repos';
}

let ctx, general, active = true, gains = {}, voulue = 'repos', jouee = null, retour;
export function preparer(contexte, sortie, enMarche) {
  ctx = contexte; active = enMarche;
  general = ctx.createGain(); general.gain.value = active ? VOLUME : 0; general.connect(sortie);
  Promise.all(PISTES.map((n) => fetch(`musique/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, non) => ctx.decodeAudioData(b, ok, non))))).then((tampons) => {
    const t = ctx.currentTime + 0.1;                 // toutes au même instant, donc toujours en rythme
    tampons.forEach((tampon, i) => {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = tampon; s.loop = true; s.loopStart = DEBUT; s.loopEnd = DEBUT + DUREE;
      g.gain.value = 0; s.connect(g).connect(general); s.start(t, DEBUT); gains[PISTES[i]] = g;
    });
    appliquer();
  }).catch(() => { /* sans musique, le jeu continue */ });
}
function appliquer() {
  if (!gains.nappe || jouee === voulue) return;
  const lent = voulue === 'silence' ? 0.25 : 1.3; jouee = voulue;
  for (const n of PISTES) gains[n].gain.setTargetAtTime(AMBIANCES[voulue][n] || 0, ctx.currentTime, lent);
}
export function ambiance(nom) {
  if (nom === voulue) return;
  voulue = nom; appliquer();
  document.dispatchEvent(new CustomEvent('targets:musique', { detail: nom }));
}
/** Baisse la musique pendant une voix ou un moment fort. */
export function baisser(duree) {
  if (!general || !active) return;
  general.gain.setTargetAtTime(VOLUME * 0.3, ctx.currentTime, 0.08);
  clearTimeout(retour); retour = setTimeout(() => activer(active), duree * 1000);
}
export function activer(oui) {
  active = oui; clearTimeout(retour);
  general?.gain.setTargetAtTime(active ? VOLUME : 0, ctx.currentTime, active ? 0.5 : 0.08);
}
/** Pour les tests : état réel du moteur. */
export const etatMusique = () => ({ pretes: Object.keys(gains).length, voulue, volume: general?.gain.value, pistes: Object.fromEntries(Object.entries(gains).map(([n, g]) => [n, +g.gain.value.toFixed(2)])) });
