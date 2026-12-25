import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { lireConfigLiquidations } from './liquidations.config';
import { LiquidationsService } from './liquidations.service';

/**
 * Règles du service des liquidations (F-04) sur un Prisma simulé : état de
 * l'engagement, plafond du montant engagé, registre, séparation des tâches,
 * paiement unique sans réessai, notifications. Le comportement sur une vraie
 * base est couvert par `liquidations.integration-spec.ts`.
 */
describe('LiquidationsService (F-04)', () => {
  const ENG = '11111111-1111-4111-8111-111111111111';
  const LIQ = '22222222-2222-4222-8222-222222222222';
  const daf = { id: 'daf-1', roles: ['DAF'] };
  const ac = { id: 'ac-1', roles: ['AGENT_COMPTABLE'] };

  let tx: Record<string, Record<string, jest.Mock> | jest.Mock>;
  let prisma: Record<string, unknown>;
  const audit = { record: jest.fn() };
  const numerotation = { attribuer: jest.fn() };
  const documents = { demander: jest.fn(), revoquer: jest.fn(), enregistrerRegleLecture: jest.fn() };
  const notifications = { notifier: jest.fn() };
  let service: LiquidationsService;

  const mandat = (statut: string, version = 1) => ({
    id: 'm-1',
    statut,
    referencePaiement: null,
    datePaiement: null,
    motifAnnulation: null,
    version,
    updatedAt: new Date(),
  });
  const liquidation = (statut = 'EN_PREPARATION', version = 1, createurId = daf.id) => ({
    id: LIQ,
    numero: 'LIQ-2026-00001',
    engagementId: ENG,
    montant: new Prisma.Decimal('400000'),
    observations: null,
    createurId,
    createdAt: new Date(),
    engagement: { id: ENG, numero: 'ENG-2026-00001', objet: 'Fournitures', beneficiaire: 'Papeterie' },
    mandat: mandat(statut, version),
  });
  const t = (modele: string) => tx[modele] as Record<string, jest.Mock>;

  beforeEach(() => {
    jest.clearAllMocks();
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      engagementDepense: {
        findUnique: jest.fn().mockResolvedValue({
          id: ENG,
          statut: 'PRIS_EN_CHARGE',
          montant: new Prisma.Decimal('1000000'),
          numero: 'ENG-2026-00001',
          objet: 'Fournitures',
          beneficiaire: 'Papeterie',
          imputationBudgetaire: null,
          typeDepense: null,
        }),
      },
      liquidationDepense: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { montant: new Prisma.Decimal('600000') } }),
        create: jest.fn().mockResolvedValue(liquidation()),
        findUnique: jest.fn().mockResolvedValue(liquidation('PRET_A_PAYER', 2)),
        findUniqueOrThrow: jest.fn().mockResolvedValue(liquidation('PAYE', 3)),
      },
      registreNumerotation: { findUnique: jest.fn().mockResolvedValue({ actif: true }) },
      historiqueMandat: { create: jest.fn() },
      documentGenere: { findFirst: jest.fn().mockResolvedValue(null) },
      mandatPaiement: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      utilisateur: {
        findMany: jest.fn().mockResolvedValue([{ id: daf.id }, { id: 'daf-2' }]),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ nom: 'Diallo', prenom: 'Mariama' }),
      },
    };
    numerotation.attribuer.mockResolvedValue({
      registreId: 'r-1',
      annee: 2026,
      sequence: 1,
      numero: 'LIQ-2026-00001',
    });
    prisma = {
      $transaction: (fn: (client: unknown) => unknown) => fn(tx),
      liquidationDepense: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(),
        count: jest.fn(),
      },
    };
    service = new LiquidationsService(
      prisma as never,
      audit as never,
      numerotation as never,
      notifications as never,
      documents as never,
      lireConfigLiquidations({}),
    );
  });

  describe('PDF du bon (F-04c)', () => {
    it('demandé dans la transaction, avec le numéro de la liquidation et la situation du moment', async () => {
      await service.creer({ engagementId: ENG, montant: '100000' }, daf);
      expect(documents.demander).toHaveBeenCalledTimes(1);
      const [client, demande] = documents.demander.mock.calls[0];
      expect(client).toBe(tx);
      expect(demande).toMatchObject({
        registre: 'LIQUIDATIONS',
        modele: 'LIQUIDATION_V1',
        entity: 'LiquidationDepense',
        demandeurId: daf.id,
        numeroAttribue: { registreId: 'r-1', annee: 2026, sequence: 1, numero: 'LIQ-2026-00001' },
        donnees: { montant: '100000.00', cumulLiquide: '700000.00', resteALiquider: '300000.00' },
      });
    });

    it('lisible par les rôles de lecture des liquidations seulement', () => {
      service.onModuleInit();
      const [modele, regle] = documents.enregistrerRegleLecture.mock.calls[0];
      expect(modele).toBe('LIQUIDATION_V1');
      const bon = { entity: 'LiquidationDepense' };
      expect(regle({ roles: ['CONTROLEUR_FINANCIER'] }, bon)).toBe(true);
      expect(regle({ roles: ['ETUDIANT'] }, bon)).toBe(false);
      expect(regle({ roles: ['DAF'] }, { entity: 'Inscription' })).toBe(false);
    });
  });

  describe('création du bon de liquidation', () => {
    it('engagement pris en charge, montant ≤ reste : numéroté, mandat en préparation, agence comptable notifiée', async () => {
      t('utilisateur').findMany.mockResolvedValue([{ id: ac.id }, { id: daf.id }]);
      const res = await service.creer({ engagementId: ENG, montant: '400000' }, daf);
      expect(res).toMatchObject({ numero: 'LIQ-2026-00001', montant: '400000.00' });
      expect(res.mandat.statut).toBe('EN_PREPARATION');
      // Verrou de la ligne de l'engagement avant le calcul du cumul.
      expect((tx.$queryRaw as jest.Mock).mock.calls[0][0].join('')).toContain('FOR UPDATE');
      expect(numerotation.attribuer).toHaveBeenCalledWith(tx, 'LIQUIDATIONS', expect.any(Date));
      expect(t('liquidationDepense').create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ createurId: daf.id, mandat: { create: {} } }),
        }),
      );
      expect(audit.record).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entity: 'LiquidationDepense' }),
      );
      expect(notifications.notifier).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ destinataireIds: [ac.id], categorie: 'FINANCE' }),
        daf.id,
      );
    });

    it('montant supérieur au reste à liquider (cumul des mandats non annulés) : 422', async () => {
      await expect(service.creer({ engagementId: ENG, montant: '400000.01' }, daf)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(t('liquidationDepense').aggregate).toHaveBeenCalledWith({
        where: { engagementId: ENG, mandat: { is: { statut: { not: 'ANNULE' } } } },
        _sum: { montant: true },
      });
      expect(t('liquidationDepense').create).not.toHaveBeenCalled();
      expect(numerotation.attribuer).not.toHaveBeenCalled();
    });

    it.each(['BROUILLON', 'SOUMIS_CONTROLE', 'VISE', 'SIGNE', 'REJETE', 'ANNULE'])(
      'engagement au statut %s : 409',
      async (statut) => {
        t('engagementDepense').findUnique.mockResolvedValue({
          id: ENG,
          statut,
          montant: new Prisma.Decimal('1000000'),
        });
        await expect(service.creer({ engagementId: ENG, montant: '1' }, daf)).rejects.toBeInstanceOf(
          ConflictException,
        );
        expect(t('liquidationDepense').create).not.toHaveBeenCalled();
      },
    );

    it('engagement inconnu (422), montant nul (400), registre absent (409, aucun numéro consommé)', async () => {
      t('engagementDepense').findUnique.mockResolvedValueOnce(null);
      await expect(service.creer({ engagementId: ENG, montant: '1' }, daf)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      await expect(service.creer({ engagementId: ENG, montant: '0' }, daf)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      t('registreNumerotation').findUnique.mockResolvedValue(null);
      await expect(service.creer({ engagementId: ENG, montant: '1' }, daf)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(numerotation.attribuer).not.toHaveBeenCalled();
    });
  });

  describe('mandat', () => {
    it('paiement : transition conditionnée à la version et au statut, DAF et auteur notifiés', async () => {
      const res = await service.payer(LIQ, { version: 2, referencePaiement: 'VIR-1' }, ac);
      expect(res.mandat.statut).toBe('PAYE');
      expect(t('mandatPaiement').updateMany).toHaveBeenCalledWith({
        where: { id: 'm-1', version: 2, statut: 'PRET_A_PAYER' },
        data: expect.objectContaining({
          statut: 'PAYE',
          referencePaiement: 'VIR-1',
          datePaiement: expect.any(Date),
          version: { increment: 1 },
        }),
      });
      expect(t('historiqueMandat').create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAIEMENT', statutAvant: 'PRET_A_PAYER', acteurId: ac.id }),
      });
      expect(notifications.notifier).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          destinataireIds: [daf.id, 'daf-2'],
          titre: expect.stringContaining('payé'),
        }),
        ac.id,
      );
    });

    it('séparation des tâches : l’auteur de la liquidation ne paie pas (403), même avec le rôle', async () => {
      const cumul = { id: daf.id, roles: ['DAF', 'AGENT_COMPTABLE'] };
      await expect(service.payer(LIQ, { version: 2 }, cumul)).rejects.toBeInstanceOf(ForbiddenException);
      expect(t('mandatPaiement').updateMany).not.toHaveBeenCalled();
    });

    it('paiement rejoué ou concurrent : 409, une seule tentative d’écriture, aucun réessai', async () => {
      t('mandatPaiement').updateMany.mockResolvedValue({ count: 0 });
      await expect(service.payer(LIQ, { version: 2 }, ac)).rejects.toBeInstanceOf(ConflictException);
      expect(t('mandatPaiement').updateMany).toHaveBeenCalledTimes(1);
      expect(t('historiqueMandat').create).not.toHaveBeenCalled();

      await expect(service.payer(LIQ, { version: 1 }, ac)).rejects.toBeInstanceOf(ConflictException);
      t('liquidationDepense').findUnique.mockResolvedValue(liquidation('EN_PREPARATION', 1));
      await expect(service.payer(LIQ, { version: 1 }, ac)).rejects.toBeInstanceOf(ConflictException);
      t('liquidationDepense').findUnique.mockResolvedValue(liquidation('PAYE', 3));
      await expect(service.annuler(LIQ, { version: 3, motif: 'x' }, ac)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('prêt à payer depuis la préparation, sans notification ; annulation motivée notifiée', async () => {
      t('liquidationDepense').findUnique.mockResolvedValue(liquidation('EN_PREPARATION', 1));
      await service.marquerPretAPayer(LIQ, { version: 1 }, ac);
      expect(t('mandatPaiement').updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ statut: 'PRET_A_PAYER' }) }),
      );
      expect(notifications.notifier).not.toHaveBeenCalled();
      expect(documents.revoquer).not.toHaveBeenCalled();

      t('documentGenere').findFirst.mockResolvedValue({ id: 'bon-1' });
      await service.annuler(LIQ, { version: 1, motif: 'Facture erronée' }, ac);
      expect(documents.revoquer).toHaveBeenCalledWith(tx, {
        documentId: 'bon-1',
        motif: 'Mandat annulé : Facture erronée',
        acteurId: ac.id,
      });
      expect(t('mandatPaiement').updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ statut: 'ANNULE', motifAnnulation: 'Facture erronée' }),
        }),
      );
      expect(notifications.notifier).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ message: 'Annulé : Facture erronée' }),
        ac.id,
      );
    });
  });

  it('« à traiter » : mandats en cours pour l’agence comptable, aucun pour les autres rôles', async () => {
    const liste = prisma.liquidationDepense as Record<string, jest.Mock>;
    liste.findMany.mockResolvedValue([]);
    liste.count.mockResolvedValue(0);
    await service.lister({ page: 1, limit: 20, aTraiter: true }, ac);
    expect(liste.findMany.mock.calls[0][0].where).toEqual({
      AND: [{ mandat: { is: { statut: { in: ['EN_PREPARATION', 'PRET_A_PAYER'] } } } }],
    });
    await service.lister({ page: 1, limit: 20, aTraiter: true }, daf);
    expect(liste.findMany.mock.calls[1][0].where).toEqual({
      AND: [{ mandat: { is: { statut: { in: [] } } } }],
    });
  });
});
