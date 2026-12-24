import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { TravauxService } from './travaux.service';

/**
 * Gardes des demandes de travaux (MB-01). Les rôles sont configurables
 * (`travaux.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique. Le signalement, la lecture de ses propres demandes et l'ajout de
 * photos restent ouverts à tout compte authentifié, contrôlés par le service.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Constat, devis, exécution, rapport, clôture. */
@Injectable()
export class TraitementTravauxGuard implements CanActivate {
  constructor(private readonly travaux: TravauxService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.travaux.rolesTraitement(), 'traiter les demandes de travaux');
  }
}

/** Validation des devis (DAF ou suppléant). */
@Injectable()
export class ValidationTravauxGuard implements CanActivate {
  constructor(private readonly travaux: TravauxService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.travaux.rolesValidation(), 'valider les devis de travaux');
  }
}
