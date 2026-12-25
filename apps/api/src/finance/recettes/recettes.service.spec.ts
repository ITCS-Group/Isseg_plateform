import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuditService } from '../../common/audit/audit.service';
import type { NumerotationService } from '../../documents/numerotation.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import { OrdresRecettesService } from './ordres-recettes.service';
import { lireConfigRecettes } from './recettes.config';
import { debutDeTrimestre, etatSubvention, finDeTrimestre, SubventionsService } from './subventions.service';

const D = (v: string | number) => new Prisma.Decimal(v);
const jour = (j: string) => new Date(`${j}T00:00:00Z`);

describe('Subventions trimestrielles — calculs (F-05)', () => {
  it('bornes des trimestres', () => {
    expect([1, 2, 3, 4].map((t) => finDeTrimestre(2027, t))).toEqual([
      '2027-03-31',
      '2027-06-30',
      '2027-09-30',
      '2027-12-31',
    ]);
    expect(finDeTrimestre(2028, 1)).toBe('2028-03-31');
    expect([1, 2, 3, 4].map((t) => debutDeTrimestre(2027, t))).toEqual([
      '2027-01-01',
      '2027-04-01',
      '2027-07-01',
      '2027-10-01',
    ]);
  });

  it.each([
    ['à venir', '0', '2027-03-31', '2027-03-15', 'A_VENIR', 0],
    ['partiel avant échéance', '100', '2027-03-31', '2027-03-31', 'PARTIEL', 0],
    ['en retard, rien reçu', '0', '2027-03-31', '2027-04-10', 'EN_RETARD', 10],
    ['en retard, partiel', '999', '2027-03-31', '2027-04-01', 'EN_RETARD', 1],
    ['reçu', '1000', '2027-03-31', '2027-06-01', 'RECU', 0],
    ['excédent', '1500', '2027-03-31', '2027-02-01', 'RECU', 0],
  ])('%s', (_cas, recu, echeance, aujourdhui, etat, joursRetard) => {
    expect(
      etatSubvention(
        { montantAttendu: D(1000), montantRecu: D(recu), dateEcheance: jour(echeance) },
        aujourdhui,
      ),
    ).toEqual({ etat, joursRetard });
  });
});

describe('Services des recettes — contrôles sans base (F-05)', () => {
  const config = lireConfigRecettes({});
  const audit = { record: jest.fn() } as unknown as AuditService;
  const notifications = { notifier: jest.fn() } as unknown as NotificationsService;
  const storage = { enregistrerRegleAcces: jest.fn() } as unknown as StorageService;
  const numerotation = { attribuer: jest.fn() } as unknown as NumerotationService;
  const daf = { id: 'daf', roles: ['DAF'] };
  const ac = { id: 'ac', roles: ['AGENT_COMPTABLE'] };

  function prismaAvec(tx: Record<string, unknown>) {
    return {
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
      ...tx,
    };
  }

  it('lecture : union des rôles configurés et des rôles d’action, ADMIN compris', () => {
    const s = new OrdresRecettesService({} as never, audit, numerotation, storage, notifications, config);
    expect([...s.rolesLecture()].sort()).toEqual(
      ['ADMIN', 'AGENT_COMPTABLE', 'CONTROLEUR_FINANCIER', 'DAF', 'DIRECTEUR_GENERAL'].sort(),
    );
    expect(s.rolesPieces()).toEqual(['DAF', 'AGENT_COMPTABLE']);
  });

  it('origine AUTRE sans partie versante et montant nul refusés avant toute écriture', async () => {
    const prisma = prismaAvec({});
    const s = new OrdresRecettesService(prisma as never, audit, numerotation, storage, notifications, config);
    const base = { objet: 'Location de salle', montant: '1000', exercice: 2027 };
    await expect(s.creer({ ...base, origine: 'AUTRE' }, daf)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.creer({ ...base, origine: 'SUBVENTION_ETAT', montant: '0' }, daf)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('recouvrement : date future refusée ; l’auteur de l’émission ne recouvre pas (403)', async () => {
    const ordre = {
      id: 'o1',
      statut: 'EMIS',
      version: 2,
      createurId: 'daf',
      montant: D(1000),
      numero: 'OR-2027-00001',
    };
    const tx = {
      ordreRecettes: { findUnique: jest.fn().mockResolvedValue(ordre), updateMany: jest.fn() },
      historiqueOrdreRecettes: { findMany: jest.fn().mockResolvedValue([{ acteurId: 'ac' }]) },
    };
    const prisma = prismaAvec(tx);
    const s = new OrdresRecettesService(prisma as never, audit, numerotation, storage, notifications, config);
    await expect(
      s.recouvrer('o1', { version: 2, dateRecouvrement: '2999-01-01' }, ac),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      s.recouvrer('o1', { version: 2, dateRecouvrement: '2026-01-05' }, ac),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.ordreRecettes.updateMany).not.toHaveBeenCalled();
  });

  it('émission : version périmée refusée (409) sans consommer de numéro', async () => {
    const tx = {
      ordreRecettes: {
        findUnique: jest.fn().mockResolvedValue({ id: 'o1', statut: 'BROUILLON', version: 3 }),
      },
    };
    const s = new OrdresRecettesService(
      prismaAvec(tx) as never,
      audit,
      numerotation,
      storage,
      notifications,
      config,
    );
    await expect(s.emettre('o1', { version: 2 }, daf)).rejects.toBeInstanceOf(ConflictException);
    expect(numerotation.attribuer).not.toHaveBeenCalled();
  });

  it('subvention : échéance avant le début du trimestre et réception future refusées', async () => {
    const prisma = prismaAvec({});
    const s = new SubventionsService(prisma as never, audit, notifications, config);
    await expect(
      s.creer({ exercice: 2027, trimestre: 2, montantAttendu: '1000', dateEcheance: '2027-03-31' }, daf),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      s.ajouterReception('s1', { version: 1, dateReception: '2999-01-01', montant: '10' }, daf),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('suivi : quatre trimestres, totaux et retards', async () => {
    const ligne = (trimestre: number, attendu: number, recu: number, echeance: string) => ({
      id: `s${trimestre}`,
      exercice: 2027,
      trimestre,
      montantAttendu: D(attendu),
      montantRecu: D(recu),
      dateEcheance: jour(echeance),
      observations: null,
      alertes: 0,
      derniereAlerteLe: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const prisma = {
      subventionTrimestrielle: {
        findMany: jest
          .fn()
          .mockResolvedValue([ligne(1, 1000, 1000, '2027-03-31'), ligne(2, 1000, 400, '2027-06-30')]),
      },
    };
    const s = new SubventionsService(prisma as never, audit, notifications, config);
    const suivi = await s.suivi(2027, new Date('2027-07-15T10:00:00Z'));
    expect(suivi.trimestres.map((t) => t.subvention?.etat ?? null)).toEqual([
      'RECU',
      'EN_RETARD',
      null,
      null,
    ]);
    expect(suivi).toMatchObject({
      totalAttendu: '2000.00',
      totalRecu: '1400.00',
      totalEcart: '600.00',
      trimestresEnRetard: 1,
    });
    expect(suivi.trimestres[1].subvention).toMatchObject({ ecart: '600.00', joursRetard: 15 });
  });
});
