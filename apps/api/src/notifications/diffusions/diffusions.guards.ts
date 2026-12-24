import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ROLES_A_PERIMETRE } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { DiffusionsService } from './diffusions.service';

/**
 * Garde des routes de diffusion (B-07). Les rôles émetteurs sont
 * configurables (`diffusions.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. Admet les rôles émetteurs et les rôles à périmètre
 * (B-03) ; la restriction de cible des seconds est vérifiée par le service.
 */
@Injectable()
export class EmetteurDiffusionGuard implements CanActivate {
  constructor(private readonly diffusions: DiffusionsService) {}

  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    const roles = [...this.diffusions.rolesEmetteurs(), ...ROLES_A_PERIMETRE];
    if (!user?.roles?.some((role) => roles.includes(role))) {
      throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à diffuser : ${roles.join(', ')}`);
    }
    return true;
  }
}
