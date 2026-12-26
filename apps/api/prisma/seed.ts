import { PrismaClient, StatutDossier, StatutValidation, TypeDossierInscription, TypeEpreuve } from '@prisma/client';
import * as bcrypt from 'bcrypt';

// ── Exécution sur une base distante lente (ex. Supabase depuis la Guinée) ──
// - Délais des transactions interactives : SEED_TX_TIMEOUT_MS (défaut
//   180000) et SEED_TX_MAX_WAIT_MS (défaut 30000), appliqués à CHAQUE
//   $transaction ci-dessous (voir readSeedConfig).
// - Quand DATABASE_URL vise un pooler (PgBouncer, Supavisor…), limiter le
//   client Prisma à une seule connexion en ajoutant `connection_limit=1` aux
//   paramètres de l'URL (ex. `...?schema=isseg&connection_limit=1`) : le seed
//   est séquentiel, un pool plus large n'apporte rien et épuise les
//   connexions du pooler.

// ⚠️ Mot de passe temporaire PUBLIC (il figure dans ce dépôt public) partagé
// par tous les comptes de test quand SEED_TEST_PASSWORD n'est pas défini.
// Refusé en production (voir readSeedConfig). À faire tourner avant tout
// usage réel — ne jamais laisser ces comptes actifs avec ce mot de passe sur
// un environnement exposé.
export const DEFAULT_TEST_PASSWORD = 'ChangeMe123!';
export const DEFAULT_TEST_EMAIL_DOMAIN = 'isseg.local';
export const DEFAULT_TX_TIMEOUT_MS = 180_000;
export const DEFAULT_TX_MAX_WAIT_MS = 30_000;
/** Même coût que `src/auth/mot-de-passe.ts` : changer les deux ensemble. */
export const BCRYPT_ROUNDS = 12;

export interface SeedConfig {
  /** Options passées à chaque `$transaction` interactive du seed. */
  txOptions: { timeout: number; maxWait: number };
  /** Comptes de test (un par rôle + données de démonstration). */
  comptesTest:
    | { enabled: true; emailDomain: string; password: string }
    | { enabled: false; emailDomain: string };
  /** Référentiel des programmes habilités par l'ANAQ (optionnel). */
  referentielAnaq: boolean;
}

function readPositiveInt(env: NodeJS.ProcessEnv, name: string, defaultValue: number): number {
  const raw = env[name]?.trim();
  if (!raw) return defaultValue;
  if (!/^\d+$/.test(raw) || Number(raw) <= 0) {
    throw new Error(`${name} doit être un entier strictement positif (millisecondes), reçu : "${raw}"`);
  }
  return Number(raw);
}

function readBoolean(env: NodeJS.ProcessEnv, name: string, defaultValue: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return defaultValue;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  throw new Error(`${name} doit valoir "true" ou "false", reçu : "${env[name]}"`);
}

/**
 * Lit et valide la configuration du seed depuis l'environnement. Fonction
 * pure (aucun accès base), testée dans src/seed.spec.ts.
 */
export function readSeedConfig(env: NodeJS.ProcessEnv = process.env): SeedConfig {
  const txOptions = {
    timeout: readPositiveInt(env, 'SEED_TX_TIMEOUT_MS', DEFAULT_TX_TIMEOUT_MS),
    maxWait: readPositiveInt(env, 'SEED_TX_MAX_WAIT_MS', DEFAULT_TX_MAX_WAIT_MS),
  };

  const emailDomain = (env.SEED_TEST_EMAIL_DOMAIN?.trim() || DEFAULT_TEST_EMAIL_DOMAIN).toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(emailDomain)) {
    throw new Error(`SEED_TEST_EMAIL_DOMAIN n'est pas un nom de domaine valide : "${emailDomain}"`);
  }

  const referentielAnaq = readBoolean(env, 'SEED_REFERENTIEL_ANAQ', false);

  if (!readBoolean(env, 'SEED_COMPTES_TEST', true)) {
    return { txOptions, comptesTest: { enabled: false, emailDomain }, referentielAnaq };
  }

  const isProduction = env.NODE_ENV === 'production';
  const providedPassword = env.SEED_TEST_PASSWORD;
  if (isProduction && (!providedPassword || providedPassword === DEFAULT_TEST_PASSWORD)) {
    throw new Error(
      'NODE_ENV=production : SEED_TEST_PASSWORD est obligatoire et doit différer du mot de passe ' +
        'de test public par défaut (ou désactiver les comptes de test avec SEED_COMPTES_TEST=false).',
    );
  }

  return {
    txOptions,
    comptesTest: {
      enabled: true,
      emailDomain,
      password: providedPassword || DEFAULT_TEST_PASSWORD,
    },
    referentielAnaq,
  };
}

/** E-mail du compte de test d'un rôle : `{role en minuscules}@{domaine}`. */
export function testEmail(localPart: string, emailDomain: string): string {
  return `${localPart.toLowerCase()}@${emailDomain}`;
}

