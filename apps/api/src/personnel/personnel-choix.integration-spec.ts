import { PrismaClient } from '@prisma/client';
import { makePerimetre } from '../../test/perimetre-test';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { PersonnelService } from './personnel.service';

/**
 * Listes de choix du référentiel du personnel (B-02) sur une vraie base :
 * comptes qui peuvent recevoir une fiche, départements de rattachement.
 */
describe('PersonnelService — listes de choix', () => {
  let prisma: PrismaClient;
  let service: PersonnelService;
  let seq = 0;

  const compte = (nom: string, prenom: string, estActif = true) =>
    prisma.utilisateur.create({
      data: { nom, prenom, email: `${nom}.${seq++}@t.local`.toLowerCase(), motDePasseHash: 'x', estActif },
    });

  beforeAll(async () => {
    prisma = await createTestPrisma();
    service = new PersonnelService(prisma as never, new AuditService(), makePerimetre({}));
  });
  beforeEach(() => truncateAll(prisma));
  afterAll(() => prisma.$disconnect());

  it('ne propose que les comptes actifs sans fiche, étudiants écartés, sans donnée sensible', async () => {
    const libre = await compte('Camara', 'Aïssatou');
    await compte('Diallo', 'Parti', false);
    const agent = await compte('Bah', 'Moussa');
    await prisma.personnel.create({
      data: { userId: agent.id, matricule: 'P-1', poste: 'Agent', dateEmbauche: new Date('2020-01-01') },
    });
    const etudiant = await compte('Sylla', 'Étudiante');
    await prisma.etudiant.create({
      data: { userId: etudiant.id, matriculeUnique: 'E-1', dateNaissance: new Date('2002-01-01') },
    });

    const page = await service.comptesDisponibles({ page: 1, limit: 20 });

    expect(page).toEqual({
      data: [{ id: libre.id, nom: 'Camara', prenom: 'Aïssatou', email: libre.email }],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });
  });

  it('recherche sur le nom, le prénom ou l’e-mail, et pagine', async () => {
    const a = await compte('Camara', 'Aïssatou');
    const b = await compte('Barry', 'Camille');
    await compte('Soumah', 'Kadiatou');

    const cam = await service.comptesDisponibles({ page: 1, limit: 20, q: ' cam ' });
    expect(cam.data.map((c) => c.id)).toEqual([b.id, a.id]);
    const mail = await service.comptesDisponibles({ page: 1, limit: 20, q: a.email });
    expect(mail.data.map((c) => c.id)).toEqual([a.id]);
    const page2 = await service.comptesDisponibles({ page: 2, limit: 2 });
    expect(page2.data).toHaveLength(1);
    expect(page2.meta).toEqual({ total: 3, page: 2, limit: 2, totalPages: 2 });
  });

  it('départements : identifiant et nom, triés par nom', async () => {
    const z = await prisma.departement.create({ data: { code: 'Z', nom: 'Sciences', description: '' } });
    const l = await prisma.departement.create({ data: { code: 'L', nom: 'Langue', description: '' } });

    const page = await service.departements({ page: 1, limit: 20 });

    expect(page.data).toEqual([
      { id: l.id, nom: 'Langue' },
      { id: z.id, nom: 'Sciences' },
    ]);
  });
});
