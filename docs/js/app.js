import { REGLES, ROLES, EQUIPES, CARTES } from './config.js';
import * as R from './regles.js';
import * as A from './actions.js';
import * as sync from './sync.js';
import * as fx from './effets.js';

const $ = (id) => document.getElementById(id);
const h = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const memoire = {
  lire(k) { try { return JSON.parse(localStorage.getItem('targets.' + k)); } catch { return null; } },
  ecrire(k, v) { try { v === null ? localStorage.removeItem('targets.' + k) : localStorage.setItem('targets.' + k, JSON.stringify(v)); } catch { /* navigation privée */ } },
};
const alea = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => n.toString(16).padStart(2, '0')).join('');
const tel = memoire.lire('tel') || alea();
memoire.ecrire('tel', tel);

// Lien « …/?nouvelle » : sort de la partie en mémoire et revient à l'accueil.
if (new URLSearchParams(location.search).has('nouvelle')) { memoire.ecrire('place', null); history.replaceState(null, '', location.pathname); }
let place = memoire.lire('place'); // { code, salle } : permet de reprendre après un rechargement
let etat, pres = {}, arrets = [], calque = null, occupe = false;

// ---------- Messages et actions ----------
let minuterie;
function dire(texte, alerte = true) {
  if (alerte) fx.son('refus');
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
    sync.suivre(code, (e) => { const avant = etat; etat = e; dessiner(); reagir(avant, e); }, () => dire('Accès refusé par Firebase : vérifiez les règles de la base.')),
    sync.presence(code, salle, (p) => { pres = p; majPresence(); }),
  ];
}
function quitterEcoute() { fx.cacherEclat(); arrets.forEach((f) => f()); arrets = []; pres = {}; }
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
const viseur = '<svg class="viseur" viewBox="0 0 200 200" aria-hidden="true"><g fill="none" stroke="currentColor"><circle cx="100" cy="100" r="78" stroke-width="5"/><circle cx="100" cy="100" r="66" stroke-width="2"/><circle cx="100" cy="100" r="34" stroke-width="7" stroke-dasharray="44 9.4"/><path d="M100 0V66M100 134V200M0 100H66M134 100H200" stroke-width="5"/></g><circle cx="100" cy="100" r="7" fill="currentColor"/></svg>';
const heros = `<div class="heros"><div class="camp vert"><i></i></div><div class="camp violet"><i></i></div>${viseur}<h1>Targets</h1></div>`;
/** Cadran : l'arc se vide avec le temps. */
const cadran = () => `<div class="cadran"><svg viewBox="0 0 300 300" aria-hidden="true"><defs><linearGradient id="deg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7BD283"/><stop offset=".5" stop-color="#B9C2CF"/><stop offset="1" stop-color="#E23BB4"/></linearGradient></defs>
  <circle class="graduation" cx="150" cy="150" r="142"/><circle class="piste" cx="150" cy="150" r="124"/><circle class="arc" cx="150" cy="150" r="124" pathLength="100"/></svg><div class="chrono" id="chrono" role="timer">–:––</div></div>`;
const listeBoutons = (liste, action, choisi) => `<div class="joueurs">${liste.map((j) =>
  btn(action, h(j.nom), choisi === j.id ? 'choisi' : '', `data-id="${j.id}"`)).join('')}</div>`;

const accueil = () => `${heros}
  <div class="carte">${btn('creer', 'Lancer une nouvelle partie', 'fort')}
    <label class="interrupteur"><input type="checkbox" id="essai"> <span>Mode essai (manches de ${Math.min(...REGLES.manches.essai)} à ${Math.max(...REGLES.manches.essai)} secondes)</span></label></div>
  <form class="carte" data-f="rejoindre"><h2>Rejoindre</h2><input class="code" type="text" id="code" aria-label="Code d'invitation" placeholder="CODE" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false">
    <button>Devenir la salle B</button></form>`;

const tete = () => `<header class="tete"><span class="salle">SALLE ${place.salle}</span><span class="infos">Code ${h(place.code)}${etat.essai ? ' · ESSAI' : ''}<br><span id="presence" class="pastille"></span></span><button data-a="son" class="son ${['', 'sansmusique', 'muet'][fx.modeSon()]}" aria-label="${['Couper la musique', 'Couper tous les sons', 'Activer musique et sons'][fx.modeSon()]}"></button></header>`;

