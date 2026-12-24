import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, RegistreCourrier, StatutCourrier } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { NumerotationService } from '../documents/numerotation.service';
import type { StorageService } from '../storage/storage.service';
import type { RegleAccesFichier } from '../storage/storage.types';
import { lireConfigCourrier } from './courrier.config';
import { CourrierService } from './courrier.service';
import type { CreerCourrierDto } from './dto/courrier.dto';

/**
 * Registres du Secrétariat central (C-01) sur une vraie base : numérotation
 * contrôlée par registre (B-06a), contrôles de saisie, contraintes CHECK,
 * corrections historisées avec verrou optimiste, annulation, pièces jointes
 * et règle d'accès aux scans (B-04), audit.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const ANNEE = new Date().getUTCFullYear();

let prisma: PrismaClient;
let service: CourrierService;
let regleScans: RegleAccesFichier | undefined;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[]): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  return { id: user.id, roles };
}

async function registres(): Promise<void> {
  for (const [code, prefixe] of [
    ['COURRIER_ARRIVEE', 'ARR'],
    ['COURRIER_DEPART', 'DEP'],
    ['ACTES_DG', 'ACT'],
  ]) {
    await prisma.registreNumerotation.create({ data: { code, libelle: code, prefixe } });
  }
}

const arrivee = (extra: Partial<CreerCourrierDto> = {}): CreerCourrierDto => ({
  registre: RegistreCourrier.ARRIVEE,
  rubrique: 'CORRESPONDANCE',
  objet: 'Demande de stage',
  correspondant: 'Lycée de Kaloum',
  numeroOrigine: '125/LK/2026',
  dateCourrier: '2026-01-15',
  ...extra,
});

const acte = (extra: Partial<CreerCourrierDto> = {}): CreerCourrierDto => ({
  registre: RegistreCourrier.ACTE,
  rubrique: 'NOTE_SERVICE',
  objet: 'Calendrier des examens',
  ...extra,
});

async function fichier(deposeParId: string, entityId: string | null, entity: string | null = 'Courrier') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'scan.pdf',
      typeMime: 'application/pdf',
      taille: 1234,
      sha256: 'a'.repeat(64),
      deposeParId,
      entity,
      entityId,
    },
  });
}

beforeAll(() => {
  prisma = createTestPrisma();
  const storage = {
    enregistrerRegleAcces: (_entity: string, regle: RegleAccesFichier) => {
      regleScans = regle;
    },
  } as unknown as StorageService;
  service = new CourrierService(
    prisma as never,
    new AuditService(),
    new NumerotationService(),
    storage,
    lireConfigCourrier({}),
  );
  service.onModuleInit();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('CourrierService — enregistrement (C-01)', () => {
  it('numéro attribué par registre, séquence propre à chacun ; audit CREATE', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);

    const a1 = await service.creer(arrivee(), sc);
    const a2 = await service.creer(arrivee({ numeroOrigine: undefined }), sc);
    const d1 = await service.creer(
      {
        registre: RegistreCourrier.DEPART,
        rubrique: 'ATTESTATION',
        objet: 'Attestation',
        correspondant: 'MESRSI',
      },
      sc,
    );
    const x1 = await service.creer(acte(), sc);

    expect([a1.numero, a2.numero, d1.numero, x1.numero]).toEqual([
      `ARR-${ANNEE}-00001`,
      `ARR-${ANNEE}-00002`,
      `DEP-${ANNEE}-00001`,
      `ACT-${ANNEE}-00001`,
    ]);
    expect(a1).toMatchObject({
      registre: 'ARRIVEE',
      annee: ANNEE,
      sequence: 1,
      numeroOrigine: '125/LK/2026',
      dateCourrier: '2026-01-15',
      statut: 'ENREGISTRE',
      enregistreParId: sc.id,
      version: 1,
    });
    expect(x1.correspondant).toBeNull();
    const journal = await prisma.auditLog.findMany({ where: { entity: 'Courrier', entityId: a1.id } });
    expect(journal).toEqual([
      expect.objectContaining({
        action: 'CREATE',
        utilisateurId: sc.id,
        details: { registre: 'ARRIVEE', numero: a1.numero, rubrique: 'CORRESPONDANCE' },
      }),
    ]);
  });

  it('enregistrements simultanés : aucun doublon, aucun trou', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const crees = await Promise.all(Array.from({ length: 8 }, () => service.creer(acte(), sc)));
    expect(crees.map((c) => c.sequence).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('registre de numérotation absent ou inactif : 409, aucun numéro consommé', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    await expect(service.creer(arrivee(), sc)).rejects.toBeInstanceOf(ConflictException);
    await registres();
    await prisma.registreNumerotation.update({ where: { code: 'ACTES_DG' }, data: { actif: false } });
    await expect(service.creer(acte(), sc)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.courrier.count()).toBe(0);
  });

  it.each([
    ['rubrique hors configuration', arrivee({ rubrique: 'DECISION' })],
    ['arrivée sans expéditeur', arrivee({ correspondant: undefined })],
    ['acte avec correspondant', acte({ correspondant: 'DGA' })],
    ['numéro d’origine au départ', { ...arrivee(), registre: RegistreCourrier.DEPART }],
    ['date dans le futur', arrivee({ dateCourrier: `${ANNEE + 1}-01-01` })],
  ])('400 sans numéro consommé (%s)', async (_cas, dto) => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    await expect(service.creer(dto, sc)).rejects.toBeInstanceOf(BadRequestException);
    // Le prochain numéro reste le premier.
    expect((await service.creer(acte(), sc)).sequence).toBe(1);
    expect((await service.creer(arrivee(), sc)).sequence).toBe(1);
  });

  it('contraintes CHECK : la base refuse un acte avec correspondant ou une annulation sans motif', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const x = await service.creer(acte(), sc);
    await expect(
      prisma.courrier.update({ where: { id: x.id }, data: { correspondant: 'X' } }),
    ).rejects.toThrow();
    await expect(
      prisma.courrier.update({ where: { id: x.id }, data: { statut: StatutCourrier.ANNULE } }),
    ).rejects.toThrow();
  });
});

describe('CourrierService — consultation (C-01)', () => {
  it('filtres, recherche insensible à la casse, pagination, du plus récent au plus ancien', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const a = await service.creer(arrivee(), sc);
    const x = await service.creer(acte({ objet: 'Circulaire sur les CONGÉS' }), sc);
    await service.creer(acte({ rubrique: 'CIRCULAIRE', objet: 'Rentrée' }), sc);

    expect((await service.lister({ ...PAGE, registre: RegistreCourrier.ACTE })).meta.total).toBe(2);
    expect((await service.lister({ ...PAGE, rubrique: 'CIRCULAIRE' })).meta.total).toBe(1);
    expect((await service.lister({ ...PAGE, q: 'congés' })).data.map((c) => c.id)).toEqual([x.id]);
    expect((await service.lister({ ...PAGE, q: '125/lk' })).data.map((c) => c.id)).toEqual([a.id]);
    expect((await service.lister({ ...PAGE, q: 'kaloum' })).data.map((c) => c.id)).toEqual([a.id]);
    expect((await service.lister({ ...PAGE, annee: ANNEE - 1 })).meta.total).toBe(0);
    const page1 = await service.lister({ page: 1, limit: 2 });
    const page2 = await service.lister({ page: 2, limit: 2 });
    expect(page2.meta).toEqual({ total: 3, page: 2, limit: 2, totalPages: 2 });
    expect([...page1.data, ...page2.data].map((c) => c.id)).toHaveLength(3);
    expect(new Set([...page1.data, ...page2.data].map((c) => c.id)).size).toBe(3);
    await expect(service.detail('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('CourrierService — corrections et annulation (C-01)', () => {
  it('correction : seuls les champs modifiés sont historisés, version incrémentée, audit', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const a = await service.creer(arrivee({ observations: 'Urgent' }), sc);

    const corrige = await service.corriger(
      a.id,
      {
        version: 1,
        motif: 'Erreur de saisie',
        objet: 'Demande de stage pédagogique',
        correspondant: 'Lycée de Kaloum',
        dateCourrier: '2026-01-16',
        observations: null,
      },
      sc,
    );
    expect(corrige).toMatchObject({
      objet: 'Demande de stage pédagogique',
      dateCourrier: '2026-01-16',
      observations: null,
      version: 2,
      numero: a.numero,
    });
    expect(corrige.corrections).toEqual([
      expect.objectContaining({
        auteurId: sc.id,
        motif: 'Erreur de saisie',
        avant: { objet: 'Demande de stage', dateCourrier: '2026-01-15', observations: 'Urgent' },
        apres: { objet: 'Demande de stage pédagogique', dateCourrier: '2026-01-16', observations: null },
      }),
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'Courrier', entityId: a.id, action: 'UPDATE' },
    });
    expect(audit.details).toMatchObject({
      operation: 'correction',
      champs: ['objet', 'dateCourrier', 'observations'],
    });
  });

  it('correction refusée : version périmée (409), rien à changer, rubrique inconnue, origine au départ (400)', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const a = await service.creer(arrivee(), sc);
    await service.corriger(a.id, { version: 1, motif: 'm', objet: 'Nouveau' }, sc);

    await expect(
      service.corriger(a.id, { version: 1, motif: 'm', objet: 'Autre' }, sc),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.corriger(a.id, { version: 2, motif: 'm', objet: 'Nouveau' }, sc),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.corriger(a.id, { version: 2, motif: 'm', rubrique: 'INCONNUE' }, sc),
    ).rejects.toBeInstanceOf(BadRequestException);
    const d = await service.creer(
      { registre: RegistreCourrier.DEPART, rubrique: 'AUTRE', objet: 'o', correspondant: 'c' },
      sc,
    );
    await expect(
      service.corriger(d.id, { version: 1, motif: 'm', numeroOrigine: '12' }, sc),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await prisma.correctionCourrier.count()).toBe(1);
  });

  it('annulation : motif conservé, numéro non réutilisé, plus aucune modification', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const x = await service.creer(acte(), sc);

    const annule = await service.annuler(x.id, { version: 1, motif: 'Doublon' }, sc);
    expect(annule).toMatchObject({ statut: 'ANNULE', motifAnnulation: 'Doublon', version: 2 });
    expect(annule.annuleLe).toBeInstanceOf(Date);
    expect((await service.creer(acte(), sc)).sequence).toBe(2);

    await expect(service.annuler(x.id, { version: 2, motif: 'm' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.corriger(x.id, { version: 2, motif: 'm', objet: 'o' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect((await service.lister({ ...PAGE, statut: StatutCourrier.ANNULE })).data.map((c) => c.id)).toEqual([
      x.id,
    ]);
  });
});

describe('CourrierService — pièces jointes (C-01)', () => {
  it('rattachement contrôlé, puis lecture du scan selon les droits du registre', async () => {
    await registres();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const autre = await compte(['SECRETARIAT_CENTRAL']);
    const a = await service.creer(arrivee(), sc);
    const x = await service.creer(acte(), sc);

    const scan = await fichier(sc.id, a.id);
    const piece = await service.ajouterPiece(a.id, { fichierId: scan.id }, sc);
    expect(piece).toMatchObject({ fichierId: scan.id, nomOriginal: 'scan.pdf', ajouteParId: sc.id });
    expect((await service.detail(a.id)).pieces).toEqual([expect.objectContaining({ fichierId: scan.id })]);

    await expect(service.ajouterPiece(a.id, { fichierId: scan.id }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      service.ajouterPiece(a.id, { fichierId: (await fichier(autre.id, a.id)).id }, sc),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.ajouterPiece(x.id, { fichierId: (await fichier(sc.id, a.id)).id }, sc),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      service.ajouterPiece(a.id, { fichierId: (await fichier(sc.id, a.id, 'DossierInscription')).id }, sc),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    await service.annuler(x.id, { version: 1, motif: 'Erreur' }, sc);
    await expect(
      service.ajouterPiece(x.id, { fichierId: (await fichier(sc.id, x.id)).id }, sc),
    ).rejects.toBeInstanceOf(ConflictException);

    const lecteur = (roles: string[]) => ({ id: 'u', roles }) as unknown as AuthenticatedUser;
    const vu = { id: scan.id, deposeParId: sc.id, entity: 'Courrier', entityId: a.id };
    expect(await regleScans!(lecteur(['DIRECTEUR_GENERAL']), vu)).toBe(true);
    expect(await regleScans!(lecteur(['ADMIN']), vu)).toBe(false);
    expect(await regleScans!(lecteur(['DIRECTEUR_GENERAL']), { ...vu, entityId: x.id })).toBe(false);
    const nonJoint = await fichier(sc.id, a.id);
    expect(await regleScans!(lecteur(['SECRETARIAT_CENTRAL']), { ...vu, id: nonJoint.id })).toBe(false);
  });
});
