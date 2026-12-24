import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import { lireConfigEngagements } from '../engagements/engagements.config';
import { EngagementsService } from '../engagements/engagements.service';
import { TypesDepenseService } from './types-depense.service';

/**
 * Pièces par type de dépense (F-03) sur une vraie base : référentiel tenu par
 * la DAF et le contrôle financier, pièces jointes rattachées aux pièces
 * exigées, transmission refusée tant qu'une pièce obligatoire manque,
 * dossiers sans type (antérieurs à F-03) inchangés.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let engagements: EngagementsService;
let types: TypesDepenseService;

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

function services(env: Record<string, string> = {}) {
  const config = lireConfigEngagements(env);
  const storage = { enregistrerRegleAcces: () => undefined } as unknown as StorageService;
  const e = new EngagementsService(
    prisma as never,
    audit,
    new NumerotationService(),
    storage,
    notifications,
    config,
  );
  e.onModuleInit();
  return { engagements: e, types: new TypesDepenseService(prisma as never, audit, config) };
}

async function fichier(engagementId: string, deposeParId: string) {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'piece.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'd'.repeat(64),
      deposeParId,
      entity: 'EngagementDepense',
      entityId: engagementId,
    },
  });
}

/** Type « fournitures » : proforma et bon de commande obligatoires, devis comparatif facultatif. */
async function typeFournitures(gestionnaire: Compte) {
  const type = await types.creer({ code: 'FOURNITURES', libelle: 'Achat de fournitures' }, gestionnaire.id);
  const proforma = await types.ajouterPiece(
    type.id,
    { code: 'PROFORMA', libelle: 'Facture proforma', ordre: 1 },
    gestionnaire.id,
  );
  const bon = await types.ajouterPiece(
    type.id,
    { code: 'BON_COMMANDE', libelle: 'Bon de commande', ordre: 2 },
    gestionnaire.id,
  );
  const devis = await types.ajouterPiece(
    type.id,
    { code: 'DEVIS_COMPARATIF', libelle: 'Devis comparatif', obligatoire: false, ordre: 3 },
    gestionnaire.id,
  );
  return { type, proforma, bon, devis };
}

const dossier = { objet: 'Fournitures de bureau', beneficiaire: 'Papeterie de Conakry', montant: '1500000' };

