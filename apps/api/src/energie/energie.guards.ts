import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { EnergieService } from './energie.service';

/**
 * Gardes de l'énergie (MB-02). Les rôles sont configurables
 * (`energie.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Consultation des groupes, relevés, bilans et coupures. */
@Injectable()
export class LectureEnergieGuard implements CanActivate {
  constructor(private readonly energie: EnergieService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.energie.rolesLecteurs(), 'consulter le suivi de l’énergie');
  }
}

/** Relevés de carburant et journal des coupures. */
@Injectable()
export class SaisieEnergieGuard implements CanActivate {
  constructor(private readonly energie: EnergieService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.energie.rolesSaisie(), 'saisir les relevés et les coupures');
  }
}

/** Création et modification des groupes électrogènes. */
@Injectable()
export class GestionEnergieGuard implements CanActivate {
  constructor(private readonly energie: EnergieService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.energie.rolesGestion(), 'gérer les groupes électrogènes');
  }
}
