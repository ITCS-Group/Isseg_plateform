import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient, StatutInscriptionCoursSupportIT } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AttestationService } from '../attestations/attestation.service';
import { CoursSupportITService } from '../cours/cours.service';
import { AuditService } from '../../common/audit/audit.service';
import { DocumentsInterneService } from '../../documents/documents-interne.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { OutboxService } from '../../outbox/outbox.service';
import { lireConfigStockage } from '../../storage/storage.config';
import { creerPilotesDisponibles } from '../../storage/storage.module';
import { StorageService } from '../../storage/storage.service';
import { InscriptionCoursSupportITService } from './inscription.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
/**
 * Acteur des mutations, RÉELLEMENT présent en base : `AuditLog.utilisateurId`
 * porte une clé étrangère vers `Utilisateur`.
 */
let acteurId: string;
let repertoire: string;
let storage: StorageService;
let documents: DocumentsService;
let interne: DocumentsInterneService;
let attestations: AttestationService;

const REGISTRE = 'ATTESTATIONS_SUPPORT_IT';
const PDF = Buffer.from('%PDF-1.7\nAttestation de test\n%%EOF\n', 'latin1');
const SHA = createHash('sha256').update(PDF).digest('hex');

async function makeUtilisateur() {
  return prisma.utilisateur.create({
    data: { nom: 'Camara', prenom: 'Aissatou', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
}

function toAuthUser(userId: string, roles: string[]): AuthenticatedUser {
  return {
    id: userId,
    email: 'x@t.local',
    nom: 'Test',
    prenom: 'Test',
    estActif: true,
    roles,
    permissions: [],
  };
}

beforeAll(() => {
  prisma = createTestPrisma();
  repertoire = mkdtempSync(join(tmpdir(), 'isseg-att-it-'));
  const config = lireConfigStockage({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: repertoire });
  const audit = new AuditService();
  storage = new StorageService(prisma as never, audit, creerPilotesDisponibles(config), config);
  documents = new DocumentsService(prisma as never, audit, new OutboxService(), new NumerotationService(), storage);
  documents.onModuleInit();
  interne = new DocumentsInterneService(prisma as never, audit, storage);
  attestations = new AttestationService(prisma as never, documents);
  attestations.onModuleInit();
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(repertoire, { recursive: true, force: true });
});

beforeEach(async () => {
  await truncateAll(prisma);
  const acteur = await prisma.utilisateur.create({
    data: {
      nom: 'Responsable',
      prenom: 'IT',
      email: `acteur-audit-${Date.now()}-${Math.random()}@isseg-test.local`,
      motDePasseHash: 'hash-non-significatif',
      estActif: true,
    },
  });
  acteurId = acteur.id;
  await prisma.registreNumerotation.create({
    data: { code: REGISTRE, libelle: 'Attestation de formation – Support informatique', prefixe: 'ATT-IT' },
  });
});

describe('Intégration — InscriptionCoursSupportITService (isseg_test)', () => {
  it('enroll : réussi, puis un second enroll sur le même cours → ConflictException', async () => {
    const coursService = new CoursSupportITService(prisma as never, new AuditService());
    const service = new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());
    const user = await makeUtilisateur();
    const cours = await coursService.create({
      titre: 'Bureautique niveau 1',
      contenu: 'Word, Excel, PowerPoint',
      niveau: 'Débutant',
      duree: 120,
    }, acteurId);

    const inscription = await service.enroll(cours.id, user.id, acteurId);
    expect(inscription.coursTitre).toBe('Bureautique niveau 1');

    await expect(service.enroll(cours.id, user.id, acteurId)).rejects.toBeInstanceOf(ConflictException);
  });

  it('enroll : cours introuvable → NotFoundException', async () => {
    const service = new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());
    const user = await makeUtilisateur();
    await expect(service.enroll('00000000-0000-0000-0000-000000000000', user.id, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('findAll : un participant ne voit que ses propres inscriptions, RESPONSABLE_IT voit tout', async () => {
    const coursService = new CoursSupportITService(prisma as never, new AuditService());
    const service = new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());
    const userA = await makeUtilisateur();
    const userB = await makeUtilisateur();
    const cours = await coursService.create({
      titre: 'Cybersécurité de base',
      contenu: 'Bonnes pratiques',
      niveau: 'Débutant',
      duree: 60,
    }, acteurId);

    await service.enroll(cours.id, userA.id, acteurId);
    await service.enroll(cours.id, userB.id, acteurId);

    const vuParA = await service.findAll({ page: 1, limit: 20 }, toAuthUser(userA.id, ['ENSEIGNANT']));
    expect(vuParA.data).toHaveLength(1);

    const vuParResponsable = await service.findAll({ page: 1, limit: 20 }, toAuthUser(userA.id, ['RESPONSABLE_IT']));
    expect(vuParResponsable.data[0]).toMatchObject({
      participantNom: 'Camara',
      participantPrenom: 'Aissatou',
    });
    expect(vuParResponsable.data).toHaveLength(2);
  });

  it('findOne : un tiers ne peut pas consulter l’inscription d’un autre', async () => {
    const coursService = new CoursSupportITService(prisma as never, new AuditService());
    const service = new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());
    const userA = await makeUtilisateur();
    const userB = await makeUtilisateur();
    const cours = await coursService.create({
      titre: 'Cybersécurité de base',
      contenu: 'Bonnes pratiques',
      niveau: 'Débutant',
      duree: 60,
    }, acteurId);
    const inscription = await service.enroll(cours.id, userA.id, acteurId);

    await expect(
      service.findOne(inscription.id, toAuthUser(userB.id, ['ENSEIGNANT'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('evaluer : réussite → note persistée, inscription TERMINE, attestation générée ; double évaluation refusée', async () => {
    const coursService = new CoursSupportITService(prisma as never, new AuditService());
    const service = new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());
    const user = await makeUtilisateur();
    const cours = await coursService.create({
      titre: 'Bureautique niveau 1',
      contenu: 'Word, Excel, PowerPoint',
      niveau: 'Débutant',
      duree: 120,
    }, acteurId);
    const inscription = await service.enroll(cours.id, user.id, acteurId);

    const result = await service.evaluer(inscription.id, { note: 17, statutReussite: true }, acteurId);
    expect(result.attestation).toBeDefined();
    expect(result.attestation?.participantNom).toBe('Camara');

    const inscriptionApres = await prisma.inscriptionCoursSupportIT.findUniqueOrThrow({
      where: { id: inscription.id },
    });
    expect(inscriptionApres.statut).toBe(StatutInscriptionCoursSupportIT.TERMINE);

    await expect(service.evaluer(inscription.id, { note: 10, statutReussite: false }, acteurId)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('Intégration — attestations numérotées du support informatique', () => {
  async function inscrire(service: InscriptionCoursSupportITService) {
    const cours = await new CoursSupportITService(prisma as never, new AuditService()).create(
      { titre: 'Bureautique', contenu: 'Word, Excel', niveau: 'Débutant', duree: 120 },
      acteurId,
    );
    const participant = await makeUtilisateur();
    const inscription = await service.enroll(cours.id, participant.id, acteurId);
    return { participant, inscription };
  }
  const creer = () => new InscriptionCoursSupportITService(prisma as never, attestations, new AuditService());

  it('réussite → document numéroté sans la note, lisible par le participant et le responsable IT seulement', async () => {
    const service = creer();
    const { participant, inscription } = await inscrire(service);
    expect(inscription).toMatchObject({ reussite: null, attestation: null });

    const { attestation } = await service.evaluer(inscription.id, { note: 17, statutReussite: true }, acteurId);
    const documentId = attestation?.documentId as string;
    expect(attestation?.numeroReference).toMatch(/^ATT-IT-\d{4}-0*1$/);

    const enBase = await prisma.documentGenere.findUniqueOrThrow({ where: { id: documentId } });
    expect(enBase.donnees).toEqual({
      inscriptionId: inscription.id,
      participant: { nom: 'Camara', prenom: 'Aissatou' },
      formation: { titre: 'Bureautique', niveau: 'Débutant' },
      dateReussite: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(await prisma.outboxEvent.count({ where: { aggregateId: documentId } })).toBe(1);

    await interne.deposerFichier(
      documentId,
      { originalname: 'x.pdf', mimetype: 'application/pdf', size: PDF.length, buffer: PDF },
      SHA,
    );
    const lui = toAuthUser(participant.id, ['ETUDIANT']);
    const vue = await service.findOne(inscription.id, lui);
    expect(vue).toMatchObject({ reussite: true, attestation: { documentId, statut: 'GENERE', revoqueLe: null } });
    const fichierId = vue.attestation?.fichierId as string;

    await expect(documents.findOne(documentId, lui)).resolves.toMatchObject({ id: documentId });
    await expect(storage.trouver(fichierId, lui)).resolves.toBeDefined();
    const responsable = toAuthUser((await makeUtilisateur()).id, ['RESPONSABLE_IT']);
    await expect(storage.trouver(fichierId, responsable)).resolves.toBeDefined();
    const tiers = toAuthUser((await makeUtilisateur()).id, ['ENSEIGNANT']);
    await expect(documents.findOne(documentId, tiers)).rejects.toBeInstanceOf(NotFoundException);
    await expect(storage.trouver(fichierId, tiers)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('registre absent → la note est gardée ; créé ensuite, deux demandes simultanées donnent un seul numéro', async () => {
    await prisma.registreNumerotation.deleteMany();
    const service = creer();
    const { inscription } = await inscrire(service);
    const evaluation = await service.evaluer(inscription.id, { note: 14, statutReussite: true }, acteurId);
    expect(evaluation.attestation).toBeUndefined();
    await expect(service.demanderAttestation(inscription.id, acteurId)).rejects.toThrow(REGISTRE);

    await prisma.registreNumerotation.create({ data: { code: REGISTRE, libelle: 'Attestation', prefixe: 'ATT-IT' } });
    const [a, b] = await Promise.all([
      service.demanderAttestation(inscription.id, acteurId),
      service.demanderAttestation(inscription.id, acteurId),
    ]);
    expect(a.documentId).toBe(b.documentId);
    expect(await prisma.documentGenere.count()).toBe(1);
  });

  it('attestation révoquée → visible comme telle, une nouvelle peut être demandée', async () => {
    const service = creer();
    const { participant, inscription } = await inscrire(service);
    const { attestation } = await service.evaluer(inscription.id, { note: 14, statutReussite: true }, acteurId);
    await documents.revoquerParAdmin(attestation?.documentId as string, 'Identité erronée', acteurId);
    const lui = toAuthUser(participant.id, ['ETUDIANT']);
    expect((await service.findOne(inscription.id, lui)).attestation?.revoqueLe).toBeInstanceOf(Date);

    const nouvelle = await service.demanderAttestation(inscription.id, acteurId);
    expect(nouvelle.documentId).not.toBe(attestation?.documentId);
    const liste = await service.findAll({ page: 1, limit: 20 }, lui);
    expect(liste.data[0].attestation).toMatchObject({ documentId: nouvelle.documentId, revoqueLe: null });
  });

  it('échec → aucune attestation, ni à l’évaluation ni sur demande', async () => {
    const service = creer();
    const { inscription } = await inscrire(service);
    await service.evaluer(inscription.id, { note: 5, statutReussite: false }, acteurId);
    await expect(service.demanderAttestation(inscription.id, acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.documentGenere.count()).toBe(0);
  });
});
