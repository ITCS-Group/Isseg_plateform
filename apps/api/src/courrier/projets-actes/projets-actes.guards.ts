import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { ProjetsActesService } from './projets-actes.service';

/**
 * Gardes des projets d'actes (C-03). Les rôles sont configurables
 * (`projets-actes.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. Chaque garde refuse (403) un compte sans aucun des
 * rôles attendus.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Modèles, rédaction, révisions, soumission et abandon. */
@Injectable()
export class RedactionProjetActeGuard implements CanActivate {
  constructor(private readonly projets: ProjetsActesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.projets.rolesRedaction(), 'rédiger les projets d’actes');
  }
}

/** Signature ou renvoi par l'autorité. */
@Injectable()
export class SignatureProjetActeGuard implements CanActivate {
  constructor(private readonly projets: ProjetsActesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.projets.rolesSignature(), 'signer les projets d’actes');
  }
}

/** Consultation : rédaction et signature. */
@Injectable()
export class LectureProjetActeGuard implements CanActivate {
  constructor(private readonly projets: ProjetsActesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.projets.rolesLecture(), 'consulter les projets d’actes');
  }
}
