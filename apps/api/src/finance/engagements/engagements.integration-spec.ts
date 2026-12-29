import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, StatutEngagement } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import type { RegleAccesFichier } from '../../storage/storage.types';
import { lireConfigEngagements } from './engagements.config';
import { EngagementsService } from './engagements.service';

/**
 * Engagement de dépense (F-02) sur une vraie base : chaîne DAF → contrôle
 * financier → Direction → agence comptable, numéro contrôlé à la première
 * transmission, rejet et retransmission, séparation des rôles, verrou
 * optimiste, idempotence, pièces et règle d'accès, notifications, CHECK.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const ANNEE = new Date().getUTCFullYear();

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let service: EngagementsService;
let regle: RegleAccesFichier;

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

function nouveauService(env: Record<string, string> = {}) {
  const storage = {
    enregistrerRegleAcces: (_entity: string, r: RegleAccesFichier) => {
      regle = r;
    },
  } as unknown as StorageService;
  const s = new EngagementsService(
    prisma as never,
    audit,
    new NumerotationService(),
    storage,
    notifications,
    lireConfigEngagements(env),
  );
  s.onModuleInit();
  return s;
}

async function scenario(avecRegistre = true) {
  if (avecRegistre) {
    await prisma.registreNumerotation.create({
      data: { code: 'ENGAGEMENTS_DEPENSE', libelle: 'Engagements', prefixe: 'ENG' },
    });
  }
  return {
    daf: await compte(['DAF']),
    daf2: await compte(['DAF']),
    cf: await compte(['CONTROLEUR_FINANCIER']),
    cf2: await compte(['CONTROLEUR_FINANCIER']),
    dg: await compte(['DIRECTEUR_GENERAL']),
    ac: await compte(['AGENT_COMPTABLE']),
  };
}

const dossier = { objet: 'Fournitures de bureau', beneficiaire: 'Papeterie de Conakry', montant: '1500000' };

async function piece(engagementId: string, deposeParId: string, entity = 'EngagementDepense') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'facture.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'c'.repeat(64),
      deposeParId,
      entity,
      entityId: engagementId,
    },
  });
}

/** Brouillon avec une pièce, prêt à transmettre. */
async function brouillon(daf: Compte) {
  const e = await service.creer(dossier, daf);
  await service.ajouterPiece(e.id, { fichierId: (await piece(e.id, daf.id)).id }, daf);
  return e;
}

async function destinataires(engagementId: string, titreContient: string): Promise<string[]> {
  const notes = await prisma.notification.findMany({
    where: { entity: 'EngagementDepense', entityId: engagementId, titre: { contains: titreContient } },
    select: { destinataireId: true },
  });
  return notes.map((n) => n.destinataireId).sort();
}

