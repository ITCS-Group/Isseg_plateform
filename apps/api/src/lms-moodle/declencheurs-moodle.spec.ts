import { IssueCircuit, StatutAbandon, StatutDossier, StatutValidation } from '@prisma/client';
import { makeLoanRulesService } from '../../test/loan-rules-test';
import { AuditService } from '../common/audit/audit.service';
import { CONFIG_REGULARITE_SANS_PREUVE_INSCRIPTION } from '../../test/regularite-test';
import { UsersService } from '../identity/users/users.service';
import { CoursClasseService } from '../pedagogie/cours-classe/cours-classe.service';
import { lireConfigAbandon } from '../scolarite/abandon/abandon.config';
import { AbandonService } from '../scolarite/abandon/abandon.service';
import { RegistrationWorkflowService } from '../scolarite/registration/registration-workflow.service';
import { MOODLE_UTILISATEUR_SYNC } from './moodle-sync.events';
import { MoodleSyncService } from './moodle-sync.service';
import { makePerimetre } from '../../test/perimetre-test';

/**
 * Déclencheurs de la synchronisation Moodle dans les services métier
 * (B-10b) : chaque événement est écrit avec le client de la transaction
 * métier (`tx`, distinct du client racine), après la mutation.
 */

const ACTEUR = 'acteur-1';

/** MoodleSyncService espionné : seule la délégation est vérifiée ici. */
function makeMoodleEspion() {
  return {
    estActif: jest.fn().mockReturnValue(true),
    compteModifie: jest.fn().mockResolvedValue(1),
    coursClasseRattache: jest.fn().mockResolvedValue(4),
    etudiantActiveDansAnnee: jest.fn().mockResolvedValue(2),
    etudiantRetireDeAnnee: jest.fn().mockResolvedValue(2),
  };
}

// ── Comptes (UsersService, avec le vrai MoodleSyncService) ──────────────────

