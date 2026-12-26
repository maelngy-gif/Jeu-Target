import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../docs/js/regles.js';
import * as A from '../docs/js/actions.js';
import { REGLES } from '../docs/js/config.js';

const T = 1_000_000;
// [id, rôle, équipe, salle]
const SIX = [['d', 'diplomate', 'vert', 'A'], ['t', 'tueur', 'violet', 'B'], ['h1', 'hacker', 'vert', 'A'],
  ['h2', 'hacker', 'violet', 'A'], ['g1', 'grosbras', 'vert', 'B'], ['g2', 'grosbras', 'violet', 'B']];
function partie(liste = SIX, essai = false) {
  const e = R.nouvellePartie({ essai, tel: 'x', maintenant: T });
  R.prendreSalle(e, { salle: 'B', tel: 'y' });
  for (const [id, role, equipe, salle] of liste) R.inscrire(e, { id, nom: 'J' + id, role, equipe, salle });
  return e;
}
function lancer(e, chefA, chefB) {
  R.nommerChef(e, { id: chefA, salle: 'A' }); R.nommerChef(e, { id: chefB, salle: 'B' });
  R.sePreparer(e, { salle: 'A', pret: true, maintenant: T });
  R.sePreparer(e, { salle: 'B', pret: true, maintenant: T });
}
function tour(e, a, b) {
  R.finirManche(e, { manche: e.manche, maintenant: e.fin });
  R.choisirEchange(e, { id: a, salle: 'A' }); R.choisirEchange(e, { id: b, salle: 'B' });
  const manche = e.manche;
  for (const salle of ['A', 'B']) R.confirmerArrivee(e, { salle, manche, maintenant: T });
}

