import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { DecideurCircuitNotesGuard } from './decideur-circuit-notes.guard';
import type { DecideursCircuitNotesService } from './decideurs-circuit-notes.service';

function contexte(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('DecideurCircuitNotesGuard (N-03)', () => {
  const decideurs = {
    tousLesRolesDecideurs: () => ['ENSEIGNANT', 'CHEF_SECTION', 'DIRECTEUR_GENERAL'],
  } as unknown as DecideursCircuitNotesService;
  const garde = new DecideurCircuitNotesGuard(decideurs);

  it('laisse passer un compte qui détient un rôle décideur configuré', () => {
    expect(garde.canActivate(contexte({ roles: ['CHEF_SECTION'] }))).toBe(true);
  });

  it('refuse (403) un compte sans rôle décideur, ADMIN compris', () => {
    expect(() => garde.canActivate(contexte({ roles: ['ADMIN'] }))).toThrow(ForbiddenException);
  });

  it('refuse une requête sans utilisateur', () => {
    expect(() => garde.canActivate(contexte(undefined))).toThrow(ForbiddenException);
  });
});
