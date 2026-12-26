// Lien avec Firebase : lecture en direct, écritures atomiques, heure du serveur.
import { initializeApp, getDatabase, connectDatabaseEmulator, ref, get, onValue, set, runTransaction, onDisconnect } from './firebase.js';
import { firebaseConfig } from './firebase-config.js';
import { Refus } from './regles.js';

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const configure = !!firebaseConfig.databaseURL || local;
let db, decalage = 0, connecte = false, heureConnue = false;
const ecouteurs = new Set();

if (configure) {
  const emulateur = local; // jamais la vraie base pendant les tests
  db = getDatabase(initializeApp(emulateur
    ? { projectId: 'demo-targets', databaseURL: 'http://127.0.0.1:9000/?ns=demo-targets-default-rtdb' } : firebaseConfig));
  if (emulateur) connectDatabaseEmulator(db, '127.0.0.1', 9000);
  onValue(ref(db, '.info/serverTimeOffset'), (s) => { decalage = s.val() || 0; });
  onValue(ref(db, '.info/connected'), (s) => {
    connecte = !!s.val();
    if (connecte) heureConnue = true;
    ecouteurs.forEach((f) => f(connecte));
  });
}

export const maintenant = () => Date.now() + decalage;
export const estConnecte = () => connecte;
export const heureFiable = () => heureConnue;
export const surConnexion = (f) => { ecouteurs.add(f); f(connecte); return () => ecouteurs.delete(f); };

const chemin = (code) => ref(db, 'parties/' + code);

function delai(promesse) {
  return Promise.race([promesse, new Promise((_, non) => setTimeout(() => non(new Refus('Pas de réponse du réseau. Réessayez.')), 10000))]);
}

export async function creer(fabriquer) {
  const lettres = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let essai = 0; essai < 5; essai++) {
    const code = [...crypto.getRandomValues(new Uint8Array(5))].map((n) => lettres[n % 32]).join('');
    const r = await delai(runTransaction(chemin(code), (e) => (e ? undefined : fabriquer())));
    if (r.committed) return code;
  }
  throw new Refus('Création impossible. Réessayez.');
}

export const lire = async (code) => (await delai(get(chemin(code)))).val();
export const suivre = (code, f, erreur) => onValue(chemin(code), (s) => f(s.val()), erreur);

/** Applique une action à la partie entière, sans jamais écraser l'autre téléphone. */
export async function agir(code, action) {
  if (!connecte) throw new Refus('Hors ligne : attendez le retour du réseau.');
  let refus;
  const r = await runTransaction(chemin(code), (e) => {
    refus = null;
    if (e === null) return null; // cache vide : Firebase relance avec la vraie valeur
    try { action(e); return e; } catch (x) { refus = x; return undefined; }
  }, { applyLocally: false });
  if (refus) throw refus;
  if (!r.snapshot.exists()) throw new Refus('Partie introuvable.');
}

export function presence(code, salle, f) {
  const moi = ref(db, `presence/${code}/${salle}`);
  const signaler = () => { onDisconnect(moi).set(false); set(moi, true); };
  const stops = [
    surConnexion((c) => c && signaler()),
    onValue(ref(db, 'presence/' + code), (s) => {
      const v = s.val() || {};
      if (connecte && v[salle] === false) signaler();
      f(v);
    }),
  ];
  return () => { stops.forEach((s) => s()); onDisconnect(moi).cancel(); if (connecte) set(moi, false); };
}
