import type { StatutDocumentGenere } from "./documents-etudiant";

// Miroirs partiels de apps/api/src/certifications/dto/certifications.dto.ts

export interface SessionCertifiante {
  id: string;
  intitule: string;
  /** AAAA-MM-JJ. */
  dateDebut: string;
  dateFin: string;
  /** En % ; `null` : aucune assiduité exigée. */
  assiduiteMinimum: number | null;
  /** Verrou optimiste, à renvoyer avec chaque modification. */
  version: number;
  participants: number;
}

export interface JourneeCertification {
  id: string;
  date: string;
  /** Participants dont la présence est relevée. */
  relevees: number;
  presents: number;
}

/** GET /certifications/sessions/:id, et réponse de chaque enregistrement. */
export interface SessionCertifianteDetail extends SessionCertifiante {
  journees: JourneeCertification[];
  reussites: number;
  certificatsADemander: number;
  /** Faux tant que l'administrateur n'a pas créé le registre des certificats. */
  registreDisponible: boolean;
}

/** Corps de POST /sessions et, avec `version`, de PUT /sessions/:id. */
export type SessionSaisie = Pick<SessionCertifiante, "intitule" | "dateDebut" | "dateFin" | "assiduiteMinimum">;

export interface PresenceParticipant {
  participantId: string;
  nom: string;
  prenom: string;
  /** `null` : pas encore relevée. */
  present: boolean | null;
  /** Résultat prononcé : la présence ne change plus. */
  fige: boolean;
}

/** Corps de POST /sessions/:id/participants et, avec `version`, de PUT /participants/:id. */
export interface IdentiteParticipant {
  nom: string;
  prenom: string;
  dateNaissance: string;
  telephone: string | null;
  email: string | null;
  etablissement: string | null;
}

export interface ParticipantCertification extends IdentiteParticipant {
  id: string;
  sessionId: string;
  /** `null` : pas encore prononcé. */
  reussi: boolean | null;
  motif: string | null;
  decideLe: string | null;
  version: number;
  assiduite: { journees: number; relevees: number; presents: number; taux: number | null };
  /** Ce qui empêche de prononcer la réussite. */
  obstacle: string | null;
  certificat: {
    numero: string;
    statut: StatutDocumentGenere;
    fichierId: string | null;
    revoqueLe: string | null;
  } | null;
}