// Rôles applicatifs à créer, basés sur les guards @Roles() réellement
// présents dans le code (registration.controller.ts, cours-classe/epreuve/
// note-etudiant.controller.ts). Ne pas en ajouter d'autres ici sans un
// usage correspondant vérifié dans le code — cf. audit RBAC de session.
export const TEST_ROLES = [
  { nomRole: 'SCOLARITE', nom: 'Scolarité', prenom: 'Test' },
  { nomRole: 'ENSEIGNANT', nom: 'Enseignant', prenom: 'Test' },
  { nomRole: 'CHEF_DEPARTEMENT', nom: 'Chef Département', prenom: 'Test' },
  { nomRole: 'DGA_ETUDES', nom: 'DGA Études', prenom: 'Test' },
  // Bibliothèque (chantier feature/bibliotheque) : ces 4 rôles ont désormais
  // de vraies routes @Roles() derrière eux (ouvrages/emprunts/réservations/
  // documents-académiques/abonnés) — déplacés depuis AUTH_ONLY_ROLES pour
  // BIBLIOTHECAIRE/RESPONSABLE_NUMERISATION/ETUDIANT (même raisonnement que
  // les 4 rôles ci-dessus). RESPONSABLE_BIBLIOTHEQUE est un rôle nouveau
  // (décision utilisateur du 19/08 : distinct de BIBLIOTHECAIRE/ADMIN,
  // supervision générale/acquisitions/budget).
  { nomRole: 'BIBLIOTHECAIRE', nom: 'Bibliothécaire', prenom: 'Test' },
  { nomRole: 'RESPONSABLE_NUMERISATION', nom: 'Responsable Numérisation', prenom: 'Test' },
  { nomRole: 'RESPONSABLE_BIBLIOTHEQUE', nom: 'Responsable Bibliothèque', prenom: 'Test' },
  { nomRole: 'ETUDIANT', nom: 'Étudiant', prenom: 'Test' },
  // Support Informatique (chantier feat/support-it-module) : RESPONSABLE_IT
  // sort d'AUTH_ONLY_ROLES (chef de service, supervise tous les
  // sous-services — routes Requêtes/Interventions/Cours/Postes/Messagerie/
  // synthèse). TECHNICIEN est un rôle nouveau, distinct de RESPONSABLE_IT :
  // ne traite que les requêtes de son propre sous-service (cf. Technicien.
  // sousService dans le schéma Prisma).
  { nomRole: 'RESPONSABLE_IT', nom: 'Responsable IT', prenom: 'Test' },
  { nomRole: 'TECHNICIEN', nom: 'Technicien', prenom: 'Test' },
];

// Permissions minimales, alignées sur les @Roles() déjà en place :
// - SCOLARITE gère seule le cycle de vie d'un dossier d'inscription
//   (submit/start-processing/register/reject sur registration.controller.ts).
// - ENSEIGNANT et DGA_ETUDES peuvent créer/modifier
//   (cours-classe, épreuve, note-etudiant) ; CHEF_DEPARTEMENT n'a
//   aujourd'hui que la lecture sur ces 3 ressources dans le code.
// Note : aucun controller n'utilise encore @Permissions() (RBAC actuel =
// @Roles() seul) — ces lignes préparent la donnée pour un futur usage,
// sans changer le comportement des guards existants.
// Rôles documentés dans CLAUDE.md mais sans module métier existant derrière
// (Bibliothèque, Finance/RH, Innovation Numérique, Départements, portails
// Étudiant/Parent n'existent pas encore côté code). Seedés uniquement pour
// que l'authentification/RBAC soit testable de bout en bout — AUCUNE route
// ne les référence dans un guard @Roles() à ce jour, donc AUCUNE permission
// n'est créée pour eux (une permission sans route derrière n'aurait aucun
// sens). SUPER_ADMIN : traité comme strictement identique à ADMIN pour
// l'instant (même absence de permission qu'ADMIN aujourd'hui) — aucune
// distinction n'existe nulle part dans le code entre les deux ; à
// différencier plus tard si un besoin métier concret apparaît, décision
// prise avec l'utilisateur, pas supposée.
export const AUTH_ONLY_ROLES = [
  { nomRole: 'SUPER_ADMIN', nom: 'Super Admin', prenom: 'Test' },
  { nomRole: 'COMPTABLE', nom: 'Comptable', prenom: 'Test' },
  { nomRole: 'RH', nom: 'RH', prenom: 'Test' },
  { nomRole: 'DIRECTEUR_GENERAL', nom: 'Directeur Général', prenom: 'Test' },
  { nomRole: 'DIRECTEUR_INNOVATION', nom: 'Directeur Innovation', prenom: 'Test' },
  { nomRole: 'RESPONSABLE_PUBLICATIONS', nom: 'Responsable Publications', prenom: 'Test' },
  { nomRole: 'PARENT', nom: 'Parent', prenom: 'Test' },
];

// Rôles issus des entretiens de recueil des besoins (chantier B-01 du plan
// backend) : section académique, secrétariats, finance, marchés, maintenance.
// Même traitement que AUTH_ONLY_ROLES : rôle + compte de test, AUCUNE
// permission pour l'instant — elles arriveront avec leurs modules (N-03,
// C-01, F-02, F-06, MB-01…), au moindre privilège (REGLES § 5.2).
export const ROLES_ENTRETIENS = [
  { nomRole: 'CHEF_SECTION', nom: 'Chef Section', prenom: 'Test' },
  { nomRole: 'SECRETAIRE_DEPARTEMENT', nom: 'Secrétaire Département', prenom: 'Test' },
  { nomRole: 'SECRETARIAT_CENTRAL', nom: 'Secrétariat Central', prenom: 'Test' },
  { nomRole: 'DAF', nom: 'DAF', prenom: 'Test' },
  { nomRole: 'CONTROLEUR_FINANCIER', nom: 'Contrôleur Financier', prenom: 'Test' },
  { nomRole: 'AGENT_COMPTABLE', nom: 'Agent Comptable', prenom: 'Test' },
  { nomRole: 'RESPONSABLE_MARCHES', nom: 'Responsable Marchés', prenom: 'Test' },
  { nomRole: 'CHARGE_TRAVAUX', nom: 'Chargé Travaux', prenom: 'Test' },
  { nomRole: 'DGA_RECHERCHE', nom: 'DGA Recherche', prenom: 'Test' },
];

