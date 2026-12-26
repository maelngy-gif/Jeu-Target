// Sons, voix et transitions plein écran. Rien ici ne touche à la partie.
import * as musique from './musique.js';
import * as voix from './voix.js';
export { preparerNoms } from './voix.js';
export { ambiance, ambiancePour } from './musique.js';

const NOMS = ['appui', 'refus', 'inscrit', 'profil', 'chef', 'debut', 'fin', 'tic', 'decompte', 'annonce', 'information', 'hack', 'showus',
  'destitution', 'bloque', 'passage', 'valide', 'suspense', 'roulement', 'victoire', 'foule'];
const VOLUME = { appui: 0.5, tic: 0.8, foule: 0.55, passage: 0.8, suspense: 1.3, decompte: 1.2 };
let ctx, sortie, tampons = {};
// 0 : tout ; 1 : sans musique ; 2 : silence complet
let mode = 0;
try { mode = localStorage.getItem('targets.muet') === '1' ? 2 : +localStorage.getItem('targets.son') || 0; } catch { /* navigation privée */ }

/** Les téléphones n'autorisent le son qu'après un premier appui. */
function reveiller() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPhone : le son sort même si le bouton silencieux est activé.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ancien iPhone */ }
    ctx = new AC();
    sortie = ctx.createDynamicsCompressor();     // évite la saturation quand plusieurs sons se superposent
    sortie.threshold.value = -5; sortie.knee.value = 4; sortie.ratio.value = 12; sortie.attack.value = 0.002; sortie.release.value = 0.15;
    sortie.connect(ctx.destination);
    musique.preparer(ctx, sortie, mode === 0);
    voix.preparer(ctx, sortie);
    for (const n of NOMS) fetch(`sons/${n}.mp3`).then((r) => r.arrayBuffer())
      .then((b) => new Promise((ok, non) => ctx.decodeAudioData(b, ok, non))).then((t) => { tampons[n] = t; }).catch(() => {});
    if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const t of ['pointerdown', 'touchend', 'click']) document.addEventListener(t, reveiller, { capture: true, passive: true });

// Téléphone verrouillé ou application en arrière-plan : la musique s'arrête.
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
});

export const modeSon = () => mode;
/** Tout, puis sans musique, puis silence. Renvoie la phrase à afficher. */
export function basculerSon() {
  mode = (mode + 1) % 3;
  try { localStorage.setItem('targets.son', mode); localStorage.removeItem('targets.muet'); } catch { /* navigation privée */ }
  musique.activer(mode === 0);
  if (mode === 2) { window.speechSynthesis?.cancel(); voix.taire(); }
  return ['Musique et sons activés', 'Musique coupée, les sons restent', 'Tout est coupé'][mode];
}

export function son(nom, apres = 0) {
  document.dispatchEvent(new CustomEvent('targets:son', { detail: nom }));
  if (mode === 2 || !ctx || ctx.state !== 'running' || !tampons[nom]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = tampons[nom]; g.gain.value = VOLUME[nom] ?? 1;
  s.connect(g).connect(sortie); s.start(ctx.currentTime + apres);
}

/** La meilleure voix féminine de France installée sur le téléphone. */
function voixFrancaise() {
  const note = (v) => (/^fr[-_]FR/i.test(v.lang) ? 4 : 0) + (/premium|enhanced|natural|améliorée|google/i.test(v.name + v.voiceURI) ? 2 : 0)
    + (/audrey|aur[ée]lie|marie|c[ée]line|virginie|julie|hortense|denise|[ée]loise|vivienne|google/i.test(v.name) ? 3 : 0) - (/thomas|nicolas|jacques|paul|henri|r[ée]my|claude|daniel|grand|rocko|eddy|reed/i.test(v.name) ? 3 : 0);
  return speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang)).sort((a, b) => note(b) - note(a))[0];
}

let attente;
/** Fait parler l'opératrice (morceaux : voir voix.js). Sans enregistrements, la voix du téléphone prend le relais. */
export function dire(morceaux, apres = 0) {
  const texte = voix.enTexte(morceaux);
  document.dispatchEvent(new CustomEvent('targets:voix', { detail: texte }));
  if (mode === 2 || !ctx) return;
  clearTimeout(attente);
  attente = setTimeout(async () => {
    if (mode === 2) return;
    if (voix.estPrete()) { const d = await voix.parler(morceaux); if (d) musique.baisser(d + 0.2); return; }
    if (!('speechSynthesis' in window)) return;
    musique.baisser(1 + texte.length * 0.075);
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR'; u.rate = 0.95;
    const v = voixFrancaise();
    if (v) u.voice = v;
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
  son('roulement'); dire(['verdict']);
  eclat('<div class="duel"><i class="vert"></i><i class="violet"></i></div><h2>Verdict</h2>', 'suspens', 2.6);
  suite = setTimeout(() => {
    son('debut'); son('victoire', 0.25); son('foule', 0.5); dire([gagnant], 0.5);
    eclat(`<div class="vague ${gagnant}"></div><i class="blason ${gagnant}"></i><h2>L'équipe<br>${nom}<br>gagne</h2>${confettis()}`, 'gagne', 4);
  }, 2450);
}
