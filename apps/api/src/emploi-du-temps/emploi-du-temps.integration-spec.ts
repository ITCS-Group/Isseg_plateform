import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { PerimetreService } from '../academic/perimetre/perimetre.service';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreneauxService } from './creneaux.service';
import { lireConfigEmploiDuTemps } from './emploi-du-temps.config';
import { HabilitationsEmploiDuTempsService } from './habilitations.service';
import { SeancesService } from './seances.service';
import { SemestresService } from './semestres.service';

/**
 * Emploi du temps sur une vraie base : conflits (salle, enseignant, classe),
 * concurrence, séances annulées, déplacées et rétablies, périmètres,
 * notifications. Semestre en 2030 : toujours dans le futur, donc notifié.
 */

// Lundis de novembre 2030 : 4, 11, 18, 25.
const LUNDI = '2030-11-04';
const MERCREDI = '2030-11-06';
const PAGE = { page: 1, limit: 20 };

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
type Compte = { id: string; roles: string[] };

let prisma: PrismaClient;
let semestres: SemestresService;
let creneaux: CreneauxService;
let seances: SeancesService;
let scolarite: Compte;
let anneeId: string;
let semestreId: string;
let salle: string;
let autreSalle: string;
/** Deux cours du même enseignant (classes A et B), un cours d'un autre (classe A). */
let coursA: string;
let coursB: string;
let coursAutreA: string;
let coursAutreB: string;
let classeA: string;
let enseignant: Compte;
let etudiantA: Compte;

async function compte(role: string): Promise<Compte> {
  const { id } = await prisma.utilisateur.create({
    data: { nom: uid('Nom'), prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  return { id, roles: [role] };
}

async function agent(role: string, departementId?: string) {
  const c = await compte(role);
  const personnel = await prisma.personnel.create({
    data: { userId: c.id, matricule: uid('MAT'), poste: 'P', dateEmbauche: new Date('2020-01-01'), departementId },
  });
  return { ...c, personnelId: personnel.id };
}

async function nouvelEnseignant() {
  const c = await agent('ENSEIGNANT');
  const { id } = await prisma.enseignant.create({
    data: { personnelId: c.personnelId, specialite: 'S', grade: 'G' },
  });
  return { ...c, enseignantId: id };
}

async function placable(enseignantId: string, classeId: string): Promise<string> {
  const cours = await prisma.coursScenarise.create({
    data: {
      enseignantId,
      titre: uid('Cours'),
      codeCours: uid('CC'),
      description: 'd',
      objectifsPedagogiques: 'o',
      statutValidation: 'APPROUVE',
    },
  });
  return (await prisma.coursClasse.create({ data: { coursId: cours.id, classeId } })).id;
}

const place = (coursClasseId: string, heureDebut: string, heureFin: string, localId: string | null, jour = 1) => ({
  semestreId,
  coursClasseId,
  jour,
  heureDebut,
  heureFin,
  localId,
});

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const habilitations = new HabilitationsEmploiDuTempsService(
    new PerimetreService(prisma as never),
    lireConfigEmploiDuTemps({}),
  );
  semestres = new SemestresService(prisma as never, audit);
  creneaux = new CreneauxService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    habilitations,
  );
  seances = new SeancesService(prisma as never, habilitations);
});

afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  scolarite = await compte('SCOLARITE');
  anneeId = (
    await prisma.anneeUniversitaire.create({
      data: {
        libelle: '2030-2031',
        dateDebut: new Date('2030-10-01'),
        dateFin: new Date('2031-07-31'),
        estActive: true,
      },
    })
  ).id;
  const semestre = { anneeId, numero: 1, dateDebut: '2030-11-01', dateFin: '2031-02-15' };
  semestreId = (await semestres.creer(semestre, scolarite.id)).id;

  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Lettres' } });
  const classe = async () =>
    (
      await prisma.classe.create({
        data: { codeClasse: uid('C'), libelle: 'L3', niveau: 'L3', filiereId: filiere.id },
      })
    ).id;
  classeA = await classe();
  const classeB = await classe();
  const e1 = await nouvelEnseignant();
  const e2 = await nouvelEnseignant();
  enseignant = e1;
  coursA = await placable(e1.enseignantId, classeA);
  coursB = await placable(e1.enseignantId, classeB);
  coursAutreA = await placable(e2.enseignantId, classeA);
  coursAutreB = await placable(e2.enseignantId, classeB);

  const local = async (code: string) =>
    (await prisma.local.create({ data: { code, batiment: 'B1', libelle: code, type: 'SALLE_COURS' } })).id;
  salle = await local('B1-S101');
  autreSalle = await local('B1-S102');

  etudiantA = await compte('ETUDIANT');
  const etudiant = await prisma.etudiant.create({
    data: { userId: etudiantA.id, matriculeUnique: uid('ISSEG'), dateNaissance: new Date('2010-01-01') },
  });
  await prisma.inscription.create({ data: { etudiantId: etudiant.id, classeId: classeA, anneeId } });
});

describe('Semestres', () => {
  it('doublon, chevauchement, dates inversées ou hors de l’année : refusés', async () => {
    const creer = (numero: number, dateDebut: string, dateFin: string) =>
      semestres.creer({ anneeId, numero, dateDebut, dateFin }, scolarite.id);
    await expect(creer(1, '2031-03-01', '2031-06-30')).rejects.toThrow(/existe déjà/);
    await expect(creer(2, '2031-02-15', '2031-06-30')).rejects.toThrow(/chevauchent le semestre 1/);
    await expect(creer(2, '2031-06-30', '2031-03-01')).rejects.toThrow(BadRequestException);
    await expect(creer(2, '2031-03-01', '2031-08-15')).rejects.toThrow(UnprocessableEntityException);
    await expect(creer(2, '2031-02-16', '2031-07-31')).resolves.toMatchObject({ numero: 2, anneeActive: true });
    expect((await semestres.lister({ ...PAGE, anneeId })).data.map((s) => s.numero)).toEqual([2, 1]);
  });

  it('nouvelles dates : une séance déplacée ne doit pas en sortir', async () => {
    const c = await creneaux.creer(place(coursA, '08:00', '10:00', salle), scolarite);
    await creneaux.annuler(c.id, { date: LUNDI, motif: 'Mission' }, scolarite);
    const dates = { dateDebut: '2030-11-10', dateFin: '2031-02-15' };
    await expect(semestres.modifier(semestreId, dates, scolarite.id)).rejects.toThrow(/sortiraient du semestre/);
    await creneaux.retablir(c.id, LUNDI, scolarite);
    await expect(semestres.modifier(semestreId, dates, scolarite.id)).resolves.toMatchObject(dates);
  });
});

