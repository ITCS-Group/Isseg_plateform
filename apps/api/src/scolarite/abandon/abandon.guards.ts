import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AbandonService } from './abandon.service';

/**
 * Gardes de la reprise après abandon (S-07). Les rôles sont configurables
 * (`abandon.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique. Chaque garde refuse (403) un compte sans aucun des rôles
 * attendus ; la restriction d'un étudiant à son propre abandon est faite
 * par le service (404).
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Demande de reprise : rôles de demande, et l'étudiant si autorisé. */
@Injectable()
export class DemandeRepriseGuard implements CanActivate {
  constructor(private readonly abandons: AbandonService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.abandons.rolesAdmisDemande(), 'demander une reprise');
  }
}

/** Fiche d'un abandon : gestion (Scolarité, ADMIN), rôles de demande, étudiant. */
@Injectable()
export class LectureAbandonGuard implements CanActivate {
  constructor(private readonly abandons: AbandonService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.abandons.rolesAdmisLecture(), 'consulter un abandon');
  }
}
