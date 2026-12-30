import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CONFIG_ADMISSION_MASTER, type ConfigAdmissionMaster } from './admission-master.config';

/** Qui gère, qui décide et qui consulte : la gestion et la décision consultent aussi. */
export const rolesLecture = (c: ConfigAdmissionMaster): string[] => [
  ...new Set([...c.rolesGestion, ...c.rolesDecision, ...c.rolesLecture]),
];

/**
 * Gardes de l'admission en master. Les rôles sont configurables
 * (`admission-master.config.ts`) : ils ne peuvent pas figurer dans un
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
export class LectureAdmissionGuard implements CanActivate {
  constructor(@Inject(CONFIG_ADMISSION_MASTER) private readonly config: ConfigAdmissionMaster) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, rolesLecture(this.config), 'consulter les admissions en master');
  }
}

@Injectable()
export class GestionAdmissionGuard implements CanActivate {
  constructor(@Inject(CONFIG_ADMISSION_MASTER) private readonly config: ConfigAdmissionMaster) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.config.rolesGestion, 'gérer les admissions en master');
  }
}

@Injectable()
export class DecisionAdmissionGuard implements CanActivate {
  constructor(@Inject(CONFIG_ADMISSION_MASTER) private readonly config: ConfigAdmissionMaster) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.config.rolesDecision, "décider d'une admission en master");
  }
}