function joueursSalle() {
  const chef = etat.salles[place.salle].chef;
  const liste = R.joueursDe(etat, place.salle);
  if (etat.phase === 'inscription') return `<ul class="joueurs">${liste.map((j) => `<li><span class="nom ${j.id === chef ? 'chef' : ''}">${h(j.nom)}</span></li>`).join('')}</ul>`;
  return `<div class="joueurs">${liste.map((j) => `<button data-long="${j.id}" class="${j.id === chef ? 'chef' : ''}">${h(j.nom)}</button>`).join('')}</div><p class="centre aide">Maintiens ton prénom pour ouvrir ton profil.</p>`;
}

const liste2 = (ids) => ids.map(nomDe).join(' et ');
/** Phrase publique sur une action annoncée. */
function phrase(a) {
  const sur = a.carte === 'destitution' ? 'pour devenir chef' : `sur ${liste2(a.cibles || [])}`;
  return `<strong>${nomDe(a.id)}</strong> utilise <strong>${CARTES[a.carte].nom.toUpperCase()}</strong> ${sur}`;
}
function bilan() {
  const b = etat.salles[place.salle].bilan;
  if (!b) return '';
  const suite = b.bloqueur ? `<strong>Bloqué par ${nomDe(b.bloqueur)}.</strong>`
    : b.carte === 'destitution' ? `<strong>${nomDe(b.id)} est chef.</strong>`
    : b.carte === 'showus' ? `Résultats dans les profils de ${liste2(b.cibles)}.` : `Résultat dans le profil de ${nomDe(b.id)}.`;
  return `<div class="note bilan"><p>${phrase(b)}.</p><p>${suite}</p></div>`;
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
  manche: () => `<h2 class="centre">Manche ${etat.manche} / 3</h2>${cadran()}${bilan()}${joueursSalle()}
    <div class="pousse">${btn('chef', 'Changer de chef')}</div>`,
  echange() {
    const moi = etat.salles[place.salle], la = R.autre(place.salle);
    if (moi.choix) return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="carte centre"><h2>Choix validé</h2><p>En attente du chef de la salle ${la}…</p><p>Les deux noms seront révélés ensemble.</p>${etat.fin ? `<div class="mini">${cadran()}</div>` : ''}</section>`;
    return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="carte"><p class="centre"><strong>${nomDe(moi.chef)}</strong>, chef, choisit qui part en salle ${la}.</p>
      ${etat.fin ? `<div class="mini">${cadran()}</div><p class="centre petit">Sans choix validé à temps, un joueur est tiré au sort.</p>` : ''}
      ${listeBoutons(R.echangeables(etat, place.salle), 'envoyer')}</section>
      ${etat.salles[la].choix ? `<p class="centre">La salle ${la} a déjà validé.</p>` : ''}<div class="pile pousse">${btn('profils', 'Ouvrir un profil')}${btn('chef', 'Changer de chef')}</div>`;
  },
  deplacement() {
    const { A, B, tires } = etat.echanges['m' + etat.manche], sort = (s) => (tires?.[s] ? '<br>tiré·e au sort' : ''), arrive = place.salle === 'A' ? B : A;
    return `<h2 class="centre">Échange ${etat.manche} / 3</h2><section class="mouvement"><div class="versB"><strong>${nomDe(A)}</strong>part en salle B${sort('A')}</div><div class="versA"><strong>${nomDe(B)}</strong>part en salle A${sort('B')}</div></section>
      <div class="pile pousse">${etat.salles[place.salle].arrive ? `<p class="centre">En attente de la salle ${R.autre(place.salle)}…</p>`
        : `<p class="centre">${etat.manche < 3 ? `La manche ${etat.manche + 1} démarre` : 'Le verdict tombe'} quand les deux salles ont confirmé.</p>${btn('arrive', `${nomDe(arrive)} est arrivé·e`, 'fort')}`}</div>`;
  },
  designation() {
    const mien = etat.verdict.salleTueur === place.salle;
    return `<h2 class="centre">Égalité</h2><section class="carte"><p class="centre">Le <strong>Tueur à gages</strong>, seul et sans concertation, désigne le Diplomate. S'il a raison, les violets gagnent. Sinon, les verts.</p>${cadran()}
      ${mien ? listeBoutons(R.joueursDe(etat, etat.verdict.salle), 'designer') : `<p class="centre">En attente de la salle ${R.autre(place.salle)}…</p>`}</section>`;
  },
  verdict() {
    const v = etat.verdict, raisons = {
      majorite: `Majorité ${v.gagnant === 'vert' ? 'verte' : 'violette'} dans la salle du Diplomate.`,
      designation: `Égalité. Le Tueur à gages a désigné ${v.designe ? nomDe(v.designe) : ''} : ${v.gagnant === 'violet' ? "c'était le Diplomate." : "ce n'était pas le Diplomate."}`,
      tempsEcoule: "Égalité. Le Tueur à gages n'a désigné personne à temps.",
    };
    return `<div class="embleme ${v.gagnant}" aria-hidden="true"><i></i></div><h2 class="centre vainqueur">L'équipe ${EQUIPES[v.gagnant].nom} gagne</h2>
      <section class="carte centre"><p>${raisons[v.raison]}</p><p>Diplomate : <strong>${nomDe(v.diplomate)}</strong>, salle ${v.salle}</p><div class="scores"><div class="vert"><b>${v.verts}</b>verts</div><div class="violet"><b>${v.violets}</b>violets</div></div></section>
      <div class="pousse">${btn('sortir', "Retour à l'accueil", 'fort')}</div>`;
  },
};

