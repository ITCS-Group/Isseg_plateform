import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { DecideursCircuitNotesService } from './decideurs-circuit-notes.service';

/**
 * Garde des routes du circuit des notes réservées aux décideurs (N-03).
 *
 * Les rôles décideurs sont configurables (`circuit-notes.config.ts`) : ils ne
 * peuvent pas figurer dans un `@Roles(...)` statique. Ce garde refuse (403)
 * tout compte qui ne détient aucun rôle habilité à au moins une étape ; le
 * contrôle fin (étape courante, titulaire, périmètre) reste fait par
 * `DecideursCircuitNotesService` pour chaque lot.
 */
@Injectable()
export class DecideurCircuitNotesGuard implements CanActivate {
  constructor(private readonly decideurs: DecideursCircuitNotesService) {}

  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    const roles = this.decideurs.tousLesRolesDecideurs();
    if (!user?.roles?.some((role) => roles.includes(role))) {
      throw new ForbiddenException(
        `Accès refusé. Rôle(s) décideur(s) du circuit des notes : ${roles.join(', ')}`,
      );
    }
    return true;
  }
}
