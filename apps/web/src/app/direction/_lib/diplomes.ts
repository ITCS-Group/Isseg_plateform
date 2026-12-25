import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
  type Signataire,
} from "@/components/diplomes/signataire";

/** Rôle de l'espace, valeur par défaut de `DIPLOME_ROLES_SIGNATURE_DIRECTION`. */
export const ROLES_ESPACE_DIRECTION = ["DIRECTEUR_GENERAL"] as const;

/** Seconde signature, qui numérote le diplôme. */
export const SIGNATAIRE_DIRECTION: Signataire = {
  base: "/direction/diplomes",
  aSigner: "SIGNE_DEPARTEMENT",
  signature: "signature-direction",
  badges: {
    SIGNE_DEPARTEMENT: { label: "À signer", className: BADGE_A_FAIRE },
    ELABORE: { label: "Attend le département", className: BADGE_NEUTRE },
    SIGNE_DIRECTION: { label: "Signé, à remettre", className: BADGE_FAVORABLE },
    DELIVRE: { label: "Délivré", className: BADGE_FAVORABLE },
    REJETE: { label: "Rejeté", className: BADGE_DEFAVORABLE },
    ANNULE: { label: "Annulé", className: BADGE_DEFAVORABLE },
  },
  description: "Élaborés par la Scolarité, signés par le chef de département, puis par vous.",
  aucun: "Aucun diplôme élaboré.",
  portee:
    "Votre signature attribue au diplôme son numéro définitif et lance l'édition du PDF. Elle ne se retire pas : seule une annulation motivée par la Scolarité reste possible ensuite.",
  succes: "Diplôme signé. La Scolarité le remettra au titulaire.",
  sansNumero: "Attribué à votre signature",
  litPdf: true,
};