let dernier = '', ecranVu = '';
function dessiner() {
  let html;
  if (!sync.configure) html = '<h1>Targets</h1><div class="note"><p>Firebase n\'est pas encore configuré. Suivez LISEZMOI.md, puis remplissez <strong>js/firebase-config.js</strong>.</p></div>';
  else if (!place) html = accueil();
  else if (etat === undefined) html = `<p class="attente">Reprise de la partie…</p>${btn('sortir', "Retour à l'accueil", 'discret')}`;
  else if (etat === null) html = `<p class="attente">Cette partie n'existe plus.</p>${btn('sortir', "Retour à l'accueil", 'fort')}`;
  else if (etat.salles[place.salle].tel !== tel) html = `<p class="attente">Un autre téléphone gère maintenant la salle ${place.salle}.</p>${btn('sortir', "Retour à l'accueil", 'fort')}`;
  else html = tete() + ECRANS[etat.phase]()
    + (etat.phase === 'verdict' || (etat.phase === 'inscription' && !etat.salles[place.salle].pret) ? '' : btn('quitter', 'Quitter la partie', 'discret'));
  if (html !== dernier) {
    const cle = !place ? 'accueil' : etat?.phase ? `${etat.phase}${etat.manche}${!!etat.salles[place.salle].choix}${!!etat.salles[place.salle].pret}` : 'attente';
    $('ecran').innerHTML = html; dernier = html;
    if (cle !== ecranVu) { ecranVu = cle; $('ecran').classList.remove('entree'); void $('ecran').offsetWidth; $('ecran').classList.add('entree'); } else $('ecran').classList.remove('entree');
    document.body.dataset.phase = !place ? 'accueil' : etat?.phase || 'attente';
    document.body.dataset.gagnant = etat?.verdict?.gagnant || '';
  }
  // Un choix resté ouvert n'a plus de sens si la phase a changé.
  if (calque?.phase && (calque.phase !== etat?.phase || (calque.id && etat.joueurs?.[calque.id]?.salle !== place.salle && VIVANTS.includes(calque.type)))) fermer();
  else if (VIVANTS.includes(calque?.type)) dessinerCalque();
  dessinerAnnonce(); majPresence(); battre();
}
/** Compare l'ancien et le nouvel état : sons et transitions. Les actions silencieuses n'ont volontairement aucun effet. */
function reagir(avant, e) {
  if (!avant?.salles || !e?.salles || !place || e.salles[place.salle].tel !== tel) return;
  fx.preparerNoms(R.listeJoueurs(e).map((j) => j.nom));
  const S = place.salle, a0 = avant.salles[S], a1 = e.salles[S];
  if (avant.phase !== e.phase) {
    if (e.phase === 'manche') {
      const m = R.dureeManche(e, e.manche);
      fx.son('debut'); fx.dire([`manche${e.manche}`], 0.5);
      fx.eclat(`<h2><small>Manche</small>${e.manche}</h2><p>${m >= 60 ? `${m / 60} minute${m > 60 ? 's' : ''}` : `${m} secondes`}</p>`, 'manche', 2);
    } else if (e.phase === 'echange') {
      fx.son('fin'); fx.dire(['finManche'], 1.2);
      fx.eclat('<h2>Temps écoulé</h2>', 'temps', 1.7);
    } else if (e.phase === 'deplacement') { fx.son('passage'); fx.son('decompte', 0.55); const x = e.echanges['m' + e.manche]; fx.dire([...(x.tires ? ['sort'] : []), { avant: 'versB', nom: nomBrut(x.A), sinon: 'ecran' }, { avant: 'versA', nom: nomBrut(x.B), sinon: 'ecran' }], 0.9); }
    else if (e.phase === 'designation') { fx.son('suspense'); fx.dire(['egalite'], 0.6); fx.eclat('<h2>Égalité</h2>', 'temps', 1.7); }
    else if (e.phase === 'verdict') fx.eclatVerdict(e.verdict.gagnant, EQUIPES[e.verdict.gagnant].nom);
  } else {
    if (R.joueursDe(e, S).length > R.joueursDe(avant, S).length) fx.son('inscrit');
    if ((!a0.pret && a1.pret) || (!a0.choix && a1.choix) || (!avant.salles[R.autre(S)].tel && e.salles[R.autre(S)].tel)) fx.son('valide');
  }
  if (a1.action && a0.action?.cle !== a1.action.cle) {
    const { carte, id, cibles = [] } = a1.action;
    // Même son et même phrase pour toutes les cartes : à l'oreille, rien ne trahit le rôle.
    fx.son('annonce');
    fx.dire(['action', { avant: 'par', nom: nomBrut(id), sinon: 'ecran' }, ...(carte === 'destitution' ? [] : cibles.map((c, i) => ({ avant: i ? 'et' : 'cible', nom: nomBrut(c), sinon: 'ecran' })))], 0.5);
  }
  if (a0.action && !a1.action && a1.bilan) {
    const { bloqueur, carte, id } = a1.bilan;
    if (bloqueur) { fx.son('bloque'); fx.dire([{ avant: 'bloqueePar', nom: nomBrut(bloqueur), sinon: 'bloquee' }], 0.5); fx.eclat(`${imageCarte('blocage')}<h2>Bloqué !</h2>`, 'tampon', 1.6); }
    else if (carte === 'destitution') { fx.son('chef'); fx.dire([{ avant: 'chef', nom: nomBrut(id), sinon: 'chefDesigne' }], 0.4); fx.eclat(`${imageCarte('destitution')}<h2>Nouveau chef</h2>`, 'tampon', 1.6); }
    else fx.son('valide');
  } else if (a1.chef && a0.chef !== a1.chef && avant.phase === e.phase) fx.son('chef');
}
const nomBrut = (id) => etat.joueurs?.[id]?.nom || '';

