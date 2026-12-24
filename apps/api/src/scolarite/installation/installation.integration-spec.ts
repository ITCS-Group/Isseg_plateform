import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, PrismaClient, StatutInstallation } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { lireConfigDiffusions } from '../../notifications/diffusions/diffusions.config';
import { DiffusionsService } from '../../notifications/diffusions/diffusions.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigInstallation } from './installation.config';
import { InstallationService } from './installation.service';

/**
 * Installation en section et écarts d'effectifs (S-04) sur une vraie base :
 * fiche d'installation par le chef de section dans son périmètre (B-03),
 * contrôles (année active, inscription active, doublon), annulation et
 * réinstallation, contraintes CHECK, liste nominative, écarts par classe,
 * alerte par diffusion ciblée (B-07).
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let perimetres: PerimetreService;
let diffusions: DiffusionsService;
let service: InstallationService;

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

async function fiche(userId: string) {
  return prisma.personnel.create({
    data: { userId, matricule: uid('MAT'), poste: 'Poste', dateEmbauche: new Date(Date.UTC(2020, 0, 1)) },
  });
}

function installation(env: Record<string, string> = {}) {
  return new InstallationService(prisma as never, audit, perimetres, diffusions, lireConfigInstallation(env));
}

/**
 * Département D : section S1 (filière F1, classes C1 et C1b), section S2
 * (filière F2, classe C2), filière F3 sans section (classe C3) ; département
 * D2 (filière F4, classe C4). Inscrits de l'année active : e1, e2, e3 (C1),
 * e4 (C1b), e5, e6 (C2), e7 (C3), e8 (C4) ; hors champ : e9 (C1, année
 * passée), e10 (C1, inscription inactive).
 */
