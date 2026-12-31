import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient, StatutEngagement, StatutMandat } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigMarches } from './marches.config';
import { MarchesService } from './marches.service';

/**
 * Marchés publics (F-06) sur une vraie base : plan par exercice, lignes
 * numérotées (y compris en concurrence), cycle complet d'un marché jusqu'à la
 * liquidation (F-04), au plus un marché en cours par ligne, échéances et
 * retards, alertes une fois par intervalle, contraintes CHECK.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const JOUR = 24 * 60 * 60 * 1000;

let prisma: PrismaClient;
let audit: AuditService;
let service: MarchesService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[]): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function planEtLigne(rm: Compte, exercice = 2027) {
  const plan = await service.creerPlan({ exercice, intitule: `PPM ${exercice}` }, rm);
  const ligne = await service.ajouterLigne(
    plan.id,
    {
      objet: 'Matériel informatique',
      typeMarche: 'FOURNITURES',
      modePassation: 'A confirmer',
      montantEstime: '150000000',
    },
    rm,
  );
  return { plan, ligne };
}

/** Engagement et liquidation insérés directement (F-02 et F-04 sont testés par leurs modules). */
async function liquidation(createurId: string, statutMandat: StatutMandat = StatutMandat.PAYE) {
  const n = ++seq;
  const registre = await prisma.registreNumerotation.upsert({
    where: { code: 'ENG_TEST' },
    update: {},
    create: { code: 'ENG_TEST', libelle: 'Test', prefixe: 'T' },
  });
  const engagement = await prisma.engagementDepense.create({
    data: {
      objet: 'Marché de fournitures',
      beneficiaire: 'Société X',
      montant: '140000000',
      statut: StatutEngagement.PRIS_EN_CHARGE,
      createurId,
      numero: `ENG-${n}`,
      registreNumerotationId: registre.id,
      annee: 2027,
      sequence: n,
    },
  });
  const liq = await prisma.liquidationDepense.create({
    data: {
      numero: `LIQ-${n}`,
      registreNumerotationId: registre.id,
      annee: 2027,
      sequence: 100000 + n,
      engagementId: engagement.id,
      montant: '140000000',
      createurId,
      mandat: {
        create: {
          statut: statutMandat,
          ...(statutMandat === StatutMandat.PAYE ? { datePaiement: new Date() } : {}),
          ...(statutMandat === StatutMandat.ANNULE ? { motifAnnulation: 'Erreur' } : {}),
        },
      },
    },
  });
  return { engagement, liquidation: liq };
}

function creerService(env: Record<string, unknown> = {}) {
  service = new MarchesService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    lireConfigMarches(env),
  );
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  creerService();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  creerService();
});

