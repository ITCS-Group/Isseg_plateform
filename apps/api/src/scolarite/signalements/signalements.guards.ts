import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { SignalementsService } from './signalements.service';

/**
 * Gardes des signalements d'état civil et de bourse (S-09). Les rôles sont
 * configurables (`signalements.config.ts`) : ils ne peuvent pas figurer dans
 * un `@Roles(...)` statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Ouvrir un signalement pour un étudiant, le transmettre, le clôturer. */
@Injectable()
export class InstructionSignalementGuard implements CanActivate {
  constructor(private readonly signalements: SignalementsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.signalements.rolesInstruction(), 'instruire les signalements');
  }
}

/** Consulter tous les signalements. */
@Injectable()
export class LectureSignalementGuard implements CanActivate {
  constructor(private readonly signalements: SignalementsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.signalements.rolesLecture(), 'consulter les signalements');
  }
}
