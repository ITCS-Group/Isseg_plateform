import { NotFoundException } from '@nestjs/common';
import { PrismaClient, StatutAbandon } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST, constaterPaiementTest } from '../../../test/regularite-test';
import { AuditService } from '../../common/audit/audit.service';
import { RegularityService } from './regularity.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let service: RegularityService;

/** Étudiant avec une inscription active (sans preuve de paiement). */
async function makeEtudiantInscrit() {
  const matricule = uid('ISSEG-2026');
  const user = await prisma.utilisateur.create({
    data: { nom: 'Etu', prenom: 'Diant', email: uid('etu') + '@t.local', motDePasseHash: 'x' },
  });
  const agent = await prisma.utilisateur.create({
    data: { nom: 'Agent', prenom: 'Scol', email: uid('scol') + '@t.local', motDePasseHash: 'x' },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: user.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)), matriculeUnique: matricule },
  });
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filiere test' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe test', niveau: 'L1', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });
  const inscription = await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id, estActive: true },
  });
  const cle = { etudiantId: etudiant.id, anneeId: annee.id, classeId: classe.id };
  return { matricule, etudiant, annee, classe, inscription, agent, cle };
}

beforeAll(() => {
  prisma = createTestPrisma();
  service = new RegularityService(prisma as never, new AuditService(), CONFIG_REGULARITE_TEST);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — RegularityService (isseg_test, S-01b)', () => {
  it('étudiant introuvable → NotFoundException', async () => {
    await expect(service.checkRegularity('ISSEG-INCONNU')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('preuve de paiement en vigueur → régulier, date de paiement du reçu', async () => {
    const e = await makeEtudiantInscrit();
    await constaterPaiementTest(prisma, e.cle, e.agent.id, new Date(Date.UTC(2026, 9, 5)));

    expect(await service.checkRegularity(e.matricule)).toEqual({
      isRegular: true,
      lastPaymentDate: new Date(Date.UTC(2026, 9, 5)),
    });
  });

  it('sans preuve, ou preuve annulée → non régulier', async () => {
    const e = await makeEtudiantInscrit();
    expect((await service.checkRegularity(e.matricule)).isRegular).toBe(false);

    const { preuveId } = await constaterPaiementTest(prisma, e.cle, e.agent.id);
    expect((await service.checkRegularity(e.matricule)).isRegular).toBe(true);

    await prisma.preuvePaiementParcoursup.update({
      where: { id: preuveId },
      data: {
        annuleeLe: new Date(),
        annuleeParId: e.agent.id,
        motifAnnulation: 'Reçu mal saisi',
        referenceEnVigueur: null,
        dossierEnVigueurId: null,
      },
    });
    expect(await service.checkRegularity(e.matricule)).toMatchObject({
      isRegular: false,
      reason: expect.stringContaining('Aucune preuve de paiement Parcoursup'),
    });
  });

  it("la preuve d'une autre année ne compte pas", async () => {
    const e = await makeEtudiantInscrit();
    const autreAnnee = await prisma.anneeUniversitaire.create({
      data: {
        libelle: uid('AU'),
        dateDebut: new Date(Date.UTC(2025, 8, 1)),
        dateFin: new Date(Date.UTC(2026, 5, 1)),
      },
    });
    await constaterPaiementTest(prisma, { ...e.cle, anneeId: autreAnnee.id }, e.agent.id);

    expect((await service.checkRegularity(e.matricule)).isRegular).toBe(false);
  });

  it('abandon constaté sur l’année → non régulier ; reprise accordée → régulier', async () => {
    const e = await makeEtudiantInscrit();
    await constaterPaiementTest(prisma, e.cle, e.agent.id);
    const abandon = await prisma.abandon.create({
      data: { etudiantId: e.etudiant.id, anneeId: e.annee.id, signaleParId: e.agent.id },
    });

    expect(await service.checkRegularity(e.matricule)).toMatchObject({
      isRegular: false,
      reason: expect.stringContaining('CONSTATE'),
    });

    await prisma.abandon.update({
      where: { id: abandon.id },
      data: { statut: StatutAbandon.REPRISE_ACCORDEE },
    });
    expect((await service.checkRegularity(e.matricule)).isRegular).toBe(true);
  });

  it('inscription non active ignorée → non régulier (aucune inscription active)', async () => {
    const e = await makeEtudiantInscrit();
    await constaterPaiementTest(prisma, e.cle, e.agent.id);
    await prisma.inscription.update({ where: { id: e.inscription.id }, data: { estActive: false } });

    expect(await service.checkRegularity(e.matricule)).toEqual({
      isRegular: false,
      reason: 'Aucune inscription active trouvée pour cet étudiant.',
    });
  });
});
