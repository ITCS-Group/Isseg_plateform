import { readLoanRules } from '../bibliotheque/common/loan-rules.config';
import { lireConfigPrisma } from '../database/prisma/prisma.config';
import { lireConfigDocuments } from '../documents/documents.config';
import { lireConfigMoodle } from '../lms-moodle/moodle.config';
import { lireConfigCircuitNotes } from '../pedagogie/lot-notes/circuit-notes.config';
import { lireConfigReclamationsNotes } from '../pedagogie/reclamations-notes/reclamations-notes.config';
import { lireConfigCorrectionNotes } from '../pedagogie/correction-notes/correction-notes.config';
import { lireConfigResultats } from '../pedagogie/resultats-annuels/resultats-annuels.config';
import { lireConfigOutbox, lireConfigRedis } from '../outbox/outbox.config';
import { lireConfigLimitation } from '../limitation/limitation.config';
import { lireConfigObservabilite } from '../observabilite/observabilite.config';
import { lireConfigServeurHttp } from './serveur-http.config';
import { lireConfigStockage } from '../storage/storage.config';
import { lireConfigRegularite } from '../scolarite/regularity/regularite.config';
import { lireDelaiReprise } from '../auth/renouvellement.config';
import { lireConfigConges } from '../scolarite/conges/conges.config';
import { lireConfigAuthentificationDiplomes } from '../scolarite/authentification-diplomes/authentification-diplomes.config';
import { lireConfigSignalements } from '../scolarite/signalements/signalements.config';
import { lireConfigDocumentsOfficiels } from '../scolarite/documents-officiels/documents-officiels.config';
import { lireConfigImportParcoursup } from '../scolarite/import-parcoursup/import-parcoursup.config';
import { lireConfigInstallation } from '../scolarite/installation/installation.config';
import { lireConfigCopiesEmail } from '../notifications/copies-email/copies-email.config';
import { lireConfigDiffusions } from '../notifications/diffusions/diffusions.config';
import { lireConfigMessagerie } from '../messagerie/messagerie.config';
import { lireConfigCourrier } from '../courrier/courrier.config';
import { lireConfigProjetsActes } from '../courrier/projets-actes/projets-actes.config';
import { lireConfigEngagements } from '../finance/engagements/engagements.config';
import { lireConfigLiquidations } from '../finance/liquidations/liquidations.config';
import { lireConfigRecettes } from '../finance/recettes/recettes.config';
import { lireConfigMarches } from '../finance/marches/marches.config';
import { lireConfigAlertesAutomatiques } from '../alertes/alertes-automatiques.config';
import { lireConfigCircuits } from '../circuits/circuits.config';
import { lireConfigCertifications } from '../certifications/certifications.config';
import { lireConfigEditions } from '../editions/editions.config';
import { lireConfigMemoires } from '../memoires/memoires.config';
import { lireConfigTravaux } from '../travaux/travaux.config';
import { lireConfigEnergie } from '../energie/energie.config';
import { lireConfigLaboratoires } from '../laboratoires/laboratoires.config';
import { lireConfigAdmissionMaster } from '../admission-master/admission-master.config';
import { lireConfigEmploiDuTemps } from '../emploi-du-temps/emploi-du-temps.config';
import { lireConfigAbandon } from '../scolarite/abandon/abandon.config';

