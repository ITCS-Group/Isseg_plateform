import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { LienMoodleController } from './lien-moodle.controller';
import type { LienMoodleService } from './lien-moodle.service';
import { MoodleController } from './moodle.controller';
import type { ResynchronisationMoodleService } from './resynchronisation-moodle.service';

const reflector = new Reflector();

describe('LienMoodleController — GET /cours-classes/:id/lien-moodle', () => {
  const handler = LienMoodleController.prototype.lien;

  it('route GET cours-classes/:id/lien-moodle, version 1', () => {
    expect(Reflect.getMetadata(PATH_METADATA, LienMoodleController)).toBe('cours-classes');
    expect(Reflect.getMetadata(VERSION_METADATA, LienMoodleController)).toBe('1');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':id/lien-moodle');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
  });

  it('rôles : lecture pédagogique, enseignant, étudiant (restreints ensuite par le service)', () => {
    expect(reflector.get<string[]>(ROLES_KEY, handler)).toEqual([
      'ADMIN',
      'DGA_ETUDES',
      'CHEF_DEPARTEMENT',
      'ENSEIGNANT',
      'ETUDIANT',
    ]);
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, LienMoodleController)).toBeUndefined();
  });

  it("délègue au service avec l'utilisateur courant", async () => {
    const service = { lien: jest.fn().mockResolvedValue({ url: 'u' }) };
    const controller = new LienMoodleController(service as unknown as LienMoodleService);
    const user = { id: 'u1', roles: ['ETUDIANT'] } as never;

    await expect(controller.lien('cc-1', user)).resolves.toEqual({ url: 'u' });
    expect(service.lien).toHaveBeenCalledWith('cc-1', user);
  });
});

describe('LienMoodleController — GET /cours-classes/:id/etat-moodle', () => {
  const handler = LienMoodleController.prototype.etat;

  it('même accès que le lien', () => {
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':id/etat-moodle');
    expect(reflector.get<string[]>(ROLES_KEY, handler)).toEqual(
      reflector.get<string[]>(ROLES_KEY, LienMoodleController.prototype.lien),
    );
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
  });
});

describe('MoodleController — POST /moodle/resynchroniser', () => {
  const handler = MoodleController.prototype.resynchroniser;

  it('route POST moodle/resynchroniser, version 1, réponse 202', () => {
    expect(Reflect.getMetadata(PATH_METADATA, MoodleController)).toBe('moodle');
    expect(Reflect.getMetadata(VERSION_METADATA, MoodleController)).toBe('1');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('resynchroniser');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata('__httpCode__', handler)).toBe(202);
  });

  it('réservé à ADMIN (classe et route), jamais public', () => {
    expect(reflector.get<string[]>(ROLES_KEY, MoodleController)).toEqual(['ADMIN']);
    expect(reflector.get<string[]>(ROLES_KEY, handler)).toEqual(['ADMIN']);
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, MoodleController)).toBeUndefined();
  });

  it("délègue au service avec le DTO et l'identifiant de l'acteur", async () => {
    const service = {
      resynchroniser: jest.fn().mockResolvedValue({ type: 'UTILISATEUR', id: 'u', evenements: 1 }),
    };
    const controller = new MoodleController(service as unknown as ResynchronisationMoodleService);
    const dto = { type: 'UTILISATEUR' as const, id: 'u' };

    await controller.resynchroniser(dto, 'admin-1');
    expect(service.resynchroniser).toHaveBeenCalledWith(dto, 'admin-1');
  });
});
