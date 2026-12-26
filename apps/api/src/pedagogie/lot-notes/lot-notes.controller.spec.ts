import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { LotNotesController } from './lot-notes.controller';
import { DecideurCircuitNotesGuard } from './decideur-circuit-notes.guard';
import { LotNotesService } from './lot-notes.service';
import { PublicationNotesService } from './publication-notes.service';
import { ResultatsController } from './resultats.controller';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

const ROLES_LECTURE = [
  'ADMIN',
  'DGA_ETUDES',
  'CHEF_DEPARTEMENT',
  'CHEF_SECTION',
  'DIRECTEUR_GENERAL',
  'ENSEIGNANT',
];

const USER = {
  id: 'user-1',
  email: 'e@t.local',
  nom: 'N',
  prenom: 'P',
  estActif: true,
  roles: ['ENSEIGNANT'],
  permissions: [],
};

describe('LotNotesController — métadonnées RBAC et routes', () => {
  const reflector = new Reflector();

  it('rôle par défaut de la classe : ADMIN', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController)).toEqual(['ADMIN']);
  });

  it('chemin de base : lots-notes', () => {
    expect(Reflect.getMetadata(PATH_METADATA, LotNotesController)).toBe('lots-notes');
  });

  it('@Roles() de create : ADMIN, ENSEIGNANT', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.create)).toEqual([
      'ADMIN',
      'ENSEIGNANT',
    ]);
  });

  it('@Roles() de findAll : ENSEIGNANT, CHEF_SECTION, CHEF_DEPARTEMENT, DGA_ETUDES, DIRECTEUR_GENERAL, ADMIN', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.findAll)).toEqual(
      ROLES_LECTURE,
    );
  });

  it('@Roles() de findOne : mêmes rôles que findAll', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.findOne)).toEqual(
      ROLES_LECTURE,
    );
  });

  it('@Roles() du dépôt (N-04) : destinataires du dépôt, périmètre et titulaire', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.depot)).toEqual([
      'ADMIN',
      'DGA_ETUDES',
      'DIRECTEUR_GENERAL',
      'SCOLARITE',
      'CHEF_DEPARTEMENT',
      'SECRETAIRE_DEPARTEMENT',
      'CHEF_SECTION',
      'ENSEIGNANT',
    ]);
  });

  it('@Roles() de la liste des dépôts : les mêmes que ceux du dépôt', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.depots)).toEqual(
      reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.depot),
    );
  });

  it('routes exposées : création, lecture, lots à décider, dépôts et décision', () => {
    const routes = Object.getOwnPropertyNames(LotNotesController.prototype)
      .filter((nom) => nom !== 'constructor')
      .map((nom) => {
        const handler = (LotNotesController.prototype as unknown as Record<string, unknown>)[nom];
        return {
          methode: Reflect.getMetadata(METHOD_METADATA, handler as object) as RequestMethod,
          chemin: Reflect.getMetadata(PATH_METADATA, handler as object) as string,
        };
      });

    expect(routes).toEqual(
      expect.arrayContaining([
        { methode: RequestMethod.POST, chemin: '/' },
        { methode: RequestMethod.GET, chemin: '/' },
        { methode: RequestMethod.GET, chemin: ':id' },
        { methode: RequestMethod.GET, chemin: 'a-decider' },
        { methode: RequestMethod.GET, chemin: 'depots' },
        { methode: RequestMethod.GET, chemin: ':id/depot' },
        { methode: RequestMethod.POST, chemin: ':id/decisions' },
      ]),
    );
    expect(routes).toHaveLength(7);
  });

  it('« a-decider » et « depots » sont déclarées avant « :id » (sinon lues comme un identifiant)', () => {
    const noms = Object.getOwnPropertyNames(LotNotesController.prototype);
    expect(noms.indexOf('findADecider')).toBeLessThan(noms.indexOf('findOne'));
    expect(noms.indexOf('depots')).toBeLessThan(noms.indexOf('findOne'));
  });

  it.each(['findADecider', 'decider'] as const)(
    '%s : aucun rôle statique, garde des décideurs configurés',
    (nom) => {
      const handler = LotNotesController.prototype[nom];
      expect(reflector.get<string[]>(ROLES_KEY, handler)).toEqual([]);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([DecideurCircuitNotesGuard]);
    },
  );
});

const TRANSITIONS_INUTILISE = {} as TransitionsLotNotesService;
const PUBLICATION_INUTILISEE = {} as PublicationNotesService;

