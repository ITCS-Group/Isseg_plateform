// Miroirs partiels de apps/api/src/laboratoires/dto/laboratoires.dto.ts

export interface Laboratoire {
  id: string;
  code: string;
  libelle: string;
  /** Faux : plus aucune saisie, historique conservé. */
  actif: boolean;
  /** Verrou optimiste, à renvoyer avec chaque modification. */
  version: number;
  local: { id: string; code: string; libelle: string; batiment: string } | null;
  responsable: { id: string; nom: string; prenom: string } | null;
  /** Le compte connecté peut saisir matériel, stocks et séances. */
  peutSaisir: boolean;
}

/** GET /laboratoires/:id, et réponse de chaque enregistrement de la fiche. */
export interface LaboratoireDetail extends Laboratoire {
  equipements: number;
  equipementsEnPanne: number;
  consommables: number;
  consommablesSousSeuil: number;
}

/** Corps de POST /laboratoires (avec `code`) et de PUT /laboratoires/:id (avec `actif` et `version`). */
export interface LaboratoireSaisie {
  code?: string;
  libelle: string;
  localId: string | null;
  responsableId: string | null;
  actif?: boolean;
}

export interface EquipementSaisie {
  designation: string;
  /** 0 : sorti de l'inventaire. */
  quantite: number;
  enPanne: number;
  observations: string | null;
}

export interface Equipement extends EquipementSaisie {
  id: string;
  version: number;
}

export interface ConsommableSaisie {
  designation: string;
  unite: string;
  /** Texte décimal, comme toutes les quantités ; `null` : aucune alerte. */
  seuilAlerte: string | null;
}

export interface Consommable extends ConsommableSaisie {
  id: string;
  laboratoireId: string;
  stock: string;
  sousSeuil: boolean;
  version: number;
}

export type TypeMouvement = "ENTREE" | "SORTIE";

export interface Mouvement {
  id: string;
  type: TypeMouvement;
  /** AAAA-MM-JJ. */
  date: string;
  quantite: string;
  motif: string | null;
  /** Séance qui a consommé ; une telle sortie s'annule avec la séance. */
  seance: { id: string; intitule: string } | null;
  annuleLe: string | null;
  motifAnnulation: string | null;
}

/** Réponse de la saisie et de l'annulation d'un mouvement. */
export interface MouvementEtStock {
  mouvement: Mouvement;
  consommable: Consommable;
}

export interface ClasseLaboratoire {
  id: string;
  codeClasse: string;
  libelle: string;
}

export interface SeanceTp {
  id: string;
  date: string;
  /** HH:MM. */
  debut: string;
  fin: string;
  intitule: string;
  classe: ClasseLaboratoire | null;
  effectif: number;
  observations: string | null;
  annuleeLe: string | null;
  motifAnnulation: string | null;
  consommations: { consommableId: string; designation: string; unite: string; quantite: string }[];
}

export interface BilanLaboratoire {
  du: string;
  au: string;
  seances: number;
  minutes: number;
  participations: number;
  parClasse: { classe: ClasseLaboratoire | null; seances: number; participations: number }[];
  consommables: {
    id: string;
    designation: string;
    unite: string;
    entrees: string;
    /** Consommé en séance. */
    seances: string;
    autresSorties: string;
    /** Stock du jour, pas celui de la fin de période. */
    stock: string;
  }[];
  /** Peut dépasser la longueur de la liste, limitée par l'API. */
  consommablesTotal: number;
  equipementsQuantite: number;
  equipementsEnPanne: number;
}
