import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { AuditService } from '../../common/audit/audit.service';
import { UsersService } from '../../identity/users/users.service';
import { EtudiantService, ROLE_ETUDIANT } from './etudiant.service';

// ── Mock Prisma : le même objet sert de client et de `tx` ───────────────────

interface PrismaMock {
  etudiant: {
    findMany: jest.Mock;
    count: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  utilisateur: { findUnique: jest.Mock; create: jest.Mock };
  role: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
}

const ACTEUR = 'acteur-scolarite';

const COMPTE = {
  id: 'user-etu-1',
  nom: 'Diallo',
  prenom: 'Fatoumata',
  email: 'f.diallo@etudiant.isseg.edu',
  estActif: false,
  createdAt: new Date('2026-12-19T00:00:00.000Z'),
  updatedAt: new Date('2026-12-19T00:00:00.000Z'),
  roles: [{ role: { id: 'role-etudiant', nomRole: ROLE_ETUDIANT } }],
};

function ligneEtudiant(overrides: Record<string, unknown> = {}) {
  return {
    id: 'etu-1',
    userId: COMPTE.id,
    matriculeUnique: null as string | null,
    ine: null as string | null,
    dateNaissance: new Date('2005-03-14T00:00:00.000Z'),
    telephone: '+224 620 00 00 00' as string | null,
    createdAt: new Date('2026-12-19T00:00:00.000Z'),
    updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    utilisateur: {
      nom: COMPTE.nom,
      prenom: COMPTE.prenom,
      email: COMPTE.email,
      estActif: false,
    },
    ...overrides,
  };
}

const CREATION = {
  nom: 'Diallo',
  prenom: 'Fatoumata',
  email: 'f.diallo@etudiant.isseg.edu',
  dateNaissance: '2005-03-14',
  telephone: '+224 620 00 00 00',
};

function erreurUnicite(target: string[]) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target },
  });
}

