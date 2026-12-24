import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CongesService } from './conges.service';

/**
 * Gardes des congés académiques (S-06). Les rôles sont configurables
 * (`conges.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique. La décision passe par les routes du circuit (C-04).
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Constituer, modifier, compléter, soumettre et annuler une demande. */
@Injectable()
export class SaisieCongeGuard implements CanActivate {
  constructor(private readonly conges: CongesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.conges.rolesSaisie(), 'constituer une demande de congé');
  }
}

/** Consulter toutes les demandes. */
@Injectable()
export class LectureCongeGuard implements CanActivate {
  constructor(private readonly conges: CongesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.conges.rolesLecture(), 'consulter les demandes de congé');
  }
}
