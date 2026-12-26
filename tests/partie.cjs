// Parties complètes avec deux navigateurs. Avant : npm run emulateur, et « docs » servi sur le port 8080.
// node tests/partie.cjs [scenario] [--reel]   (--reel : vraies durées du mode essai)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const URL_ = process.env.ADRESSE || 'http://localhost:8080/', reel = process.argv.includes('--reel'), CAP = process.env.CAPTURES;
const JEU = [['Léa', 'Diplomate', null, 'A'], ['Tom', 'Tueur à gages', null, 'B'], ['Inès', 'Hacker', 'Verte', 'A'], ['Hugo', 'Hacker', 'Violette', 'A'],
  ['Zoé', 'Gros bras', 'Verte', 'B'], ['Max', 'Gros bras', 'Violette', 'B'], ['Eva', 'Vétéran', 'Verte', 'B'], ['Noé', 'Vétéran', 'Violette', 'A']];
let nav; const erreurs = [];
async function tel(nom) {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  if (!reel) await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(__dirname + '/../docs/js/config.js', 'utf8').replace('[30, 40, 50]', '[4, 4, 4]') }));
  // En ligne : reste sur l'adresse principale de la base (le serveur secondaire proposé par Firebase peut être filtré).
  if (process.env.ADRESSE) await ctx.addInitScript(() => { const W = WebSocket; window.WebSocket = class extends W { constructor(u, p) { super(u.replace(/^wss:\/\/s-[^/]*/, 'wss://jeu-targets-default-rtdb.europe-west1.firebasedatabase.app'), p); } }; });
  if (process.env.ADRESSE) await ctx.route(/^https:\/\/s-[^/]*firebasedatabase/, (r) => r.continue({ url: r.request().url().replace(/^https:\/\/s-[^/]*/, 'https://jeu-targets-default-rtdb.europe-west1.firebasedatabase.app') }));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(nom + ' ' + e.message));
  await p.goto(URL_);
  p.b = (t) => p.getByRole('button', { name: t, exact: true });
  p.voir = (t, timeout = 9000) => p.getByText(t).first().waitFor({ timeout });
  p.cap = async (n) => { if (CAP) await p.screenshot({ path: `${CAP}/${n}.png` }); };
  return p;
}
async function ouvrirPartie(essai = true) {
  const A = await tel('A'), B = await tel('B');
  if (essai) await A.locator('#essai').check();
  await A.b('Lancer une nouvelle partie').click();
  const code = await A.locator('.code.grand').textContent();
  await B.locator('#code').fill(code.toLowerCase()); await B.b('Devenir la salle B').click();
  await B.voir('SALLE B');
  return { A, B, code };
}
async function inscrire(p, [nom, role, equipe]) {
  await p.b('Ajouter un joueur').click(); await p.locator('#nom').fill(nom); await p.b('Suivant').click();
  await p.b(role).click(); if (equipe) await p.b(equipe).click();
  await p.b('Enregistrer et cacher').click();
}
const attendreFerme = (p) => p.locator('#calque').waitFor({ state: 'hidden' });
async function remplir(t, n) { // les deux salles s'inscrivent EN MÊME TEMPS
  await Promise.all(['A', 'B'].map(async (s) => { for (const j of JEU.slice(0, n).filter((x) => x[3] === s)) { await inscrire(t[s], j); await attendreFerme(t[s]); } }));
}
async function chef(p, nom, bouton = 'Désigner le chef') { await p.b(bouton).click(); await p.locator('#calque').getByRole('button', { name: nom, exact: true }).click(); await attendreFerme(p); }
async function lancer(t, cA, cB) {
  await Promise.all([chef(t.A, cA), chef(t.B, cB)]);
  await Promise.all([t.A.b('Salle prête').click(), t.B.b('Salle prête').click()]); // simultané
  await Promise.all([t.A.voir('Manche 1 / 3'), t.B.voir('Manche 1 / 3')]);
}
async function echange(t, n, a, b) {
  await Promise.all([t.A.voir(`Échange ${n} / 3`, 70000), t.B.voir(`Échange ${n} / 3`, 70000)]);
  await Promise.all([[t.A, a], [t.B, b]].map(async ([p, nom]) => { await p.b(nom).click(); await p.b('Valider').click(); })); // simultané
  await arrivee(t, a, b);
}
async function arrivee(t, a, b) {
  await Promise.all([t.A.b(`${b} est arrivé·e`).click(), t.B.b(`${a} est arrivé·e`).click()]);
}
const secondes = async (p) => { const [m, s] = (await p.locator('#chrono').textContent()).split(':').map(Number); return m * 60 + s; };

