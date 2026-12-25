import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { StatsService } from './stats.service';

let prisma: PrismaClient;
let service: StatsService;

beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  service = new StatsService(prisma as never);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('StatsService.dashboard (bibliothèque, base réelle)', () => {
  it('base vide : tous les compteurs à 0', async () => {
    expect(await service.dashboard()).toEqual({
      totalOuvrages: 0,
      totalExemplaires: 0,
      exemplairesDisponibles: 0,
      empruntsEnCours: 0,
      empruntsEnRetard: 0,
      reservationsEnAttente: 0,
      totalAbonnes: 0,
      totalDocumentsAcademiques: 0,
    });
  });

  it('compte par statut, sans multiplier les lignes entre tables', async () => {
    const utilisateur = await prisma.utilisateur.create({
      data: { nom: 'Bah', prenom: 'Aïssatou', email: 'bah@t.local', motDePasseHash: 'x' },
    });
    const etudiant = await prisma.etudiant.create({
      data: { userId: utilisateur.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
    });
    const abonne = await prisma.abonne.create({
      data: { utilisateurId: utilisateur.id, typeAbonne: 'ENSEIGNANT' },
    });
    const section = await prisma.sectionBibliotheque.create({
      data: { code: 'SEC', nom: 'Section test' },
    });
    const ouvrages = await Promise.all(
      [
        { nombreExemplaires: 5, exemplairesDisponibles: 1 },
        { nombreExemplaires: 3, exemplairesDisponibles: 3 },
      ].map((stock, n) =>
        prisma.ouvrage.create({
          data: {
            ...stock,
            titre: `Ouvrage ${n}`,
            auteur: 'Auteur',
            editeur: 'Éditeur',
            anneeEdition: 2020,
            cote: `COTE-${n}`,
            salle: 'A',
            etagere: '1',
            sectionId: section.id,
          },
        }),
      ),
    );
    const ouvrageId = ouvrages[0].id;
    await prisma.emprunt.createMany({
      data: (['EN_COURS', 'EN_COURS', 'EN_COURS', 'EN_RETARD', 'RETOURNE'] as const).map(
        (statut) => ({
          ouvrageId,
          emprunteurId: utilisateur.id,
          dateRetourPrevue: new Date(Date.UTC(2027, 0, 1)),
          statut,
        }),
      ),
    });
    await prisma.reservation.createMany({
      data: (['EN_ATTENTE', 'EN_ATTENTE', 'ANNULEE'] as const).map((statut, n) => ({
        // Une seule réservation en attente par abonné et par ouvrage.
        ouvrageId: ouvrages[n % 2].id,
        abonneId: abonne.id,
        statut,
      })),
    });
    await prisma.documentAcademique.create({
      data: {
        type: 'MEMOIRE_MASTER',
        titre: 'Mémoire',
        anneeUniversitaire: '2025-2026',
        filiere: 'Didactique',
        niveau: 'M2',
        urlPdf: 'memoire.pdf',
        resume: 'Résumé',
        auteurId: etudiant.id,
      },
    });

    expect(await service.dashboard()).toEqual({
      totalOuvrages: 2,
      totalExemplaires: 8,
      exemplairesDisponibles: 4,
      empruntsEnCours: 3,
      empruntsEnRetard: 1,
      reservationsEnAttente: 2,
      totalAbonnes: 1,
      totalDocumentsAcademiques: 1,
    });
  });
});
