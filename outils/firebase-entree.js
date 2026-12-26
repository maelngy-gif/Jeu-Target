// Seulement ce dont l'application se sert. Regénérer avec : npm run bundle
export { initializeApp } from 'firebase/app';
export { getDatabase, connectDatabaseEmulator, ref, get, onValue, set, runTransaction, onDisconnect, serverTimestamp } from 'firebase/database';