const tries = (...comptes: Compte[]) => comptes.map((c) => c.id).sort();

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  service = nouveauService();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('EngagementsService — chaîne de dépense (F-02)', () => {
  it('DAF → contrôle financier → Direction → agence comptable : numéro, historique, notifications', async () => {
    const s = await scenario();
    const e = await brouillon(s.daf);
    expect(e).toMatchObject({ numero: null, statut: 'BROUILLON', montant: '1500000.00', version: 1 });

    const transmis = await service.transmettre(e.id, { version: 1 }, s.daf);
    expect(transmis).toMatchObject({ numero: `ENG-${ANNEE}-00001`, statut: 'SOUMIS_CONTROLE', version: 2 });
    expect(await destinataires(e.id, 'À viser')).toEqual(tries(s.cf, s.cf2));

    const vise = await service.decider(e.id, { version: 2, decision: 'APPROUVE' }, s.cf);
    expect(vise.statut).toBe('VISE');
    expect(await destinataires(e.id, 'À signer')).toEqual(tries(s.dg));

    const signe = await service.decider(e.id, { version: 3, decision: 'APPROUVE' }, s.dg);
    expect(signe.statut).toBe('SIGNE');
    expect(await destinataires(e.id, 'À prendre en charge')).toEqual(tries(s.ac));

    const pris = await service.decider(e.id, { version: 4, decision: 'APPROUVE' }, s.ac);
    expect(pris).toMatchObject({ statut: 'PRIS_EN_CHARGE', version: 5 });
    expect(await destinataires(e.id, 'pris en charge')).toEqual(tries(s.daf));

    const detail = await service.detail(e.id);
    expect(detail.historique.map((h) => [h.action, h.statutApres, h.acteurId])).toEqual([
      ['CREATION', 'BROUILLON', s.daf.id],
      ['TRANSMISSION', 'SOUMIS_CONTROLE', s.daf.id],
      ['VISA', 'VISE', s.cf.id],
      ['SIGNATURE', 'SIGNE', s.dg.id],
      ['PRISE_EN_CHARGE', 'PRIS_EN_CHARGE', s.ac.id],
    ]);
    // Nom et prénom de l'auteur, sans adresse ni autre donnée du compte.
    expect(detail.historique[0].acteur).toEqual(
      await prisma.utilisateur.findUniqueOrThrow({
        where: { id: s.daf.id },
        select: { nom: true, prenom: true },
      }),
    );
    expect(detail.pieces).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { entity: 'EngagementDepense', entityId: e.id } })).toBe(6);
    await expect(service.decider(e.id, { version: 5, decision: 'APPROUVE' }, s.ac)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejet motivé, correction historisée, retransmission avec le même numéro', async () => {
    const s = await scenario();
    const e = await brouillon(s.daf);
    await service.transmettre(e.id, { version: 1 }, s.daf);

    const rejete = await service.decider(
      e.id,
      { version: 2, decision: 'REJETE', motif: 'Facture pro forma manquante' },
      s.cf,
    );
    expect(rejete).toMatchObject({ statut: 'REJETE', motifRejet: 'Facture pro forma manquante' });
    expect(await destinataires(e.id, 'rejeté')).toEqual(tries(s.daf));

    const modifie = await service.modifier(
      e.id,
      { version: 3, montant: '1450000.50', objet: dossier.objet },
      s.daf2,
    );
    expect(modifie.montant).toBe('1450000.50');
    expect(modifie.historique.at(-1)).toMatchObject({
      action: 'MODIFICATION',
      acteurId: s.daf2.id,
      details: { avant: { montant: '1500000' }, apres: { montant: '1450000.5' } },
    });

    const retransmis = await service.transmettre(e.id, { version: 4 }, s.daf);
    expect(retransmis).toMatchObject({
      numero: `ENG-${ANNEE}-00001`,
      statut: 'SOUMIS_CONTROLE',
      motifRejet: null,
    });
    // Le même contrôleur peut viser après son propre rejet : même étape.
    await expect(service.decider(e.id, { version: 5, decision: 'APPROUVE' }, s.cf)).resolves.toMatchObject({
      statut: 'VISE',
    });
  });

  it('séparation des rôles : ni la constitution ni deux étapes par la même personne', async () => {
    const s = await scenario();
    const cumul = await compte(['DAF', 'CONTROLEUR_FINANCIER']);
    const e = await brouillon(cumul);
    await service.transmettre(e.id, { version: 1 }, cumul);
    await expect(service.decider(e.id, { version: 2, decision: 'APPROUVE' }, cumul)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    // Les contrôleurs notifiés n'incluent pas l'auteur du dossier.
    expect(await destinataires(e.id, 'À viser')).toEqual(tries(s.cf, s.cf2));

    const cfEtDg = await compte(['CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL']);
    await service.decider(e.id, { version: 2, decision: 'APPROUVE' }, cfEtDg);
    await expect(service.decider(e.id, { version: 3, decision: 'APPROUVE' }, cfEtDg)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.decider(e.id, { version: 3, decision: 'APPROUVE' }, s.dg)).resolves.toMatchObject({
      statut: 'SIGNE',
    });
  });

  it('étape et version : mauvais rôle (403), aucune décision attendue ou version périmée (409)', async () => {
    const s = await scenario();
    const e = await brouillon(s.daf);
    await expect(service.decider(e.id, { version: 1, decision: 'APPROUVE' }, s.cf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await service.transmettre(e.id, { version: 1 }, s.daf);
    await expect(service.transmettre(e.id, { version: 1 }, s.daf)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.decider(e.id, { version: 2, decision: 'APPROUVE' }, s.dg)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.decider(e.id, { version: 1, decision: 'APPROUVE' }, s.cf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.modifier(e.id, { version: 2, objet: 'Autre' }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.annuler(e.id, { version: 2, motif: 'm' }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    // Deux visas simultanés : un seul passe.
    const resultats = await Promise.allSettled([
      service.decider(e.id, { version: 2, decision: 'APPROUVE' }, s.cf),
      service.decider(e.id, { version: 2, decision: 'APPROUVE' }, s.cf2),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.historiqueEngagement.count({ where: { engagementId: e.id, action: 'VISA' } })).toBe(
      1,
    );
  });
});

describe('EngagementsService — constitution (F-02)', () => {
  it('idempotence de la création, montant strictement positif', async () => {
    const s = await scenario();
    const cle = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const a = await service.creer({ ...dossier, cleIdempotence: cle }, s.daf);
    const b = await service.creer({ ...dossier, cleIdempotence: cle }, s.daf);
    expect(b.id).toBe(a.id);
    await expect(service.creer({ ...dossier, cleIdempotence: cle }, s.daf2)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const [c, d] = await Promise.all([
      service.creer({ ...dossier, cleIdempotence: '6ba7b810-9dad-41d1-80b4-00c04fd430c8' }, s.daf),
      service.creer({ ...dossier, cleIdempotence: '6ba7b810-9dad-41d1-80b4-00c04fd430c8' }, s.daf),
    ]);
    expect(c.id).toBe(d.id);
    expect(await prisma.engagementDepense.count()).toBe(2);
    await expect(service.creer({ ...dossier, montant: '0' }, s.daf)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('transmission : pièce obligatoire (configurable), registre absent sans numéro consommé', async () => {
    const s = await scenario(false);
    const e = await service.creer(dossier, s.daf);
    await expect(service.transmettre(e.id, { version: 1 }, s.daf)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const sansPiece = nouveauService({ ENGAGEMENT_PIECE_OBLIGATOIRE: 'false' });
    await expect(sansPiece.transmettre(e.id, { version: 1 }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await prisma.registreNumerotation.create({
      data: { code: 'ENGAGEMENTS_DEPENSE', libelle: 'Engagements', prefixe: 'ENG' },
    });
    await expect(sansPiece.transmettre(e.id, { version: 1 }, s.daf)).resolves.toMatchObject({
      numero: `ENG-${ANNEE}-00001`,
    });
  });

  it('pièces : contrôles de rattachement, refus hors brouillon, accès réservé à la chaîne', async () => {
    const s = await scenario();
    const e = await service.creer(dossier, s.daf);
    await expect(
      service.ajouterPiece(e.id, { fichierId: (await piece(e.id, s.daf2.id)).id }, s.daf),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.ajouterPiece(e.id, { fichierId: (await piece(e.id, s.daf.id, 'Courrier')).id }, s.daf),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    const facture = await piece(e.id, s.daf.id);
    await service.ajouterPiece(e.id, { fichierId: facture.id }, s.daf);
    await expect(service.ajouterPiece(e.id, { fichierId: facture.id }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await service.transmettre(e.id, { version: 1 }, s.daf);
    await expect(
      service.ajouterPiece(e.id, { fichierId: (await piece(e.id, s.daf.id)).id }, s.daf),
    ).rejects.toBeInstanceOf(ConflictException);

    const qui = (c: Compte) => ({ id: c.id, roles: c.roles }) as unknown as AuthenticatedUser;
    const vu = { id: facture.id, deposeParId: s.daf.id, entity: 'EngagementDepense', entityId: e.id };
    expect(await regle(qui(s.ac), vu)).toBe(true);
    expect(await regle(qui(await compte(['ADMIN'])), vu)).toBe(false);
    expect(await regle(qui(s.cf), { ...vu, entityId: '00000000-0000-4000-8000-000000000000' })).toBe(false);
  });

  it('annulation motivée d’un brouillon ; liste « à traiter » par rôle et recherche', async () => {
    const s = await scenario();
    const a = await brouillon(s.daf);
    const b = await brouillon(s.daf);
    const c = await service.creer({ ...dossier, beneficiaire: 'Garage Kaloum' }, s.daf);
    await service.transmettre(a.id, { version: 1 }, s.daf);
    await service.annuler(c.id, { version: 1, motif: 'Doublon' }, s.daf);

    expect((await service.lister({ ...PAGE, aTraiter: true }, s.cf)).data.map((e) => e.id)).toEqual([a.id]);
    expect((await service.lister({ ...PAGE, aTraiter: true }, s.daf)).data.map((e) => e.id)).toEqual([b.id]);
    expect((await service.lister({ ...PAGE, aTraiter: true }, s.dg)).meta.total).toBe(0);
    expect((await service.lister({ ...PAGE, q: 'kaloum' }, s.dg)).data.map((e) => e.id)).toEqual([c.id]);
    expect((await service.lister({ ...PAGE, statut: StatutEngagement.ANNULE }, s.ac)).meta.total).toBe(1);
    expect((await service.detail(c.id)).historique.at(-1)).toMatchObject({
      action: 'ANNULATION',
      motif: 'Doublon',
    });
  });

  it('annulation d’un dossier rejeté : le motif de rejet reste dans l’historique', async () => {
    const s = await scenario();
    const e = await brouillon(s.daf);
    await service.transmettre(e.id, { version: 1 }, s.daf);
    await service.decider(e.id, { version: 2, decision: 'REJETE', motif: 'Hors budget' }, s.cf);
    const annule = await service.annuler(e.id, { version: 3, motif: 'Dépense abandonnée' }, s.daf);
    expect(annule).toMatchObject({ statut: 'ANNULE', motifRejet: null, numero: `ENG-${ANNEE}-00001` });
    const historique = (await service.detail(e.id)).historique;
    expect(historique.map((h) => [h.action, h.motif])).toEqual([
      ['CREATION', null],
      ['TRANSMISSION', null],
      ['REJET', 'Hors budget'],
      ['ANNULATION', 'Dépense abandonnée'],
    ]);
  });

  it('contraintes CHECK : montant nul, rejet sans motif, brouillon numéroté refusés par la base', async () => {
    const s = await scenario();
    const e = await brouillon(s.daf);
    await expect(
      prisma.engagementDepense.update({ where: { id: e.id }, data: { montant: 0 } }),
    ).rejects.toThrow();
    await expect(
      prisma.engagementDepense.update({ where: { id: e.id }, data: { statut: 'REJETE' } }),
    ).rejects.toThrow();
    await expect(
      prisma.engagementDepense.update({
        where: { id: e.id },
        data: { numero: 'X', annee: 2026, sequence: 9 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.historiqueEngagement.create({
        data: { engagementId: e.id, action: 'REJET', statutApres: 'REJETE', acteurId: s.cf.id },
      }),
    ).rejects.toThrow();
  });
});