function majPresence() {
  const p = $('presence'); if (!p || !etat) return;
  const la = R.autre(place.salle), ok = !!pres[la];
  p.className = 'pastille' + (ok ? ' ok' : '');
  p.textContent = `Salle ${la} ${ok ? 'connectée' : etat.salles[la].tel ? 'hors ligne' : 'absente'}`;
}

// ---------- Profil ----------
const VIVANTS = ['chef', 'profil', 'jouer', 'profils']; // se redessinent quand la partie change
const imageCarte = (c) => `<img src="img/cartes/${c}.svg" alt="" draggable="false">`;

function vueProfil() {
  const { id } = calque, cartes = A.cartesDe(etat, id), enManche = etat.phase === 'manche';
  const res = Object.entries(etat.joueurs[id].resultats || {}).sort((x, y) => y[1].ordre - x[1].ordre);
  return `<header class="profil"><p>Profil de</p><h2>${nomDe(id)}</h2></header>
    ${cartes.length ? `<div class="cartes ${cartes.length === 1 ? 'seule' : ''}">${cartes.map((c) => {
      const { reste, raison } = A.etatCarte(etat, id, c), k = CARTES[c], jouable = enManche && !raison && !k.auto;
      return `<article class="${reste ? '' : 'epuisee'}">${imageCarte(c)}<h3>${h(k.nom)}</h3><p class="reste">${reste ? `Reste ${reste}` : raison.startsWith('Bloquée') ? 'Bloquée' : 'Épuisée'}</p><p class="note petit">${h(k.effet)}</p>
        ${raison ? `<p class="petit">${h(raison)}</p>` : ''}${k.auto ? '' : btn('carte', 'Utiliser', 'fort', `data-id="${c}" ${jouable ? '' : 'disabled'}`)}</article>`;
    }).join('')}</div>` : '<p class="centre">Aucune carte action.</p>'}
    ${res.length ? `<h2>Résultats secrets</h2><p>Cache l'écran, puis maintiens pour voir.</p>${res.map(([cle, x]) =>
      `<button class="secret" data-secret="${cle}"><span>${CARTES[x.carte].nom} · manche ${x.manche}${x.sur ? ` · ${nomDe(x.sur)}` : ''}</span><b>Maintenir</b></button>`).join('')}` : ''}
    <div class="pousse">${btn('fermer', 'Fermer', 'discret')}</div>`;
}
function vueJouer() {
  const { id, carte, cibles, choix } = calque, k = CARTES[carte];
  const possibles = A.ciblesPossibles(etat, id, carte), pret = cibles.length === (k.cibles || 0) && (!k.choix || choix);
  return `<div class="jouer">${imageCarte(carte)}<div><h2>${h(k.nom)}</h2><p>${h(k.effet)}</p></div></div>
    ${k.cibles ? `<p><strong>${k.cibles === 1 ? 'Choisis un joueur' : `Choisis ${k.cibles} joueurs`}</strong></p>${possibles.length ? `<div class="joueurs">${possibles.map((j) => btn('cible', h(j.nom), cibles.includes(j.id) ? 'choisi' : '', `data-id="${j.id}"`)).join('')}</div>` : '<p>Personne à viser.</p>'}` : ''}
    ${k.choix ? `<p><strong>Tu veux voir</strong></p><div class="duo">${Object.entries(k.choix).map(([c, t]) => btn('choix', t, choix === c ? 'choisi' : '', `data-id="${c}"`)).join('')}</div>` : ''}
    <div class="pile pousse">${k.bloquable ? `<p class="centre">L'action sera annoncée à toute la salle.</p>` : ''}${btn('lancer', 'Lancer', 'fort', pret ? '' : 'disabled')}${btn('profil', 'Retour', 'discret')}</div>`;
}
/** Le résultat n'est écrit à l'écran que pendant l'appui. */
function montrerSecret(b) {
  const x = etat?.joueurs?.[calque?.id]?.resultats?.[b.dataset.secret];
  if (!x) return;
  const c = b.querySelector('b');
  if (x.couleur) { b.classList.add(x.couleur); c.textContent = x.couleur === 'neutre' ? 'Neutre' : EQUIPES[x.couleur].nom; }
  else if (x.role) c.textContent = ROLES[x.role].nom;
  else c.textContent = `${x.verts} vert${x.verts > 1 ? 's' : ''} · ${x.violets} violet${x.violets > 1 ? 's' : ''}`;
}
function cacherSecrets() {
  document.querySelectorAll('.secret').forEach((b) => { b.classList.remove('vert', 'violet', 'neutre'); b.querySelector('b').textContent = 'Maintenir'; });
}