describe('LotNotesController — délégation au service', () => {
  it('decider transmet l’id, le DTO et l’utilisateur courant au service des transitions', async () => {
    const transitions = { decider: jest.fn().mockResolvedValue({ id: 'lot-1' }) };
    const controller = new LotNotesController(
      {} as LotNotesService,
      transitions as unknown as TransitionsLotNotesService,
      PUBLICATION_INUTILISEE,
    );
    const dto = { decision: 'APPROUVE' as const, version: 1 };

    await expect(controller.decider('lot-1', dto, USER)).resolves.toEqual({ id: 'lot-1' });
    expect(transitions.decider).toHaveBeenCalledWith('lot-1', dto, USER);
  });

  it('findADecider transmet la pagination et l’utilisateur courant', async () => {
    const serviceMock = { findADecider: jest.fn().mockResolvedValue({ data: [] }) };
    const controller = new LotNotesController(
      serviceMock as unknown as LotNotesService,
      TRANSITIONS_INUTILISE,
      PUBLICATION_INUTILISEE,
    );

    await controller.findADecider({ page: 1, limit: 20 }, USER);
    expect(serviceMock.findADecider).toHaveBeenCalledWith({ page: 1, limit: 20 }, USER);
  });

  it('create transmet le DTO et l’utilisateur courant', async () => {
    const serviceMock = { create: jest.fn().mockResolvedValue({ id: 'lot-1' }) };
    const controller = new LotNotesController(
      serviceMock as unknown as LotNotesService,
      TRANSITIONS_INUTILISE,
      PUBLICATION_INUTILISEE,
    );
    const dto = { coursClasseId: 'cc-1', anneeId: 'annee-1' };

    const result = await controller.create(dto, USER);

    expect(serviceMock.create).toHaveBeenCalledWith(dto, USER);
    expect(result).toEqual({ id: 'lot-1' });
  });

  it('findAll transmet la requête (pagination incluse) et l’utilisateur courant', async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } };
    const serviceMock = { findAll: jest.fn().mockResolvedValue(page) };
    const controller = new LotNotesController(
      serviceMock as unknown as LotNotesService,
      TRANSITIONS_INUTILISE,
      PUBLICATION_INUTILISEE,
    );
    const query = { page: 1, limit: 20 };

    const result = await controller.findAll(query, USER);

    expect(serviceMock.findAll).toHaveBeenCalledWith(query, USER);
    expect(result).toBe(page);
  });

  it('findOne transmet l’id et l’utilisateur courant (périmètre enseignant)', async () => {
    const serviceMock = { findOne: jest.fn().mockResolvedValue({}) };
    const controller = new LotNotesController(
      serviceMock as unknown as LotNotesService,
      TRANSITIONS_INUTILISE,
      PUBLICATION_INUTILISEE,
    );

    await controller.findOne('lot-1', USER);

    expect(serviceMock.findOne).toHaveBeenCalledWith('lot-1', USER);
  });

  it('depot transmet l’id, la pagination et l’utilisateur courant (N-04)', async () => {
    const publication = { depot: jest.fn().mockResolvedValue({ data: [] }) };
    const controller = new LotNotesController(
      {} as LotNotesService,
      TRANSITIONS_INUTILISE,
      publication as unknown as PublicationNotesService,
    );

    await controller.depot('lot-1', { page: 2, limit: 50 }, USER);
    expect(publication.depot).toHaveBeenCalledWith('lot-1', { page: 2, limit: 50 }, USER);
  });
});

describe('ResultatsController (N-04)', () => {
  const reflector = new Reflector();

  it('chemin « resultats », réservé au rôle ETUDIANT', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ResultatsController)).toBe('resultats');
    expect(reflector.get<string[]>(ROLES_KEY, ResultatsController)).toEqual(['ETUDIANT']);
    expect(reflector.get<string[]>(ROLES_KEY, ResultatsController.prototype.findMine)).toBeUndefined();
  });

  it('findMine transmet la pagination et l’utilisateur courant', async () => {
    const publication = { resultatsEtudiant: jest.fn().mockResolvedValue({ data: [] }) };
    const controller = new ResultatsController(publication as unknown as PublicationNotesService);

    await controller.findMine({ page: 1, limit: 20 }, USER);
    expect(publication.resultatsEtudiant).toHaveBeenCalledWith({ page: 1, limit: 20 }, USER);
  });
});
