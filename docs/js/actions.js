// Cartes actions et blocage. Même principe que regles.js : aucune dépendance à l'écran.
import { REGLES, ROLES, CARTES } from './config.js';
import { exiger, autre, joueursDe } from './regles.js';

export const cartesDe = (e, id) => ROLES[e.joueurs[id].role].cartes || [];
const usages = (e, id, carte) => Object.values(e.joueurs[id].usages || {}).filter((u) => u.carte === carte);

/** Ce qu'il reste d'une carte : { reste, raison }. raison explique pourquoi elle est grisée. */
export function etatCarte(e, id, carte) {
  const j = e.joueurs[id], { limite } = CARTES[carte], tous = usages(e, id, carte), joues = tous.filter((u) => !u.bloque);
  const ceci = (n) => joues.filter((u) => u.manche === n).length;
  let reste, epuise = 'Déjà utilisée';
  if (limite.parPartie) reste = limite.parPartie - joues.length;
  else if (limite.parManche) { reste = limite.parManche - ceci(e.manche); epuise = 'Déjà utilisée dans cette manche'; }
  else if (limite.parSalle) {
    reste = Math.min(limite.parSalle - joues.filter((u) => u.salle === j.salle).length, limite.total - joues.length);
    epuise = joues.length < limite.total ? 'Déjà utilisée dans cette salle' : epuise;
  } else {
    const droit = limite.manches[e.manche - 1];
    reste = droit - ceci(e.manche);
    epuise = droit ? 'Déjà utilisée dans cette manche' : `Inutilisable en manche ${e.manche}`;
  }
  if (tous.some((u) => u.bloque && u.manche === e.manche)) return { reste: 0, raison: 'Bloquée jusqu\'à la manche suivante' };
  if (reste <= 0) return { reste: 0, raison: epuise };
  if (carte === 'destitution') {
    if (e.manche === 3 && j.aBouge) return { reste: 0, raison: 'Tu as changé de salle : inutilisable en manche 3' };
    const { chef } = e.salles[j.salle];
    if (chef === id) return { reste, raison: 'Tu es déjà chef' };
    if (interdit(e, id, carte, chef)) return { reste, raison: 'Déjà bloquée contre ce chef' };
  }
  return { reste, raison: null };
}

/** Une carte bloquée ne peut plus viser la même personne jusqu'à la fin de la partie. */
export const interdit = (e, id, carte, cible) => usages(e, id, carte).some((u) => u.bloque && u.cibles?.[cible]);

export function ciblesPossibles(e, id, carte) {
  const s = e.joueurs[id].salle;
  return joueursDe(e, CARTES[carte].autreSalle ? autre(s) : s).filter((j) => j.id !== id && !interdit(e, id, carte, j.id));
}

export function jouer(e, { cle, id, carte, cibles = [], choix, salle, maintenant }) {
  exiger(e.phase === 'manche' && maintenant < e.fin, 'Les actions se jouent pendant les manches.');
  const j = e.joueurs?.[id], c = CARTES[carte];
  exiger(j?.salle === salle, "Ce joueur n'est pas dans cette salle.");
  exiger(c && !c.auto && cartesDe(e, id).includes(carte), "Cette carte n'est pas jouable.");
  exiger(!e.salles[salle].action, "Attendez la fin de l'action en cours.");
  const { raison } = etatCarte(e, id, carte);
  exiger(!raison, raison);
  const possibles = ciblesPossibles(e, id, carte).map((x) => x.id);
  exiger(cibles.length === (c.cibles || 0) && new Set(cibles).size === cibles.length && cibles.every((x) => possibles.includes(x)), 'Choisis une cible valide.');
  exiger(!c.choix || c.choix[choix], 'Choisis ce que tu veux voir.');
  if (carte === 'destitution') cibles = [e.salles[salle].chef];
  const action = { cle, id, carte, cibles, ...(choix && { choix }) };
  if (c.bloquable) e.salles[salle].action = { ...action, fin: maintenant + REGLES.blocage.delai * 1000 };
  else appliquer(e, action, salle);
}

