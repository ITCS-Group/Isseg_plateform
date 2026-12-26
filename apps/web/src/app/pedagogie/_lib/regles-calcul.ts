import type { ModeArrondi, NoteManquante, RegleRattrapage } from "@/lib/types/regles-calcul";

export const PAGE_REGLES = "/pedagogie/regles-calcul";
export const PAGE_MAQUETTES = "/pedagogie/maquettes";

/** Seul rôle qui saisit les règles et les maquettes (`@Roles` des deux contrôleurs). */
export const ROLES_REGLES = ["DGA_ETUDES"];

/** Miroirs des bornes de ParametresCalculDto et MaquetteCoursDto. */
export const VALEUR_MAX = 999;
export const MENTIONS_MAX = 10;
export const MENTION_LIBELLE_MAX = 50;

export const ARRONDIS: Record<ModeArrondi, string> = {
  DEMI_SUPERIEUR: "Au plus proche, 5 vers le haut",
  DEMI_PAIR: "Au plus proche, 5 vers le chiffre pair",
  TRONCATURE: "Décimales en trop supprimées",
};

export const RATTRAPAGES: Record<RegleRattrapage, string> = {
  MEILLEURE_MOYENNE: "La meilleure des deux moyennes est gardée",
  REMPLACE_MOYENNE_COURS: "Le rattrapage remplace la moyenne du cours",
  REMPLACE_EXAMEN: "Le rattrapage remplace la note d'examen",
};

export const NOTES_MANQUANTES: Record<NoteManquante, string> = {
  COURS_INCOMPLET: "Le cours reste sans résultat tant que la note manque",
  NOTE_ZERO: "La note manquante compte pour zéro",
};

/** Nombre au format français, sans zéro inutile. */
export const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
