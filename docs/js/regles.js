// Logique de la partie. Aucune dépendance à l'écran ni à Firebase :
// chaque action reçoit l'état, le modifie, ou lève un Refus.
import { REGLES, ROLES, EQUIPES } from './config.js';

export class Refus extends Error {}
export const exiger = (condition, message) => { if (!condition) throw new Refus(message); };

export const autre = (salle) => (salle === 'A' ? 'B' : 'A');
export const listeJoueurs = (e) =>
  Object.entries(e.joueurs || {}).map(([id, j]) => ({ id, ...j })).sort((a, b) => a.ordre - b.ordre);
export const joueursDe = (e, salle) => listeJoueurs(e).filter((j) => j.salle === salle);
const mode = (e) => (e.essai ? 'essai' : 'normal');
const cle = (nom) => nom.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export function nouvellePartie({ essai, tel, maintenant }) {
  return { creeLe: maintenant, essai: !!essai, phase: 'inscription', manche: 0, salles: { A: { tel }, B: { libre: true } } };
}

export function prendreSalle(e, { salle, tel, remplacer }) {
  const s = e.salles[salle];
  exiger(!s.tel || s.tel === tel || remplacer, 'Cette salle a déjà son téléphone.');
  s.tel = tel;
  delete s.libre;
}

// ---------- Inscription ----------
const enInscription = (e, salle) => {
  exiger(e.phase === 'inscription', 'La partie a déjà commencé.');
  exiger(!e.salles[salle].pret, 'La salle est déjà prête. Annulez « prêt » pour modifier.');
};

export function verifierNom(e, nom) {
  nom = nom.trim().replace(/\s+/g, ' ');
  exiger(nom, 'Écris ton prénom.');
  exiger(nom.length <= 14, 'Prénom trop long (14 lettres maximum).');
  exiger(!listeJoueurs(e).some((j) => cle(j.nom) === cle(nom)), 'Ce prénom est déjà pris. Ajoute une initiale.');
  return nom;
}

export function inscrire(e, { id, nom, role, equipe, salle }) {
  enInscription(e, salle);
  nom = verifierNom(e, nom);
  exiger(ROLES[role] && EQUIPES[equipe], 'Choisis un rôle et une équipe.');
  exiger(!ROLES[role].equipe || ROLES[role].equipe === equipe, 'Ce rôle ne peut pas être dans cette équipe.');
  const tous = listeJoueurs(e);
  exiger(tous.length < REGLES.joueurs.max, `Maximum ${REGLES.joueurs.max} joueurs.`);
  exiger(!tous.some((j) => j.role === role && j.equipe === equipe),
    'Cette carte est déjà enregistrée. Vérifie ta carte.');
  e.joueurs ||= {};
  e.joueurs[id] = { nom, role, equipe, salle, ordre: Math.max(0, ...tous.map((j) => j.ordre)) + 1 };
}

export function retirer(e, { id, salle }) {
  enInscription(e, salle);
  exiger(e.joueurs?.[id]?.salle === salle, "Ce joueur n'est pas dans cette salle.");
  delete e.joueurs[id];
  if (e.salles[salle].chef === id) delete e.salles[salle].chef;
}

/** Contrôles de composition. Messages volontairement vagues : l'écran est public. */
export function controler(e) {
  const tous = listeJoueurs(e), niveau = REGLES.controles[mode(e)], bloquants = [], avertissements = [];
  const noter = (n, message) => (n === 'bloquer' ? bloquants : avertissements).push(message);
  const { min, max, minParSalle } = REGLES.joueurs;
  for (const [role, titre] of [['diplomate', 'le Diplomate'], ['tueur', 'le Tueur à gages']])
    if (!tous.some((j) => j.role === role)) bloquants.push(`Il manque ${titre}.`);
  for (const s of ['A', 'B'])
    if (joueursDe(e, s).length < minParSalle) bloquants.push(`Il faut au moins ${minParSalle} joueurs en salle ${s}.`);
  if (tous.length < min || tous.length > max) noter(niveau.nombre, `Il faut ${min} à ${max} joueurs (${tous.length} inscrits).`);
  if (tous.length % 2) noter(niveau.parite, `Nombre de joueurs impair (${tous.length}).`);
  const seuls = Object.keys(ROLES).filter((r) => !ROLES[r].equipe && tous.filter((j) => j.role === r).length === 1);
  if (seuls.length) noter(niveau.paires, "Un rôle spécial n'a pas son double dans l'autre couleur.");
  return { bloquants, avertissements };
}

export function nommerChef(e, { id, salle }) {
  exiger(['inscription', 'manche', 'echange'].includes(e.phase), 'Le chef ne peut plus changer.');
  if (e.phase === 'inscription') enInscription(e, salle);
  exiger(!e.salles[salle].choix, "L'échange est déjà validé.");
  exiger(!e.salles[salle].action, "Attendez la fin de l'action en cours.");
  exiger(e.joueurs?.[id]?.salle === salle, "Ce joueur n'est pas dans cette salle.");
  e.salles[salle].chef = id;
}

export function sePreparer(e, { salle, pret, maintenant }) {
  exiger(e.phase === 'inscription', 'La partie a déjà commencé.');
  const s = e.salles[salle];
  if (!pret) { delete s.pret; return; }
  exiger(s.chef, "Désignez d'abord votre chef.");
  if (e.salles[autre(salle)].pret) {
    const { bloquants } = controler(e);
    exiger(!bloquants.length, bloquants.join(' '));
  }
  s.pret = true;
  if (e.salles[autre(salle)].pret) demarrerManche(e, 1, maintenant);
}

