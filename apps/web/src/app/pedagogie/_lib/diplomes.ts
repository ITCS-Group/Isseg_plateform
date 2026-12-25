import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
  type Signataire,
} from "@/components/diplomes/signataire";

/** Rôles conduits à cet espace après la connexion (lib/routes.ts). */
export const ROLES_ESPACE_PEDAGOGIE = ["CHEF_DEPARTEMENT", "DGA_ETUDES"];

/** Seul le chef de département signe : l'API refuse les diplômes à `DGA_ETUDES`. */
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
