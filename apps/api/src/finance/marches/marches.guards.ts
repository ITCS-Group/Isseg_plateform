import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { MarchesService } from './marches.service';

/**
 * Gardes des marchés publics (F-06). Les rôles sont configurables
 * (`marches.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Plans de passation, marchés, transitions et alertes (responsable des marchés). */
@Injectable()
export class GestionMarchesGuard implements CanActivate {
  constructor(private readonly marches: MarchesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.marches.rolesGestion(), 'gérer les marchés');
  }
}

/** Consultation. */
@Injectable()
export class LectureMarchesGuard implements CanActivate {
  constructor(private readonly marches: MarchesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.marches.rolesLecture(), 'consulter les marchés');
  }
}
