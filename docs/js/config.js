// TOUTES LES RÈGLES RÉGLABLES DU JEU SONT ICI.
export const REGLES = {
  // Durée des manches, en secondes (manche 1, 2, 3)
  manches: { normal: [180, 300, 420], essai: [30, 40, 50] },

  joueurs: { min: 6, max: 20, minParSalle: 2 },

  // « bloquer » empêche de démarrer, « avertir » affiche seulement un message.
  controles: {
    normal: { nombre: 'bloquer', parite: 'bloquer', paires: 'bloquer' },
    essai: { nombre: 'avertir', parite: 'avertir', paires: 'avertir' },
  },

  egalite: {
    // PAS ENCORE DÉCIDÉ. null = l'application le dit et laisse les joueurs trancher.
    // Valeurs prévues : 'designe' (il désigne quand même), 'vert' ou 'violet' (équipe gagnante).
    tueurDansAutreSalle: null,
    // PAS ENCORE DÉCIDÉ. null = pas de limite de temps affichée.
    dureeReflexion: null,
  },
};

export const EQUIPES = {
  vert: { nom: 'Verte', complet: 'Forces spéciales' },
  violet: { nom: 'Violette', complet: 'Milice rebelle' },
};

// equipe : couleur imposée. Sans elle, le rôle existe en un vert et un violet.
export const ROLES = {
  diplomate: { nom: 'Diplomate', equipe: 'vert' },
  tueur: { nom: 'Tueur à gages', equipe: 'violet' },
  agentdouble: { nom: 'Agent double' },
  informateur: { nom: 'Informateur' },
  hacker: { nom: 'Hacker' },
  hommedemain: { nom: 'Homme de main' },
  veteran: { nom: 'Vétéran' },
  grosbras: { nom: 'Gros bras' },
  ingenieur: { nom: 'Ingénieur' },
};
