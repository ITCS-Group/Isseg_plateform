import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { CategorieNotification, PrismaClient, RegistreCourrier, TypeCibleDiffusion } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { lireConfigDiffusions } from '../../notifications/diffusions/diffusions.config';
import { DiffusionsService } from '../../notifications/diffusions/diffusions.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import type { RegleAccesFichier } from '../../storage/storage.types';
import { lireConfigCourrier } from '../courrier.config';
import { CourrierService } from '../courrier.service';
import { DiffusionActesService } from './diffusion-actes.service';

/**
 * Diffusion des actes de la DG (C-02) sur une vraie base : acte enregistré
 * (C-01) et diffusé par les diffusions ciblées (B-07), contrôles (registre,
 * annulation, scan), notifications COURRIER rattachées à l'acte, suivi par
 * acte, actes reçus et lecture des scans par les destinataires.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let courrier: CourrierService;
let actes: DiffusionActesService;
let regleScans: RegleAccesFichier;
let diffusions: DiffusionsService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], nom = 'N'): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

function actesService(env: Record<string, string> = {}) {
  return new DiffusionActesService(prisma as never, audit, diffusions, lireConfigCourrier(env));
}

/** Registres de numérotation, Secrétariat central, deux enseignants, une scolarité. */
async function scenario() {
  for (const [code, prefixe] of [
    ['COURRIER_ARRIVEE', 'ARR'],
    ['ACTES_DG', 'ACT'],
  ]) {
    await prisma.registreNumerotation.create({ data: { code, libelle: code, prefixe } });
  }
  const sc = await compte(['SECRETARIAT_CENTRAL']);
  const dg = await compte(['DIRECTEUR_GENERAL']);
  const ens1 = await compte(['ENSEIGNANT'], 'Bah');
  const ens2 = await compte(['ENSEIGNANT'], 'Camara');
  const scol = await compte(['SCOLARITE'], 'Diallo');
  return { sc, dg, ens1, ens2, scol };
}

async function acteAvecScan(sc: Compte, objet = 'Calendrier des examens') {
  const acte = await courrier.creer(
    { registre: RegistreCourrier.ACTE, rubrique: 'NOTE_SERVICE', objet, dateCourrier: '2026-12-01' },
    sc,
  );
  const fichier = await prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'note.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'b'.repeat(64),
      deposeParId: sc.id,
      entity: 'Courrier',
      entityId: acte.id,
    },
  });
  await courrier.ajouterPiece(acte.id, { fichierId: fichier.id }, sc);
  return { acte, fichier };
}

