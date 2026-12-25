import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { EtudiantService } from './etudiant.service';

let prisma: PrismaClient;
let service: EtudiantService;

async function creerEtudiant(
  nom: string,
  prenom: string,
  matriculeUnique: string | null = null,
  ine: string | null = null,
) {
  await prisma.etudiant.create({
    data: {
      matriculeUnique,
      ine,
      dateNaissance: new Date(Date.UTC(2000, 0, 1)),
      utilisateur: {
        create: { nom, prenom, email: `${nom}.${prenom}@t.local`, motDePasseHash: 'x' },
      },
    },
  });
}

beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  service = new EtudiantService(prisma as never, {} as never, {} as never);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  await creerEtudiant('Diallo', 'Mariama', 'ISSEG-2026-0001', 'INE-77');
  await creerEtudiant('Diallo', 'Alpha');
  await creerEtudiant('Bah', 'Diallou', 'ISSEG-2026-0002');
  await creerEtudiant('Camara', 'Fatou');
  // Compte sans fiche étudiant : jamais dans les résultats.
  await prisma.utilisateur.create({
    data: { nom: 'Diallo', prenom: 'Agent', email: 'agent@t.local', motDePasseHash: 'x' },
  });
});

describe('EtudiantService.findAll — recherche (base réelle)', () => {
  const chercher = async (q: string, page = 1, limit = 20) => {
    const { data, meta } = await service.findAll({ page, limit, q });
    return { noms: data.map((e) => `${e.nom} ${e.prenom}`), total: meta.total };
  };

  it('nom ou prénom, casse ignorée, trié par nom puis prénom, une ligne par étudiant', async () => {
    expect(await chercher('DIALLO')).toEqual({
      noms: ['Bah Diallou', 'Diallo Alpha', 'Diallo Mariama'],
      total: 3,
    });
  });

  it('matricule et INE', async () => {
    expect((await chercher('2026-0002')).noms).toEqual(['Bah Diallou']);
    expect((await chercher('ine-77')).noms).toEqual(['Diallo Mariama']);
  });

  it('le total reste exact au-delà de la dernière page', async () => {
    expect(await chercher('diallo', 2, 2)).toEqual({ noms: ['Diallo Mariama'], total: 3 });
    expect(await chercher('diallo', 9, 2)).toEqual({ noms: [], total: 3 });
  });

  it('le texte recherché est une donnée, jamais du SQL', async () => {
    expect(await chercher(`x' OR '1'='1`)).toEqual({ noms: [], total: 0 });
  });

  it('même forme de ligne que la liste sans recherche', async () => {
    const parRecherche = await service.findAll({ page: 1, limit: 20, q: 'a' });
    expect(parRecherche).toEqual(await service.findAll({ page: 1, limit: 20 }));
  });
});

describe('EtudiantService.mesInscriptions (base réelle)', () => {
  it('ne renvoie que les inscriptions du compte, année la plus récente d’abord, paginées', async () => {
    const [mariama, alpha] = await Promise.all(
      ['Mariama', 'Alpha'].map((prenom) =>
        prisma.etudiant.findFirstOrThrow({ where: { utilisateur: { nom: 'Diallo', prenom } } }),
      ),
    );
    const filiere = await prisma.filiere.create({ data: { code: 'F1', nom: 'Filière 1' } });
    const inscrire = async (etudiantId: string, debut: number, niveau: string) => {
      const libelle = `${debut}-${debut + 1}`;
      const annee = await prisma.anneeUniversitaire.upsert({
        where: { libelle },
        update: {},
        create: {
          libelle,
          dateDebut: new Date(Date.UTC(debut, 9, 1)),
          dateFin: new Date(Date.UTC(debut + 1, 6, 1)),
        },
      });
      const classe = await prisma.classe.upsert({
        where: { codeClasse: niveau },
        update: {},
        create: { codeClasse: niveau, libelle: `Classe ${niveau}`, niveau, filiereId: filiere.id },
      });
      await prisma.inscription.create({ data: { etudiantId, classeId: classe.id, anneeId: annee.id } });
      return annee.id;
    };
    // Créées dans le désordre : l'ordre rendu est celui des années.
    const recente = await inscrire(mariama.id, 2026, 'L2');
    const ancienne = await inscrire(mariama.id, 2025, 'L1');
    await inscrire(alpha.id, 2026, 'L3');

    const page = await service.mesInscriptions(mariama.userId, { page: 1, limit: 20 });
    expect(page.meta.total).toBe(2);
    expect(page.data).toEqual([
      { anneeId: recente, anneeLibelle: '2026-2027', classeLibelle: 'Classe L2', niveau: 'L2', filiereNom: 'Filière 1' },
      { anneeId: ancienne, anneeLibelle: '2025-2026', classeLibelle: 'Classe L1', niveau: 'L1', filiereNom: 'Filière 1' },
    ]);
    const deuxieme = await service.mesInscriptions(mariama.userId, { page: 2, limit: 1 });
    expect(deuxieme.data.map((i) => i.anneeId)).toEqual([ancienne]);
  });

  it('compte sans fiche étudiant : liste vide', async () => {
    const agent = await prisma.utilisateur.findUniqueOrThrow({ where: { email: 'agent@t.local' } });
    expect(await service.mesInscriptions(agent.id, { page: 1, limit: 20 })).toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
  });
});