describe('Semaine type : conflits', () => {
  beforeEach(async () => {
    await creneaux.creer(place(coursA, '08:00', '10:00', salle), scolarite);
  });

  it('salle, enseignant ou classe déjà pris → 409 qui dit lequel', async () => {
    await expect(creneaux.creer(place(coursAutreB, '09:00', '11:00', salle), scolarite)).rejects.toThrow(
      /la salle B1-S101 est déjà prise le lundi de 08:00 à 10:00/,
    );
    await expect(creneaux.creer(place(coursB, '09:59', '11:00', autreSalle), scolarite)).rejects.toThrow(
      /l'enseignant a déjà cours/,
    );
    await expect(creneaux.creer(place(coursAutreA, '07:00', '08:01', null), scolarite)).rejects.toThrow(
      /la classe a déjà cours/,
    );
    expect(await prisma.creneauCours.count()).toBe(1);
  });

  it('à la suite, un autre jour ou ailleurs : accepté ; deux créneaux sans salle ne se gênent pas', async () => {
    await creneaux.creer(place(coursAutreA, '10:00', '12:00', salle), scolarite);
    await creneaux.creer(place(coursB, '08:00', '10:00', salle, 2), scolarite);
    await creneaux.creer(place(coursAutreB, '08:00', '10:00', null), scolarite);
    expect(await prisma.creneauCours.count()).toBe(4);
  });

  it('heures inversées, salle en travaux ou désactivée : refusées', async () => {
    await expect(creneaux.creer(place(coursB, '12:00', '12:00', null), scolarite)).rejects.toThrow(BadRequestException);
    await prisma.local.update({ where: { id: autreSalle }, data: { enChantier: true } });
    await expect(creneaux.creer(place(coursB, '12:00', '13:00', autreSalle), scolarite)).rejects.toThrow(/travaux/);
    await prisma.local.update({ where: { id: autreSalle }, data: { enChantier: false, actif: false } });
    await expect(creneaux.creer(place(coursB, '12:00', '13:00', autreSalle), scolarite)).rejects.toThrow(/plus utilisée/);
  });

  it('deux saisies simultanées de la même salle : une seule passe', async () => {
    const issues = await Promise.allSettled([
      creneaux.creer(place(coursAutreB, '14:00', '16:00', salle), scolarite),
      creneaux.creer(place(coursA, '15:00', '17:00', salle), scolarite),
    ]);
    expect(issues.map((i) => i.status).sort()).toEqual(['fulfilled', 'rejected']);
    const refus = issues.find((i): i is PromiseRejectedResult => i.status === 'rejected');
    expect(refus?.reason).toBeInstanceOf(ConflictException);
  });

  it('modification : version contrôlée, le créneau ne se gêne pas lui-même ; suppression', async () => {
    const [c] = (await seances.creneaux({ ...PAGE, semestreId, classeId: classeA }, scolarite)).data;
    const suite = { jour: 1, heureDebut: '09:00', heureFin: '11:00', localId: salle, version: c.version };
    const apres = await creneaux.modifier(c.id, suite, scolarite);
    expect(apres).toMatchObject({ heureDebut: '09:00', version: 2, local: { code: 'B1-S101' } });
    await expect(creneaux.modifier(c.id, suite, scolarite)).rejects.toThrow(/modifié entre-temps/);
    await creneaux.supprimer(c.id, scolarite);
    await expect(creneaux.supprimer(c.id, scolarite)).rejects.toThrow(NotFoundException);
    expect(await prisma.auditLog.count({ where: { entity: 'CreneauCours', entityId: c.id } })).toBe(3);
  });
});