describe('déclencheur Moodle — comptes', () => {
  const compte = (nomRole: string) => ({
    id: 'user-1',
    nom: 'BAH',
    prenom: 'Awa',
    email: 'awa.bah@isseg.edu.gn',
    estActif: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    roles: [{ role: { id: 'role-1', nomRole } }],
  });

  function monter(actif: boolean, nomRole = 'ETUDIANT') {
    const tx = {
      utilisateur: {
        create: jest.fn().mockResolvedValue(compte(nomRole)),
        update: jest.fn().mockResolvedValue(compte(nomRole)),
      },
      utilisateurRole: { upsert: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      outboxEvent: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        // Aucun envoi antérieur du compte vers Moodle, sauf mention contraire.
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      utilisateur: { findUnique: jest.fn() },
      role: { findUnique: jest.fn().mockResolvedValue({ nomRole }) },
      $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)),
    };
    const service = new UsersService(
      prisma as never,
      new AuditService(),
      new MoodleSyncService({ actif, urlPublique: actif ? 'https://moodle.test' : null }),
    );
    return { tx, prisma, service };
  }

  it('création d’un compte ETUDIANT : aucun événement (envoyé seulement à l’inscription effective)', async () => {
    const { tx, prisma, service } = monter(true);
    prisma.utilisateur.findUnique.mockResolvedValue(null);
    await service.create(
      { nom: 'BAH', prenom: 'Awa', email: 'awa.bah@isseg.edu.gn', motDePasse: 'Motdepasse1!', roleIds: ['role-1'] },
      ACTEUR,
    );
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('modification du nom d’un compte ETUDIANT déjà envoyé vers Moodle : événement', async () => {
    const { tx, prisma, service } = monter(true);
    prisma.utilisateur.findUnique.mockResolvedValue(compte('ETUDIANT'));
    tx.outboxEvent.findFirst.mockResolvedValue({ id: 'evt-0' });
    await service.update('user-1', { nom: 'BAH-DIALLO' }, ACTEUR);
    expect(tx.outboxEvent.createMany).toHaveBeenCalledTimes(1);
  });

  it('création d’un compte ENSEIGNANT : MOODLE_UTILISATEUR_SYNC écrit dans la transaction', async () => {
    const { tx, prisma, service } = monter(true, 'ENSEIGNANT');
    prisma.utilisateur.findUnique.mockResolvedValue(null);

    await service.create(
      { nom: 'BAH', prenom: 'Awa', email: 'awa.bah@isseg.edu.gn', motDePasse: 'Motdepasse1!', roleIds: ['role-1'] },
      ACTEUR,
    );

    expect(tx.outboxEvent.createMany).toHaveBeenCalledTimes(1);
    expect(tx.outboxEvent.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        eventType: MOODLE_UTILISATEUR_SYNC,
        aggregateId: 'user-1',
        payload: { idnumber: 'user-1', email: 'awa.bah@isseg.edu.gn', prenom: 'Awa', nom: 'BAH' },
      }),
    ]);
    // Écrit après la création du compte, dans la même transaction.
    expect(tx.outboxEvent.createMany.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.utilisateur.create.mock.invocationCallOrder[0],
    );
  });

  it('création d’un compte SCOLARITE : aucun événement', async () => {
    const { tx, prisma, service } = monter(true, 'SCOLARITE');
    prisma.utilisateur.findUnique.mockResolvedValue(null);
    await service.create(
      { nom: 'BAH', prenom: 'Awa', email: 'awa.bah@isseg.edu.gn', motDePasse: 'Motdepasse1!' },
      ACTEUR,
    );
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('option désactivée : création strictement inchangée, aucun événement', async () => {
    const { tx, prisma, service } = monter(false);
    prisma.utilisateur.findUnique.mockResolvedValue(null);
    await service.create(
      { nom: 'BAH', prenom: 'Awa', email: 'awa.bah@isseg.edu.gn', motDePasse: 'Motdepasse1!' },
      ACTEUR,
    );
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('modification du nom d’un compte ENSEIGNANT : événement', async () => {
    const { tx, prisma, service } = monter(true, 'ENSEIGNANT');
    prisma.utilisateur.findUnique.mockResolvedValue(compte('ENSEIGNANT'));
    await service.update('user-1', { nom: 'BAH-DIALLO' }, ACTEUR);
    expect(tx.outboxEvent.createMany).toHaveBeenCalledTimes(1);
  });

  it('modification de estActif seul : aucun champ repris dans Moodle, aucun événement', async () => {
    const { tx, prisma, service } = monter(true);
    prisma.utilisateur.findUnique.mockResolvedValue(compte('ETUDIANT'));
    await service.update('user-1', { estActif: false }, ACTEUR);
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('attribution du rôle ENSEIGNANT : événement', async () => {
    const { tx, prisma, service } = monter(true, 'ENSEIGNANT');
    prisma.utilisateur.findUnique.mockResolvedValue(compte('SCOLARITE'));
    await service.assignRole('user-1', 'role-1', ACTEUR);
    expect(tx.outboxEvent.createMany).toHaveBeenCalledTimes(1);
  });
});

// ── Cours-classe ─────────────────────────────────────────────────────────────

describe('déclencheur Moodle — cours-classe rattaché', () => {
  it('création : coursClasseRattache(tx, id) après la création et l’audit', async () => {
    const row = {
      id: 'cc-1',
      coursId: 'cours-1',
      classeId: 'classe-1',
      createdAt: new Date(),
      cours: { codeCours: 'C', titre: 'T' },
      classe: { codeClasse: 'K', libelle: 'L', niveau: 'L1' },
    };
    const tx = {
      coursClasse: { create: jest.fn().mockResolvedValue(row) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      coursScenarise: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cours-1', statutValidation: StatutValidation.APPROUVE }),
      },
      classe: { findUnique: jest.fn().mockResolvedValue({ id: 'classe-1' }) },
      coursClasse: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)),
    };
    const moodle = makeMoodleEspion();
    const service = new CoursClasseService(prisma as never, new AuditService(), moodle as never, makePerimetre({}));

    await service.create({ coursId: 'cours-1', classeId: 'classe-1' }, ACTEUR);

    expect(moodle.coursClasseRattache).toHaveBeenCalledWith(tx, 'cc-1');
    expect(moodle.coursClasseRattache.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.auditLog.create.mock.invocationCallOrder[0],
    );
  });
});

// ── Inscription validée (dossier → INSCRIT) ──────────────────────────────────

describe('déclencheur Moodle — inscription validée', () => {
  function monter(statutDossier: StatutDossier) {
    const tx = {
      dossierInscription: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'dossier-1',
          etudiantId: 'etu-1',
          anneeId: 'annee-1',
          classeId: 'classe-1',
          statutDossier,
          version: 1,
          etudiant: { id: 'etu-1', matriculeUnique: 'ISSEG-2026-0001', userId: 'user-etu-1' },
          anneeUniversitaire: { id: 'annee-1', dateDebut: new Date(Date.UTC(2026, 8, 1)) },
          classe: { niveau: 'L1' },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      abonne: { upsert: jest.fn().mockResolvedValue({}) },
      inscription: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'insc-1' }),
      },
      registrationHistory: { create: jest.fn().mockResolvedValue({}) },
      outboxEvent: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)) };
    const moodle = makeMoodleEspion();
    const service = new RegistrationWorkflowService(
      prisma as never,
      new AuditService(),
      makeLoanRulesService(),
      moodle as never,
      CONFIG_REGULARITE_SANS_PREUVE_INSCRIPTION,
    );
    return { tx, moodle, service };
  }

  it('EN_TRAITEMENT → INSCRIT : etudiantActiveDansAnnee(tx, étudiant, année)', async () => {
    const { tx, moodle, service } = monter(StatutDossier.EN_TRAITEMENT);
    await service.register('dossier-1', ACTEUR, { expectedVersion: 1 });
    expect(moodle.etudiantActiveDansAnnee).toHaveBeenCalledWith(tx, 'etu-1', 'annee-1');
    expect(moodle.etudiantActiveDansAnnee.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.dossierInscription.updateMany.mock.invocationCallOrder[0],
    );
    // Moodle lit l'inscription de l'année : elle existe déjà.
    expect(moodle.etudiantActiveDansAnnee.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.inscription.create.mock.invocationCallOrder[0],
    );
  });

  it('autre transition (soumission) : aucun déclenchement', async () => {
    const { moodle, service } = monter(StatutDossier.BROUILLON);
    await service.submit('dossier-1', ACTEUR, { expectedVersion: 1 });
    expect(moodle.etudiantActiveDansAnnee).not.toHaveBeenCalled();
  });
});