// ---------- Manches ----------
export const dureeManche = (e, n) => REGLES.manches[mode(e)][n - 1];

function demarrerManche(e, n, maintenant) {
  e.phase = 'manche';
  e.manche = n;
  e.fin = maintenant + dureeManche(e, n) * 1000;
  for (const s of ['A', 'B']) for (const k of ['pret', 'choix', 'arrive', 'bilan']) delete e.salles[s][k];
}

/** Les deux téléphones l'appellent : le second appel ne fait rien. */
export function finirManche(e, { manche, maintenant }) {
  if (e.phase !== 'manche' || e.manche !== manche || maintenant < e.fin) return;
  e.phase = 'echange';
  e.fin = maintenant + REGLES.echange.duree * 1000;
}

// ---------- Échanges ----------
export const echangeables = (e, salle) => joueursDe(e, salle).filter((j) => j.id !== e.salles[salle].chef);

export function choisirEchange(e, { id, salle, maintenant }) {
  exiger(e.phase === 'echange', "Ce n'est pas le moment de l'échange.");
  exiger(!e.salles[salle].choix, "L'échange est déjà validé.");
  exiger(!(maintenant >= e.fin), 'Temps écoulé : le joueur est tiré au sort.');
  exiger(!e.salles[salle].action, "Attendez la fin de l'action en cours.");
  exiger(e.joueurs?.[id]?.salle === salle, "Ce joueur n'est pas dans cette salle.");
  exiger(e.salles[salle].chef !== id, 'Le chef ne peut pas être échangé.');
  e.salles[salle].choix = id;
  reveler(e);
}

/** Temps écoulé : un joueur est tiré au sort, hors chef actuel, dans chaque salle qui n'a rien validé.
    Les deux téléphones l'appellent : le second appel ne fait rien. */
export function finirEchange(e, { manche, maintenant, hasard = Math.random }) {
  if (e.phase !== 'echange' || e.manche !== manche || !(maintenant >= e.fin)) return;
  if (e.salles.A.action || e.salles.B.action) return; // une DESTITUTION en cours peut encore changer le chef
  const tires = {};
  for (const s of ['A', 'B']) {
    if (e.salles[s].choix) continue;
    const possibles = echangeables(e, s);
    e.salles[s].choix = possibles[Math.floor(hasard() * possibles.length)].id;
    tires[s] = true;
  }
  reveler(e);
  if (Object.keys(tires).length) e.echanges['m' + manche].tires = tires;
}

/** Dès que les deux choix sont faits, les joueurs changent de salle. */
function reveler(e) {
  const a = e.salles.A.choix, b = e.salles.B.choix;
  if (!a || !b) return;
  for (const [j, vers] of [[a, 'B'], [b, 'A']]) {
    e.joueurs[j].salle = vers;
    e.joueurs[j].aBouge = true; // servira à DESTITUTION en manche 3
  }
  e.echanges ||= {};
  e.echanges['m' + e.manche] = { A: a, B: b };
  delete e.fin;
  e.phase = 'deplacement';
}

export function confirmerArrivee(e, { salle, manche, maintenant }) {
  if (e.phase !== 'deplacement' || e.manche !== manche) return;
  e.salles[salle].arrive = true;
  if (!e.salles[autre(salle)].arrive) return;
  if (e.manche < 3) demarrerManche(e, e.manche + 1, maintenant);
  else rendreVerdict(e, maintenant);
}

// ---------- Verdict ----------
function conclure(e, gagnant, raison, plus = {}) {
  e.phase = 'verdict';
  e.verdict = { ...e.verdict, gagnant, raison, ...plus };
}

function rendreVerdict(e, maintenant) {
  const tous = listeJoueurs(e);
  const diplomate = tous.find((j) => j.role === 'diplomate'), tueur = tous.find((j) => j.role === 'tueur');
  const salle = joueursDe(e, diplomate.salle);
  const verts = salle.filter((j) => j.equipe === 'vert').length, violets = salle.length - verts;
  e.verdict = { salle: diplomate.salle, diplomate: diplomate.id, verts, violets };
  if (verts !== violets) return conclure(e, verts > violets ? 'vert' : 'violet', 'majorite');
  // Il désigne depuis le téléphone de la salle où il se trouve.
  e.verdict.salleTueur = tueur.salle;
  e.phase = 'designation';
  e.fin = maintenant + REGLES.egalite.dureeReflexion * 1000;
}

export function designer(e, { id, salle }) {
  exiger(e.phase === 'designation' && e.verdict.salleTueur === salle, 'Seul le Tueur à gages désigne le Diplomate.');
  exiger(e.joueurs?.[id]?.salle === e.verdict.salle, "Ce joueur n'est pas dans la bonne salle.");
  delete e.fin;
  conclure(e, id === e.verdict.diplomate ? 'violet' : 'vert', 'designation', { designe: id });
}

/** Temps écoulé : le Tueur à gages n'a pas trouvé. */
export function finirDesignation(e, { maintenant }) {
  if (e.phase !== 'designation' || maintenant < e.fin) return;
  delete e.fin;
  conclure(e, 'vert', 'tempsEcoule');
}
