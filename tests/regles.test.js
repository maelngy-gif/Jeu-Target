import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../docs/js/regles.js';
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
    assert.equal(e.phase, 'designation'); assert.equal(e.fin, undefined);
    assert.throws(() => R.designer(e, { id: 'd', salle: 'B' }), /Tueur/);
    R.designer(e, { id, salle: 'A' }); assert.equal(e.verdict.gagnant, gagnant);
  }
});
test("égalité, Tueur dans l'autre salle : point non décidé, rien n'est inventé", () => {
  const e = egalite(false);
  assert.equal(e.phase, 'indecis'); assert.equal(e.verdict.gagnant, undefined);
  R.trancher(e, { gagnant: 'vert' }); assert.equal(e.phase, 'verdict');
});
