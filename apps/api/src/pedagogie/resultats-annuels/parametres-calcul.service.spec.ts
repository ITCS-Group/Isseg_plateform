import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ModeArrondi, Prisma, RegleRattrapage, TraitementNoteManquante } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { ParametresCalculDto } from './dto/parametres-calcul.dto';
import { ParametresCalculService } from './parametres-calcul.service';

const DGA = { id: 'dga-1', roles: ['DGA_ETUDES'] };
const D = (v: number) => new Prisma.Decimal(v);

function dto(surcharge: Partial<ParametresCalculDto> = {}): ParametresCalculDto {
  return {
    poidsCC: 1,
    poidsTP: 0,
    poidsExamen: 2,
    decimalesArrondi: 2,
    modeArrondi: ModeArrondi.DEMI_SUPERIEUR,
    seuilValidationCours: 10,
    regleRattrapage: RegleRattrapage.REMPLACE_MOYENNE_COURS,
    noteManquante: TraitementNoteManquante.COURS_INCOMPLET,
    mentions: [{ libelle: 'Passable', seuil: 10 }],
    ...surcharge,
  };
}

function ligne(surcharge: Record<string, unknown> = {}) {
  return {
    id: 'p-1',
    filiereId: 'f-1',
    anneeId: 'a-1',
    poidsCC: D(1),
    poidsTP: D(0),
    poidsExamen: D(2),
    decimalesArrondi: 2,
    modeArrondi: ModeArrondi.DEMI_SUPERIEUR,
    seuilValidationCours: D(10),
    regleRattrapage: RegleRattrapage.REMPLACE_MOYENNE_COURS,
    noteManquante: TraitementNoteManquante.COURS_INCOMPLET,
    mentions: [{ libelle: 'Passable', seuil: 10 }],
    version: 1,
    updatedAt: new Date('2026-12-24T10:00:00Z'),
    filiere: { code: 'SEDU' },
    anneeUniversitaire: { libelle: '2026-2027' },
    ...surcharge,
  };
}

