import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { EngagementsService } from './engagements.service';

/**
 * Gardes des engagements de dépense (F-02). Les rôles sont configurables
 * (`engagements.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. Le rôle exact de l'étape en cours et la séparation
 * des rôles sont vérifiés par le service.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Création, modification, pièces, transmission et annulation (DAF). */
@Injectable()
export class ConstitutionEngagementGuard implements CanActivate {
  constructor(private readonly engagements: EngagementsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.engagements.rolesConstitution(), 'constituer un engagement');
  }
}

/** Décision d'une étape : contrôle financier, Direction, agence comptable. */
@Injectable()
export class DecisionEngagementGuard implements CanActivate {
  constructor(private readonly engagements: EngagementsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.engagements.rolesDecision(), 'décider sur un engagement');
  }
}

/** Consultation : tous les acteurs de la chaîne. */
@Injectable()
export class LectureEngagementGuard implements CanActivate {
  constructor(private readonly engagements: EngagementsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.engagements.rolesLecture(), 'consulter les engagements');
  }
}
