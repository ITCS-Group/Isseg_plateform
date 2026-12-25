import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { OrdresRecettesService } from './ordres-recettes.service';
import { SubventionsService } from './subventions.service';

/**
 * Gardes des ordres de recettes et des subventions (F-05). Les rôles sont
 * configurables (`recettes.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. La séparation des rôles est vérifiée par le service.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Création, modification, émission et annulation d'un ordre (DAF). */
@Injectable()
export class SaisieRecettesGuard implements CanActivate {
  constructor(private readonly ordres: OrdresRecettesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.ordres.rolesSaisie(), 'saisir un ordre de recettes');
  }
}

/** Constat du recouvrement (agence comptable). */
@Injectable()
export class RecouvrementRecettesGuard implements CanActivate {
  constructor(private readonly ordres: OrdresRecettesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.ordres.rolesRecouvrement(), 'constater un recouvrement');
  }
}

/** Pièces jointes : saisie et agence comptable. */
@Injectable()
export class PiecesRecettesGuard implements CanActivate {
  constructor(private readonly ordres: OrdresRecettesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.ordres.rolesPieces(), 'joindre une pièce à un ordre de recettes');
  }
}

/** Consultation des ordres et des subventions. */
@Injectable()
export class LectureRecettesGuard implements CanActivate {
  constructor(private readonly ordres: OrdresRecettesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.ordres.rolesLecture(), 'consulter les recettes');
  }
}

/** Échéancier, réceptions et alertes des subventions trimestrielles. */
@Injectable()
export class GestionSubventionsGuard implements CanActivate {
  constructor(private readonly subventions: SubventionsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.subventions.rolesGestion(), 'gérer les subventions trimestrielles');
  }
}
