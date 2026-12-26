import type { Diffusion, PublicCible, StatutAccuse, TypeCible } from "@/lib/types/diffusions";

export const TYPES_CIBLE: Record<TypeCible, string> = {
  ROLE: "Une fonction",
  DEPARTEMENT: "Un département",
  SECTION: "Une section",
};

export const PUBLICS: Record<PublicCible, string> = {
  PERSONNEL: "Personnel",
  ETUDIANTS: "Étudiants",
  TOUS: "Personnel et étudiants",
};

export const STATUTS_ACCUSE: Record<StatutAccuse, string> = {
  NON_ACCUSE: "Accusé attendu",
  ACCUSE: "Accusé reçu",
  NON_LU: "Pas encore lu",
  LU: "Lu",
};

const ROLES: Record<string, string> = {
  ADMIN: "Administrateurs",
  SUPER_ADMIN: "Super-administrateurs",
  SCOLARITE: "Scolarité",
  ENSEIGNANT: "Enseignants",
  CHEF_DEPARTEMENT: "Chefs de département",
  CHEF_SECTION: "Chefs de section",
  SECRETAIRE_DEPARTEMENT: "Secrétaires de département",
  DGA_ETUDES: "DGA Études",
  DGA_RECHERCHE: "DGA Recherche",
  DIRECTEUR_GENERAL: "Directeur général",
  SECRETARIAT_CENTRAL: "Secrétariat central",
  DAF: "DAF",
  CONTROLEUR_FINANCIER: "Contrôleur financier",
  AGENT_COMPTABLE: "Agent comptable",
  COMPTABLE: "Comptables",
  RH: "Ressources humaines",
  RESPONSABLE_MARCHES: "Responsable des marchés",
  CHARGE_TRAVAUX: "Chargé des travaux",
  BIBLIOTHECAIRE: "Bibliothécaires",
  RESPONSABLE_BIBLIOTHEQUE: "Responsable de la bibliothèque",
  RESPONSABLE_NUMERISATION: "Responsable de la numérisation",
  DIRECTEUR_INNOVATION: "Directeur de l'innovation",
  RESPONSABLE_PUBLICATIONS: "Responsable des publications",
  RESPONSABLE_IT: "Responsable informatique",
  TECHNICIEN: "Techniciens",
  ETUDIANT: "Étudiants",
  PARENT: "Parents",
};

/** Nom d'une cible ; un rôle créé depuis garde son code. */
export const libelleCible = (type: TypeCible, libelle: string) =>
  type === "ROLE" ? (ROLES[libelle] ?? libelle) : libelle;

export const direCible = (d: Pick<Diffusion, "typeCible" | "cibleLibelle" | "publicCible">) =>
  `${libelleCible(d.typeCible, d.cibleLibelle)}${d.publicCible ? ` · ${PUBLICS[d.publicCible]}` : ""}`;