describe('MarchesService — plans de passation et marchés (F-06)', () => {
  it('ligne renvoyée avec la même clé : une seule ligne, y compris en simultané', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const autre = await compte(['RESPONSABLE_MARCHES']);
    const plan = await service.creerPlan({ exercice: 2027, intitule: 'PPM 2027' }, rm);
    const plan2 = await service.creerPlan({ exercice: 2028, intitule: 'PPM 2028' }, rm);
    const ligne = {
      objet: 'Mobilier',
      typeMarche: 'FOURNITURES',
      modePassation: 'A confirmer',
      montantEstime: '1000000',
      cleIdempotence: '0b5a1f0e-6f0c-4d56-9a6e-2b0f6a1c7d11',
    };
    const envois = await Promise.all([1, 2, 3].map(() => service.ajouterLigne(plan.id, ligne, rm)));
    expect(new Set(envois.map((l) => l.id)).size).toBe(1);
    expect(envois[0]).not.toHaveProperty('createurId');
    expect(await prisma.lignePlanPassation.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: 'LignePlanPassation', action: 'CREATE' } })).toBe(
      1,
    );

    // Rejeu tardif : la ligne est rendue dans son état actuel, avec son marché.
    const marche = await service.creerMarche({ ligneId: envois[0].id }, rm);
    expect((await service.ajouterLigne(plan.id, ligne, rm)).marche).toMatchObject({ id: marche.id });

    await expect(service.ajouterLigne(plan.id, ligne, autre)).rejects.toThrow(ConflictException);
    await expect(service.ajouterLigne(plan2.id, ligne, rm)).rejects.toThrow(ConflictException);

    // Sans clé, deux lignes identiques restent possibles.
    const sansCle = { ...ligne, cleIdempotence: undefined };
    await service.ajouterLigne(plan.id, sansCle, rm);
    await service.ajouterLigne(plan.id, sansCle, rm);
    expect(await prisma.lignePlanPassation.count({ where: { planId: plan.id } })).toBe(3);
  });

  it('plan unique par exercice, lignes numérotées dans l’ordre même en concurrence', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const plan = await service.creerPlan({ exercice: 2027, intitule: 'PPM 2027' }, rm);
    await expect(service.creerPlan({ exercice: 2027, intitule: 'Doublon' }, rm)).rejects.toThrow(
      ConflictException,
    );
    const ligne = (i: number) => ({
      objet: `Objet ${i}`,
      typeMarche: 'TRAVAUX',
      modePassation: 'A confirmer',
      montantEstime: '1000000',
    });
    const lignes = await Promise.all([1, 2, 3, 4].map((i) => service.ajouterLigne(plan.id, ligne(i), rm)));
    expect(lignes.map((l) => l.numeroLigne).sort()).toEqual([1, 2, 3, 4]);
    expect(await service.detailPlan(plan.id)).toMatchObject({
      nombreLignes: 4,
      montantEstimeTotal: '4000000.00',
    });
    await expect(service.ajouterLigne('00000000-0000-4000-8000-000000000000', ligne(5), rm)).rejects.toThrow(
      NotFoundException,
    );

    const modifiee = await service.modifierLigne(
      plan.id,
      lignes[0].id,
      { version: 1, dateLancementPrevue: '2027-02-01', montantEstime: '2000000' },
      rm,
    );
    expect(modifiee).toMatchObject({
      version: 2,
      dateLancementPrevue: '2027-02-01',
      montantEstime: '2000000.00',
    });
    await expect(
      service.modifierLigne(plan.id, lignes[0].id, { version: 1, objet: 'x' }, rm),
    ).rejects.toThrow(ConflictException);
    const journal = await prisma.auditLog.count({ where: { entity: 'LignePlanPassation' } });
    expect(journal).toBe(5);
  });

  it('cycle complet : passation → attribution → exécution → contrôle → liquidation', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const daf = await compte(['DAF']);
    const { ligne } = await planEtLigne(rm);
    const { engagement, liquidation: liq } = await liquidation(daf.id);

    const m = await service.creerMarche({ ligneId: ligne.id, reference: 'MARCHE-2027-001' }, rm);
    expect(m).toMatchObject({
      statut: 'PLANIFIE',
      version: 1,
      objet: 'Matériel informatique',
      enRetard: false,
    });
    expect(m.echeanceEtape!.getTime() - m.etapeDepuis.getTime()).toBe(30 * JOUR);

    let v = (await service.lancerPassation(m.id, { version: 1 }, rm)).version;
    const attribue = await service.attribuer(
      m.id,
      { version: v, titulaire: 'Société X', montantAttribue: '140000000', dateAttribution: '2027-04-10' },
      rm,
    );
    expect(attribue).toMatchObject({
      statut: 'ATTRIBUE',
      titulaire: 'Société X',
      montantAttribue: '140000000.00',
    });
    expect(attribue.dateAttribution).toBe('2027-04-10');
    const execution = await service.demarrerExecution(
      m.id,
      { version: attribue.version, engagementId: engagement.id, dateFinExecution: '2027-09-30' },
      rm,
    );
    expect(execution).toMatchObject({ statut: 'EN_EXECUTION', engagementId: engagement.id });
    expect(execution.echeanceEtape).toEqual(new Date('2027-10-01T00:00:00.000Z'));
    v = (await service.receptionner(m.id, { version: execution.version, dateReception: '2027-09-28' }, rm))
      .version;
    const liquide = await service.liquider(m.id, { version: v, liquidationIds: [liq.id] }, rm);
    expect(liquide).toMatchObject({ statut: 'LIQUIDE', echeanceEtape: null, enRetard: false, version: 6 });

    const detail = await service.detail(m.id);
    expect(detail.historique.map((h) => [h.statutAvant, h.statutApres])).toEqual([
      [null, 'PLANIFIE'],
      ['PLANIFIE', 'EN_PASSATION'],
      ['EN_PASSATION', 'ATTRIBUE'],
      ['ATTRIBUE', 'EN_EXECUTION'],
      ['EN_EXECUTION', 'CONTROLE'],
      ['CONTROLE', 'LIQUIDE'],
    ]);
    // Nom et prénom de l'auteur, sans adresse ni autre donnée du compte.
    expect(detail.historique[0].acteur).toEqual(
      await prisma.utilisateur.findUniqueOrThrow({
        where: { id: detail.historique[0].acteurId },
        select: { nom: true, prenom: true },
      }),
    );
    expect(detail.liquidations).toEqual([
      { id: liq.id, numero: liq.numero, montant: '140000000.00', statutMandat: 'PAYE' },
    ]);
    expect(await prisma.auditLog.count({ where: { entity: 'Marche', entityId: m.id } })).toBe(6);

    // Ligne close : son marché est liquidé.
    await expect(service.creerMarche({ ligneId: ligne.id }, rm)).rejects.toThrow(ConflictException);
  });

  it('un seul marché en cours par ligne (concurrence comprise) ; nouveau marché après un infructueux', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const { ligne } = await planEtLigne(rm);
    const resultats = await Promise.allSettled(
      [1, 2, 3].map(() => service.creerMarche({ ligneId: ligne.id }, rm)),
    );
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const premier = (
      resultats.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ id: string }>
    ).value;
    const passation = await service.lancerPassation(premier.id, { version: 1 }, rm);
    // Infructueux seulement depuis la passation, motif historisé.
    const infructueux = await service.declarerInfructueux(
      premier.id,
      { version: passation.version, motif: 'Aucune offre recevable' },
      rm,
    );
    expect(infructueux).toMatchObject({ statut: 'INFRUCTUEUX', motifCloture: 'Aucune offre recevable' });
    const relance = await service.creerMarche({ ligneId: ligne.id }, rm);
    expect(relance.statut).toBe('PLANIFIE');
    await expect(service.declarerInfructueux(relance.id, { version: 1, motif: 'x' }, rm)).rejects.toThrow(
      ConflictException,
    );
    const annule = await service.annuler(relance.id, { version: 1, motif: 'Crédits retirés' }, rm);
    expect(annule).toMatchObject({ statut: 'ANNULE', echeanceEtape: null });
    await expect(
      service.creerMarche({ ligneId: '00000000-0000-4000-8000-000000000000' }, rm),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('liquidation : mandat annulé ou autre engagement refusés', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const daf = await compte(['DAF']);
    const { ligne } = await planEtLigne(rm);
    const a = await liquidation(daf.id);
    const annulee = await liquidation(daf.id, StatutMandat.ANNULE);
    const m = await service.creerMarche({ ligneId: ligne.id }, rm);
    let v = (await service.lancerPassation(m.id, { version: 1 }, rm)).version;
    v = (await service.attribuer(m.id, { version: v, titulaire: 'X', montantAttribue: '10' }, rm)).version;
    v = (await service.demarrerExecution(m.id, { version: v, engagementId: a.engagement.id }, rm)).version;
    v = (await service.receptionner(m.id, { version: v }, rm)).version;
    await expect(
      service.liquider(m.id, { version: v, liquidationIds: [annulee.liquidation.id] }, rm),
    ).rejects.toThrow(ConflictException);
    const autre = await liquidation(daf.id);
    await expect(
      service.liquider(m.id, { version: v, liquidationIds: [autre.liquidation.id] }, rm),
    ).rejects.toThrow(UnprocessableEntityException);
    expect((await service.detail(m.id)).statut).toBe('CONTROLE');
  });

  it('retards et alertes : une alerte par intervalle, remise à zéro au changement d’étape', async () => {
    creerService({ MARCHES_DELAI_JOURS_PLANIFIE: '1', MARCHES_ALERTE_INTERVALLE_JOURS: '2' });
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const rm2 = await compte(['RESPONSABLE_MARCHES']);
    await compte(['DAF']);
    const { ligne } = await planEtLigne(rm);
    const m = await service.creerMarche({ ligneId: ligne.id }, rm);

    const dans3Jours = new Date(m.etapeDepuis.getTime() + 3 * JOUR);
    const retards = await service.retards({ page: 1, limit: 20 }, dans3Jours);
    expect(retards.meta.total).toBe(1);
    expect(retards.data[0]).toMatchObject({ id: m.id, enRetard: true, joursRetard: 2 });
    expect((await service.retards({ page: 1, limit: 20 })).meta.total).toBe(0);
    expect((await service.listerMarches({ page: 1, limit: 20, enRetard: false })).meta.total).toBe(1);

    expect(await service.alerter(rm2.id, dans3Jours)).toEqual({ alertes: 1, notifications: 2 });
    const notes = await prisma.notification.findMany({ where: { entity: 'Marche', entityId: m.id } });
    expect(notes.map((n) => n.destinataireId).sort()).toEqual([rm.id, rm2.id].sort());
    // Moins d'un intervalle plus tard : rien ; au-delà : nouvelle alerte.
    expect(await service.alerter(rm2.id, new Date(dans3Jours.getTime() + JOUR))).toEqual({
      alertes: 0,
      notifications: 0,
    });
    expect((await service.alerter(rm2.id, new Date(dans3Jours.getTime() + 2 * JOUR))).alertes).toBe(1);
    expect((await service.detail(m.id)).alertes).toBe(2);
    // Passages automatiques simultanés (plusieurs instances) : une seule alerte, sans acteur.
    const plusTard = new Date(dans3Jours.getTime() + 4 * JOUR);
    const passages = await Promise.all([1, 2, 3].map(() => service.alerter(null, plusTard)));
    expect(passages.reduce((total, p) => total + p.alertes, 0)).toBe(1);
    expect((await service.detail(m.id)).alertes).toBe(3);
    expect(
      await prisma.auditLog.count({ where: { entity: 'Marche', entityId: m.id, utilisateurId: null } }),
    ).toBe(1);
    // L'alerte ne change pas la version : la transition passe, et remet le compteur à zéro.
    const passation = await service.lancerPassation(m.id, { version: 1 }, rm);
    expect(passation).toMatchObject({ statut: 'EN_PASSATION', alertes: 0, derniereAlerteLe: null });
  });

  it('contraintes CHECK en second rideau', async () => {
    const rm = await compte(['RESPONSABLE_MARCHES']);
    const { plan, ligne } = await planEtLigne(rm);
    const m = await service.creerMarche({ ligneId: ligne.id }, rm);
    await expect(
      prisma.lignePlanPassation.update({ where: { id: ligne.id }, data: { montantEstime: '0' } }),
    ).rejects.toThrow(/montantEstime_check/);
    await expect(
      prisma.planPassation.update({ where: { id: plan.id }, data: { exercice: 1990 } }),
    ).rejects.toThrow(/exercice_check/);
    await expect(prisma.marche.update({ where: { id: m.id }, data: { statut: 'ANNULE' } })).rejects.toThrow(
      /_check/,
    );
    await expect(prisma.marche.update({ where: { id: m.id }, data: { statut: 'ATTRIBUE' } })).rejects.toThrow(
      /attribution_check/,
    );
    await expect(
      prisma.historiqueMarche.create({
        data: { marcheId: m.id, statutApres: 'ANNULE', acteurId: rm.id },
      }),
    ).rejects.toThrow(/motif_check/);
  });
});
