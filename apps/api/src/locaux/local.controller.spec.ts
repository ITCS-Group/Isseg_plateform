import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { TypeLocal } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { LocalController } from './local.controller';
import { LocalService } from './local.service';

describe('LocalController — métadonnées RBAC et routes', () => {
  const reflector = new Reflector();
  const prototype = LocalController.prototype;

  it('chemin de base : locaux, version 1', () => {
    expect(Reflect.getMetadata(PATH_METADATA, LocalController)).toBe('locaux');
    expect(Reflect.getMetadata(VERSION_METADATA, LocalController)).toBe('1');
  });

  it('aucun rôle au niveau de la classe : les lectures ne sont pas restreintes', () => {
    expect(reflector.get<string[]>(ROLES_KEY, LocalController)).toBeUndefined();
  });

  it.each(['findAll', 'findOne'] as const)(
    '%s : ouvert à tout utilisateur authentifié (aucun @Roles, jamais @Public)',
    (methode) => {
      expect(reflector.get<string[]>(ROLES_KEY, prototype[methode])).toBeUndefined();
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, prototype[methode])).toBeUndefined();
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, LocalController)).toBeUndefined();
    },
  );

  it.each(['create', 'update'] as const)('%s : réservé à ADMIN', (methode) => {
    expect(reflector.get<string[]>(ROLES_KEY, prototype[methode])).toEqual(['ADMIN']);
  });

  it('aucune route de suppression : seules GET /, GET /:id, POST / et PATCH /:id sont exposées', () => {
    const routes = Object.getOwnPropertyNames(prototype)
      .filter((nom) => nom !== 'constructor')
      .map((nom) => {
        const handler = (prototype as unknown as Record<string, unknown>)[nom] as object;
        return {
          methode: Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod,
          chemin: Reflect.getMetadata(PATH_METADATA, handler) as string,
        };
      });

    expect(routes).toEqual(
      expect.arrayContaining([
        { methode: RequestMethod.GET, chemin: '/' },
        { methode: RequestMethod.GET, chemin: ':id' },
        { methode: RequestMethod.POST, chemin: '/' },
        { methode: RequestMethod.PATCH, chemin: ':id' },
      ]),
    );
    expect(routes).toHaveLength(4);
    expect(routes.some((r) => r.methode === RequestMethod.DELETE)).toBe(false);
  });
});

describe('LocalController — délégation au service', () => {
  it('create transmet le DTO et l\'identifiant de l\'acteur', async () => {
    const serviceMock = { create: jest.fn().mockResolvedValue({ id: 'loc-1' }) };
    const controller = new LocalController(serviceMock as unknown as LocalService);
    const dto = { code: 'B1-S101', batiment: 'B1', libelle: 'Salle 101', type: TypeLocal.SALLE_COURS };

    await expect(controller.create(dto, 'acteur-1')).resolves.toEqual({ id: 'loc-1' });
    expect(serviceMock.create).toHaveBeenCalledWith(dto, 'acteur-1');
  });

  it('update transmet l\'id, le DTO et l\'identifiant de l\'acteur', async () => {
    const serviceMock = { update: jest.fn().mockResolvedValue({ id: 'loc-1', actif: false }) };
    const controller = new LocalController(serviceMock as unknown as LocalService);

    await controller.update('loc-1', { actif: false }, 'acteur-1');

    expect(serviceMock.update).toHaveBeenCalledWith('loc-1', { actif: false }, 'acteur-1');
  });

  it('findAll transmet la requête (pagination et filtres inclus)', async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } };
    const serviceMock = { findAll: jest.fn().mockResolvedValue(page) };
    const controller = new LocalController(serviceMock as unknown as LocalService);
    const query = { page: 1, limit: 20, actif: false };

    await expect(controller.findAll(query)).resolves.toBe(page);
    expect(serviceMock.findAll).toHaveBeenCalledWith(query);
  });
});
