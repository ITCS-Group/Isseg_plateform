import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { StatutEmploi } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { PersonnelController } from './personnel.controller';
import { ROLES_ECRITURE_PERSONNEL, ROLES_LECTURE_PERSONNEL } from './personnel.roles';
import { PersonnelService } from './personnel.service';

/**
 * Rôles effectifs d'une route, tels que les calcule le `RolesGuard`
 * (`getAllAndOverride` : le `@Roles()` de la méthode l'emporte sur celui de
 * la classe).
 */
function rolesEffectifs(methode: keyof PersonnelController): string[] | undefined {
  return new Reflector().getAllAndOverride<string[]>(ROLES_KEY, [
    PersonnelController.prototype[methode],
    PersonnelController,
  ]);
}

describe('PersonnelController — métadonnées RBAC et routes', () => {
  const prototype = PersonnelController.prototype;

  it('chemin de base : personnels, version 1', () => {
    expect(Reflect.getMetadata(PATH_METADATA, PersonnelController)).toBe('personnels');
    expect(Reflect.getMetadata(VERSION_METADATA, PersonnelController)).toBe('1');
  });

  it('constantes de rôles : écriture ADMIN et RH ; lecture élargie à l\'encadrement', () => {
    expect([...ROLES_ECRITURE_PERSONNEL]).toEqual(['ADMIN', 'RH']);
    expect([...ROLES_LECTURE_PERSONNEL]).toEqual([
      'ADMIN',
      'RH',
      'DGA_ETUDES',
      'DIRECTEUR_GENERAL',
      'CHEF_DEPARTEMENT',
    ]);
  });

  it.each(['findAll', 'findOne'] as const)('%s : rôles de lecture', (methode) => {
    expect(rolesEffectifs(methode)).toEqual([...ROLES_LECTURE_PERSONNEL]);
  });

  it.each(['create', 'update', 'definirEnseignant', 'definirTechnicien', 'comptesDisponibles', 'departements'] as const)('%s : ADMIN et RH uniquement', (methode) => {
    expect(rolesEffectifs(methode)).toEqual(['ADMIN', 'RH']);
  });

  it.each(['create', 'update', 'definirEnseignant', 'definirTechnicien'] as const)(
    '%s : interdit aux rôles en lecture seule (DGA_ETUDES, DIRECTEUR_GENERAL, CHEF_DEPARTEMENT)',
    (methode) => {
      const roles = rolesEffectifs(methode) ?? [];
      for (const role of ['DGA_ETUDES', 'DIRECTEUR_GENERAL', 'CHEF_DEPARTEMENT']) {
        expect(roles).not.toContain(role);
      }
    },
  );

  it('aucune route @Public', () => {
    const reflector = new Reflector();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, PersonnelController)).toBeUndefined();
    for (const methode of [
      'findAll',
      'findOne',
      'create',
      'update',
      'definirEnseignant',
      'definirTechnicien',
      'comptesDisponibles',
      'departements',
    ] as const) {
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, prototype[methode])).toBeUndefined();
    }
  });

  it('aucune route de suppression, et les listes de choix passent avant GET /:id', () => {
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
        { methode: RequestMethod.GET, chemin: 'comptes-disponibles' },
        { methode: RequestMethod.GET, chemin: 'departements' },
      ]),
    );
    expect(routes).toHaveLength(8);
    // Nest retient la première route qui correspond, dans l'ordre de déclaration.
    const lectures = routes.filter((r) => r.methode === RequestMethod.GET).map((r) => r.chemin);
    expect(lectures.at(-1)).toBe(':id');
    expect(routes.some((r) => r.methode === RequestMethod.DELETE)).toBe(false);
  });
});

describe('PersonnelController — délégation au service', () => {
  it('create transmet le DTO et l\'identifiant de l\'acteur', async () => {
    const serviceMock = { create: jest.fn().mockResolvedValue({ id: 'pers-1' }) };
    const controller = new PersonnelController(serviceMock as unknown as PersonnelService);
    const dto = {
      utilisateurId: '22222222-2222-4222-8222-222222222222',
      matricule: 'PERS-2026-001',
      poste: 'Enseignant-chercheur',
      statutEmploi: StatutEmploi.VACATAIRE,
      dateEmbauche: '2020-09-01',
    };

    await expect(controller.create(dto, 'acteur-1')).resolves.toEqual({ id: 'pers-1' });
    expect(serviceMock.create).toHaveBeenCalledWith(dto, 'acteur-1');
  });

  it('update transmet l\'id, le DTO et l\'identifiant de l\'acteur', async () => {
    const serviceMock = { update: jest.fn().mockResolvedValue({ id: 'pers-1', actif: false }) };
    const controller = new PersonnelController(serviceMock as unknown as PersonnelService);

    await controller.update('pers-1', { actif: false }, 'acteur-1');

    expect(serviceMock.update).toHaveBeenCalledWith('pers-1', { actif: false }, 'acteur-1');
  });

  it('findAll et findOne transmettent la requête, l\'id et l\'appelant (périmètre B-03)', async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } };
    const serviceMock = {
      findAll: jest.fn().mockResolvedValue(page),
      findOne: jest.fn().mockResolvedValue({ id: 'pers-1' }),
    };
    const controller = new PersonnelController(serviceMock as unknown as PersonnelService);
    const query = { page: 1, limit: 20, actif: false };
    const user = {
      id: 'chef-1',
      email: 'chef@isseg.local',
      nom: 'N',
      prenom: 'P',
      estActif: true,
      roles: ['CHEF_DEPARTEMENT'],
      permissions: [],
    };

    await expect(controller.findAll(query, user)).resolves.toBe(page);
    expect(serviceMock.findAll).toHaveBeenCalledWith(query, user);
    await controller.findOne('pers-1', user);
    expect(serviceMock.findOne).toHaveBeenCalledWith('pers-1', user);
  });
});
