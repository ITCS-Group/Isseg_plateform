import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RelevesNotesController } from './releves-notes.controller';
import type { RelevesNotesService } from './releves-notes.service';

const reflector = new Reflector();
const roles = (cible: object) => reflector.get<string[]>(ROLES_KEY, cible as never);
const methode = (cible: object) => Reflect.getMetadata(METHOD_METADATA, cible) as RequestMethod;
const chemin = (cible: object) => Reflect.getMetadata(PATH_METADATA, cible) as string;
const USER = {
  id: 'u-1',
  email: 'e@t.local',
  nom: 'N',
  prenom: 'P',
  estActif: true,
  roles: ['ETUDIANT'],
  permissions: [],
};

describe('RelevesNotesController (N-08) — RBAC et routes', () => {
  const proto = RelevesNotesController.prototype;

  it('délivrance et liste par étudiant : SCOLARITE seule (ni ADMIN ni rôles de département)', () => {
    expect(chemin(RelevesNotesController)).toBe('releves-notes');
    expect(roles(RelevesNotesController)).toEqual(['SCOLARITE']);
    expect(roles(proto.demander)).toBeUndefined();
    expect(roles(proto.relevesEtudiant)).toBeUndefined();
    expect(methode(proto.demander)).toBe(RequestMethod.POST);
    expect(methode(proto.relevesEtudiant)).toBe(RequestMethod.GET);
  });

  it('« moi » : ETUDIANT seul, en demande comme en lecture', () => {
    expect(roles(proto.demanderMonReleve)).toEqual(['ETUDIANT']);
    expect(roles(proto.mesReleves)).toEqual(['ETUDIANT']);
    expect(chemin(proto.demanderMonReleve)).toBe('moi');
    expect(methode(proto.demanderMonReleve)).toBe(RequestMethod.POST);
    expect(chemin(proto.mesReleves)).toBe('moi');
    expect(methode(proto.mesReleves)).toBe(RequestMethod.GET);
  });

  it('délégation au service', async () => {
    const service = {
      demanderMonReleve: jest.fn().mockResolvedValue({}),
      mesReleves: jest.fn().mockResolvedValue({}),
      demanderPourEtudiant: jest.fn().mockResolvedValue({}),
      relevesEtudiant: jest.fn().mockResolvedValue({}),
    };
    const controller = new RelevesNotesController(service as unknown as RelevesNotesService);
    const page = { page: 1, limit: 20 };

    await controller.demanderMonReleve({ anneeId: 'a' }, USER);
    await controller.mesReleves(page, USER);
    await controller.demander({ anneeId: 'a', etudiantId: 'e' }, USER);
    await controller.relevesEtudiant({ ...page, etudiantId: 'e' }, USER);

    expect(service.demanderMonReleve).toHaveBeenCalledWith('a', USER);
    expect(service.mesReleves).toHaveBeenCalledWith(page, USER);
    expect(service.demanderPourEtudiant).toHaveBeenCalledWith('e', 'a', USER);
    expect(service.relevesEtudiant).toHaveBeenCalledWith({ ...page, etudiantId: 'e' }, USER);
  });
});
