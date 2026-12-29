import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import type { RegleAccesFichier } from '../../storage/storage.types';
import { OrdresRecettesService } from './ordres-recettes.service';
import { lireConfigRecettes } from './recettes.config';
import { SubventionsService } from './subventions.service';

/**
 * Ordre de recettes et subventions trimestrielles (F-05) sur une vraie base :
 * brouillon → émission numérotée (signataires notifiés) → recouvrement,
 * annulation motivée, séparation des rôles, verrou optimiste, idempotence,
 * pièces et règle d'accès ; échéancier, réceptions partielles, annulation,
 * suivi, retards et alertes ; contraintes CHECK.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const ANNEE = new Date().getUTCFullYear();

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let ordres: OrdresRecettesService;
let subventions: SubventionsService;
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

async function scenario(avecRegistre = true) {
  if (avecRegistre) {
    await prisma.registreNumerotation.create({
      data: { code: 'ORDRES_RECETTES', libelle: 'Ordres de recettes', prefixe: 'OR' },
    });
  }
  return {
    daf: await compte(['DAF']),
    ac: await compte(['AGENT_COMPTABLE']),
    ac2: await compte(['AGENT_COMPTABLE']),
    dg: await compte(['DIRECTEUR_GENERAL']),
    cf: await compte(['CONTROLEUR_FINANCIER']),
  };
}

const saisie = {
  objet: 'Subvention de fonctionnement T1',
  origine: 'SUBVENTION_ETAT' as const,
  montant: '250000000',
  exercice: ANNEE,
};

async function fichier(ordreId: string, deposeParId: string, entity = 'OrdreRecettes') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'avis-de-credit.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'c'.repeat(64),
      deposeParId,
      entity,
      entityId: ordreId,
    },
  });
}

async function destinataires(entity: string, entityId: string, titreContient: string): Promise<string[]> {
  const notes = await prisma.notification.findMany({
    where: { entity, entityId, titre: { contains: titreContient } },
    select: { destinataireId: true },
  });
  return notes.map((n) => n.destinataireId).sort();
}

const tries = (...comptes: Compte[]) => comptes.map((c) => c.id).sort();

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  const storage = {
    enregistrerRegleAcces: (_entity: string, r: RegleAccesFichier) => {
      regle = r;
    },
  } as unknown as StorageService;
  const config = lireConfigRecettes({});
  ordres = new OrdresRecettesService(
    prisma as never,
    audit,
    new NumerotationService(),
    storage,
    notifications,
    config,
  );
  ordres.onModuleInit();
  subventions = new SubventionsService(prisma as never, audit, notifications, config);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('OrdresRecettesService (F-05)', () => {
  it('brouillon → émission numérotée (signataires notifiés) → recouvrement ; historique et audit', async () => {
    const s = await scenario();
    const o = await ordres.creer(saisie, s.daf);
    expect(o).toMatchObject({ numero: null, statut: 'BROUILLON', montant: '250000000.00', version: 1 });

    const emis = await ordres.emettre(o.id, { version: 1 }, s.daf);
    expect(emis).toMatchObject({ numero: `OR-${ANNEE}-00001`, statut: 'EMIS', version: 2 });
    expect(await destinataires('OrdreRecettes', o.id, 'émis')).toEqual(tries(s.cf, s.ac, s.ac2, s.dg));

    const recouvre = await ordres.recouvrer(
      o.id,
      { version: 2, dateRecouvrement: `${ANNEE}-01-02`, reference: 'AVIS-1' },
      s.ac,
    );
    expect(recouvre).toMatchObject({
      statut: 'RECOUVRE',
      dateRecouvrement: `${ANNEE}-01-02`,
      referenceRecouvrement: 'AVIS-1',
      version: 3,
    });
    expect(await destinataires('OrdreRecettes', o.id, 'recouvrée')).toEqual(tries(s.daf));

    const detail = await ordres.detail(o.id);
    expect(detail.historique.map((h) => [h.action, h.statutApres, h.acteurId])).toEqual([
      ['CREATION', 'BROUILLON', s.daf.id],
      ['EMISSION', 'EMIS', s.daf.id],
      ['RECOUVREMENT', 'RECOUVRE', s.ac.id],
    ]);
    // Nom et prénom de l'auteur, sans adresse ni autre donnée du compte.
    expect(detail.historique[0].acteur).toEqual(
      await prisma.utilisateur.findUniqueOrThrow({
        where: { id: s.daf.id },
        select: { nom: true, prenom: true },
      }),
    );
    expect(await prisma.auditLog.count({ where: { entity: 'OrdreRecettes', entityId: o.id } })).toBe(3);
    await expect(ordres.annuler(o.id, { version: 3, motif: 'Trop tard' }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('émission refusée sans registre, sans numéro consommé ; version périmée (409)', async () => {
    const s = await scenario(false);
    const o = await ordres.creer(saisie, s.daf);
    await expect(ordres.emettre(o.id, { version: 1 }, s.daf)).rejects.toBeInstanceOf(ConflictException);
    expect((await ordres.detail(o.id)).statut).toBe('BROUILLON');
    await prisma.registreNumerotation.create({
      data: { code: 'ORDRES_RECETTES', libelle: 'Ordres de recettes', prefixe: 'OR' },
    });
    await expect(ordres.emettre(o.id, { version: 9 }, s.daf)).rejects.toBeInstanceOf(ConflictException);
    expect((await ordres.emettre(o.id, { version: 1 }, s.daf)).numero).toBe(`OR-${ANNEE}-00001`);
  });

  it('modification d’un brouillon historisée ; origine AUTRE exige la partie versante', async () => {
    const s = await scenario();
    const o = await ordres.creer(saisie, s.daf);
    await expect(ordres.modifier(o.id, { version: 1, origine: 'AUTRE' }, s.daf)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const modifie = await ordres.modifier(
      o.id,
      { version: 1, origine: 'AUTRE', debiteur: 'Partenaire technique', montant: '1000' },
      s.daf,
    );
    expect(modifie).toMatchObject({ origine: 'AUTRE', debiteur: 'Partenaire technique', montant: '1000.00' });
    expect(modifie.historique[1]).toMatchObject({
      action: 'MODIFICATION',
      details: { avant: { origine: 'SUBVENTION_ETAT', debiteur: null, montant: '250000000' } },
    });
    await expect(ordres.modifier(o.id, { version: 2, montant: '1000' }, s.daf)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await ordres.emettre(o.id, { version: 2 }, s.daf);
    await expect(ordres.modifier(o.id, { version: 3, objet: 'X' }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('séparation des rôles : l’auteur de l’émission ne constate pas le recouvrement', async () => {
    const s = await scenario();
    const cumul = await compte(['DAF', 'AGENT_COMPTABLE']);
    const o = await ordres.creer(saisie, cumul);
    await ordres.emettre(o.id, { version: 1 }, cumul);
    await expect(
      ordres.recouvrer(o.id, { version: 2, dateRecouvrement: `${ANNEE}-01-02` }, cumul),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      ordres.recouvrer(o.id, { version: 2, dateRecouvrement: `${ANNEE}-01-02` }, s.ac),
    ).resolves.toMatchObject({ statut: 'RECOUVRE' });
  });

  it('annulation motivée d’un ordre émis : signataires notifiés, numéro conservé', async () => {
    const s = await scenario();
    const o = await ordres.creer(saisie, s.daf);
    await ordres.emettre(o.id, { version: 1 }, s.daf);
    const annule = await ordres.annuler(o.id, { version: 2, motif: 'Saisie en double' }, s.daf);
    expect(annule).toMatchObject({
      statut: 'ANNULE',
      motifAnnulation: 'Saisie en double',
      numero: `OR-${ANNEE}-00001`,
    });
    expect(await destinataires('OrdreRecettes', o.id, 'annulé')).toEqual(tries(s.cf, s.ac, s.ac2, s.dg));
    await expect(
      ordres.recouvrer(o.id, { version: 3, dateRecouvrement: `${ANNEE}-01-02` }, s.ac),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('idempotence de la création ; liste filtrée et paginée', async () => {
    const s = await scenario();
    const cle = '7d0f3b52-8a8e-4c55-9a59-0d7c6f6c1a01';
    const a = await ordres.creer({ ...saisie, cleIdempotence: cle }, s.daf);
    const b = await ordres.creer({ ...saisie, cleIdempotence: cle }, s.daf);
    expect(b.id).toBe(a.id);
    const autreDaf = await compte(['DAF']);
    await expect(ordres.creer({ ...saisie, cleIdempotence: cle }, autreDaf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await ordres.creer(
      { ...saisie, origine: 'AUTRE', debiteur: 'Location de salles', exercice: ANNEE + 1 },
      s.daf,
    );
    expect((await ordres.lister({ ...PAGE, origine: 'AUTRE' })).meta.total).toBe(1);
    expect((await ordres.lister({ ...PAGE, exercice: ANNEE })).data.map((o) => o.id)).toEqual([a.id]);
    expect((await ordres.lister({ ...PAGE, q: 'location' })).meta.total).toBe(1);
    expect((await ordres.lister({ page: 1, limit: 1 })).meta).toMatchObject({ total: 2, totalPages: 2 });
  });

  it('pièces : rattachement contrôlé, refus après recouvrement, accès réservé à la lecture', async () => {
    const s = await scenario();
    const o = await ordres.creer(saisie, s.daf);
    const f = await fichier(o.id, s.daf.id);
    const autre = await fichier(o.id, s.ac.id);
    await expect(ordres.ajouterPiece(o.id, { fichierId: autre.id }, s.daf)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const ailleurs = await fichier(o.id, s.daf.id, 'EngagementDepense');
    await expect(ordres.ajouterPiece(o.id, { fichierId: ailleurs.id }, s.daf)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await ordres.ajouterPiece(o.id, { fichierId: f.id }, s.daf);
    await expect(ordres.ajouterPiece(o.id, { fichierId: f.id }, s.daf)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await ordres.emettre(o.id, { version: 1 }, s.daf);
    await ordres.ajouterPiece(o.id, { fichierId: autre.id }, s.ac);
    await ordres.recouvrer(o.id, { version: 2, dateRecouvrement: `${ANNEE}-01-02` }, s.ac2);
    const tard = await fichier(o.id, s.ac2.id);
    await expect(ordres.ajouterPiece(o.id, { fichierId: tard.id }, s.ac2)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect((await ordres.detail(o.id)).pieces).toHaveLength(2);

    const qui = (c: Compte) => ({ id: c.id, roles: c.roles }) as unknown as AuthenticatedUser;
    const vu = { id: f.id, deposeParId: s.daf.id, entity: 'OrdreRecettes', entityId: o.id };
    expect(await regle(qui(s.cf), vu)).toBe(true);
    expect(await regle(qui(await compte(['ADMIN'])), vu)).toBe(true);
    expect(await regle(qui(await compte(['ENSEIGNANT'])), vu)).toBe(false);
    expect(await regle(qui(s.dg), { ...vu, entityId: '00000000-0000-4000-8000-000000000000' })).toBe(false);
  });

  it('contraintes CHECK : montant nul, AUTRE sans partie versante, recouvré sans date refusés', async () => {
    const s = await scenario();
    const base = { objet: 'X', origine: 'SUBVENTION_ETAT' as const, exercice: ANNEE, createurId: s.daf.id };
    await expect(prisma.ordreRecettes.create({ data: { ...base, montant: 0 } })).rejects.toThrow();
    await expect(
      prisma.ordreRecettes.create({ data: { ...base, origine: 'AUTRE', montant: 10 } }),
    ).rejects.toThrow();
    await expect(
      prisma.ordreRecettes.create({ data: { ...base, montant: 10, statut: 'ANNULE' } }),
    ).rejects.toThrow();
    await expect(
      prisma.ordreRecettes.create({ data: { ...base, montant: 10, statut: 'EMIS' } }),
    ).rejects.toThrow();
  });
});

describe('SubventionsService (F-05)', () => {
  const T1 = { exercice: ANNEE, trimestre: 1, montantAttendu: '1000000' };

  it('échéancier : échéance par défaut en fin de trimestre, trimestre unique par exercice', async () => {
    const s = await scenario();
    const t1 = await subventions.creer(T1, s.daf);
    expect(t1).toMatchObject({
      dateEcheance: `${ANNEE}-03-31`,
      montantRecu: '0.00',
      ecart: '1000000.00',
      version: 1,
    });
    await expect(subventions.creer(T1, s.ac)).rejects.toBeInstanceOf(ConflictException);
    const t2 = await subventions.creer({ ...T1, trimestre: 2, dateEcheance: `${ANNEE}-07-15` }, s.daf);
    expect(t2.dateEcheance).toBe(`${ANNEE}-07-15`);
    const modifie = await subventions.modifier(t2.id, { version: 1, montantAttendu: '1200000' }, s.daf);
    expect(modifie).toMatchObject({ montantAttendu: '1200000.00', version: 2 });
    await expect(
      subventions.modifier(t2.id, { version: 1, observations: 'x' }, s.daf),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.auditLog.count({ where: { entity: 'SubventionTrimestrielle' } })).toBe(3);
  });

  it('réceptions partielles, rattachement à un ordre, annulation motivée, suivi', async () => {
    const s = await scenario();
    const t1 = await subventions.creer(T1, s.daf);
    const o = await ordres.creer(saisie, s.daf);
    // Ordre encore en brouillon : non rattachable.
    await expect(
      subventions.ajouterReception(
        t1.id,
        { version: 1, dateReception: `${ANNEE}-01-02`, montant: '400000', ordreRecettesId: o.id },
        s.ac,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await ordres.emettre(o.id, { version: 1 }, s.daf);
    const apres1 = await subventions.ajouterReception(
      t1.id,
      { version: 1, dateReception: `${ANNEE}-01-02`, montant: '400000', ordreRecettesId: o.id },
      s.ac,
    );
    expect(apres1).toMatchObject({ montantRecu: '400000.00', ecart: '600000.00', version: 2 });
    const apres2 = await subventions.ajouterReception(
      t1.id,
      { version: 2, dateReception: `${ANNEE}-01-03`, montant: '600000', reference: 'VIR-2' },
      s.ac,
    );
    expect(apres2).toMatchObject({ montantRecu: '1000000.00', ecart: '0.00', etat: 'RECU' });

    const erronee = apres2.receptions[1].id;
    const apres3 = await subventions.annulerReception(
      t1.id,
      erronee,
      { version: 3, motif: 'Doublon' },
      s.daf,
    );
    expect(apres3).toMatchObject({ montantRecu: '400000.00', version: 4 });
    expect(apres3.receptions[1]).toMatchObject({ annuleeParId: s.daf.id, motifAnnulation: 'Doublon' });
    await expect(
      subventions.annulerReception(t1.id, erronee, { version: 4, motif: 'Encore' }, s.daf),
    ).rejects.toBeInstanceOf(ConflictException);

    const suivi = await subventions.suivi(ANNEE);
    expect(suivi).toMatchObject({
      totalAttendu: '1000000.00',
      totalRecu: '400000.00',
      totalEcart: '600000.00',
    });
    expect(suivi.trimestres.map((t) => t.subvention?.trimestre ?? null)).toEqual([1, null, null, null]);
    expect((await subventions.lister({ ...PAGE, exercice: ANNEE })).meta.total).toBe(1);
  });

  it('retards et alertes : trimestre échu non reçu, une alerte par intervalle', async () => {
    const s = await scenario();
    const echu = await subventions.creer({ ...T1, exercice: 2020 }, s.daf);
    const recu = await subventions.creer({ ...T1, exercice: 2020, trimestre: 2 }, s.daf);
    await subventions.ajouterReception(
      recu.id,
      { version: 1, dateReception: '2020-06-01', montant: '1000000' },
      s.ac,
    );
    await subventions.creer({ ...T1, exercice: 2099 }, s.daf);

    const retards = await subventions.retards({ ...PAGE });
    expect(retards.data.map((r) => [r.id, r.etat])).toEqual([[echu.id, 'EN_RETARD']]);

    const maintenant = new Date();
    expect(await subventions.alerter(s.daf.id, maintenant)).toEqual({
      trimestresAlertes: 1,
      notifications: 3,
    });
    expect(await destinataires('SubventionTrimestrielle', echu.id, 'retard')).toEqual(
      tries(s.ac, s.ac2, s.dg),
    );
    expect(await subventions.alerter(s.daf.id, maintenant)).toEqual({
      trimestresAlertes: 0,
      notifications: 0,
    });
    expect((await subventions.retards({ ...PAGE, aAlerter: true })).meta.total).toBe(0);
    expect((await subventions.retards({ ...PAGE })).meta.total).toBe(1);

    const plusTard = new Date(maintenant.getTime() + 8 * 86_400_000);
    expect((await subventions.alerter(null, plusTard)).trimestresAlertes).toBe(1);
    expect((await subventions.detail(echu.id)).alertes).toBe(2);
  });

  it('contraintes CHECK : trimestre hors 1-4, montant reçu négatif refusés', async () => {
    const s = await scenario();
    const base = { exercice: ANNEE, montantAttendu: 10, dateEcheance: new Date(), creeParId: s.daf.id };
    await expect(
      prisma.subventionTrimestrielle.create({ data: { ...base, trimestre: 5 } }),
    ).rejects.toThrow();
    await expect(
      prisma.subventionTrimestrielle.create({ data: { ...base, trimestre: 1, montantRecu: -1 } }),
    ).rejects.toThrow();
  });
});
