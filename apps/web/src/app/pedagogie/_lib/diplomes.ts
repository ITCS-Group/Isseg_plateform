import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
  type Signataire,
} from "@/components/diplomes/signataire";
import { ROLES_DEPOT_DEPARTEMENT } from "./depots";
import { ROLES_VALIDATION_NOTES } from "./lots-notes";

/**
 * Validateurs du circuit des notes, et secrétariat de département pour les notes
 * publiées. Le directeur général a son propre espace et vient ici pour les
 * notes, dont l'API y adresse toutes les notifications.
 */
export const ROLES_ESPACE_PEDAGOGIE = [...ROLES_VALIDATION_NOTES, ...ROLES_DEPOT_DEPARTEMENT];

/** Seul le chef de département signe : l'API refuse les diplômes aux autres rôles de l'espace, hors direction. */
export const ROLES_SIGNATURE_DEPARTEMENT = ["CHEF_DEPARTEMENT"];

/** Première signature, limitée par l'API au département que le compte dirige. */
export const SIGNATAIRE_DEPARTEMENT: Signataire = {
  base: "/pedagogie/diplomes",
  aSigner: "ELABORE",
  signature: "signature-departement",
  badges: {
    ELABORE: { label: "À signer", className: BADGE_A_FAIRE },
    SIGNE_DEPARTEMENT: { label: "Attend la direction", className: BADGE_NEUTRE },
    SIGNE_DIRECTION: { label: "Signé, à remettre", className: BADGE_FAVORABLE },
    DELIVRE: { label: "Délivré", className: BADGE_FAVORABLE },
    REJETE: { label: "Rejeté", className: BADGE_DEFAVORABLE },
    ANNULE: { label: "Annulé", className: BADGE_DEFAVORABLE },
  },
  description: "Diplômes de votre département, élaborés par la Scolarité. Vous signez avant la direction.",
  // L'API renvoie aussi une liste vide à un compte qui ne dirige aucun département.
  aucun:
    "Aucun diplôme dans votre département. Si vous en attendiez, demandez à l'administrateur de vérifier que vous en êtes bien le directeur dans l'application.",
  portee:
    "Votre signature transmet le diplôme à la direction, qui le signe à son tour. Vous ne pourrez plus la retirer ni refuser ce diplôme.",
  succes: "Diplôme signé. La direction doit le signer à son tour.",
  sansNumero: "Attribué à la signature de la direction",
  litPdf: false,
};
