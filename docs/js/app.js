import { REGLES, ROLES, EQUIPES } from './config.js';
import * as R from './regles.js';
import * as sync from './sync.js';

const $ = (id) => document.getElementById(id);
const h = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const memoire = {
  lire(k) { try { return JSON.parse(localStorage.getItem('targets.' + k)); } catch { return null; } },
  ecrire(k, v) { try { v === null ? localStorage.removeItem('targets.' + k) : localStorage.setItem('targets.' + k, JSON.stringify(v)); } catch { /* navigation privée */ } },
};
const alea = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => n.toString(16).padStart(2, '0')).join('');
const tel = memoire.lire('tel') || alea();
memoire.ecrire('tel', tel);

let place = memoire.lire('place'); // { code, salle } : permet de reprendre après un rechargement
let etat, pres = {}, arrets = [], calque = null, occupe = false;

// ---------- Messages et actions ----------
let minuterie;
function dire(texte) {
  $('message').textContent = texte; $('message').hidden = false;
  clearTimeout(minuterie); minuterie = setTimeout(() => { $('message').hidden = true; }, 5000);
}
async function tenter(f) {
  if (occupe) return false;
  occupe = true;
  try { await f(); return true; } catch (x) {
    if (!(x instanceof R.Refus)) console.error(x);
    dire(x instanceof R.Refus ? x.message : 'Une erreur est survenue. Réessayez.');
    return false;
  } finally { occupe = false; }
}
const agir = (action) => tenter(() => sync.agir(place.code, (e) => {
  if (e.salles[place.salle].tel !== tel) throw new R.Refus('Un autre téléphone gère cette salle.');
  action(e);
}));

// ---------- Écran allumé ----------
let verrou, demande = false;
async function garderAllume() {
  if (!place || verrou || demande || document.hidden || !navigator.wakeLock) return;
  demande = true;
  try { verrou = await navigator.wakeLock.request('screen'); verrou.addEventListener('release', () => { verrou = null; }); } catch { /* refusé : nouvel essai au prochain appui */ }
  demande = false;
}
document.addEventListener('visibilitychange', garderAllume);
document.addEventListener('pointerdown', garderAllume);

// ---------- Entrer et sortir ----------
function entrer(code, salle) {
  quitterEcoute();
  place = { code, salle }; memoire.ecrire('place', place);
  etat = undefined; dessiner(); garderAllume();
  arrets = [
    sync.suivre(code, (e) => { etat = e; dessiner(); }, () => dire('Accès refusé par Firebase : vérifiez les règles de la base.')),
    sync.presence(code, salle, (p) => { pres = p; majPresence(); }),
  ];
}
function quitterEcoute() { arrets.forEach((f) => f()); arrets = []; pres = {}; }
function sortir() { quitterEcoute(); place = null; etat = undefined; memoire.ecrire('place', null); fermer(); dessiner(); }

async function rejoindre(code) {
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{5}$/.test(code)) throw new R.Refus('Le code comporte 5 lettres ou chiffres.');
  const e = await sync.lire(code);
  if (!e) throw new R.Refus('Aucune partie avec ce code.');
  const connue = ['A', 'B'].find((s) => e.salles[s].tel === tel);
  if (connue) return entrer(code, connue);
  if (e.salles.B.tel) return ouvrir({ type: 'reprise', code });
  await sync.agir(code, (x) => R.prendreSalle(x, { salle: 'B', tel }));
  entrer(code, 'B');
}

// ---------- Écrans ----------
const nomDe = (id) => h(etat.joueurs?.[id]?.nom || '?');
const btn = (action, texte, classe = '', plus = '') => `<button data-a="${action}" class="${classe}" ${plus}>${texte}</button>`;
const emblemes = '<div class="emblemes" aria-hidden="true"><div class="embleme vert"><i></i></div><div class="embleme violet"><i></i></div></div>';
const listeBoutons = (liste, action, choisi) => `<div class="joueurs">${liste.map((j) =>
  btn(action, h(j.nom), choisi === j.id ? 'choisi' : '', `data-id="${j.id}"`)).join('')}</div>`;

