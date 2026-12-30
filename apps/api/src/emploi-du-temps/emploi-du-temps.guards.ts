import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { HabilitationsEmploiDuTempsService } from './habilitations.service';

/**
 * Gardes de l'emploi du temps. Les rôles sont configurables
 * (`emploi-du-temps.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

@Injectable()
export class LectureEmploiDuTempsGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsEmploiDuTempsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.habilitations.rolesLecture(), 'consulter les emplois du temps');
  }
}

@Injectable()
export class SaisieEmploiDuTempsGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsEmploiDuTempsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.habilitations.rolesSaisie(), 'saisir les emplois du temps');
  }
}

@Injectable()
export class SemestresGuard implements CanActivate {
  constructor(private readonly habilitations: HabilitationsEmploiDuTempsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.habilitations.rolesSemestres(), 'fixer les dates des semestres');
  }
}