test('manches de 3, 5 et 7 minutes ; essai entre 30 et 50 s', () => {
  assert.deepEqual(REGLES.manches.normal, [180, 300, 420]);
  assert.ok(REGLES.manches.essai.every((s) => s >= 30 && s <= 50));
});
test('inscription : cartes uniques, couleurs imposées, prénoms uniques', () => {
  const e = partie();
  const j = (o) => () => R.inscrire(e, { id: 'n', nom: 'Neo', role: 'veteran', equipe: 'vert', salle: 'A', ...o });
  assert.throws(j({ role: 'hacker' }), /déjà enregistrée/);
  assert.throws(j({ role: 'diplomate', equipe: 'violet' }), /cette équipe/);
  assert.throws(j({ role: 'tueur', equipe: 'vert' }), /cette équipe/);
  assert.throws(j({ role: 'reporter' }), /rôle/);
  assert.throws(j({ nom: ' JD ' }), /déjà pris/);
  j({})();
});
test('contrôles : bloquants en normal, avertissements en essai, Diplomate et Tueur toujours obligatoires', () => {
  assert.deepEqual(R.controler(partie()), { bloquants: [], avertissements: [] });
  assert.equal(R.controler(partie(SIX.slice(0, 5))).bloquants.length, 3);
  const essai = R.controler(partie(SIX.slice(0, 5), true));
  assert.equal(essai.bloquants.length, 0); assert.equal(essai.avertissements.length, 3);
  assert.match(R.controler(partie(SIX.slice(1), true)).bloquants.join(), /Diplomate/);
  assert.match(R.controler(partie(SIX.filter((x) => x[0] !== 't'), true)).bloquants.join(), /Tueur/);
});
test('démarrage seulement quand les deux salles sont prêtes, avec un chef', () => {
  const e = partie();
  assert.throws(() => R.sePreparer(e, { salle: 'A', pret: true, maintenant: T }), /chef/);
  R.nommerChef(e, { id: 'h1', salle: 'A' }); R.sePreparer(e, { salle: 'A', pret: true, maintenant: T });
  assert.equal(e.phase, 'inscription');
  assert.throws(() => R.retirer(e, { id: 'd', salle: 'A' }), /prête/);
  R.nommerChef(e, { id: 'g1', salle: 'B' }); R.sePreparer(e, { salle: 'B', pret: true, maintenant: T });
  assert.equal(e.phase, 'manche'); assert.equal(e.fin, T + 180000);
});
test('fin de manche : ni trop tôt, ni deux fois', () => {
  const e = partie(); lancer(e, 'h1', 'g1');
  R.finirManche(e, { manche: 1, maintenant: e.fin - 1 }); assert.equal(e.phase, 'manche');
  const fin = e.fin; R.finirManche(e, { manche: 1, maintenant: fin }); assert.equal(e.phase, 'echange');
  R.choisirEchange(e, { id: 'd', salle: 'A' }); R.choisirEchange(e, { id: 't', salle: 'B' });
  for (const salle of ['A', 'B']) R.confirmerArrivee(e, { salle, manche: 1, maintenant: T });
  assert.equal(e.manche, 2); assert.equal(e.fin, T + 300000);
  R.finirManche(e, { manche: 1, maintenant: T + 1e9 }); assert.equal(e.phase, 'manche');
});
test('échange : chef protégé, Diplomate et dernier arrivé autorisés, chef remplaçable', () => {
  const e = partie(); lancer(e, 'h1', 'g1');
  R.finirManche(e, { manche: 1, maintenant: e.fin });
  assert.throws(() => R.choisirEchange(e, { id: 'h1', salle: 'A' }), /chef/);
  assert.throws(() => R.choisirEchange(e, { id: 't', salle: 'A' }), /salle/);
  R.choisirEchange(e, { id: 'd', salle: 'A' });
  assert.equal(e.joueurs.d.salle, 'A');
  assert.throws(() => R.nommerChef(e, { id: 'h2', salle: 'A' }), /validé/);
  R.choisirEchange(e, { id: 't', salle: 'B' });
  assert.equal(e.joueurs.d.salle, 'B'); assert.equal(e.joueurs.t.salle, 'A');
  assert.equal(e.joueurs.d.role, 'diplomate');
  for (const salle of ['A', 'B']) R.confirmerArrivee(e, { salle, manche: 1, maintenant: T });
  R.nommerChef(e, { id: 'h2', salle: 'A' });
  tour(e, 'h1', 'd'); // ancien chef et Diplomate tout juste arrivé
  assert.equal(e.joueurs.h1.salle, 'B'); assert.equal(e.joueurs.d.salle, 'A'); assert.equal(e.manche, 3);
});
test('chef trop lent : tirage au sort à 60 s, jamais le chef, et le choix validé est respecté', () => {
  const vus = new Set();
  for (let i = 0; i < 60; i++) {
    const e = partie(); lancer(e, 'h1', 'g1');
    const debut = e.fin; R.finirManche(e, { manche: 1, maintenant: debut }); assert.equal(e.fin, debut + 60000);
    if (i % 2) R.choisirEchange(e, { id: 't', salle: 'B', maintenant: debut + 59999 });
    R.finirEchange(e, { manche: 1, maintenant: debut + 59999 }); assert.equal(e.phase, 'echange');
    assert.throws(() => R.choisirEchange(e, { id: 'd', salle: 'A', maintenant: debut + 60000 }), /Temps écoulé/);
    R.finirEchange(e, { manche: 1, maintenant: debut + 60000, hasard: () => i / 60 });
    assert.equal(e.phase, 'deplacement'); assert.equal(e.fin, undefined);
    const { A: a, B: b, tires } = e.echanges.m1; vus.add(a).add(b);
    assert.ok(a !== 'h1' && b !== 'g1', 'chef tiré'); assert.equal(e.joueurs[a].salle, 'B');
    if (i % 2) assert.equal(b, 't');
    assert.deepEqual(tires, i % 2 ? { A: true } : { A: true, B: true });
    const avant = JSON.stringify(e); R.finirEchange(e, { manche: 1, maintenant: debut + 60001 }); assert.equal(JSON.stringify(e), avant);
  }
  assert.deepEqual([...vus].sort(), ['d', 'g2', 'h2', 't']);
});
test('chef destitué : il redevient échangeable, le Vétéran ne l\'est plus', () => {
  const e = partie([...SIX, ['v1', 'veteran', 'vert', 'B'], ['v2', 'veteran', 'violet', 'A']]); lancer(e, 'h1', 'g1');
  A.jouer(e, { id: 'v2', carte: 'destitution', cibles: [], salle: 'A', cle: 'k', maintenant: T });
  const f = e.salles.A.action.fin; A.resoudre(e, { cle: e.salles.A.action.cle, salle: 'A', maintenant: f }); assert.equal(e.salles.A.chef, 'v2');
  R.finirManche(e, { manche: 1, maintenant: e.fin });
  const ids = R.echangeables(e, 'A').map((j) => j.id); assert.ok(ids.includes('h1') && !ids.includes('v2'));
  assert.throws(() => R.choisirEchange(e, { id: 'v2', salle: 'A' }), /chef/);
});
test('verdict par majorité après le 3e échange', () => {
  const e = partie(); lancer(e, 'h1', 'g2');
  tour(e, 'h2', 'g1'); tour(e, 'g1', 't'); tour(e, 't', 'g1');
  assert.equal(e.phase, 'verdict'); // A : d, h1, g1
  assert.deepEqual([e.verdict.gagnant, e.verdict.verts, e.verdict.violets], ['vert', 3, 0]);
});
// 8 joueurs : 4 par salle, égalité possible
const HUIT = [...SIX, ['v1', 'veteran', 'vert', 'B'], ['v2', 'veteran', 'violet', 'A']];
function egalite(tueurAvecDiplomate) {
  const e = partie(HUIT);
  lancer(e, 'h1', 'g1');
  tour(e, 'h2', 't'); tour(e, 't', 'h2'); // retour au départ : A = d h1 h2 v2
  if (tueurAvecDiplomate) tour(e, 'h2', 't'); else tour(e, 'h2', 'g2');
  return e;
}
test('égalité : le Tueur à gages désigne', () => {
  for (const [id, gagnant] of [['d', 'violet'], ['h1', 'vert']]) {
    const e = egalite(true);
    assert.equal(e.phase, 'designation'); assert.equal(e.fin, T + 30000);
    assert.throws(() => R.designer(e, { id: 'd', salle: 'B' }), /Tueur/);
    R.designer(e, { id, salle: 'A' }); assert.equal(e.verdict.gagnant, gagnant);
  }
});
test("égalité, Tueur dans l'autre salle : il désigne depuis son téléphone", () => {
  const e = egalite(false);
  assert.equal(e.phase, 'designation'); assert.equal(e.verdict.salle, 'A');
  assert.throws(() => R.designer(e, { id: 'd', salle: 'A' }), /Tueur/);
  R.designer(e, { id: 'd', salle: 'B' }); assert.equal(e.verdict.gagnant, 'violet');
});
test('égalité : après 30 secondes sans réponse, les verts gagnent', () => {
  const e = egalite(true);
  R.finirDesignation(e, { maintenant: e.fin - 1 }); assert.equal(e.phase, 'designation');
  R.finirDesignation(e, { maintenant: e.fin }); assert.equal(e.verdict.gagnant, 'vert');
});

