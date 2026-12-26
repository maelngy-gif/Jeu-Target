// Sons, voix et transitions plein écran. Rien ici ne touche à la partie.
const NOMS = ['appui', 'refus', 'inscrit', 'profil', 'chef', 'debut', 'fin', 'tic', 'decompte', 'annonce', 'information', 'hack', 'showus',
  'destitution', 'bloque', 'passage', 'valide', 'suspense', 'roulement', 'victoire', 'foule'];
const VOLUME = { appui: 0.5, tic: 0.8, foule: 0.55, passage: 0.8, suspense: 1.3, decompte: 1.2 };
let ctx, tampons = {}, coupe = false;
try { coupe = localStorage.getItem('targets.muet') === '1'; } catch { /* navigation privée */ }

/** Les téléphones n'autorisent le son qu'après un premier appui. */
function reveiller() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPhone : le son sort même si le bouton silencieux est activé.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ancien iPhone */ }
    ctx = new AC();
    for (const n of NOMS) fetch(`sons/${n}.mp3`).then((r) => r.arrayBuffer())
      .then((b) => new Promise((ok, non) => ctx.decodeAudioData(b, ok, non))).then((t) => { tampons[n] = t; }).catch(() => {});
    if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const t of ['pointerdown', 'touchend', 'click']) document.addEventListener(t, reveiller, { capture: true, passive: true });

export const estMuet = () => coupe;
export function basculerSon() {
  coupe = !coupe;
  try { localStorage.setItem('targets.muet', coupe ? '1' : '0'); } catch { /* navigation privée */ }
  if (coupe) window.speechSynthesis?.cancel();
}

export function son(nom, apres = 0) {
  document.dispatchEvent(new CustomEvent('targets:son', { detail: nom }));
  if (coupe || !ctx || ctx.state !== 'running' || !tampons[nom]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = tampons[nom]; g.gain.value = VOLUME[nom] ?? 1;
  s.connect(g).connect(ctx.destination); s.start(ctx.currentTime + apres);
}

let attente;
export function dire(texte, apres = 0) {
  document.dispatchEvent(new CustomEvent('targets:voix', { detail: texte }));
  if (coupe || !('speechSynthesis' in window)) return;
  clearTimeout(attente);
  attente = setTimeout(() => {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR';
    const voix = speechSynthesis.getVoices().find((v) => v.lang?.startsWith('fr'));
    if (voix) u.voice = voix;
    speechSynthesis.speak(u);
  }, apres * 1000);
}

// ---------- Transitions plein écran (elles ne bloquent jamais les appuis) ----------
let fin, suite;
export function eclat(html, classe = '', duree = 1.7) {
  const z = document.getElementById('eclat');
  clearTimeout(fin); clearTimeout(suite);
  z.className = ''; z.innerHTML = html; z.hidden = false;
  void z.offsetWidth; // relance l'animation
  z.className = 'actif ' + classe;
  z.style.setProperty('--duree', duree + 's');
  fin = setTimeout(cacherEclat, duree * 1000);
}
export function cacherEclat() { clearTimeout(fin); clearTimeout(suite); const z = document.getElementById('eclat'); z.hidden = true; z.innerHTML = ''; }

const confettis = () => Array.from({ length: 42 }, (_, i) => {
  const a = Math.random;
  return `<s class="f${i % 4}" style="--x:${(a() * 100).toFixed(1)}vw;--d:${(a() * 0.9).toFixed(2)}s;--t:${(1.8 + a() * 1.6).toFixed(2)}s;--r:${Math.round(a() * 900 - 450)}deg;--g:${Math.round(a() * 120 - 60)}px"></s>`;
}).join('');

/** Roulement de tambour, puis la couleur gagnante envahit l'écran. */
export function eclatVerdict(gagnant, nom) {
  son('roulement'); dire('Et le vainqueur est');
  eclat('<div class="duel"><i class="vert"></i><i class="violet"></i></div><h2>Verdict</h2>', 'suspens', 2.6);
  suite = setTimeout(() => {
    son('debut'); son('victoire', 0.25); son('foule', 0.5); dire(`L'équipe ${nom} gagne !`, 0.5);
    eclat(`<div class="vague ${gagnant}"></div><i class="blason ${gagnant}"></i><h2>L'équipe<br>${nom}<br>gagne</h2>${confettis()}`, 'gagne', 4);
  }, 2450);
}
