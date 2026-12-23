import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { ResultatAnnuelCalcule } from '../resultats-annuels/calcul-resultats';

/**
 * Données figées d'un relevé de notes annuel (chantier N-08).
 *
 * C'est le CONTRAT avec le modèle `RELEVE_NOTES_V1` du worker
 * (apps/worker/src/documents-pdf/modeles.ts) : le worker ne lit rien d'autre
 * et ne calcule rien. Toute valeur affichée est donc préparée ici :
 * moyennes et coefficients en texte à nombre de décimales fixe (point
 * décimal ; le worker les affiche avec une virgule), dates au format
 * AAAA-MM-JJ. Modifier cette forme impose une nouvelle version du modèle
 * (`RELEVE_NOTES_V2`), jamais une modification de la V1 : un document garde
 * à vie le modèle avec lequel il a été demandé.
 */

/** Registre de numérotation des relevés (créé par l'ADMIN, préfixe choisi par l'ISSEG). */
export const REGISTRE_RELEVE_NOTES = 'RELEVE_NOTES';
/** Modèle versionné, connu du worker. */
export const MODELE_RELEVE_NOTES = 'RELEVE_NOTES_V1';
/** Objet métier documenté : l'inscription de l'étudiant pour l'année. */
export const ENTITE_RELEVE_NOTES = 'Inscription';

export interface CoursReleve {
  code: string;
  titre: string;
  coefficient: string;
  credits: number;
  /** Moyenne finale du cours (après rattrapage éventuel). */
  moyenne: string;
  /** Session dont la note est retenue. */
  session: 'NORMALE' | 'RATTRAPAGE';
  resultat: 'VALIDE' | 'NON_VALIDE';
  creditsAcquis: number;
}

export interface DonneesReleveNotes {
  etudiant: {
    nom: string;
    prenom: string;
    matricule: string;
    ine: string | null;
    dateNaissance: string;
  };
  annee: string;
  filiere: { code: string; nom: string };
  classe: { libelle: string; niveau: string };
  cours: CoursReleve[];
  moyenneGenerale: string | null;
  mention: string | null;
  creditsValides: number;
  creditsInscrits: number;
  /** Numéro du relevé précédent de la même inscription que celui-ci remplace. */
  remplace: string | null;
  /**
   * Empreinte SHA-256 des résultats figés (tout sauf `remplace` et
   * l'empreinte elle-même) : deux demandes sur des résultats identiques
   * désignent le même relevé.
   */
  empreinteResultats: string;
}

/** Ce que le relevé lit de l'inscription. */
export interface InscriptionReleve {
  etudiant: {
    matriculeUnique: string | null;
    ine: string | null;
    dateNaissance: Date;
    utilisateur: { nom: string; prenom: string };
  };
  anneeUniversitaire: { libelle: string };
  classe: { libelle: string; niveau: string; filiere: { code: string; nom: string } };
}

function fixe(valeur: Prisma.Decimal, decimales: number): string {
  return valeur.toFixed(decimales);
}

/**
 * Construit les données figées d'un relevé. Le résultat doit être complet
 * (tous les cours calculés) et l'étudiant avoir un matricule : contrôles du
 * service, rappelés ici par une erreur de programmation.
 */
export function construireDonneesReleve(
  inscription: InscriptionReleve,
  resultat: ResultatAnnuelCalcule,
  decimales: number,
  remplace: string | null,
): DonneesReleveNotes {
  const matricule = inscription.etudiant.matriculeUnique;
  if (!resultat.complet || !matricule) {
    throw new Error('Relevé impossible : résultat incomplet ou matricule absent');
  }

  const cours: CoursReleve[] = resultat.cours.map((c) => {
    if (c.moyenne === null || c.coefficient === null || c.credits === null) {
      throw new Error(`Relevé impossible : cours ${c.codeCours} non calculé`);
    }
    return {
      code: c.codeCours,
      titre: c.titre,
      coefficient: fixe(c.coefficient, 2),
      credits: c.credits,
      moyenne: fixe(c.moyenne, decimales),
      session: c.rattrapageApplique ? 'RATTRAPAGE' : 'NORMALE',
      resultat: c.statut === 'VALIDE' ? 'VALIDE' : 'NON_VALIDE',
      creditsAcquis: c.creditsAcquis,
    };
  });

  const resultats = {
    etudiant: {
      nom: inscription.etudiant.utilisateur.nom,
      prenom: inscription.etudiant.utilisateur.prenom,
      matricule,
      ine: inscription.etudiant.ine,
      dateNaissance: inscription.etudiant.dateNaissance.toISOString().slice(0, 10),
    },
    annee: inscription.anneeUniversitaire.libelle,
    filiere: { code: inscription.classe.filiere.code, nom: inscription.classe.filiere.nom },
    classe: { libelle: inscription.classe.libelle, niveau: inscription.classe.niveau },
    cours,
    moyenneGenerale: resultat.moyenneGenerale === null ? null : fixe(resultat.moyenneGenerale, decimales),
    mention: resultat.mention,
    creditsValides: resultat.creditsValides,
    creditsInscrits: resultat.creditsInscrits,
  };
  return { ...resultats, remplace, empreinteResultats: empreinte(resultats) };
}

/** SHA-256 de la sérialisation JSON (ordre des clés fixé par la construction). */
function empreinte(valeur: unknown): string {
  return createHash('sha256').update(JSON.stringify(valeur)).digest('hex');
}