describe('Séances annulées et déplacées', () => {
  let id: string;
  const report = { date: LUNDI, nouvelleDate: MERCREDI, heureDebut: '14:00', heureFin: '16:00', motif: 'Mission' };
  const semaine = { du: LUNDI, au: '2030-11-10' };

  beforeEach(async () => {
    id = (await creneaux.creer(place(coursA, '08:00', '10:00', salle), scolarite)).id;
  });

  it('annulation : visible, notifiée à l’enseignant et aux étudiants, et la place se libère ce jour-là', async () => {
    await creneaux.annuler(id, { date: LUNDI, motif: 'Mission' }, scolarite);
    await expect(creneaux.annuler(id, { date: LUNDI, motif: 'x' }, scolarite)).rejects.toThrow(/déjà annulée/);
    const [vue] = await seances.mesSeances(semaine, etudiantA);
    expect(vue).toMatchObject({ date: LUNDI, statut: 'ANNULEE', motif: 'Mission' });

    const notifications = await prisma.notification.findMany({ select: { destinataireId: true, lien: true } });
    expect(notifications).toHaveLength(2);
    expect(notifications).toEqual(
      expect.arrayContaining([
        { destinataireId: enseignant.id, lien: '/enseignant/emploi-du-temps' },
        { destinataireId: etudiantA.id, lien: '/etudiant/emploi-du-temps' },
      ]),
    );

    // Un autre cours vient à la place libérée ; l'annulation ne peut plus être défaite.
    const autre = await creneaux.creer(place(coursAutreB, '08:00', '10:00', autreSalle, 3), scolarite);
    await creneaux.deplacer(
      autre.id,
      { date: MERCREDI, nouvelleDate: LUNDI, heureDebut: '08:00', heureFin: '10:00', localId: salle, motif: 'x' },
      scolarite,
    );
    await expect(creneaux.retablir(id, LUNDI, scolarite)).rejects.toThrow(/la salle B1-S101 est déjà prise/);
    await creneaux.retablir(autre.id, MERCREDI, scolarite);
    await creneaux.retablir(id, LUNDI, scolarite);
    expect((await seances.mesSeances(semaine, etudiantA)).map((s) => s.statut)).toEqual(['PREVUE']);
  });

  it('déplacement : ancienne et nouvelle place affichées, filtre par salle compris', async () => {
    await creneaux.deplacer(id, { ...report, localId: autreSalle }, scolarite);
    const vues = await seances.mesSeances(semaine, enseignant);
    expect(vues).toMatchObject([
      { date: LUNDI, statut: 'DEPLACEE', autre: { date: MERCREDI, heureDebut: '14:00' }, local: { code: 'B1-S101' } },
      { date: MERCREDI, statut: 'REPORT', autre: { date: LUNDI, heureDebut: '08:00' }, local: { code: 'B1-S102' } },
    ]);
    const dansSalle = await seances.seances({ ...semaine, localId: autreSalle }, scolarite);
    expect(dansSalle.map((s) => s.statut)).toEqual(['REPORT']);
  });

  it('la place d’un report est protégée, contre un report comme contre un nouveau créneau', async () => {
    await creneaux.deplacer(id, { ...report, localId: autreSalle }, scolarite);
    await expect(creneaux.creer(place(coursAutreB, '15:00', '17:00', autreSalle, 3), scolarite)).rejects.toThrow(
      /la salle B1-S102 est déjà prise le 06\/11\/2030/,
    );
    const autre = await creneaux.creer(place(coursAutreB, '08:00', '10:00', autreSalle, 4), scolarite);
    await expect(
      creneaux.deplacer(autre.id, { ...report, date: '2030-11-07', localId: autreSalle }, scolarite),
    ).rejects.toThrow(/déjà prise/);
    const [c] = (await seances.creneaux({ ...PAGE, semestreId, classeId: classeA }, scolarite)).data;
    await expect(
      creneaux.modifier(
        id,
        { jour: 2, heureDebut: '08:00', heureFin: '10:00', localId: salle, version: c.version },
        scolarite,
      ),
    ).rejects.toThrow(/jour ne peut pas changer/);
  });

  it('même jour à une autre heure : la séance ne se gêne pas elle-même, mais bute sur la semaine suivante', async () => {
    await creneaux.deplacer(id, { ...report, nouvelleDate: LUNDI, heureDebut: '09:00', heureFin: '11:00' }, scolarite);
    await expect(
      creneaux.deplacer(
        id,
        { ...report, date: '2030-11-11', nouvelleDate: '2030-11-18', heureDebut: '09:00', heureFin: '11:00' },
        scolarite,
      ),
    ).rejects.toThrow(/déjà cours/);
  });

  it('date sans séance, hors du semestre, ou même place : 422 ; séance intacte : 404 au rétablissement', async () => {
    const annuler = (date: string) => creneaux.annuler(id, { date, motif: 'x' }, scolarite);
    await expect(annuler(MERCREDI)).rejects.toThrow(/a lieu le lundi/);
    await expect(annuler('2031-03-03')).rejects.toThrow(/hors du semestre/);
    await expect(creneaux.deplacer(id, { ...report, nouvelleDate: '2031-03-05' }, scolarite)).rejects.toThrow(
      UnprocessableEntityException,
    );
    await expect(
      creneaux.deplacer(
        id,
        { ...report, nouvelleDate: LUNDI, heureDebut: '08:00', heureFin: '10:00', localId: salle },
        scolarite,
      ),
    ).rejects.toThrow(/déjà prévue à cette place/);
    await expect(creneaux.retablir(id, LUNDI, scolarite)).rejects.toThrow(NotFoundException);
  });
});