// Filières de TEST (données de test, pas le référentiel officiel) : elles
// reprennent les noms des 4 départements et servent aux données de
// démonstration (classe SEDU-L3-A). Le référentiel réel est FILIERES_ANAQ.
export const FILIERES_TEST = [
  { code: 'SEDU', nom: "Sciences de l'Éducation" },
  { code: 'DID', nom: 'Didactique' },
  { code: 'SDL', nom: 'Sciences du Langage' },
  { code: 'SSOC', nom: 'Sciences Sociales' },
];

// Programmes habilités par l'ANAQ (notification de 2022), créés seulement
// avec SEED_REFERENTIEL_ANAQ=true. ⚠️ Codes PROVISOIRES (ANAQ-L01…L08 pour
// les licences professionnelles, ANAQ-M01…M06 pour les masters
// professionnels) : aucun code officiel n'est connu à ce jour, à remplacer
// une fois la codification validée. Aucun rattachement à un département :
// l'arborescence département → section → filière reste à valider (B-03).
const DESCRIPTION_LICENCE_ANAQ =
  "Licence professionnelle habilitée par l'ANAQ (notification de 2022) — code provisoire";
const DESCRIPTION_MASTER_ANAQ =
  "Master professionnel habilité par l'ANAQ (notification de 2022) — code provisoire";

export const FILIERES_ANAQ: Array<{ code: string; nom: string; description: string }> = [
  { code: 'ANAQ-L01', nom: 'Biologie-Géologie-Chimie', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L02', nom: 'Physique-Chimie-Technologie', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L03', nom: 'Mathématiques-Physique', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L04', nom: 'Histoire-Géographie-EC', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L05', nom: 'Langue française', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L06', nom: 'Philosophie-Économie', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L07', nom: 'Langue anglaise', description: DESCRIPTION_LICENCE_ANAQ },
  { code: 'ANAQ-L08', nom: "Sciences de l'Éducation", description: DESCRIPTION_LICENCE_ANAQ },
  {
    code: 'ANAQ-M01',
    nom: "Formation de formateurs dans le milieu de l'enseignement",
    description: DESCRIPTION_MASTER_ANAQ,
  },
  { code: 'ANAQ-M02', nom: "Administration de l'Éducation", description: DESCRIPTION_MASTER_ANAQ },
  { code: 'ANAQ-M03', nom: 'Enseignement de la langue anglaise', description: DESCRIPTION_MASTER_ANAQ },
  {
    code: 'ANAQ-M04',
    nom: 'Éducation en environnement et au développement durable (concentration géomatique)',
    description: DESCRIPTION_MASTER_ANAQ,
  },
  {
    code: 'ANAQ-M05',
    nom: "Animateurs pédagogiques de l'enseignement secondaire",
    description: DESCRIPTION_MASTER_ANAQ,
  },
  { code: 'ANAQ-M06', nom: "Professeurs d'écoles normales (PEN)", description: DESCRIPTION_MASTER_ANAQ },
];

// Pièces requises du dossier d'inscription (chantier S-03), créées à chaque
// seed : ce sont des données sourcées, pas des données de test.
//   - inscription en L1 : note d'information de la Scolarité n° 24/017 du 12/10/2024 ;
//   - réinscription (L2, L3, L4) : note n° 24/016 du même jour.
// ⚠️ Notes de 2024, à confirmer pour 2026-2027 (D-06). Pour les masters, la
// liste dépend du programme (entretien Groupe 5B) : à compléter par filière
// via POST /pieces-requises. Le scan n'est exigé que pour les documents ;
// photos, enveloppe et badge se constatent physiquement. Création seulement :
// une pièce modifiée ensuite par la Scolarité n'est jamais écrasée.
const SOURCE_NOTE_24_017 = 'Note de la Scolarité n° 24/017 du 12/10/2024';
const SOURCE_NOTE_24_016 = 'Note de la Scolarité n° 24/016 du 12/10/2024';

export const PIECES_REQUISES_INITIALES: Array<{
  typeDossier: TypeDossierInscription;
  code: string;
  libelle: string;
  fichierExige: boolean;
  nombreExemplaires: number;
  ordre: number;
  source: string;
}> = [
  {
    typeDossier: TypeDossierInscription.INSCRIPTION,
    code: 'RECU_PARCOURSUP',
    libelle: 'Reçu de paiement Parcoursup',
    fichierExige: true,
    nombreExemplaires: 1,
    ordre: 10,
    source: SOURCE_NOTE_24_017,
  },
  {
    typeDossier: TypeDossierInscription.INSCRIPTION,
    code: 'EXTRAIT_NAISSANCE',
    libelle: "Copie légalisée de l'extrait d'acte de naissance",
    fichierExige: true,
    nombreExemplaires: 1,
    ordre: 20,
    source: SOURCE_NOTE_24_017,
  },
  {
    typeDossier: TypeDossierInscription.INSCRIPTION,
    code: 'DIPLOME_BAC',
    libelle: "Copie légalisée du diplôme et de l'attestation de réussite au baccalauréat",
    fichierExige: true,
    nombreExemplaires: 1,
    ordre: 30,
    source: SOURCE_NOTE_24_017,
  },
  {
    typeDossier: TypeDossierInscription.INSCRIPTION,
    code: 'PHOTOS',
    libelle: "Photos d'identité prises à l'ISSEG",
    fichierExige: false,
    nombreExemplaires: 4,
    ordre: 40,
    source: SOURCE_NOTE_24_017,
  },
  {
    typeDossier: TypeDossierInscription.INSCRIPTION,
    code: 'ENVELOPPE_A4',
    libelle: 'Enveloppe A4',
    fichierExige: false,
    nombreExemplaires: 1,
    ordre: 50,
    source: SOURCE_NOTE_24_017,
  },
  {
    typeDossier: TypeDossierInscription.REINSCRIPTION,
    code: 'BADGE_ANNEE',
    libelle: "Badge de l'année en cours",
    fichierExige: false,
    nombreExemplaires: 1,
    ordre: 10,
    source: SOURCE_NOTE_24_016,
  },
  {
    typeDossier: TypeDossierInscription.REINSCRIPTION,
    code: 'PHOTOS',
    libelle: "Photos d'identité",
    fichierExige: false,
    nombreExemplaires: 2,
    ordre: 20,
    source: SOURCE_NOTE_24_016,
  },
  {
    typeDossier: TypeDossierInscription.REINSCRIPTION,
    code: 'RECU_PARCOURSUP',
    libelle: 'Reçu de paiement Parcoursup',
    fichierExige: true,
    nombreExemplaires: 1,
    ordre: 30,
    source: SOURCE_NOTE_24_016,
  },
];

