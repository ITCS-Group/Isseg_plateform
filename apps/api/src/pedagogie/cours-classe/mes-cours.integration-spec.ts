import { OutboxEventStatus, PrismaClient, StatutDossier, StatutValidation } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { LienMoodleService } from '../../lms-moodle/lien-moodle.service';
import { MOODLE_COURS_SYNC } from '../../lms-moodle/moodle-sync.events';
import { filtreEtudiantsActifsDeClasse } from '../../lms-moodle/moodle-sync.service';
import { MesCoursService } from './mes-cours.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const MOODLE = { actif: true, urlPublique: 'https://moodle.test' };

let prisma: PrismaClient;
let service: MesCoursService;
let anneeId: string;
let anneePasseeId: string;

const creerService = (config: typeof MOODLE) =>
  new MesCoursService(prisma as never, new LienMoodleService(prisma as never, config, {} as never));

const compte = (nom: string, prenom: string) =>
  prisma.utilisateur.create({
    data: { nom, prenom, email: `${uid('c')}@t.local`, motDePasseHash: 'x', estActif: true },
  });

async function etudiant() {
  const user = await compte('Bah', 'Awa');
  const fiche = await prisma.etudiant.create({
    data: { userId: user.id, dateNaissance: new Date('2004-01-01') },
  });
  return { userId: user.id, etudiantId: fiche.id };
}

async function classe() {
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filière' } });
  return prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Licence 3 A', niveau: 'L3', filiereId: filiere.id },
  });
}

async function cours(classeId: string, titre: string, statutValidation: StatutValidation = StatutValidation.APPROUVE) {
  const user = await compte('Camara', 'Hawa');
  const personnel = await prisma.personnel.create({
    data: { userId: user.id, matricule: uid('M'), poste: 'Enseignant', dateEmbauche: new Date('2020-01-01'), salaire: 0 },
  });
  const enseignant = await prisma.enseignant.create({
    data: { personnelId: personnel.id, specialite: 'S', grade: 'A' },
  });
  const c = await prisma.coursScenarise.create({
    data: {
      enseignantId: enseignant.id,
      titre,
      codeCours: uid('CRS'),
      description: 'd',
      objectifsPedagogiques: 'o',
      statutValidation,
    },
  });
  return prisma.coursClasse.create({ data: { coursId: c.id, classeId } });
}

beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  service = creerService(MOODLE);
});
afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  const annee = (libelle: string, an: number, estActive: boolean) =>
    prisma.anneeUniversitaire.create({
      data: { libelle, dateDebut: new Date(Date.UTC(an, 9, 1)), dateFin: new Date(Date.UTC(an + 1, 6, 1)), estActive },
    });
  anneeId = (await annee(uid('A'), 2026, true)).id;
  anneePasseeId = (await annee(uid('P'), 2025, false)).id;
});

describe('Intégration — MesCoursService (isseg_test)', () => {
  it('ne donne que les cours approuvés de la classe de l’année active, par intitulé', async () => {
    const { userId, etudiantId } = await etudiant();
    const [maClasse, ancienne, autre] = [await classe(), await classe(), await classe()];
    await prisma.inscription.create({ data: { etudiantId, classeId: maClasse.id, anneeId } });
    await prisma.inscription.create({ data: { etudiantId, classeId: ancienne.id, anneeId: anneePasseeId } });
    const b = await cours(maClasse.id, 'Sociologie');
    const a = await cours(maClasse.id, 'Didactique');
    await cours(maClasse.id, 'Non approuvé', StatutValidation.EN_ATTENTE);
    await cours(ancienne.id, 'Année passée');
    await cours(autre.id, 'Autre classe');

    const { data, meta } = await service.lister(userId, PAGE);
    expect(data.map((c) => c.id)).toEqual([a.id, b.id]);
    expect(data[0]).toMatchObject({
      coursTitre: 'Didactique',
      enseignant: 'Hawa Camara',
      classeLibelle: 'Licence 3 A',
      lienMoodle: null,
    });
    expect(meta).toEqual({ total: 2, page: 1, limit: 20, totalPages: 1 });

    const page2 = await service.lister(userId, { page: 2, limit: 1 });
    expect(page2.data.map((c) => c.id)).toEqual([b.id]);
  });

  it('lien Moodle : seulement si la création du cours est demandée et non en échec, et si l’option est active', async () => {
    const { userId, etudiantId } = await etudiant();
    const c = await classe();
    await prisma.inscription.create({ data: { etudiantId, classeId: c.id, anneeId } });
    const pret = await cours(c.id, 'A');
    const echec = await cours(c.id, 'B');
    const evenement = (aggregateId: string, status: OutboxEventStatus) =>
      prisma.outboxEvent.create({ data: { aggregateId, eventType: MOODLE_COURS_SYNC, payload: {}, status } });
    await evenement(pret.id, OutboxEventStatus.PENDING);
    await evenement(pret.id, OutboxEventStatus.FAILED);
    await evenement(echec.id, OutboxEventStatus.FAILED);

    const { data } = await service.lister(userId, PAGE);
    expect(data.map((l) => l.lienMoodle)).toEqual([
      `https://moodle.test/course/view.php?idnumber=${pret.id}`,
      null,
    ]);
    const inactif = await creerService({ ...MOODLE, actif: false }).lister(userId, PAGE);
    expect(inactif.data.map((l) => l.lienMoodle)).toEqual([null, null]);
  });

  // Les deux filtres (classes d'un étudiant, étudiants d'une classe) donnent la même réponse.
  it.each([
    ['inscription active', true, null, true],
    ['inscription désactivée (abandon)', false, StatutDossier.INSCRIT, false],
    ['dossier INSCRIT sans inscription', null, StatutDossier.INSCRIT, true],
    ['dossier non INSCRIT', null, StatutDossier.SOUMIS, false],
  ])('%s', async (_cas, inscriptionActive, statutDossier, attendu) => {
    const { userId, etudiantId } = await etudiant();
    const c = await classe();
    if (inscriptionActive !== null) {
      await prisma.inscription.create({ data: { etudiantId, classeId: c.id, anneeId, estActive: inscriptionActive } });
    }
    if (statutDossier) {
      await prisma.dossierInscription.create({ data: { etudiantId, classeId: c.id, anneeId, statutDossier } });
    }
    await cours(c.id, 'Cours');

    const { data } = await service.lister(userId, PAGE);
    const actifs = await prisma.etudiant.count({
      where: { AND: [{ userId }, filtreEtudiantsActifsDeClasse(c.id)] },
    });
    expect(data.length > 0).toBe(attendu);
    expect(actifs > 0).toBe(attendu);
  });

  it('compte sans fiche étudiant : liste vide', async () => {
    const user = await compte('Sow', 'Ali');
    await cours((await classe()).id, 'Cours');
    await expect(service.lister(user.id, PAGE)).resolves.toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
  });
});