describe('Lecture', () => {
  it('mes séances : l’enseignant voit ses classes, l’étudiant la sienne, un autre compte rien', async () => {
    await creneaux.creer(place(coursA, '08:00', '10:00', salle), scolarite);
    await creneaux.creer(place(coursB, '10:00', '12:00', salle), scolarite);
    const semaine = { du: LUNDI, au: '2030-11-10' };
    expect(await seances.mesSeances(semaine, enseignant)).toHaveLength(2);
    expect(await seances.mesSeances(semaine, etudiantA)).toHaveLength(1);
    expect(await seances.mesSeances(semaine, await compte('RH'))).toEqual([]);
    await expect(seances.mesSeances({ du: LUNDI, au: '2031-01-31' }, etudiantA)).rejects.toThrow(/trop longue/);
    await expect(seances.seances(semaine, scolarite)).rejects.toThrow(/Indiquez une classe/);
  });

  it('périmètre : un chef de département ne lit et ne saisit que ses classes', async () => {
    await creneaux.creer(place(coursA, '08:00', '10:00', salle), scolarite);
    const chef = await agent('CHEF_DEPARTEMENT');
    const departement = await prisma.departement.create({
      data: { code: uid('D'), nom: uid('Dep'), description: 'd', directeurId: chef.personnelId },
    });
    const filtre = { ...PAGE, semestreId };
    expect((await seances.creneaux(filtre, chef)).data).toEqual([]);
    expect((await seances.classes(PAGE, chef)).data).toEqual([]);
    expect((await seances.coursDeClasse({ ...PAGE, classeId: classeA }, chef)).data).toEqual([]);

    const perimetre = new PerimetreService(prisma as never);
    const saisieLocale = new HabilitationsEmploiDuTempsService(
      perimetre,
      lireConfigEmploiDuTemps({ EMPLOI_DU_TEMPS_ROLES_SAISIE: 'SCOLARITE,CHEF_DEPARTEMENT' }),
    );
    expect(saisieLocale.rolesSemestres()).toEqual(['SCOLARITE']);
    const { filiereId } = await prisma.classe.findUniqueOrThrow({ where: { id: classeA } });
    await expect(saisieLocale.exigerSaisie(chef, filiereId)).rejects.toThrow(ForbiddenException);

    await prisma.filiere.update({ where: { id: filiereId }, data: { departementId: departement.id } });
    expect((await seances.creneaux(filtre, chef)).data).toHaveLength(1);
    const { codeClasse, libelle } = await prisma.classe.findUniqueOrThrow({ where: { id: classeA } });
    const lisibles = await seances.classes({ ...PAGE, q: codeClasse.toLowerCase() }, chef);
    expect(lisibles).toMatchObject({ data: [{ id: classeA, code: codeClasse, libelle }], meta: { total: 1 } });
    // Une classe d'une autre filière reste invisible pour le chef, pas pour la Scolarité.
    const autre = await prisma.classe.create({
      data: {
        codeClasse: uid('AUTRE'),
        libelle: 'Autre filière',
        niveau: 'L1',
        filiere: { create: { code: uid('F'), nom: uid('Filière') } },
      },
    });
    const cherche = { ...PAGE, q: 'autre fil' };
    expect((await seances.classes(cherche, chef)).data).toEqual([]);
    expect((await seances.classes(cherche, scolarite)).data.map((c) => c.id)).toEqual([autre.id]);
    expect((await seances.coursDeClasse({ ...PAGE, classeId: classeA }, chef)).data).toHaveLength(2);
    await expect(saisieLocale.exigerSaisie(chef, filiereId)).resolves.toBeUndefined();
  });

  it('la base refuse un créneau ou une exception incohérents', async () => {
    const donnees = { semestreId, coursClasseId: coursA, jour: 1, debut: 480, fin: 600 };
    await expect(prisma.creneauCours.create({ data: { ...donnees, jour: 8 } })).rejects.toThrow(/jour_check/);
    await expect(prisma.creneauCours.create({ data: { ...donnees, fin: 480 } })).rejects.toThrow(/heures_check/);
    const { id } = await prisma.creneauCours.create({ data: donnees });
    await expect(
      prisma.exceptionSeance.create({
        data: { creneauId: id, dateOrigine: new Date(LUNDI), type: 'DEPLACEE', motif: 'x' },
      }),
    ).rejects.toThrow(/report_check/);
  });
});
