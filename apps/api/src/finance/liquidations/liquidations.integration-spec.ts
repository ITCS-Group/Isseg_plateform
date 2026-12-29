import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, StatutEngagement } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { OutboxService } from '../../outbox/outbox.service';
import { lireConfigLiquidations } from './liquidations.config';
import { LiquidationsService } from './liquidations.service';

/**
 * Liquidation et mandats (F-04) sur une vraie base : bon numéroté depuis un
 * engagement pris en charge, liquidations partielles plafonnées (y compris en
 * concurrence), mandat EN_PREPARATION → PRET_A_PAYER → PAYE, annulation qui
 * libère le montant, séparation des tâches, paiement unique, notifications,
 * contraintes CHECK.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const ANNEE = new Date().getUTCFullYear();

let prisma: PrismaClient;
let audit: AuditService;
let service: LiquidationsService;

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

async function scenario(avecRegistre = true) {
  if (avecRegistre) {
    await prisma.registreNumerotation.create({
      data: { code: 'LIQUIDATIONS', libelle: 'Liquidations', prefixe: 'LIQ' },
    });
  }
  return {
    daf: await compte(['DAF']),
    daf2: await compte(['DAF']),
    cf: await compte(['CONTROLEUR_FINANCIER']),
    ac: await compte(['AGENT_COMPTABLE']),
    ac2: await compte(['AGENT_COMPTABLE']),
  };
}

/** Engagement inséré directement à l'état voulu (la chaîne F-02 est testée par son module). */
async function engagement(createurId: string, statut: StatutEngagement = StatutEngagement.PRIS_EN_CHARGE) {
  const registre = await prisma.registreNumerotation.upsert({
    where: { code: 'ENGAGEMENTS_DEPENSE' },
    update: {},
    create: { code: 'ENGAGEMENTS_DEPENSE', libelle: 'Engagements', prefixe: 'ENG' },
  });
  const n = ++seq;
  return prisma.engagementDepense.create({
    data: {
      objet: 'Fournitures de bureau',
      beneficiaire: 'Papeterie de Conakry',
      montant: '1000000',
      statut,
      createurId,
      numero: `ENG-${ANNEE}-${n}`,
      registreNumerotationId: registre.id,
      annee: ANNEE,
      sequence: n,
    },
  });
}

async function destinataires(liquidationId: string, titreContient: string): Promise<string[]> {
  const notes = await prisma.notification.findMany({
    where: { entity: 'LiquidationDepense', entityId: liquidationId, titre: { contains: titreContient } },
    select: { destinataireId: true },
  });
  return notes.map((n) => n.destinataireId).sort();
}

