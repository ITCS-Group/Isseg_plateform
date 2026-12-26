import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, PrismaClient, PublicDiffusion, TypeCibleDiffusion } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../notifications.service';
import { lireConfigDiffusions } from './diffusions.config';
import { DiffusionsService } from './diffusions.service';
import type { EmettreDiffusionDto } from './dto/diffusions.dto';

/**
 * Diffusions ciblées (B-07) sur une vraie base : résolution des destinataires
 * (rôle, département, section, selon le public), exclusions (émetteur,
 * comptes et fiches inactifs, autres années, inscriptions inactives),
 * habilitations par périmètre (B-03), notifications rattachées, compteurs,
 * tableau des accusés, audit et atomicité.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let notifications: NotificationsService;
let diffusions: DiffusionsService;
let perimetres: PerimetreService;
let audit: AuditService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], nom = 'N', estActif = true): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x', estActif },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function fiche(userId: string, departementId?: string, actif = true) {
  return prisma.personnel.create({
    data: {
      userId,
      matricule: uid('MAT'),
      poste: 'Poste',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
      departementId,
      actif,
    },
  });
}

/**
 * Département D (directeur chefDep, agent rattaché, fiche inactive, compte
 * inactif), sa section S (chef chefSec), une filière directe F1 et une
 * filière F2 de la section ; un second département D2. Étudiants : e1 (F1) et
 * e2 (F2) inscrits cette année ; e3 (F2, année passée), e4 (F2, inscription
 * inactive) et e5 (D2) hors cible.
 */
async function scenario() {
  const admin = await compte(['ADMIN'], 'Admin');
  const chefDep = await compte(['CHEF_DEPARTEMENT', 'ENSEIGNANT'], 'Bah');
  const chefSec = await compte(['CHEF_SECTION'], 'Camara');
  const agent = await compte(['ENSEIGNANT'], 'Diallo');
  const ficheInactive = await compte(['ENSEIGNANT'], 'Keita');
  const compteInactif = await compte(['ENSEIGNANT'], 'Sow', false);

  const ficheChefDep = await fiche(chefDep.id);
  const ficheChefSec = await fiche(chefSec.id);
  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Sciences humaines', description: 'd', directeurId: ficheChefDep.id },
  });
  const autreDepartement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Langues', description: 'd' },
  });
  await fiche(agent.id, departement.id);
  await fiche(ficheInactive.id, departement.id, false);
  await fiche(compteInactif.id, departement.id);

  const section = await prisma.sectionAcademique.create({
    data: {
      code: uid('S'),
      libelle: 'Psychologie',
      departementId: departement.id,
      chefSectionId: ficheChefSec.id,
    },
  });
  const f1 = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'F1', departementId: departement.id },
  });
  const f2 = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'F2', departementId: departement.id, sectionId: section.id },
  });
  const f3 = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'F3', departementId: autreDepartement.id },
  });
  const classe = (filiereId: string) =>
    prisma.classe.create({ data: { codeClasse: uid('C'), libelle: 'L1', niveau: 'L1', filiereId } });
  const [c1, c2, c3] = await Promise.all([classe(f1.id), classe(f2.id), classe(f3.id)]);

  const annee = (estActive: boolean, an: number) =>
    prisma.anneeUniversitaire.create({
      data: {
        libelle: uid('AU'),
        dateDebut: new Date(Date.UTC(an, 8, 1)),
        dateFin: new Date(Date.UTC(an + 1, 5, 1)),
        estActive,
      },
    });
  const active = await annee(true, 2026);
  const passee = await annee(false, 2025);

  async function etudiant(nom: string, classeId: string, anneeId: string, estActive = true) {
    const c = await compte(['ETUDIANT'], nom);
    const e = await prisma.etudiant.create({
      data: { userId: c.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
    });
    await prisma.inscription.create({ data: { etudiantId: e.id, classeId, anneeId, estActive } });
    return c;
  }
  const e1 = await etudiant('Barry', c1.id, active.id);
  const e2 = await etudiant('Conde', c2.id, active.id);
  const e3 = await etudiant('Fofana', c2.id, passee.id);
  const e4 = await etudiant('Guilavogui', c2.id, active.id, false);
  const e5 = await etudiant('Haba', c3.id, active.id);

  return {
    admin,
    chefDep,
    chefSec,
    agent,
    ficheInactive,
    compteInactif,
    departement,
    autreDepartement,
    section,
    e1,
    e2,
    e3,
    e4,
    e5,
  };
}

