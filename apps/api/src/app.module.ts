import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AcademicModule } from './academic/academic.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { PermissionsGuard } from './auth/guards/permissions.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { BibliothequeModule } from './bibliotheque/bibliotheque.module';
import { AuditModule } from './common/audit/audit.module';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { PrismaModule } from './database/prisma/prisma.module';
import { DocumentsModule } from './documents/documents.module';
import { IdentityModule } from './identity/identity.module';
import { LimitationModule } from './limitation/limitation.module';
import { LimitationRequetesGuard } from './limitation/limitation-requetes.guard';
import { LmsMoodleModule } from './lms-moodle/lms-moodle.module';
import { LocauxModule } from './locaux/locaux.module';
import { MessageModule } from './messagerie/message.module';
import { NotificationsModule } from './notifications/notifications.module';
import { DiffusionsModule } from './notifications/diffusions/diffusions.module';
import { CourrierModule } from './courrier/courrier.module';
import { EngagementsModule } from './finance/engagements/engagements.module';
import { LiquidationsModule } from './finance/liquidations/liquidations.module';
import { RecettesModule } from './finance/recettes/recettes.module';
import { MarchesModule } from './finance/marches/marches.module';
import { AlertesAutomatiquesModule } from './alertes/alertes-automatiques.module';
import { CircuitsModule } from './circuits/circuits.module';
import { CertificationsModule } from './certifications/certifications.module';
import { EditionsModule } from './editions/editions.module';
import { MemoiresModule } from './memoires/memoires.module';
import { TravauxModule } from './travaux/travaux.module';
import { EnergieModule } from './energie/energie.module';
import { LaboratoiresModule } from './laboratoires/laboratoires.module';
import { AdmissionMasterModule } from './admission-master/admission-master.module';
import { EmploiDuTempsModule } from './emploi-du-temps/emploi-du-temps.module';
import { ObservabiliteModule } from './observabilite/observabilite.module';
import { OutboxModule } from './outbox/outbox.module';
import { PedagogieModule } from './pedagogie/pedagogie.module';
import { PersonnelModule } from './personnel/personnel.module';
import { AbandonModule } from './scolarite/abandon/abandon.module';
import { EtudiantModule } from './scolarite/etudiants/etudiant.module';
import { RegularityModule } from './scolarite/regularity/regularity.module';
import { RegistrationModule } from './scolarite/registration/registration.module';
import { PreuvesPaiementModule } from './scolarite/preuves-paiement/preuves-paiement.module';
import { CongesModule } from './scolarite/conges/conges.module';
import { AuthentificationDiplomesModule } from './scolarite/authentification-diplomes/authentification-diplomes.module';
import { SignalementsModule } from './scolarite/signalements/signalements.module';
import { DocumentsOfficielsModule } from './scolarite/documents-officiels/documents-officiels.module';
import { ImportParcoursupModule } from './scolarite/import-parcoursup/import-parcoursup.module';
import { InstallationModule } from './scolarite/installation/installation.module';
import { PiecesRequisesModule } from './scolarite/pieces-requises/pieces-requises.module';
import { StorageModule } from './storage/storage.module';
import { SupportItModule } from './support-it/support-it.module';

@Module({
  imports: [
    // ── Configuration ──────────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: '.env',
      // Refus de démarrer en production avec des secrets absents ou d'exemple
      // (REGLES_IMPLEMENTATION § 5.4) — voir config/env.validation.ts
      validate: validateEnv,
    }),

    // ── Limitation des requêtes : par utilisateur, par compte et par IP ────
    LimitationModule,

    // ── Santé, supervision et mesures ──────────────────────────────────────
    ObservabiliteModule,

    // ── Base de données (global — PrismaService disponible partout) ────────
    PrismaModule,

    // ── Audit métier (global — AuditService disponible partout) ────────────
    AuditModule,

    // ── Authentification & RBAC ────────────────────────────────────────────
    AuthModule,

    // ── Domaine : Identité (Users, Roles, Permissions) ─────────────────────
    IdentityModule,

    // ── Référentiels académiques (départements, filières, classes, années) ──
    AcademicModule,

    // ── Référentiel des locaux (bâtiments, salles) ─────────────────────────
    LocauxModule,

    // ── Référentiel du personnel (fiches RH, sans salaire) ─────────────────
    PersonnelModule,

    // ── Domaine : Scolarité — référentiel étudiant (INE, création) ─────────
    EtudiantModule,

    // ── Domaine : Scolarité — workflow d'inscription ───────────────────────
    RegistrationModule,
    PreuvesPaiementModule,
    ImportParcoursupModule,
    InstallationModule,
    PiecesRequisesModule,
    CongesModule,
    SignalementsModule,
    DocumentsOfficielsModule,
    AuthentificationDiplomesModule,

    // ── Domaine : Scolarité — statut de régularité (contrat inter-modules) ──
    RegularityModule,

    // ── Domaine : Scolarité — workflow abandon / reprise ────────────────────
    AbandonModule,

    // ── Domaine : Pédagogie ──────────────────────────────────────────────────
    PedagogieModule,

    // ── Domaine : Bibliothèque ───────────────────────────────────────────────
    BibliothequeModule,

    // ── Domaine : Support Informatique ──────────────────────────────────────
    SupportItModule,

    // ── Transverse : Messagerie interne ──────────────────────────────────────
    MessageModule,

    // ── Transverse : Notifications (créées par les modules métier) ───────────
    NotificationsModule,
    DiffusionsModule,
    CourrierModule,
    EngagementsModule,
    LiquidationsModule,
    RecettesModule,
    MarchesModule,
    AlertesAutomatiquesModule,
    CircuitsModule,
    EditionsModule,
    CertificationsModule,
    LaboratoiresModule,
    MemoiresModule,
    TravauxModule,
    EnergieModule,
    EmploiDuTempsModule,
    AdmissionMasterModule,

    // ── Transverse : Stockage de fichiers (scans, pièces, devis, preuves) ────
    StorageModule,

    // ── Transverse : Numérotation et documents générés (PDF par le worker) ─
    DocumentsModule,

    // ── Transverse : LMS Moodle (lien de cours, resynchronisation) ───────────
    LmsMoodleModule,
    // ── Transverse : Outbox (écriture transactionnelle + relais vers BullMQ) ─
    OutboxModule,
  ],
  controllers: [],
  providers: [
    // ── Guards globaux (ordre : limitation → JWT → Roles → Permissions) ────
    { provide: APP_GUARD, useClass: LimitationRequetesGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