// Appui long sur un prénom, appui maintenu sur un résultat
let appui = null;
function relacher() { clearTimeout(appui?.t); appui?.b.classList.remove('appui'); appui = null; cacherSecrets(); }
document.addEventListener('pointerdown', (ev) => {
  activite = Date.now(); $('message').hidden = true;
  const s = ev.target.closest('[data-secret]'), b = ev.target.closest('[data-long]');
  if (s) montrerSecret(s);
  if (!b) return;
  const id = b.dataset.long;
  b.classList.add('appui');
  appui = { b, x: ev.clientX, y: ev.clientY, t: setTimeout(() => { relacher(); if (etat?.joueurs?.[id]) ouvrir({ type: 'profil', id }); }, REGLES.profil.appuiLong * 1000) };
});
document.addEventListener('pointermove', (ev) => { if (appui && Math.hypot(ev.clientX - appui.x, ev.clientY - appui.y) > 12) relacher(); });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, relacher);
window.addEventListener('blur', relacher);

// Un profil oublié se referme tout seul
let activite = Date.now();
setInterval(() => {
  if (['profil', 'jouer', 'profils'].includes(calque?.type) && Date.now() - activite > REGLES.profil.fermeture * 1000) fermer();
}, 500);

// ---------- Annonce d'une action et blocage ----------
let derniereAnnonce = '';
function dessinerAnnonce() {
  const a = place && etat?.salles?.[place.salle]?.tel === tel ? etat.salles[place.salle].action : null, z = $('annonce');
  let html = '';
  if (a) {
    if (calque) fermer();
    html = `<div>${a.attente
      ? `<h2 class="centre">Blocage</h2><p class="centre">${phrase(a)}.</p><p class="centre"><strong>Gros bras, touche ton prénom.</strong></p>${listeBoutons(R.joueursDe(etat, place.salle).filter((j) => j.id !== a.id), 'bloqueur')}`
      : `<div class="scene"><b class="rayons"></b>${imageCarte(a.carte)}</div><p class="centre grand">${phrase(a)}</p><div class="decompte" id="decompte" role="timer"></div><button data-a="bloquer" class="bloquer pousse">Bloquer</button>`}</div>`;
  }
  if (html === derniereAnnonce) return;
  if (html) fx.cacherEclat();
  derniereAnnonce = html; z.innerHTML = html; z.hidden = !html;
}