function annonce(typeCible: TypeCibleDiffusion, cible: string, publicCible?: PublicDiffusion) {
  return {
    typeCible,
    cible,
    publicCible,
    titre: 'Conseil',
    message: 'Réunion jeudi.',
  } as EmettreDiffusionDto;
}

async function destinataires(diffusionId: string): Promise<string[]> {
  const lignes = await prisma.notification.findMany({
    where: { diffusionId },
    select: { destinataireId: true },
  });
  return lignes.map((l) => l.destinataireId).sort();
}

const tries = (...comptes: Compte[]) => comptes.map((c) => c.id).sort();

function service(env: Record<string, string> = {}) {
  return new DiffusionsService(prisma as never, audit, notifications, perimetres, lireConfigDiffusions(env));
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  perimetres = new PerimetreService(prisma as never);
  notifications = new NotificationsService(prisma as never, audit);
  diffusions = service();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('DiffusionsService — destinataires (B-07)', () => {
  it('rôle : comptes actifs portant le rôle, émetteur exclu ; notifications ANNONCE rattachées et auditées', async () => {
    const s = await scenario();
    const emetteur = await compte(['ADMIN', 'ENSEIGNANT']);

    const d = await diffusions.emettre(annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT'), emetteur);

    expect(d).toMatchObject({
      typeCible: 'ROLE',
      cibleRef: 'ENSEIGNANT',
      cibleLibelle: 'ENSEIGNANT',
      publicCible: null,
      requiertAccuse: true,
      emetteurId: emetteur.id,
      compteurs: { destinataires: 3, lues: 0, accusees: 0 },
    });
    expect(d).not.toHaveProperty('nombreDestinataires');
    // Le rôle seul compte : une fiche du personnel inactive n'exclut pas le compte.
    expect(await destinataires(d.id)).toEqual(tries(s.chefDep, s.agent, s.ficheInactive));

    const notes = await prisma.notification.findMany({ where: { diffusionId: d.id } });
    expect(notes.every((n) => n.categorie === CategorieNotification.ANNONCE && n.requiertAccuse)).toBe(true);
    const journal = await prisma.auditLog.findMany({ where: { entity: 'Diffusion', entityId: d.id } });
    expect(journal).toEqual([
      expect.objectContaining({
        action: 'CREATE',
        utilisateurId: emetteur.id,
        details: expect.objectContaining({ typeCible: 'ROLE', nombreDestinataires: 3 }),
      }),
    ]);
    const auditNotes = await prisma.auditLog.count({
      where: { entity: 'Notification', entityId: { in: notes.map((n) => n.id) } },
    });
    expect(auditNotes).toBe(3);
  });

  it('département : personnel (directeur et fiches actives), étudiants de l’année active, ou les deux', async () => {
    const s = await scenario();
    const dep = s.departement.id;

    const personnel = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, dep, PublicDiffusion.PERSONNEL),
      s.admin,
    );
    expect(personnel.cibleLibelle).toBe('Sciences humaines');
    expect(await destinataires(personnel.id)).toEqual(tries(s.chefDep, s.agent));

    const etudiants = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, dep, PublicDiffusion.ETUDIANTS),
      s.admin,
    );
    expect(await destinataires(etudiants.id)).toEqual(tries(s.e1, s.e2));

    const tous = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, dep, PublicDiffusion.TOUS),
      s.admin,
    );
    expect(await destinataires(tous.id)).toEqual(tries(s.chefDep, s.agent, s.e1, s.e2));
  });

  it('section : son chef, ses étudiants de l’année active ; section fermée refusée', async () => {
    const s = await scenario();
    const sec = s.section.id;

    const personnel = await diffusions.emettre(
      annonce(TypeCibleDiffusion.SECTION, sec, PublicDiffusion.PERSONNEL),
      s.admin,
    );
    expect(personnel.cibleLibelle).toBe('Psychologie');
    expect(await destinataires(personnel.id)).toEqual(tries(s.chefSec));
    const tous = await diffusions.emettre(
      annonce(TypeCibleDiffusion.SECTION, sec, PublicDiffusion.TOUS),
      s.admin,
    );
    expect(await destinataires(tous.id)).toEqual(tries(s.chefSec, s.e2));

    await prisma.sectionAcademique.update({ where: { id: sec }, data: { actif: false } });
    await expect(
      diffusions.emettre(annonce(TypeCibleDiffusion.SECTION, sec, PublicDiffusion.TOUS), s.admin),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('cibles invalides : 400 (public absent ou superflu), 404 (inconnue), 422 (aucun destinataire)', async () => {
    const s = await scenario();
    const refus = (dto: EmettreDiffusionDto) => diffusions.emettre(dto, s.admin);

    await expect(refus(annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      refus(annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT', PublicDiffusion.TOUS)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      refus(annonce(TypeCibleDiffusion.SECTION, 'pas-un-uuid', PublicDiffusion.TOUS)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      refus({ ...annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT'), lien: 'https://x.org' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(refus(annonce(TypeCibleDiffusion.ROLE, 'INCONNU'))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      refus(
        annonce(TypeCibleDiffusion.DEPARTEMENT, '00000000-0000-4000-8000-000000000000', PublicDiffusion.TOUS),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    await prisma.role.create({ data: { nomRole: 'DAF' } });
    await expect(refus(annonce(TypeCibleDiffusion.ROLE, 'DAF'))).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    // Seul titulaire du rôle, l'émetteur n'a personne à qui diffuser.
    await expect(refus(annonce(TypeCibleDiffusion.ROLE, 'ADMIN'))).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(
      refus(annonce(TypeCibleDiffusion.DEPARTEMENT, s.autreDepartement.id, PublicDiffusion.PERSONNEL)),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.diffusion.count()).toBe(0);
  });

  it('plafond configurable : 422 au-delà, rien n’est écrit', async () => {
    const s = await scenario();
    const plafonne = service({ DIFFUSION_DESTINATAIRES_MAX: '2' });
    await expect(
      plafonne.emettre(annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT'), s.admin),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.diffusion.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('atomicité : une notification invalide annule la diffusion entière', async () => {
    const s = await scenario();
    await expect(
      diffusions.diffuser(
        prisma as never,
        {
          cible: { type: TypeCibleDiffusion.ROLE, ref: 'ENSEIGNANT' },
          categorie: CategorieNotification.ANNONCE,
          titre: 'T',
          message: 'M',
          lien: 'https://externe.org',
          requiertAccuse: false,
        },
        s.admin.id,
      ),
    ).rejects.toThrow();
    expect(await prisma.diffusion.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe('DiffusionsService — habilitations (B-07)', () => {
  it('chef de département : son département seulement, jamais un rôle', async () => {
    const s = await scenario();
    const d = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id, PublicDiffusion.TOUS),
      s.chefDep,
    );
    // L'émetteur, directeur du département, ne se notifie pas lui-même.
    expect(await destinataires(d.id)).toEqual(tries(s.agent, s.e1, s.e2));
    // Les sections du département font partie de son périmètre.
    await expect(
      diffusions.emettre(
        annonce(TypeCibleDiffusion.SECTION, s.section.id, PublicDiffusion.ETUDIANTS),
        s.chefDep,
      ),
    ).resolves.toMatchObject({ compteurs: { destinataires: 1 } });

    await expect(
      diffusions.emettre(
        annonce(TypeCibleDiffusion.DEPARTEMENT, s.autreDepartement.id, PublicDiffusion.TOUS),
        s.chefDep,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      diffusions.emettre(annonce(TypeCibleDiffusion.ROLE, 'ETUDIANT'), s.chefDep),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('chef de section : sa section seulement, pas son département', async () => {
    const s = await scenario();
    await expect(
      diffusions.emettre(
        annonce(TypeCibleDiffusion.SECTION, s.section.id, PublicDiffusion.ETUDIANTS),
        s.chefSec,
      ),
    ).resolves.toMatchObject({ cibleRef: s.section.id });
    await expect(
      diffusions.emettre(
        annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id, PublicDiffusion.ETUDIANTS),
        s.chefSec,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rôle émetteur configurable : la surcharge ouvre un rôle et ferme les autres', async () => {
    const s = await scenario();
    const daf = await compte(['DAF']);
    const configure = service({ DIFFUSION_ROLES_EMETTEURS: 'DAF' });
    await expect(
      configure.emettre(annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT'), daf),
    ).resolves.toMatchObject({
      compteurs: { destinataires: 3 },
    });
    expect(configure.rolesEmetteurs()).toEqual(['DAF']);
    // ADMIN n'est plus émetteur : sans rôle à périmètre, son périmètre est vide.
    await expect(
      configure.emettre(
        annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id, PublicDiffusion.TOUS),
        s.admin,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('DiffusionsService — cibles proposées (B-07)', () => {
  const refs = async (typeCible: TypeCibleDiffusion, user: Compte) =>
    (await diffusions.cibles({ ...PAGE, typeCible }, user)).data.map((c) => c.ref);

  it('rôle émetteur : tous les rôles et départements, sections ouvertes avec leur département', async () => {
    const s = await scenario();
    const secretariat = await compte(['SECRETARIAT_CENTRAL']);
    await prisma.sectionAcademique.create({
      data: { code: uid('S'), libelle: 'Fermée', departementId: s.departement.id, actif: false },
    });
    expect(await refs(TypeCibleDiffusion.ROLE, secretariat)).toEqual(
      expect.arrayContaining(['ENSEIGNANT', 'ETUDIANT']),
    );
    expect(await refs(TypeCibleDiffusion.DEPARTEMENT, secretariat)).toEqual([
      s.autreDepartement.id,
      s.departement.id,
    ]);
    const sections = await diffusions.cibles(
      { ...PAGE, typeCible: TypeCibleDiffusion.SECTION },
      secretariat,
    );
    expect(sections).toEqual({
      data: [{ ref: s.section.id, libelle: 'Psychologie', departement: 'Sciences humaines' }],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });
  });

  it('rôle à périmètre : ses départements et sections seulement, aucun rôle', async () => {
    const s = await scenario();
    await prisma.sectionAcademique.create({
      data: { code: uid('S'), libelle: 'Autre', departementId: s.autreDepartement.id },
    });
    expect(await refs(TypeCibleDiffusion.ROLE, s.chefDep)).toEqual([]);
    expect(await refs(TypeCibleDiffusion.DEPARTEMENT, s.chefDep)).toEqual([s.departement.id]);
    expect(await refs(TypeCibleDiffusion.SECTION, s.chefDep)).toEqual([s.section.id]);
    expect(await refs(TypeCibleDiffusion.DEPARTEMENT, s.chefSec)).toEqual([]);
    expect(await refs(TypeCibleDiffusion.SECTION, s.chefSec)).toEqual([s.section.id]);
  });
});

describe('DiffusionsService — suivi (B-07)', () => {
  it('compteurs et tableau des accusés : filtre, tri, pagination, consultation journalisée', async () => {
    const s = await scenario();
    const d = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id, PublicDiffusion.TOUS),
      s.admin,
    );
    const notif = async (userId: string) =>
      (await prisma.notification.findFirstOrThrow({ where: { diffusionId: d.id, destinataireId: userId } }))
        .id;
    await notifications.markAsRead(await notif(s.agent.id), s.agent.id);
    await notifications.acknowledge(await notif(s.e1.id), s.e1.id);

    expect((await diffusions.detail(d.id, s.admin)).compteurs).toEqual({
      destinataires: 4,
      lues: 2,
      accusees: 1,
    });

    const tous = await diffusions.accuses(d.id, PAGE, s.admin);
    expect(tous.meta.total).toBe(4);
    expect(tous.data.map((l) => l.nom)).toEqual(['Bah', 'Barry', 'Conde', 'Diallo']);
    expect(tous.data.find((l) => l.destinataireId === s.e1.id)).toMatchObject({
      lueLe: expect.any(Date),
      accuseLe: expect.any(Date),
    });

    const nonAccuses = await diffusions.accuses(d.id, { ...PAGE, statut: 'NON_ACCUSE' }, s.admin);
    expect(nonAccuses.data.map((l) => l.destinataireId).sort()).toEqual(tries(s.chefDep, s.agent, s.e2));
    expect((await diffusions.accuses(d.id, { ...PAGE, statut: 'NON_LU' }, s.admin)).meta.total).toBe(2);
    expect((await diffusions.accuses(d.id, { ...PAGE, statut: 'LU' }, s.admin)).meta.total).toBe(2);

    const page2 = await diffusions.accuses(d.id, { page: 2, limit: 3 }, s.admin);
    expect(page2.data.map((l) => l.nom)).toEqual(['Diallo']);
    expect(page2.meta).toEqual({ total: 4, page: 2, limit: 3, totalPages: 2 });

    const consultations = await prisma.auditLog.findMany({
      where: { entity: 'Diffusion', entityId: d.id, action: { not: 'CREATE' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(consultations).toHaveLength(5);
    expect(consultations[1].details).toMatchObject({ objet: 'accuses', statut: 'NON_ACCUSE' });
  });

  it('lecture réservée à l’émetteur et à ADMIN ; ADMIN liste toutes les diffusions', async () => {
    const s = await scenario();
    const secretariat = await compte(['SECRETARIAT_CENTRAL']);
    const parAdmin = await diffusions.emettre(annonce(TypeCibleDiffusion.ROLE, 'ETUDIANT'), s.admin);
    const parSecretariat = await diffusions.emettre(
      annonce(TypeCibleDiffusion.ROLE, 'ENSEIGNANT'),
      secretariat,
    );
    const parChef = await diffusions.emettre(
      annonce(TypeCibleDiffusion.DEPARTEMENT, s.departement.id, PublicDiffusion.ETUDIANTS),
      s.chefDep,
    );

    const mesDiffusions = await diffusions.lister(PAGE, secretariat);
    expect(mesDiffusions.data.map((d) => d.id)).toEqual([parSecretariat.id]);
    expect(mesDiffusions.data[0].compteurs).toEqual({ destinataires: 3, lues: 0, accusees: 0 });
    const toutes = await diffusions.lister(PAGE, s.admin);
    expect(toutes.data.map((d) => d.id).sort()).toEqual([parAdmin.id, parSecretariat.id, parChef.id].sort());
    expect(toutes.meta.total).toBe(3);

    await expect(diffusions.detail(parAdmin.id, secretariat)).rejects.toBeInstanceOf(NotFoundException);
    await expect(diffusions.accuses(parSecretariat.id, PAGE, s.chefDep)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(diffusions.detail(parChef.id, s.admin)).resolves.toMatchObject({ id: parChef.id });
  });
});
