import { BadRequestException, ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { lireConfigMarches } from './marches.config';
import { MarchesService } from './marches.service';

/**
 * Règles du service des marchés (F-06) sur un Prisma simulé : étapes de
 * départ, verrou de version, échéance de l'étape, référentiels configurables,
 * rattachement des liquidations, alertes. Le comportement sur une vraie base
 * est couvert par `marches.integration-spec.ts`.
 */
describe('MarchesService (F-06)', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const LIQ = '22222222-2222-4222-8222-222222222222';
  const ENG = '33333333-3333-4333-8333-333333333333';
  const rm = { id: 'rm-1', roles: ['RESPONSABLE_MARCHES'] };
  const MAINTENANT = new Date('2027-03-01T10:00:00.000Z');
  const JOUR = 24 * 60 * 60 * 1000;

  let tx: Record<string, Record<string, jest.Mock> | jest.Mock>;
  let prisma: Record<string, unknown>;
  const audit = { record: jest.fn() };
  const notifications = { notifier: jest.fn() };
  let service: MarchesService;

  const marche = (statut = 'PLANIFIE', version = 1, extra: Record<string, unknown> = {}) => ({
    id: ID,
    ligneId: 'l-1',
    reference: null,
    objet: 'Matériel informatique',
    statut,
    etapeDepuis: new Date('2027-01-01T00:00:00.000Z'),
    echeanceEtape: new Date('2027-02-01T00:00:00.000Z'),
    titulaire: null,
    montantAttribue: null,
    dateAttribution: null,
    engagementId: null,
    dateReception: null,
    motifCloture: null,
    alertes: 0,
    derniereAlerteLe: null,
    createurId: rm.id,
    version,
    updatedAt: new Date(),
    ligne: {
      id: 'l-1',
      numeroLigne: 1,
      typeMarche: 'FOURNITURES',
      modePassation: 'Mode',
      montantEstime: new Prisma.Decimal('150000000'),
      dateLancementPrevue: null,
      plan: { exercice: 2027 },
    },
    ...extra,
  });
  const t = (modele: string) => tx[modele] as Record<string, jest.Mock>;

  function creerService(env: Record<string, unknown> = {}) {
    service = new MarchesService(
      prisma as never,
      audit as never,
      notifications as never,
      lireConfigMarches(env),
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'x' }]),
      marche: {
        findUnique: jest.fn().mockResolvedValue(marche()),
        findUniqueOrThrow: jest.fn().mockResolvedValue(marche('EN_PASSATION', 2)),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(marche()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      lignePlanPassation: {
        findUnique: jest.fn().mockResolvedValue({ id: 'l-1', objet: 'Objet', dateLancementPrevue: null }),
        aggregate: jest.fn().mockResolvedValue({ _max: { numeroLigne: null } }),
        create: jest.fn(),
      },
      liquidationDepense: { findMany: jest.fn().mockResolvedValue([]) },
      marcheLiquidation: { createMany: jest.fn() },
      engagementDepense: { findUnique: jest.fn().mockResolvedValue({ statut: 'PRIS_EN_CHARGE' }) },
      historiqueMarche: { create: jest.fn() },
      utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: 'rm-2' }]) },
    };
    prisma = {
      ...tx,
      $transaction: jest.fn((fn: (client: unknown) => unknown) => fn(tx)),
    };
    notifications.notifier.mockResolvedValue(['n-1', 'n-2']);
    creerService();
  });

  it('transition : étape de départ incorrecte → 409 sans écriture', async () => {
    await expect(
      service.attribuer(ID, { version: 1, titulaire: 'X', montantAttribue: '10' }, rm),
    ).rejects.toThrow(ConflictException);
    expect(t('marche').updateMany).not.toHaveBeenCalled();
  });

  it('transition : version périmée → 409', async () => {
    await expect(service.lancerPassation(ID, { version: 3 }, rm)).rejects.toThrow(ConflictException);
    t('marche').findUnique.mockResolvedValue(marche('PLANIFIE', 3));
    t('marche').updateMany.mockResolvedValue({ count: 0 });
    await expect(service.lancerPassation(ID, { version: 3 }, rm)).rejects.toThrow(/modifié entre-temps/);
    expect(t('historiqueMarche').create).not.toHaveBeenCalled();
  });

  it('passation : échéance = entrée + délai configuré, alertes remises à zéro, historique et audit', async () => {
    creerService({ MARCHES_DELAI_JOURS_EN_PASSATION: '10' });
    await service.lancerPassation(ID, { version: 1 }, rm);
    const { where, data } = t('marche').updateMany.mock.calls[0][0];
    expect(where).toEqual({ id: ID, version: 1, statut: 'PLANIFIE' });
    expect(data).toMatchObject({ statut: 'EN_PASSATION', alertes: 0, derniereAlerteLe: null });
    expect(data.echeanceEtape.getTime() - data.etapeDepuis.getTime()).toBe(10 * JOUR);
    expect(t('historiqueMarche').create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        statutAvant: 'PLANIFIE',
        statutApres: 'EN_PASSATION',
        acteurId: rm.id,
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ entity: 'Marche', action: 'UPDATE' }),
    );
  });

  it('exécution : la fin contractuelle fixe l’échéance ; engagement rejeté refusé', async () => {
    t('marche').findUnique.mockResolvedValue(marche('ATTRIBUE', 3));
    await service.demarrerExecution(ID, { version: 3, dateFinExecution: '2027-09-30' }, rm, MAINTENANT);
    expect(t('marche').updateMany.mock.calls[0][0].data.echeanceEtape).toEqual(
      new Date('2027-10-01T00:00:00.000Z'),
    );
    t('engagementDepense').findUnique.mockResolvedValue({ statut: 'REJETE' });
    await expect(service.demarrerExecution(ID, { version: 3, engagementId: ENG }, rm)).rejects.toThrow(
      ConflictException,
    );
  });

  it('fin du cycle : aucune échéance, motif conservé', async () => {
    t('marche').findUnique.mockResolvedValue(marche('EN_PASSATION', 2));
    await service.declarerInfructueux(ID, { version: 2, motif: 'Aucune offre' }, rm);
    expect(t('marche').updateMany.mock.calls[0][0].data).toMatchObject({
      statut: 'INFRUCTUEUX',
      echeanceEtape: null,
      motifCloture: 'Aucune offre',
    });
  });

  it('attribution : montant nul refusé', async () => {
    await expect(
      service.attribuer(ID, { version: 1, titulaire: 'X', montantAttribue: '0' }, rm),
    ).rejects.toThrow(BadRequestException);
  });

  it('liquidation : mandat annulé, autre engagement ou déjà rattachée refusés', async () => {
    t('marche').findUnique.mockResolvedValue(marche('CONTROLE', 5, { engagementId: ENG }));
    const liq = (extra: Record<string, unknown>) => ({
      id: LIQ,
      numero: 'LIQ-1',
      engagementId: ENG,
      mandat: { statut: 'PAYE' },
      marche: null,
      ...extra,
    });
    const dto = { version: 5, liquidationIds: [LIQ] };
    t('liquidationDepense').findMany.mockResolvedValue([liq({ mandat: { statut: 'ANNULE' } })]);
    await expect(service.liquider(ID, dto, rm)).rejects.toThrow(ConflictException);
    t('liquidationDepense').findMany.mockResolvedValue([liq({ engagementId: 'autre' })]);
    await expect(service.liquider(ID, dto, rm)).rejects.toThrow(UnprocessableEntityException);
    t('liquidationDepense').findMany.mockResolvedValue([liq({ marche: { marcheId: 'm-2' } })]);
    await expect(service.liquider(ID, dto, rm)).rejects.toThrow(/déjà rattachée/);
    t('liquidationDepense').findMany.mockResolvedValue([]);
    await expect(service.liquider(ID, dto, rm)).rejects.toThrow(UnprocessableEntityException);
    t('liquidationDepense').findMany.mockResolvedValue([liq({})]);
    await service.liquider(ID, dto, rm);
    expect(t('marcheLiquidation').createMany).toHaveBeenCalledWith({
      data: [{ marcheId: ID, liquidationId: LIQ }],
    });
  });

  it('création : un marché en cours sur la ligne → 409 ; échéance = date de lancement prévue', async () => {
    t('marche').findFirst.mockResolvedValue({ statut: 'EN_PASSATION' });
    await expect(service.creerMarche({ ligneId: 'l-1' }, rm)).rejects.toThrow(ConflictException);
    t('marche').findFirst.mockResolvedValue(null);
    t('lignePlanPassation').findUnique.mockResolvedValue({
      id: 'l-1',
      objet: 'Objet de la ligne',
      dateLancementPrevue: new Date('2027-02-01T00:00:00.000Z'),
    });
    await service.creerMarche({ ligneId: 'l-1' }, rm, MAINTENANT);
    expect(t('marche').create.mock.calls[0][0].data).toMatchObject({
      objet: 'Objet de la ligne',
      echeanceEtape: new Date('2027-02-02T00:00:00.000Z'),
    });
  });

  it('lignes : référentiels configurés appliqués, dates dans l’ordre', async () => {
    creerService({ MARCHES_TYPES: 'FOURNITURES', MARCHES_MODES_PASSATION: 'MODE_A' });
    const ligne = { objet: 'x', typeMarche: 'TRAVAUX', modePassation: 'MODE_A', montantEstime: '10' };
    await expect(service.ajouterLigne('p-1', ligne, rm)).rejects.toThrow(/Type de marché inconnu/);
    await expect(
      service.ajouterLigne('p-1', { ...ligne, typeMarche: 'FOURNITURES', modePassation: 'B' }, rm),
    ).rejects.toThrow(/Mode de passation inconnu/);
    creerService();
    await expect(
      service.ajouterLigne(
        'p-1',
        { ...ligne, dateLancementPrevue: '2027-05-01', dateAttributionPrevue: '2027-04-01' },
        rm,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('alertes : marché alerté une fois (notification, audit) ; changement d’étape entre-temps ignoré', async () => {
    t('marche').findMany = jest
      .fn()
      .mockResolvedValue([marche('EN_PASSATION', 2), { ...marche('ATTRIBUE', 3), id: 'm-2' }]);
    t('marche').updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const resultat = await service.alerter(rm.id, MAINTENANT);
    expect(resultat).toEqual({ alertes: 1, notifications: 2 });
    expect(t('marche').updateMany.mock.calls[0][0].data).toEqual({
      alertes: { increment: 1 },
      derniereAlerteLe: MAINTENANT,
    });
    expect(notifications.notifier).toHaveBeenCalledTimes(1);
    expect(notifications.notifier.mock.calls[0][1]).toMatchObject({
      destinataireIds: ['rm-2', rm.id],
      categorie: 'FINANCE',
      lien: `/marches/${ID}`,
      // Échéance rangée au 1er février à minuit : le dernier jour utile est le 31 janvier.
      message: expect.stringContaining('(échéance du 31/01/2027)'),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        details: expect.objectContaining({ operation: 'alerte_depassement', joursRetard: 29 }),
      }),
    );
  });

  it('retard calculé à la lecture : jours entamés depuis l’échéance', async () => {
    t('marche').findMany = jest.fn().mockResolvedValue([marche('EN_PASSATION', 2)]);
    t('marche').count = jest.fn().mockResolvedValue(1);
    const page = await service.retards({ page: 1, limit: 20 }, MAINTENANT);
    expect(page.data[0]).toMatchObject({ enRetard: true, joursRetard: 29, ligne: { exercice: 2027 } });
    expect(page.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });
});
