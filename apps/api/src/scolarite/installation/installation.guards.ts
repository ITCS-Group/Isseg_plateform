import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { InstallationService } from './installation.service';

/**
 * Gardes de l'installation en section (S-04). Les rôles sont configurables
 * (`installation.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. Le périmètre (sections, département) est vérifié
 * par le service.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Établir et annuler une installation. */
@Injectable()
export class SaisieInstallationGuard implements CanActivate {
  constructor(private readonly installation: InstallationService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.installation.rolesSaisie(), 'établir une installation');
  }
}

/** Consulter les fiches et les écarts, signaler un écart. */
@Injectable()
export class LectureInstallationGuard implements CanActivate {
  constructor(private readonly installation: InstallationService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.installation.rolesLecture(), 'consulter les installations');
  }
}
