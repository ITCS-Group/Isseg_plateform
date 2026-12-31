import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient, StatutValidation, TypeEpreuve } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { FeuilleNotesService } from './feuille-notes.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let service: FeuilleNotesService;

const makeUtilisateur = (nom: string, prenom = 'Test') =>
  prisma.utilisateur.create({ data: { nom, prenom, email: `${uid('u')}@t.local`, motDePasseHash: 'x' } });

const makeAnnee = (an: number) =>
  prisma.anneeUniversitaire.create({
    data: {
      libelle: uid(`${an}`),
      dateDebut: new Date(Date.UTC(an, 8, 1)),
      dateFin: new Date(Date.UTC(an + 1, 5, 1)),
    },
  });

/** Cours approuvé d'un enseignant, rattaché à une classe. */
async function makeCoursClasse(classeId?: string) {
  const titulaire = await makeUtilisateur('Enseignant');
  const personnel = await prisma.personnel.create({
    data: { userId: titulaire.id, matricule: uid('MAT'), poste: 'Ens', dateEmbauche: new Date(0) },
  });
  const enseignant = await prisma.enseignant.create({
    data: { personnelId: personnel.id, specialite: 'x', grade: 'A' },
  });
  const cours = await prisma.coursScenarise.create({
    data: {
      enseignantId: enseignant.id,
      titre: 'Cours',
      codeCours: uid('CRS'),
      description: 'd',
      objectifsPedagogiques: 'o',
      statutValidation: StatutValidation.APPROUVE,
    },
  });
  if (!classeId) {
    const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'F' } });
    const classe = await prisma.classe.create({
      data: { codeClasse: uid('C'), libelle: 'C', niveau: 'L1', filiereId: filiere.id },
    });
    classeId = classe.id;
  }
  const coursClasse = await prisma.coursClasse.create({ data: { coursId: cours.id, classeId } });
  const epreuve = await prisma.epreuve.create({ data: { coursClasseId: coursClasse.id, type: TypeEpreuve.CC } });
  return { titulaire, coursClasse, classeId, epreuve };
}

async function inscrire(classeId: string, anneeId: string, nom: string, estActive = true) {
  const utilisateur = await makeUtilisateur(nom);
  const etudiant = await prisma.etudiant.create({
    data: { userId: utilisateur.id, dateNaissance: new Date(0), matriculeUnique: uid('M') },
  });
  return prisma.inscription.create({ data: { etudiantId: etudiant.id, classeId, anneeId, estActive } });
}

beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  service = new FeuilleNotesService(prisma as never, new AuditService());
});
afterAll(() => prisma.$disconnect());
beforeEach(() => truncateAll(prisma));

describe('FeuilleNotesService (intégration)', () => {
  it('étudiants : ceux de la classe et de l’année, par nom, avec leurs seules notes dans ce cours', async () => {
    const { titulaire, coursClasse, classeId, epreuve } = await makeCoursClasse();
    const autreCours = await makeCoursClasse(classeId);
    const autreClasse = await makeCoursClasse();
    const [annee, precedente] = [await makeAnnee(2026), await makeAnnee(2025)];
    const sylla = await inscrire(classeId, annee.id, 'Sylla');
    const barry = await inscrire(classeId, annee.id, 'Barry');
    await inscrire(classeId, precedente.id, 'Ancien');
    await inscrire(autreClasse.classeId, annee.id, 'Ailleurs');
    const note = await prisma.noteEtudiant.create({
      data: { epreuveId: epreuve.id, inscriptionId: sylla.id, noteBrute: 12.5 },
    });
    await prisma.noteEtudiant.create({
      data: { epreuveId: autreCours.epreuve.id, inscriptionId: sylla.id, noteBrute: 3 },
    });

    const res = await service.etudiants(coursClasse.id, { ...PAGE, anneeId: annee.id }, titulaire);

    expect(res.meta.total).toBe(2);
    expect(res.data.map((e) => [e.nom, e.inscriptionId])).toEqual([
      ['Barry', barry.id],
      ['Sylla', sylla.id],
    ]);
    expect(res.data[0].notes).toEqual([]);
    expect(res.data[1].notes).toEqual([{ id: note.id, epreuveId: epreuve.id, noteBrute: 12.5 }]);

    const traces = await prisma.auditLog.findMany({ where: { utilisateurId: titulaire.id } });
    expect(traces).toHaveLength(1);
    // La trace dit qui a consulté quoi, jamais la valeur des notes.
    // Sans la date d'enregistrement : « 39:12.539Z » contient aussi « 12.5 ».
    expect(JSON.stringify({ ...traces[0], createdAt: null })).not.toContain('12.5');
  });

  it('inscription inactive : visible seulement si une note y est déjà saisie', async () => {
    const { titulaire, coursClasse, classeId, epreuve } = await makeCoursClasse();
    const annee = await makeAnnee(2026);
    const notee = await inscrire(classeId, annee.id, 'Notée', false);
    await inscrire(classeId, annee.id, 'Partie', false);
    await prisma.noteEtudiant.create({ data: { epreuveId: epreuve.id, inscriptionId: notee.id, noteBrute: 9 } });

    const res = await service.etudiants(coursClasse.id, { ...PAGE, anneeId: annee.id }, titulaire);
    expect(res.data.map((e) => [e.nom, e.estActive])).toEqual([['Notée', false]]);
  });

  it('étudiants : pagination stable', async () => {
    const { titulaire, coursClasse, classeId } = await makeCoursClasse();
    const annee = await makeAnnee(2026);
    for (let i = 0; i < 3; i++) await inscrire(classeId, annee.id, 'Homonyme');
    const page = (n: number) =>
      service.etudiants(coursClasse.id, { page: n, limit: 2, anneeId: annee.id }, titulaire);
    const [p1, p2] = [await page(1), await page(2)];
    expect(p1.meta).toEqual({ total: 3, page: 1, limit: 2, totalPages: 2 });
    expect(new Set([...p1.data, ...p2.data].map((e) => e.inscriptionId)).size).toBe(3);
  });

  it('années : inscrits actifs ou lot de notes, la plus récente d’abord', async () => {
    const { titulaire, coursClasse, classeId } = await makeCoursClasse();
    const [a24, a25, a26, sansRien] = [
      await makeAnnee(2024),
      await makeAnnee(2025),
      await makeAnnee(2026),
      await makeAnnee(2027),
    ];
    await inscrire(classeId, a26.id, 'Active');
    await inscrire(classeId, a25.id, 'Inactive', false);
    await prisma.lotNotes.create({ data: { coursClasseId: coursClasse.id, anneeId: a24.id } });

    const res = await service.annees(coursClasse.id, PAGE, titulaire);
    expect(res.data.map((a) => a.id)).toEqual([a26.id, a24.id]);
    expect(res.data.map((a) => a.id)).not.toContain(sansRien.id);
  });

  it('un autre enseignant est refusé, sans trace de consultation ; cours-classe inconnu : 404', async () => {
    const { coursClasse } = await makeCoursClasse();
    const { titulaire: collegue } = await makeCoursClasse();
    const annee = await makeAnnee(2026);
    const query = { ...PAGE, anneeId: annee.id };

    await expect(service.etudiants(coursClasse.id, query, collegue)).rejects.toThrow(ForbiddenException);
    await expect(service.annees(coursClasse.id, PAGE, collegue)).rejects.toThrow(ForbiddenException);
    await expect(
      service.etudiants('00000000-0000-4000-8000-000000000000', query, collegue),
    ).rejects.toThrow(NotFoundException);
    expect(await prisma.auditLog.count()).toBe(0);
  });
});