const accueil = () => `<h1 style="padding-top:20px">Targets</h1>${emblemes}
  <div class="carte">${btn('creer', 'Lancer une nouvelle partie', 'fort')}
    <label class="interrupteur"><input type="checkbox" id="essai"> <span>Mode essai (manches de ${Math.min(...REGLES.manches.essai)} à ${Math.max(...REGLES.manches.essai)} secondes)</span></label></div>
  <form class="carte" data-f="rejoindre"><h2>Rejoindre</h2><input class="code" type="text" id="code" aria-label="Code d'invitation" placeholder="CODE" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false">
    <button>Devenir la salle B</button></form>`;

const tete = () => `<header class="tete"><span class="salle">SALLE ${place.salle}</span><span class="infos">Code ${h(place.code)}${etat.essai ? ' · ESSAI' : ''}<br><span id="presence" class="pastille"></span></span></header>`;

function joueursSalle() {
  const chef = etat.salles[place.salle].chef;
  return `<ul class="joueurs">${R.joueursDe(etat, place.salle).map((j) => `<li><span class="nom ${j.id === chef ? 'chef' : ''}">${h(j.nom)}</span></li>`).join('')}</ul>`;
}

const ECRANS = {
  inscription() {
    const moi = etat.salles[place.salle], la = R.autre(place.salle), elle = etat.salles[la];
    const liste = R.joueursDe(etat, place.salle);
    const invitation = place.salle === 'A' && !elle.tel
      ? `<section class="carte centre"><h2>Code d'invitation</h2><div class="code grand">${h(place.code)}</div><p>À saisir sur le téléphone de la salle B.</p></section>` : '';
    if (moi.pret) return `${invitation}<section class="carte centre"><h2>Salle ${place.salle} prête</h2><p>${elle.tel ? `En attente de la salle ${la}…` : "En attente du second téléphone…"}</p></section>${joueursSalle()}
      <div class="pousse">${btn('annulerPret', 'Annuler « prêt »', 'discret')}</div>`;
    const { bloquants, avertissements } = R.controler(etat);
    const notes = elle.pret ? [...bloquants, ...avertissements] : [];
    return `${invitation}<section class="carte"><h2>Joueurs (${liste.length})</h2>
      <div class="joueurs">${liste.map((j) => btn('fiche', h(j.nom), j.id === moi.chef ? 'chef' : '', `data-id="${j.id}"`)).join('')}${btn('ajouter', '+', 'ajout', 'aria-label="Ajouter un joueur"')}</div>
      ${liste.length ? '' : '<p>Chaque joueur touche « + » et s\'inscrit seul, à l\'abri des regards.</p>'}</section>
      ${notes.length ? `<div class="note">${notes.map((n) => `<p>${h(n)}</p>`).join('')}</div>` : ''}
      <div class="pile pousse"><p class="centre">Salle ${la} : ${!elle.tel ? 'pas encore connectée' : elle.pret ? 'prête' : `${R.joueursDe(etat, la).length} inscrits`}</p>
      ${btn('chef', moi.chef ? 'Changer de chef' : 'Désigner le chef', '', liste.length ? '' : 'disabled')}${btn('pret', 'Salle prête', 'fort', moi.chef ? '' : 'disabled')}${btn('quitter', 'Quitter', 'discret')}</div>`;
  },
  manche: () => `<h2 class="centre">Manche ${etat.manche} / 3</h2><div class="carte"><div class="chrono" id="chrono" role="timer">–:––</div></div>${joueursSalle()}
    <div class="pousse">${btn('chef', 'Changer de chef')}</div>`,
  echange() {
    const moi = etat.salles[place.salle], la = R.autre(place.salle);
    if (moi.choix) return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="carte centre"><h2>Choix validé</h2><p>En attente du chef de la salle ${la}…</p><p>Les deux noms seront révélés ensemble.</p></section>`;
    return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="carte"><p class="centre"><strong>${nomDe(moi.chef)}</strong>, chef, choisit qui part en salle ${la}.</p>
      ${listeBoutons(R.echangeables(etat, place.salle), 'envoyer')}</section>
      ${etat.salles[la].choix ? `<p class="centre">La salle ${la} a déjà validé.</p>` : ''}<div class="pousse">${btn('chef', 'Changer de chef')}</div>`;
  },
  deplacement() {
    const { A, B } = etat.echanges['m' + etat.manche], arrive = place.salle === 'A' ? B : A;
    return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="mouvement"><div><strong>${nomDe(A)}</strong>part en salle B</div><div><strong>${nomDe(B)}</strong>part en salle A</div></section>
      <div class="pile pousse">${etat.salles[place.salle].arrive ? `<p class="centre">En attente de la salle ${R.autre(place.salle)}…</p>`
        : `<p class="centre">${etat.manche < 3 ? `La manche ${etat.manche + 1} démarre` : 'Le verdict tombe'} quand les deux salles ont confirmé.</p>${btn('arrive', `${nomDe(arrive)} est arrivé·e`, 'fort')}`}</div>`;
  },
  designation() {
    const mien = etat.verdict.salleTueur === place.salle;
    const temps = etat.fin ? '<div class="chrono" id="chrono" role="timer"></div>' : '';
    return `<h2 class="centre">Égalité</h2><section class="carte"><p class="centre">Le <strong>Tueur à gages</strong>, seul et sans concertation, désigne le Diplomate.</p>${temps}
      ${mien ? listeBoutons(R.joueursDe(etat, etat.verdict.salle), 'designer') : `<p class="centre">En attente de la salle ${R.autre(place.salle)}…</p>`}</section>`;
  },
  indecis: () => `<h2 class="centre">Égalité</h2><div class="note"><p><strong>Règle pas encore décidée.</strong></p><p>Le Tueur à gages n'est pas dans la salle du Diplomate. Mettez-vous d'accord, puis indiquez l'équipe gagnante.</p></div>
    <div class="pile pousse">${btn('trancher', 'Les verts gagnent', 'vert', 'data-id="vert"')}${btn('trancher', 'Les violets gagnent', 'violet', 'data-id="violet"')}</div>`,
  verdict() {
    const v = etat.verdict, raisons = {
      majorite: `Majorité ${v.gagnant === 'vert' ? 'verte' : 'violette'} dans la salle du Diplomate.`,
      designation: `Égalité. Le Tueur à gages a désigné ${v.designe ? nomDe(v.designe) : ''} : ${v.gagnant === 'violet' ? "c'était le Diplomate." : "ce n'était pas le Diplomate."}`,
      tueurAbsent: "Égalité, avec le Tueur à gages dans l'autre salle.",
      tranche: 'Égalité tranchée par les joueurs.',
    };
    return `<div class="embleme ${v.gagnant}" style="height:230px" aria-hidden="true"><i></i></div><h2 class="centre" style="font-size:36px">L'équipe ${EQUIPES[v.gagnant].nom} gagne</h2>
      <section class="carte centre"><p>${raisons[v.raison]}</p><p>Diplomate : <strong>${nomDe(v.diplomate)}</strong>, salle ${v.salle}</p><div class="scores"><div class="vert"><b>${v.verts}</b>verts</div><div class="violet"><b>${v.violets}</b>violets</div></div></section>
      <div class="pousse">${btn('sortir', "Retour à l'accueil", 'fort')}</div>`;
  },
};

let dernier = '';
function dessiner() {
  let html;
  if (!sync.configure) html = '<h1>Targets</h1><div class="note"><p>Firebase n\'est pas encore configuré. Suivez LISEZMOI.md, puis remplissez <strong>js/firebase-config.js</strong>.</p></div>';
  else if (!place) html = accueil();
  else if (etat === undefined) html = `<p class="attente">Reprise de la partie…</p>${btn('sortir', "Retour à l'accueil", 'discret')}`;
  else if (etat === null) html = `<p class="attente">Cette partie n'existe plus.</p>${btn('sortir', "Retour à l'accueil", 'fort')}`;
  else if (etat.salles[place.salle].tel !== tel) html = `<p class="attente">Un autre téléphone gère maintenant la salle ${place.salle}.</p>${btn('sortir', "Retour à l'accueil", 'fort')}`;
  else html = tete() + ECRANS[etat.phase]();
  if (html !== dernier) { $('ecran').innerHTML = html; dernier = html; }
  // Un choix resté ouvert n'a plus de sens si la phase a changé.
  if (calque?.phase && calque.phase !== etat?.phase) fermer(); else if (calque?.type === 'chef') dessinerCalque();
  majPresence(); battre();
}
function majPresence() {
  const p = $('presence'); if (!p || !etat) return;
  const la = R.autre(place.salle), ok = !!pres[la];
  p.className = 'pastille' + (ok ? ' ok' : '');
  p.textContent = `Salle ${la} ${ok ? 'connectée' : etat.salles[la].tel ? 'hors ligne' : 'absente'}`;
}

// ---------- Fenêtres (inscription, choix, confirmations) ----------
function ouvrir(c) { calque = { ...c, phase: place && etat ? etat.phase : null }; dessinerCalque(); }
function fermer() { calque = null; $('calque').hidden = true; $('calque').innerHTML = ''; dernierCalque = ''; }
let dernierCalque = '';
function dessinerCalque() {
  const c = calque, annuler = btn('fermer', 'Annuler', 'discret');
  const vues = {
    nom: () => `<form data-f="nom" class="pile"><h2>Ton prénom</h2><input type="text" id="nom" aria-label="Prénom" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false"><button class="fort">Suivant</button></form><div class="pousse">${annuler}</div>`,
    role: () => `<h2>${h(c.nom)}, ton rôle</h2><p>Garde l'écran pour toi.</p><div class="pile">${Object.entries(ROLES).map(([id, r]) => btn('role', h(r.nom), '', `data-id="${id}"`)).join('')}</div>${annuler}`,
    equipe: () => `<h2>${h(c.nom)}, ton équipe</h2><div class="pile">${Object.entries(EQUIPES).filter(([id]) => !ROLES[c.role].equipe || ROLES[c.role].equipe === id).map(([id, q]) => btn('equipe', h(q.nom), id, `data-id="${id}"`)).join('')}</div><div class="pousse">${annuler}</div>`,
    recap: () => `<h2>Vérifie ta carte</h2><div class="carte centre"><p>${h(c.nom)}</p><h2>${h(ROLES[c.role].nom)}</h2><p>Équipe ${EQUIPES[c.equipe].nom.toLowerCase()}</p></div><div class="pile pousse">${btn('inscrire', 'Enregistrer et cacher', 'fort')}${btn('ajouter', 'Recommencer')}${annuler}</div>`,
    fiche: () => `<h2>${nomDe(c.id)}</h2><p>En cas d'erreur, retire ce joueur puis inscris-le de nouveau.</p><div class="pile pousse">${btn('retirer', 'Retirer de la partie')}${annuler}</div>`,
    chef: () => `<h2>${etat.phase === 'inscription' ? 'Qui est le chef ?' : 'Nouveau chef'}</h2>${etat.phase === 'inscription' ? '' : '<p>Après un vote à la majorité ou une démission.</p>'}${listeBoutons(R.joueursDe(etat, place.salle).filter((j) => j.id !== etat.salles[place.salle].chef), 'nommer')}<div class="pousse">${annuler}</div>`,
    envoyer: () => `<h2>Envoyer ${nomDe(c.id)} en salle ${R.autre(place.salle)} ?</h2><p>Ce choix est définitif.</p><div class="pile pousse">${btn('confirmerEnvoi', 'Valider', 'fort')}${annuler}</div>`,
    designer: () => `<h2>${nomDe(c.id)} est le Diplomate ?</h2><p>Ce choix est définitif et met fin à la partie.</p><div class="pile pousse">${btn('confirmerDesignation', 'Désigner', 'fort')}${annuler}</div>`,
    trancher: () => `<h2>L'équipe ${EQUIPES[c.id].nom.toLowerCase()} gagne ?</h2><div class="pile pousse">${btn('confirmerTranche', 'Confirmer', 'fort')}${annuler}</div>`,
    quitter: () => `<h2>Quitter la partie ?</h2><p>Vous pourrez revenir avec le code ${h(place.code)}.</p><div class="pile pousse">${btn('sortir', 'Quitter', 'fort')}${annuler}</div>`,
    reprise: () => `<h2>Les deux salles sont déjà prises</h2><p>Ce téléphone en remplace un autre ? Choisissez la salle à reprendre.</p><div class="pile">${btn('reprendre', 'Reprendre la salle A', '', 'data-id="A"')}${btn('reprendre', 'Reprendre la salle B', '', 'data-id="B"')}</div><div class="pousse">${annuler}</div>`,
  };
  const html = `<div>${vues[c.type]()}</div>`;
  if (html === dernierCalque) return;
  dernierCalque = html;
  $('calque').innerHTML = html; $('calque').hidden = false; $('calque').scrollTop = 0; $('nom')?.focus();
}

// ---------- Boutons ----------
const fermerSi = async (p) => { if (await p) fermer(); };
const ACTIONS = {
  creer: () => { const essai = $('essai').checked; return tenter(async () => entrer(await sync.creer(() => R.nouvellePartie({ essai, tel, maintenant: Math.round(sync.maintenant()) })), 'A')); },
  reprendre: (salle) => { const { code } = calque; return tenter(async () => { await sync.agir(code, (e) => R.prendreSalle(e, { salle, tel, remplacer: true })); fermer(); entrer(code, salle); }); },
  ajouter: () => ouvrir({ type: 'nom' }),
  role: (role) => ouvrir({ ...calque, type: ROLES[role].equipe ? 'recap' : 'equipe', role, equipe: ROLES[role].equipe }),
  equipe: (equipe) => ouvrir({ ...calque, type: 'recap', equipe }),
  inscrire: () => { const { nom, role, equipe } = calque, id = 'j' + alea(); return fermerSi(agir((e) => R.inscrire(e, { id, nom, role, equipe, salle: place.salle }))); },
  fiche: (id) => ouvrir({ type: 'fiche', id }),
  retirer: () => { const { id } = calque; return fermerSi(agir((e) => R.retirer(e, { id, salle: place.salle }))); },
  chef: () => ouvrir({ type: 'chef' }),
  nommer: (id) => fermerSi(agir((e) => R.nommerChef(e, { id, salle: place.salle }))),
  pret: () => agir((e) => R.sePreparer(e, { salle: place.salle, pret: true, maintenant: sync.maintenant() })),
  annulerPret: () => agir((e) => R.sePreparer(e, { salle: place.salle, pret: false })),
  envoyer: (id) => ouvrir({ type: 'envoyer', id }),
  confirmerEnvoi: () => { const { id } = calque; return fermerSi(agir((e) => R.choisirEchange(e, { id, salle: place.salle }))); },
  arrive: () => { const { manche } = etat; return agir((e) => R.confirmerArrivee(e, { salle: place.salle, manche, maintenant: sync.maintenant() })); },
  designer: (id) => ouvrir({ type: 'designer', id }),
  confirmerDesignation: () => { const { id } = calque; return fermerSi(agir((e) => R.designer(e, { id, salle: place.salle }))); },
  trancher: (id) => ouvrir({ type: 'trancher', id }),
  confirmerTranche: () => { const { id } = calque; return fermerSi(agir((e) => R.trancher(e, { gagnant: id }))); },
  quitter: () => ouvrir({ type: 'quitter' }),
  sortir, fermer,
};
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-a]');
  if (b && !b.disabled) ACTIONS[b.dataset.a](b.dataset.id);
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (ev.target.dataset.f === 'rejoindre') tenter(() => rejoindre($('code').value));
  if (ev.target.dataset.f === 'nom') tenter(async () => ouvrir({ type: 'role', nom: R.verifierNom(etat, $('nom').value) }));
});
document.addEventListener('contextmenu', (ev) => { if (!ev.target.matches('input')) ev.preventDefault(); });

