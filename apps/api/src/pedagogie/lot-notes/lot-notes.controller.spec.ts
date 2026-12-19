import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { LotNotesController } from './lot-notes.controller';
import { LotNotesService } from './lot-notes.service';

const ROLES_LECTURE = ['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'DIRECTEUR_GENERAL', 'ENSEIGNANT'];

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

  it('@Roles() de findAll : ENSEIGNANT, CHEF_DEPARTEMENT, DGA_ETUDES, DIRECTEUR_GENERAL, ADMIN', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.findAll)).toEqual(
      ROLES_LECTURE,
    );
  });

  it('@Roles() de findOne : mêmes rôles que findAll', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LotNotesController.prototype.findOne)).toEqual(
      ROLES_LECTURE,
    );
  });

  it('aucune route de transition : seules POST /, GET / et GET /:id sont exposées', () => {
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
      ]),
    );
    expect(routes).toHaveLength(3);
  });
});

describe('LotNotesController — délégation au service', () => {
  it('create transmet le DTO et l’utilisateur courant', async () => {
    const serviceMock = { create: jest.fn().mockResolvedValue({ id: 'lot-1' }) };
    const controller = new LotNotesController(serviceMock as unknown as LotNotesService);
    const dto = { coursClasseId: 'cc-1', anneeId: 'annee-1' };

    const result = await controller.create(dto, USER);

    expect(serviceMock.create).toHaveBeenCalledWith(dto, USER);
    expect(result).toEqual({ id: 'lot-1' });
  });

  it('findAll transmet la requête (pagination incluse) et l’utilisateur courant', async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } };
    const serviceMock = { findAll: jest.fn().mockResolvedValue(page) };
    const controller = new LotNotesController(serviceMock as unknown as LotNotesService);
    const query = { page: 1, limit: 20 };

    const result = await controller.findAll(query, USER);

    expect(serviceMock.findAll).toHaveBeenCalledWith(query, USER);
    expect(result).toBe(page);
  });

  it('findOne transmet l’id et l’utilisateur courant (périmètre enseignant)', async () => {
    const serviceMock = { findOne: jest.fn().mockResolvedValue({}) };
    const controller = new LotNotesController(serviceMock as unknown as LotNotesService);

    await controller.findOne('lot-1', USER);

    expect(serviceMock.findOne).toHaveBeenCalledWith('lot-1', USER);
  });
});