export const TEST_PERMISSIONS: Array<{
  nomPermission: string;
  description: string;
  roles: string[];
}> = [
  {
    nomPermission: 'MANAGE_DOSSIER_INSCRIPTION',
    description:
      "Gérer le cycle de vie d'un dossier d'inscription (soumission, traitement, enregistrement, rejet)",
    roles: ['SCOLARITE'],
  },
  {
    nomPermission: 'READ_PEDAGOGIE',
    description: 'Consulter les cours-classes, épreuves et notes des étudiants',
    roles: ['ENSEIGNANT', 'CHEF_DEPARTEMENT', 'DGA_ETUDES'],
  },
  {
    nomPermission: 'MANAGE_PEDAGOGIE',
    description: 'Créer/modifier les cours-classes, épreuves et notes des étudiants',
    roles: ['ENSEIGNANT', 'DGA_ETUDES'],
  },
  {
    nomPermission: 'MANAGE_BIBLIOTHEQUE',
    description: 'Gérer le catalogue, les emprunts et les abonnés de la Bibliothèque',
    roles: ['BIBLIOTHECAIRE', 'RESPONSABLE_BIBLIOTHEQUE'],
  },
  {
    nomPermission: 'MANAGE_NUMERISATION',
    description: 'Cataloguer et diffuser les documents académiques numérisés (thèses/mémoires)',
    roles: ['RESPONSABLE_NUMERISATION'],
  },
  {
    nomPermission: 'READ_BIBLIOTHEQUE',
    description: 'Consulter le catalogue, emprunter et réserver des ouvrages',
    roles: ['ETUDIANT', 'ENSEIGNANT'],
  },
  {
    nomPermission: 'MANAGE_SUPPORT_IT',
    description:
      'Superviser tous les sous-services Support Informatique (requêtes, cours, postes, messagerie, synthèse mensuelle)',
    roles: ['RESPONSABLE_IT'],
  },
  {
    nomPermission: 'TRAITER_REQUETES_SUPPORT_IT',
    description:
      "Traiter les requêtes et interventions du sous-service auquel le technicien est affecté (Technicien.sousService)",
    roles: ['TECHNICIEN'],
  },
];

/**
 * Point d'entrée du seed. Le client et l'environnement sont injectables pour
 * que src/seed.spec.ts puisse vérifier le comportement avec un faux client,
 * sans aucune base.
 */
