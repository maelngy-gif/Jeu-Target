// L'opératrice : phrases et prénoms enregistrés (docs/voix/), enchaînés au moment voulu.
// SECRET : ne jamais ajouter ici un rôle, une équipe ou le nom d'une carte jouée (HACK trahirait le Hacker).
// Seules exceptions, publiques par nature : la consigne d'égalité et l'équipe gagnante.
export const PHRASES = {
  manche1: 'Manche un… La mission commence.', manche2: 'Manche deux… Restez sur vos gardes.', manche3: 'Manche trois… Dernière manche.',
  finManche: 'Fin de la manche. Chefs… vous avez soixante secondes pour choisir qui part.', sort: 'Temps écoulé… Le sort a décidé.',
  versB: 'Transfert vers la salle B…', versA: 'Transfert vers la salle A…',
  profil: 'Profil de…', profilOuvert: 'Profil ouvert.',
  action: 'Action en cours.', par: 'Lancée par…', cible: 'Cible…', et: 'et…', ecran: "Regardez l'écran.",
  bloquee: 'Action bloquée.', bloqueePar: 'Bloquée par…', chef: 'Nouveau chef…', chefDesigne: 'Nouveau chef désigné.',
  egalite: 'Égalité. Le Tueur à gages doit désigner le Diplomate.', verdict: 'Et le vainqueur est…', vert: "L'équipe verte… gagne.", violet: "L'équipe violette… gagne.",
};
/** Écriture simplifiée : Mathieu et Matthieu, Mickael et Mickaël partagent le même enregistrement. */
export function cle(nom) {
  let s = nom.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');
  for (const [a, b] of [[/ph/g, 'f'], [/th/g, 't'], [/ck/g, 'k'], [/qu/g, 'k'], [/ch(?=[lr])/g, 'k'], [/c(?=[aoulr]|$)/g, 'k'], [/y/g, 'i'], [/(?<!c)h/g, ''], [/(.)\1+/g, '$1']]) s = s.replace(a, b);
  return s;
}
let catalogue = { phrases: [], noms: {}, lettres: '' };
/** Enregistrements à enchaîner pour ce prénom (« Léa B » : Léa puis B), ou null s'il en manque un. */
export function clipsNom(nom, c = catalogue) {
  if (/[^\p{L}\p{M}\s.'’-]/u.test(nom)) return null;
  if (c.noms[cle(nom)] && cle(nom).length > 1) return [c.noms[cle(nom)]];
  const l = nom.trim().split(/[\s.'’-]+/).filter(Boolean).map((m) => (cle(m).length > 1 && c.noms[cle(m)])
    || (m.length === 1 && c.lettres.includes(m.normalize('NFD')[0].toUpperCase()) ? 'lettre-' + m.normalize('NFD')[0].toLowerCase() : null));
  return l.length && l.every(Boolean) ? l : null;
}
/** Morceaux : 'cle' d'une phrase, ou { avant, nom, sinon } pour un prénom et sa phrase de remplacement. */
export const enTexte = (morceaux) => morceaux.map((m) => (m.nom ? `${PHRASES[m.avant]} ${m.nom}.` : PHRASES[m])).join(' ');
export function enClips(morceaux, c = catalogue) {
  const l = [], fin = [];
  for (const m of morceaux) {
    if (!m.nom) { l.push(m); continue; }
    const n = clipsNom(m.nom, c);
    if (n) l.push(m.avant, ...n); else if (m.sinon && !fin.includes(m.sinon)) fin.push(m.sinon);
  }
  return [...l, ...fin];
}

let ctx, sortie, enCours = [], demande = 0;
const tampons = new Map();
const charger = (n) => {
  if (!tampons.has(n)) tampons.set(n, fetch(`voix/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, non) => ctx.decodeAudioData(b, ok, non))).catch((e) => { tampons.delete(n); throw e; }));
  return tampons.get(n);
};
export function preparer(contexte, vers) {
  ctx = contexte; sortie = vers;
  fetch('voix/catalogue.json').then((r) => r.json()).then((c) => { catalogue = c; c.phrases.forEach((n) => charger(n).catch(() => {})); preparerNoms(attendus); }).catch(() => {});
}
let attendus = [];
/** Charge d'avance les prénoms de la partie, pour qu'ils soient dits sans délai. */
export function preparerNoms(noms) { attendus = noms; if (ctx) for (const n of noms) (clipsNom(n) || []).forEach((x) => charger(x).catch(() => {})); }
export const estPrete = () => Object.keys(PHRASES).every((p) => catalogue.phrases.includes(p));
export function taire() { demande++; for (const s of enCours) try { s.stop(); } catch { /* déjà fini */ } enCours = []; }
/** Renvoie la durée, ou 0 si rien n'a été dit. */
export async function parler(morceaux) {
  taire(); const moi = demande;
  const sons = await Promise.race([Promise.all(enClips(morceaux).map((n) => charger(n))), new Promise((ok) => setTimeout(ok, 3000))]).catch(() => null);
  if (!sons || moi !== demande || ctx.state !== 'running') return 0;
  let t = ctx.currentTime + 0.03; const debut = t;
  for (const b of sons) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(sortie); s.start(t); t += b.duration + 0.1; enCours.push(s); }
  return t - debut;
}