export default () => ({
  port: parseInt(process.env.PORT ?? '3001', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  database: {
    url: process.env.DATABASE_URL,
  },
  // Pool de connexions, délais SQL et requêtes lentes (P1.2) : DATABASE_* ;
  // contrôlés par env.validation.ts.
  prisma: lireConfigPrisma(process.env),
  // Connexion Redis du relais d'outbox (chantier B-05a) : hôte, port, mot de
  // passe et chiffrement facultatifs. Contrôlée au démarrage par env.validation.ts.
  redis: lireConfigRedis(process.env),
  // Limitation des requêtes (P0.2) : LIMITATION_STOCKAGE, LIMITE_*,
  // PROXYS_DE_CONFIANCE ; contrôlés par env.validation.ts.
  limitation: lireConfigLimitation(process.env),
  // Journaux et suivi des requêtes (P1.1) : LOG_* ; contrôlés par
  // env.validation.ts.
  observabilite: lireConfigObservabilite(process.env),
  // Connexions HTTP inactives : HTTP_CONNEXION_INACTIVE_S ; contrôlée par
  // env.validation.ts.
  serveurHttp: lireConfigServeurHttp(process.env),
  cors: {
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? 'CHANGE_ME_IN_PRODUCTION',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'CHANGE_ME_REFRESH_IN_PRODUCTION',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    // Reprise d'un renouvellement dont la réponse s'est perdue (P1.3).
    refreshRepriseS: lireDelaiReprise(process.env),
  },
  cookie: {
    name: process.env.COOKIE_NAME ?? 'refreshToken',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 jours
  },
  bibliotheque: {
    // Types d'Abonne autorisés à emprunter à domicile (POST /emprunts).
    // Décision métier (entretien Groupe 4, Bibliothèque, 05/08/2026) : le prêt
    // à domicile est réservé aux enseignants au lancement, les étudiants étant
    // limités à la consultation sur place — extension aux étudiants prévue
    // plus tard. Paramètre de configuration exprès (pas une règle figée en
    // dur) pour pouvoir réactiver l'accès étudiant sans nouveau déploiement de
    // code : ex. BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES=ENSEIGNANT,ETUDIANT_L1_L2,ETUDIANT_L3_M2
    empruntDomicileTypesAutorises: (
      process.env.BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES ?? 'ENSEIGNANT'
    )
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    // Règles de prêt par type d'Abonne (durée, emprunts simultanés,
    // renouvellements) : valeurs de travail à confirmer avec la Bibliothèque,
    // surchargeables par BIBLIOTHEQUE_PRET_<TYPE_ABONNE>_<CHAMP>. Forme,
    // défauts et bornes : bibliotheque/common/loan-rules.config.ts ; les
    // valeurs invalides sont refusées au démarrage par env.validation.ts.
    reglesPret: readLoanRules(process.env).rules,
  },
  // Stockage de fichiers (chantier B-04) : pilote, taille et types autorisés,
  // paramètres Supabase. Contrôlé au démarrage par env.validation.ts.
  storage: lireConfigStockage(process.env),
  // Intégration Moodle (chantier B-10b) : désactivée par défaut
  // (LMS_MOODLE_ACTIF=false) ; contrôlée au démarrage par env.validation.ts.
  lms: lireConfigMoodle(process.env),
  // Rôles habilités par étape du circuit des notes (chantier N-03, hypothèse
  // D-02) : CIRCUIT_NOTES_ROLES_<ETAPE> ; contrôlés par env.validation.ts.
  circuitNotes: lireConfigCircuitNotes(process.env),
  // Période de réclamation sur les notes publiées (chantier N-05, hypothèse :
  // 15 jours) : NOTES_RECLAMATION_DUREE_JOURS ; contrôlée par env.validation.ts.
  reclamationsNotes: lireConfigReclamationsNotes(process.env),
  // Rôles de la correction des notes après publication (chantier N-06,
  // hypothèse) : CORRECTION_NOTES_ROLES_DEMANDE / _DECISION ; contrôlés par
  // env.validation.ts.
  correctionNotes: lireConfigCorrectionNotes(process.env),
  // Objectif de crédits du diplôme (chantier N-07, 129 par défaut, sourcé) :
  // RESULTATS_CREDITS_OBJECTIF_DIPLOME ; contrôlé par env.validation.ts.
  resultats: lireConfigResultats(process.env),
  // Relais d'outbox (chantier B-05a) : désactivé par défaut, l'API démarre
  // alors sans Redis. Contrôlé au démarrage par env.validation.ts.
  outbox: lireConfigOutbox(process.env),
  // Documents générés (chantier B-06a) : secret partagé avec le worker,
  // facultatif (routes internes en 503 sans lui). Contrôlé par env.validation.ts.
  documents: lireConfigDocuments(process.env),
  // Régularité et preuve de paiement Parcoursup (chantier S-01b, hypothèses
  // débrayables) : SCOLARITE_INSCRIPTION_PREUVE_PAIEMENT_OBLIGATOIRE,
  // SCOLARITE_REGULARITE_PREUVE_PAIEMENT, SCOLARITE_REGULARITE_ABANDON_BLOQUANT,
  // SCOLARITE_REGULARITE_CONGE_BLOQUANT (S-06) ; contrôlées par env.validation.ts.
  regularite: lireConfigRegularite(process.env),
  // Congés académiques (chantier S-06, hypothèses) : CONGE_ROLES_SAISIE,
  // CONGE_ROLES_LECTURE, CONGE_MOTIFS, CONGE_DUREE_MAX_JOURS, CONGE_PIECE_OBLIGATOIRE.
  conges: lireConfigConges(process.env),
  // Signalements d'état civil et de bourse (chantier S-09, hypothèses) :
  // SIGNALEMENT_ROLES_INSTRUCTION, SIGNALEMENT_ROLES_LECTURE,
  // SIGNALEMENT_ETAT_CIVIL_CHAMPS, SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE,
  // SIGNALEMENT_BOURSE_DESTINATAIRE, SIGNALEMENT_MAX_OUVERTS_ETUDIANT.
  signalements: lireConfigSignalements(process.env),
  // Documents officiels et diplômes (chantier S-05, hypothèses) :
  // DOCUMENTS_OFFICIELS_ROLES_INSTRUCTION, DOCUMENTS_OFFICIELS_ROLES_LECTURE,
  // DOCUMENTS_OFFICIELS_TYPES_PAYANTS, DOCUMENTS_OFFICIELS_TYPES_REGULARITE,
  // DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT, DIPLOME_ROLES_ELABORATION,
  // DIPLOME_ROLES_SIGNATURE_DIRECTION, DIPLOME_ROLES_ANNULATION, DIPLOME_ROLES_LECTURE.
  documentsOfficiels: lireConfigDocumentsOfficiels(process.env),
  // Authentification des diplômes (chantier S-08, hypothèses) :
  // AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION, AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE.
  authentificationDiplomes: lireConfigAuthentificationDiplomes(process.env),
  // Import des exports Parcoursup (chantier S-02, hypothèses) : PARCOURSUP_COLONNE_*,
  // PARCOURSUP_IMPORT_LIGNES_MAX, PARCOURSUP_IMPORT_TAILLE_MAX_KO, PARCOURSUP_IMPORT_LOT.
  importParcoursup: lireConfigImportParcoursup(process.env),
  // Installation en section (chantier S-04, hypothèses) : INSTALLATION_ROLES_SAISIE,
  // INSTALLATION_ROLES_LECTURE, INSTALLATION_ROLES_ALERTE.
  installation: lireConfigInstallation(process.env),
  // Diffusions ciblées (chantier B-07, hypothèses) : DIFFUSION_ROLES_EMETTEURS,
  // DIFFUSION_DESTINATAIRES_MAX ; contrôlées par env.validation.ts.
  diffusions: lireConfigDiffusions(process.env),

  // Copie des notifications par e-mail : NOTIFICATIONS_EMAIL_CATEGORIES (aucune
  // par défaut), NOTIFICATIONS_EMAIL_URL_PORTAIL.
  copiesEmail: lireConfigCopiesEmail(process.env),
  // Messagerie interne (P1.4, hypothèses) : MESSAGERIE_DESTINATAIRES_MAX,
  // MESSAGERIE_DESTINATAIRES_PAR_HEURE, MESSAGERIE_CONTENU_MAX.
  messagerie: lireConfigMessagerie(process.env),
  // Registres du Secrétariat central (chantier C-01, hypothèses) :
  // COURRIER_ROLES_ECRITURE, COURRIER_ROLES_LECTURE, COURRIER_RUBRIQUES.
  courrier: lireConfigCourrier(process.env),
  // Engagement de dépense (chantier F-02, hypothèses) : ENGAGEMENT_ROLES_*,
  // ENGAGEMENT_PIECE_OBLIGATOIRE.
  engagements: lireConfigEngagements(process.env),
  // Liquidation et mandats (chantier F-04, hypothèses) : LIQUIDATION_ROLES_CREATION,
  // LIQUIDATION_ROLES_MANDAT, LIQUIDATION_ROLES_LECTURE.
  liquidations: lireConfigLiquidations(process.env),
  // Ordre de recettes et subventions trimestrielles (chantier F-05, hypothèses) :
  // RECETTES_ROLES_*, SUBVENTIONS_ROLES_*, SUBVENTIONS_ALERTE_INTERVALLE_JOURS.
  recettes: lireConfigRecettes(process.env),
  // Marchés publics (chantier F-06, hypothèses) : MARCHES_ROLES_GESTION, MARCHES_ROLES_LECTURE,
  // MARCHES_DELAI_JOURS_<ETAPE>, MARCHES_ALERTE_INTERVALLE_JOURS, MARCHES_TYPES, MARCHES_MODES_PASSATION.
  marches: lireConfigMarches(process.env),
  // Passage automatique des alertes de marchés, de subventions et de circuits :
  // ALERTES_AUTOMATIQUES, ALERTES_INTERVALLE_MINUTES.
  alertesAutomatiques: lireConfigAlertesAutomatiques(process.env),
  // Circuits paramétrables (chantier C-04, hypothèses) : CIRCUITS_ROLES_SUIVI,
  // CIRCUITS_RELANCE_INTERVALLE_JOURS, CIRCUIT_<CODE>_ETAPES|ROLES_<ETAPE>|DELAI_JOURS_<ETAPE>.
  circuits: lireConfigCircuits(process.env),
  // Éditions universitaires (chantier E-01, hypothèses) : EDITIONS_ROLES_*,
  // EDITIONS_REVUES, EDITIONS_AVIS_MINIMUM, EDITIONS_TYPES_ISBN_OBLIGATOIRE.
  editions: lireConfigEditions(process.env),
  // Certifications du Centre d'innovation pédagogique : CERTIFICATIONS_ROLES_*.
  certifications: lireConfigCertifications(process.env),
  // Laboratoires (hypothèses) : LABORATOIRES_ROLES_*.
  laboratoires: lireConfigLaboratoires(process.env),

  // Mémoires de fin d'études (chantier R-01, hypothèses) : MEMOIRES_*,
  // validées au démarrage par env.validation.ts.
  memoires: lireConfigMemoires(process.env),
  // Demandes de travaux (chantier MB-01, hypothèses) : TRAVAUX_ROLES_*,
  // TRAVAUX_SEUIL_DISPENSE_VALIDATION, TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES.
  travaux: lireConfigTravaux(process.env),
  // Énergie (chantier MB-02, hypothèses) : ENERGIE_ROLES_*, ENERGIE_SEUIL_ALERTE_POURCENT.
  energie: lireConfigEnergie(process.env),
  // Emploi du temps (hypothèses) : EMPLOI_DU_TEMPS_ROLES_*.
  emploiDuTemps: lireConfigEmploiDuTemps(process.env),
  // Admission en master (hypothèses) : ADMISSION_MASTER_ROLES_*,
  // ADMISSION_MASTER_MOYENNE_MINIMUM, ADMISSION_MASTER_POIDS_ECRIT.
  admissionMaster: lireConfigAdmissionMaster(process.env),
  // Reprise après abandon (chantier S-07, hypothèses) : ABANDON_REPRISE_ROLES_DEMANDE,
  // ABANDON_REPRISE_PAR_ETUDIANT ; circulation par le circuit REPRISE_COURS (C-04).
  abandon: lireConfigAbandon(process.env),
  // Projets d'actes (chantier C-03, hypothèses) : PROJETS_ACTES_ROLES_REDACTION,
  // PROJETS_ACTES_ROLES_SIGNATURE.
  projetsActes: lireConfigProjetsActes(process.env),
});
