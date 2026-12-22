import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { OutboxAdminService } from './outbox-admin.service';
import { OutboxController } from './outbox.controller';

describe('OutboxController — métadonnées RBAC et routes', () => {
  const reflector = new Reflector();
  const prototype = OutboxController.prototype;

  it('chemin de base : outbox, version 1', () => {
    expect(Reflect.getMetadata(PATH_METADATA, OutboxController)).toBe('outbox');
    expect(Reflect.getMetadata(VERSION_METADATA, OutboxController)).toBe('1');
  });

  it('toutes les routes sont réservées à ADMIN, aucune n’est publique', () => {
    expect(reflector.get<string[]>(ROLES_KEY, OutboxController)).toEqual(['ADMIN']);
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, OutboxController)).toBeUndefined();
    for (const methode of ['findAll', 'relancer'] as const) {
      // Aucun @Roles de méthode ne vient élargir le rôle de la classe.
      expect(reflector.get<string[]>(ROLES_KEY, prototype[methode])).toBeUndefined();
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, prototype[methode])).toBeUndefined();
    }
  });

  it('expose uniquement GET / et POST /:id/relancer', () => {
    const routes = Object.getOwnPropertyNames(prototype)
      .filter((nom) => nom !== 'constructor')
      .map((nom) => {
        const handler = (prototype as unknown as Record<string, unknown>)[nom] as object;
        return {
          methode: Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod,
          chemin: Reflect.getMetadata(PATH_METADATA, handler) as string,
        };
      });
    expect(routes).toEqual([
      { methode: RequestMethod.GET, chemin: '/' },
      { methode: RequestMethod.POST, chemin: ':id/relancer' },
    ]);
  });
});

describe('OutboxController — délégation au service', () => {
  it("relancer transmet l'id et l'acteur", async () => {
    const serviceMock = { relancer: jest.fn().mockResolvedValue({ id: 'evt-1' }) };
    const controller = new OutboxController(serviceMock as unknown as OutboxAdminService);

    await expect(controller.relancer('evt-1', 'admin-1')).resolves.toEqual({ id: 'evt-1' });
    expect(serviceMock.relancer).toHaveBeenCalledWith('evt-1', 'admin-1');
  });

  it('findAll transmet la requête', async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } };
    const serviceMock = { findAll: jest.fn().mockResolvedValue(page) };
    const controller = new OutboxController(serviceMock as unknown as OutboxAdminService);
    const query = { page: 1, limit: 20, statut: 'FAILED' as const };

    await expect(controller.findAll(query)).resolves.toBe(page);
    expect(serviceMock.findAll).toHaveBeenCalledWith(query);
  });
});