// ── Abandon et reprise ───────────────────────────────────────────────────────

describe('déclencheur Moodle — abandon et reprise', () => {
  const ligne = (statut: StatutAbandon) => ({
    id: 'ab-1',
    etudiantId: 'etu-1',
    anneeId: 'annee-1',
    statut,
    decideParId: null,
    etudiant: { userId: 'etu-user-1' },
  });

  /** Fin du circuit REPRISE_COURS (S-07) : la reprise n'est plus décidée directement. */
  const issue = (decision: IssueCircuit) => ({
    instanceId: 'instance-1',
    circuit: 'REPRISE_COURS',
    entity: 'Abandon',
    entityId: 'ab-1',
    statut: 'TERMINE' as const,
    issue: decision,
    acteurId: ACTEUR,
  });

  function monter(statutCourant: StatutAbandon) {
    const tx = {
      inscription: {
        findUnique: jest.fn().mockResolvedValue({ id: 'insc-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      abandon: {
        create: jest.fn().mockResolvedValue(ligne(StatutAbandon.CONSTATE)),
        findUnique: jest.fn().mockResolvedValue(ligne(statutCourant)),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(ligne(statutCourant)),
      },
      decisionCircuit: { findFirst: jest.fn().mockResolvedValue(null) },
      instanceCircuit: { findUnique: jest.fn().mockResolvedValue({ initiateurId: 'etu-user-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)) };
    const moodle = makeMoodleEspion();
    const service = new AbandonService(
      prisma as never,
      new AuditService(),
      moodle as never,
      {} as never,
      { notifier: jest.fn() } as never,
      lireConfigAbandon({}),
    );
    return { tx, moodle, service };
  }

  it('signalement : désinscription (tx, étudiant, année) après désactivation de l’inscription', async () => {
    const { tx, moodle, service } = monter(StatutAbandon.CONSTATE);
    await service.signaler({ etudiantId: 'etu-1', anneeId: 'annee-1' }, ACTEUR);
    expect(moodle.etudiantRetireDeAnnee).toHaveBeenCalledWith(tx, 'etu-1', 'annee-1');
    expect(moodle.etudiantRetireDeAnnee.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.inscription.update.mock.invocationCallOrder[0],
    );
  });

  it('reprise accordée (issue du circuit) : réinscription (tx, étudiant, année)', async () => {
    const { tx, moodle, service } = monter(StatutAbandon.REPRISE_DEMANDEE);
    await service.appliquerIssueReprise(tx as never, issue(IssueCircuit.ACCORDE));
    expect(moodle.etudiantActiveDansAnnee).toHaveBeenCalledWith(tx, 'etu-1', 'annee-1');
  });

  it('reprise refusée (issue du circuit) : aucun déclenchement', async () => {
    const { tx, moodle, service } = monter(StatutAbandon.REPRISE_DEMANDEE);
    await service.appliquerIssueReprise(tx as never, issue(IssueCircuit.REFUSE));
    expect(moodle.etudiantActiveDansAnnee).not.toHaveBeenCalled();
    expect(moodle.etudiantRetireDeAnnee).not.toHaveBeenCalled();
  });
});
