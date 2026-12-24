import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CourrierService } from './courrier.service';

/**
 * Gardes des registres du courrier (C-01). Les rôles sont configurables
 * (`courrier.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique. Chaque garde refuse (403) un compte sans aucun des rôles attendus.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Enregistrement, correction, annulation et pièces. */
@Injectable()
export class EcritureCourrierGuard implements CanActivate {
  constructor(private readonly courrier: CourrierService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.courrier.rolesEcriture(), 'tenir les registres du courrier');
  }
}

/** Consultation : rôles d'écriture et rôles de lecture. */
@Injectable()
export class LectureCourrierGuard implements CanActivate {
  constructor(private readonly courrier: CourrierService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.courrier.rolesLecture(), 'consulter les registres du courrier');
  }
}