async function scenario() {
  await prisma.registreNumerotation.create({
    data: { code: 'ENGAGEMENTS_DEPENSE', libelle: 'Engagements', prefixe: 'ENG' },
  });
  return {
    daf: await compte(['DAF']),
    cf: await compte(['CONTROLEUR_FINANCIER']),
  };
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  ({ engagements, types } = services());
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('TypesDepenseService — référentiel (F-03)', () => {
  it('création, pièces exigées triées, codes uniques, désactivation sans suppression, audit', async () => {
    const s = await scenario();
    const { type, proforma } = await typeFournitures(s.cf);
    await expect(types.creer({ code: 'FOURNITURES', libelle: 'Autre' }, s.daf.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      types.ajouterPiece(type.id, { code: 'PROFORMA', libelle: 'Doublon' }, s.daf.id),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      types.ajouterPiece('00000000-0000-4000-8000-000000000000', { code: 'X', libelle: 'X' }, s.daf.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    const detail = await types.detail(type.id);
    expect(detail.piecesExigees.map((p) => [p.code, p.obligatoire])).toEqual([
      ['PROFORMA', true],
      ['BON_COMMANDE', true],
      ['DEVIS_COMPARATIF', false],
    ]);

    await types.modifierPiece(type.id, proforma.id, { actif: false }, s.daf.id);
    await types.modifier(type.id, { libelle: 'Fournitures et consommables', actif: false }, s.daf.id);
    expect(await types.lister({ ...PAGE, actif: true })).toMatchObject({ data: [], meta: { total: 0 } });
    const inactifs = await types.lister({ ...PAGE, actif: false, q: 'consommables' });
    expect(inactifs.data[0].piecesExigees.find((p) => p.code === 'PROFORMA')?.actif).toBe(false);
    await expect(types.modifier(type.id, {}, s.daf.id)).rejects.toBeInstanceOf(BadRequestException);
    const autre = await types.creer({ code: 'MISSION', libelle: 'Frais de mission' }, s.daf.id);
    await expect(
      types.modifierPiece(autre.id, proforma.id, { actif: true }, s.daf.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    // La base refuse un code ou un libellé hors format (contraintes CHECK).
    await expect(prisma.typeDepense.create({ data: { code: 'minuscules', libelle: 'X' } })).rejects.toThrow();
    await expect(
      prisma.pieceExigeeDepense.create({ data: { typeDepenseId: type.id, code: 'OK', libelle: '  ' } }),
    ).rejects.toThrow();

    // Création, 3 ajouts de pièces, 1 modification de pièce, 1 modification du type.
    expect(await prisma.auditLog.count({ where: { entity: 'TypeDepense', entityId: type.id } })).toBe(6);
  });
});

describe('EngagementsService — pièces exigées par type (F-03)', () => {
  it('transmission refusée tant qu’une pièce obligatoire manque, liste de contrôle, puis acceptée', async () => {
    const s = await scenario();
    const { type, proforma, bon, devis } = await typeFournitures(s.cf);
    const e = await engagements.creer({ ...dossier, typeDepenseId: type.id }, s.daf);
    expect(e.typeDepenseId).toBe(type.id);

    await engagements.ajouterPiece(
      e.id,
      { fichierId: (await fichier(e.id, s.daf.id)).id, pieceExigeeId: proforma.id },
      s.daf,
    );
    await engagements.ajouterPiece(
      e.id,
      { fichierId: (await fichier(e.id, s.daf.id)).id, pieceExigeeId: devis.id },
      s.daf,
    );
    const refus = engagements.transmettre(e.id, { version: 1 }, s.daf);
    await expect(refus).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(refus).rejects.toThrow(/Bon de commande/);
    await expect(engagements.transmettre(e.id, { version: 1 }, s.daf)).rejects.not.toThrow(
      /Facture proforma/,
    );

    let detail = await engagements.detail(e.id);
    expect(detail.completude).toMatchObject({ typeDepense: { code: 'FOURNITURES' }, complet: false });
    expect(detail.completude.piecesExigees.map((p) => [p.code, p.fournie])).toEqual([
      ['PROFORMA', true],
      ['BON_COMMANDE', false],
      ['DEVIS_COMPARATIF', true],
    ]);
    expect(detail.pieces.map((p) => p.pieceExigeeId)).toEqual([proforma.id, devis.id]);

    await engagements.ajouterPiece(
      e.id,
      { fichierId: (await fichier(e.id, s.daf.id)).id, pieceExigeeId: bon.id },
      s.daf,
    );
    detail = await engagements.detail(e.id);
    expect(detail.completude.complet).toBe(true);
    const transmis = await engagements.transmettre(e.id, { version: 1 }, s.daf);
    expect(transmis.statut).toBe('SOUMIS_CONTROLE');
  });

  it('pièce exigée d’un autre type, désactivée, ou dossier sans type : 422', async () => {
    const s = await scenario();
    const { type, proforma, bon } = await typeFournitures(s.cf);
    const mission = await types.creer({ code: 'MISSION', libelle: 'Frais de mission' }, s.cf.id);
    const ordre = await types.ajouterPiece(mission.id, { code: 'ORDRE_MISSION', libelle: 'Ordre' }, s.cf.id);
    const e = await engagements.creer({ ...dossier, typeDepenseId: type.id }, s.daf);

    const joindre = async (engagementId: string, pieceExigeeId: string) =>
      engagements.ajouterPiece(
        engagementId,
        { fichierId: (await fichier(engagementId, s.daf.id)).id, pieceExigeeId },
        s.daf,
      );
    await expect(joindre(e.id, ordre.id)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await types.modifierPiece(type.id, bon.id, { actif: false }, s.cf.id);
    await expect(joindre(e.id, bon.id)).rejects.toBeInstanceOf(UnprocessableEntityException);
    const sansType = await engagements.creer(dossier, s.daf);
    await expect(joindre(sansType.id, proforma.id)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.pieceDepense.count()).toBe(0);

    // Une pièce désactivée n'est plus exigée : la proforma suffit.
    await joindre(e.id, proforma.id);
    expect((await engagements.transmettre(e.id, { version: 1 }, s.daf)).statut).toBe('SOUMIS_CONTROLE');
  });

  it('type inconnu ou désactivé refusé à la création et à la modification (422)', async () => {
    const s = await scenario();
    const { type } = await typeFournitures(s.cf);
    await types.modifier(type.id, { actif: false }, s.cf.id);
    await expect(engagements.creer({ ...dossier, typeDepenseId: type.id }, s.daf)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const e = await engagements.creer(dossier, s.daf);
    await expect(
      engagements.modifier(
        e.id,
        { version: 1, typeDepenseId: '00000000-0000-4000-8000-000000000000' },
        s.daf,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.engagementDepense.count()).toBe(1);
  });

  it('rattachement d’une pièce jointe avant le choix du type : historisé, version incrémentée, séparation', async () => {
    const s = await scenario();
    const { type, proforma, bon } = await typeFournitures(s.cf);
    const e = await engagements.creer(dossier, s.daf);
    const f1 = await fichier(e.id, s.daf.id);
    const f2 = await fichier(e.id, s.daf.id);
    await engagements.ajouterPiece(e.id, { fichierId: f1.id }, s.daf);
    await engagements.ajouterPiece(e.id, { fichierId: f2.id }, s.daf);

    // Pas de rattachement possible sans type.
    await expect(
      engagements.rattacherPiece(e.id, f1.id, { version: 1, pieceExigeeId: proforma.id }, s.daf),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    const avecType = await engagements.modifier(e.id, { version: 1, typeDepenseId: type.id }, s.daf);
    expect(avecType).toMatchObject({ typeDepenseId: type.id, version: 2 });
    expect(avecType.completude.complet).toBe(false);

    // Un tiers de la DAF rattache : il devient acteur de la constitution.
    const daf2 = await compte(['DAF', 'CONTROLEUR_FINANCIER']);
    const rattache = await engagements.rattacherPiece(
      e.id,
      f1.id,
      { version: 2, pieceExigeeId: proforma.id },
      daf2,
    );
    expect(rattache.version).toBe(3);
    await expect(
      engagements.rattacherPiece(e.id, f1.id, { version: 3, pieceExigeeId: proforma.id }, s.daf),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      engagements.rattacherPiece(e.id, f2.id, { version: 2, pieceExigeeId: bon.id }, s.daf),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      engagements.rattacherPiece(
        e.id,
        '00000000-0000-4000-8000-000000000000',
        {
          version: 3,
          pieceExigeeId: bon.id,
        },
        s.daf,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const complet = await engagements.rattacherPiece(
      e.id,
      f2.id,
      { version: 3, pieceExigeeId: bon.id },
      s.daf,
    );
    expect(complet.completude.complet).toBe(true);
    expect(
      complet.historique.filter((h) => (h.details as { operation?: string } | null)?.operation),
    ).toHaveLength(2);

    await engagements.transmettre(e.id, { version: 4 }, s.daf);
    await expect(
      engagements.decider(e.id, { version: 5, decision: 'APPROUVE' }, daf2),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect((await engagements.decider(e.id, { version: 5, decision: 'APPROUVE' }, s.cf)).statut).toBe('VISE');

    // Hors brouillon ou rejet : rattachement refusé.
    await expect(
      engagements.rattacherPiece(e.id, f2.id, { version: 6, pieceExigeeId: null }, s.daf),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('changement de type : seules les pièces du nouveau type comptent', async () => {
    const s = await scenario();
    const { type, proforma, bon } = await typeFournitures(s.cf);
    const mission = await types.creer({ code: 'MISSION', libelle: 'Frais de mission' }, s.cf.id);
    await types.ajouterPiece(mission.id, { code: 'ORDRE_MISSION', libelle: 'Ordre de mission' }, s.cf.id);
    const e = await engagements.creer({ ...dossier, typeDepenseId: type.id }, s.daf);
    for (const pieceExigeeId of [proforma.id, bon.id]) {
      await engagements.ajouterPiece(
        e.id,
        { fichierId: (await fichier(e.id, s.daf.id)).id, pieceExigeeId },
        s.daf,
      );
    }
    await engagements.modifier(e.id, { version: 1, typeDepenseId: mission.id }, s.daf);
    await expect(engagements.transmettre(e.id, { version: 2 }, s.daf)).rejects.toThrow(/Ordre de mission/);
    const detail = await engagements.detail(e.id);
    expect(detail.completude.piecesExigees.map((p) => [p.code, p.fournie])).toEqual([
      ['ORDRE_MISSION', false],
    ]);
  });

  it('dossier sans type (antérieur à F-03) : transmis comme avant ; type exigé si la configuration le demande', async () => {
    const s = await scenario();
    const e = await engagements.creer(dossier, s.daf);
    await engagements.ajouterPiece(e.id, { fichierId: (await fichier(e.id, s.daf.id)).id }, s.daf);
    expect((await engagements.detail(e.id)).completude).toEqual({
      typeDepense: null,
      complet: true,
      piecesExigees: [],
    });

    const strict = services({ ENGAGEMENT_TYPE_OBLIGATOIRE: 'true' }).engagements;
    await expect(strict.transmettre(e.id, { version: 1 }, s.daf)).rejects.toThrow(/type de dépense/);
    expect((await engagements.transmettre(e.id, { version: 1 }, s.daf)).statut).toBe('SOUMIS_CONTROLE');
  });
});