// ---------- Chronomètre ----------
let prochainEssai = 0;
function battre() {
  const c = $('chrono');
  if (!etat?.fin || !sync.heureFiable()) return;
  let reste = Math.max(0, Math.ceil((etat.fin - sync.maintenant()) / 1000));
  if (etat.phase === 'manche') reste = Math.min(reste, R.dureeManche(etat, etat.manche)); // écart de quelques ms entre téléphones
  if (c) {
    c.textContent = `${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}`;
    c.classList.toggle('court', reste <= 10);
  }
  if (etat.phase === 'manche' && sync.maintenant() >= etat.fin && Date.now() > prochainEssai && sync.estConnecte()) {
    prochainEssai = Date.now() + 2000;
    const { manche } = etat;
    sync.agir(place.code, (e) => R.finirManche(e, { manche, maintenant: sync.maintenant() })).catch(() => {});
  }
}
setInterval(battre, 200);

// ---------- Démarrage ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
let premier = true;
if (sync.configure) sync.surConnexion((ok) => {
  if (premier && !ok) { premier = false; setTimeout(() => { $('reseau').hidden = sync.estConnecte(); }, 3000); return; }
  premier = false; $('reseau').hidden = ok;
});
if (place && sync.configure) entrer(place.code, place.salle); else dessiner();
