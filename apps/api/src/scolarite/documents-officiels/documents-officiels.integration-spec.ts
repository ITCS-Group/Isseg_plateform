import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST, constaterPaiementTest } from '../../../test/regularite-test';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { DocumentsInterneService } from '../../documents/documents-interne.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { OutboxService } from '../../outbox/outbox.service';
import { ParametresCalculService } from '../../pedagogie/resultats-annuels/parametres-calcul.service';
import { ResultatsAnnuelsService } from '../../pedagogie/resultats-annuels/resultats-annuels.service';
import { RelevesNotesService } from '../../pedagogie/releves-notes/releves-notes.service';
import { lireConfigStockage } from '../../storage/storage.config';
import { creerPilotesDisponibles } from '../../storage/storage.module';
import { StorageService } from '../../storage/storage.service';
import { RegularityService } from '../regularity/regularity.service';
import { DemandesDocumentsService } from './demandes-documents.service';
import { DiplomesService } from './diplomes.service';
import { lireConfigDocumentsOfficiels } from './documents-officiels.config';

/**
 * Documents officiels (S-05) sur une vraie base : demandes (conformité,
 * paiement, génération B-06, délivrance, rejet), régularité, relevé délégué
 * à N-08, plafond sous concurrence, diplômes (signatures ordonnées, rejet,
 * délivrance), lecture des PDF, contraintes en base.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const PDF = Buffer.from('%PDF-1.7\nDocument officiel de test S-05\n%%EOF\n', 'latin1');
const SHA = createHash('sha256').update(PDF).digest('hex');
const recu = () => ({ originalname: 'x.pdf', mimetype: 'application/pdf', size: PDF.length, buffer: PDF });

let prisma: PrismaClient;
let repertoire: string;
let audit: AuditService;
let notifications: NotificationsService;
let documents: DocumentsService;
let interne: DocumentsInterneService;
let regularite: RegularityService;
let releves: RelevesNotesService;
let demandes: DemandesDocumentsService;
let diplomes: DiplomesService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], nom = 'N'): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function chefDe(departementId: string): Promise<Compte> {
  const chef = await compte(['CHEF_DEPARTEMENT'], 'Chef');
  const fiche = await prisma.personnel.create({
    data: {
      userId: chef.id,
      matricule: uid('MAT'),
      poste: 'Chef de département',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
    },
  });
  await prisma.departement.update({ where: { id: departementId }, data: { directeurId: fiche.id } });
  return chef;
}

async function scenario(options: { regulier?: boolean } = {}) {
  const scolarite = await compte(['SCOLARITE'], 'Scol');
  const dg = await compte(['DIRECTEUR_GENERAL'], 'Directeur');
  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Formation et administration de l’éducation', description: 'd' },
  });
  const chef = await chefDe(departement.id);
  const filiere = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'Sciences de test', departementId: departement.id },
  });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'L3 A', niveau: 'L3', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU2026'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
      estActive: true,
    },
  });
  const etudiantCompte = await compte(['ETUDIANT'], 'Camara');
  const matricule = uid('ISSEG');
  const etudiant = await prisma.etudiant.create({
    data: {
      userId: etudiantCompte.id,
      matriculeUnique: matricule,
      dateNaissance: new Date(Date.UTC(2003, 0, 2)),
    },
  });
  await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id },
  });
  if (options.regulier !== false) {
    await constaterPaiementTest(
      prisma,
      { etudiantId: etudiant.id, anneeId: annee.id, classeId: classe.id },
      scolarite.id,
    );
  }
  for (const [code, prefixe] of [
    ['ATTESTATIONS', 'ATT'],
    ['CERTIFICATS_SCOLARITE', 'CS'],
    ['DIPLOMES', 'DIP'],
  ]) {
    await prisma.registreNumerotation.create({ data: { code, libelle: code, prefixe } });
  }
  return { scolarite, dg, chef, departement, filiere, classe, annee, etudiantCompte, etudiant, matricule };
}

function construire(env: Record<string, string> = {}) {
  const config = lireConfigDocumentsOfficiels(env);
  demandes = new DemandesDocumentsService(
    prisma as never,
    audit,
    notifications,
    documents,
    regularite,
    releves,
    config,
  );
  diplomes = new DiplomesService(prisma as never, audit, notifications, documents, config);
}

beforeAll(() => {
  prisma = createTestPrisma();
  repertoire = mkdtempSync(join(tmpdir(), 'isseg-s05-'));
  const configStockage = lireConfigStockage({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: repertoire });
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  const storage = new StorageService(
    prisma as never,
    audit,
    creerPilotesDisponibles(configStockage),
    configStockage,
  );
  documents = new DocumentsService(
    prisma as never,
    audit,
    new OutboxService(),
    new NumerotationService(),
    storage,
  );
  documents.onModuleInit();
  interne = new DocumentsInterneService(prisma as never, audit, storage);
  regularite = new RegularityService(prisma as never, audit, CONFIG_REGULARITE_TEST);
  const parametres = new ParametresCalculService(prisma as never, audit);
  const resultats = new ResultatsAnnuelsService(
    prisma as never,
    audit,
    new PerimetreService(prisma as never),
    parametres,
    { creditsObjectifDiplome: 129 },
  );
  releves = new RelevesNotesService(prisma as never, audit, resultats, parametres, regularite, documents, {
    dureeJours: 15,
  });
  releves.onModuleInit();
  construire();
  // Règles de lecture des modèles S-05 : enregistrées une fois (une par modèle).
  demandes.onModuleInit();
  diplomes.onModuleInit();
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(repertoire, { recursive: true, force: true });
});

beforeEach(async () => {
  await truncateAll(prisma);
});

const lecteur = (c: Compte) => c as never;

describe('Demandes de documents (S-05)', () => {
  it('certificat payant : dépôt, conformité, paiement, génération B-06, délivrance tracée', async () => {
    const s = await scenario();
    const d = await demandes.creerPourMoi(
      { type: 'CERTIFICAT_SCOLARITE', anneeId: s.annee.id },
      s.etudiantCompte,
    );
    expect(d).toMatchObject({ statut: 'DEPOSEE', payante: true, parEtudiant: true, version: 1 });
    const notif = await prisma.notification.findFirstOrThrow({ where: { entityId: d.id } });
    expect(notif).toMatchObject({ destinataireId: s.scolarite.id, lien: `/scolarite/documents/${d.id}` });

    await demandes.constaterConformite(d.id, { version: 1 }, s.scolarite);
    await expect(demandes.generer(d.id, { version: 2 }, s.scolarite)).rejects.toThrow(
      /constater le paiement/,
    );
    const payee = await demandes.constaterPaiement(
      d.id,
      { version: 2, referenceRecu: 'Q-2026-1', datePaiement: '2026-12-20', montant: 10000 },
      s.scolarite,
    );
    expect(payee).toMatchObject({ statut: 'PAIEMENT_CONSTATE', paiementDate: '2026-12-20', version: 3 });

    // Un reçu ne paie qu'une demande en vigueur.
    const autre = await demandes.creer(
      { type: 'ATTESTATION_NIVEAU', anneeId: s.annee.id, matricule: s.matricule },
      s.scolarite,
    );
    await demandes.constaterConformite(autre.id, { version: 1 }, s.scolarite);
    await expect(
      demandes.constaterPaiement(
        autre.id,
        { version: 2, referenceRecu: 'Q-2026-1', datePaiement: '2026-12-20' },
        s.scolarite,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const generee = await demandes.generer(d.id, { version: 3 }, s.scolarite);
    expect(generee.document).toMatchObject({ statut: 'DEMANDE' });
    expect(generee.document?.numero).toMatch(/^CS-\d{4}-0*1$/);
    const doc = await prisma.documentGenere.findUniqueOrThrow({ where: { id: generee.document?.id } });
    expect(doc).toMatchObject({
      modele: 'CERTIFICAT_SCOLARITE_V1',
      entity: 'DemandeDocument',
      entityId: d.id,
    });
    expect(doc.donnees).toMatchObject({ etudiant: { matricule: s.matricule }, niveau: 'L3' });
    expect(await prisma.outboxEvent.count({ where: { aggregateId: doc.id } })).toBe(1);
    await expect(demandes.generer(d.id, { version: 4 }, s.scolarite)).rejects.toThrow(/déjà généré/);
    await expect(demandes.rejeter(d.id, { version: 4, motif: 'Erreur' }, s.scolarite)).rejects.toThrow(
      /numéroté/,
    );

    // PDF : l'étudiant ne le lit qu'une fois délivré ; un autre agent de la Scolarité, toujours.
    const collegue = await compte(['SCOLARITE']);
    await expect(documents.findOne(doc.id, lecteur(collegue))).resolves.toMatchObject({ id: doc.id });
    await expect(documents.findOne(doc.id, lecteur(s.etudiantCompte))).rejects.toBeInstanceOf(
      NotFoundException,
    );

    await expect(
      demandes.delivrer(d.id, { version: 4, remisA: 'L’étudiant en personne' }, s.scolarite),
    ).rejects.toThrow(/pas archivé/);
    await interne.deposerFichier(doc.id, recu(), SHA);
    const delivree = await demandes.delivrer(
      d.id,
      { version: 4, remisA: 'L’étudiant en personne' },
      s.scolarite,
    );
    expect(delivree).toMatchObject({ statut: 'DELIVREE', remisA: 'L’étudiant en personne', version: 5 });
    expect(delivree.journal.map((j) => j.action)).toEqual([
      'DEPOT',
      'CONFORMITE',
      'PAIEMENT',
      'GENERATION',
      'DELIVRANCE',
    ]);
    expect(delivree.journal[4]).toMatchObject({ acteurId: s.scolarite.id, statutApres: 'DELIVREE' });
    await expect(documents.findOne(doc.id, lecteur(s.etudiantCompte))).resolves.toMatchObject({ id: doc.id });
    expect(await prisma.auditLog.count({ where: { entity: 'DemandeDocument', entityId: d.id } })).toBe(5);
  });

  it('document révoqué avant sa délivrance : jamais délivré, régénéré sous un nouveau numéro', async () => {
    const s = await scenario();
    const d = await demandes.creer(
      { type: 'CERTIFICAT_SCOLARITE', anneeId: s.annee.id, matricule: s.matricule },
      s.scolarite,
    );
    await demandes.constaterConformite(d.id, { version: 1 }, s.scolarite);
    await demandes.constaterPaiement(
      d.id,
      { version: 2, referenceRecu: 'Q-REV', datePaiement: '2026-12-01' },
      s.scolarite,
    );
    const premiere = await demandes.generer(d.id, { version: 3 }, s.scolarite);
    const ancienId = premiere.document?.id as string;
    await interne.deposerFichier(ancienId, recu(), SHA);
    await documents.revoquerParAdmin(ancienId, 'Identité erronée', s.scolarite.id);

    const remise = { version: 4, remisA: 'Le titulaire' };
    await expect(demandes.delivrer(d.id, remise, s.scolarite)).rejects.toThrow(/révoqué/);
    const seconde = await demandes.generer(d.id, { version: 4 }, s.scolarite);
    expect(seconde).toMatchObject({ statut: 'PAIEMENT_CONSTATE', version: 5 });
    expect(seconde.document).toMatchObject({ statut: 'DEMANDE', revoqueLe: null });
    expect(seconde.document?.numero).not.toBe(premiere.document?.numero);
    await interne.deposerFichier(seconde.document?.id as string, recu(), SHA);
    await expect(demandes.delivrer(d.id, { ...remise, version: 5 }, s.scolarite)).resolves.toMatchObject({
      statut: 'DELIVREE',
    });
  });

  it('régularité exigée pour le certificat ; rejet motivé qui libère le reçu', async () => {
    const s = await scenario({ regulier: false });
    const d = await demandes.creer(
      { type: 'CERTIFICAT_SCOLARITE', anneeId: s.annee.id, matricule: s.matricule },
      s.scolarite,
    );
    await demandes.constaterConformite(d.id, { version: 1 }, s.scolarite);
    const recuPaiement = { referenceRecu: 'Q-9', datePaiement: '2026-12-01' };
    await demandes.constaterPaiement(d.id, { version: 2, ...recuPaiement }, s.scolarite);
    await expect(demandes.generer(d.id, { version: 3 }, s.scolarite)).rejects.toThrow(/pas régulier/);
    expect(await prisma.documentGenere.count()).toBe(0);

    const rejetee = await demandes.rejeter(d.id, { version: 3, motif: 'Étudiant non régulier' }, s.scolarite);
    expect(rejetee).toMatchObject({ statut: 'REJETEE', motifRejet: 'Étudiant non régulier' });
    const notif = await prisma.notification.findFirstOrThrow({
      where: {
        entityId: d.id,
        destinataireId: s.etudiantCompte.id,
        titre: { startsWith: 'Demande rejetée' },
      },
    });
    expect(notif.message).toContain('Étudiant non régulier');

    const nouvelle = await demandes.creer(
      { type: 'ATTESTATION_NIVEAU', anneeId: s.annee.id, matricule: s.matricule },
      s.scolarite,
    );
    await demandes.constaterConformite(nouvelle.id, { version: 1 }, s.scolarite);
    await expect(
      demandes.constaterPaiement(nouvelle.id, { version: 2, ...recuPaiement }, s.scolarite),
    ).resolves.toMatchObject({ statut: 'PAIEMENT_CONSTATE' });
    // L'attestation n'exige pas la régularité (configuration par défaut).
    await expect(demandes.generer(nouvelle.id, { version: 3 }, s.scolarite)).resolves.toMatchObject({
      document: { numero: expect.stringMatching(/^ATT-/) },
    });
  });

  it('type gratuit : génération dès la conformité, complément imprimé ; relevé délégué à N-08', async () => {
    construire({ DOCUMENTS_OFFICIELS_TYPES_PAYANTS: 'AUCUN' });
    try {
      const s = await scenario();
      const d = await demandes.creerPourMoi(
        { type: 'ATTESTATION_SOUTENANCE', anneeId: s.annee.id, motifDemande: 'Concours' },
        s.etudiantCompte,
      );
      expect(d.payante).toBe(false);
      await demandes.constaterConformite(
        d.id,
        { version: 1, complement: 'Mémoire soutenu le 12/07/2026' },
        s.scolarite,
      );
      await expect(
        demandes.constaterPaiement(
          d.id,
          { version: 2, referenceRecu: 'Q-1', datePaiement: '2026-12-01' },
          s.scolarite,
        ),
      ).rejects.toThrow(/pas payant/);
      const generee = await demandes.generer(d.id, { version: 2 }, s.scolarite);
      const doc = await prisma.documentGenere.findUniqueOrThrow({ where: { id: generee.document?.id } });
      expect(doc.donnees).toMatchObject({
        libelle: 'Attestation de soutenance',
        complement: 'Mémoire soutenu le 12/07/2026',
      });
      expect(JSON.stringify(doc.donnees)).not.toContain('Concours');

      // Relevé : N-08 applique ses conditions (ici, registre RELEVE_NOTES absent) ; rien n'est lié.
      const r = await demandes.creerPourMoi(
        { type: 'RELEVE_EXTRAIT_ANNUEL', anneeId: s.annee.id },
        s.etudiantCompte,
      );
      await demandes.constaterConformite(r.id, { version: 1 }, s.scolarite);
      await expect(demandes.generer(r.id, { version: 2 }, s.scolarite)).rejects.toThrow(/RELEVE_NOTES/);
      expect(await prisma.demandeDocument.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({
        documentId: null,
        version: 2,
      });
    } finally {
      construire();
    }
  });

  it('dépôt : inscription exigée, plafond tenu sous concurrence, lecture limitée à l’étudiant concerné', async () => {
    construire({ DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT: '2' });
    try {
      const s = await scenario();
      const autreAnnee = await prisma.anneeUniversitaire.create({
        data: { libelle: uid('AU'), dateDebut: new Date(), dateFin: new Date() },
      });
      await expect(
        demandes.creerPourMoi({ type: 'ATTESTATION_NIVEAU', anneeId: autreAnnee.id }, s.etudiantCompte),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      const resultats = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          demandes.creerPourMoi({ type: 'ATTESTATION_NIVEAU', anneeId: s.annee.id }, s.etudiantCompte),
        ),
      );
      expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
      const page = await demandes.miennes(PAGE, s.etudiantCompte);
      expect(page.meta.total).toBe(2);
      const intrus = await compte(['ETUDIANT']);
      await expect(demandes.detail(page.data[0].id, intrus)).rejects.toBeInstanceOf(NotFoundException);
      expect((await demandes.lister({ ...PAGE, q: 'camara' })).meta.total).toBe(2);
    } finally {
      construire();
    }
  });

  it('annulation d’un certificat délivré : révoqué, trace conservée, reçu réutilisable', async () => {
    const s = await scenario();
    const paiement = { version: 2, referenceRecu: 'Q-ANN', datePaiement: '2026-12-01' };
    const deposer = async () => {
      const d = await demandes.creer(
        { type: 'CERTIFICAT_SCOLARITE', anneeId: s.annee.id, matricule: s.matricule },
        s.scolarite,
      );
      await demandes.constaterConformite(d.id, { version: 1 }, s.scolarite);
      return d.id;
    };
    const id = await deposer();
    await demandes.constaterPaiement(id, paiement, s.scolarite);
    await expect(demandes.annuler(id, { version: 3, motif: 'Erreur' }, s.scolarite)).rejects.toThrow(
      /se rejette/,
    );
    const documentId = (await demandes.generer(id, { version: 3 }, s.scolarite)).document?.id as string;
    await interne.deposerFichier(documentId, recu(), SHA);
    await demandes.delivrer(id, { version: 4, remisA: 'Le titulaire' }, s.scolarite);

    // Deux annulations simultanées : un seul effet.
    const dto = { version: 5, motif: 'Identité erronée' };
    const issues = await Promise.allSettled([
      demandes.annuler(id, dto, s.scolarite),
      demandes.annuler(id, dto, s.scolarite),
    ]);
    expect(issues.filter((i) => i.status === 'fulfilled')).toHaveLength(1);
    expect(await demandes.detail(id, s.etudiantCompte)).toMatchObject({
      statut: 'ANNULEE',
      motifAnnulation: 'Identité erronée',
      remisA: 'Le titulaire',
      delivreLe: expect.any(Date),
      document: { revoqueLe: expect.any(Date) },
    });
    const { jetonVerification } = await prisma.documentGenere.findUniqueOrThrow({
      where: { id: documentId },
    });
    await expect(documents.verifier(jetonVerification)).resolves.toMatchObject({ valide: false });
    // Le PDF annulé n'est plus lisible par l'étudiant ; la Scolarité garde l'archive.
    await expect(documents.findOne(documentId, lecteur(s.etudiantCompte))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(documents.findOne(documentId, lecteur(s.scolarite))).resolves.toMatchObject({
      motifRevocation: 'Annulation : Identité erronée',
    });
    expect(
      await prisma.notification.count({
        where: {
          entityId: id,
          destinataireId: s.etudiantCompte.id,
          titre: { startsWith: 'Document annulé' },
        },
      }),
    ).toBe(1);

    // Le même reçu sert à la demande de remplacement.
    const remplacement = await deposer();
    await expect(demandes.constaterPaiement(remplacement, paiement, s.scolarite)).resolves.toMatchObject({
      statut: 'PAIEMENT_CONSTATE',
    });
  });

  it('contraintes en base : délivrance sans document ni destinataire refusée', async () => {
    const s = await scenario();
    const d = await demandes.creer(
      { type: 'ATTESTATION_NIVEAU', anneeId: s.annee.id, matricule: s.matricule },
      s.scolarite,
    );
    await expect(
      prisma.demandeDocument.update({
        where: { id: d.id },
        data: { statut: 'DELIVREE', conformeLe: new Date() },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.demandeDocument.update({ where: { id: d.id }, data: { paiementReference: 'Q-1' } }),
    ).rejects.toThrow();
  });
});

describe('Diplômes (S-05)', () => {
  const elaboration = (s: Awaited<ReturnType<typeof scenario>>) => ({
    matricule: s.matricule,
    anneeId: s.annee.id,
    intitule: 'Licence professionnelle en Sciences de l’Éducation',
    mention: 'Bien',
  });

  it('élaboration, signature du département puis de la direction, génération et délivrance', async () => {
    const s = await scenario();
    const dip = await diplomes.elaborer(elaboration(s), s.scolarite);
    expect(dip).toMatchObject({ statut: 'ELABORE', departementId: s.departement.id, version: 1 });
    expect(
      await prisma.notification.findFirst({ where: { entityId: dip.id, destinataireId: s.chef.id } }),
    ).not.toBeNull();
    await expect(diplomes.elaborer(elaboration(s), s.scolarite)).rejects.toBeInstanceOf(ConflictException);

    // Ordre imposé : la direction ne signe pas avant le département.
    await expect(diplomes.signerDirection(dip.id, { version: 1 }, s.dg)).rejects.toThrow(/statut ELABORE/);
    // Un chef d'un autre département ne signe pas.
    const autreDep = await prisma.departement.create({
      data: { code: uid('D'), nom: 'Autre', description: 'd' },
    });
    const autreChef = await chefDe(autreDep.id);
    await expect(diplomes.signerDepartement(dip.id, { version: 1 }, autreChef)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect((await diplomes.lister(PAGE, autreChef)).meta.total).toBe(0);
    expect((await diplomes.lister(PAGE, s.chef)).meta.total).toBe(1);

    // Chaque signataire relit tout ce qu'il signe : filière et département compris.
    expect((await diplomes.detail(dip.id, s.chef)).donnees).toEqual(dip.donnees);
    expect(dip.donnees).toMatchObject({
      intitule: 'Licence professionnelle en Sciences de l’Éducation',
      mention: 'Bien',
      etudiant: {
        matricule: elaboration(s).matricule,
        dateNaissance: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      },
      filiere: { nom: expect.any(String) },
      departement: s.departement.nom,
    });

    const signe = await diplomes.signerDepartement(dip.id, { version: 1 }, s.chef);
    expect(signe.signatureDepartement).toMatchObject({ parId: s.chef.id });
    const notifDg = await prisma.notification.findFirst({
      where: { entityId: dip.id, destinataireId: s.dg.id },
    });
    expect(notifDg).not.toBeNull();

    // Deux signatures simultanées de la direction : une seule passe, un seul numéro.
    const resultats = await Promise.allSettled([
      diplomes.signerDirection(dip.id, { version: 2 }, s.dg),
      diplomes.signerDirection(dip.id, { version: 2 }, s.dg),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.documentGenere.count()).toBe(1);
    const finalise = await diplomes.detail(dip.id, s.dg);
    expect(finalise).toMatchObject({ statut: 'SIGNE_DIRECTION', version: 3 });
    expect(finalise.document?.numero).toMatch(/^DIP-/);
    const doc = await prisma.documentGenere.findUniqueOrThrow({ where: { id: finalise.document?.id } });
    expect(doc.donnees).toMatchObject({
      intitule: 'Licence professionnelle en Sciences de l’Éducation',
      empreinte: dip.empreinte,
      signatures: { departement: { nom: 'Chef' }, direction: { nom: 'Directeur' } },
    });

    await expect(
      diplomes.rejeter(dip.id, { version: 3, motif: 'Trop tard' }, s.scolarite),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      diplomes.delivrer(dip.id, { version: 3, remisA: 'Le titulaire' }, s.scolarite),
    ).rejects.toThrow(/pas archivé/);
    await expect(documents.findOne(doc.id, lecteur(s.etudiantCompte))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await interne.deposerFichier(doc.id, recu(), SHA);
    const delivre = await diplomes.delivrer(dip.id, { version: 3, remisA: 'Le titulaire' }, s.scolarite);
    expect(delivre).toMatchObject({ statut: 'DELIVRE', remisA: 'Le titulaire' });
    expect(delivre.journal.map((j) => j.action)).toEqual([
      'ELABORATION',
      'SIGNATURE_DEPARTEMENT',
      'SIGNATURE_DIRECTION',
      'DELIVRANCE',
    ]);
    await expect(documents.findOne(doc.id, lecteur(s.etudiantCompte))).resolves.toMatchObject({ id: doc.id });
    await expect(diplomes.detail(dip.id, s.etudiantCompte)).resolves.toMatchObject({ statut: 'DELIVRE' });
    expect(await prisma.auditLog.count({ where: { entity: 'Diplome', entityId: dip.id } })).toBe(4);
  });

  it('refus de signer par la direction : rejet motivé, nouvelle élaboration possible', async () => {
    const s = await scenario();
    const dip = await diplomes.elaborer(elaboration(s), s.scolarite);
    await expect(diplomes.rejeter(dip.id, { version: 1, motif: 'x' }, s.dg)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await diplomes.signerDepartement(dip.id, { version: 1 }, s.chef);
    const rejete = await diplomes.rejeter(dip.id, { version: 2, motif: 'Mention erronée' }, s.dg);
    expect(rejete).toMatchObject({ statut: 'REJETE', motifRejet: 'Mention erronée' });
    const notif = await prisma.notification.findFirstOrThrow({
      where: { entityId: dip.id, destinataireId: s.scolarite.id, titre: 'Diplôme rejeté' },
    });
    expect(notif.message).toContain('Mention erronée');
    await expect(
      diplomes.elaborer({ ...elaboration(s), mention: 'Assez bien' }, s.scolarite),
    ).resolves.toMatchObject({ statut: 'ELABORE' });
    expect(await prisma.documentGenere.count()).toBe(0);
  });

  it('diplôme annulé, avant ou après délivrance : révoqué, nouvelle élaboration possible', async () => {
    const s = await scenario();
    const signer = async () => {
      const { id } = await diplomes.elaborer(elaboration(s), s.scolarite);
      await diplomes.signerDepartement(id, { version: 1 }, s.chef);
      const signe = await diplomes.signerDirection(id, { version: 2 }, s.dg);
      return { id, documentId: signe.document?.id as string };
    };
    // Révoqué par ADMIN puis annulé : le premier motif de révocation est conservé.
    const premier = await signer();
    await documents.revoquerParAdmin(premier.documentId, 'Erreur de saisie', s.scolarite.id);
    const annule = await diplomes.annuler(premier.id, { version: 3, motif: 'Mention erronée' }, s.scolarite);
    expect(annule).toMatchObject({
      statut: 'ANNULE',
      motifAnnulation: 'Mention erronée',
      delivreLe: null,
      signatureDirection: { parId: s.dg.id },
    });
    expect(annule.journal.at(-1)).toMatchObject({ action: 'ANNULATION', statutAvant: 'SIGNE_DIRECTION' });
    expect(
      await prisma.documentGenere.findUniqueOrThrow({ where: { id: premier.documentId } }),
    ).toMatchObject({ motifRevocation: 'Erreur de saisie' });
    const informes = await prisma.notification.findMany({
      where: { entityId: premier.id, titre: 'Diplôme annulé' },
      select: { destinataireId: true },
    });
    expect(informes.map((n) => n.destinataireId).sort()).toEqual(
      [s.etudiantCompte.id, s.chef.id, s.dg.id].sort(),
    );

    const second = await signer();
    await interne.deposerFichier(second.documentId, recu(), SHA);
    await diplomes.delivrer(second.id, { version: 3, remisA: 'Le titulaire' }, s.scolarite);
    await expect(diplomes.elaborer(elaboration(s), s.scolarite)).rejects.toBeInstanceOf(ConflictException);
    await expect(
      diplomes.annuler(second.id, { version: 4, motif: 'Intitulé erroné' }, s.scolarite),
    ).resolves.toMatchObject({ statut: 'ANNULE', remisA: 'Le titulaire' });
    await expect(diplomes.elaborer(elaboration(s), s.scolarite)).resolves.toMatchObject({
      statut: 'ELABORE',
    });
    expect(await prisma.documentGenere.count({ where: { revoqueLe: null } })).toBe(0);
  });

  it('contraintes en base : annulation sans motif, ou diplôme annulé encore en vigueur, refusés', async () => {
    const s = await scenario();
    const { id } = await diplomes.elaborer(elaboration(s), s.scolarite);
    await diplomes.signerDepartement(id, { version: 1 }, s.chef);
    await diplomes.signerDirection(id, { version: 2 }, s.dg);
    const annuleLe = new Date();
    for (const data of [
      { statut: 'ANNULE' as const, cleEnVigueur: null },
      { statut: 'ANNULE' as const, annuleLe, motifAnnulation: 'x' },
      { annuleLe, motifAnnulation: 'x' },
      { cleEnVigueur: null },
    ]) {
      await expect(prisma.diplome.update({ where: { id }, data })).rejects.toThrow();
    }
  });

  it('contraintes en base : signature de la direction sans celle du département refusée', async () => {
    const s = await scenario();
    const dip = await diplomes.elaborer(elaboration(s), s.scolarite);
    await expect(
      prisma.diplome.update({
        where: { id: dip.id },
        data: { signeDirectionLe: new Date(), signeDirectionParId: s.dg.id },
      }),
    ).rejects.toThrow();
  });
});
