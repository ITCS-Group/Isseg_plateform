import { StatutDossier, StatutValidation } from '@prisma/client';
import {
  MOODLE_CATEGORIE_SYNC,
  MOODLE_COURS_SYNC,
  MOODLE_DESINSCRIPTION_SYNC,
  MOODLE_INSCRIPTION_SYNC,
  MOODLE_UTILISATEUR_SYNC,
} from './moodle-sync.events';
import {
  ecrireEvenementsMoodle,
  filtreEtudiantsActifsDeClasse,
  MoodleSyncService,
} from './moodle-sync.service';

// ── Mock du client de transaction ────────────────────────────────────────────

function makeTx() {
  return {
    outboxEvent: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    coursClasse: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    etudiant: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    inscription: { findUnique: jest.fn().mockResolvedValue(null) },
    dossierInscription: { findUnique: jest.fn().mockResolvedValue(null) },
    utilisateur: { findUnique: jest.fn() },
    anneeUniversitaire: { findFirst: jest.fn().mockResolvedValue({ id: 'annee-active' }) },
  };
}
type TxMock = ReturnType<typeof makeTx>;

/** Client qui échoue au moindre accès : prouve l'absence de toute requête. */
const TX_INTERDIT = new Proxy(
  {},
  {
    get: (_cible, propriete) => {
      throw new Error(`Accès inattendu au client Prisma : ${String(propriete)}`);
    },
  },
);

