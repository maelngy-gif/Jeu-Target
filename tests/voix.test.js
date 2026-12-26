import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cle, clipsNom, enClips, enTexte, PHRASES } from '../docs/js/voix.js';
const c = { noms: { [cle('Léa')]: 'n-lea', [cle('Mathieu')]: 'n-mathieu', [cle('Jean')]: 'n-jean', [cle('Luc')]: 'n-luc' }, lettres: 'ABM' };

test('prénoms : orthographes proches, initiales, composés, inconnus', () => {
  assert.deepEqual(clipsNom('LEA', c), ['n-lea']); assert.deepEqual(clipsNom('Matthieu', c), ['n-mathieu']);
  assert.deepEqual(clipsNom('Léa B', c), ['n-lea', 'lettre-b']); assert.deepEqual(clipsNom('Jean-Luc', c), ['n-jean', 'n-luc']);
  for (const n of ['Zorglub', 'Léa Z', 'Léa 2', '😀']) assert.equal(clipsNom(n, c), null, n);
});
test('prénom non enregistré : phrase de remplacement, jamais de mélange', () => {
  assert.deepEqual(enClips([{ avant: 'profil', nom: 'Zorglub', sinon: 'profilOuvert' }], c), ['profilOuvert']);
  assert.deepEqual(enClips(['action', { avant: 'par', nom: 'Léa', sinon: 'ecran' }, { avant: 'cible', nom: 'Zorglub', sinon: 'ecran' }], c), ['action', 'par', 'n-lea', 'ecran']);
  assert.equal(enTexte(['action', { avant: 'par', nom: 'Léa' }]), 'Action en cours. Lancée par… Léa.');
});
test('catalogue : chaque enregistrement annoncé existe', () => {
  const k = JSON.parse(fs.readFileSync(new URL('../docs/voix/catalogue.json', import.meta.url)));
  for (const f of [...k.phrases, ...Object.values(k.noms), ...[...k.lettres].map((l) => 'lettre-' + l.toLowerCase())]) assert.ok(fs.statSync(new URL(`../docs/voix/${f}.mp3`, import.meta.url)).size > 1000, f);
  for (const p of k.phrases) assert.ok(PHRASES[p], p);
  for (const n of Object.keys(k.noms)) assert.equal(cle(n), n);
});
