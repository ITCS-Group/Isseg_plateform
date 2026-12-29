import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CorpsMetierTravaux, PrismaClient, TypeLocal, TypePieceTravaux } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { StorageService } from '../storage/storage.service';
import type { RegleAccesFichier } from '../storage/storage.types';
import { lireConfigTravaux } from './travaux.config';
import { TravauxService } from './travaux.service';
import type { SignalerTravauxDto } from './dto/travaux.dto';

/**
 * Demandes de travaux (MB-01) sur une vraie base : circuit complet, machine
 * d'états et verrou optimiste, séparation des rôles, seuil de dispense,
 * pièces (rattachement, règle d'accès), clôture conditionnée à la facture et
 * au reçu, registre par local, notifications et audit.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let travaux: TravauxService;
let regle: RegleAccesFichier;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], fiche = false, ficheActive = true): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  if (fiche) {
    await prisma.personnel.create({
      data: {
        userId: user.id,
        matricule: uid('MAT'),
        poste: 'Agent',
        dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
        actif: ficheActive,
      },
    });
  }
  return { id: user.id, roles };
}

function service(env: Record<string, string> = {}): TravauxService {
  const storage = {
    enregistrerRegleAcces: (_entity: string, r: RegleAccesFichier) => {
      regle = r;
    },
  } as unknown as StorageService;
  const s = new TravauxService(prisma as never, audit, notifications, storage, lireConfigTravaux(env));
  s.onModuleInit();
  return s;
}

async function scenario() {
  const agent = await compte(['ENSEIGNANT'], true);
  const charge = await compte(['CHARGE_TRAVAUX'], true);
  const daf = await compte(['DAF'], true);
  const dg = await compte(['DIRECTEUR_GENERAL'], true);
  const local = await prisma.local.create({
    data: { code: uid('B1-S'), batiment: 'Bâtiment A', libelle: 'Salle 101', type: TypeLocal.SALLE_COURS },
  });
  return { agent, charge, daf, dg, local };
}

const fuite = (localId?: string): SignalerTravauxDto => ({
  localId,
  emplacement: localId ? undefined : 'Cour arrière',
  corpsMetier: CorpsMetierTravaux.PLOMBERIE,
  description: 'Fuite sous le lavabo',
  urgent: true,
});

async function fichier(deposeParId: string, entityId: string, entity = 'DemandeTravaux') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.jpg',
      pilote: 'local',
      nomOriginal: 'photo.jpg',
      typeMime: 'image/jpeg',
      taille: 10,
      sha256: 'c'.repeat(64),
      deposeParId,
      entity,
      entityId,
    },
  });
}

async function joindre(t: TravauxService, demandeId: string, qui: Compte, type: TypePieceTravaux) {
  const f = await fichier(qui.id, demandeId);
  await t.ajouterPiece(demandeId, { fichierId: f.id, type }, qui);
  return f;
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  travaux = service();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  travaux = service();
});

describe('TravauxService — circuit (MB-01)', () => {
  it('circuit complet : signalement → constat → devis → validation → exécution → rapport → clôture', async () => {
    const s = await scenario();
    const d = await travaux.signaler(fuite(s.local.id), s.agent);
    expect(d).toMatchObject({ statut: 'SIGNALEE', urgent: true, signaleParId: s.agent.id, version: 1 });
    expect(d.local).toEqual({
      id: s.local.id,
      code: s.local.code,
      libelle: 'Salle 101',
      batiment: 'Bâtiment A',
    });
    const alerte = await prisma.notification.findMany({ where: { entityId: d.id } });
    expect(alerte.map((n) => n.destinataireId)).toEqual([s.charge.id]);
    expect(alerte[0]).toMatchObject({ categorie: 'TRAVAUX', titre: 'Travaux urgents signalés' });

    await travaux.constater(d.id, { version: 1, constat: 'Joint usé' }, s.charge);
    const avecDevis = await travaux.soumettreDevis(
      d.id,
      {
        version: 2,
        lignes: [
          { libelle: 'Joint', quantite: '3', prixUnitaire: '1500.33' },
          { libelle: 'Main-d’œuvre', quantite: '1', prixUnitaire: '25000' },
        ],
      },
      s.charge,
    );
    expect(avecDevis.statut).toBe('DEVIS_A_VALIDER');
    expect(avecDevis.devis[0]).toMatchObject({
      rang: 1,
      statut: 'A_VALIDER',
      montantTotal: '29500.99',
      dispenseSeuil: false,
      lignes: [
        expect.objectContaining({ ordre: 1, quantite: '3.00', prixUnitaire: '1500.33', montant: '4500.99' }),
        expect.objectContaining({ ordre: 2, montant: '25000.00' }),
      ],
    });
    expect(await prisma.notification.count({ where: { entityId: d.id, destinataireId: s.daf.id } })).toBe(1);
    expect((await travaux.devisAValider(PAGE)).data.map((x) => x.id)).toEqual([avecDevis.devis[0].id]);

    const valide = await travaux.deciderDevis(
      d.id,
      avecDevis.devis[0].id,
      { version: 3, decision: 'VALIDE' },
      s.daf,
    );
    expect(valide.statut).toBe('DEVIS_VALIDE');
    expect(valide.devis[0]).toMatchObject({ statut: 'VALIDE', decideParId: s.daf.id });
    // Nom et prénom des auteurs, sans adresse ni autre donnée du compte.
    const nomDe = (id: string) =>
      prisma.utilisateur.findUniqueOrThrow({ where: { id }, select: { nom: true, prenom: true } });
    expect(valide.signalePar).toEqual(await nomDe(s.agent.id));
    expect(valide.constatePar).toEqual(await nomDe(s.charge.id));
    expect(valide.cloturePar).toBeNull();
    expect(valide.devis[0].etabliPar).toEqual(await nomDe(valide.devis[0].etabliParId));
    expect(valide.devis[0].decidePar).toEqual(await nomDe(s.daf.id));

    await travaux.demarrer(d.id, { version: 4, ouvriers: ['M. Bah', 'M. Sow'] }, s.charge);
    await travaux.terminer(d.id, { version: 5, rapport: 'Joint remplacé, essai concluant' }, s.charge);
    await expect(travaux.cloturer(d.id, { version: 6 }, s.charge)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await joindre(travaux, d.id, s.charge, TypePieceTravaux.FACTURE);
    await joindre(travaux, d.id, s.charge, TypePieceTravaux.RECU);
    const close = await travaux.cloturer(d.id, { version: 6 }, s.charge);
    expect(close.cloturePar).toEqual(await nomDe(s.charge.id));
    expect(close).toMatchObject({
      statut: 'CLOTUREE',
      ouvriers: ['M. Bah', 'M. Sow'],
      rapport: 'Joint remplacé, essai concluant',
      version: 7,
    });
    expect(close.clotureLe).toBeInstanceOf(Date);
    expect(
      await prisma.notification.count({
        where: { entityId: d.id, destinataireId: s.agent.id, titre: 'Travaux terminés' },
      }),
    ).toBe(1);
    const journal = await prisma.auditLog.findMany({ where: { entity: 'DemandeTravaux', entityId: d.id } });
    expect(journal.every((j) => j.utilisateurId !== null)).toBe(true);
    expect(
      journal.map((j) => (j.details as { operation?: string } | null)?.operation ?? j.action).sort(),
    ).toEqual(
      [
        'CREATE',
        'constater',
        'devis',
        'decision-devis',
        'demarrer',
        'terminer',
        'piece',
        'piece',
        'cloturer',
      ].sort(),
    );
  });

  it('refus du devis : retour au constat, nouveau devis de rang 2 ; motif notifié', async () => {
    const s = await scenario();
    const d = await travaux.signaler(fuite(), s.agent);
    await travaux.constater(d.id, { version: 1, constat: 'c' }, s.charge);
    const v1 = await travaux.soumettreDevis(
      d.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '900000' }] },
      s.charge,
    );
    const refuse = await travaux.deciderDevis(
      d.id,
      v1.devis[0].id,
      { version: 3, decision: 'REFUSE', motif: 'Trop cher' },
      s.daf,
    );
    expect(refuse.statut).toBe('CONSTATEE');
    expect(refuse.devis[0]).toMatchObject({ statut: 'REFUSE', motifRefus: 'Trop cher' });
    const v2 = await travaux.soumettreDevis(
      d.id,
      { version: 4, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '400000' }] },
      s.charge,
    );
    expect(v2.devis.map((x) => [x.rang, x.statut])).toEqual([
      [1, 'REFUSE'],
      [2, 'A_VALIDER'],
    ]);
    const n = await prisma.notification.findFirstOrThrow({
      where: { entityId: d.id, destinataireId: s.charge.id, titre: 'Devis de travaux refusé' },
    });
    expect(n.message).toContain('Trop cher');
  });

  it('séparation des rôles : ni l’auteur du devis ni le signalant ne le décident', async () => {
    const s = await scenario();
    const dafSignalant = await compte(['DAF'], true);
    const multi = await compte(['CHARGE_TRAVAUX', 'DAF'], true);
    const d = await travaux.signaler(fuite(), dafSignalant);
    await travaux.constater(d.id, { version: 1, constat: 'c' }, multi);
    const devis = await travaux.soumettreDevis(
      d.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '10' }] },
      multi,
    );
    const id = devis.devis[0].id;
    await expect(
      travaux.deciderDevis(d.id, id, { version: 3, decision: 'VALIDE' }, multi),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      travaux.deciderDevis(d.id, id, { version: 3, decision: 'VALIDE' }, dafSignalant),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      travaux.deciderDevis(d.id, id, { version: 3, decision: 'VALIDE' }, s.daf),
    ).resolves.toMatchObject({
      statut: 'DEVIS_VALIDE',
    });
  });

  it('seuil configuré : devis sous le seuil validé sans la DAF, au-dessus soumis', async () => {
    const s = await scenario();
    const t = service({ TRAVAUX_SEUIL_DISPENSE_VALIDATION: '100000' });
    const petite = await t.signaler(fuite(), s.agent);
    await t.constater(petite.id, { version: 1, constat: 'c' }, s.charge);
    const dispense = await t.soumettreDevis(
      petite.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '99999.99' }] },
      s.charge,
    );
    expect(dispense.statut).toBe('DEVIS_VALIDE');
    expect(dispense.devis[0]).toMatchObject({ statut: 'VALIDE', dispenseSeuil: true, decideParId: null, decidePar: null });
    expect(
      await prisma.notification.count({ where: { entityId: petite.id, destinataireId: s.daf.id } }),
    ).toBe(0);

    const grande = await t.signaler(fuite(), s.agent);
    await t.constater(grande.id, { version: 1, constat: 'c' }, s.charge);
    const soumis = await t.soumettreDevis(
      grande.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '100000' }] },
      s.charge,
    );
    expect(soumis.statut).toBe('DEVIS_A_VALIDER');
  });

  it('machine d’états et verrou : saut d’étape et version périmée refusés (409)', async () => {
    const s = await scenario();
    const d = await travaux.signaler(fuite(), s.agent);
    await expect(travaux.demarrer(d.id, { version: 1, ouvriers: ['A'] }, s.charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await travaux.constater(d.id, { version: 1, constat: 'c' }, s.charge);
    await expect(travaux.constater(d.id, { version: 2, constat: 'c' }, s.charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      travaux.soumettreDevis(
        d.id,
        { version: 1, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '1' }] },
        s.charge,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      travaux.soumettreDevis(
        d.id,
        { version: 2, lignes: [{ libelle: 'x', quantite: '0', prixUnitaire: '1' }] },
        s.charge,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await prisma.devisTravaux.count()).toBe(0);
  });

  it('clôture sans pièces : permise quand la règle est désactivée', async () => {
    const s = await scenario();
    const t = service({ TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES: 'false' });
    const d = await t.signaler(fuite(), s.agent);
    await t.constater(d.id, { version: 1, constat: 'c' }, s.charge);
    const v = await t.soumettreDevis(
      d.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '5' }] },
      s.charge,
    );
    await t.deciderDevis(d.id, v.devis[0].id, { version: 3, decision: 'VALIDE' }, s.daf);
    await t.demarrer(d.id, { version: 4, ouvriers: ['A'] }, s.charge);
    await t.terminer(d.id, { version: 5, rapport: 'r' }, s.charge);
    await expect(t.cloturer(d.id, { version: 6 }, s.charge)).resolves.toMatchObject({ statut: 'CLOTUREE' });
  });
});

describe('TravauxService — signalement, annulation, lecture (MB-01)', () => {
  it('signalement : personnel actif ou chargé des travaux ; local ou emplacement ; relais de l’accueil', async () => {
    const s = await scenario();
    const sansFiche = await compte(['ETUDIANT']);
    const ficheInactive = await compte(['ENSEIGNANT'], true, false);
    await expect(travaux.signaler(fuite(), sansFiche)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(travaux.signaler(fuite(), ficheInactive)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(travaux.signaler({ ...fuite(), emplacement: undefined }, s.agent)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      travaux.signaler(fuite('00000000-0000-4000-8000-000000000000'), s.agent),
    ).rejects.toBeInstanceOf(NotFoundException);
    await prisma.local.update({ where: { id: s.local.id }, data: { actif: false } });
    await expect(travaux.signaler(fuite(s.local.id), s.agent)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const relais = await travaux.signaler({ ...fuite(), signalantExterne: 'Gardien (appel)' }, s.agent);
    expect(relais.signalantExterne).toBe('Gardien (appel)');
    expect(await prisma.demandeTravaux.count()).toBe(1);
  });

  it('annulation : signalant avant le constat, chargé jusqu’au devis validé, jamais pendant l’exécution', async () => {
    const s = await scenario();
    const a = await travaux.signaler(fuite(), s.agent);
    await expect(travaux.annuler(a.id, { version: 1, motif: 'Réparé seul' }, s.agent)).resolves.toMatchObject(
      {
        statut: 'ANNULEE',
        motifAnnulation: 'Réparé seul',
      },
    );

    const b = await travaux.signaler(fuite(), s.agent);
    await travaux.constater(b.id, { version: 1, constat: 'c' }, s.charge);
    await expect(travaux.annuler(b.id, { version: 2, motif: 'm' }, s.agent)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const v = await travaux.soumettreDevis(
      b.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '5' }] },
      s.charge,
    );
    await expect(travaux.annuler(b.id, { version: 3, motif: 'Doublon' }, s.charge)).resolves.toMatchObject({
      statut: 'ANNULEE',
    });
    expect((await prisma.devisTravaux.findUniqueOrThrow({ where: { id: v.devis[0].id } })).statut).toBe(
      'REFUSE',
    );
    expect(
      await prisma.notification.count({
        where: { entityId: b.id, destinataireId: s.agent.id, titre: 'Demande de travaux annulée' },
      }),
    ).toBe(1);

    const c = await travaux.signaler(fuite(), s.agent);
    await travaux.constater(c.id, { version: 1, constat: 'c' }, s.charge);
    const vc = await travaux.soumettreDevis(
      c.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '5' }] },
      s.charge,
    );
    await travaux.deciderDevis(c.id, vc.devis[0].id, { version: 3, decision: 'VALIDE' }, s.daf);
    await travaux.demarrer(c.id, { version: 4, ouvriers: ['A'] }, s.charge);
    await expect(travaux.annuler(c.id, { version: 5, motif: 'm' }, s.charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lecture : lecteurs voient tout (registre par local), le signalant ses demandes sans devis', async () => {
    const s = await scenario();
    const autre = await compte(['ENSEIGNANT'], true);
    const d = await travaux.signaler(fuite(s.local.id), s.agent);
    await travaux.signaler(fuite(), autre);
    await travaux.constater(d.id, { version: 1, constat: 'c' }, s.charge);
    await travaux.soumettreDevis(
      d.id,
      { version: 2, lignes: [{ libelle: 'x', quantite: '1', prixUnitaire: '5' }] },
      s.charge,
    );
    const photo = await joindre(travaux, d.id, s.agent, TypePieceTravaux.PHOTO);
    const devisPdf = await joindre(travaux, d.id, s.charge, TypePieceTravaux.DEVIS);

    expect((await travaux.lister(PAGE, s.dg)).meta.total).toBe(2);
    expect((await travaux.lister({ ...PAGE, localId: s.local.id }, s.daf)).data.map((x) => x.id)).toEqual([
      d.id,
    ]);
    expect((await travaux.lister({ ...PAGE, urgent: 'false' }, s.dg)).meta.total).toBe(0);
    expect((await travaux.lister(PAGE, s.agent)).data.map((x) => x.id)).toEqual([d.id]);

    const vueSignalant = await travaux.detail(d.id, s.agent);
    expect(vueSignalant.devis).toEqual([]);
    expect(vueSignalant.pieces.map((p) => p.fichierId)).toEqual([photo.id]);
    expect((await travaux.detail(d.id, s.dg)).pieces).toHaveLength(2);
    await expect(travaux.detail(d.id, autre)).rejects.toBeInstanceOf(NotFoundException);

    const qui = (c: Compte) => ({ id: c.id, roles: c.roles }) as unknown as AuthenticatedUser;
    const vu = (f: { id: string }) => ({
      id: f.id,
      deposeParId: s.agent.id,
      entity: 'DemandeTravaux',
      entityId: d.id,
    });
    expect(await regle(qui(s.dg), vu(devisPdf))).toBe(true);
    expect(await regle(qui(s.agent), vu(photo))).toBe(true);
    expect(await regle(qui(s.agent), vu(devisPdf))).toBe(false);
    expect(await regle(qui(autre), vu(photo))).toBe(false);
  });

  it('pièces : signalant limité aux photos, fichier déposé pour la demande, une seule fois, jamais après clôture', async () => {
    const s = await scenario();
    const d = await travaux.signaler(fuite(), s.agent);
    await expect(joindre(travaux, d.id, s.agent, TypePieceTravaux.FACTURE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const f = await fichier(s.agent.id, d.id);
    await travaux.ajouterPiece(d.id, { fichierId: f.id, type: TypePieceTravaux.PHOTO }, s.agent);
    await expect(
      travaux.ajouterPiece(d.id, { fichierId: f.id, type: TypePieceTravaux.PHOTO }, s.agent),
    ).rejects.toBeInstanceOf(ConflictException);
    const ailleurs = await fichier(s.charge.id, d.id, 'Courrier');
    await expect(
      travaux.ajouterPiece(d.id, { fichierId: ailleurs.id, type: TypePieceTravaux.PHOTO }, s.charge),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    const deAutrui = await fichier(s.agent.id, d.id);
    await expect(
      travaux.ajouterPiece(d.id, { fichierId: deAutrui.id, type: TypePieceTravaux.PHOTO }, s.charge),
    ).rejects.toBeInstanceOf(NotFoundException);
    await travaux.annuler(d.id, { version: 1, motif: 'm' }, s.charge);
    await expect(joindre(travaux, d.id, s.charge, TypePieceTravaux.PHOTO)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
