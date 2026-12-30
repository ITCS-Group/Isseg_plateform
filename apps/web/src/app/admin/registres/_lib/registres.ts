/** Registres que l'API attend (constantes `REGISTRE_*` et `REGISTRES_NUMEROTATION_COURRIER`). */
export interface RegistreAttendu {
  code: string;
  /** Libellé proposé : il s'affiche lors de la vérification publique d'un document. */
  libelle: string;
  /** Ce qui est refusé tant que le registre manque ou reste suspendu. */
  sert: string;
}

export const REGISTRES_ATTENDUS: readonly RegistreAttendu[] = [
  { code: "RELEVE_NOTES", libelle: "Relevés de notes", sert: "Délivrer un relevé de notes" },
  { code: "ATTESTATIONS", libelle: "Attestations", sert: "Délivrer une attestation" },
  { code: "CERTIFICATS_SCOLARITE", libelle: "Certificats de scolarité", sert: "Délivrer un certificat de scolarité" },
  {
    code: "ATTESTATIONS_SUPPORT_IT",
    libelle: "Attestations de formation informatique",
    sert: "Délivrer l'attestation d'une formation du service informatique",
  },
  { code: "DIPLOMES", libelle: "Diplômes", sert: "Délivrer un diplôme" },
  { code: "COURRIER_ARRIVEE", libelle: "Courrier arrivé", sert: "Enregistrer un courrier arrivé" },
  { code: "COURRIER_DEPART", libelle: "Courrier départ", sert: "Enregistrer un courrier départ" },
  {
    code: "ACTES_DG",
    libelle: "Actes de la Direction générale",
    sert: "Enregistrer un acte et signer un projet d'acte",
  },
  { code: "ENGAGEMENTS_DEPENSE", libelle: "Engagements de dépense", sert: "Transmettre un dossier d'engagement" },
  { code: "LIQUIDATIONS", libelle: "Bons de liquidation", sert: "Établir un bon de liquidation" },
  { code: "ORDRES_RECETTES", libelle: "Ordres de recettes", sert: "Émettre un ordre de recettes" },
  { code: "PUBLICATIONS", libelle: "Publications universitaires", sert: "Numéroter une publication" },
];

export const usageRegistre = (code: string) => REGISTRES_ATTENDUS.find((r) => r.code === code)?.sert;

/** Miroirs de CreerRegistreDto (API). */
export const LIBELLE_MIN = 2;
export const LIBELLE_MAX = 120;
export const PREFIXE_MAX = 20;
export const CHIFFRES = [3, 4, 5, 6, 7, 8, 9];
export const CHIFFRES_PAR_DEFAUT = 5;
const FORME_PREFIXE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

export const prefixeValide = (prefixe: string) => FORME_PREFIXE.test(prefixe);

/** Même forme que `formaterNumero` (API) : préfixe, année, séquence. */
export const exempleNumero = (prefixe: string, chiffres: number, sequence = 1) =>
  `${prefixe}-${new Date().getFullYear()}-${String(sequence).padStart(chiffres, "0")}`;
