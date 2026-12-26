# TARGETS : le maître du jeu

Version 2 : connexion des deux téléphones, inscription, chronomètre, profils, cartes actions, blocage, échanges, verdict.
Interface animée, bruitages et voix.

- `docs/` : l'application (c'est ce dossier qui est mis en ligne)
- `docs/js/config.js` : **toutes les règles réglables** (durées, rôles, cartes, limites)
- `docs/js/firebase-config.js` : l'adresse de votre base Firebase
- `docs/img/cartes/` : les cartes actions
- `docs/js/effets.js`, `docs/sons/` : sons, voix et transitions (liste des bruitages dans `outils/sons.json`, générés avec earshot, libres de droits)
- `docs/js/musique.js`, `docs/musique/` : musique de fond originale, calculée par `outils/musique.py` (libre de droits). Volume général : `VOLUME`
- `database.rules.json` : les règles de sécurité à coller dans Firebase

## 1. Créer la base Firebase
1. Allez sur https://console.firebase.google.com avec un compte Google et créez un projet « targets ». Google Analytics est inutile. Restez sur l'offre gratuite « Spark ».
2. Ouvrez **Realtime Database** (pas « Firestore »), puis **Créer une base de données**. Choisissez la Belgique (europe-west1) et le **mode verrouillé**.
3. Onglet **Règles** : effacez tout, collez le contenu de `database.rules.json`, puis **Publier**.
4. **Paramètres du projet** (roue dentée) > **Vos applications** > icône Web `</>`. Donnez un nom et enregistrez, sans cocher Firebase Hosting.
5. Firebase affiche un bloc `firebaseConfig`. Reportez ses valeurs dans `docs/js/firebase-config.js`. Vérifiez que `databaseURL` est présent ; sinon, copiez l'adresse affichée en haut de la page Realtime Database.

Ces valeurs ne sont pas secrètes : la protection vient des règles de l'étape 3.

## 2. Mettre en ligne avec GitHub Pages
Dans le dépôt GitHub (public) : **Settings > Pages > Deploy from a branch**, branche `main`, dossier `/docs`, puis **Save**. Le lien public s'affiche après une ou deux minutes.

## 3. Installer sur les téléphones
- iPhone : ouvrir le lien dans Safari, Partager > **Sur l'écran d'accueil**.
- Android : ouvrir le lien dans Chrome, menu > **Installer l'application**.

## Tests (développement)
`npm install`, puis `npm test` pour les règles. Parties complètes à deux navigateurs : `npm run emulateur`, servir `docs` sur le port 8080, puis `node tests/partie.cjs`.
