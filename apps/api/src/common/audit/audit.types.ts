import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma/prisma.service';

/**
 * Client accepté par AuditService.
 *
 * `Prisma.TransactionClient` est le type du `tx` fourni par `$transaction`.
 * Accepter les deux permet d'écrire l'audit DANS la transaction métier quand
 * l'atomicité est requise, et hors transaction sinon.
 */
export type AuditWriteClient = PrismaService | Prisma.TransactionClient;

/**
 * Actions métier génériques. Volontairement disjointes des actions
 * d'authentification de `AuditAction`, qui restent écrites par AuthService.
 *
 * `READ` ne sert QUE pour la consultation de données sensibles (notes non
 * publiées, données financières, futur dossier médical — règle § 5.3 de
 * `docs/REGLES_IMPLEMENTATION.md`), jamais pour des lectures ordinaires :
 * journaliser toutes les lectures noierait les consultations qui comptent et
 * alourdirait chaque requête. Passer par `AuditService.recordConsultation`.
 */
export type AuditActionMetier = 'CREATE' | 'UPDATE' | 'DELETE' | 'READ';

/**
 * Entités auditables.
 *
 * C'est ici que se trouve la sécurité de typage : `AuditLog.entity` est une
 * colonne texte libre en base, pour ne pas imposer une migration à chaque
 * nouvelle entité, mais aucun appelant ne peut écrire une valeur hors de cette
 * union. Ajouter une entité = ajouter une ligne ici, sans migration.
 */
