// Réseau d'abord (toujours la dernière version), copie locale en secours.
const CACHE = 'targets-6';
const FICHIERS = ['./', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/sync.js', 'js/regles.js', 'js/config.js', 'js/actions.js', 'js/effets.js', 'js/musique.js', 'js/voix.js', 'voix/catalogue.json',
  ...['nappe', 'basse', 'tic', 'guitare', 'pulsation', 'tambours', 'cuivres'].map((p) => `musique/${p}.mp3`),
  'js/firebase.js', 'js/firebase-config.js', 'img/antenne.svg', 'img/dragon.svg', 'img/icone-192.png',
  ...['neutre', 'information', 'interference', 'hack', 'showus', 'destitution', 'blocage', 'statistique'].map((c) => `img/cartes/${c}.svg`),
  ...['appui', 'refus', 'inscrit', 'profil', 'chef', 'debut', 'fin', 'tic', 'decompte', 'annonce', 'information', 'hack', 'showus', 'destitution', 'bloque', 'passage', 'valide', 'suspense', 'roulement', 'victoire', 'foule'].map((s) => `sons/${s}.mp3`),
  'fonts/courier-prime-latin-700-normal.woff2', 'fonts/nunito-sans-latin-400-normal.woff2', 'fonts/nunito-sans-latin-700-normal.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((k) => Promise.all(k.filter((n) => n.startsWith('targets-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copie = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copie))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
