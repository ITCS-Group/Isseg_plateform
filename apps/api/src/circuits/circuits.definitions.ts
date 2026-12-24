import type { CategorieNotification } from '@prisma/client';

/**
 * Définitions des circuits paramétrables (chantier C-04).
 *
 * Un circuit est une suite ordonnée d'étapes ; chaque étape a une nature, des
 * rôles responsables et un délai. Les définitions vivent dans le code (un
 * module métier y ajoute la sienne) ; les rôles, les délais et l'ordre ou la
 * présence des étapes se surchargent par configuration (`circuits.config.ts`),
 * sans modifier le code.
 */

/**
 * Nature d'une étape, qui fixe les décisions possibles :
 * - `AVIS` : FAVORABLE ou DEFAVORABLE (commentaire obligatoire), consultatif ;
 * - `DECISION` : ACCORDE ou REFUSE (commentaire obligatoire), fixe l'issue ;
 * - `TRAITEMENT` : FAIT (enregistrement, transmission, exécution).
 * Dans tous les cas, l'instance passe ensuite à l'étape suivante.
 */
export type NatureEtapeCircuit = 'AVIS' | 'DECISION' | 'TRAITEMENT';

export interface DefinitionEtapeCircuit {
  /** Code stable de l'étape (majuscules, chiffres, « _ »). */
  code: string;
  libelle: string;
  nature: NatureEtapeCircuit;
  /** Rôles responsables par défaut. */
  roles: readonly string[];
  /** Délai par défaut, en jours calendaires. */
  delaiJours: number;
}

export interface DefinitionCircuit {
  /** Code stable du circuit (majuscules, chiffres, « _ »). */
  code: string;
  libelle: string;
  /** Catégorie des notifications envoyées aux responsables. */
  categorie: CategorieNotification;
  etapes: readonly DefinitionEtapeCircuit[];
}

/**
 * Demande de reprise de cours après abandon — circuit décrit par l'entretien
 * Groupe 2 (Secrétariat central, § 3.6) : étudiant → Secrétariat central →
 * chef de section → chef de département → **DGA Études, qui se prononce** →
 * Secrétariat central → Scolarité.
 *
 * Sourcé : l'ordre des acteurs et le décideur par défaut. HYPOTHÈSES V1 :
 * la nature de chaque étape (avis de la section et du département,
 * traitement par le Secrétariat central et la Scolarité) et tous les délais.
 * Le décideur se change par configuration (`CIRCUIT_REPRISE_COURS_ROLES_DECISION`),
 * l'entretien Groupe 4 désignant le directeur général (décision à faire
 * trancher, REGLES § 7). Le lancement d'une instance à partir d'un abandon et
 * l'effet de l'issue sur l'abandon relèvent de S-07.
 */
export const CIRCUIT_REPRISE_COURS: DefinitionCircuit = {
  code: 'REPRISE_COURS',
  libelle: 'Demande de reprise de cours',
  categorie: 'INSCRIPTION',
  etapes: [
    {
      code: 'ENREGISTREMENT',
      libelle: 'Enregistrement par le Secrétariat central',
      nature: 'TRAITEMENT',
      roles: ['SECRETARIAT_CENTRAL'],
      delaiJours: 2,
    },
    {
      code: 'AVIS_SECTION',
      libelle: 'Avis du chef de section',
      nature: 'AVIS',
      roles: ['CHEF_SECTION'],
      delaiJours: 5,
    },
    {
      code: 'AVIS_DEPARTEMENT',
      libelle: 'Avis du chef de département',
      nature: 'AVIS',
      roles: ['CHEF_DEPARTEMENT'],
      delaiJours: 5,
    },
    {
      code: 'DECISION',
      libelle: 'Décision de la DGA Études',
      nature: 'DECISION',
      roles: ['DGA_ETUDES'],
      delaiJours: 7,
    },
    {
      code: 'TRANSMISSION',
      libelle: 'Transmission par le Secrétariat central',
      nature: 'TRAITEMENT',
      roles: ['SECRETARIAT_CENTRAL'],
      delaiJours: 2,
    },
    {
      code: 'EXECUTION',
      libelle: 'Exécution par la Scolarité',
      nature: 'TRAITEMENT',
      roles: ['SCOLARITE'],
      delaiJours: 5,
    },
  ],
};

/**
 * Demande de congé académique (chantier S-06). Sourcé (analyse des
 * entretiens, § 4.2) : **décision du directeur général**. HYPOTHÈSES V1 :
 * l'avis préalable de la Scolarité (qui constitue le dossier et vérifie les
 * pièces), la nature des étapes et les délais. Le décideur se change par
 * configuration (`CIRCUIT_CONGE_ACADEMIQUE_ROLES_DECISION`). L'issue
 * (accordé, refusé, annulé) est appliquée à la demande par le module des
 * congés (`apps/api/src/scolarite/conges`).
 */
export const CIRCUIT_CONGE_ACADEMIQUE: DefinitionCircuit = {
  code: 'CONGE_ACADEMIQUE',
  libelle: 'Demande de congé académique',
  categorie: 'INSCRIPTION',
  etapes: [
    {
      code: 'AVIS_SCOLARITE',
      libelle: 'Avis de la Scolarité',
      nature: 'AVIS',
      roles: ['SCOLARITE'],
      delaiJours: 5,
    },
    {
      code: 'DECISION',
      libelle: 'Décision du directeur général',
      nature: 'DECISION',
      roles: ['DIRECTEUR_GENERAL'],
      delaiJours: 10,
    },
  ],
};

/** Tous les circuits connus. Un module métier ajoute ici sa définition. */
export const DEFINITIONS_CIRCUITS: readonly DefinitionCircuit[] = [
  CIRCUIT_REPRISE_COURS,
  CIRCUIT_CONGE_ACADEMIQUE,
];