interface LigneOutbox {
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

/** Événements écrits, dans l'ordre, toutes requêtes confondues. */
function ecrits(tx: TxMock): LigneOutbox[] {
  return tx.outboxEvent.createMany.mock.calls.flatMap(
    (appel: [{ data: LigneOutbox[] }]) => appel[0].data,
  );
}

const ENSEIGNANT = { id: 'user-ens', email: 'ens@isseg.edu.gn', nom: 'CAMARA', prenom: 'Fodé' };
const ETU_1 = { id: 'user-etu-1', email: 'etu1@isseg.edu.gn', nom: 'BAH', prenom: 'Awa' };
const ETU_2 = { id: 'user-etu-2', email: 'etu2@isseg.edu.gn', nom: 'SOW', prenom: 'Ibrahima' };

function makeCoursClasse(statut: StatutValidation = StatutValidation.APPROUVE) {
  return {
    id: 'cc-1',
    classeId: 'classe-1',
    cours: {
      codeCours: 'SEDU-L3-S1-101',
      titre: 'Psychologie',
      description: 'Résumé',
      statutValidation: statut,
      enseignant: { personnel: { utilisateur: ENSEIGNANT } },
    },
    classe: {
      codeClasse: 'SEDU-L3-A',
      libelle: 'L3 A',
      filiereId: 'filiere-1',
      filiere: { id: 'filiere-1', nom: 'Sciences de l’éducation' },
    },
  };
}

const actif = () => new MoodleSyncService({ actif: true, urlPublique: 'https://moodle.test' });

describe('MoodleSyncService — option désactivée', () => {
  const service = new MoodleSyncService({ actif: false, urlPublique: null });
  const tx = TX_INTERDIT as never;

  it('estActif() renvoie false', () => {
    expect(service.estActif()).toBe(false);
  });

  it('aucune méthode ne lit ni n’écrit en base', async () => {
    await expect(
      service.compteModifie(tx, { ...ETU_1, roles: ['ETUDIANT'] }),
    ).resolves.toBe(0);
    await expect(service.coursClasseRattache(tx, 'cc-1')).resolves.toBe(0);
    await expect(service.etudiantActiveDansAnnee(tx, 'etu-1', 'annee-1')).resolves.toBe(0);
    await expect(service.etudiantRetireDeAnnee(tx, 'etu-1', 'annee-1')).resolves.toBe(0);
    await expect(service.resynchroniserUtilisateur(tx, 'u')).resolves.toEqual({
      statut: 'EMIS',
      evenements: 0,
    });
    await expect(service.resynchroniserCoursClasse(tx, 'cc')).resolves.toEqual({
      statut: 'EMIS',
      evenements: 0,
    });
  });
});

describe('ecrireEvenementsMoodle', () => {
  it('une seule requête, dans le client fourni, createdAt strictement croissant', async () => {
    const tx = makeTx();
    const n = await ecrireEvenementsMoodle(tx as never, [
      { eventType: MOODLE_CATEGORIE_SYNC, aggregateId: 'f', payload: { idnumber: 'f', nom: 'F' } },
      {
        eventType: MOODLE_DESINSCRIPTION_SYNC,
        aggregateId: 'c',
        payload: { coursIdnumber: 'c', utilisateurIdnumber: 'u' },
      },
      {
        eventType: MOODLE_DESINSCRIPTION_SYNC,
        aggregateId: 'c',
        payload: { coursIdnumber: 'c', utilisateurIdnumber: 'v' },
      },
    ]);

    expect(n).toBe(3);
    expect(tx.outboxEvent.createMany).toHaveBeenCalledTimes(1);
    const lignes = ecrits(tx);
    expect(lignes.map((l) => l.eventType)).toEqual([
      MOODLE_CATEGORIE_SYNC,
      MOODLE_DESINSCRIPTION_SYNC,
      MOODLE_DESINSCRIPTION_SYNC,
    ]);
    for (let i = 1; i < lignes.length; i++) {
      expect(lignes[i].createdAt.getTime()).toBeGreaterThan(lignes[i - 1].createdAt.getTime());
    }
    // Statut laissé à la valeur par défaut du schéma (PENDING) : jamais forcé ici.
    expect(lignes.every((l) => !('status' in l))).toBe(true);
  });

  it('aucune requête sans événement', async () => {
    const tx = makeTx();
    await expect(ecrireEvenementsMoodle(tx as never, [])).resolves.toBe(0);
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });
});

describe('MoodleSyncService — option active', () => {
  let service: MoodleSyncService;
  let tx: TxMock;

  beforeEach(() => {
    service = actif();
    tx = makeTx();
  });

  // ── Comptes ────────────────────────────────────────────────────────────────

  it('compte seulement ETUDIANT jamais envoyé vers Moodle → aucun événement', async () => {
    await expect(service.compteModifie(tx as never, { ...ETU_1, roles: ['ETUDIANT'] })).resolves.toBe(0);
    expect(tx.outboxEvent.findFirst).toHaveBeenCalledWith({
      where: { aggregateId: ETU_1.id, eventType: MOODLE_UTILISATEUR_SYNC },
      select: { id: true },
    });
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['ENSEIGNANT', null],
    ['ETUDIANT', { id: 'evt-0' }],
  ])('compte %s (envoi antérieur : %j) → MOODLE_UTILISATEUR_SYNC', async (role, envoiAnterieur) => {
    tx.outboxEvent.findFirst.mockResolvedValue(envoiAnterieur);
    await expect(service.compteModifie(tx as never, { ...ETU_1, roles: ['SCOLARITE', role as string] })).resolves.toBe(1);
    expect(ecrits(tx)).toEqual([
      expect.objectContaining({
        eventType: MOODLE_UTILISATEUR_SYNC,
        aggregateId: ETU_1.id,
        payload: { idnumber: ETU_1.id, email: ETU_1.email, prenom: 'Awa', nom: 'BAH' },
      }),
    ]);
  });

  it('compte sans rôle ETUDIANT ni ENSEIGNANT → aucun événement', async () => {
    await expect(service.compteModifie(tx as never, { ...ETU_1, roles: ['SCOLARITE', 'ADMIN'] })).resolves.toBe(0);
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  // ── Cours-classe ───────────────────────────────────────────────────────────

  it('cours-classe : catégorie et comptes, puis cours, puis inscriptions (enseignant d’abord)', async () => {
    tx.coursClasse.findUnique.mockResolvedValue(makeCoursClasse());
    tx.etudiant.findMany.mockResolvedValue([{ utilisateur: ETU_1 }, { utilisateur: ETU_2 }]);

    await expect(service.coursClasseRattache(tx as never, 'cc-1')).resolves.toBe(8);

    expect(tx.etudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: filtreEtudiantsActifsDeClasse('classe-1') }),
    );
    expect(ecrits(tx).map((l) => [l.eventType, l.payload])).toEqual([
      [MOODLE_CATEGORIE_SYNC, { idnumber: 'filiere-1', nom: 'Sciences de l’éducation' }],
      [MOODLE_UTILISATEUR_SYNC, expect.objectContaining({ idnumber: ENSEIGNANT.id })],
      [MOODLE_UTILISATEUR_SYNC, expect.objectContaining({ idnumber: ETU_1.id })],
      [MOODLE_UTILISATEUR_SYNC, expect.objectContaining({ idnumber: ETU_2.id })],
      [
        MOODLE_COURS_SYNC,
        {
          idnumber: 'cc-1',
          shortname: 'SEDU-L3-S1-101/SEDU-L3-A',
          fullname: 'Psychologie — L3 A',
          categorieIdnumber: 'filiere-1',
          resume: 'Résumé',
        },
      ],
      [MOODLE_INSCRIPTION_SYNC, { coursIdnumber: 'cc-1', utilisateurIdnumber: ENSEIGNANT.id, role: 'ENSEIGNANT' }],
      [MOODLE_INSCRIPTION_SYNC, { coursIdnumber: 'cc-1', utilisateurIdnumber: ETU_1.id, role: 'ETUDIANT' }],
      [MOODLE_INSCRIPTION_SYNC, { coursIdnumber: 'cc-1', utilisateurIdnumber: ETU_2.id, role: 'ETUDIANT' }],
    ]);
  });

  it.each([StatutValidation.EN_ATTENTE, StatutValidation.A_REVISER, StatutValidation.REJETE])(
    'cours-classe d’un cours %s → aucun événement',
    async (statut) => {
      tx.coursClasse.findUnique.mockResolvedValue(makeCoursClasse(statut));
      await expect(service.coursClasseRattache(tx as never, 'cc-1')).resolves.toBe(0);
      expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
    },
  );

  // ── Étudiant : inscription validée / reprise ───────────────────────────────

  it('étudiant actif : compte, puis inscription aux cours approuvés de sa classe', async () => {
    tx.etudiant.findUnique.mockResolvedValue({ utilisateur: ETU_1 });
    tx.inscription.findUnique.mockResolvedValue({ classeId: 'classe-1', estActive: true });
    tx.dossierInscription.findUnique.mockResolvedValue({
      classeId: 'classe-1',
      statutDossier: StatutDossier.INSCRIT,
    });
    tx.coursClasse.findMany.mockResolvedValue([{ id: 'cc-1' }, { id: 'cc-2' }]);

    await expect(service.etudiantActiveDansAnnee(tx as never, 'etu-1', 'annee-1')).resolves.toBe(3);

    expect(tx.coursClasse.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          classeId: { in: ['classe-1'] },
          cours: { statutValidation: StatutValidation.APPROUVE },
        },
      }),
    );
    expect(ecrits(tx).map((l) => l.eventType)).toEqual([
      MOODLE_UTILISATEUR_SYNC,
      MOODLE_INSCRIPTION_SYNC,
      MOODLE_INSCRIPTION_SYNC,
    ]);
    expect(ecrits(tx)[2].payload).toEqual({
      coursIdnumber: 'cc-2',
      utilisateurIdnumber: ETU_1.id,
      role: 'ETUDIANT',
    });
  });

  it('dossier INSCRIT sans ligne Inscription : classe du dossier', async () => {
    tx.etudiant.findUnique.mockResolvedValue({ utilisateur: ETU_1 });
    tx.dossierInscription.findUnique.mockResolvedValue({
      classeId: 'classe-2',
      statutDossier: StatutDossier.INSCRIT,
    });
    tx.coursClasse.findMany.mockResolvedValue([{ id: 'cc-9' }]);

    await service.etudiantActiveDansAnnee(tx as never, 'etu-1', 'annee-1');

    expect(tx.coursClasse.findMany.mock.calls[0][0].where.classeId).toEqual({ in: ['classe-2'] });
  });

  it('inscription de l’année désactivée (abandon) → aucun événement', async () => {
    tx.etudiant.findUnique.mockResolvedValue({ utilisateur: ETU_1 });
    tx.inscription.findUnique.mockResolvedValue({ classeId: 'classe-1', estActive: false });

    await expect(service.etudiantActiveDansAnnee(tx as never, 'etu-1', 'annee-1')).resolves.toBe(0);
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('abandon : désinscription de tous les cours-classes de la classe', async () => {
    tx.etudiant.findUnique.mockResolvedValue({ userId: ETU_1.id });
    tx.inscription.findUnique.mockResolvedValue({ classeId: 'classe-1', estActive: false });
    tx.coursClasse.findMany.mockResolvedValue([{ id: 'cc-1' }, { id: 'cc-2' }]);

    await expect(service.etudiantRetireDeAnnee(tx as never, 'etu-1', 'annee-1')).resolves.toBe(2);

    // Aucun filtre sur le statut du cours : une désinscription d'un cours
    // jamais créé répond DEJA_ABSENT côté microservice.
    expect(tx.coursClasse.findMany.mock.calls[0][0].where).toEqual({ classeId: { in: ['classe-1'] } });
    expect(ecrits(tx).map((l) => [l.eventType, l.payload])).toEqual([
      [MOODLE_DESINSCRIPTION_SYNC, { coursIdnumber: 'cc-1', utilisateurIdnumber: ETU_1.id }],
      [MOODLE_DESINSCRIPTION_SYNC, { coursIdnumber: 'cc-2', utilisateurIdnumber: ETU_1.id }],
    ]);
  });

  // ── Resynchronisation ──────────────────────────────────────────────────────

  it('resynchroniser un compte introuvable → INTROUVABLE, rien d’écrit', async () => {
    tx.utilisateur.findUnique.mockResolvedValue(null);
    await expect(service.resynchroniserUtilisateur(tx as never, 'u')).resolves.toEqual({
      statut: 'INTROUVABLE',
    });
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('resynchroniser un compte sans rôle concerné → NON_ELIGIBLE', async () => {
    tx.utilisateur.findUnique.mockResolvedValue({
      ...ETU_1,
      roles: [{ role: { nomRole: 'SCOLARITE' } }],
      etudiant: null,
      personnel: null,
    });
    await expect(service.resynchroniserUtilisateur(tx as never, ETU_1.id)).resolves.toMatchObject({
      statut: 'NON_ELIGIBLE',
    });
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('resynchroniser un compte étudiant et enseignant : compte puis inscriptions', async () => {
    tx.utilisateur.findUnique.mockResolvedValue({
      ...ETU_1,
      roles: [{ role: { nomRole: 'ETUDIANT' } }, { role: { nomRole: 'ENSEIGNANT' } }],
      etudiant: { id: 'etu-1' },
      personnel: { enseignant: { id: 'ens-1' } },
    });
    tx.inscription.findUnique.mockResolvedValue({ classeId: 'classe-1', estActive: true });
    tx.coursClasse.findMany
      .mockResolvedValueOnce([{ id: 'cc-etu' }])
      .mockResolvedValueOnce([{ id: 'cc-ens' }]);

    await expect(service.resynchroniserUtilisateur(tx as never, ETU_1.id)).resolves.toEqual({
      statut: 'EMIS',
      evenements: 3,
    });
    expect(tx.inscription.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { etudiantId_anneeId: { etudiantId: 'etu-1', anneeId: 'annee-active' } },
      }),
    );
    expect(tx.coursClasse.findMany.mock.calls[1][0].where).toEqual({
      cours: { enseignantId: 'ens-1', statutValidation: StatutValidation.APPROUVE },
    });
    expect(ecrits(tx).map((l) => [l.eventType, l.payload.role])).toEqual([
      [MOODLE_UTILISATEUR_SYNC, undefined],
      [MOODLE_INSCRIPTION_SYNC, 'ETUDIANT'],
      [MOODLE_INSCRIPTION_SYNC, 'ENSEIGNANT'],
    ]);
  });

  it('resynchroniser un cours-classe introuvable → INTROUVABLE', async () => {
    tx.coursClasse.findUnique.mockResolvedValue(null);
    await expect(service.resynchroniserCoursClasse(tx as never, 'cc-x')).resolves.toEqual({
      statut: 'INTROUVABLE',
    });
  });

  it('resynchroniser un cours-classe d’un cours non approuvé → NON_ELIGIBLE', async () => {
    tx.coursClasse.findUnique
      .mockResolvedValueOnce({ id: 'cc-1' })
      .mockResolvedValueOnce(makeCoursClasse(StatutValidation.EN_ATTENTE));
    await expect(service.resynchroniserCoursClasse(tx as never, 'cc-1')).resolves.toMatchObject({
      statut: 'NON_ELIGIBLE',
    });
    expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
  });

  it('resynchroniser un cours-classe approuvé → séquence complète', async () => {
    tx.coursClasse.findUnique
      .mockResolvedValueOnce({ id: 'cc-1' })
      .mockResolvedValueOnce(makeCoursClasse());
    await expect(service.resynchroniserCoursClasse(tx as never, 'cc-1')).resolves.toEqual({
      statut: 'EMIS',
      evenements: 4,
    });
  });
});
