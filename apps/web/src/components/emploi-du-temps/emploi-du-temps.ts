/**
 * Types miroir des DTO de l'emploi du temps
 * (apps/api/src/emploi-du-temps/dto/emploi-du-temps.dto.ts) et calculs de
 * dates. Les dates circulent en « AAAA-MM-JJ », sans heure ni fuseau, et se
 * calculent en UTC, comme côté API.
 */
export const API_EMPLOIS_DU_TEMPS = "/emplois-du-temps";
export const PAGE_EMPLOIS_PEDAGOGIE = "/pedagogie/emplois-du-temps";
export const PAGE_EMPLOIS_SCOLARITE = "/scolarite/emplois-du-temps";
export const PAGE_SEMESTRES = `${PAGE_EMPLOIS_SCOLARITE}/semestres`;

/**
 * Valeur par défaut de `EMPLOI_DU_TEMPS_ROLES_SAISIE` : les autres comptes de
 * l'espace Scolarité (ADMIN) consultent seulement.
 */
export const ROLES_SAISIE_EMPLOI: readonly string[] = ["SCOLARITE"];

/** Consultation dans l'espace Pédagogie ; l'API limite les chefs et les secrétaires à leur périmètre. */
export const ROLES_LECTURE_EMPLOI = ["DGA_ETUDES", "CHEF_DEPARTEMENT", "CHEF_SECTION", "SECRETAIRE_DEPARTEMENT"];

/** Classe dont le compte peut lire l'emploi du temps. */
export interface ClasseEmploi {
  id: string;
  code: string;
  libelle: string;
}

export interface Semestre {
  id: string;
  anneeId: string;
  anneeLibelle: string;
  anneeActive: boolean;
  numero: number;
  dateDebut: string;
  dateFin: string;
}

export interface CoursPlacable {
  coursClasseId: string;
  code: string;
  titre: string;
  enseignantId: string;
  enseignantNom: string;
  enseignantPrenom: string;
}

export interface LocalCreneau {
  id: string;
  code: string;
  libelle: string;
  batiment: string;
}

interface Placement {
  heureDebut: string;
  heureFin: string;
  cours: CoursPlacable;
  classe: ClasseEmploi;
  /** Null : salle à attribuer. */
  local: LocalCreneau | null;
}

/** Place d'un cours dans la semaine type d'un semestre. */
export interface Creneau extends Placement {
  id: string;
  semestreId: string;
  /** 1 = lundi … 7 = dimanche. */
  jour: number;
  version: number;
}

/** Une séance datée. Déplacée, elle figure à sa place d'origine (DEPLACEE) et à la nouvelle (REPORT). */
export interface Seance extends Placement {
  creneauId: string;
  date: string;
  statut: "PREVUE" | "ANNULEE" | "DEPLACEE" | "REPORT";
  motif: string | null;
  /** DEPLACEE : où elle a lieu ; REPORT : où elle était prévue. */
  autre: { date: string; heureDebut: string; heureFin: string } | null;
}

export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const JOUR_MS = 86_400_000;
const enDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export const ajouterJours = (iso: string, jours: number): string =>
  new Date(enDate(iso).getTime() + jours * JOUR_MS).toISOString().slice(0, 10);

/** Lundi de la semaine d'une date. */
export const lundiDe = (iso: string): string => ajouterJours(iso, 1 - (enDate(iso).getUTCDay() || 7));

/** Date du jour sur l'appareil. */
export function aujourdhui(): string {
  const d = new Date();
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** « lundi 2 novembre ». */
export const dateLongue = (iso: string): string =>
  enDate(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export const heures = (p: { heureDebut: string; heureFin: string }) => `${p.heureDebut} – ${p.heureFin}`;

export const nomSalle = (local: LocalCreneau | null) =>
  local ? `${local.libelle} (${local.code}), ${local.batiment}` : "Salle à attribuer";

export const nomSemestre = (s: Semestre) => `Semestre ${s.numero} · ${s.anneeLibelle}`;

/** Contrôle commun aux saisies d'horaire ; l'API refuse aussi. */
export const erreurHoraire = (debut: string, fin: string) =>
  debut && fin && fin <= debut ? "L'heure de fin doit être après l'heure de début." : "";