function noter(e, a, salle, bloque) {
  const j = e.joueurs[a.id];
  j.usages ||= {};
  j.usages[a.cle] = { carte: a.carte, manche: e.manche, salle, ...(bloque && { bloque: true }), ...(a.cibles.length && { cibles: Object.fromEntries(a.cibles.map((c) => [c, true])) }) };
}
function resultat(e, a, pour, contenu) {
  const j = e.joueurs[pour];
  j.resultats ||= {};
  j.resultats[a.cle] = { carte: a.carte, manche: e.manche, ordre: Object.keys(j.resultats).length, ...contenu };
}
/** Couleur montrée à l'autre joueur. L'Agent double montre NEUTRE la première fois, puis sa vraie couleur. */
function couleurMontree(e, cible, a) {
  if (CARTES[a.carte].neutre && cartesDe(e, cible).includes('neutre') && etatCarte(e, cible, 'neutre').reste) {
    noter(e, { cle: a.cle, id: cible, carte: 'neutre', cibles: [] }, e.joueurs[cible].salle);
    return 'neutre';
  }
  return e.joueurs[cible].equipe;
}

function appliquer(e, a, salle) {
  noter(e, a, salle);
  const [x, y] = a.cibles;
  if (a.carte === 'information' || a.carte === 'interference' || (a.carte === 'hack' && a.choix === 'couleur'))
    resultat(e, a, a.id, { sur: x, couleur: couleurMontree(e, x, a) });
  else if (a.carte === 'hack') resultat(e, a, a.id, { sur: x, role: e.joueurs[x].role });
  else if (a.carte === 'showus') {
    const vus = [couleurMontree(e, x, a), couleurMontree(e, y, a)];
    resultat(e, a, x, { sur: y, couleur: vus[1] });
    resultat(e, a, y, { sur: x, couleur: vus[0] });
  } else if (a.carte === 'destitution') e.salles[salle].chef = a.id;
  else if (a.carte === 'statistique') {
    const tous = joueursDe(e, salle), verts = tous.filter((j) => j.equipe === 'vert').length;
    resultat(e, a, a.id, { verts, violets: tous.length - verts });
  }
}
function clore(e, salle, a, bloqueur) {
  delete e.salles[salle].action;
  e.salles[salle].bilan = { id: a.id, carte: a.carte, cibles: a.cibles, ...(bloqueur && { bloqueur }) };
}

/** Appui sur BLOQUER : le compte à rebours s'arrête, le Gros bras touche son prénom. */
export function demanderBlocage(e, { cle, salle, maintenant }) {
  const a = e.salles[salle].action;
  exiger(a?.cle === cle, 'Trop tard : l\'action est déjà appliquée.');
  if (a.attente) return;
  a.attente = true;
  a.fin = maintenant + REGLES.blocage.delaiNom * 1000;
}

export function bloquer(e, { cle, salle, id }) {
  const a = e.salles[salle].action;
  exiger(a?.cle === cle, 'Trop tard : l\'action est déjà appliquée.');
  // Même message dans tous les cas, pour ne rien révéler.
  exiger(a.attente && e.joueurs?.[id]?.salle === salle && id !== a.id && cartesDe(e, id).includes('blocage') && etatCarte(e, id, 'blocage').reste,
    'Ce joueur ne peut pas bloquer.');
  noter(e, { cle, id, carte: 'blocage', cibles: [] }, salle);
  noter(e, a, salle, true);
  clore(e, salle, a, id);
}

/** Fin du compte à rebours sans blocage. Un second appel ne fait rien. */
export function resoudre(e, { cle, salle, maintenant }) {
  const a = e.salles[salle].action;
  if (a?.cle !== cle || maintenant < a.fin) return;
  appliquer(e, a, salle);
  clore(e, salle, a);
}
