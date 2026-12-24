import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CircuitsService } from './circuits.service';

/**
 * Suivi de toutes les instances et relances (C-04). Rôles configurables
 * (`CIRCUITS_ROLES_SUIVI`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique.
 */
@Injectable()
export class SuiviCircuitsGuard implements CanActivate {
  constructor(private readonly circuits: CircuitsService) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.circuits.rolesSuivi();
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user?.roles?.some((role) => roles.includes(role))) {
      throw new ForbiddenException(
        `Accès refusé. Rôle(s) autorisé(s) à suivre les circuits : ${roles.join(', ')}`,
      );
    }
    return true;
  }
}