describe('EtudiantService', () => {
  let prisma: PrismaMock;
  let audit: AuditService;
  let users: UsersService;
  let service: EtudiantService;

  beforeEach(() => {
    prisma = {
      etudiant: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve(ligneEtudiant({ ine: data.ine, telephone: data.telephone })),
        ),
        update: jest.fn(),
      },
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(COMPTE),
      },
      role: { findUnique: jest.fn().mockResolvedValue({ id: 'role-etudiant' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    // Vrai UsersService (logique de création de compte réutilisée), Prisma
    // mocké ; seul le hachage bcrypt est court-circuité pour la vitesse.
    users = new UsersService(prisma as never, audit, makeMoodleSyncInactif());
    jest.spyOn(users, 'hashPassword').mockResolvedValue('hash-aleatoire');
    service = new EtudiantService(prisma as never, audit, users);
  });

  const auditsEcrits = () => (audit.record as jest.Mock).mock.calls.map((c) => c[1]);

  // ── Création ────────────────────────────────────────────────────────────

  describe('create', () => {
    it('crée le compte (rôle ETUDIANT, inactif) et l’étudiant dans UNE transaction', async () => {
      const resultat = await service.create(CREATION, ACTEUR);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.role.findUnique).toHaveBeenCalledWith({
        where: { nomRole: 'ETUDIANT' },
        select: { id: true },
      });

      const compte = prisma.utilisateur.create.mock.calls[0][0].data;
      expect(compte).toMatchObject({
        nom: 'Diallo',
        prenom: 'Fatoumata',
        email: CREATION.email,
        motDePasseHash: 'hash-aleatoire',
        estActif: false,
        roles: { create: [{ roleId: 'role-etudiant' }] },
      });

      const etudiant = prisma.etudiant.create.mock.calls[0][0].data;
      expect(etudiant).toEqual({
        userId: COMPTE.id,
        dateNaissance: new Date('2005-03-14T00:00:00.000Z'),
        telephone: CREATION.telephone,
        ine: null,
      });
      // Aucun matricule à la création : il est attribué au passage à INSCRIT.
      expect(etudiant).not.toHaveProperty('matriculeUnique');

      expect(resultat).toMatchObject({
        id: 'etu-1',
        utilisateurId: COMPTE.id,
        compteActif: false,
        matricule: null,
        ine: null,
      });
    });

    it('mot de passe initial aléatoire, haché par UsersService, jamais renvoyé', async () => {
      const resultat = await service.create(CREATION, ACTEUR);
      const resultat2 = await service.create({ ...CREATION, email: 'autre@isseg.edu' }, ACTEUR);

      const [premier, second] = (users.hashPassword as jest.Mock).mock.calls.map((c) => c[0]);
      expect(typeof premier).toBe('string');
      expect(premier.length).toBeGreaterThanOrEqual(32);
      expect(premier).not.toBe(second);
      expect(JSON.stringify(resultat)).not.toContain(premier);
      expect(JSON.stringify(resultat2)).not.toContain('hash-aleatoire');
    });

    it('journalise le compte et l’étudiant via `tx`, sans donnée personnelle', async () => {
      await service.create({ ...CREATION, ine: 'INE-0001' }, ACTEUR);

      const calls = (audit.record as jest.Mock).mock.calls;
      expect(calls).toHaveLength(2);
      // Le client passé à l'audit est celui de la transaction.
      expect(calls.every((c) => c[0] === prisma)).toBe(true);

      const [auditCompte, auditEtudiant] = auditsEcrits();
      expect(auditCompte).toMatchObject({
        action: 'CREATE',
        entity: 'Utilisateur',
        entityId: COMPTE.id,
        actorId: ACTEUR,
        details: { origine: 'Etudiant', etudiantId: 'etu-1', roles: ['ETUDIANT'], estActif: false },
      });
      expect(auditEtudiant).toMatchObject({
        action: 'CREATE',
        entity: 'Etudiant',
        entityId: 'etu-1',
        actorId: ACTEUR,
        details: { utilisateurId: COMPTE.id, ine: 'INE-0001', compteActif: false },
      });

      const serialise = JSON.stringify(auditsEcrits().map((a) => a.details));
      for (const donneePersonnelle of [CREATION.email, CREATION.telephone, '2005-03-14', 'Diallo', 'Fatoumata']) {
        expect(serialise).not.toContain(donneePersonnelle);
      }
    });

    it('échec de l’audit : l’erreur remonte (la transaction est annulée)', async () => {
      prisma.auditLog.create.mockRejectedValueOnce(new Error('audit indisponible'));

      await expect(service.create(CREATION, ACTEUR)).rejects.toThrow('audit indisponible');
    });

    it('409 si l’e-mail est déjà utilisé, sans aucune écriture', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue({ id: 'autre-compte' });

      await expect(service.create(CREATION, ACTEUR)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(users.hashPassword).not.toHaveBeenCalled();
    });

    it('409 si l’INE est déjà attribué, sans aucune écriture', async () => {
      prisma.etudiant.findUnique.mockResolvedValue({ id: 'autre-etudiant' });

      await expect(service.create({ ...CREATION, ine: 'INE-0001' }, ACTEUR)).rejects.toThrow(
        /INE "INE-0001" est déjà attribué/,
      );
      expect(prisma.etudiant.findUnique).toHaveBeenCalledWith({
        where: { ine: 'INE-0001' },
        select: { id: true },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      [['ine'], /INE est déjà attribué/],
      [['email'], /adresse e-mail est déjà utilisée/],
    ])('violation d’unicité concurrente sur %j : 409 explicite', async (target, message) => {
      prisma.$transaction.mockRejectedValueOnce(erreurUnicite(target));

      const erreur = service.create({ ...CREATION, ine: 'INE-0001' }, ACTEUR);
      await expect(erreur).rejects.toBeInstanceOf(ConflictException);
      await expect(erreur).rejects.toThrow(message);
    });

    it('rôle ETUDIANT absent (seed non exécuté) : 500 explicite, aucune écriture', async () => {
      prisma.role.findUnique.mockResolvedValue(null);

      await expect(service.create(CREATION, ACTEUR)).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('date de naissance future : 400', async () => {
      await expect(
        service.create({ ...CREATION, dateNaissance: '2999-01-01' }, ACTEUR),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  // ── Lecture ─────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('pagine (skip/take), compte avec le même filtre et renvoie une ligne légère', async () => {
      prisma.etudiant.findMany.mockResolvedValue([
        { id: 'etu-1', matriculeUnique: 'ISSEG-2026-0001', ine: 'INE-1', utilisateur: { nom: 'Diallo', prenom: 'Fatoumata' } },
      ]);
      prisma.etudiant.count.mockResolvedValue(41);

      const resultat = await service.findAll({ page: 3, limit: 20 });

      const args = prisma.etudiant.findMany.mock.calls[0][0];
      expect(args).toMatchObject({ skip: 40, take: 20, orderBy: [{ utilisateur: { nom: 'asc' } }, { utilisateur: { prenom: 'asc' } }, { id: 'asc' }] });
      expect(resultat).toEqual({
        data: [{ id: 'etu-1', nom: 'Diallo', prenom: 'Fatoumata', matricule: 'ISSEG-2026-0001', ine: 'INE-1' }],
        meta: { total: 41, page: 3, limit: 20, totalPages: 3 },
      });
      // Réponse légère : ni e-mail, ni téléphone, ni date de naissance.
      expect(Object.keys(args.select).sort()).toEqual(['id', 'ine', 'matriculeUnique', 'utilisateur']);
    });

    it('avec `q` : passe par la recherche indexée, même forme de réponse', async () => {
      const ligne = { id: 'etu-1', nom: 'Diallo', prenom: 'Fatoumata', matricule: null, ine: null };
      prisma.$queryRaw.mockResolvedValueOnce([ligne]).mockResolvedValueOnce([{ total: 21 }]);

      const resultat = await service.findAll({ page: 2, limit: 20, q: 'dia' });

      expect(resultat).toEqual({
        data: [ligne],
        meta: { total: 21, page: 2, limit: 20, totalPages: 2 },
      });
      expect(prisma.etudiant.findMany).not.toHaveBeenCalled();
    });

    it('liste vide : totalPages vaut 1', async () => {
      const resultat = await service.findAll({ page: 1, limit: 20 });
      expect(resultat.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
    });
  });

  describe('findOne', () => {
    it('404 si l’étudiant n’existe pas', async () => {
      await expect(service.findOne('absent')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('renvoie la fiche', async () => {
      prisma.etudiant.findUnique.mockResolvedValue(ligneEtudiant({ ine: 'INE-1' }));
      await expect(service.findOne('etu-1')).resolves.toMatchObject({ id: 'etu-1', ine: 'INE-1' });
    });
  });

  // ── Modification ────────────────────────────────────────────────────────

  describe('update', () => {
    beforeEach(() => {
      prisma.etudiant.findUnique.mockImplementation(({ where }) =>
        Promise.resolve(where.id === 'etu-1' ? ligneEtudiant({ ine: 'INE-ANCIEN' }) : null),
      );
      prisma.etudiant.update.mockImplementation(({ data }) =>
        Promise.resolve(ligneEtudiant({ ine: 'INE-ANCIEN', ...data })),
      );
    });

    it('modification de l’INE : écrite et journalisée avec l’avant et l’après', async () => {
      const resultat = await service.update('etu-1', { ine: 'INE-NOUVEAU' }, ACTEUR);

      expect(prisma.etudiant.update.mock.calls[0][0]).toMatchObject({
        where: { id: 'etu-1' },
        data: { ine: 'INE-NOUVEAU' },
      });
      expect(audit.record).toHaveBeenCalledWith(prisma, {
        action: 'UPDATE',
        entity: 'Etudiant',
        entityId: 'etu-1',
        actorId: ACTEUR,
        details: {
          champsModifies: ['ine'],
          avant: { ine: 'INE-ANCIEN' },
          apres: { ine: 'INE-NOUVEAU' },
        },
      });
      expect(resultat.ine).toBe('INE-NOUVEAU');
    });

    it('effacement de l’INE (null) : avant/après conservés', async () => {
      await service.update('etu-1', { ine: null }, ACTEUR);

      expect(prisma.etudiant.update.mock.calls[0][0].data).toEqual({ ine: null });
      expect(auditsEcrits()[0].details).toEqual({
        champsModifies: ['ine'],
        avant: { ine: 'INE-ANCIEN' },
        apres: { ine: null },
      });
    });

    it('téléphone : journalisé par son nom de champ seulement, jamais par sa valeur', async () => {
      await service.update('etu-1', { telephone: '+224 621 11 11 11' }, ACTEUR);

      expect(auditsEcrits()[0].details).toEqual({ champsModifies: ['telephone'] });
      const serialise = JSON.stringify(auditsEcrits()[0]);
      expect(serialise).not.toContain('621');
      expect(serialise).not.toContain('620');
    });

    it('INE déjà porté par un autre étudiant : 409, aucune écriture', async () => {
      prisma.etudiant.findUnique.mockImplementation(({ where }) =>
        Promise.resolve(
          where.ine === 'INE-PRIS'
            ? { id: 'autre-etudiant' }
            : where.id === 'etu-1'
              ? ligneEtudiant({ ine: 'INE-ANCIEN' })
              : null,
        ),
      );

      await expect(service.update('etu-1', { ine: 'INE-PRIS' }, ACTEUR)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.etudiant.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('valeur identique : aucune écriture ni audit', async () => {
      const resultat = await service.update('etu-1', { ine: 'INE-ANCIEN' }, ACTEUR);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
      expect(resultat.ine).toBe('INE-ANCIEN');
    });

    it('aucun champ fourni : 400', async () => {
      await expect(service.update('etu-1', {}, ACTEUR)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('étudiant inexistant : 404', async () => {
      await expect(service.update('absent', { ine: 'X' }, ACTEUR)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