// ---------- Cartes actions ----------
// A : d(chef) t ad info hk hm · B : gb(chef) vt ing ad2 info2 hk2 hm2 gb2 vt2 ing2
const TOUS = [['d', 'diplomate', 'vert', 'A'], ['t', 'tueur', 'violet', 'A'], ['ad', 'agentdouble', 'vert', 'A'], ['info', 'informateur', 'vert', 'A'],
  ['hk', 'hacker', 'vert', 'A'], ['hm', 'hommedemain', 'vert', 'A'], ['gb', 'grosbras', 'vert', 'A'], ['vt', 'veteran', 'vert', 'A'], ['ing', 'ingenieur', 'vert', 'A'],
  ['ad2', 'agentdouble', 'violet', 'B'], ['info2', 'informateur', 'violet', 'B'], ['hk2', 'hacker', 'violet', 'B'], ['hm2', 'hommedemain', 'violet', 'B'],
  ['gb2', 'grosbras', 'violet', 'B'], ['vt2', 'veteran', 'violet', 'B'], ['ing2', 'ingenieur', 'violet', 'B']];
const complet = () => { const e = partie(TOUS); lancer(e, 'd', 'gb2'); return e; };
let n = 0;
/** Joue une carte ; bloque = id du Gros bras qui l'annule. */
function joue(e, id, carte, cibles = [], { choix, bloque } = {}) {
  const cle = 'k' + n++, { salle } = e.joueurs[id];
  A.jouer(e, { cle, id, carte, cibles, choix, salle, maintenant: T });
  const a = e.salles[salle].action;
  if (a && bloque) { A.demanderBlocage(e, { cle, salle, maintenant: T + 4000 }); A.bloquer(e, { cle, salle, id: bloque }); }
  else if (a) A.resoudre(e, { cle, salle, maintenant: a.fin });
  return cle;
}
const vu = (e, id, k) => e.joueurs[id].resultats?.[k];
const raison = (e, id, c) => A.etatCarte(e, id, c).raison;

