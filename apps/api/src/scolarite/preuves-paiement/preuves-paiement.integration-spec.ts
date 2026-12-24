import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient, StatutDossier } from '@prisma/client';
import { makeLoanRulesService } from '../../../test/loan-rules-test';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { createTestPrisma, resetMatriculeSequence, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST } from '../../../test/regularite-test';
import { AuditService } from '../../common/audit/audit.service';
import { RegistrationWorkflowService } from '../registration/registration-workflow.service';
import { RegularityService } from '../regularity/regularity.service';
import { PreuvesPaiementService } from './preuves-paiement.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let service: PreuvesPaiementService;
let workflow: RegistrationWorkflowService;
let regularite: RegularityService;

const RECU = { referenceRecu: 'PSG-2026-000123', datePaiement: '2026-10-05', montant: 250000 };

async function dossier(statut: StatutDossier = StatutDossier.EN_TRAITEMENT) {
  const agent = await prisma.utilisateur.create({
    data: { nom: 'Agent', prenom: 'Scol', email: uid('scol') + '@t.local', motDePasseHash: 'x' },
  });
  const user = await prisma.utilisateur.create({
    data: { nom: 'Etu', prenom: 'Diant', email: uid('etu') + '@t.local', motDePasseHash: 'x' },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: user.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
  });
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filiere' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe', niveau: 'L1', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });
  const d = await prisma.dossierInscription.create({
    data: {
      etudiantId: etudiant.id,
      anneeId: annee.id,
      classeId: classe.id,
      documentsFournis: [],
      statutDossier: statut,
    },
  });
  return { agent, etudiant, classe, annee, dossier: d };
}

const audits = (entityId: string) =>
  prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' } });

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  service = new PreuvesPaiementService(prisma as never, audit);
  workflow = new RegistrationWorkflowService(
    prisma as never,
    audit,
    makeLoanRulesService(),
    makeMoodleSyncInactif(),
    CONFIG_REGULARITE_TEST,
  );
  regularite = new RegularityService(prisma as never, audit, CONFIG_REGULARITE_TEST);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  await resetMatriculeSequence(prisma);
});