export type AuditEntity =
  // Identity
  | 'Utilisateur'
  | 'Role'
  | 'Permission'
  // Bibliothèque
  | 'Ouvrage'
  | 'Emprunt'
  | 'Reservation'
  | 'DocumentAcademique'
  | 'Abonne'
  // Pédagogie
  | 'CoursScenarise'
  | 'CoursClasse'
  | 'Epreuve'
  | 'NoteEtudiant'
  | 'LotNotes'
  // Preuve de communication des notes publiées (N-04) : première consultation
  // par l'étudiant (UPDATE de `consulteLe`).
  | 'CommunicationNotesEtudiant'
  // Présentation des notes aux étudiants avant la section (N-02b) : réponse
  // d'un étudiant, traitement d'une contestation (UPDATE).
  | 'ReponsePresentationEtudiant'
  // Réclamation sur des notes publiées (N-05) : dépôt (CREATE), décision
  // (UPDATE), consultation (READ). Le motif n'est jamais copié dans le journal.
  | 'ReclamationNotes'
  // Correction des notes après publication (N-06) : demande (CREATE),
  // décision (UPDATE), consultations (READ).
  | 'CorrectionNotes'
  // Calcul des résultats annuels (N-07) : paramètres par filière et par
  // année, maquette (coefficient, crédits) d'un cours d'une classe.
  | 'ParametresCalculResultats'
  | 'MaquetteCoursClasse'
  // Scolarité
  | 'Etudiant'
  | 'Abandon'
  | 'DossierInscription'
  // Statut de régularité d'un étudiant (donnée financière, consultation
  // seulement) ; entityId = matricule ISSEG consulté.
  | 'RegulariteEtudiant'
  // Référentiels académiques
  | 'Departement'
  | 'SectionAcademique'
  | 'Filiere'
  | 'Classe'
  | 'AnneeUniversitaire'
  // Référentiel des locaux (bâtiments, salles)
  | 'Local'
  // Référentiel du personnel (jamais de salaire dans les détails)
  | 'Personnel'
  | 'Enseignant'
  | 'Technicien'
  // Support informatique
  | 'Requete'
  | 'Poste'
  | 'CoursSupportIT'
  | 'InscriptionCoursSupportIT'
  | 'Intervention'
  // Notifications
  | 'Notification'
  // Stockage de fichiers (dépôt : CREATE ; téléchargement : READ)
  | 'FichierStocke'
  // Relance manuelle d'une synchronisation Moodle (CREATE) ; entityId = UUID
  // du compte ou du cours-classe resynchronisé.
  | 'SynchronisationMoodle'
  // Relais d'outbox : relance manuelle d'un événement FAILED (UPDATE)
  | 'OutboxEvent'
  // Numérotation contrôlée et documents générés (B-06)
  | 'RegistreNumerotation'
  | 'DocumentGenere'
  // Preuves de paiement Parcoursup des dossiers d'inscription (S-01b)
  | 'PreuvePaiementParcoursup'
  // Imports Parcoursup (S-02) : dépôt (CREATE), validation, application, mise
  // à l'écart et abandon (UPDATE), consultation des lignes (READ). Jamais les
  // valeurs des lignes.
  | 'ImportParcoursup'
  // Congés académiques (S-06)
  | 'CongeAcademique'
  // Signalements d'état civil et de bourse (S-09) : dépôt (CREATE),
  // transmission et clôture (UPDATE). Ni exposé ni valeurs dans le journal.
  | 'SignalementScolarite'
  // Documents officiels (S-05) : demandes d'attestation, de certificat et de
  // relevé (CREATE, puis UPDATE à chaque étape) et diplômes (élaboration,
  // signatures, rejet, délivrance). Ni usage déclaré ni identité dans le journal.
  | 'DemandeDocument'
  | 'Diplome'
  // Authentification des diplômes (S-08) : demande (CREATE), scan, conclusion
  // et classement (UPDATE), comparaisons consultées. Ni identité ni motif.
  | 'DemandeAuthentification'
  // Messagerie interne (CREATE) : jamais le contenu dans le journal
  | 'MessageInterne'
  // Diffusions ciblées à un rôle, un département ou une section (B-07)
  | 'Diffusion'
  // Registres du Secrétariat central (C-01)
  | 'Courrier'
  // Engagements de dépense (F-02)
  | 'EngagementDepense'
  // Liquidations et mandats de paiement (F-04)
  | 'LiquidationDepense'
  | 'MandatPaiement'
  // Plans de passation et marchés publics (F-06)
  | 'PlanPassation'
  | 'LignePlanPassation'
  | 'Marche'
  // Types de dépense et pièces exigées (F-03)
  | 'TypeDepense'
  // Ordres de recettes et subventions trimestrielles (F-05)
  | 'OrdreRecettes'
  | 'SubventionTrimestrielle'
  // Installation des étudiants en section (S-04)
  | 'InstallationEtudiant'
  // Pièces requises des dossiers d'inscription (S-03)
  | 'PieceRequise'
  | 'PieceDossier'
  // Instances des circuits paramétrables (C-04)
  | 'InstanceCircuit'
  // Éditions universitaires (E-01) : enregistrement (CREATE), puis UPDATE à
  // chaque étape. Ni nom de lecteur ni commentaire dans le journal.
  | 'Publication'
  // Certifications du CIP : ni identité du participant ni motif dans le journal
  | 'SessionCertifiante'
  | 'ParticipantCertification'
  // Laboratoires : matériel, stocks et séances de travaux pratiques
  | 'Laboratoire'
  | 'EquipementLaboratoire'
  | 'ConsommableLaboratoire'
  | 'MouvementConsommable'
  | 'SeanceTp'
  // Mémoires de fin d'études (R-01) : proposition (CREATE), puis UPDATE à
  // chaque étape
  | 'Memoire'
  // Demandes de travaux, maintenance des bâtiments (MB-01)
  | 'DemandeTravaux'
  // Énergie : groupes électrogènes, relevés de carburant, coupures (MB-02)
  | 'GroupeElectrogene'
  | 'ReleveCarburant'
  | 'CoupureCourant'
  | 'SemestreAcademique'
  | 'CreneauCours'
  // Admission en master : ni identité du candidat ni motif dans le journal
  | 'CampagneAdmission'
  | 'CandidatureMaster'
  // Projets d'actes et modèles de rédaction (C-03)
  | 'ProjetActe'
  | 'ModeleActe';

/** Une entrée d'audit métier. */
export interface AuditEntry {
  action: AuditActionMetier;
  /** Type de l'entité cible. */
  entity: AuditEntity;
  /** Identifiant de l'entité cible. Pour un DELETE, il doit être capturé AVANT la suppression. */
  entityId: string;
  /**
   * Acteur de l'action. `null` est accepté (tâche système, seed), mais doit
   * rester l'exception : un audit sans acteur ne répond pas à « qui ».
   */
  actorId?: string | null;
  /** Contexte complémentaire. Assaini avant écriture, cf. AuditService. */
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Une consultation de données sensibles : l'action est toujours `READ`.
 *
 * Une seule entrée par requête, jamais une par ligne renvoyée. Pour une
 * lecture de détail, `entityId` est l'identifiant consulté ; pour une liste,
 * l'identifiant du périmètre filtré (épreuve, inscription…), sinon
 * `CONSULTATION_SANS_PERIMETRE`. Les filtres et le nombre de lignes renvoyées
 * vont dans `details`.
 */
export type AuditConsultationEntry = Omit<AuditEntry, 'action'>;

/** `entityId` d'une consultation de liste sans périmètre filtré. */
export const CONSULTATION_SANS_PERIMETRE = '*';
