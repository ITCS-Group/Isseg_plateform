import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import type { ContenuCourrier, CourrierDetail, RegistreCourrier } from "@/lib/types/courriers";

export const PAGE_COURRIER = "/courrier";

/**
 * Valeurs par défaut de `COURRIER_ROLES_ECRITURE` et `COURRIER_ROLES_LECTURE`
 * (apps/api/src/courrier/courrier.config.ts). `ADMIN` n'y a aucun accès.
 */
const ROLES_ECRITURE = ["SECRETARIAT_CENTRAL"];
export const ROLES_ESPACE_COURRIER: readonly string[] = [...ROLES_ECRITURE, "DIRECTEUR_GENERAL"];

export const peutEnregistrer = (roles: readonly string[]) => ROLES_ECRITURE.some((r) => roles.includes(r));

/** Ce qui distingue les trois registres. */
export const REGISTRES: Record<RegistreCourrier, { label: string; piece: string; correspondant: string | null }> = {
  ARRIVEE: { label: "Courrier arrivé", piece: "Courrier arrivé", correspondant: "Expéditeur" },
  DEPART: { label: "Courrier départ", piece: "Courrier départ", correspondant: "Destinataire" },
  ACTE: { label: "Actes de la Direction générale", piece: "Acte de la Direction générale", correspondant: null },
};

export const CODES_REGISTRES = Object.keys(REGISTRES) as RegistreCourrier[];

export const estRegistre = (valeur: string | null): valeur is RegistreCourrier =>
  CODES_REGISTRES.some((r) => r === valeur);

const RUBRIQUES: Record<string, string> = {
  NOTE_SERVICE: "Note de service",
  CIRCULAIRE: "Circulaire",
  ORDRE_MISSION: "Ordre de mission",
  ORDRE_SERVICE: "Ordre de service",
  ATTESTATION: "Attestation",
  CORRESPONDANCE: "Correspondance",
  AUTRE: "Autre",
};

/** Libellé d'une rubrique ; un code ajouté à la configuration reste lisible. */
export function libelleRubrique(code: string): string {
  const mots = code.toLowerCase().replace(/_/g, " ");
  return RUBRIQUES[code] ?? mots.charAt(0).toUpperCase() + mots.slice(1);
}

/** Première année des registres électroniques. */
const PREMIERE_ANNEE = 2026;

/** Années à proposer au filtre, la plus récente d'abord. */
export function anneesRegistre(): number[] {
  const derniere = Math.max(new Date().getFullYear(), PREMIERE_ANNEE);
  return Array.from({ length: derniere - PREMIERE_ANNEE + 1 }, (_, i) => derniere - i);
}

const CHAMPS: Record<keyof ContenuCourrier, string> = {
  rubrique: "Rubrique",
  objet: "Objet",
  correspondant: "Correspondant",
  numeroOrigine: "Numéro d'origine",
  dateCourrier: "Date du courrier",
  observations: "Observations",
};

function direValeur(champ: keyof ContenuCourrier, valeur: string | null | undefined): string {
  if (!valeur) return "vide";
  if (champ === "rubrique") return libelleRubrique(valeur);
  return champ === "dateCourrier" ? formatDate(valeur) : valeur;
}

/** Enregistrement, corrections (valeurs avant et après), annulation. */
export function etapesCourrier(c: CourrierDetail) {
  return [
    { label: `Enregistré sous le numéro ${c.numero}`, le: c.createdAt },
    ...c.corrections.map(({ motif, avant, apres, createdAt }) => ({
      label: "Corrigé",
      le: createdAt,
      detail: [
        `Motif : ${motif}`,
        ...(Object.keys(apres) as (keyof ContenuCourrier)[]).map(
          (champ) =>
            `${CHAMPS[champ] ?? champ} : ${direValeur(champ, avant[champ])} → ${direValeur(champ, apres[champ])}`,
        ),
      ].join("\n"),
    })),
    ...(c.annuleLe ? [{ label: "Annulé", le: c.annuleLe, detail: c.motifAnnulation }] : []),
  ];
}
