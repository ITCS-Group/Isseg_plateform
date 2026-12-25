import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';

/**
 * Gardes de l'authentification des diplômes (S-08). Les rôles sont
 * configurables (`authentification-diplomes.config.ts`) : ils ne peuvent pas
 * figurer dans un `@Roles(...)` statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Enregistrer une demande, comparer et conclure. */
@Injectable()
export class InstructionAuthentificationGuard implements CanActivate {
  constructor(private readonly authentifications: AuthentificationDiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(
      context,
      this.authentifications.rolesInstruction(),
      "instruire les demandes d'authentification",
    );
  }
}

/** Consulter les demandes et leurs résultats. */
@Injectable()
export class LectureAuthentificationGuard implements CanActivate {
  constructor(private readonly authentifications: AuthentificationDiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(
      context,
      this.authentifications.rolesLecture(),
      "consulter les demandes d'authentification",
    );
  }
}
