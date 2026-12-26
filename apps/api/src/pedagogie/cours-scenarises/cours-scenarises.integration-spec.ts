import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, StatutValidation } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import type { MoodleSyncService } from '../../lms-moodle/moodle-sync.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { CoursClasseService } from '../cours-classe/cours-classe.service';
import { CoursScenarisesService } from './cours-scenarises.service';

/** Création et validation des cours sur une vraie base : circuit, droits, conflits. */

const PAGE = { page: 1, limit: 20 };
const { APPROUVE, A_REVISER, EN_ATTENTE, REJETE } = StatutValidation;
type Compte = { id: string; roles: string[] };
type Agent = Compte & { personnelId: string; enseignantId: string };

let prisma: PrismaClient;
let cours: CoursScenarisesService;
let associations: CoursClasseService;
let seq = 0;
let dga: Compte;
let chef: Agent;
let prof: Agent;
let collegue: Agent;
let ailleurs: Agent;
let departementId: string;

const contenu = (codeCours: string, plus: object = {}) => ({
  codeCours,
  titre: `Cours ${codeCours}`,
  description: 'Contenu du cours',
  objectifsPedagogiques: 'Objectifs du cours',
  ...plus,
});

async function compte(...roles: string[]): Promise<Compte> {
  const n = seq++;
  const { id } = await prisma.utilisateur.create({
    data: { nom: `Nom${n}`, prenom: 'P', email: `c${n}@t.local`, motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: id, roleId: role.id } });
  }
  return { id, roles };
}

async function agent(departement: string | null, ...roles: string[]): Promise<Agent> {
  const c = await compte(...roles);
  const personnel = await prisma.personnel.create({
    data: {
      userId: c.id,
      matricule: `P-${seq++}`,
      poste: 'Enseignant',
      dateEmbauche: new Date('2020-01-01'),
      departementId: departement,
      enseignant: { create: { specialite: 'x', grade: 'y' } },
    },
    select: { id: true, enseignant: { select: { id: true } } },
  });
  return { ...c, personnelId: personnel.id, enseignantId: personnel.enseignant?.id as string };
}

const codes = async (user: Compte, plus: object = {}) =>
  (await cours.lister({ ...PAGE, ...plus }, user)).data.map((c) => c.codeCours);
const recues = (c: Compte) =>
  prisma.notification.findMany({ where: { destinataireId: c.id }, orderBy: { createdAt: 'asc' } });

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const perimetres = new PerimetreService(prisma as never);
  cours = new CoursScenarisesService(prisma as never, audit, perimetres, new NotificationsService(prisma as never, audit));
  const moodle = { coursClasseRattache: async () => 0 } as unknown as MoodleSyncService;
  associations = new CoursClasseService(prisma as never, audit, moodle, perimetres);
});
beforeEach(async () => {
  await truncateAll(prisma);
  const d1 = await prisma.departement.create({ data: { code: 'D1', nom: 'Département 1', description: '' } });
  const d2 = await prisma.departement.create({ data: { code: 'D2', nom: 'Département 2', description: '' } });
  departementId = d1.id;
  dga = await compte('DGA_ETUDES');
  chef = await agent(d1.id, 'CHEF_DEPARTEMENT', 'ENSEIGNANT');
  await prisma.departement.update({ where: { id: d1.id }, data: { directeurId: chef.personnelId } });
  prof = await agent(d1.id, 'ENSEIGNANT');
  collegue = await agent(d1.id, 'ENSEIGNANT');
  ailleurs = await agent(d2.id, 'ENSEIGNANT');
}, 60_000);
afterAll(() => prisma.$disconnect());