// ---------- Fenêtres (inscription, choix, confirmations) ----------
function ouvrir(c) {
  fx.cacherEclat();
  if (c.type === 'profil' && (calque?.id !== c.id || !['profil', 'jouer'].includes(calque.type))) { fx.son('profil'); fx.dire([{ avant: 'profil', nom: nomBrut(c.id), sinon: 'profilOuvert' }], 0.45); }
  activite = Date.now(); calque = { ...c, phase: place && etat ? etat.phase : null }; dessinerCalque(); }
function fermer() { calque = null; $('calque').hidden = true; $('calque').innerHTML = ''; dernierCalque = ''; memeVue = ''; }
let dernierCalque = '', memeVue = '';
function dessinerCalque() {
  const c = calque, annuler = btn('fermer', 'Annuler', 'discret');
  const vues = {
    nom: () => `<form data-f="nom" class="pile"><h2>Ton prénom</h2><input type="text" id="nom" aria-label="Prénom" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false"><button class="fort">Suivant</button></form><div class="pousse">${annuler}</div>`,
    role: () => `<h2>${h(c.nom)}, ton rôle</h2><p>Garde l'écran pour toi.</p><div class="pile">${Object.entries(ROLES).map(([id, r]) => btn('role', h(r.nom), '', `data-id="${id}"`)).join('')}</div>${annuler}`,
    equipe: () => `<h2>${h(c.nom)}, ton équipe</h2><div class="pile">${Object.entries(EQUIPES).filter(([id]) => !ROLES[c.role].equipe || ROLES[c.role].equipe === id).map(([id, q]) => btn('equipe', h(q.nom), id, `data-id="${id}"`)).join('')}</div><div class="pousse">${annuler}</div>`,
    recap: () => `<h2>Vérifie ta carte</h2><div class="carte centre"><p>${h(c.nom)}</p><h2>${h(ROLES[c.role].nom)}</h2><p>Équipe ${EQUIPES[c.equipe].nom.toLowerCase()}</p></div><div class="pile pousse">${btn('inscrire', 'Enregistrer et cacher', 'fort')}${btn('ajouter', 'Recommencer')}${annuler}</div>`,
    fiche: () => `<h2>${nomDe(c.id)}</h2><p>En cas d'erreur, retire ce joueur puis inscris-le de nouveau.</p><div class="pile pousse">${btn('retirer', 'Retirer de la partie')}${annuler}</div>`,
    chef: () => `<h2>${etat.phase === 'inscription' ? 'Qui est le chef ?' : 'Nouveau chef'}</h2>${etat.phase === 'inscription' ? '' : '<p>Après un vote à la majorité ou une démission.</p>'}${listeBoutons(R.joueursDe(etat, place.salle).filter((j) => j.id !== etat.salles[place.salle].chef), 'nommer')}<div class="pousse">${annuler}</div>`,
    envoyer: () => `<h2>Envoyer ${nomDe(c.id)} en salle ${R.autre(place.salle)} ?</h2><div class="chrono"></div><p>Ce choix est définitif.</p><div class="pile pousse">${btn('confirmerEnvoi', 'Valider', 'fort')}${annuler}</div>`,
    designer: () => `<h2>${nomDe(c.id)} est le Diplomate ?</h2><div class="chrono"></div><p>Ce choix est définitif et met fin à la partie.</p><div class="pile pousse">${btn('confirmerDesignation', 'Désigner', 'fort')}${annuler}</div>`,
    profils: () => `<h2>Quel profil ?</h2><p>Maintiens ton prénom.</p><div class="joueurs">${R.joueursDe(etat, place.salle).map((j) => `<button data-long="${j.id}">${h(j.nom)}</button>`).join('')}</div><div class="pousse">${annuler}</div>`,
    profil: vueProfil,
    jouer: vueJouer,
    quitter: () => `<h2>Quitter la partie ?</h2><p>Vous pourrez revenir avec le code ${h(place.code)}.</p><div class="pile pousse">${btn('sortir', 'Quitter', 'fort')}${annuler}</div>`,
    reprise: () => `<h2>Les deux salles sont déjà prises</h2><p>Ce téléphone en remplace un autre ? Choisissez la salle à reprendre.</p><div class="pile">${btn('reprendre', 'Reprendre la salle A', '', 'data-id="A"')}${btn('reprendre', 'Reprendre la salle B', '', 'data-id="B"')}</div><div class="pousse">${annuler}</div>`,
  };
  const html = `<div>${vues[c.type]()}</div>`;
  if (html === dernierCalque) return;
  dernierCalque = html;
  const meme = memeVue === c.type, haut = meme ? $('calque').scrollTop : 0; memeVue = c.type;
  $('calque').className = meme ? '' : 'entree';
  $('calque').innerHTML = html; $('calque').hidden = false; $('calque').scrollTop = haut; $('nom')?.focus();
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
  confirmerEnvoi: () => { const { id } = calque; return fermerSi(agir((e) => R.choisirEchange(e, { id, salle: place.salle, maintenant: sync.maintenant() }))); },
  arrive: () => { const { manche } = etat; return agir((e) => R.confirmerArrivee(e, { salle: place.salle, manche, maintenant: sync.maintenant() })); },
  designer: (id) => ouvrir({ type: 'designer', id }),
  confirmerDesignation: () => { const { id } = calque; return fermerSi(agir((e) => R.designer(e, { id, salle: place.salle }))); },
  profils: () => ouvrir({ type: 'profils' }),
  profil: () => ouvrir({ type: 'profil', id: calque.id }),
  carte(carte) {
    ouvrir({ type: 'jouer', id: calque.id, carte, cibles: [], choix: null });
  },
  cible(id) {
    const n = CARTES[calque.carte].cibles;
    calque.cibles = calque.cibles.includes(id) ? calque.cibles.filter((x) => x !== id) : [...calque.cibles, id].slice(-n);
    dessinerCalque();
  },
  choix(choix) { calque.choix = choix; dessinerCalque(); },
  async lancer() {
    const { id, carte, cibles, choix } = calque, cle = 'k' + alea(), { salle } = place;
    if (!await agir((e) => A.jouer(e, { cle, id, carte, cibles, choix, salle, maintenant: sync.maintenant() }))) return;
    if (CARTES[carte].bloquable) fermer(); else if (calque) ouvrir({ type: 'profil', id });
  },
  bloquer() {
    const a = etat.salles[place.salle].action, { salle } = place;
    return a && agir((e) => A.demanderBlocage(e, { cle: a.cle, salle, maintenant: sync.maintenant() }));
  },
  bloqueur(id) {
    const a = etat.salles[place.salle].action, { salle } = place;
    return a && agir((e) => A.bloquer(e, { cle: a.cle, salle, id }));
  },
  quitter: () => ouvrir({ type: 'quitter' }),
  son: () => { const t = fx.basculerSon(); dessiner(); dire(t, false); },
  sortir, fermer,
};
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-a]');
  if (b && !b.disabled) fx.son('appui');
  if (b && !b.disabled) ACTIONS[b.dataset.a](b.dataset.id);
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (ev.target.dataset.f === 'rejoindre') tenter(() => rejoindre($('code').value));
  if (ev.target.dataset.f === 'nom') tenter(async () => ouvrir({ type: 'role', nom: R.verifierNom(etat, $('nom').value) }));
});
document.addEventListener('contextmenu', (ev) => { if (!ev.target.matches('input')) ev.preventDefault(); });