describe('Intégration — preuves de paiement Parcoursup (S-01b)', () => {
  it('constat : preuve en vigueur, audit CREATE avec la référence', async () => {
    const { agent, dossier: d } = await dossier();

    const preuve = await service.constater(d.id, RECU, agent.id);

    expect(preuve).toMatchObject({
      dossierId: d.id,
      referenceRecu: 'PSG-2026-000123',
      datePaiement: '2026-10-05',
      montant: 250000,
      enVigueur: true,
      annuleeLe: null,
      nouveau: true,
    });
    const [journal] = await audits(preuve.id);
    expect(journal).toMatchObject({
      action: 'CREATE',
      entity: 'PreuvePaiementParcoursup',
      utilisateurId: agent.id,
      details: {
        dossierId: d.id,
        referenceRecu: 'PSG-2026-000123',
        datePaiement: '2026-10-05',
        montant: 250000,
      },
    });
  });

  it('idempotence : même reçu sur le même dossier → même preuve, aucune écriture', async () => {
    const { agent, dossier: d } = await dossier();
    const a = await service.constater(d.id, RECU, agent.id);
    const b = await service.constater(d.id, RECU, agent.id);

    expect(b).toMatchObject({ id: a.id, nouveau: false });
    expect(await prisma.preuvePaiementParcoursup.count()).toBe(1);
    expect(await audits(a.id)).toHaveLength(1);
  });

  it('conflits : même reçu avec d’autres données, sur un autre dossier, seconde preuve sur un dossier', async () => {
    const un = await dossier();
    const deux = await dossier();
    await service.constater(un.dossier.id, RECU, un.agent.id);

    await expect(service.constater(un.dossier.id, { ...RECU, montant: 300000 }, un.agent.id)).rejects.toThrow(
      /autre date ou un autre montant/,
    );
    await expect(service.constater(deux.dossier.id, RECU, deux.agent.id)).rejects.toThrow(/un autre dossier/);
    await expect(
      service.constater(un.dossier.id, { ...RECU, referenceRecu: 'PSG-2026-000999' }, un.agent.id),
    ).rejects.toThrow(/déjà une preuve de paiement en vigueur/);
    expect(await prisma.preuvePaiementParcoursup.count()).toBe(1);
  });

  it('même reçu constaté en même temps sur deux dossiers : un seul réussit', async () => {
    const un = await dossier();
    const deux = await dossier();

    const resultats = await Promise.allSettled([
      service.constater(un.dossier.id, RECU, un.agent.id),
      service.constater(deux.dossier.id, RECU, deux.agent.id),
    ]);

    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const echec = resultats.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(echec.reason).toBeInstanceOf(ConflictException);
    expect(await prisma.preuvePaiementParcoursup.count()).toBe(1);
  });

  it.each([StatutDossier.BROUILLON, StatutDossier.SOUMIS, StatutDossier.REJETE])(
    'dossier %s : preuve non recevable (422)',
    async (statut) => {
      const { agent, dossier: d } = await dossier(statut);
      await expect(service.constater(d.id, RECU, agent.id)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    },
  );

  it('dossier déjà INSCRIT : régularisation acceptée', async () => {
    const { agent, dossier: d } = await dossier(StatutDossier.INSCRIT);
    await expect(service.constater(d.id, RECU, agent.id)).resolves.toMatchObject({ nouveau: true });
  });

  it('date de paiement future refusée (422), dossier inconnu (404)', async () => {
    const { agent, dossier: d } = await dossier();
    const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await expect(service.constater(d.id, { ...RECU, datePaiement: demain }, agent.id)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(
      service.constater('00000000-0000-4000-8000-000000000000', RECU, agent.id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('annulation motivée : la référence et le dossier sont libérés, la preuve reste tracée', async () => {
    const un = await dossier();
    const deux = await dossier();
    const preuve = await service.constater(un.dossier.id, RECU, un.agent.id);

    const annulee = await service.annuler(
      un.dossier.id,
      preuve.id,
      { motif: 'Reçu d’un autre étudiant' },
      un.agent.id,
    );
    expect(annulee).toMatchObject({ enVigueur: false, motifAnnulation: 'Reçu d’un autre étudiant' });
    expect(annulee.annuleeLe).not.toBeNull();

    // Ressaisie du même reçu sur le bon dossier, et nouveau reçu sur le premier.
    await expect(service.constater(deux.dossier.id, RECU, deux.agent.id)).resolves.toMatchObject({
      nouveau: true,
    });
    await expect(
      service.constater(un.dossier.id, { ...RECU, referenceRecu: 'PSG-2026-000777' }, un.agent.id),
    ).resolves.toMatchObject({ nouveau: true });

    expect(await prisma.preuvePaiementParcoursup.count()).toBe(3);
    const journal = await audits(preuve.id);
    expect(journal.map((j) => j.action)).toEqual(['CREATE', 'UPDATE']);
    expect(journal[1].details).toMatchObject({ annulation: true, motif: 'Reçu d’un autre étudiant' });

    await expect(
      service.annuler(un.dossier.id, preuve.id, { motif: 'Deuxième annulation' }, un.agent.id),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.annuler(deux.dossier.id, preuve.id, { motif: 'Mauvais dossier' }, un.agent.id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('la base refuse une annulation incohérente (contrainte CHECK)', async () => {
    const { agent, dossier: d } = await dossier();
    const preuve = await service.constater(d.id, RECU, agent.id);
    await expect(
      prisma.preuvePaiementParcoursup.update({ where: { id: preuve.id }, data: { annuleeLe: new Date() } }),
    ).rejects.toThrow();
  });

  it('la base refuse une preuve en vigueur sans copie d’unicité (contrainte CHECK)', async () => {
    const { agent, dossier: d } = await dossier();
    const preuve = await service.constater(d.id, RECU, agent.id);
    const maj = (data: { referenceEnVigueur?: null; dossierEnVigueurId?: null }) =>
      prisma.preuvePaiementParcoursup.update({ where: { id: preuve.id }, data });
    await expect(maj({ referenceEnVigueur: null })).rejects.toThrow();
    await expect(maj({ dossierEnVigueurId: null })).rejects.toThrow();
    await expect(
      prisma.preuvePaiementParcoursup.create({
        data: {
          dossierId: d.id,
          referenceRecu: 'PSG-2026-999999',
          datePaiement: new Date(Date.UTC(2026, 9, 5)),
          saisieParId: agent.id,
        },
      }),
    ).rejects.toThrow();
  });

  it('liste paginée (en vigueur et annulées), consultation journalisée', async () => {
    const { agent, dossier: d } = await dossier();
    const p1 = await service.constater(d.id, RECU, agent.id);
    await service.annuler(d.id, p1.id, { motif: 'Montant mal saisi' }, agent.id);
    await service.constater(d.id, { ...RECU, montant: 200000 }, agent.id);

    const page = await service.lister(d.id, { page: 1, limit: 1 }, agent.id);
    expect(page.meta).toEqual({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(page.data).toHaveLength(1);

    const lecture = await prisma.auditLog.findFirst({ where: { entityId: d.id, action: 'READ' } });
    expect(lecture).toMatchObject({ entity: 'DossierInscription', details: { objet: 'preuves-paiement' } });
  });
});

describe('Intégration — INSCRIT exige une preuve en vigueur (S-01b)', () => {
  it('sans preuve : 422, dossier inchangé ; avec preuve : inscrit et régulier', async () => {
    const { agent, etudiant, classe, annee, dossier: d } = await dossier();

    await expect(workflow.register(d.id, agent.id, { expectedVersion: 1 })).rejects.toThrow(
      /Preuve de paiement Parcoursup non constatée/,
    );
    expect((await prisma.dossierInscription.findUniqueOrThrow({ where: { id: d.id } })).statutDossier).toBe(
      StatutDossier.EN_TRAITEMENT,
    );

    await service.constater(d.id, RECU, agent.id);
    const res = await workflow.register(d.id, agent.id, { expectedVersion: 1 });
    expect(res.toStatus).toBe(StatutDossier.INSCRIT);

    // Régularité de bout en bout : la transition a créé l'inscription de l'année.
    expect(await prisma.inscription.findUniqueOrThrow({ where: { id: res.inscriptionId } })).toMatchObject({
      etudiantId: etudiant.id,
      classeId: classe.id,
      anneeId: annee.id,
      estActive: true,
    });
    expect(await regularite.checkRegularity(res.matricule as string)).toEqual({
      isRegular: true,
      lastPaymentDate: new Date(Date.UTC(2026, 9, 5)),
    });
  });

  it('preuve annulée : 422', async () => {
    const { agent, dossier: d } = await dossier();
    const preuve = await service.constater(d.id, RECU, agent.id);
    await service.annuler(d.id, preuve.id, { motif: 'Reçu illisible, à revoir' }, agent.id);

    await expect(workflow.register(d.id, agent.id, { expectedVersion: 1 })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('annulation concurrente du passage à INSCRIT : jamais d’inscrit sans preuve en vigueur', async () => {
    const { agent, dossier: d } = await dossier();
    const preuve = await service.constater(d.id, RECU, agent.id);

    await Promise.allSettled([
      workflow.register(d.id, agent.id, { expectedVersion: 1 }),
      service.annuler(d.id, preuve.id, { motif: 'Annulation concurrente' }, agent.id),
    ]);

    const final = await prisma.dossierInscription.findUniqueOrThrow({ where: { id: d.id } });
    const enVigueur = await prisma.preuvePaiementParcoursup.count({ where: { dossierEnVigueurId: d.id } });
    // Soit l'inscription est passée avant l'annulation (preuve ensuite annulée,
    // étudiant irrégulier jusqu'à une nouvelle preuve), soit elle a été refusée.
    if (final.statutDossier === StatutDossier.EN_TRAITEMENT) expect(enVigueur).toBe(0);
    expect([StatutDossier.INSCRIT, StatutDossier.EN_TRAITEMENT]).toContain(final.statutDossier);
  });
});