test('INFORMATION : 1 par manche, joueur de sa salle, après 5 secondes', () => {
  const e = complet();
  A.jouer(e, { cle: 'x', id: 'info', carte: 'information', cibles: ['t'], salle: 'A', maintenant: T });
  assert.equal(e.salles.A.action.fin, T + 5000);
  assert.throws(() => joue(e, 'ad', 'information', ['t']), /en cours/);
  A.resoudre(e, { cle: 'x', salle: 'A', maintenant: T + 4999 }); assert.equal(vu(e, 'info', 'x'), undefined);
  A.resoudre(e, { cle: 'x', salle: 'A', maintenant: T + 5000 }); assert.equal(vu(e, 'info', 'x').couleur, 'violet');
  assert.throws(() => joue(e, 'info', 'information', ['d']), /cette manche/);
  assert.throws(() => joue(e, 'ad', 'information', ['hk2']), /cible/);
  assert.throws(() => joue(e, 'ad', 'information', ['ad']), /cible/);
  assert.throws(() => joue(e, 'd', 'information', ['t']), /jouable/);
  tour(e, 'hm', 'hm2'); joue(e, 'info', 'information', ['d']);
});
test("NEUTRE : automatique, une seule fois, puis vraie couleur ; sans effet contre HACK et INTERFÉRENCE", () => {
  const e = complet();
  assert.equal(vu(e, 'hk', joue(e, 'hk', 'hack', ['ad'], { choix: 'couleur' })).couleur, 'vert');
  assert.equal(vu(e, 'info2', joue(e, 'info2', 'interference', ['ad'])).couleur, 'vert');
  assert.equal(A.etatCarte(e, 'ad', 'neutre').reste, 1);
  assert.equal(vu(e, 'info', joue(e, 'info', 'information', ['ad'])).couleur, 'neutre');
  assert.equal(A.etatCarte(e, 'ad', 'neutre').reste, 0);
  const k = joue(e, 'hm', 'showus', ['ad', 't']);
  assert.equal(vu(e, 't', k).couleur, 'vert'); assert.equal(vu(e, 'ad', k).couleur, 'violet'); assert.equal(vu(e, 'hm', k), undefined);
  assert.throws(() => joue(e, 'ad', 'neutre'), /jouable/);
});
test("NEUTRE n'est pas dépensée si l'action est bloquée, et sert aussi contre SHOW US", () => {
  const e = complet();
  joue(e, 'info', 'information', ['ad'], { bloque: 'gb' });
  assert.equal(A.etatCarte(e, 'ad', 'neutre').reste, 1);
  assert.equal(vu(e, 't', joue(e, 'hm', 'showus', ['ad', 't'])).couleur, 'neutre');
});
test('INTERFÉRENCE : silencieuse, autre salle, 1 par partie', () => {
  const e = complet(); joue(e, 'info', 'interference', ['ad2']);
  assert.equal(e.salles.A.action, undefined); assert.equal(e.salles.A.bilan, undefined);
  tour(e, 'hm', 'hm2'); assert.equal(raison(e, 'info', 'interference'), 'Déjà utilisée');
  assert.throws(() => joue(complet(), 'info', 'interference', ['t']), /cible/);
});
test('HACK : rôle ou couleur, jamais une carte action', () => {
  const e = complet(); assert.throws(() => joue(e, 'hk', 'hack', ['t'], { choix: 'carte' }), /voir/);
  const r = vu(e, 'hk', joue(e, 'hk', 'hack', ['t'], { choix: 'role' })); assert.equal(r.role, 'tueur'); assert.equal(r.couleur, undefined);
});
test('SHOW US : 1 par salle, 2 au maximum', () => {
  const e = complet(); assert.throws(() => joue(e, 'hm', 'showus', ['t', 't']), /cible/); joue(e, 'hm', 'showus', ['t', 'd']);
  assert.match(raison(e, 'hm', 'showus'), /cette salle/);
  tour(e, 'hm', 'hm2'); joue(e, 'hm', 'showus', ['hk2', 'ad2']);
  tour(e, 'hm2', 'hm'); assert.equal(raison(e, 'hm', 'showus'), 'Déjà utilisée');
});
test('DESTITUTION : immédiate, 1 par partie, manche 3 seulement sans avoir bougé', () => {
  const e = complet(); joue(e, 'vt', 'destitution'); assert.equal(e.salles.A.chef, 'vt'); assert.ok(raison(e, 'vt', 'destitution'));
  const f = complet(); tour(f, 'vt', 'hm2'); assert.equal(raison(f, 'vt', 'destitution'), null);
  tour(f, 'hm', 'hk2'); assert.match(raison(f, 'vt', 'destitution'), /changé de salle/); assert.equal(raison(f, 'vt2', 'destitution'), null);
});
test('STATISTIQUE : manches 1 et 2 seulement, vraies couleurs, silencieuse', () => {
  const e = complet(), r = vu(e, 'ing', joue(e, 'ing', 'statistique')); assert.deepEqual([r.verts, r.violets], [8, 1]);
  assert.match(raison(e, 'ing', 'statistique'), /cette manche/);
  tour(e, 'hm', 'hm2'); joue(e, 'ing', 'statistique'); tour(e, 'hm2', 'hm'); assert.match(raison(e, 'ing', 'statistique'), /manche 3/);
});
test('BLOCAGE : carte perdue pour la manche, puis jamais contre la même personne', () => {
  const e = complet(); joue(e, 'hk', 'hack', ['t'], { choix: 'role', bloque: 'gb' });
  assert.equal(e.joueurs.hk.resultats, undefined); assert.match(raison(e, 'hk', 'hack'), /manche suivante/);
  assert.throws(() => joue(e, 'info', 'information', ['t'], { bloque: 'gb' }), /ne peut pas bloquer/); // 1 par partie
  A.resoudre(e, { cle: e.salles.A.action.cle, salle: 'A', maintenant: T + 1e6 });
  tour(e, 'hm', 'hm2'); assert.equal(raison(e, 'hk', 'hack'), null); assert.throws(() => joue(e, 'hk', 'hack', ['t'], { choix: 'role' }), /cible/);
  tour(e, 'hm2', 'hm'); assert.throws(() => joue(e, 'hk', 'hack', ['t'], { choix: 'role' }), /cible/); joue(e, 'hk', 'hack', ['d'], { choix: 'role' });
});
test('BLOCAGE : SHOW US protège les deux, DESTITUTION bloquée, seul un Gros bras de la salle', () => {
  const e = complet(); joue(e, 'hm', 'showus', ['t', 'd'], { bloque: 'gb' });
  tour(e, 'ad', 'ad2'); assert.deepEqual(A.ciblesPossibles(e, 'hm', 'showus').map((j) => j.id).filter((x) => 'td'.includes(x)), []);
  const f = complet(); assert.throws(() => joue(f, 'vt', 'destitution', [], { bloque: 'gb2' }), /ne peut pas bloquer/);
  const g = complet(); joue(g, 'vt', 'destitution', [], { bloque: 'gb' }); assert.equal(g.salles.A.chef, 'd');
  tour(g, 'hm', 'hm2'); assert.match(raison(g, 'vt', 'destitution'), /contre ce chef/); R.nommerChef(g, { id: 't', salle: 'A' }); assert.equal(raison(g, 'vt', 'destitution'), null);
});
test("fin de manche pendant une annonce : elle se termine avant l'échange", () => {
  const e = complet(); A.jouer(e, { cle: 'z', id: 'info', carte: 'information', cibles: ['t'], salle: 'A', maintenant: T });
  R.finirManche(e, { manche: 1, maintenant: e.fin }); assert.throws(() => R.choisirEchange(e, { id: 't', salle: 'A' }), /en cours/);
  A.resoudre(e, { cle: 'z', salle: 'A', maintenant: e.salles.A.action.fin }); R.choisirEchange(e, { id: 't', salle: 'A' });
  assert.throws(() => joue(e, 'ing', 'statistique'), /pendant les manches/);
});