function setup() {
  const prisma = {
    filiere: { findUnique: jest.fn().mockResolvedValue({ id: 'f-1' }) },
    anneeUniversitaire: { findUnique: jest.fn().mockResolvedValue({ id: 'a-1' }) },
    parametresCalculResultats: {
      findUnique: jest.fn().mockResolvedValue(null),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn().mockResolvedValue(ligne()),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    coursClasse: { findUnique: jest.fn() },
    maquetteCoursClasse: { findUnique: jest.fn(), upsert: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const audit = new AuditService();
  jest.spyOn(audit, 'record');
  return { service: new ParametresCalculService(prisma as never, audit), prisma, audit };
}

describe('ParametresCalculService (N-07)', () => {
  it('création : valeurs décimales exactes, audit CREATE dans la transaction', async () => {
    const { service, prisma, audit } = setup();
    const resultat = await service.enregistrer('f-1', 'a-1', dto(), DGA);

    const data = prisma.parametresCalculResultats.create.mock.calls[0][0].data;
    expect(data.poidsExamen).toEqual(D(2));
    expect(data.mentions).toEqual([{ libelle: 'Passable', seuil: 10 }]);
    expect(audit.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        action: 'CREATE',
        entity: 'ParametresCalculResultats',
        entityId: 'p-1',
        actorId: DGA.id,
      }),
    );
    expect(resultat).toMatchObject({
      filiereCode: 'SEDU',
      poidsExamen: 2,
      seuilValidationCours: 10,
      version: 1,
    });
  });

  it.each([
    ['poids tous nuls', dto({ poidsCC: 0, poidsTP: 0, poidsExamen: 0 })],
    [
      'libellés de mention en double',
      dto({
        mentions: [
          { libelle: 'Bien', seuil: 14 },
          { libelle: 'bien', seuil: 15 },
        ],
      }),
    ],
    [
      'seuils de mention en double',
      dto({
        mentions: [
          { libelle: 'A', seuil: 14 },
          { libelle: 'B', seuil: 14 },
        ],
      }),
    ],
  ])('%s → 400, aucune écriture', async (_, valeurs) => {
    const { service, prisma } = setup();
    await expect(service.enregistrer('f-1', 'a-1', valeurs, DGA)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('filière introuvable → 404', async () => {
    const { service, prisma } = setup();
    prisma.filiere.findUnique.mockResolvedValue(null);
    await expect(service.enregistrer('f-x', 'a-1', dto(), DGA)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remplacement sans version → 409 ; version périmée → 409', async () => {
    const { service, prisma } = setup();
    prisma.parametresCalculResultats.findUnique.mockResolvedValue(ligne());
    await expect(service.enregistrer('f-1', 'a-1', dto(), DGA)).rejects.toBeInstanceOf(ConflictException);

    prisma.parametresCalculResultats.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.enregistrer('f-1', 'a-1', dto({ version: 1 }), DGA)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('remplacement : verrou de version, audit UPDATE des seuls champs modifiés', async () => {
    const { service, prisma, audit } = setup();
    prisma.parametresCalculResultats.findUnique.mockResolvedValue(ligne());
    prisma.parametresCalculResultats.findUniqueOrThrow.mockResolvedValue(
      ligne({ seuilValidationCours: D(12), version: 2 }),
    );

    await service.enregistrer('f-1', 'a-1', dto({ seuilValidationCours: 12, version: 1 }), DGA);

    expect(prisma.parametresCalculResultats.updateMany.mock.calls[0][0].where).toEqual({
      id: 'p-1',
      version: 1,
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'ParametresCalculResultats',
      entityId: 'p-1',
      actorId: DGA.id,
      details: {
        champsModifies: ['seuilValidationCours'],
        avant: { seuilValidationCours: '10' },
        apres: { seuilValidationCours: '12' },
        version: 2,
      },
    });
  });

  it('parametresDeCalcul : 409 explicite sans paramètres saisis (aucun défaut)', async () => {
    const { service, prisma } = setup();
    await expect(service.parametresDeCalcul(prisma as never, 'f-1', 'a-1')).rejects.toThrow(/D-03/);
  });

  it('parametresDeCalcul : mentions converties en décimaux', async () => {
    const { service, prisma } = setup();
    prisma.parametresCalculResultats.findUnique.mockResolvedValue(ligne());
    const p = await service.parametresDeCalcul(prisma as never, 'f-1', 'a-1');
    expect(p.poids).toEqual({ CC: D(1), TP: D(0), EXAMEN: D(2) });
    expect(p.mentions).toEqual([{ libelle: 'Passable', seuil: D(10) }]);
  });

  it('maquette : création puis remplacement, audités', async () => {
    const { service, prisma, audit } = setup();
    prisma.coursClasse.findUnique.mockResolvedValue({ id: 'cc-1', cours: { codeCours: 'C1', titre: 'T' } });
    prisma.maquetteCoursClasse.upsert.mockResolvedValue({ id: 'm-1', coefficient: D(2), credits: 6 });

    await expect(service.enregistrerMaquette('cc-1', { coefficient: 2, credits: 6 }, DGA)).resolves.toEqual({
      coursClasseId: 'cc-1',
      codeCours: 'C1',
      titre: 'T',
      coefficient: 2,
      credits: 6,
    });
    expect(audit.record).toHaveBeenLastCalledWith(
      prisma,
      expect.objectContaining({ action: 'CREATE', entity: 'MaquetteCoursClasse', entityId: 'm-1' }),
    );

    prisma.maquetteCoursClasse.findUnique.mockResolvedValue({ id: 'm-1', coefficient: D(1), credits: 6 });
    await service.enregistrerMaquette('cc-1', { coefficient: 2, credits: 6 }, DGA);
    expect(audit.record).toHaveBeenLastCalledWith(
      prisma,
      expect.objectContaining({
        action: 'UPDATE',
        details: expect.objectContaining({
          coursClasseId: 'cc-1',
          champsModifies: ['coefficient', 'credits'],
        }),
      }),
    );
  });

  it('maquette d’un cours-classe introuvable → 404', async () => {
    const { service, prisma } = setup();
    prisma.coursClasse.findUnique.mockResolvedValue(null);
    await expect(
      service.enregistrerMaquette('cc-x', { coefficient: 1, credits: 1 }, DGA),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