// ---------- Chronomètre ----------
let prochainEssai = 0, dernierTic = null;
/** Les fins de compte à rebours sont appliquées une seule fois, même si les deux téléphones les demandent. */
function auBout(fin, action) {
  if (sync.maintenant() < fin || Date.now() < prochainEssai || occupe || !sync.estConnecte()) return;
  prochainEssai = Date.now() + 1000;
  sync.agir(place.code, action).catch(() => {});
}
let finVerdict = 0;
function musiqueDuMoment() {
  if (!place || !etat?.salles) return fx.ambiance('repos');
  const { phase, manche } = etat;
  if (phase !== 'verdict') finVerdict = 0;
  else if (!finVerdict) finVerdict = Date.now() + 8000;      // la fanfare d'abord, puis le thème revient
  if (phase === 'verdict' && Date.now() > finVerdict) return fx.ambiance('repos');
  const avance = phase === 'manche' && etat.fin && sync.heureFiable() ? 1 - (etat.fin - sync.maintenant()) / 1000 / R.dureeManche(etat, manche) : 0;
  fx.ambiance(fx.ambiancePour(phase, manche, avance));
}
function battre() {
  musiqueDuMoment();
  if (!place || !etat?.salles || !sync.heureFiable()) return;
  const maintenant = sync.maintenant(), a = etat.salles[place.salle].action, { manche, phase } = etat;
  if (a) {
    const d = $('decompte');
    if (d) {
      const n = String(Math.min(REGLES.blocage.delai, Math.max(0, Math.ceil((a.fin - maintenant) / 1000))));
      if (d.textContent !== n) { d.innerHTML = `<span>${n}</span>`; if (n !== '0') fx.son('decompte'); }
    }
    if (etat.salles[place.salle].tel === tel) auBout(a.fin, (e) => A.resoudre(e, { cle: a.cle, salle: place.salle, maintenant: sync.maintenant() }));
  }
  if (!etat.fin) return;
  const total = phase === 'manche' ? R.dureeManche(etat, manche) : phase === 'echange' ? REGLES.echange.duree : REGLES.egalite.dureeReflexion;
  let reste = Math.max(0, Math.ceil((etat.fin - maintenant) / 1000));
  reste = Math.min(reste, total); // écart de quelques ms entre téléphones
  for (const c of document.querySelectorAll('.chrono')) {
    c.textContent = `${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}`;
    c.classList.toggle('court', reste <= 10);
    c.closest('.cadran')?.classList.toggle('court', reste <= 10);
  }
  document.querySelector('.arc')?.style.setProperty('stroke-dashoffset', 100 - Math.min(100, Math.max(0, (etat.fin - maintenant) / total / 10)));
  if (reste !== dernierTic && reste > 0 && reste <= 10 && !a) { if (dernierTic !== null) fx.son('tic'); }
  dernierTic = reste;
  if (phase === 'manche') auBout(etat.fin, (e) => R.finirManche(e, { manche, maintenant: sync.maintenant() }));
  if (phase === 'echange') auBout(etat.fin, (e) => R.finirEchange(e, { manche, maintenant: sync.maintenant() }));
  if (phase === 'designation') auBout(etat.fin, (e) => R.finirDesignation(e, { maintenant: sync.maintenant() }));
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
