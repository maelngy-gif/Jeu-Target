// Parties complètes avec deux navigateurs. Avant : npm run emulateur, et « docs » servi sur le port 8080.
// node tests/partie.cjs [scenario] [--reel]   (--reel : vraies durées du mode essai)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const URL_ = process.env.ADRESSE || 'http://localhost:8080/', reel = process.argv.includes('--reel'), CAP = process.env.CAPTURES;
const JEU = [['Léa', 'Diplomate', null, 'A'], ['Tom', 'Tueur à gages', null, 'B'], ['Inès', 'Hacker', 'Verte', 'A'], ['Hugo', 'Hacker', 'Violette', 'A'],
  ['Zoé', 'Gros bras', 'Verte', 'B'], ['Max', 'Gros bras', 'Violette', 'B'], ['Eva', 'Vétéran', 'Verte', 'B'], ['Noé', 'Vétéran', 'Violette', 'A']];
let nav; const erreurs = [], telephones = [];
async function tel(nom, durees = [4, 4, 4], reflexion = 30, choix = 60) {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  if (!reel || durees[0] > 4 || reflexion < 30 || choix < 60) await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(__dirname + '/../docs/js/config.js', 'utf8').replace('[30, 40, 50]', JSON.stringify(durees)).replace('dureeReflexion: 30', 'dureeReflexion: ' + reflexion).replace('duree: 60', 'duree: ' + choix) }));
  // En ligne : reste sur l'adresse principale de la base (le serveur secondaire proposé par Firebase peut être filtré).
  if (process.env.ADRESSE) await ctx.addInitScript(() => { const W = WebSocket; window.WebSocket = class extends W { constructor(u, p) { super(u.replace(/^wss:\/\/s-[^/]*/, 'wss://jeu-targets-default-rtdb.europe-west1.firebasedatabase.app'), p); } }; });
  if (process.env.ADRESSE) await ctx.route(/^https:\/\/s-[^/]*firebasedatabase/, (r) => r.continue({ url: r.request().url().replace(/^https:\/\/s-[^/]*/, 'https://jeu-targets-default-rtdb.europe-west1.firebasedatabase.app') }));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(nom + ' ' + e.message));
  telephones.push(p); p.effets = []; await p.exposeFunction('noterEffet', (x) => p.effets.push(x));
  await p.addInitScript(() => ['son', 'voix', 'musique'].forEach((t) => document.addEventListener('targets:' + t, (e) => window.noterEffet(e.detail))));
  await p.goto(URL_);
  p.b = (t) => p.getByRole('button', { name: t, exact: true });
  p.voir = (t, timeout = 9000) => p.getByText(t).first().waitFor({ timeout });
  p.cap = async (n) => { if (CAP) await p.screenshot({ path: `${CAP}/${n}.png` }); };
  return p;
}
async function ouvrirPartie(essai = true, ...regl) {
  const A = await tel('A', ...regl), B = await tel('B', ...regl);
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
/** SECRET : aucune phrase prononcée ne contient un rôle, une équipe ou une carte (sauf la consigne d'égalité et le vainqueur). */
const voixDiscrete = (p) => { for (const x of p.effets) if (!/^Égalité|^L'équipe/.test(x)) assert.ok(!/diplomate|tueur|agent double|informat|interf|hack|homme de main|show|gros bras|vétéran|destitution|ingénieur|statist|neutre|vert|violet/i.test(x), 'la voix trahit un secret : ' + x); };
const attendreFerme = (p) => p.locator('#calque').waitFor({ state: 'hidden' });
async function remplir(t, n, jeu = JEU) { // les deux salles s'inscrivent EN MÊME TEMPS
  await Promise.all(['A', 'B'].map(async (s) => { for (const j of jeu.slice(0, n).filter((x) => x[3] === s)) { await inscrire(t[s], j); await attendreFerme(t[s]); } }));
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
    await A.reload(); await A.voir('Manche 1 / 3'); await A.waitForTimeout(700); await A.cap('manche');           // rechargement en pleine manche
    await B.context().setOffline(true); await B.voir('Réseau coupé', 45000).catch(() => {}); // coupure pendant la fin de manche
    await A.voir('Échange 1 / 3', 45000);
    await A.b('Hugo').click(); await A.b('Valider').click(); await A.voir('Choix validé');
    await A.reload(); await A.voir('Choix validé');
    await B.context().setOffline(false); await B.voir('Échange 1 / 3', 30000);
    await B.voir('La salle A a déjà validé'); assert.ok(!(await B.locator('body').innerText()).includes('Hugo'), 'choix révélé trop tôt');
    assert.equal(await B.b('Zoé').count(), 0, 'le chef est échangeable'); await B.cap('echange');
    await B.b('Tom').click(); await B.b('Valider').click(); await A.voir('part en salle B'); await A.waitForTimeout(1300); await A.cap('revelation');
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
    await A.voir('désigne le Diplomate'); await B.voir('En attente de la salle A'); assert.equal(await B.b('Léa').count(), 0); await A.waitForTimeout(2200); await A.cap('designation');
    await A.b('Léa').click(); await A.b('Désigner').click();
    for (const p of [A, B]) await p.voir("L'équipe Violette gagne"); await B.waitForTimeout(3000); assert.ok(B.effets.includes("L'équipe violette… gagne.") && B.effets.includes('victoire')); await B.cap('victoire'); await B.waitForTimeout(4000); await B.cap('verdict-violet');
  },
  async tueurAilleurs() { // égalité, Tueur à gages dans l'autre salle
    const t = await ouvrirPartie(), { A, B } = t; await remplir(t, 8); await lancer(t, 'Inès', 'Zoé');
    await echange(t, 1, 'Hugo', 'Tom'); await echange(t, 2, 'Tom', 'Hugo'); await echange(t, 3, 'Hugo', 'Max');
    await A.voir('En attente de la salle B'); await B.voir('désigne le Diplomate'); assert.ok(await secondes(B) >= 26);
    await B.b('Inès').click(); await B.b('Désigner').click();
    for (const p of [A, B]) await p.voir("L'équipe Verte gagne");
  },
  async quitter() {
    const t = await ouvrirPartie(true, [60, 4, 4]), { A, B } = t; await remplir(t, 6); await lancer(t, 'Inès', 'Zoé');
    await A.b('Quitter la partie').click(); await A.b('Annuler').click(); await A.voir('Manche 1 / 3');
    await A.waitForTimeout(700); await A.cap('quitter');
    await A.b('Quitter la partie').click(); await A.b('Quitter').click(); await A.b('Lancer une nouvelle partie').waitFor(); await A.reload(); await A.b('Lancer une nouvelle partie').waitFor();
    await B.goto(URL_ + '?nouvelle'); await B.b('Lancer une nouvelle partie').waitFor(); assert.ok(!B.url().includes('nouvelle'));
    await B.b('Lancer une nouvelle partie').click(); await B.locator('.code.grand').waitFor(); await B.reload(); await B.locator('.code.grand').waitFor();
  },
  async tempsEcoule() {
    const t = await ouvrirPartie(true, [4, 4, 4], 5), { A, B } = t; await remplir(t, 8); await lancer(t, 'Inès', 'Zoé');
    await echange(t, 1, 'Hugo', 'Tom'); await echange(t, 2, 'Tom', 'Hugo'); await echange(t, 3, 'Hugo', 'Tom');
    await A.b('Léa').click(); for (const p of [A, B]) { await p.voir("L'équipe Verte gagne"); await p.voir('personne à temps'); }
  },
  async chefTropLent() {
    const t = await ouvrirPartie(true, [4, 4, 4], 30, 8), { A, B } = t; await remplir(t, 8); await lancer(t, 'Inès', 'Zoé');
    for (const [n, chefs] of [[1, ['Inès', 'Zoé']], [2, ['Inès', 'Zoé']], [3, ['Inès', 'Zoé']]]) {
      await Promise.all([A.voir(`Échange ${n} / 3`, 20000), B.voir(`Échange ${n} / 3`, 20000)]);
      let choisi;
      if (n === 1) { choisi = 'Tom'; await B.b('Tom').click(); await B.b('Valider').click(); await B.voir('Choix validé'); await A.waitForTimeout(1500); await A.cap('minuteur'); } // seule la salle A tarde
      if (n === 2) { await A.locator('#ecran [data-a=envoyer]').first().click(); await A.b('Valider').waitFor(); }                      // fenêtre ouverte, jamais validée
      await Promise.all([A.voir('part en salle B', 15000), B.voir('part en salle B', 15000)]);
      const partis = await A.locator('.mouvement strong').allInnerTexts(); assert.deepEqual(partis, await B.locator('.mouvement strong').allInnerTexts());
      assert.ok(!partis.some((x) => chefs.includes(x)), 'un chef est parti'); if (choisi) assert.equal(partis[1], choisi);
      assert.equal(await A.getByText('tiré·e au sort').count(), n === 1 ? 1 : 2); if (n === 1) { await A.waitForTimeout(1300); await A.cap('tirage'); }
      await arrivee(t, partis[0], partis[1]);
    }
  },
  async actions() {
    const V = 'Verte', P = 'Violette', jeu = [['Léa', 'Diplomate', null, 'A'], ['Tom', 'Tueur à gages', null, 'B'], ['Ana', 'Informateur', V, 'A'], ['Bea', 'Informateur', P, 'B'],
      ['Dan', 'Agent double', V, 'A'], ['Dom', 'Agent double', P, 'B'], ['Gus', 'Gros bras', P, 'A'], ['Gil', 'Gros bras', V, 'B'], ['Eva', 'Vétéran', V, 'A'], ['Max', 'Vétéran', P, 'B'],
      ['Ike', 'Ingénieur', P, 'A'], ['Ida', 'Ingénieur', V, 'B'], ['Hal', 'Hacker', V, 'A'], ['Hub', 'Hacker', P, 'B'], ['Moe', 'Homme de main', V, 'A'], ['Mia', 'Homme de main', P, 'B']];
    const t = await ouvrirPartie(true, [60, 25, 4]), { A, B } = t; await remplir(t, 16, jeu); await lancer(t, 'Léa', 'Ida');
    const profil = async (p, nom) => { // appui long
      await p.locator('main').locator(`[data-long]`, { hasText: nom }).hover({ position: { x: 20, y: 20 } }); await p.mouse.down(); await p.locator('.profil').waitFor(); await p.mouse.up();
      assert.equal(await p.locator('.profil h2').innerText(), nom.toUpperCase());
      assert.ok(!/Rôle|Équipe|vert|violet|Informateur|Agent double|Hacker\b|Vétéran|Homme de main|Gros bras|Ingénieur/.test((await p.locator('#calque').innerText()).replace(/les verts et les violets/, '')), 'rôle visible');
    };
    const utiliser = async (p, carte, cibles = [], choix) => {
      await p.locator('#calque article', { hasText: carte }).getByRole('button').click();
      for (const c of cibles) await p.locator('#calque').getByRole('button', { name: c, exact: true }).click();
      if (choix) await p.b(choix).click(); await p.cap('jouer-' + carte); await p.b('Lancer').click();
    };
    const secret = async (p, attendu, sur) => {
      const b = p.locator('.secret', sur ? { hasText: sur } : {}).first(); assert.match(await b.innerText(), /Maintenir/i);
      await b.hover({ position: { x: 40, y: 40 } }); await p.mouse.down(); assert.match(await b.locator('b').innerText(), attendu); await p.cap('secret');
      await p.mouse.up(); assert.match(await b.locator('b').innerText(), /Maintenir/i); await p.b('Fermer').click();
    };
    const fini = async (p) => { const z = p.locator('#annonce'); await z.waitFor(); await z.waitFor({ state: 'hidden', timeout: 9000 }); };
    await Promise.all([(async () => { // salle A
      const n = A.locator('main [data-long]').first(); await n.click(); assert.equal(await A.locator('#calque').isVisible(), false, 'un appui court ouvre le profil');
      await profil(A, 'Ana'); await A.waitForTimeout(700); await A.cap('profil'); await utiliser(A, 'Information', ['Dan']);
      await A.b('Bloquer').waitFor(); await A.waitForTimeout(600); await A.cap('annonce'); await A.reload(); // rechargement pendant l'annonce
      await fini(A); await A.voir('Résultat dans le profil de Ana'); await profil(A, 'Ana'); await secret(A, /^neutre$/i);
      assert.ok(A.effets.includes('Profil de… Ana.') && A.effets.includes('Action en cours. Lancée par… Ana. Cible… Dan.'));
      await profil(A, 'Ana'); A.effets.length = 0; await utiliser(A, 'Interférence', ['Tom']); assert.deepEqual([...new Set(A.effets)], ['appui'], 'INTERFÉRENCE doit rester silencieuse'); await secret(A, /violette/i, 'Tom'); assert.equal(await A.locator('#annonce').isVisible(), false);
      await profil(A, 'Eva'); await utiliser(A, 'Destitution'); await fini(A); await A.voir('Eva est chef');
      await profil(A, 'Ike'); A.effets.length = 0; await utiliser(A, 'Statistique'); assert.deepEqual([...new Set(A.effets)].filter((x) => !['tic', 'presse'].includes(x)), ['appui'], 'STATISTIQUE doit rester silencieuse'); await secret(A, /6 verts · 2 violets/i);
    })().catch((e) => { throw Object.assign(e, { message: 'A : ' + e.message }); }), (async () => { // salle B, en même temps
      await profil(B, 'Hub'); await utiliser(B, 'Hack', ['Tom'], 'Son rôle'); await B.b('Bloquer').click();
      await B.voir('Gros bras, touche ton prénom'); await B.cap('bloquer'); await B.locator('#annonce').getByRole('button', { name: 'Tom', exact: true }).click(); await B.voir('ne peut pas bloquer');
      await B.locator('#annonce').getByRole('button', { name: 'Gil', exact: true }).click(); await B.voir('Bloqué par Gil'); await B.cap('bilan');
      await profil(B, 'Hub'); await B.voir('Bloquée jusqu\'à la manche suivante'); await B.cap('bloquee'); await B.b('Fermer').click();
      await profil(B, 'Mia'); await utiliser(B, 'Show us', ['Dom', 'Tom']); await fini(B); await profil(B, 'Tom'); await secret(B, /^neutre$/i);
      await profil(B, 'Dom'); await secret(B, /violette/i);
      await profil(B, 'Bea'); await B.locator('.profil').waitFor({ state: 'detached', timeout: 23000 }); // fermeture automatique
    })().catch((e) => { throw Object.assign(e, { message: 'B : ' + e.message }); })]);
    await echange(t, 1, 'Ike', 'Mia'); await A.voir('Manche 2 / 3');
    await profil(B, 'Hub'); await B.locator('#calque article', { hasText: 'Hack' }).getByRole('button').click();
    assert.equal(await B.locator('#calque').getByRole('button', { name: 'Tom', exact: true }).count(), 0, 'cible déjà protégée'); await B.b('Retour').click(); await B.b('Fermer').click();
    await profil(B, 'Ike'); await secret(B, /6 verts/i); // les résultats suivent le joueur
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
  for (const p of telephones) try { voixDiscrete(p); } catch (e) { erreurs.push(e.message); }
  if (erreurs.length) console.log('Erreurs JS :', erreurs);
  await nav.close(); process.exit(r.some((x) => x.status === 'rejected') || erreurs.length ? 1 : 0);
})();