const auRole = (role: string) => ({ typeCible: TypeCibleDiffusion.ROLE, cible: role });

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  diffusions = new DiffusionsService(
    prisma as never,
    audit,
    notifications,
    new PerimetreService(prisma as never),
    lireConfigDiffusions({}),
  );
  const storage = {
    enregistrerRegleAcces: (_entity: string, regle: RegleAccesFichier) => {
      regleScans = regle;
    },
  } as unknown as StorageService;
  courrier = new CourrierService(
    prisma as never,
    audit,
    new NumerotationService(),
    storage,
    lireConfigCourrier({}),
  );
  courrier.onModuleInit();
  actes = actesService();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('DiffusionActesService — diffusion (C-02)', () => {
  it('notifications COURRIER rattachées à l’acte, accusé demandé, lien vers l’acte reçu ; audit', async () => {
    const s = await scenario();
    const { acte } = await acteAvecScan(s.sc);

    const d = await actes.diffuser(acte.id, auRole('ENSEIGNANT'), s.sc);

    expect(d).toMatchObject({
      typeCible: 'ROLE',
      cibleRef: 'ENSEIGNANT',
      requiertAccuse: true,
      titre: `${acte.numero} — Calendrier des examens`,
      message: 'Calendrier des examens',
      lien: `/actes-recus/${acte.id}`,
      emetteurId: s.sc.id,
      compteurs: { destinataires: 2, lues: 0, accusees: 0 },
    });
    const notes = await prisma.notification.findMany({ where: { diffusionId: d.id } });
    expect(notes.map((n) => n.destinataireId).sort()).toEqual([s.ens1.id, s.ens2.id].sort());
    expect(
      notes.every(
        (n) =>
          n.categorie === CategorieNotification.COURRIER &&
          n.requiertAccuse &&
          n.entity === 'Courrier' &&
          n.entityId === acte.id,
      ),
    ).toBe(true);
    expect(await prisma.diffusion.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      entity: 'Courrier',
      entityId: acte.id,
      categorie: 'COURRIER',
    });
    const journal = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'Courrier', entityId: acte.id, action: 'UPDATE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(journal.details).toMatchObject({ operation: 'diffusion', diffusionId: d.id, destinataires: 2 });
  });

  it('message d’accompagnement et titre tronqué à 200 caractères', async () => {
    const s = await scenario();
    const { acte } = await acteAvecScan(s.sc, 'O'.repeat(450));
    const d = await actes.diffuser(acte.id, { ...auRole('SCOLARITE'), message: 'Pour application.' }, s.sc);
    expect(d.titre).toHaveLength(200);
    expect(d.titre.endsWith('…')).toBe(true);
    expect(d.message).toBe('Pour application.');
  });

  it('refus : pas un acte (422), sans scan (422, sauf configuration), acte inconnu (404), cible vide (422)', async () => {
    const s = await scenario();
    const arrivee = await courrier.creer(
      { registre: RegistreCourrier.ARRIVEE, rubrique: 'AUTRE', objet: 'Lettre', correspondant: 'MESRSI' },
      s.sc,
    );
    await expect(actes.diffuser(arrivee.id, auRole('ENSEIGNANT'), s.sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const sansScan = await courrier.creer(
      { registre: RegistreCourrier.ACTE, rubrique: 'CIRCULAIRE', objet: 'Rentrée' },
      s.sc,
    );
    await expect(actes.diffuser(sansScan.id, auRole('ENSEIGNANT'), s.sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(
      actes.diffuser('00000000-0000-4000-8000-000000000000', auRole('ENSEIGNANT'), s.sc),
    ).rejects.toBeInstanceOf(NotFoundException);
    const { acte } = await acteAvecScan(s.sc);
    await prisma.role.create({ data: { nomRole: 'DAF' } });
    await expect(actes.diffuser(acte.id, auRole('DAF'), s.sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(await prisma.diffusion.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { entity: 'Diffusion' } })).toBe(0);

    const sansScanAutorise = actesService({ COURRIER_DIFFUSION_PIECE_OBLIGATOIRE: 'false' });
    await expect(sansScanAutorise.diffuser(sansScan.id, auRole('ENSEIGNANT'), s.sc)).resolves.toMatchObject({
      compteurs: { destinataires: 2 },
    });
  });

  it('acte annulé : plus aucune diffusion (409), les destinataires le voient annulé', async () => {
    const s = await scenario();
    const { acte } = await acteAvecScan(s.sc);
    await actes.diffuser(acte.id, auRole('ENSEIGNANT'), s.sc);
    const version = (await courrier.detail(acte.id)).version;
    await courrier.annuler(acte.id, { version, motif: 'Remplacée par une nouvelle note' }, s.sc);

    await expect(actes.diffuser(acte.id, auRole('SCOLARITE'), s.sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect((await actes.acteRecu(acte.id, s.ens1)).acte.statut).toBe('ANNULE');
  });
});

describe('DiffusionActesService — suivi et actes reçus (C-02)', () => {
  it('suivi par acte : diffusions, compteurs, tableau des accusés journalisé', async () => {
    const s = await scenario();
    const { acte } = await acteAvecScan(s.sc);
    const autre = await acteAvecScan(s.sc, 'Autre note');
    const d1 = await actes.diffuser(acte.id, auRole('ENSEIGNANT'), s.sc);
    const d2 = await actes.diffuser(acte.id, auRole('SCOLARITE'), s.sc);
    await actes.diffuser(autre.acte.id, auRole('ENSEIGNANT'), s.sc);

    const n1 = await prisma.notification.findFirstOrThrow({
      where: { diffusionId: d1.id, destinataireId: s.ens1.id },
    });
    await notifications.acknowledge(n1.id, s.ens1.id);

    const liste = await actes.lister(acte.id, PAGE);
    expect(liste.meta.total).toBe(2);
    expect(liste.data.find((d) => d.id === d1.id)?.compteurs).toEqual({
      destinataires: 2,
      lues: 1,
      accusees: 1,
    });
    expect(liste.data.map((d) => d.id).sort()).toEqual([d1.id, d2.id].sort());

    const tableau = await actes.accuses(acte.id, d1.id, { ...PAGE, statut: 'NON_ACCUSE' }, s.dg);
    expect(tableau.data.map((l) => l.destinataireId)).toEqual([s.ens2.id]);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'Diffusion', entityId: d1.id, action: 'READ', utilisateurId: s.dg.id },
      }),
    ).toBe(1);
    // Une diffusion d'un autre acte ne se lit pas par celui-ci.
    await expect(actes.accuses(autre.acte.id, d1.id, PAGE, s.dg)).rejects.toBeInstanceOf(NotFoundException);
    await expect(actes.lister('00000000-0000-4000-8000-000000000000', PAGE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('actes reçus : une ligne par réception, détail avec scans, 404 pour un non-destinataire', async () => {
    const s = await scenario();
    const { acte, fichier } = await acteAvecScan(s.sc);
    const multi = await compte(['ENSEIGNANT', 'SCOLARITE'], 'Fofana');
    await actes.diffuser(acte.id, auRole('ENSEIGNANT'), s.sc);
    await actes.diffuser(acte.id, auRole('SCOLARITE'), s.sc);

    const recus = await actes.actesRecus(PAGE, multi);
    expect(recus.meta.total).toBe(2);
    expect(recus.data[0].acte).toEqual({
      id: acte.id,
      registre: 'ACTE',
      numero: acte.numero,
      rubrique: 'NOTE_SERVICE',
      objet: 'Calendrier des examens',
      dateCourrier: '2026-12-01',
      statut: 'ENREGISTRE',
    });
    expect(recus.data[0]).not.toHaveProperty('acte.observations');

    const detail = await actes.acteRecu(acte.id, multi);
    expect(detail.pieces).toEqual([
      expect.objectContaining({ fichierId: fichier.id, nomOriginal: 'note.pdf' }),
    ]);
    expect(detail.receptions).toHaveLength(2);
    expect((await actes.actesRecus(PAGE, s.ens1)).meta.total).toBe(1);
    expect((await actes.actesRecus(PAGE, s.dg)).meta.total).toBe(0);
    await expect(actes.acteRecu(acte.id, s.dg)).rejects.toBeInstanceOf(NotFoundException);
    // Une notification ordinaire rattachée au courrier n'ouvre pas l'acte.
    await notifications.notifier(
      prisma as never,
      {
        destinataireIds: [s.dg.id],
        categorie: CategorieNotification.COURRIER,
        titre: 't',
        message: 'm',
        entity: 'Courrier',
        entityId: acte.id,
      },
      s.sc.id,
    );
    await expect(actes.acteRecu(acte.id, s.dg)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('scans : lisibles par les destinataires et les lecteurs du registre, pas par les autres', async () => {
    const s = await scenario();
    const { acte, fichier } = await acteAvecScan(s.sc);
    await actes.diffuser(acte.id, auRole('ENSEIGNANT'), s.sc);
    const vu = { id: fichier.id, deposeParId: s.sc.id, entity: 'Courrier', entityId: acte.id };
    const qui = (c: Compte) => ({ id: c.id, roles: c.roles }) as unknown as AuthenticatedUser;

    expect(await regleScans(qui(s.ens1), vu)).toBe(true);
    expect(await regleScans(qui(s.dg), vu)).toBe(true);
    expect(await regleScans(qui(s.scol), vu)).toBe(false);
    expect(await regleScans(qui(s.ens1), { ...vu, entityId: '00000000-0000-4000-8000-000000000000' })).toBe(
      false,
    );
  });
});
