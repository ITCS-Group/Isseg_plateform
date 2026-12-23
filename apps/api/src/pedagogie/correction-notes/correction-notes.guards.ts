import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { ROLES_DEPOT_SANS_RESTRICTION } from '../lot-notes/publication-notes.service';
import { HabilitationsCorrectionNotesService } from './habilitations-correction-notes.service';

/**
 * Gardes des routes de correction des notes (N-06). Les rôles sont
 * configurables (`correction-notes.config.ts`) : ils ne peuvent pas figurer
 * dans un `@Roles(...)` statique. Chaque garde refuse (403) un compte sans
 * aucun des rôles attendus ; le contrôle fin (titulaire, périmètre,
 * séparation des rôles) reste fait par le service pour chaque lot.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

@Injectable()
export class DemandeurCorrectionNotesGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsCorrectionNotesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.habilitations.rolesDemande(), 'demander une correction de notes');
  }
}

@Injectable()
export class DecideurCorrectionNotesGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsCorrectionNotesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.habilitations.rolesDecision(), 'décider une correction de notes');
  }
}

/** Rôles du dépôt limités à leur périmètre (N-04), lecteurs de l'historique des corrections. */
export const ROLES_DEPOT_A_PERIMETRE = [
  'CHEF_DEPARTEMENT',
  'SECRETAIRE_DEPARTEMENT',
  'CHEF_SECTION',
  'ENSEIGNANT',
];

/** Lecture d'une demande : demandeurs, décideurs et lecteurs du dépôt. */
@Injectable()
export class LecteurCorrectionNotesGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsCorrectionNotesService) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = [
      ...new Set([
        ...this.habilitations.rolesDemande(),
        ...this.habilitations.rolesDecision(),
        ...ROLES_DEPOT_SANS_RESTRICTION,
        ...ROLES_DEPOT_A_PERIMETRE,
      ]),
    ];
    return verifier(context, roles, 'consulter une correction de notes');
  }
}