async function scenario() {
  const scol = await compte(['SCOLARITE'], 'Scolarite');
  const scol2 = await compte(['SCOLARITE'], 'Scolarite2');
  const chefDep = await compte(['CHEF_DEPARTEMENT']);
  const chefSec1 = await compte(['CHEF_SECTION']);
  const chefSec2 = await compte(['CHEF_SECTION']);
  const ficheDep = await fiche(chefDep.id);
  const ficheSec1 = await fiche(chefSec1.id);
  const ficheSec2 = await fiche(chefSec2.id);

  const d = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Dép', description: 'd', directeurId: ficheDep.id },
  });
  const d2 = await prisma.departement.create({ data: { code: uid('D'), nom: 'Dép 2', description: 'd' } });
  const s1 = await prisma.sectionAcademique.create({
    data: { code: uid('S'), libelle: 'Psychologie', departementId: d.id, chefSectionId: ficheSec1.id },
  });
  const s2 = await prisma.sectionAcademique.create({
    data: { code: uid('S'), libelle: 'Didactique', departementId: d.id, chefSectionId: ficheSec2.id },
  });
  const f1 = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'F1', departementId: d.id, sectionId: s1.id },
  });
  const f2 = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'F2', departementId: d.id, sectionId: s2.id },
  });
  const f3 = await prisma.filiere.create({ data: { code: uid('F'), nom: 'F3', departementId: d.id } });
  const f4 = await prisma.filiere.create({ data: { code: uid('F'), nom: 'F4', departementId: d2.id } });
  const classe = (code: string, filiereId: string) =>
    prisma.classe.create({
      data: { codeClasse: `${code}-${uid('')}`, libelle: code, niveau: 'L1', filiereId },
    });
  const c1 = await classe('C1', f1.id);
  const c1b = await classe('C1B', f1.id);
  const c2 = await classe('C2', f2.id);
  const c3 = await classe('C3', f3.id);
  const c4 = await classe('C4', f4.id);
  const annee = (estActive: boolean, an: number) =>
    prisma.anneeUniversitaire.create({
      data: {
        libelle: `${an}-${an + 1}-${uid('')}`,
        dateDebut: new Date(Date.UTC(an, 8, 1)),
        dateFin: new Date(Date.UTC(an + 1, 5, 1)),
        estActive,
      },
    });
  const active = await annee(true, 2026);
  const passee = await annee(false, 2025);

  async function inscrit(nom: string, classeId: string, anneeId = active.id, estActive = true) {
    const c = await compte(['ETUDIANT'], nom);
    const e = await prisma.etudiant.create({
      data: { userId: c.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)), matriculeUnique: uid('MAT-E') },
    });
    return prisma.inscription.create({ data: { etudiantId: e.id, classeId, anneeId, estActive } });
  }
  const e1 = await inscrit('Bah', c1.id);
  const e2 = await inscrit('Barry', c1.id);
  const e3 = await inscrit('Camara', c1.id);
  const e4 = await inscrit('Conde', c1b.id);
  const e5 = await inscrit('Diallo', c2.id);
  const e6 = await inscrit('Fofana', c2.id);
  const e7 = await inscrit('Haba', c3.id);
  const e8 = await inscrit('Keita', c4.id);
  const e9 = await inscrit('Sow', c1.id, passee.id);
  const e10 = await inscrit('Toure', c1.id, active.id, false);

  return {
    scol,
    scol2,
    chefDep,
    chefSec1,
    chefSec2,
    d,
    s1,
    s2,
    c1,
    c1b,
    c2,
    c3,
    c4,
    active,
    passee,
    e1,
    e2,
    e3,
    e4,
    e5,
    e6,
    e7,
    e8,
    e9,
    e10,
  };
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  perimetres = new PerimetreService(prisma as never);
  diffusions = new DiffusionsService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    perimetres,
    lireConfigDiffusions({}),
  );
  service = installation();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('InstallationService — fiche d’installation (S-04)', () => {
  it('le chef de section installe un inscrit de sa section ; audit ; doublon refusé', async () => {
    const s = await scenario();
    const inst = await service.etablir({ inscriptionId: s.e1.id, observations: 'Reçu présenté' }, s.chefSec1);
    expect(inst).toMatchObject({
      inscriptionId: s.e1.id,
      dateInstallation: new Date().toISOString().slice(0, 10),
      observations: 'Reçu présenté',
      statut: 'INSTALLE',
      etablieParId: s.chefSec1.id,
      version: 1,
    });
    const journal = await prisma.auditLog.findMany({
      where: { entity: 'InstallationEtudiant', entityId: inst.id },
    });
    expect(journal).toEqual([
      expect.objectContaining({
        action: 'CREATE',
        utilisateurId: s.chefSec1.id,
        details: expect.objectContaining({ operation: 'installation', inscriptionId: s.e1.id }),
      }),
    ]);
    await expect(service.etablir({ inscriptionId: s.e1.id }, s.chefSec1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refus : hors section (403), filière sans section (403), année passée (422), inactive (409), date future (400)', async () => {
    const s = await scenario();
    await expect(service.etablir({ inscriptionId: s.e5.id }, s.chefSec1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.etablir({ inscriptionId: s.e7.id }, s.chefSec1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.etablir({ inscriptionId: s.e9.id }, s.chefSec1)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(service.etablir({ inscriptionId: s.e10.id }, s.chefSec1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      service.etablir({ inscriptionId: s.e1.id, dateInstallation: '2099-01-01' }, s.chefSec1),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.etablir({ inscriptionId: '00000000-0000-4000-8000-000000000000' }, s.chefSec1),
    ).rejects.toBeInstanceOf(NotFoundException);
    // Un chef de section sans fiche active n'a aucune section.
    await prisma.personnel.update({ where: { userId: s.chefSec2.id }, data: { actif: false } });
    await expect(service.etablir({ inscriptionId: s.e5.id }, s.chefSec2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(await prisma.installationEtudiant.count()).toBe(0);

    // Rôle de saisie configuré sans périmètre : partout, filière sans section comprise.
    const parScolarite = installation({ INSTALLATION_ROLES_SAISIE: 'SCOLARITE' });
    await expect(parScolarite.etablir({ inscriptionId: s.e7.id }, s.scol)).resolves.toMatchObject({
      statut: 'INSTALLE',
    });
  });

  it('annulation motivée puis réinstallation ; verrou optimiste ; CHECK en base', async () => {
    const s = await scenario();
    const inst = await service.etablir(
      { inscriptionId: s.e1.id, dateInstallation: '2026-12-01' },
      s.chefSec1,
    );

    await expect(service.annuler(inst.id, { version: 2, motif: 'm' }, s.chefSec1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.annuler(inst.id, { version: 1, motif: 'm' }, s.chefSec2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const annulee = await service.annuler(inst.id, { version: 1, motif: 'Mauvais étudiant' }, s.chefSec1);
    expect(annulee).toMatchObject({ statut: 'ANNULEE', motifAnnulation: 'Mauvais étudiant', version: 2 });
    await expect(service.annuler(inst.id, { version: 2, motif: 'm' }, s.chefSec1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const nonInstalles = await service.lister({ ...PAGE, statut: 'NON_INSTALLE' }, s.chefSec1);
    expect(nonInstalles.data.map((l) => l.inscriptionId)).toContain(s.e1.id);

    const reinstallee = await service.etablir({ inscriptionId: s.e1.id }, s.chefSec1);
    expect(reinstallee).toMatchObject({ id: inst.id, statut: 'INSTALLE', motifAnnulation: null, version: 3 });
    const derniere = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'InstallationEtudiant', entityId: inst.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(derniere.details).toMatchObject({ operation: 'reinstallation' });

    await expect(
      prisma.installationEtudiant.update({
        where: { id: inst.id },
        data: { statut: StatutInstallation.ANNULEE },
      }),
    ).rejects.toThrow();
  });
});

describe('InstallationService — consultation et écarts (S-04)', () => {
  it('liste nominative selon le périmètre, filtres et recherche', async () => {
    const s = await scenario();
    await service.etablir({ inscriptionId: s.e1.id }, s.chefSec1);

    const section1 = await service.lister(PAGE, s.chefSec1);
    expect(section1.data.map((l) => l.nom)).toEqual(['Bah', 'Barry', 'Camara', 'Conde']);
    expect(section1.data[0]).toMatchObject({
      inscriptionId: s.e1.id,
      classe: { id: s.c1.id },
      installation: expect.objectContaining({ statut: 'INSTALLE' }),
    });
    expect(section1.data[1].installation).toBeNull();
    expect((await service.lister({ ...PAGE, statut: 'INSTALLE' }, s.chefSec1)).meta.total).toBe(1);
    expect((await service.lister({ ...PAGE, statut: 'NON_INSTALLE' }, s.chefSec1)).meta.total).toBe(3);
    expect((await service.lister({ ...PAGE, q: 'cond' }, s.chefSec1)).data.map((l) => l.nom)).toEqual([
      'Conde',
    ]);
    expect((await service.lister({ ...PAGE, classeId: s.c1b.id }, s.chefSec1)).meta.total).toBe(1);

    expect((await service.lister(PAGE, s.chefDep)).meta.total).toBe(7);
    expect((await service.lister(PAGE, s.scol)).meta.total).toBe(8);
    expect((await service.lister({ ...PAGE, anneeId: s.passee.id }, s.scol)).meta.total).toBe(1);
    expect((await service.lister({ ...PAGE, sectionId: s.s2.id }, s.chefSec1)).meta.total).toBe(0);
  });

  it('écarts par classe : périmètre, filtres, totaux, pagination, autre année', async () => {
    const s = await scenario();
    for (const e of [s.e1, s.e2]) await service.etablir({ inscriptionId: e.id }, s.chefSec1);
    await service.etablir({ inscriptionId: s.e5.id }, s.chefSec2);

    const tout = await service.ecarts(PAGE, s.scol);
    expect(tout.annee).toEqual({ id: s.active.id, libelle: s.active.libelle });
    expect(tout.totaux).toEqual({ inscrits: 8, installes: 3, ecart: 5 });
    const parClasse = new Map(tout.data.map((l) => [l.classe.id, l]));
    expect(parClasse.get(s.c1.id)).toMatchObject({
      inscrits: 3,
      installes: 2,
      ecart: 1,
      section: { id: s.s1.id, libelle: 'Psychologie' },
    });
    expect(parClasse.get(s.c3.id)).toMatchObject({ inscrits: 1, installes: 0, ecart: 1, section: null });
    expect(tout.meta.total).toBe(5);

    const section1 = await service.ecarts(PAGE, s.chefSec1);
    expect(section1.totaux).toEqual({ inscrits: 4, installes: 2, ecart: 2 });
    expect(section1.data.map((l) => l.classe.id).sort()).toEqual([s.c1.id, s.c1b.id].sort());

    const departement = await service.ecarts({ ...PAGE, departementId: s.d.id }, s.scol);
    expect(departement.totaux).toEqual({ inscrits: 7, installes: 3, ecart: 4 });
    const page2 = await service.ecarts({ page: 2, limit: 3, departementId: s.d.id }, s.scol);
    expect(page2.data).toHaveLength(1);
    expect(page2.meta).toEqual({ total: 4, page: 2, limit: 3, totalPages: 2 });
    expect((await service.ecarts({ ...PAGE, sectionId: s.s2.id }, s.chefDep)).totaux).toEqual({
      inscrits: 2,
      installes: 1,
      ecart: 1,
    });

    const passee = await service.ecarts({ ...PAGE, anneeId: s.passee.id }, s.scol);
    expect(passee.totaux).toEqual({ inscrits: 1, installes: 0, ecart: 1 });

    // Une installation annulée ne compte plus.
    const inst = (await service.lister({ ...PAGE, statut: 'INSTALLE', classeId: s.c2.id }, s.scol)).data[0]
      .installation!;
    await service.annuler(inst.id, { version: inst.version, motif: 'Erreur' }, s.chefSec2);
    expect((await service.ecarts(PAGE, s.scol)).totaux).toEqual({ inscrits: 8, installes: 2, ecart: 6 });
  });

  it('aucune année active : 422', async () => {
    const s = await scenario();
    await prisma.anneeUniversitaire.update({ where: { id: s.active.id }, data: { estActive: false } });
    await expect(service.ecarts(PAGE, s.scol)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe('InstallationService — alerte d’écart (S-04)', () => {
  it('le chef de section signale l’écart de sa section à la Scolarité (diffusion avec accusé)', async () => {
    const s = await scenario();
    await service.etablir({ inscriptionId: s.e1.id }, s.chefSec1);

    const alerte = await service.alerter(
      { sectionId: s.s1.id, message: 'Relance faite en amphi.' },
      s.chefSec1,
    );
    expect(alerte).toMatchObject({ inscrits: 4, installes: 1, ecart: 3 });
    expect(alerte.diffusions).toHaveLength(1);
    expect(alerte.diffusions[0]).toMatchObject({
      typeCible: 'ROLE',
      cibleRef: 'SCOLARITE',
      requiertAccuse: true,
      titre: 'Écart d’installation — Psychologie',
      lien: `/installations?sectionId=${s.s1.id}&statut=NON_INSTALLE`,
      compteurs: { destinataires: 2, lues: 0, accusees: 0 },
    });
    expect(alerte.diffusions[0].message).toContain('4 inscrits, 1 installés, 3 non installés.');
    expect(alerte.diffusions[0].message).toContain('Relance faite en amphi.');
    const notes = await prisma.notification.findMany({ where: { diffusionId: alerte.diffusions[0].id } });
    expect(notes.map((n) => n.destinataireId).sort()).toEqual([s.scol.id, s.scol2.id].sort());
    expect(
      notes.every((n) => n.categorie === CategorieNotification.INSCRIPTION && n.entityId === s.s1.id),
    ).toBe(true);
  });

  it('refus : section d’un autre chef (403), inconnue (404), sans écart (422)', async () => {
    const s = await scenario();
    await expect(service.alerter({ sectionId: s.s2.id }, s.chefSec1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.alerter({ sectionId: '00000000-0000-4000-8000-000000000000' }, s.chefSec1),
    ).rejects.toBeInstanceOf(NotFoundException);
    for (const e of [s.e5, s.e6]) await service.etablir({ inscriptionId: e.id }, s.chefSec2);
    await expect(service.alerter({ sectionId: s.s2.id }, s.chefSec2)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    // Le chef de département signale pour une section de son département.
    await expect(service.alerter({ sectionId: s.s1.id }, s.chefDep)).resolves.toMatchObject({
      inscrits: 4,
      installes: 0,
      ecart: 4,
    });
    expect(await prisma.diffusion.count()).toBe(1);
  });
});
