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

  // Secondes laissées aux chefs pour valider leur choix. Ensuite, un joueur (jamais le chef) est tiré au sort.
  echange: { duree: 60 },

  egalite: {
    // Secondes laissées au Tueur à gages pour désigner le Diplomate.
    // Temps écoulé ou mauvais choix : les verts gagnent.
    dureeReflexion: 30,
  },

  blocage: {
    delai: 5,     // secondes pour appuyer sur BLOQUER
    delaiNom: 10, // secondes pour toucher ensuite son prénom, avant que l'action s'applique
  },

  profil: { appuiLong: 0.6, fermeture: 20 }, // secondes
};

export const EQUIPES = {
  vert: { nom: 'Verte', complet: 'Forces spéciales' },
  violet: { nom: 'Violette', complet: 'Milice rebelle' },
};

// equipe : couleur imposée. Sans elle, le rôle existe en un vert et un violet.
export const ROLES = {
  diplomate: { nom: 'Diplomate', equipe: 'vert' },
  tueur: { nom: 'Tueur à gages', equipe: 'violet' },
  agentdouble: { nom: 'Agent double', cartes: ['neutre', 'information'] },
  informateur: { nom: 'Informateur', cartes: ['information', 'interference'] },
  hacker: { nom: 'Hacker', cartes: ['hack'] },
  hommedemain: { nom: 'Homme de main', cartes: ['showus'] },
  veteran: { nom: 'Vétéran', cartes: ['destitution'] },
  grosbras: { nom: 'Gros bras', cartes: ['blocage'] },
  ingenieur: { nom: 'Ingénieur', cartes: ['statistique'] },
};

// limite : parPartie, parManche, parSalle (avec un total), ou un nombre pour chaque manche.
// neutre : la carte NEUTRE de l'Agent double le protège contre cette action.
// bloquable : annoncée à toute la salle, avec le compte à rebours. Sinon, elle est silencieuse.
export const CARTES = {
  neutre: { nom: 'Neutre', effet: 'Cache ta couleur la première fois qu\'on te vise. Se joue toute seule.', limite: { parPartie: 1 }, auto: true },
  information: { nom: 'Information', effet: 'Découvre la couleur d\'un joueur de ta salle.', limite: { parManche: 1 }, cibles: 1, bloquable: true, neutre: true },
  interference: { nom: 'Interférence', effet: 'Découvre en silence la couleur d\'un joueur de l\'autre salle.', limite: { parPartie: 1 }, cibles: 1, autreSalle: true },
  hack: { nom: 'Hack', effet: 'Découvre la couleur ou le rôle d\'un joueur de ta salle.', limite: { parPartie: 1 }, cibles: 1, bloquable: true, choix: { couleur: 'Sa couleur', role: 'Son rôle' } },
  showus: { nom: 'Show us', effet: 'Deux joueurs de ta salle se montrent leur couleur.', limite: { parSalle: 1, total: 2 }, cibles: 2, bloquable: true, neutre: true },
  destitution: { nom: 'Destitution', effet: 'Deviens chef immédiatement.', limite: { parPartie: 1 }, bloquable: true },
  blocage: { nom: 'Blocage', effet: 'Annule une action contre toi ou un joueur de ta salle. Appuie sur BLOQUER pendant l\'annonce.', limite: { parPartie: 1 }, auto: true },
  statistique: { nom: 'Statistique', effet: 'Compte les verts et les violets de ta salle. Interdit de le dire !', limite: { manches: [1, 1, 0] } },
};