export async function main(prisma: PrismaClient, env: NodeJS.ProcessEnv = process.env) {
  console.log('🌱 Starting seed...');

  // Lit et valide toute la configuration AVANT la première écriture en base
  // (un mot de passe de test manquant en production arrête le seed ici).
  const config = readSeedConfig(env);
  const { txOptions, comptesTest } = config;
  console.log(
    `⚙️  Transactions : timeout ${txOptions.timeout} ms, maxWait ${txOptions.maxWait} ms — ` +
      (comptesTest.enabled
        ? `comptes de test activés (@${comptesTest.emailDomain})`
        : 'comptes de test désactivés'),
  );

  // Charger les variables d'environnement depuis le .env
  const adminEmail = env.ADMIN_EMAIL;
  const adminPassword = env.ADMIN_PASSWORD;
  const adminNom = env.ADMIN_NOM;
  const adminPrenom = env.ADMIN_PRENOM;

  // Validation des variables d'environnement
  if (!adminEmail || !adminPassword || !adminNom || !adminPrenom) {
    throw new Error(
      'Missing required environment variables: ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NOM, ADMIN_PRENOM',
    );
  }

  console.log(`📧 Admin email: ${adminEmail}`);

  // Utiliser une transaction pour garantir la cohérence
  await prisma.$transaction(async (tx) => {
    // 1. Créer ou récupérer le rôle ADMIN
    const roleAdmin = await tx.role.upsert({
      where: { nomRole: 'ADMIN' },
      update: {},
      create: {
        nomRole: 'ADMIN',
      },
    });

    console.log(`✅ Role ADMIN: ${roleAdmin.id}`);

    // 2. Vérifier si l'utilisateur admin existe déjà
    let adminUser = await tx.utilisateur.findUnique({
      where: { email: adminEmail },
    });

    if (adminUser) {
      console.log(`ℹ️  Admin user already exists: ${adminUser.email}`);
    } else {
      // 3. Hasher le mot de passe avec bcrypt
      const motDePasseHash = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS);

      // 4. Créer l'utilisateur administrateur
      adminUser = await tx.utilisateur.create({
        data: {
          nom: adminNom,
          prenom: adminPrenom,
          email: adminEmail,
          motDePasseHash,
          estActif: true,
          loginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: null,
        },
      });

      console.log(`✅ Admin user created: ${adminUser.email}`);
    }

    // 5. Créer la relation UtilisateurRole si elle n'existe pas
    const existingRelation = await tx.utilisateurRole.findUnique({
      where: {
        utilisateurId_roleId: {
          utilisateurId: adminUser.id,
          roleId: roleAdmin.id,
        },
      },
    });

    if (!existingRelation) {
      await tx.utilisateurRole.create({
        data: {
          utilisateurId: adminUser.id,
          roleId: roleAdmin.id,
        },
      });

      console.log(`✅ Role ADMIN assigned to user ${adminUser.email}`);
    } else {
      console.log(`ℹ️  Role ADMIN already assigned to user ${adminUser.email}`);
    }
  }, txOptions);

  // ── Rôles applicatifs, permissions et comptes de test ──────────────────
  // Délais configurables (txOptions) : ce bloc fait plusieurs dizaines
  // d'allers-retours séquentiels, bien au-delà du défaut Prisma (5000 ms)
  // avec la latence réseau vers une base distante.
  await prisma.$transaction(
    async (tx) => {
    // 1. Créer ou récupérer les rôles (idempotent, même pattern que ADMIN)
    const roleByName: Record<string, { id: string }> = {};

    for (const r of TEST_ROLES) {
      const role = await tx.role.upsert({
        where: { nomRole: r.nomRole },
        update: {},
        create: { nomRole: r.nomRole },
      });
      roleByName[r.nomRole] = role;
      console.log(`✅ Role ${r.nomRole}: ${role.id}`);
    }

    // 2. Créer ou récupérer les permissions, puis les attacher aux rôles
    for (const p of TEST_PERMISSIONS) {
      const permission = await tx.permission.upsert({
        where: { nomPermission: p.nomPermission },
        update: { description: p.description },
        create: { nomPermission: p.nomPermission, description: p.description },
      });
      console.log(`✅ Permission ${p.nomPermission}: ${permission.id}`);

      for (const roleName of p.roles) {
        const role = roleByName[roleName];
        const existingLink = await tx.rolePermission.findUnique({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: permission.id,
            },
          },
        });

        if (!existingLink) {
          await tx.rolePermission.create({
            data: { roleId: role.id, permissionId: permission.id },
          });
          console.log(`✅ Permission ${p.nomPermission} attachée au rôle ${roleName}`);
        } else {
          console.log(`ℹ️  Permission ${p.nomPermission} déjà attachée au rôle ${roleName}`);
        }
      }
    }

    // 3. Créer un compte de test par rôle (email {role}@{SEED_TEST_EMAIL_DOMAIN},
    //    mot de passe partagé — voir readSeedConfig), sauf SEED_COMPTES_TEST=false
    if (!comptesTest.enabled) {
      console.log('ℹ️  SEED_COMPTES_TEST=false : aucun compte de test créé');
      return;
    }
    const testPasswordHash = await bcrypt.hash(comptesTest.password, BCRYPT_ROUNDS);

    for (const r of TEST_ROLES) {
      const email = testEmail(r.nomRole, comptesTest.emailDomain);

      let testUser = await tx.utilisateur.findUnique({ where: { email } });

      if (testUser) {
        console.log(`ℹ️  Test user already exists: ${testUser.email}`);
      } else {
        testUser = await tx.utilisateur.create({
          data: {
            nom: r.nom,
            prenom: r.prenom,
            email,
            motDePasseHash: testPasswordHash,
            estActif: true,
            loginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: null,
          },
        });
        console.log(`✅ Test user created: ${testUser.email}`);
      }

      const role = roleByName[r.nomRole];
      const existingRelation = await tx.utilisateurRole.findUnique({
        where: {
          utilisateurId_roleId: {
            utilisateurId: testUser.id,
            roleId: role.id,
          },
        },
      });

      if (!existingRelation) {
        await tx.utilisateurRole.create({
          data: { utilisateurId: testUser.id, roleId: role.id },
        });
        console.log(`✅ Role ${r.nomRole} assigned to user ${testUser.email}`);
      } else {
        console.log(`ℹ️  Role ${r.nomRole} already assigned to user ${testUser.email}`);
      }
    }
    },
    txOptions,
  );

  // ── Rôles sans permission (AUTH_ONLY_ROLES + ROLES_ENTRETIENS) ─────────
  // Pas de $transaction ici : chaque étape est indépendamment idempotente
  // (upsert / find-then-create), pas besoin d'atomicité entre des rôles
  // indépendants, et ça évite le risque de timeout déjà rencontré sur une
  // base distante avec un grand nombre d'allers-retours dans une seule
  // transaction.
  const authOnlyPasswordHash = comptesTest.enabled
    ? await bcrypt.hash(comptesTest.password, BCRYPT_ROUNDS)
    : null;

  for (const r of [...AUTH_ONLY_ROLES, ...ROLES_ENTRETIENS]) {
    const role = await prisma.role.upsert({
      where: { nomRole: r.nomRole },
      update: {},
      create: { nomRole: r.nomRole },
    });
    console.log(`✅ Role ${r.nomRole}: ${role.id}`);

    if (!comptesTest.enabled || !authOnlyPasswordHash) continue;

    const email = testEmail(r.nomRole, comptesTest.emailDomain);
    let authOnlyUser = await prisma.utilisateur.findUnique({ where: { email } });

    if (authOnlyUser) {
      console.log(`ℹ️  Test user already exists: ${authOnlyUser.email}`);
    } else {
      authOnlyUser = await prisma.utilisateur.create({
        data: {
          nom: r.nom,
          prenom: r.prenom,
          email,
          motDePasseHash: authOnlyPasswordHash,
          estActif: true,
          loginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: null,
        },
      });
      console.log(`✅ Test user created: ${authOnlyUser.email}`);
    }

    const existingAuthOnlyRelation = await prisma.utilisateurRole.findUnique({
      where: {
        utilisateurId_roleId: { utilisateurId: authOnlyUser.id, roleId: role.id },
      },
    });

    if (!existingAuthOnlyRelation) {
      await prisma.utilisateurRole.create({
        data: { utilisateurId: authOnlyUser.id, roleId: role.id },
      });
      console.log(`✅ Role ${r.nomRole} assigned to user ${authOnlyUser.email}`);
    } else {
      console.log(`ℹ️  Role ${r.nomRole} already assigned to user ${authOnlyUser.email}`);
    }
  }

  // Filières de test — données de test (voir FILIERES_TEST), idempotent via
  // upsert sur `code`
  for (const f of FILIERES_TEST) {
    const filiere = await prisma.filiere.upsert({
      where: { code: f.code },
      update: { nom: f.nom },
      create: { code: f.code, nom: f.nom },
    });
    console.log(`✅ Filière (test) ${filiere.code}: ${filiere.nom}`);
  }

  // Référentiel ANAQ optionnel (SEED_REFERENTIEL_ANAQ=true). L'update ne
  // touche pas `departementId` : un rattachement fait ensuite à la main
  // survit à une relance du seed.
  if (config.referentielAnaq) {
    for (const f of FILIERES_ANAQ) {
      const filiere = await prisma.filiere.upsert({
        where: { code: f.code },
        update: { nom: f.nom, description: f.description },
        create: { code: f.code, nom: f.nom, description: f.description },
      });
      console.log(`✅ Filière ANAQ ${filiere.code}: ${filiere.nom}`);
    }
  } else {
    console.log('ℹ️  SEED_REFERENTIEL_ANAQ non activé : programmes ANAQ non créés');
  }

  // Seed des sections Bibliothèque de référence (idempotent via upsert sur
  // `code`) — mêmes 3 catégories physiques qu'agent-bibliotheque.md §2
  // (Ouvrages Généraux/Périodiques/Numérique), nécessaires à tout POST
  // /ouvrages (sectionId obligatoire). Pas d'endpoint CRUD dédié pour
  // l'instant (décision utilisateur du 19/08) — même pattern que `filieres`.
  const sectionsBibliotheque = [
    { code: 'OG', nom: 'Ouvrages Généraux' },
    { code: 'PER', nom: 'Périodiques' },
    { code: 'NUM', nom: 'Numérique' },
  ];

  for (const s of sectionsBibliotheque) {
    const section = await prisma.sectionBibliotheque.upsert({
      where: { code: s.code },
      update: { nom: s.nom },
      create: { code: s.code, nom: s.nom },
    });
    console.log(`✅ SectionBibliotheque ${section.code}: ${section.nom}`);
  }

  // Pièces requises (S-03, voir PIECES_REQUISES_INITIALES) : création
  // seulement, `update` vide pour ne jamais écraser une pièce modifiée ou
  // désactivée par la Scolarité.
  for (const piece of PIECES_REQUISES_INITIALES) {
    await prisma.pieceRequise.upsert({
      where: { typeDossier_code: { typeDossier: piece.typeDossier, code: piece.code } },
      update: {},
      create: piece,
    });
    console.log(`✅ PieceRequise ${piece.typeDossier} ${piece.code}`);
  }

  // ── Données de démonstration : enseignant de test lié + 1 cours/classe/
  // épreuve + 3 étudiants notés ────────────────────────────────────────────
  // Sans ces données, le dashboard enseignant affichera une liste vide une
  // fois branché sur l'API réelle — impossible de distinguer "ça marche
  // mais il n'y a rien à afficher" de "ça ne marche pas".
  // Ces données créent des comptes étudiants de démonstration : elles
  // suivent donc SEED_COMPTES_TEST (ignorées quand il vaut false).
  if (!comptesTest.enabled) {
    console.log('ℹ️  SEED_COMPTES_TEST=false : données de démonstration pédagogie ignorées');
    console.log('🎉 Seed completed successfully!');
    return;
  }

  const filiereSedu = await prisma.filiere.findUniqueOrThrow({ where: { code: 'SEDU' } });

  const anneeDemo = await prisma.anneeUniversitaire.upsert({
    where: { libelle: '2025-2026' },
    update: {},
    create: {
      libelle: '2025-2026',
      dateDebut: new Date('2025-09-01'),
      dateFin: new Date('2026-07-31'),
      estActive: true,
    },
  });
  console.log(`✅ AnneeUniversitaire démo: ${anneeDemo.libelle}`);

  const classeDemo = await prisma.classe.upsert({
    where: { codeClasse: 'SEDU-L3-A' },
    update: {},
    create: {
      codeClasse: 'SEDU-L3-A',
      libelle: 'Licence 3 - Section A',
      niveau: 'L3',
      filiereId: filiereSedu.id,
    },
  });
  console.log(`✅ Classe démo: ${classeDemo.codeClasse}`);

  // Structure académique de démonstration — DONNÉES DE TEST, pas un
  // département ni une section de l'ISSEG. Sans elle, ni les périmètres B-03
  // (chef de section, chef de département) ni les étapes locales des circuits
  // C-04 (avis du chef de section puis du chef de département, ex. reprise
  // après abandon S-07) ne peuvent être exercés avec les comptes de test.
  // Création seulement : un rattachement ou une désignation faits ensuite à la
  // main survivent à une relance du seed.
  const departementDemo = await prisma.departement.upsert({
    where: { code: 'DEMO-DEP' },
    update: {},
    create: {
      code: 'DEMO-DEP',
      nom: 'Département de démonstration (test)',
      description: "Donnée de test du seed, pas un département de l'ISSEG",
    },
  });
  const sectionDemo = await prisma.sectionAcademique.upsert({
    where: { code: 'DEMO-SEC' },
    update: {},
    create: {
      code: 'DEMO-SEC',
      libelle: 'Section de démonstration (test)',
      departementId: departementDemo.id,
    },
  });
  if (!filiereSedu.departementId && !filiereSedu.sectionId) {
    await prisma.filiere.update({
      where: { id: filiereSedu.id },
      data: { departementId: departementDemo.id, sectionId: sectionDemo.id },
    });
    console.log(`✅ Filière ${filiereSedu.code} rattachée à ${departementDemo.code} / ${sectionDemo.code}`);
  }
  // Fiches du personnel des comptes de test à périmètre, rattachées au
  // département de démonstration.
  const fichesPerimetre: Record<string, string> = {};
  for (const [nomRole, matricule] of [
    ['CHEF_SECTION', 'PERS-CS-DEMO'],
    ['CHEF_DEPARTEMENT', 'PERS-CD-DEMO'],
    ['SECRETAIRE_DEPARTEMENT', 'PERS-SD-DEMO'],
  ] as const) {
    const compte = await prisma.utilisateur.findUnique({
      where: { email: testEmail(nomRole, comptesTest.emailDomain) },
    });
    if (!compte) continue;
    const fiche = await prisma.personnel.upsert({
      where: { userId: compte.id },
      update: {},
      create: {
        userId: compte.id,
        matricule,
        poste: 'Personnel de démonstration (test)',
        dateEmbauche: new Date('2020-09-01'),
        departementId: departementDemo.id,
      },
    });
    fichesPerimetre[nomRole] = fiche.id;
  }
  if (fichesPerimetre.CHEF_SECTION && !sectionDemo.chefSectionId) {
    await prisma.sectionAcademique.update({
      where: { id: sectionDemo.id },
      data: { chefSectionId: fichesPerimetre.CHEF_SECTION },
    });
  }
  const dejaDirecteur = fichesPerimetre.CHEF_DEPARTEMENT
    ? await prisma.departement.findUnique({ where: { directeurId: fichesPerimetre.CHEF_DEPARTEMENT } })
    : null;
  if (fichesPerimetre.CHEF_DEPARTEMENT && !departementDemo.directeurId && !dejaDirecteur) {
    await prisma.departement.update({
      where: { id: departementDemo.id },
      data: { directeurId: fichesPerimetre.CHEF_DEPARTEMENT },
    });
  }
  console.log(`✅ Structure de démonstration : ${departementDemo.code} / ${sectionDemo.code}`);

  const enseignantEmail = testEmail('ENSEIGNANT', comptesTest.emailDomain);
  const enseignantTestUser = await prisma.utilisateur.findUnique({
    where: { email: enseignantEmail },
  });

  if (!enseignantTestUser) {
    console.log(
      `ℹ️  Compte ${enseignantEmail} introuvable — étape de démo pédagogie ignorée (relancer le seed en entier).`,
    );
  } else {
    const personnelDemo = await prisma.personnel.upsert({
      where: { userId: enseignantTestUser.id },
      update: {},
      create: {
        userId: enseignantTestUser.id,
        matricule: 'PERS-ENS-DEMO',
        poste: 'Enseignant-chercheur',
        dateEmbauche: new Date('2020-09-01'),
        salaire: 0,
      },
    });
    console.log(`✅ Personnel démo lié à ${enseignantEmail}: ${personnelDemo.matricule}`);

    const enseignantDemo = await prisma.enseignant.upsert({
      where: { personnelId: personnelDemo.id },
      update: {},
      create: {
        personnelId: personnelDemo.id,
        specialite: "Sciences de l'Éducation",
        grade: 'Maître-Assistant',
      },
    });
    console.log(`✅ Enseignant démo (lié à ${enseignantEmail}): ${enseignantDemo.id}`);

    const coursDemo = await prisma.coursScenarise.upsert({
      where: { codeCours: 'SEDU-L3-S1-101' },
      update: {},
      create: {
        enseignantId: enseignantDemo.id,
        titre: "Psychologie de l'Éducation",
        codeCours: 'SEDU-L3-S1-101',
        description: 'Cours de démonstration (données de seed).',
        objectifsPedagogiques: 'Données de démonstration pour le développement du frontend.',
        statutValidation: StatutValidation.APPROUVE,
      },
    });
    console.log(`✅ CoursScenarise démo: ${coursDemo.codeCours}`);

    const coursClasseDemo = await prisma.coursClasse.upsert({
      where: { coursId_classeId: { coursId: coursDemo.id, classeId: classeDemo.id } },
      update: {},
      create: { coursId: coursDemo.id, classeId: classeDemo.id },
    });
    console.log(`✅ CoursClasse démo (${coursDemo.codeCours} × ${classeDemo.codeClasse})`);

    let epreuveDemo = await prisma.epreuve.findFirst({
      where: { coursClasseId: coursClasseDemo.id, type: TypeEpreuve.CC },
    });
    if (!epreuveDemo) {
      epreuveDemo = await prisma.epreuve.create({
        data: { coursClasseId: coursClasseDemo.id, type: TypeEpreuve.CC },
      });
      console.log('✅ Epreuve démo créée (CC)');
    } else {
      console.log('ℹ️  Epreuve démo (CC) déjà existante');
    }

    // 3 étudiants de démonstration, notés sur cette épreuve
    const etudiantsDemo = [
      { localPart: 'etudiant.demo1', nom: 'Démo', prenom: 'Un', matricule: 'ISSEG-DEMO-0001', note: 14.5 },
      { localPart: 'etudiant.demo2', nom: 'Démo', prenom: 'Deux', matricule: 'ISSEG-DEMO-0002', note: 11 },
      { localPart: 'etudiant.demo3', nom: 'Démo', prenom: 'Trois', matricule: 'ISSEG-DEMO-0003', note: 17 },
    ].map(({ localPart, ...e }) => ({ ...e, email: testEmail(localPart, comptesTest.emailDomain) }));
    const demoStudentPasswordHash = await bcrypt.hash(comptesTest.password, BCRYPT_ROUNDS);
    // Auteur des preuves de paiement de démonstration (S-01b) : le compte de
    // test de la Scolarité, créé plus haut.
    const scolariteDemo = await prisma.utilisateur.findUniqueOrThrow({
      where: { email: testEmail('SCOLARITE', comptesTest.emailDomain) },
    });

    const roleEtudiant = await prisma.role.findUniqueOrThrow({ where: { nomRole: 'ETUDIANT' } });
    for (const e of etudiantsDemo) {
      let etudiantUser = await prisma.utilisateur.findUnique({ where: { email: e.email } });
      if (!etudiantUser) {
        etudiantUser = await prisma.utilisateur.create({
          data: {
            nom: e.nom,
            prenom: e.prenom,
            email: e.email,
            motDePasseHash: demoStudentPasswordHash,
            estActif: true,
            loginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: null,
          },
        });
        console.log(`✅ Utilisateur étudiant démo créé: ${e.email}`);
      }
      // Rôle ETUDIANT : sans lui, le compte se connecte mais reçoit 403 sur
      // toutes les routes réservées aux étudiants.
      await prisma.utilisateurRole.upsert({
        where: { utilisateurId_roleId: { utilisateurId: etudiantUser.id, roleId: roleEtudiant.id } },
        update: {},
        create: { utilisateurId: etudiantUser.id, roleId: roleEtudiant.id },
      });

      const etudiantDemo = await prisma.etudiant.upsert({
        where: { userId: etudiantUser.id },
        update: {},
        create: {
          userId: etudiantUser.id,
          matriculeUnique: e.matricule,
          dateNaissance: new Date('2003-01-01'),
        },
      });

      const inscriptionDemo = await prisma.inscription.upsert({
        where: { etudiantId_anneeId: { etudiantId: etudiantDemo.id, anneeId: anneeDemo.id } },
        update: {},
        create: {
          etudiantId: etudiantDemo.id,
          classeId: classeDemo.id,
          anneeId: anneeDemo.id,
          estActive: true,
        },
      });

      // Régularité (S-01b) : dossier inscrit portant une preuve de paiement
      // Parcoursup FICTIVE (référence DEMO-…), pour que les étudiants de
      // démonstration puissent emprunter ou demander un relevé.
      const dossierDemo = await prisma.dossierInscription.upsert({
        where: { etudiantId_anneeId: { etudiantId: etudiantDemo.id, anneeId: anneeDemo.id } },
        update: {},
        create: {
          etudiantId: etudiantDemo.id,
          anneeId: anneeDemo.id,
          classeId: classeDemo.id,
          documentsFournis: [],
          statutDossier: StatutDossier.INSCRIT,
        },
      });
      const referenceDemo = `DEMO-${e.matricule}`;
      const preuveDemo = await prisma.preuvePaiementParcoursup.findFirst({
        where: { dossierId: dossierDemo.id, annuleeLe: null },
      });
      if (!preuveDemo) {
        await prisma.preuvePaiementParcoursup.create({
          data: {
            dossierId: dossierDemo.id,
            referenceRecu: referenceDemo,
            datePaiement: anneeDemo.dateDebut,
            saisieParId: scolariteDemo.id,
            referenceEnVigueur: referenceDemo,
            dossierEnVigueurId: dossierDemo.id,
          },
        });
      }

      await prisma.noteEtudiant.upsert({
        where: {
          epreuveId_inscriptionId: { epreuveId: epreuveDemo.id, inscriptionId: inscriptionDemo.id },
        },
        update: {},
        create: {
          epreuveId: epreuveDemo.id,
          inscriptionId: inscriptionDemo.id,
          noteBrute: e.note,
        },
      });
      console.log(`✅ NoteEtudiant démo: ${e.matricule} → ${e.note}/20`);
    }
  }

  console.log('🎉 Seed completed successfully!');
}

// Garde d'exécution : ne lance le seed que si ce fichier est exécuté
// directement (`pnpm seed`) — évite de déclencher main() (qui exige
// ADMIN_EMAIL/ADMIN_PASSWORD et écrit en base) quand seed.spec.ts importe
// les constantes et readSeedConfig pour un test unitaire pur. Le client
// Prisma n'est instancié qu'ici, jamais à l'import.
if (require.main === module) {
  const prisma = new PrismaClient();
  main(prisma)
    .catch((e) => {
      console.error('❌ Seed failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
