import { ExecutionContext, ForbiddenException, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { InstructionReclamationsGuard, ROLES_RECLAMATIONS_EN_PLUS } from './instruction-reclamations.guard';
import { ReclamationsNotesController } from './reclamations-notes.controller';
import type { ReclamationsNotesService } from './reclamations-notes.service';

const proto = ReclamationsNotesController.prototype as unknown as Record<string, object>;
const handlers = Object.getOwnPropertyNames(ReclamationsNotesController.prototype).filter((n) => n !== 'constructor');

describe('ReclamationsNotesController — métadonnées RBAC et routes (N-05)', () => {
  const meta = <T = unknown>(cle: string, cible: object): T => Reflect.getMetadata(cle, cible) as T;

  it('chemin de base « reclamations-notes », sans rôle par défaut au niveau de la classe', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ReclamationsNotesController)).toBe('reclamations-notes');
    expect(meta(ROLES_KEY, ReclamationsNotesController)).toBeUndefined();
  });

  it('chaque route déclare ses rôles (aucune route ouverte par oubli)', () => {
    for (const nom of handlers) {
      expect(meta(ROLES_KEY, proto[nom])).toBeDefined();
    }
  });

  it('routes exposées', () => {
    const routes = handlers.map((nom) => ({
      methode: Reflect.getMetadata(METHOD_METADATA, proto[nom]) as RequestMethod,
      chemin: Reflect.getMetadata(PATH_METADATA, proto[nom]) as string,
    }));
    expect(routes).toEqual(
      expect.arrayContaining([
        { methode: RequestMethod.POST, chemin: '/' },
        { methode: RequestMethod.GET, chemin: 'miennes' },
        { methode: RequestMethod.GET, chemin: '/' },
        { methode: RequestMethod.GET, chemin: 'lots/:lotId/etat' },
        { methode: RequestMethod.GET, chemin: ':id' },
        { methode: RequestMethod.POST, chemin: ':id/decision' },
      ]),
    );
    expect(routes).toHaveLength(6);
  });

  it('« miennes » est déclarée avant « :id »', () => {
    expect(handlers.indexOf('mesReclamations')).toBeLessThan(handlers.indexOf('findOne'));
  });

  it('dépôt et « miennes » : ETUDIANT seul ; ADMIN n’apparaît sur aucune route', () => {
    expect(meta(ROLES_KEY, proto.deposer)).toEqual(['ETUDIANT']);
    expect(meta(ROLES_KEY, proto.mesReclamations)).toEqual(['ETUDIANT']);
    for (const nom of handlers) {
      expect(meta<string[]>(ROLES_KEY, proto[nom])).not.toContain('ADMIN');
    }
  });

  it.each([
    ['lister', ['DGA_ETUDES']],
    ['findOne', ['DGA_ETUDES', 'ETUDIANT']],
    ['decider', undefined],
  ] as const)('%s : garde d’instruction, rôles en plus %j', (nom, enPlus) => {
    expect(meta(ROLES_KEY, proto[nom])).toEqual([]);
    expect(Reflect.getMetadata(GUARDS_METADATA, proto[nom])).toEqual([InstructionReclamationsGuard]);
    expect(meta(ROLES_RECLAMATIONS_EN_PLUS, proto[nom])).toEqual(enPlus);
  });

  it('délégation au service', async () => {
    const service = {
      deposer: jest.fn().mockResolvedValue('d'),
      decider: jest.fn().mockResolvedValue('x'),
      etatLot: jest.fn().mockResolvedValue('e'),
    };
    const controller = new ReclamationsNotesController(service as unknown as ReclamationsNotesService);
    const user = { id: 'u', roles: ['ETUDIANT'] } as never;
    const dto = { lotId: 'l', motif: 'm' };
    await expect(controller.deposer(dto, user)).resolves.toBe('d');
    expect(service.deposer).toHaveBeenCalledWith(dto, user);
    await controller.decider('r', { decision: 'FONDEE', motif: 'm', version: 1 }, user);
    expect(service.decider).toHaveBeenCalledWith('r', { decision: 'FONDEE', motif: 'm', version: 1 }, user);
    await controller.etatLot('l', user);
    expect(service.etatLot).toHaveBeenCalledWith('l', user);
  });
});

describe('InstructionReclamationsGuard (N-05)', () => {
  function contexte(roles: string[] | undefined, enPlus?: string[]) {
    const handler = () => undefined;
    if (enPlus) Reflect.defineMetadata(ROLES_RECLAMATIONS_EN_PLUS, enPlus, handler);
    return {
      switchToHttp: () => ({ getRequest: () => ({ user: roles ? { id: 'u', roles } : undefined }) }),
      getHandler: () => handler,
      getClass: () => class {},
    } as unknown as ExecutionContext;
  }
  const guard = new InstructionReclamationsGuard(
    { rolesInstruction: () => ['CHEF_SECTION'] } as unknown as ReclamationsNotesService,
    new Reflector(),
  );

  it('admet un rôle d’instruction configuré', () => {
    expect(guard.canActivate(contexte(['CHEF_SECTION']))).toBe(true);
  });

  it('admet un rôle ajouté sur la route, refuse les autres (ADMIN compris)', () => {
    expect(guard.canActivate(contexte(['DGA_ETUDES'], ['DGA_ETUDES']))).toBe(true);
    expect(() => guard.canActivate(contexte(['DGA_ETUDES']))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contexte(['ADMIN'], ['DGA_ETUDES']))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contexte(undefined))).toThrow(ForbiddenException);
  });
});