const SCENARIOS = {
  async complete() {
    const t = await ouvrirPartie(), { A, B } = t;
    await remplir(t, 6);
    assert.equal(await A.locator('.joueurs button[data-id]').count(), 3); assert.equal(await B.locator('.joueurs button[data-id]').count(), 3);
    for (const p of [A, B]) assert.ok(!/Diplomate|Hacker|Tueur|Gros bras|violet/i.test(await p.locator('body').innerText()), 'un rôle est visible');
    await A.cap('inscription');
    await lancer(t, 'Inès', 'Zoé');
    const [x, y] = await Promise.all([secondes(A), secondes(B)]); assert.ok(Math.abs(x - y) <= 1, `chronos ${x}/${y}`);
    if (reel) assert.ok(x >= 27 && x <= 30, 'manche 1 : ' + x);
    await A.reload(); await A.voir('Manche 1 / 3'); await A.cap('manche');           // rechargement en pleine manche
    await B.context().setOffline(true); await B.voir('Réseau coupé', 45000).catch(() => {}); // coupure pendant la fin de manche
    await A.voir('Échange 1 / 3', 45000);
    await A.b('Hugo').click(); await A.b('Valider').click(); await A.voir('Choix validé');
    await A.reload(); await A.voir('Choix validé');
    await B.context().setOffline(false); await B.voir('Échange 1 / 3', 30000);
    await B.voir('La salle A a déjà validé'); assert.ok(!(await B.locator('body').innerText()).includes('Hugo'), 'choix révélé trop tôt');
    assert.equal(await B.b('Zoé').count(), 0, 'le chef est échangeable'); await B.cap('echange');
    await B.b('Tom').click(); await B.b('Valider').click(); await A.voir('part en salle B'); await A.cap('revelation');
    await arrivee(t, 'Hugo', 'Tom');
    await A.voir('Manche 2 / 3'); await chef(A, 'Léa', 'Changer de chef');
    await echange(t, 2, 'Inès', 'Hugo');       // ancien chef, et joueur qui vient d'arriver
    await A.voir('Manche 3 / 3');
    await echange(t, 3, 'Tom', 'Inès');         // A : Léa V, Hugo Vi, Inès V
    for (const p of [A, B]) { await p.voir("L'équipe Verte gagne"); assert.deepEqual(await p.locator('.scores b').allTextContents(), ['2', '1']); }
    await A.cap('verdict');
  },
  async egalite() {
    const t = await ouvrirPartie(), { A, B } = t; await remplir(t, 8); await lancer(t, 'Inès', 'Zoé');
    await echange(t, 1, 'Hugo', 'Tom'); await echange(t, 2, 'Tom', 'Hugo'); await echange(t, 3, 'Hugo', 'Tom');
    await A.voir('désigne le Diplomate'); await B.voir('En attente de la salle A'); assert.equal(await B.b('Léa').count(), 0); await A.cap('designation');
    await A.b('Léa').click(); await A.b('Désigner').click();
    for (const p of [A, B]) await p.voir("L'équipe Violette gagne"); await B.cap('verdict-violet');
  },
  async indecis() {
    const t = await ouvrirPartie(), { A, B } = t; await remplir(t, 8); await lancer(t, 'Inès', 'Zoé');
    await echange(t, 1, 'Hugo', 'Tom'); await echange(t, 2, 'Tom', 'Hugo'); await echange(t, 3, 'Hugo', 'Max');
    for (const p of [A, B]) await p.voir('Règle pas encore décidée'); await A.cap('indecis');
    await B.b('Les verts gagnent').click(); await B.b('Confirmer').click();
    for (const p of [A, B]) await p.voir("L'équipe Verte gagne");
  },
  async controles() {
    const t = await ouvrirPartie(false), { A, B, code } = t; await remplir(t, 5);
    await inscrire(A, ['Bob', 'Diplomate']); await A.voir('déjà enregistrée'); await A.cap('refus'); await A.b('Annuler').click();
    await chef(A, 'Léa'); await chef(B, 'Tom'); await A.b('Salle prête').click(); await A.voir('Salle A prête');
    await B.b('Salle prête').click(); await B.voir('Il faut 6 à 20 joueurs (5 inscrits)'); await B.voir('impair'); await B.cap('controles');
    await inscrire(B, JEU[5]); await attendreFerme(B); await B.b('Salle prête').click(); await A.voir('Manche 1 / 3');
    assert.ok(await secondes(A) >= 175, 'manche normale de 3 min');
    const C = await tel('C'); // téléphone de remplacement
    await C.locator('#code').fill('22222'); await C.b('Devenir la salle B').click(); await C.voir('Aucune partie avec ce code');
    await C.locator('#code').fill(code); await C.b('Devenir la salle B').click(); await C.b('Reprendre la salle B').click();
    await C.voir('Manche 1 / 3'); await B.voir('Un autre téléphone gère maintenant la salle B');
    // essai : mêmes contrôles, sans bloquer
    const u = await ouvrirPartie(true); await remplir(u, 5); await lancer(u, 'Léa', 'Tom');
  },
};
(async () => {
  nav = await chromium.launch();
  const choix = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const r = await Promise.allSettled((choix.length ? choix : Object.keys(SCENARIOS)).map(async (n) => { const d = Date.now(); try { await SCENARIOS[n](); console.log('OK   ', n, ((Date.now() - d) / 1000).toFixed(0) + ' s'); } catch (e) { console.log('ÉCHEC', n, e.message.slice(0, 700), e.stack.match(/partie\.cjs:\d+/g)); throw e; } }));
  if (erreurs.length) console.log('Erreurs JS :', erreurs);
  await nav.close(); process.exit(r.some((x) => x.status === 'rejected') || erreurs.length ? 1 : 0);
})();
