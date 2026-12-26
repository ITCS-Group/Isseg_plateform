/** Miroirs de apps/api/src/scolarite/installation/dto/installation.dto.ts. */

export interface Installation {
  id: string;
  dateInstallation: string;
  observations: string | null;
  statut: "INSTALLE" | "ANNULEE";
  motifAnnulation: string | null;
  version: number;
}

export interface ClasseResume {
  id: string;
  codeClasse: string;
  libelle: string;
}

/** Inscription active de l'année ; `installation` absente : jamais installé. */
export interface LigneInstallation {
  inscriptionId: string;
  nom: string;
  prenom: string;
  matricule: string | null;
  classe: ClasseResume;
  installation: Installation | null;
}

export interface Effectifs {
  inscrits: number;
  installes: number;
  ecart: number;
}

export interface LigneEcart extends Effectifs {
  classe: ClasseResume;
  filiere: { id: string; code: string };
  /** `null` : filière sans section. */
  section: { id: string; libelle: string } | null;
}

export interface EcartsInstallation {
  annee: { id: string; libelle: string };
  totaux: Effectifs;
  data: LigneEcart[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}