describe('circuit', () => {
  it('saisie → révision demandée → modification → approbation → rattachement à une classe', async () => {
    const cree = await cours.creer(contenu('PSY-101'), prof);
    expect(cree).toMatchObject({ statutValidation: EN_ATTENTE, version: 1, modifiable: true, decidable: false });
    expect(cree.enseignant.id).toBe(prof.enseignantId);

    const renvoye = await cours.decider(
      cree.id,
      { decision: A_REVISER, motif: 'Préciser les objectifs', version: 1 },
      dga,
    );
    expect(renvoye).toMatchObject({ statutValidation: A_REVISER, version: 2, decidable: false });
    const revise = await cours.modifier(cree.id, { ...contenu('PSY-101', { titre: 'Psychologie' }), version: 2 }, prof);
    expect(revise).toMatchObject({ statutValidation: EN_ATTENTE, version: 3, titre: 'Psychologie' });
    const approuve = await cours.decider(cree.id, { decision: APPROUVE, version: 3 }, dga);

    expect(approuve).toMatchObject({ statutValidation: APPROUVE, version: 4, modifiable: false, decidable: false });
    expect(approuve.decisions.map((d) => [d.decision, d.motif])).toEqual([
      [A_REVISER, 'Préciser les objectifs'],
      [APPROUVE, null],
    ]);
    expect((await recues(dga)).map((n) => n.titre)).toEqual(['Cours à valider', 'Cours révisé, à valider']);
    expect((await recues(prof)).map((n) => n.titre)).toEqual(['Cours à réviser', 'Cours approuvé']);

    const filiere = await prisma.filiere.create({ data: { code: 'F', nom: 'Filière' } });
    const classe = await prisma.classe.create({
      data: { codeClasse: 'C', libelle: 'Classe', niveau: 'L1', filiereId: filiere.id },
    });
    await associations.create({ coursId: cree.id, classeId: classe.id }, dga.id);
    expect((await cours.detail(cree.id, prof)).nombreClasses).toBe(1);
  });

  it('un cours approuvé ou rejeté ne se modifie plus et ne se redécide pas', async () => {
    for (const [code, decision] of [['A-1', APPROUVE], ['R-1', REJETE]] as const) {
      const { id } = await cours.creer(contenu(code), prof);
      await cours.decider(id, { decision, motif: 'Motif', version: 1 }, dga);
      await expect(cours.modifier(id, { ...contenu(code), version: 2 }, prof)).rejects.toThrow(ConflictException);
      await expect(cours.decider(id, { decision: APPROUVE, version: 2 }, dga)).rejects.toThrow(ConflictException);
    }
    expect(await prisma.validationCours.count()).toBe(2);
  });

  it('un cours à réviser attend son titulaire : la DGA Études ne l’approuve pas en l’état', async () => {
    const { id } = await cours.creer(contenu('X-1'), prof);
    await cours.decider(id, { decision: A_REVISER, motif: 'Motif', version: 1 }, dga);
    await expect(cours.decider(id, { decision: APPROUVE, version: 2 }, dga)).rejects.toThrow(/à réviser/);
  });

  it('journalise la création, la modification (avant et après) et la décision', async () => {
    const { id } = await cours.creer(contenu('J-1'), prof);
    await cours.modifier(id, { ...contenu('J-1', { titre: 'Nouveau' }), version: 1 }, prof);
    await cours.decider(id, { decision: REJETE, motif: 'Doublon', version: 2 }, dga);

    const journal = await prisma.auditLog.findMany({
      where: { entity: 'CoursScenarise', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(journal.map((l) => [l.action, l.utilisateurId])).toEqual([
      ['CREATE', prof.id],
      ['UPDATE', prof.id],
      ['UPDATE', dga.id],
    ]);
    expect(journal[1].details).toMatchObject({ avant: { titre: 'Cours J-1' }, apres: { titre: 'Nouveau' } });
    expect(journal[2].details).toMatchObject({ operation: 'DECISION', decision: REJETE, motif: 'Doublon' });
  });
});

describe('droits', () => {
  it('un enseignant ne saisit que pour lui et ne voit que ses cours', async () => {
    const { id } = await cours.creer(contenu('P-1'), prof);
    await expect(
      cours.creer(contenu('P-2', { enseignantId: collegue.enseignantId }), prof),
    ).rejects.toThrow(NotFoundException);
    await expect(
      cours.modifier(id, { ...contenu('P-1', { enseignantId: collegue.enseignantId }), version: 1 }, prof),
    ).rejects.toThrow(NotFoundException);

    expect(await codes(prof)).toEqual(['P-1']);
    expect(await codes(collegue)).toEqual([]);
    expect(await codes(collegue, { enseignantId: prof.enseignantId })).toEqual([]);
    await expect(cours.detail(id, collegue)).rejects.toThrow(NotFoundException);
  });

  it('un chef saisit pour son département seulement', async () => {
    const cree = await cours.creer(contenu('D-1', { enseignantId: prof.enseignantId }), chef);
    expect(cree.enseignant.id).toBe(prof.enseignantId);
    await cours.creer(contenu('E-1'), ailleurs);

    await expect(
      cours.creer(contenu('E-2', { enseignantId: ailleurs.enseignantId }), chef),
    ).rejects.toThrow(NotFoundException);
    expect(await codes(chef)).toEqual(['D-1']);
    const reattribue = await cours.modifier(
      cree.id,
      { ...contenu('D-1', { enseignantId: collegue.enseignantId }), version: 1 },
      chef,
    );
    expect(reattribue.enseignant.id).toBe(collegue.enseignantId);
  });

  it('un chef lit, sans le modifier, le cours qu’un autre département donne à ses classes', async () => {
    const filiere = await prisma.filiere.create({ data: { code: 'F', nom: 'Filière', departementId } });
    const classe = await prisma.classe.create({
      data: { codeClasse: 'C', libelle: 'Classe', niveau: 'L1', filiereId: filiere.id },
    });
    const { id } = await cours.creer(contenu('E-1'), ailleurs);
    await prisma.coursClasse.create({ data: { coursId: id, classeId: classe.id } });

    expect(await cours.detail(id, chef)).toMatchObject({ modifiable: false, decidable: false });
    await expect(cours.modifier(id, { ...contenu('E-1'), version: 1 }, chef)).rejects.toThrow(ForbiddenException);
  });

  it('un chef sans département ou un compte sans fiche ne voient rien', async () => {
    await cours.creer(contenu('P-1'), prof);
    expect(await codes(await compte('CHEF_DEPARTEMENT'))).toEqual([]);
    expect(await codes(await compte('ENSEIGNANT'))).toEqual([]);
  });

  it('la DGA Études voit tout et saisit pour tous, mais ne valide pas son propre cours', async () => {
    const dgaProf = await agent(null, 'DGA_ETUDES', 'ENSEIGNANT');
    const { id } = await cours.creer(contenu('G-1'), dgaProf);
    await cours.creer(contenu('G-2', { enseignantId: ailleurs.enseignantId }), dga);

    expect(await codes(dga)).toEqual(['G-1', 'G-2']);
    expect(await cours.detail(id, dgaProf)).toMatchObject({ decidable: false });
    await expect(cours.decider(id, { decision: APPROUVE, version: 1 }, dgaProf)).rejects.toThrow(ForbiddenException);
    expect(await cours.detail(id, dga)).toMatchObject({ decidable: true });
    expect(await recues(dgaProf)).toHaveLength(1); // le cours G-2 seulement
  });

  it('titulaire obligatoire et en activité', async () => {
    await expect(cours.creer(contenu('T-1'), dga)).rejects.toThrow(UnprocessableEntityException);
    await expect(cours.creer(contenu('T-1'), await compte('ENSEIGNANT'))).rejects.toThrow(/fiche d’enseignant/);
    await prisma.personnel.update({ where: { id: prof.personnelId }, data: { actif: false } });
    await expect(
      cours.creer(contenu('T-1', { enseignantId: prof.enseignantId }), dga),
    ).rejects.toThrow(/en activité/);
    expect(await prisma.coursScenarise.count()).toBe(0);
  });
});

describe('conflits', () => {
  it('code déjà pris : 409, à la création comme à la modification, même simultanées', async () => {
    const resultats = await Promise.allSettled([
      cours.creer(contenu('U-1'), prof),
      cours.creer(contenu('U-1'), collegue),
    ]);
    const refus = resultats.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(refus).toHaveLength(1);
    expect(refus[0].reason).toBeInstanceOf(ConflictException);

    const { id } = await cours.creer(contenu('U-2'), prof);
    await expect(cours.modifier(id, { ...contenu('U-1'), version: 1 }, prof)).rejects.toThrow(/U-1/);
  });

  it('la décision porte sur le contenu lu ; deux décisions simultanées, une seule passe', async () => {
    const { id } = await cours.creer(contenu('V-1'), prof);
    await cours.modifier(id, { ...contenu('V-1', { titre: 'Autre' }), version: 1 }, prof);
    await expect(cours.decider(id, { decision: APPROUVE, version: 1 }, dga)).rejects.toThrow(ConflictException);

    const resultats = await Promise.allSettled([
      cours.decider(id, { decision: APPROUVE, version: 2 }, dga),
      cours.decider(id, { decision: REJETE, motif: 'Motif', version: 2 }, dga),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.validationCours.count({ where: { coursId: id } })).toBe(1);
  });
});

it('liste : recherche, statut et pagination', async () => {
  for (const code of ['L-1', 'L-2', 'M-1']) await cours.creer(contenu(code), prof);
  const { id } = await cours.creer(contenu('M-2'), prof);
  await cours.decider(id, { decision: APPROUVE, version: 1 }, dga);

  expect(await codes(dga, { q: ' l-' })).toEqual(['L-1', 'L-2']);
  expect(await codes(dga, { statut: APPROUVE })).toEqual(['M-2']);
  const page = await cours.lister({ page: 2, limit: 3 }, dga);
  expect(page.data.map((c) => c.codeCours)).toEqual(['M-2']);
  expect(page.meta).toEqual({ total: 4, page: 2, limit: 3, totalPages: 2 });
});