const tries = (...comptes: Compte[]) => comptes.map((c) => c.id).sort();

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  const numerotation = new NumerotationService();
  service = new LiquidationsService(
    prisma as never,
    audit,
    numerotation,
    new NotificationsService(prisma as never, audit),
    // Aucun fichier n'est lu ni déposé ici : pas de stockage.
    new DocumentsService(prisma as never, audit, new OutboxService(), numerotation, {} as never),
    lireConfigLiquidations({}),
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('LiquidationsService — liquidation et mandats (F-04)', () => {
  it('liquidation → prêt à payer → payé : numéro, historique, audit, notifications', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const l = await service.creer(
      { engagementId: e.id, montant: '400000', observations: 'Service fait' },
      s.daf,
    );
    expect(l).toMatchObject({
      numero: `LIQ-${ANNEE}-00001`,
      montant: '400000.00',
      engagement: { id: e.id, numero: e.numero },
      mandat: { statut: 'EN_PREPARATION', version: 1, datePaiement: null },
    });
    expect(await destinataires(l.id, 'Mandat à préparer')).toEqual(tries(s.ac, s.ac2));

    const pret = await service.marquerPretAPayer(l.id, { version: 1 }, s.ac);
    expect(pret.mandat).toMatchObject({ statut: 'PRET_A_PAYER', version: 2 });
    const paye = await service.payer(l.id, { version: 2, referencePaiement: 'VIR-2026-17' }, s.ac2);
    expect(paye.mandat).toMatchObject({ statut: 'PAYE', version: 3, referencePaiement: 'VIR-2026-17' });
    expect(paye.mandat.datePaiement).toBeInstanceOf(Date);
    // DAF (rôle de liquidation) et auteur de la liquidation, jamais l'auteur du paiement.
    expect(await destinataires(l.id, 'Mandat payé')).toEqual(tries(s.daf, s.daf2));

    const detail = await service.detail(l.id);
    expect(detail.historique.map((h) => [h.action, h.statutApres, h.acteurId])).toEqual([
      ['CREATION', 'EN_PREPARATION', s.daf.id],
      ['PRET_A_PAYER', 'PRET_A_PAYER', s.ac.id],
      ['PAIEMENT', 'PAYE', s.ac2.id],
    ]);
    // Nom et prénom de l'auteur, sans adresse ni autre donnée du compte.
    expect(detail.historique[0].acteur).toEqual(
      await prisma.utilisateur.findUniqueOrThrow({
        where: { id: s.daf.id },
        select: { nom: true, prenom: true },
      }),
    );
    expect(detail.situation).toEqual({
      montantEngage: '1000000.00',
      montantLiquide: '400000.00',
      resteALiquider: '600000.00',
    });
    expect(await prisma.auditLog.count({ where: { entity: 'LiquidationDepense', entityId: l.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: 'MandatPaiement' } })).toBe(2);

    // Paiement rejoué : 409, rien n'est écrit une seconde fois.
    await expect(service.payer(l.id, { version: 3 }, s.ac2)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.payer(l.id, { version: 2 }, s.ac2)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.historiqueMandat.count({ where: { action: 'PAIEMENT' } })).toBe(1);
  });

  it('PDF du bon (F-04c) : même numéro, situation figée, un événement par liquidation', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const a = await service.creer({ engagementId: e.id, montant: '400000' }, s.daf);
    const b = await service.creer({ engagementId: e.id, montant: '100000.5' }, s.daf);
    await service.annuler(a.id, { version: 1, motif: 'Facture erronée' }, s.ac);

    const documents = await prisma.documentGenere.findMany({ orderBy: { sequence: 'asc' } });
    expect(documents.map((d) => [d.numero, d.entityId, d.modele, d.statut])).toEqual([
      [a.numero, a.id, 'LIQUIDATION_V1', 'DEMANDE'],
      [b.numero, b.id, 'LIQUIDATION_V1', 'DEMANDE'],
    ]);
    // L'annulation de la première ne réécrit pas le bon de la seconde.
    expect(documents[1].donnees).toMatchObject({
      engagement: { numero: e.numero, montant: '1000000.00' },
      montant: '100000.50',
      cumulLiquide: '500000.50',
      resteALiquider: '499999.50',
    });
    // Un seul numéro consommé par liquidation.
    expect((await prisma.compteurNumerotation.findFirstOrThrow()).dernier).toBe(2);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'DocumentGenerationDemandee' } })).toBe(2);
    expect((await service.detail(b.id)).bon).toEqual({
      id: documents[1].id,
      statut: 'DEMANDE',
      fichierId: null,
      genereLe: null,
      revoqueLe: null,
    });
    // Le bon du mandat annulé ne fait plus foi, celui de l'autre reste en vigueur.
    expect(documents[0]).toMatchObject({
      revoqueLe: expect.any(Date),
      revoqueParId: s.ac.id,
      motifRevocation: 'Mandat annulé : Facture erronée',
    });
    expect(documents[1].revoqueLe).toBeNull();
    expect((await service.detail(a.id)).bon).toMatchObject({ revoqueLe: expect.any(Date) });
  });

  it('séparation des tâches : l’auteur de la liquidation ne paie pas, même agent comptable', async () => {
    const s = await scenario();
    const cumul = await compte(['DAF', 'AGENT_COMPTABLE']);
    const e = await engagement(s.daf.id);
    const l = await service.creer({ engagementId: e.id, montant: '1000' }, cumul);
    await service.marquerPretAPayer(l.id, { version: 1 }, cumul);
    await expect(service.payer(l.id, { version: 2 }, cumul)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.payer(l.id, { version: 2 }, s.ac)).resolves.toMatchObject({
      mandat: { statut: 'PAYE' },
    });
  });

  it('liquidations partielles plafonnées au montant engagé ; annulation qui libère le montant', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const a = await service.creer({ engagementId: e.id, montant: '600000' }, s.daf);
    await expect(service.creer({ engagementId: e.id, montant: '400000.01' }, s.daf)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const b = await service.creer({ engagementId: e.id, montant: '400000' }, s.daf2);
    expect(b.numero).toBe(`LIQ-${ANNEE}-00002`);
    await expect(service.creer({ engagementId: e.id, montant: '1' }, s.daf)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );

    const annule = await service.annuler(a.id, { version: 1, motif: 'Facture erronée' }, s.ac);
    expect(annule.mandat).toMatchObject({ statut: 'ANNULE', motifAnnulation: 'Facture erronée' });
    expect(await destinataires(a.id, 'Mandat annulé')).toEqual(tries(s.daf, s.daf2));
    expect((await service.detail(b.id)).situation.resteALiquider).toBe('600000.00');
    await expect(service.creer({ engagementId: e.id, montant: '600000' }, s.daf)).resolves.toMatchObject({
      numero: `LIQ-${ANNEE}-00003`,
    });
    // Un mandat annulé ne repart pas ; un mandat payé ne s'annule pas.
    await expect(service.marquerPretAPayer(a.id, { version: 2 }, s.ac)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('liquidations simultanées : le cumul ne dépasse jamais le montant engagé (verrou)', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const resultats = await Promise.allSettled([
      service.creer({ engagementId: e.id, montant: '700000' }, s.daf),
      service.creer({ engagementId: e.id, montant: '700000' }, s.daf2),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const echec = resultats.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(echec.reason).toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.liquidationDepense.count()).toBe(1);
    expect(await prisma.documentGenere.count()).toBe(1);
  });

  it('engagement non pris en charge (409), inconnu (422), registre absent (409, aucun numéro)', async () => {
    const s = await scenario(false);
    const signe = await engagement(s.daf.id, StatutEngagement.SIGNE);
    await expect(service.creer({ engagementId: signe.id, montant: '1' }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      service.creer({ engagementId: '00000000-0000-4000-8000-000000000000', montant: '1' }, s.daf),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    const e = await engagement(s.daf.id);
    await expect(service.creer({ engagementId: e.id, montant: '1' }, s.daf)).rejects.toThrow(/LIQUIDATIONS/);
    expect(await prisma.compteurNumerotation.count()).toBe(0);
    expect(await prisma.liquidationDepense.count()).toBe(0);
  });

  it('idempotence de la création ; lecture paginée, filtres et « à traiter »', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const cle = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const a = await service.creer({ engagementId: e.id, montant: '100', cleIdempotence: cle }, s.daf);
    const bis = await service.creer({ engagementId: e.id, montant: '100', cleIdempotence: cle }, s.daf);
    expect(bis.id).toBe(a.id);
    await expect(
      service.creer({ engagementId: e.id, montant: '100', cleIdempotence: cle }, s.daf2),
    ).rejects.toBeInstanceOf(ConflictException);
    const b = await service.creer({ engagementId: e.id, montant: '200' }, s.daf);
    await service.marquerPretAPayer(b.id, { version: 1 }, s.ac);
    await service.payer(b.id, { version: 2 }, s.ac);

    expect((await service.lister({ ...PAGE, aTraiter: true }, s.ac)).data.map((l) => l.id)).toEqual([a.id]);
    expect((await service.lister({ ...PAGE, aTraiter: true }, s.cf)).meta.total).toBe(0);
    expect((await service.lister({ ...PAGE, statutMandat: 'PAYE' }, s.cf)).data.map((l) => l.id)).toEqual([
      b.id,
    ]);
    expect((await service.lister({ ...PAGE, q: 'papeterie', engagementId: e.id }, s.daf)).meta.total).toBe(2);
    expect((await service.lister({ page: 1, limit: 1 }, s.daf)).meta).toMatchObject({
      total: 2,
      totalPages: 2,
    });
    await expect(service.detail('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('contraintes CHECK : montant nul, annulation sans motif, paiement sans date refusés par la base', async () => {
    const s = await scenario();
    const e = await engagement(s.daf.id);
    const l = await service.creer({ engagementId: e.id, montant: '100' }, s.daf);
    await expect(
      prisma.liquidationDepense.update({ where: { id: l.id }, data: { montant: 0 } }),
    ).rejects.toThrow();
    await expect(
      prisma.mandatPaiement.update({ where: { id: l.mandat.id }, data: { statut: 'ANNULE' } }),
    ).rejects.toThrow();
    await expect(
      prisma.mandatPaiement.update({ where: { id: l.mandat.id }, data: { statut: 'PAYE' } }),
    ).rejects.toThrow();
    await expect(
      prisma.mandatPaiement.update({ where: { id: l.mandat.id }, data: { referencePaiement: 'X' } }),
    ).rejects.toThrow();
    await expect(
      prisma.historiqueMandat.create({
        data: { mandatId: l.mandat.id, action: 'ANNULATION', statutApres: 'ANNULE', acteurId: s.ac.id },
      }),
    ).rejects.toThrow();
  });
});
