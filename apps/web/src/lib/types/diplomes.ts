import type { ActionDiplome, Diplome, DiplomeDetail } from "@/lib/types/documents-etudiant";

// Miroirs partiels de apps/api/src/scolarite/documents-officiels/dto/diplomes.dto.ts

/** Ligne de GET /diplomes, pour la Scolarité et les signataires. */
export interface DiplomeInstruit extends Diplome {
  etudiant: { id: string; matricule: string | null; nom: string; prenom: string };
  signatureDepartement: { le: string } | null;
  signatureDirection: { le: string } | null;
  /** Verrou optimiste, renvoyé avec chaque action. */
  version: number;
}

/** GET /diplomes/:id. */
export interface DiplomeInstruitDetail
  extends DiplomeInstruit,
    Pick<DiplomeDetail, "delivreLe" | "remisA" | "motifRejet" | "motifAnnulation"> {
  /** Contenu arrêté à l'élaboration, imprimé tel quel : l'objet des signatures. */
  donnees: {
    intitule: string;
    mention: string | null;
    etudiant: {
      nom: string;
      prenom: string;
      /** Date seule, AAAA-MM-JJ. */
      dateNaissance: string;
      matricule: string | null;
      ine: string | null;
    };
    anneeUniversitaire: string;
    filiere: { code: string; nom: string };
    departement: string;
  };
  journal: { action: ActionDiplome; motif: string | null; createdAt: string }[];
}
